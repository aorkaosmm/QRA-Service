import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createInitialState, applyAction, migrate, ActionError } from '../src/core/engine.js';
import { normalizeUrl, isWebUrl, linkLabel, URL_MAX } from '../src/core/links.js';
import {
  CIRCLE_KEYS, FRIEND_MAX, SHARED_KEEP_DAYS, circleBoard, boardItem, mySharedFor, sharedCirclesOf,
} from '../src/core/social.js';
import { circleSchedule, isOnline, searchPlayers, worldPlayers, GUILDS } from '../src/core/world.js';
import { addDays } from '../src/core/dates.js';
import { setSocialOpen } from '../src/core/engine.js';
import { setBotSchedules } from '../src/core/social.js';
// 이 테스트들은 서버 연결 뒤의 길드 · 파티 · 친구 규칙을 본다 (가상 플레이어로)
setSocialOpen(true);
setBotSchedules(true);

// 2026-12-07(월) 오전 10시
const at = (h, m = 0, d = 7, mo = 11) => new Date(2026, mo, d, h, m, 0).getTime();
const NOW = at(10);
const TODAY = '2026-12-07';
const fresh = () => createInitialState(NOW, { seed: 'social-seed' });
const act = (s, type, payload, now = NOW) => applyAction(s, { type, payload }, { now });
const run = (s, type, payload, now = NOW) => act(s, type, payload, now).state;
const players = worldPlayers();

/* ── 링크 ─────────────────────────────── */

test('링크 다듬기: 스킴이 없으면 https, 웹 주소가 아니면 거절', () => {
  assert.equal(normalizeUrl(''), '');
  assert.equal(normalizeUrl('   '), '');
  assert.equal(normalizeUrl(null), '');
  assert.equal(normalizeUrl('naver.com'), 'https://naver.com/');
  assert.equal(normalizeUrl(' https://www.Example.com/a?b=1#c '), 'https://www.example.com/a?b=1#c');
  assert.equal(normalizeUrl('http://example.com'), 'http://example.com/');
  assert.equal(normalizeUrl('localhost:3000/x'), 'https://localhost:3000/x');
  assert.equal(normalizeUrl('192.168.0.10:8080'), 'https://192.168.0.10:8080/');
  assert.equal(normalizeUrl('//cdn.example.com/a'), 'https://cdn.example.com/a');
  assert.equal(normalizeUrl('meet.google.com/abc-defg-hij'), 'https://meet.google.com/abc-defg-hij');
  for (const bad of ['javascript:alert(1)', 'JavaScript:alert(1)', 'file:///etc/hosts', 'data:text/html,<b>x</b>', 'mailto:a@b.com',
    'ftp://example.com/a', 'intent://scan#Intent;end', 'hello', 'a b.com', 'https://user:pw@example.com/', 'http://']) {
    assert.equal(normalizeUrl(bad), null, bad);
  }
  assert.equal(normalizeUrl(`https://example.com/${'a'.repeat(URL_MAX)}`), null);
  assert.equal(isWebUrl('https://example.com/x'), true);
  assert.equal(isWebUrl('naver.com'), false);
  assert.equal(isWebUrl('javascript:alert(1)'), false);
  assert.equal(isWebUrl(undefined), false);
  assert.equal(linkLabel('https://www.naver.com/abc'), 'naver.com');
  assert.equal(linkLabel('https://meet.example.com/x'), 'meet.example.com');
});

test('일정 · 할 일 · 일일임무에 링크를 넣을 수 있고 웹 주소만 받는다', () => {
  let s = fresh();
  s = run(s, 'task/add', { type: 'event', title: '팀 회의', date: TODAY, time: '15:00', url: 'meet.example.com/abc' });
  const t = s.tasks.find((x) => x.title === '팀 회의');
  assert.equal(t.url, 'https://meet.example.com/abc');
  assert.throws(() => act(s, 'task/add', { title: '나쁜 링크', date: TODAY, url: 'javascript:alert(1)' }), ActionError);
  assert.throws(() => act(s, 'task/update', { id: t.id, patch: { url: 'file:///etc/hosts' } }), /웹 주소만/);
  assert.throws(() => act(s, 'task/add', { title: '긴 링크', date: TODAY, url: `https://a.com/${'x'.repeat(URL_MAX)}` }), /너무 길어요/);
  s = run(s, 'task/update', { id: t.id, patch: { url: '' } });
  assert.equal(s.tasks.find((x) => x.id === t.id).url, '');
  s = run(s, 'daily/add', { title: '영어 강의', days: [1, 3, 5], url: 'https://lecture.example.com/day' });
  const d = s.dailies.find((x) => x.title === '영어 강의');
  assert.equal(d.url, 'https://lecture.example.com/day');
  s = run(s, 'daily/update', { id: d.id, patch: { url: 'study.example.com' } });
  assert.equal(s.dailies.find((x) => x.id === d.id).url, 'https://study.example.com/');
  // 처음 만든 상태의 일정 · 일일임무에도 url 칸이 있다
  assert.ok(fresh().tasks.every((x) => x.url === ''));
  assert.ok(fresh().dailies.every((x) => x.url === ''));
});

/* ── 친구 ─────────────────────────────── */

test('친구 추가 · 삭제 · 최대 인원', () => {
  let s = fresh();
  const [a, b] = players;
  const r = act(s, 'friend/add', { id: a.id });
  s = r.state;
  assert.deepEqual(s.social.friends, [a.id]);
  assert.deepEqual(r.events.find((e) => e.type === 'friend'), { type: 'friend', action: 'add', id: a.id, name: a.name });
  assert.throws(() => act(s, 'friend/add', { id: a.id }), /이미 친구/);
  assert.throws(() => act(s, 'friend/add', { id: 'nobody' }), /찾을 수 없어요/);
  s = run(s, 'friend/add', { id: b.id });
  s = run(s, 'friend/remove', { id: a.id });
  assert.deepEqual(s.social.friends, [b.id]);
  assert.throws(() => act(s, 'friend/remove', { id: a.id }), /친구가 아니에요/);
  for (const p of players.slice(2, 2 + FRIEND_MAX - 1)) s = run(s, 'friend/add', { id: p.id });
  assert.equal(s.social.friends.length, FRIEND_MAX);
  assert.throws(() => act(s, 'friend/add', { id: players[FRIEND_MAX + 5].id }), /30명까지/);
  // 이름으로 찾기
  const found = searchPlayers(a.name.slice(0, 2), TODAY, { limit: 50 });
  assert.ok(found.some((p) => p.id === a.id));
  assert.deepEqual(searchPlayers('', TODAY), []);
  assert.equal(isOnline(a.id, TODAY, 10), isOnline(a.id, TODAY, 10));
});

/* ── 공용 스케쥴 ─────────────────────────────── */

test('공용 스케쥴에 직접 쓰기 · 고치기 · 내리기 (길드는 가입해야)', () => {
  let s = fresh();
  assert.throws(() => act(s, 'shared/add', { circle: 'guild', title: '모임', date: TODAY }), /길드에 가입하면/);
  assert.throws(() => act(s, 'shared/add', { circle: 'club', title: '모임', date: TODAY }), /어느 공용 스케쥴/);
  assert.throws(() => act(s, 'shared/add', { circle: 'party', title: '모임', date: TODAY, url: 'javascript:x' }), /웹 주소만/);
  s = run(s, 'shared/add', { circle: 'party', title: '레이드 같이 가요', date: TODAY, time: '21:00', url: 'naver.com', memo: '디코 모여요' });
  const e = s.social.shared[0];
  assert.equal(e.circle, 'party');
  assert.equal(e.guild, null);
  assert.equal(e.taskId, null);
  assert.equal(e.url, 'https://naver.com/');
  assert.equal(e.time, '21:00');
  assert.equal(e.memo, '디코 모여요');
  s = run(s, 'shared/update', { id: e.id, patch: { title: '레이드 5단계 같이 가요', time: '22:00', url: '' } });
  const e2 = s.social.shared[0];
  assert.equal(e2.title, '레이드 5단계 같이 가요');
  assert.equal(e2.time, '22:00');
  assert.equal(e2.url, '');
  assert.equal(e2.memo, '디코 모여요');
  // 길드: 가입하면 그 길드에만 보인다
  s = run(s, 'guild/join', { id: GUILDS[0].id });
  s = run(s, 'shared/add', { circle: 'guild', title: '아침 출석', date: TODAY, time: '06:00', repeat: 'weekly' });
  const g = s.social.shared.find((x) => x.circle === 'guild');
  assert.equal(g.guild, GUILDS[0].id);
  assert.equal(mySharedFor(s, 'guild').length, 1);
  s = run(s, 'guild/join', { id: GUILDS[1].id });
  assert.equal(mySharedFor(s, 'guild').length, 0, '옮긴 길드에는 예전 길드 일정이 안 보인다');
  assert.ok(s.social.shared.some((x) => x.id === g.id), '예전 길드 일정은 저장에 남는다');
  s = run(s, 'guild/leave', {});
  assert.equal(mySharedFor(s, 'guild').length, 0);
  s = run(s, 'shared/delete', { id: e.id });
  assert.ok(!s.social.shared.some((x) => x.id === e.id));
  assert.throws(() => act(s, 'shared/delete', { id: e.id }), /찾을 수 없어요/);
});

test('내 일정 공유: 원래 일정을 고치면 같이 바뀌고, 지우면 같이 내려간다', () => {
  let s = fresh();
  s = run(s, 'task/add', { type: 'event', title: '스터디', date: TODAY, time: '19:00', url: 'study.example.com', memo: '3층', share: ['party'] });
  const t = s.tasks.find((x) => x.title === '스터디');
  assert.deepEqual(sharedCirclesOf(s, t.id), ['party']);
  const linked = s.social.shared.find((x) => x.taskId === t.id);
  assert.equal(linked.url, 'https://study.example.com/');
  assert.equal(linked.memo, '3층');
  assert.throws(() => act(s, 'shared/share', { taskId: t.id, circle: 'party' }), /이미 파티 공용 스케쥴/);
  assert.throws(() => act(s, 'shared/update', { id: linked.id, patch: { title: 'x' } }), /원래 일정에서 고쳐요/);
  assert.throws(() => act(s, 'task/update', { id: t.id, patch: { share: ['guild'] } }), /길드에 가입하면/);
  const r = act(s, 'shared/share', { taskId: t.id, circle: 'friends' });
  s = r.state;
  assert.deepEqual(r.events.find((e) => e.type === 'shared'), { type: 'shared', action: 'share', circle: 'friends', title: '스터디' });
  assert.deepEqual(sharedCirclesOf(s, t.id), ['party', 'friends']);
  // 원래 일정 고치기 → 공유한 일정도
  s = run(s, 'task/update', { id: t.id, patch: { title: '스터디 (장소 변경)', time: '20:00', url: 'new.example.com' } }, NOW + 1000);
  for (const x of s.social.shared.filter((y) => y.taskId === t.id)) {
    assert.equal(x.title, '스터디 (장소 변경)');
    assert.equal(x.time, '20:00');
    assert.equal(x.url, 'https://new.example.com/');
    assert.equal(x.updatedAt, NOW + 1000);
  }
  // share 로 공유할 모임을 정확히 맞춘다
  s = run(s, 'task/update', { id: t.id, patch: { share: ['friends'] } });
  assert.deepEqual(sharedCirclesOf(s, t.id), ['friends']);
  s = run(s, 'task/update', { id: t.id, patch: { share: [] } });
  assert.deepEqual(sharedCirclesOf(s, t.id), []);
  s = run(s, 'shared/share', { taskId: t.id, circle: 'party' });
  // 공유 취소는 원래 일정을 지우지 않는다
  const sh = s.social.shared.find((x) => x.taskId === t.id);
  s = run(s, 'shared/delete', { id: sh.id });
  assert.ok(s.tasks.some((x) => x.id === t.id));
  s = run(s, 'shared/share', { taskId: t.id, circle: 'party' });
  s = run(s, 'task/delete', { id: t.id });
  assert.equal(s.social.shared.filter((x) => x.taskId === t.id).length, 0, '일정을 지우면 공유도 내려간다');
});

test('지난 공용 일정 정리 (반복 일정은 남긴다) · 예전 저장 파일', () => {
  let s = fresh();
  s = run(s, 'shared/add', { circle: 'party', title: '옛날 모임', date: TODAY });
  s = run(s, 'shared/add', { circle: 'friends', title: '매주 모임', date: TODAY, repeat: 'weekly' });
  const later = at(10, 0, 7 + SHARED_KEEP_DAYS, 11);
  s = run(s, 'friend/add', { id: players[0].id }, later);
  assert.ok(s.social.shared.some((x) => x.title === '옛날 모임'), '30일째 날은 아직 남는다');
  s = run(s, 'friend/remove', { id: players[0].id }, at(10, 0, 8 + SHARED_KEEP_DAYS, 11));
  assert.ok(!s.social.shared.some((x) => x.title === '옛날 모임'));
  assert.ok(s.social.shared.some((x) => x.title === '매주 모임'));

  const old = fresh();
  delete old.social.friends;
  delete old.social.shared;
  for (const t of old.tasks) delete t.url;
  let m = migrate(old, NOW);
  assert.deepEqual(m.social.friends, []);
  assert.deepEqual(m.social.shared, []);
  assert.ok(m.tasks.every((t) => t.url === ''));
  const keep = old.tasks[0];
  old.social.friends = [players[1].id, players[1].id, 'nobody', 42];
  old.social.shared = [
    null,
    { circle: 'club', title: 'x', date: TODAY },
    { circle: 'party', title: '   ', date: TODAY },
    { circle: 'party', title: '바른 일정', date: TODAY, url: 'javascript:alert(1)', time: '25:00', repeat: 'daily' },
    { id: 'sh_keep', circle: 'friends', title: '공유한 일정', date: TODAY, taskId: keep.id, url: 'https://ok.example.com/' },
    { id: 'sh_gone', circle: 'friends', title: '지운 일정', date: TODAY, taskId: 't_missing' },
    { id: 'sh_g', circle: 'guild', title: '길드 일정', date: TODAY, guild: 'gd_none' },
  ];
  m = migrate(old, NOW);
  assert.deepEqual(m.social.friends, [players[1].id]);
  const titles = m.social.shared.map((x) => x.title);
  assert.deepEqual(titles, ['바른 일정', '공유한 일정', '길드 일정']);
  const fixed = m.social.shared[0];
  assert.equal(fixed.url, '');
  assert.equal(fixed.time, null);
  assert.equal(fixed.repeat, 'none');
  assert.equal(m.social.shared[2].guild, null);
  assert.equal(mySharedFor(m, 'guild').length, 0, '길드가 없으면 길드 공용 일정은 보이지 않는다');
});

/* ── 다른 사람이 올린 일정 (가상 플레이어) ─────────────────────────────── */

test('모임 공용 스케쥴: 같은 날 · 같은 모임이면 늘 같고, 범위 안 날짜만', () => {
  const guild = GUILDS[0].id;
  const a = circleSchedule('guild', { guild, from: TODAY, days: 14 });
  const b = circleSchedule('guild', { guild, from: TODAY, days: 14 });
  assert.deepEqual(a, b);
  assert.ok(a.length >= 6, `길드 일정 ${a.length}개`);
  const end = addDays(TODAY, 13);
  assert.ok(a.every((e) => e.date >= TODAY && e.date <= end));
  assert.equal(new Set(a.map((e) => e.id)).size, a.length);
  assert.ok(a.every((e) => /^\d\d:\d\d$/.test(e.time) && e.by && e.by.guild === guild));
  for (let i = 1; i < a.length; i++) assert.ok(a[i - 1].date < a[i].date || (a[i - 1].date === a[i].date && a[i - 1].time <= a[i].time));
  assert.deepEqual(circleSchedule('guild', { guild: null, from: TODAY }), []);
  assert.deepEqual(circleSchedule('party', { members: [], from: TODAY }), []);
  const members = players.slice(0, 3).map((p) => p.id);
  const party = circleSchedule('party', { members, from: TODAY, days: 14 });
  assert.ok(party.length > 0 && party.every((e) => members.includes(e.by.id)));
  assert.ok(circleSchedule('friends', { members, from: TODAY, days: 14 }).every((e) => members.includes(e.by.id)));
});

test('공용 스케쥴 목록: 날짜별로 묶고, 종일 → 시간 순, 같은 시각이면 내 것이 먼저', () => {
  let s = fresh();
  s = run(s, 'party/invite', { id: players[0].id });
  s = run(s, 'party/invite', { id: players[1].id });
  s = run(s, 'shared/add', { circle: 'party', title: '종일 행사', date: addDays(TODAY, 1) });
  s = run(s, 'shared/add', { circle: 'party', title: '매주 회의', date: addDays(TODAY, -7), time: '09:00', repeat: 'weekly' });
  const groups = circleBoard(s, 'party', TODAY);
  const days = groups.map((g) => g.day);
  assert.deepEqual(days, [...days].sort());
  assert.ok(groups.every((g) => g.day >= TODAY && g.day <= addDays(TODAY, 13)));
  const items = groups.flatMap((g) => g.items);
  const weekly = items.filter((it) => it.mine && it.entry.title === '매주 회의').map((it) => it.day);
  assert.deepEqual(weekly, [TODAY, addDays(TODAY, 7)]);
  const allDay = groups.find((g) => g.day === addDays(TODAY, 1)).items[0];
  assert.equal(allDay.entry.title, '종일 행사', '종일 일정이 그날 맨 위');
  assert.ok(items.some((it) => !it.mine), '파티원이 올린 일정도 보인다');
  for (const g of groups) {
    const mins = g.items.map((it) => (it.entry.time ? Number(it.entry.time.slice(0, 2)) * 60 + Number(it.entry.time.slice(3)) : -1));
    assert.deepEqual(mins, [...mins].sort((x, y) => x - y));
  }
  const pick = items.find((it) => !it.mine);
  assert.equal(boardItem(s, 'party', TODAY, pick.key).entry.id, pick.entry.id);
  assert.equal(boardItem(s, 'party', TODAY, 'nope'), null);
  // 길드가 없으면 길드 목록은 비어 있다
  assert.deepEqual(circleBoard(s, 'guild', TODAY), []);
  assert.deepEqual(CIRCLE_KEYS, ['guild', 'party', 'friends']);
});

test('봇을 뺀 지금: 길드 · 파티 · 친구는 닫혀 있고, 예전 저장의 봇 파티원 · 길드 · 친구는 비운다', async () => {
  const { setSocialOpen: open, createInitialState: init, applyAction: run, migrate: mig } = await import('../src/core/engine.js');
  const { setBotSchedules: bots, circleBoard: board } = await import('../src/core/social.js');
  open(false); bots(false);
  try {
    const s = init(Date.parse('2026-12-07T09:00:00'));
    assert.throws(() => run(s, { type: 'friend/add', payload: { id: 'w001' } }, { now: Date.parse('2026-12-07T09:00:00') }));
    const old = { ...s, social: { party: ['w001'], guild: 'gd_dawn', friends: ['w002'], shared: [] } };
    const m = mig(JSON.parse(JSON.stringify(old)));
    assert.deepEqual([m.social.party, m.social.guild, m.social.friends], [[], null, []]);
    assert.equal(board({ ...m, social: { ...m.social, friends: ['w002'] } }, 'friends', '2026-12-07').length, 0);
  } finally { open(true); bots(true); }
});

test('길드 공유 달력: 한 달 6주 격자에 내 일정 · 붙인 내 일정 · 길드원 일정(반복 · 여러 날)이 막대로', async () => {
  const { circleMonth, circleEntries, circleColor } = await import('../src/core/social.js');
  let s = createInitialState(Date.now(), { seed: 'gcal' });
  s.social.guild = '33333333-3333-4333-8333-333333333333';
  const A = (type, payload) => { s = applyAction(s, { type, payload }, { now: Date.now() }).state; };
  A('shared/add', { circle: 'guild', title: '워크숍', date: '2026-12-09', endDate: '2026-12-11' });
  A('task/add', { type: 'event', title: '치과', date: '2026-12-15', endDate: '2026-12-15' });
  A('shared/share', { taskId: s.tasks[s.tasks.length - 1].id, circle: 'guild' });
  const others = [
    { owner: 'o1', circle: 'guild', by: { name: '밥' }, data: { id: 'a', title: '주간 회의', date: '2026-12-01', endDate: '2026-12-01', repeat: 'weekly' } },
    { owner: 'o2', circle: 'party', by: { name: '파티' }, data: { id: 'p', title: '다른 모임', date: '2026-12-02', endDate: '2026-12-02' } },
  ];
  assert.equal(circleEntries(s, 'guild', { others }).length, 3);
  const weeks = circleMonth(s, 'guild', 2026, 11, { others });
  assert.equal(weeks.length, 6);
  assert.equal(weeks[0].days[0], '2026-11-29');
  const titles = weeks.flatMap((w) => w.segs.map((sg) => sg.item.entry.title));
  assert.equal(titles.filter((t) => t === '주간 회의').length, 6);
  assert.ok(!titles.includes('다른 모임'));
  const ws = weeks[1].segs.find((sg) => sg.item.entry.title === '워크숍');
  assert.deepEqual([ws.c1, ws.c2, ws.item.mine], [3, 5, true]);
  assert.ok(weeks[2].segs.find((sg) => sg.item.entry.title === '치과').item.linked);
  assert.equal(circleColor('o1'), circleColor('o1'));
});
