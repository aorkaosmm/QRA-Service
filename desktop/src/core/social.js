// 소셜(길드 · 파티 · 친구): 모임 정의와 공용 스케쥴 계산.
// 공용 스케쥴 = 내가 올린 일정(저장 데이터 social.shared: 직접 쓴 것 + 내 일정에서 공유한 것) + 다른 사람이 올린 일정(world.js).
// 엔진(저장 · 검사)과 화면(날짜별 목록)이 같이 쓴다.

import { addDays } from './dates.js';
import { occurrenceStart } from './selectors.js';
import { circleSchedule } from './world.js';

export const CIRCLES = [
  { key: 'guild', label: '길드', icon: 'crown' },
  { key: 'party', label: '파티', icon: 'party' },
  { key: 'friends', label: '친구', icon: 'friend' },
];
const botGate = { on: false };
/** 테스트용: 가상 모임원 일정 보이기 */
export function setBotSchedules(v) { botGate.on = Boolean(v); }
export const CIRCLE_KEYS = CIRCLES.map((c) => c.key);
export const circleLabel = (key) => (CIRCLES.find((c) => c.key === key) || { label: '' }).label;
/** 친구 최대 수 */
export const FRIEND_MAX = 30;
/** 공용 스케쥴에 올릴 수 있는 내 일정 수 (모든 모임 합계) */
export const SHARED_MAX = 200;
/** 공용 스케쥴 목록: 오늘부터 며칠 */
export const BOARD_DAYS = 14;
/** 지난 공용 일정(반복 없는 것)은 이만큼 지나면 정리 */
export const SHARED_KEEP_DAYS = 30;

/** 내가 올린 공용 일정 중 지금 이 모임에서 보이는 것 (길드는 지금 길드에 올린 것만) */
export function mySharedFor(state, circle) {
  const social = state.social || {};
  return (social.shared || []).filter((e) => e.circle === circle && (circle !== 'guild' || (Boolean(social.guild) && e.guild === social.guild)));
}

/** 내 일정(taskId)이 공유된 모임들 (지금 보이는 것만) */
export function sharedCirclesOf(state, taskId) {
  return CIRCLE_KEYS.filter((k) => mySharedFor(state, k).some((e) => e.taskId === taskId));
}

/** [from, from+days) 안에 보일 날: 반복 포함 회차 시작일, 첫날은 걸쳐 있는 여러 날 일정도 */
function showDays(entry, from, days) {
  const out = [];
  for (let i = 0; i < days; i++) {
    const day = addDays(from, i);
    const start = occurrenceStart(entry, day);
    if (start && (start === day || i === 0)) out.push(day);
  }
  return out;
}

const minutes = (t) => (t ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)) : -1);

/**
 * 공용 스케쥴: today 부터 days 일 동안 모임에 올라온 일정 (내 것 + 다른 사람 것) → 날짜별 묶음.
 * 같은 날 안에서는 종일 → 시간 순, 같은 시각이면 내 것이 먼저.
 * @returns {Array<{ day, items: Array<{ key, entry, day, mine, linked, by }> }>}
 */
export function circleBoard(state, circle, today, { days = BOARD_DAYS, others: live = null } = {}) {
  const social = state.social || {};
  const items = [];
  for (const e of mySharedFor(state, circle)) {
    for (const day of showDays(e, today, days)) items.push({ key: `me:${e.id}:${day}`, entry: e, day, mine: true, linked: Boolean(e.taskId), by: null });
  }
  // 다른 사람 일정: 테스트용 가상 모임원 (라이브 서버 일정은 아래 opts.others)
  let others = [];
  if (botGate.on) {
    if (circle === 'guild' && social.guild) others = circleSchedule('guild', { guild: social.guild, from: today, days });
    else if (circle === 'party') others = circleSchedule('party', { members: social.party || [], from: today, days });
    else if (circle === 'friends') others = circleSchedule('friends', { members: social.friends || [], from: today, days });
  }
  for (const e of others) items.push({ key: e.id, entry: e, day: e.date, mine: false, linked: false, by: e.by });
  // 라이브 서버: 모임원이 올린 일정 (서버가 내 길드 · 파티 · 친구 것만 준다)
  for (const r of live || []) {
    if (!r || r.circle !== circle || !r.data || !r.by) continue;
    for (const day of showDays(r.data, today, days)) items.push({ key: `o:${r.owner}:${r.data.id}:${day}`, entry: r.data, day, mine: false, linked: false, by: r.by });
  }
  items.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0)
    || minutes(a.entry.time) - minutes(b.entry.time)
    || (a.mine === b.mine ? 0 : a.mine ? -1 : 1));
  const groups = [];
  for (const it of items) {
    const last = groups[groups.length - 1];
    if (last && last.day === it.day) last.items.push(it);
    else groups.push({ day: it.day, items: [it] });
  }
  return groups;
}

/** 공용 스케쥴 한 줄 찾기 (화면에서 누른 줄의 key) */
export function boardItem(state, circle, today, key, opts) {
  for (const g of circleBoard(state, circle, today, opts)) {
    const it = g.items.find((x) => x.key === key);
    if (it) return it;
  }
  return null;
}
