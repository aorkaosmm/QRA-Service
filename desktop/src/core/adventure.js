// 던전 규칙: 필드 보스(매일 21:00, 20명, 5분 딜 순위), 요일 던전(하루 1시간, 요일별 보석), 레이드(전투력 단계별 보스).
// 화면의 실시간 연출과 엔진의 최종 정산이 같은 함수를 쓰도록 순수 함수로 둔다.

import { bossMoveAt } from './boss-moves.js';
import {
  FIELD_BOSS, RAID, RAID_BOSSES, POWER_BANDS, DAY_DUNGEON, DAY_DUNGEONS, GEM_ORDER,
} from './constants.js';
import { createRng } from './rng.js';
import { toKey, weekday } from './dates.js';
import { worldPlayers, playerView, WORLD_SEED } from './world.js';
import { AUTO_HIT, AUTO_FIRST, autoCastTimes, botKit } from './skills.js';

/** 전투력 → 초당 피해 */
export const dpsOf = (cp) => Math.max(20, cp) * 0.5;
/** 화면 터치 한 번 = 초당 피해의 35%, 필살기 = 초당 피해의 6배 */
export const TAP_MULT = 0.35;
export const SKILL_MULT = 6;
/** 무작위 흔들림·치명타를 넣은 평균 배율 */
const AVG = 1.08;

/** 초당 피해 배열 (결정적). fromSec 전은 0. 들어온 시각과 상관없이 같은 난수열을 쓴다 */
export function damageSeries(seed, cp, seconds, fromSec = 0, untilSec = seconds) {
  const rng = createRng(seed);
  const base = dpsOf(cp);
  const out = new Array(seconds);
  for (let t = 0; t < seconds; t++) {
    const r1 = rng.next();
    const r2 = rng.next();
    out[t] = t < fromSec || t >= untilSec ? 0 : Math.round(base * (0.85 + r1 * 0.3) * (r2 < 0.1 ? 1.8 : 1));
  }
  return out;
}

/** 보스 피해 옵션: 내 초당 피해 배열에 곱한다 */
export function scaleSeries(arr, mult) {
  return mult === 1 ? arr : arr.map((v) => Math.round(v * mult));
}

/**
 * 참가자 한 명의 보스전: 초당 피해 배열(기본 공격 · 공격 속도 · 치명타 + 자동 시전 스킬)과 자동 시전 시각표.
 * 나는 보스 피해 옵션을 곱한다. m = { id, cp, isMe, bossBonus, kit: { dmg, autos: [{ cd, mult, job }] } }
 * casts[k] = { sec, idx, job, dmg } — 화면 연출(스킬 피해 숫자)과 계산이 같은 값을 쓴다
 */
export function memberFight(seed, m, seconds, fromSec = 0, untilSec = seconds) {
  const kit = m.kit || null;
  const boss = m.isMe ? 1 + (m.bossBonus || 0) : 1;
  const series = scaleSeries(damageSeries(seed, m.cp, seconds, fromSec, untilSec), (kit && kit.dmg ? kit.dmg : 1) * boss).slice();
  const casts = [];
  if (kit && kit.autos && kit.autos.length) {
    const hit = dpsOf(m.cp) * AUTO_HIT * boss;
    for (const c of autoCastTimes(kit, fromSec, untilSec)) {
      const a = kit.autos[c.idx];
      const dmg = Math.round(hit * a.mult);
      series[c.sec] += dmg;
      casts.push({ sec: c.sec, idx: c.idx, job: a.job || null, dmg });
    }
  }
  return { series, casts };
}

/** 참가자 한 명의 초당 피해 배열 (memberFight 의 series) */
/** 참가자들의 자동 시전 시각표 [{ sec, who(참가자 번호), job, dmg }] (초 순) — fights = memberFight 결과 목록 */
export function fightCasts(fights) {
  const out = [];
  fights.forEach((f, who) => { for (const c of f.casts) out.push({ sec: c.sec, who, job: c.job, dmg: c.dmg }); });
  return out.sort((a, b) => a.sec - b.sec || a.who - b.who);
}

export function memberSeries(seed, m, seconds, fromSec = 0, untilSec = seconds) {
  return memberFight(seed, m, seconds, fromSec, untilSec).series;
}

/** 참가자의 기대 피해 (보스 체력 정하기): 기본 공격 평균 + 자동 시전 */
function expectedDamage(m, seconds) {
  const kit = m.kit || null;
  let d = dpsOf(m.cp) * AVG * seconds * (kit && kit.dmg ? kit.dmg : 1);
  if (kit && kit.autos) {
    kit.autos.forEach((a, idx) => {
      const first = AUTO_FIRST[idx % AUTO_FIRST.length];
      const cd = Math.max(2, Math.round(a.cd));
      const casts = seconds > first ? Math.floor((seconds - 1 - first) / cd) + 1 : 0;
      d += dpsOf(m.cp) * AUTO_HIT * a.mult * casts;
    });
  }
  return d;
}

function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/** 터치·필살기 횟수를 참가 시간에 맞게 자른다 */
export function capInputs({ taps = 0, skills = 0 }, activeSec, rules) {
  const sec = Math.max(0, activeSec);
  return {
    taps: Math.max(0, Math.min(Math.floor(Number(taps) || 0), rules.tapsPerSecMax * sec)),
    skills: Math.max(0, Math.min(Math.floor(Number(skills) || 0), Math.floor(sec / rules.skillCooldownSec) + (sec > 0 ? 1 : 0))),
  };
}

/* ── 필드 보스 ─────────────────────────────── */

/** 오늘 21:00~21:05 일정. phase: before | open | closed */
export function fieldBossWindow(now) {
  const d = new Date(now);
  const openAt = new Date(d.getFullYear(), d.getMonth(), d.getDate(), FIELD_BOSS.openHour, 0, 0, 0).getTime();
  const closeAt = openAt + FIELD_BOSS.durationSec * 1000;
  const phase = now < openAt ? 'before' : now < closeAt ? 'open' : 'closed';
  return { day: toKey(d), openAt, closeAt, phase, sec: Math.max(0, Math.min(FIELD_BOSS.durationSec, Math.floor((now - openAt) / 1000))) };
}

/**
 * 필드 보스 맵 (20명): 나 + 파티원 + 그날 맵에 들어온 가상 플레이어(내 전투력 근처가 먼저)
 * me = { name, cp, level, gear }, party = 플레이어 뷰 배열(최대 3)
 */
export function fieldBossRoom({ day, me, party = [], practice = false }) {
  const seed = `${WORLD_SEED}|fb|${day}${practice ? '|practice' : ''}`;
  const rng = createRng(seed);
  const partyIds = new Set(party.map((p) => p.id));
  const pool = worldPlayers().filter((p) => !partyIds.has(p.id)).map((p) => playerView(p, day));
  const near = shuffle(pool.filter((p) => p.cp >= me.cp * 0.35 && p.cp <= me.cp * 3), rng);
  const nearIds = new Set(near.map((p) => p.id));
  const rest = shuffle(pool.filter((p) => !nearIds.has(p.id)), rng);
  const need = FIELD_BOSS.mapSize - 1 - party.length;
  const members = [
    { ...me, id: 'me', isMe: true, party: true },
    ...party.map((p) => ({ ...p, party: true, kit: p.kit || botKit(p.jobPath) })),
    ...[...near, ...rest].slice(0, need).map((p) => ({ ...p, party: false, kit: botKit(p.jobPath) })),
  ];
  // 모두가 5분 내내 자동 공격 · 자동 시전하면 4분 반쯤에 쓰러지는 체력
  const hp = Math.round(members.reduce((s, m) => s + expectedDamage(m, FIELD_BOSS.durationSec), 0) * 0.92);
  return { seed, day, members, hp, durationSec: FIELD_BOSS.durationSec };
}

/**
 * 필드 보스 전투 계산.
 * 나는 enteredSec 부터 싸우고(자동 공격은 끝까지 이어짐), 터치·필살기 피해는 [enteredSec, reportSec) 에 고르게 나눈다.
 * 보스가 쓰러지면 그 순간까지의 누적 피해로 순위를 매긴다.
 */
export function simulateFieldBoss(room, { enteredSec = 0, reportSec = room.durationSec, taps = 0, skills = 0 } = {}) {
  const T = room.durationSec;
  const from = Math.max(0, Math.min(T, Math.floor(enteredSec)));
  const until = Math.max(from + 1, Math.min(T, Math.ceil(reportSec)));
  const inputs = capInputs({ taps, skills }, until - from, FIELD_BOSS);
  const series = room.members.map((m) => memberSeries(`${room.seed}|${m.id}`, m, T, m.isMe ? from : 0));
  const meIdx = room.members.findIndex((m) => m.isMe);
  const myDps = dpsOf(room.members[meIdx].cp);
  const skillMult = room.members[meIdx].skillMult || SKILL_MULT;
  const bossMult = 1 + (room.members[meIdx].bossBonus || 0);
  const extraPerSec = ((inputs.taps * myDps * TAP_MULT + inputs.skills * myDps * skillMult) / (until - from)) * bossMult;
  const damage = new Array(room.members.length).fill(0);
  let total = 0;
  let deathSec = null;
  for (let t = 0; t < T; t++) {
    for (let i = 0; i < series.length; i++) {
      let d = series[i][t];
      if (i === meIdx && t >= from && t < until) d += extraPerSec;
      damage[i] += d;
      total += d;
    }
    if (total >= room.hp) {
      deathSec = t + 1;
      break;
    }
  }
  const ranking = room.members
    .map((m, i) => ({ ...m, damage: Math.round(damage[i]) }))
    .sort((a, b) => b.damage - a.damage)
    .map((m, i) => ({ ...m, rank: i + 1 }));
  const mine = ranking.find((m) => m.isMe);
  return { ranking, me: mine, killed: deathSec !== null, endSec: deathSec ?? T, total: Math.round(total), hp: room.hp, inputs };
}

/* ── 레이드 ─────────────────────────────── */

/** 단계별 보스: 권장 파티 전투력(4명 × 단계 시작 전투력)이면 자동 공격만으로 40초에 쓰러진다 */
/**
 * 레이드 보스의 공격: 60초 동안 모두 맞으면 받는 피해 합 (방어력을 빼기 전), 단계 1~10.
 * 그 단계 전투력을 갓 채운 용사가 장비를 조금 더 갖춰야 버티는 세기. 화력만 높고 방어구가 약하면 쓰러진다.
 */
export const RAID_FURY = [200, 480, 850, 1600, 4300, 9500, 22000, 48000, 90000, 150000];
const WOUND = { attack: { weight: 1, land: 1 }, skill: { weight: 2.2, land: 2 } };

/**
 * 내가 맞는 시각표 (보스 동작 시각 = bossMoveAt). vit = { hp, def, dodge, regen, leech }
 * → { hits: [{ sec(동작 시작), at(맞는 초), dmg(0 = 회피), left(맞은 뒤 체력) }], fall: 쓰러진 초 | null, left }
 * 같은 seed 면 늘 같다: 결과 계산 · 던전 탭 · 필드 그림이 같은 표를 쓴다. vit 가 없으면(예전 저장의 전투) 피해 없음.
 */
export function raidWounds(tier, vit, seed, seconds = RAID.durationSec) {
  if (!vit || !(vit.hp > 0)) return { hits: [], fall: null, left: 0 };
  const moves = [];
  for (let sec = 0; sec < seconds; sec++) {
    const m = bossMoveAt(sec);
    if (m && sec + WOUND[m.kind].land < seconds) moves.push({ sec, w: WOUND[m.kind] });
  }
  const unit = RAID_FURY[Math.max(1, Math.min(10, tier)) - 1] / moves.reduce((n, m) => n + m.w.weight, 0);
  const rng = createRng(`${seed}|wound`);
  const soak = 100 / (100 + (vit.def || 0) * 4); // 사냥터와 같은 방어 계산
  const heal = vit.hp * ((vit.regen || 0) + Math.min(0.02, (vit.leech || 0) * 0.1));
  const hits = [];
  let hp = vit.hp;
  let last = 0;
  for (const m of moves) {
    const at = m.sec + m.w.land;
    const roll = rng.range(0.85, 1.15);
    const dodged = rng.chance(vit.dodge || 0);
    const dmg = dodged ? 0 : Math.max(1, Math.round(unit * m.w.weight * roll * soak));
    hp = Math.min(vit.hp, hp + heal * (at - last)) - dmg;
    last = at;
    hits.push({ sec: m.sec, at, dmg, left: Math.max(0, Math.round(hp)) });
    if (hp <= 0) return { hits, fall: at, left: 0 };
  }
  return { hits, fall: null, left: Math.max(1, Math.round(hp)) };
}

export function raidBoss(tier) {
  const t = Math.max(1, Math.min(RAID_BOSSES.length, Math.floor(tier)));
  const recommended = 4 * Math.max(200, POWER_BANDS[t - 1]);
  return { ...RAID_BOSSES[t - 1], recommended, hp: Math.round(dpsOf(recommended / 4) * 4 * AVG * 40) };
}

/**
 * 레이드 전투 계산 (60초). members = [나, 파티원…] (각각 { id, cp, isMe, kit })
 * 자동 공격은 60초 내내, 터치·필살기 피해는 [0, reportSec) 에 고르게 나눈다.
 */
export function simulateRaid(boss, members, { seed, reportSec = RAID.durationSec, taps = 0, skills = 0 } = {}) {
  const T = RAID.durationSec;
  const until = Math.max(1, Math.min(T, Math.ceil(reportSec)));
  const inputs = capInputs({ taps, skills }, until, RAID);
  const meIdx = members.findIndex((m) => m.isMe);
  // 쓰러지면 그 뒤로는 내 피해가 없다. 파티원은 끝까지 싸운다
  const { fall, left } = raidWounds(boss.tier, members[meIdx].vit, seed);
  const series = members.map((m) => memberSeries(`${seed}|${m.id}`, m, T, 0, m.isMe && fall !== null ? fall : T));
  const myDps = dpsOf(members[meIdx].cp);
  const skillMult = members[meIdx].skillMult || SKILL_MULT;
  const bossMult = 1 + (members[meIdx].bossBonus || 0);
  const extraPerSec = ((inputs.taps * myDps * TAP_MULT + inputs.skills * myDps * skillMult) / until) * bossMult;
  const damage = new Array(members.length).fill(0);
  let total = 0;
  let killSec = null;
  for (let t = 0; t < T; t++) {
    if (fall !== null && t >= fall && members.length === 1) break; // 혼자 싸우다 쓰러지면 끝
    for (let i = 0; i < series.length; i++) {
      const d = series[i][t] + (i === meIdx && t < until && (fall === null || t < fall) ? extraPerSec : 0);
      damage[i] += d;
      total += d;
    }
    if (total >= boss.hp) {
      killSec = t + 1;
      break;
    }
  }
  return {
    win: killSec !== null,
    sec: killSec ?? (fall !== null && members.length === 1 ? fall : T),
    // 보스를 먼저 잡았으면 쓰러지지 않은 것
    fall: fall !== null && (killSec === null || killSec > fall) ? fall : null,
    hpLeft: left,
    total: Math.round(total),
    damage: members.map((m, i) => ({ id: m.id, name: m.name, isMe: Boolean(m.isMe), damage: Math.round(damage[i]) })),
    inputs,
  };
}

/** 레이드 상자 장비 등급 가중치: 1단계 고급 위주 → 10단계 영웅 20% · 전설 4% */
export function raidWeights(tier) {
  const f = (Math.max(1, Math.min(10, tier)) - 1) / 9;
  const r1 = (v) => Math.round(v * 10) / 10;
  return { common: 0, uncommon: r1(60 - 30 * f), rare: r1(33 + 13 * f), epic: r1(6.5 + 13.5 * f), legendary: r1(0.5 + 3.5 * f) };
}

export const RAID_SLOT_NAMES = { weapon: '대검', helmet: '투구', armor: '갑주', cape: '망토' };
export const RAID_WEAPON_NAMES = { sword: '대검', bow: '장궁', gun: '대포', staff: '지팡이' };

/* ── 요일 던전 ─────────────────────────────── */

export function dayDungeonFor(day) {
  return DAY_DUNGEONS[weekday(day)];
}

/** 분당 보석 수 (전투력 단계마다 +10%) */
export function gemRate(band) {
  return DAY_DUNGEON.gemsPerMin * (1 + DAY_DUNGEON.bandBonus * (band - 1));
}

/**
 * 사냥한 시간만큼 보석을 나눈다. count = 오늘 이미 받은 보석 수(색 뽑기 순번), frac = 이전 자투리
 * @returns {{ gems: Record<string, number>, whole, frac }}
 */
export function dungeonGems(day, seconds, band, { count = 0, frac = 0 } = {}) {
  const dg = dayDungeonFor(day);
  const raw = (Math.max(0, seconds) / 60) * gemRate(band) + frac;
  const whole = Math.floor(raw + 1e-9);
  const gems = {};
  for (let i = 0; i < whole; i++) {
    const color = dg.gems.length === 1 ? dg.gems[0] : createRng(`${WORLD_SEED}|dd|${day}|${count + i}`).pick(dg.gems);
    gems[color] = (gems[color] || 0) + 1;
  }
  return { gems, whole, frac: raw - whole };
}

/**
 * 이번 사냥에서 보석이 나오는 때(입장 후 몇 초)와 색. dungeonGems 와 똑같이 계산해서 정산 결과와 맞는다.
 * count · frac = 입장할 때의 오늘 받은 보석 수 · 자투리, maxSec = 이번에 사냥할 수 있는 시간
 * @returns {{ sec: number, gem: string }[]}
 */
export function dungeonDrops(day, band, { count = 0, frac = 0 } = {}, maxSec = DAY_DUNGEON.dailySec) {
  const dg = dayDungeonFor(day);
  const rate = gemRate(band);
  const whole = (sec) => Math.floor((Math.max(0, sec) / 60) * rate + frac + 1e-9);
  const out = [];
  for (let i = 0; i < 1000; i++) {
    let sec = Math.max(0, Math.ceil(((i + 1 - frac) * 60) / rate));
    while (sec > 0 && whole(sec - 1) >= i + 1) sec -= 1;
    while (whole(sec) < i + 1) sec += 1;
    if (sec > maxSec) break;
    const gem = dg.gems.length === 1 ? dg.gems[0] : createRng(`${WORLD_SEED}|dd|${day}|${count + i}`).pick(dg.gems);
    out.push({ sec, gem });
  }
  return out;
}

/** 보석 n개를 무작위 색으로 */
export function randomGems(rng, n, colors = GEM_ORDER) {
  const out = {};
  for (let i = 0; i < n; i++) {
    const c = rng.pick(colors);
    out[c] = (out[c] || 0) + 1;
  }
  return out;
}
