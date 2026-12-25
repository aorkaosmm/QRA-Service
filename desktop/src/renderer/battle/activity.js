// 지금 용사가 하는 일(레이드 · 필드 보스 · 요일 던전)과 그 장소 정보, 용사가 하는 말.
// Windows 작업표시줄 사냥 화면(battle.js)과 안드로이드의 하나뿐인 필드(field-sync.js)가 같이 쓴다.
import { RAID, GEMS, DAY_DUNGEON, fieldBossOn, bossLook } from '../../core/constants.js';
import { fieldBossWindow, memberFight, fightCasts, raidWounds, raidBoss, dayDungeonFor, dungeonDrops } from '../../core/adventure.js';
import { botKit } from '../../core/skills.js';
import { combatPower, powerBand } from '../../core/progression.js';
import { bossPatterns } from '../../core/boss-moves.js';
import { fieldBossRoomFor, partyMembers } from '../../core/engine.js';
import { dayKey, timeToMinutes } from '../../core/dates.js';
import { dailiesForDay, isDailyDone, timedItemsForDay } from '../../core/selectors.js';
import { RAID_THEMES, FIELD_BOSS_THEME } from './places.js';

/** 지금 활동 { kind, key } 또는 null. practice = 던전 탭의 연습 전투(상태에 없는 전투) { key, place, ended } */
export function activityNow(s, now = Date.now(), practice = null) {
  if (!s) return null;
  if (s.raid && s.raid.session) return { kind: 'raid', key: `raid:${s.raid.session.startedAt}` };
  const fb = s.fieldBoss;
  if (fb && fb.enteredAt && !fb.result && now < fieldBossWindow(fb.enteredAt).closeAt + 20000) return { kind: 'fieldBoss', key: `fb:${fb.enteredAt}` };
  if (s.dungeon && s.dungeon.activeSince) return { kind: 'day', key: `day:${s.dungeon.activeSince}` };
  const p = practice && practice.place;
  if (p && !practice.ended && now < p.startAt + p.T * 1000 + 3000) return { kind: 'fieldBoss', key: practice.key, practice: p };
  return null;
}

/** 보스전에서 용사가 처음 때리는 시각 (이때부터 내 피해가 들어간다). 던전 탭의 '이동 n초'도 이때 끝난다 */
export function hitAtOf(p) {
  return p.boss ? p.startAt + (p.fromSec || 0) * 1000 : p.arriveAt;
}

/**
 * 활동 → 장소 정보 (무대 · 입구 · 보스 · 파티원 · 초당 피해 기록).
 * series[i] = i번째 참가자(0 = 나)의 초당 피해(자동 시전 포함), 보스 피해 옵션까지 반영 (전투 결과 계산과 같다)
 * casts = 자동 시전 시각표 (fightCasts)
 */
export function buildPlace(s, a) {
  if (a.practice) return a.practice;
  if (a.kind === 'day') {
    const d = s.dungeon;
    const dg = dayDungeonFor(d.day);
    const leftSec = Math.max(0, DAY_DUNGEON.dailySec - (d.usedSec || 0));
    // 보석이 나오는 때 (정산과 같은 계산): 필드에서 용사 머리 위로 보석이 튀어 오른다
    const drops = dungeonDrops(d.day, powerBand(combatPower(s)), { count: d.count, frac: d.frac }, leftSec)
      .map((x) => ({ at: d.activeSince + x.sec * 1000, gem: x.gem }));
    return {
      kind: 'day', key: a.key, name: dg.name, gate: 'cave', theme: { sky: dg.sky, ground: dg.ground, accent: GEMS[dg.gems[0]].color },
      monster: dg.monster, gems: dg.gems, arriveAt: d.activeSince + 4000,
      endsAt: d.activeSince + leftSec * 1000, drops,
    };
  }
  if (a.kind === 'raid') {
    const ses = s.raid.session;
    const boss = raidBoss(ses.tier);
    const party = partyMembers(s, ses.party, s.raid.day);
    const members = [{ id: 'me', cp: ses.cp, isMe: true, bossBonus: ses.bossBonus || 0, kit: ses.kit || null }, ...party.map((m) => ({ ...m, kit: botKit(m.jobPath) }))];
    const seed = `${s.profile.seed}|raid|${ses.startedAt}`;
    // 보스에게 맞는 시각표 · 쓰러지면 그 뒤로 내 공격 없음 (엔진 계산과 같은 표)
    const wounds = raidWounds(ses.tier, ses.vit, seed);
    const fights = members.map((m) => memberFight(`${seed}|${m.id}`, m, RAID.durationSec, 0, m.isMe && wounds.fall !== null ? wounds.fall : RAID.durationSec));
    return {
      kind: 'raid', key: a.key, name: `레이드 ${ses.tier}단계`, gate: 'fort', theme: { ...(RAID_THEMES[boss.color] || RAID_THEMES.green), accent: '#ff9f43' },
      boss: { name: boss.name, ...bossLook(boss), skills: bossPatterns(boss.tier) }, hp: boss.hp, T: RAID.durationSec,
      startAt: ses.fightAt || ses.startedAt, fromSec: 0, arriveAt: ses.fightAt || ses.startedAt,
      series: fights.map((f) => f.series),
      casts: fightCasts(fights),
      allies: party.slice(0, 3),
      wounds,
    };
  }
  const fb = s.fieldBoss;
  const room = fieldBossRoomFor(s);
  const w = fieldBossWindow(fb.enteredAt);
  const boss = fieldBossOn(fb.enteredAt);
  const fights = room.members.map((m) => memberFight(`${room.seed}|${m.id}`, m, room.durationSec, m.isMe ? fb.enteredSec : 0));
  return {
    kind: 'fieldBoss', key: a.key, name: '필드 보스 맵', gate: 'arena', theme: { ...FIELD_BOSS_THEME, accent: '#ffd447' },
    boss: { name: boss.name, ...bossLook(boss), skills: bossPatterns(boss.id) }, hp: room.hp, T: room.durationSec,
    startAt: w.openAt, fromSec: fb.enteredSec, arriveAt: w.openAt + fb.enteredSec * 1000,
    series: fights.map((f) => f.series),
    casts: fightCasts(fights),
    allies: room.members.filter((m) => m.party && !m.isMe).slice(0, 3),
  };
}

/** 용사가 가끔 하는 말: 곧 있을 일정 · 남은 임무 */
export function chatterText(s, now = new Date()) {
  const today = dayKey(now.getTime(), s.settings.dayStartHour);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const short = (t) => (t.length > 14 ? `${t.slice(0, 13)}…` : t);
  const soon = timedItemsForDay(s, today)
    .map((i) => ({ ...i, m: timeToMinutes(i.time) }))
    .filter((i) => i.m >= nowMin && i.m - nowMin <= 60)
    .sort((a, b) => a.m - b.m)[0];
  if (soon) return soon.m === nowMin ? `지금! ${short(soon.title)}` : `${soon.m - nowMin}분 뒤 ${short(soon.title)}!`;
  const ds = dailiesForDay(s, today);
  const left = ds.filter((d) => !isDailyDone(d, today)).length;
  if (ds.length && !left) return '오늘 임무 완료! 최고예요!';
  if (left) return `오늘 임무 ${left}개 남았어요!`;
  return '오늘도 힘내요!';
}
