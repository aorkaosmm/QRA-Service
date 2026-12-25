import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createInitialState, applyAction, migrate } from '../src/core/engine.js';
import { FOCUS, focusXp, xpToNext } from '../src/core/constants.js';
import { importRows } from '../src/core/cal-import.js';
import { addDays, dayKey } from '../src/core/dates.js';
import { createRng } from '../src/core/rng.js';
import { runeOdds, rollRune, RUNE_IDS } from '../src/core/sockets.js';

const NOW = new Date(2027, 2, 10, 10, 0).getTime();
const today = dayKey(NOW, 0);
const act = (s, type, payload, now = NOW) => applyAction(s, { type, payload }, { now });
const fresh = () => createInitialState(NOW, { seed: 'cal' });

test('오늘의 집중: 하루 처음 5개만 경험치 보너스, 다음 날 다시 찬다', () => {
  let s = fresh();
  for (let i = 0; i < 8; i++) s = act(s, 'task/add', { type: 'todo', title: `일 ${i}`, date: today, difficulty: 'easy' }).state;
  const ids = s.tasks.slice(-8).map((t) => t.id);
  const got = ids.map((id) => { const r = act(s, 'task/toggle', { id, occurrence: today }); s = r.state; return r.events.find((e) => e.type === 'reward').focus; });
  assert.deepEqual(got.map((f) => (f ? f.n : 0)), [1, 2, 3, 4, 5, 0, 0, 0]);
  assert.equal(got[0].xp, focusXp(1));
  const next = NOW + 86400e3;
  const d2 = dayKey(next, 0);
  s = act(s, 'task/add', { type: 'todo', title: '내일', date: d2, difficulty: 'easy' }, next).state;
  assert.equal(act(s, 'task/toggle', { id: s.tasks.at(-1).id, occurrence: d2 }, next).events.find((e) => e.type === 'reward').focus.n, 1);
});

test('오늘의 집중: 취소하면 보너스까지 회수, 다시 체크해도 더 받지 못한다', () => {
  let s = fresh();
  const id = s.tasks[0].id;
  const total = (x) => { let t = x.hero.xp; for (let l = 1; l < x.hero.level; l++) t += xpToNext(l); return t; };
  s = act(s, 'task/toggle', { id, occurrence: today }).state;
  const a = total(s);
  assert.ok(a >= focusXp(1));
  for (let i = 0; i < 6; i++) s = act(s, 'task/toggle', { id, occurrence: today }).state;
  assert.equal(total(s), a);
  assert.equal(s.daily.focus, 1);
});

test('첫 할 일 하나로 바로 레벨이 오른다 (튜토리얼)', () => {
  for (let i = 0; i < 40; i++) {
    const s = createInitialState(NOW, { seed: `first${i}` });
    assert.equal(act(s, 'task/toggle', { id: s.tasks[0].id, occurrence: today }).state.hero.level, 2);
  }
  assert.equal(focusXp(99), FOCUS.cap);
});

const at = (d, h, m = 0) => new Date(2027, 2, d, h, m).getTime();
const rows = [
  { title: '회의', begin: at(11, 14), end: at(11, 15, 30), allDay: false },
  { title: '여행', begin: Date.UTC(2027, 2, 12), end: Date.UTC(2027, 2, 15), allDay: true },
  { title: '', begin: at(13, 22), end: at(14, 0), allDay: false },
  { title: '회의', begin: at(11, 14), end: at(11, 15, 30), allDay: false },
  { title: '깨진 줄', begin: null },
];
test('캘린더 줄 바꾸기: 종일 · 자정에 끝나는 일정 · 빈 제목 · 중복', () => {
  assert.deepEqual(importRows(rows).map(({ k, ...e }) => e), [
    { title: '회의', date: '2027-03-11', endDate: '2027-03-11', time: '14:00', endTime: '15:30' },
    { title: '여행', date: '2027-03-12', endDate: '2027-03-14', time: null, endTime: null },
    { title: '(제목 없음)', date: '2027-03-13', endDate: '2027-03-13', time: '22:00', endTime: '00:00' },
  ]);
  assert.deepEqual(importRows(null), []);
});

test('캘린더 맞추기: 더하기 · 없어진 것 내리기 · 지운 것과 고친 것 지키기', () => {
  const from = addDays(today, -7);
  const to = addDays(today, 180);
  const sync = (s, ev, dev = 'a', now = NOW) => act(s, 'cal/sync', { dev, events: ev, from, to }, now);
  const ev = importRows(rows);
  let s = fresh();
  const n0 = s.tasks.length;
  let r = sync(s, ev);
  s = r.state;
  assert.equal(r.events.find((e) => e.type === 'calSync').added, 3);
  assert.equal(sync(s, ev).events.find((e) => e.type === 'calSync').added, 0);
  assert.equal(sync(s, ev, 'b').state.tasks.length, n0 + 3, '다른 휴대폰에서 불러와도 겹치지 않는다');
  assert.equal(sync(s, [], 'b').state.tasks.length, n0 + 3, '다른 기기가 불러온 것은 지우지 않는다');
  // 앱에서 지운 일정은 다시 생기지 않는다
  s = act(s, 'task/delete', { id: s.tasks.find((t) => t.title === '여행').id }).state;
  s = migrate(JSON.parse(JSON.stringify(s)), NOW);
  assert.ok(!sync(s, ev).state.tasks.some((t) => t.title === '여행'));
  // 캘린더에서 없어지면 내리되, 앱에서 고친 것은 남긴다
  s = act(s, 'task/update', { id: s.tasks.find((t) => t.title === '회의').id, patch: { memo: '자료 챙기기' } }, NOW + 1000).state;
  r = sync(s, []);
  assert.deepEqual(r.state.tasks.filter((t) => t.ext).map((t) => t.title), ['회의']);
  // 직접 만든 일정은 건드리지 않는다
  assert.equal(act(s, 'cal/clear', {}).state.tasks.length, n0);
  assert.throws(() => act(s, 'cal/sync', { dev: 'a', events: ev, from: 'x', to }));
});

test('룬 확률표는 실제로 뽑는 비율과 같다', () => {
  const odds = Object.fromEntries(runeOdds(9, 3));
  const rng = createRng('odds');
  const cnt = {};
  for (let i = 0; i < 40000; i++) { const id = rollRune(rng, 9, 3); cnt[id] = (cnt[id] || 0) + 1; }
  assert.deepEqual(Object.keys(odds), RUNE_IDS.slice(2, 9));
  for (const [id, v] of Object.entries(odds)) assert.ok(Math.abs((cnt[id] / 40000) * 100 - v) < 1, id);
});
