// 안드로이드: 하나뿐인 필드(네이티브 Field)와 앱을 잇는다.
// 앱 아래 필드화면 · 라이브 배경화면 · 화면 위 용사 · 홈 위젯은 모두 네이티브가 움직이는 같은 필드를 그린다.
// 앱은 용사 능력치 · 지금 활동(던전 · 레이드 · 필드 보스) · 보상 같은 일을 알려 주고, 사냥 기록과 체력을 받아 온다.
import { heroStats } from '../../desktop/src/core/progression.js';
import { BATTLE, DAY_DUNGEON } from '../../desktop/src/core/constants.js';
import { dayKey } from '../../desktop/src/core/dates.js';
import { activityNow, buildPlace, chatterText } from '../../desktop/src/renderer/battle/activity.js';
import { ATTACKS, autoSkillOf, elemGlow } from '../../desktop/src/core/skills.js';
import { fieldProgress, monsterById, MONSTER_PROJ } from '../../desktop/src/core/field-stages.js';
import { MONSTER_ARCHS, MONSTER_PALETTES } from '../../desktop/src/shared/monsters.js';

const SLOTS = ['weapon', 'helmet', 'armor', 'cape'];

/** 자동 시전 스킬 → 필드가 움직일 모양 (이름 · 메커니즘 · 색 · 재사용 대기 · 배율 · 닿는 거리) */
export const autoForField = (a) => ({
  job: a.job, name: a.name, mech: a.mech, color: a.color, color2: a.color2, cd: a.cd, mult: a.mult, reach: a.reach,
});

/** 몬스터 대표 색 · 밝은 색 (터질 때 조각, battle.js 의 mobMain · mobLight) */
function mobColors(id) {
  const p = MONSTER_PALETTES[id] || {};
  const main = p.b || p.a || p.g || '#ffffff';
  return { main, light: p.l || p.w || main };
}

/** 단계 몬스터 → 필드가 쓸 모양 (능력치 · 체형 움직임 · 원거리 사거리 · 투사체) */
const monForField = (m) => m && ({
  id: m.id, name: m.name, arch: m.arch, move: (MONSTER_ARCHS[m.arch] || MONSTER_ARCHS.slime).move, h: (MONSTER_ARCHS[m.arch] || MONSTER_ARCHS.slime).h,
  role: m.role, hp: m.hp, atk: m.atk, def: m.def, speed: m.speed || 1,
  range: m.range || 0, shotCd: m.shotCd || 0, proj: m.proj || '', projColor: m.projColor || '', ...mobColors(m.id),
});

/**
 * 지금 사냥터 단계: 몬스터 3종 · 보스(스킬) · 처치 수 · 동전 값 · 배경 색 · 투사체 모양 (field-stages.js)
 * 보스는 처치 수(kills + 필드가 아직 넘기지 않은 처치)가 target 을 넘으면 필드에 나온다
 */
export function stageForField(s) {
  const { stage, kills, target } = fieldProgress(s);
  const b = stage.boss;
  return {
    n: stage.n, name: stage.name, level: stage.level, kills, target, coin: stage.coin, coinCap: stage.coinCap,
    theme: stage.theme,
    monsters: stage.monsters.map(monForField),
    boss: { ...monForField({ ...b, role: 'boss', speed: 1 }), crown: Boolean(b.crown), horns: Boolean(b.horns), skill: { ...b.skill } },
    summon: b.skill.kind === 'summon' ? monForField(monsterById(b.skill.monster)) : null,
    projs: MONSTER_PROJ,
  };
}

/**
 * 필드에 넘길 용사 정보 (능력치 · 장비 · 할 말 · 오늘 남은 동전 · 슬라임 나오는 빠르기)
 * + 직업 전투 방식: 기본 공격(근접 · 원거리 사거리), 무기 계열별 공격(파티원), 자동 시전 스킬, 패시브(공격 속도 · 이동 · 회복 · 흡혈 · 회피 · 처치 회복 · 연속 시전), 원소 빛깔
 */
export function fieldSetup(s, now = Date.now()) {
  const st = heroStats(s);
  const gear = {};
  for (const slot of SLOTS) gear[slot] = st.gear[slot] ? st.gear[slot].rarity : null;
  gear.weaponType = st.gear.weapon ? st.gear.weapon.weaponType || 'sword' : null;
  // 직업: 2차 망토 · 3차 발밑 오라 (sprites.json 의 jobs 표)
  gear.job = st.job ? st.job.id : null;
  const today = dayKey(now, s.settings.dayStartHour);
  const used = s.daily && s.daily.day === today ? s.daily.coins : 0;
  const rate = BATTLE.spawnRates[s.settings.spawnRate] || BATTLE.spawnRates.normal;
  const stage = stageForField(s);
  return {
    maxHp: st.maxHp, atk: st.atk, def: st.def, level: st.level, crit: st.critChance, critMult: st.critMult,
    name: s.profile.name, chatter: chatterText(s, new Date(now)), coinsLeft: Math.max(0, stage.coinCap - used),
    stage,
    gear, spawn: { min: rate.interval[0], max: rate.interval[1], alive: rate.max },
    attack: st.attack, attacks: ATTACKS,
    passive: {
      aspd: st.aspd || 0, move: st.move || 0, regen: st.regen || 0, leech: st.leech || 0,
      dodge: st.dodge || 0, onKill: st.onKill || 0, multicast: st.multicast || 0,
    },
    glow: elemGlow(st) || '',
    autos: (st.autos || []).map(autoForField),
  };
}

/**
 * 장소 정보(buildPlace 모양) → 필드에 넘길 모양. 보스전은 초마다 모두의 피해 합 · 큰 피해 둘(자동 시전 피해는 빼고) · 그중 내 것,
 * 보스의 고유 스킬 2개(boss.skills), 보이는 사람(나 · 파티원 3명)의 자동 시전 시각표 casts = [[초, 누구, 피해, 직업], ...]과 그 스킬 모양.
 * 요일 던전은 보석이 나오는 때 drops = [[시각, 보석], ...]
 */
export function placeForField(p) {
  const out = { kind: p.kind, key: p.key, name: p.name, gate: p.gate, theme: p.theme, arriveAt: p.arriveAt };
  if (!p.boss) {
    return {
      ...out, monster: p.monster, gems: p.gems, startAt: p.arriveAt, endsAt: p.endsAt || 0,
      drops: (p.drops || []).map((x) => [x.at, x.gem]),
    };
  }
  const perSec = [];
  const top2 = [];
  const topMine = [];
  const castAt = new Map();
  for (const c of p.casts || []) castAt.set(`${c.who}|${c.sec}`, (castAt.get(`${c.who}|${c.sec}`) || 0) + c.dmg);
  for (let k = 0; k < p.T; k++) {
    let sum = 0;
    const hits = [];
    p.series.forEach((arr, i) => {
      const all = arr[k] || 0;
      sum += all;
      // 초당 숫자는 기본 공격만 (자동 시전 피해는 스킬 숫자로 따로 뜬다)
      const d = all - (castAt.get(`${i}|${k}`) || 0);
      if (d > 0) hits.push({ i, d });
    });
    hits.sort((a, b) => b.d - a.d);
    perSec.push(Math.round(sum));
    top2.push([hits[0] ? Math.round(hits[0].d) : 0, hits[1] ? Math.round(hits[1].d) : 0]);
    topMine.push(hits.slice(0, 2).findIndex((x) => x.i === 0));
  }
  const allies = (p.allies || []).map((m) => ({ ...(m.gear || {}), job: m.job || null }));
  const casts = (p.casts || []).filter((c) => c.job && c.who <= Math.min(3, allies.length)).map((c) => [c.sec, c.who, Math.round(c.dmg), c.job]);
  const castSkills = {};
  for (const c of casts) {
    if (castSkills[c[3]]) continue;
    const a = autoSkillOf(c[3]);
    if (a) castSkills[c[3]] = autoForField(a);
  }
  return {
    ...out, boss: p.boss, hp: p.hp, T: p.T, startAt: p.startAt, fromSec: p.fromSec, perSec, top2, topMine, allies, casts, castSkills,
  };
}

/** 지금 활동 { key, sig, build() }: 던전 탭의 연습 전투(상태에 없는 전투)도 */
function currentActivity(s, fight, now = Date.now()) {
  const practice = fight && fight.practice ? { key: fight.key, place: fight.practice, ended: fight.ended } : null;
  const a = activityNow(s, now, practice);
  if (!a) return null;
  const d = s.dungeon;
  const sig = a.kind === 'day' ? `${a.key}|${d.activeSince + Math.max(0, DAY_DUNGEON.dailySec - (d.usedSec || 0)) * 1000}` : a.key;
  return { key: a.key, sig, build: () => placeForField(buildPlace(s, a)) };
}

const itemOf = (it) => (it ? { slot: it.slot, rarity: it.rarity, weaponType: it.weaponType || '', name: it.name || '' } : null);

/** 앱에서 생긴 일 → 필드가 보여 줄 일 */
export function fieldEvents(ev) {
  switch (ev.type) {
    case 'reward': {
      const out = [{ type: 'reward', xp: ev.xp || 0, gold: ev.gold || 0, heal: ev.heal || 0, item: itemOf(ev.item) }];
      if (ev.source === 'perfect') out.push({ type: 'say', text: '퍼펙트 데이! 보너스 상자다!', life: 4 });
      return out;
    }
    case 'levelUp': return ev.item ? [{ type: 'levelUp' }, { type: 'reward', item: itemOf(ev.item) }] : [{ type: 'levelUp' }];
    case 'potion': return [{ type: 'potion' }];
    case 'customReward': {
      const t = ev.title || '';
      return [{ type: 'say', text: `「${t.length > 10 ? `${t.slice(0, 9)}…` : t}」 즐겨요!`, life: 4, sparkle: true, cheer: true }];
    }
    case 'equip': return [{ type: 'equip', rarity: ev.item ? ev.item.rarity : 'common' }];
    case 'replaced': return [{ type: 'replaced' }];
    case 'raidResult': return [{ type: 'result', kind: 'raid', win: Boolean(ev.win), giveUp: Boolean(ev.giveUp) }];
    case 'fieldBossResult': return [{ type: 'result', kind: 'fieldBoss', rank: ev.rank || 0, killed: Boolean(ev.killed) }];
    case 'dungeonResult': return [{ type: 'result', kind: 'day', count: ev.count || 0 }];
    // 사냥터: 단계 보스 처치 → 다음 단계 · 사냥 경험치 · 몬스터가 떨어뜨린 장비(상자)
    case 'fieldStage': return [{ type: 'fieldStage', from: ev.from, to: ev.to, name: ev.name || '', boss: ev.boss || '', final: Boolean(ev.final) }];
    case 'fieldXp': return [{ type: 'fieldXp', xp: ev.xp || 0 }];
    case 'fieldLoot': return (ev.items || []).map((it) => ({ type: 'reward', xp: 0, gold: 0, heal: 0, item: itemOf(it) }));
    default: return [];
  }
}

/**
 * 연결 시작. bridge = WidgetBridge 플러그인, strip = 웹 화면에서 필드화면 자리(#battle-strip)
 * 웹 화면은 이 자리를 투명하게 비워 두고, 그 뒤에 깔린 네이티브 필드가 보인다.
 */
export function startFieldSync({ api, bridge, getState, strip }) {
  const call = (method, args) => Promise.resolve(bridge[method](args)).catch(() => null);
  let setupSig = '';
  let actSig = null;
  let actKey = null;
  let extraSent = { key: null, extra: -1 };
  let hpSig = '';
  let rectSig = '';

  const sendSetup = () => {
    const s = getState();
    if (!s) return;
    const setup = fieldSetup(s);
    const sig = JSON.stringify(setup);
    if (sig === setupSig) return;
    setupSig = sig;
    call('fieldSetup', { setup });
  };

  const sendActivity = () => {
    const s = getState();
    if (!s) return;
    const a = currentActivity(s, window.__calendarRpgFight);
    const sig = a ? a.sig : '';
    if (sig === actSig) return;
    actSig = sig;
    actKey = a ? a.key : null;
    extraSent = { key: null, extra: -1 };
    call('fieldActivity', { activity: a ? a.build() : null });
  };

  // 던전 탭의 터치 · 필살기 피해 → 필드의 보스 체력에도
  const sendExtra = () => {
    const f = window.__calendarRpgFight;
    if (!f || !f.key || f.key !== actKey) return;
    const extra = Math.round(f.inp.taps * f.tapDmg + f.inp.skills * f.skillDmg);
    if (extraSent.key === f.key && extraSent.extra === extra) return;
    extraSent = { key: f.key, extra };
    call('fieldEvent', { event: { type: 'bossExtra', key: f.key, extra } });
  };

  // 필드에서 잡은 슬라임 · 동전 · 쓰러짐 기록과 체력 받아 오기
  let taking = false;
  const take = async () => {
    if (taking) return;
    taking = true;
    try {
      const r = await call('fieldTake');
      if (!r) return;
      const rep = r.report || {};
      if (rep.kills || rep.kings || rep.coins || rep.faints || rep.dgKills || rep.boss) {
        await api.battleReport({
          kills: rep.kills || 0, kings: rep.kings || 0, coins: rep.coins || 0, faints: rep.faints || 0, dgKills: rep.dgKills || 0,
          // 사냥터: 지금 단계에서 잡은 수 · 그 단계 · 쓰러뜨린 단계 보스
          fieldKills: rep.fieldKills || 0, stage: rep.stage || undefined, boss: rep.boss || 0,
        });
      }
      const st = r.status;
      if (st && api.reportHp) {
        const hp = { hp: st.hp, maxHp: st.maxHp, fainted: Boolean(st.fainted), inn: Boolean(st.inn), place: st.place || 'field' };
        const sig = JSON.stringify(hp);
        if (sig !== hpSig) {
          hpSig = sig;
          api.reportHp(hp);
        }
      }
    } finally {
      taking = false;
    }
  };

  // 필드화면 자리 (CSS 픽셀, 테두리 안쪽)와 앱 바탕색
  const sendRect = () => {
    if (!strip) return;
    const b = strip.getBoundingClientRect();
    const bg = getComputedStyle(document.body).getPropertyValue('--bg').trim() || '#17151f';
    const rect = {
      x: Math.round((b.left + strip.clientLeft) * 100) / 100,
      y: Math.round((b.top + strip.clientTop) * 100) / 100,
      w: strip.clientWidth,
      h: strip.clientHeight,
      bg,
    };
    const sig = JSON.stringify(rect);
    if (sig === rectSig) return;
    rectSig = sig;
    call('fieldRect', rect);
  };

  // 필드화면을 누르면 같은 필드에 닿는다: 슬라임은 맞고, 용사는 말하고, 보스전이면 공격
  if (strip) {
    strip.addEventListener('pointerdown', async (e) => {
      if (e.target.closest('#chat-dock')) return;
      const b = strip.getBoundingClientRect();
      const r = await call('fieldTap', { x: e.clientX - b.left - strip.clientLeft, y: e.clientY - b.top - strip.clientTop });
      const f = window.__calendarRpgFight;
      if (r && r.hit === 'boss' && f && f.tap && f.key === actKey) f.tap();
    });
    if (window.ResizeObserver) new ResizeObserver(sendRect).observe(strip);
  }
  window.addEventListener('resize', sendRect);
  if (window.visualViewport) window.visualViewport.addEventListener('resize', sendRect);

  api.onState(() => {
    sendSetup();
    sendActivity();
  });
  api.onEvents((events) => {
    for (const ev of events) for (const out of fieldEvents(ev)) call('fieldEvent', { event: out });
  });

  sendRect();
  sendSetup();
  sendActivity();
  setInterval(() => {
    sendActivity();
    sendExtra();
  }, 250);
  setInterval(() => {
    if (document.visibilityState !== 'hidden') take();
  }, 500);
  setInterval(() => {
    sendSetup();
    sendRect();
  }, 15000);
  return { take, sendRect, sendSetup, sendActivity };
}
