import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createInitialState, applyAction, migrate } from '../src/core/engine.js';
import { PASS, PASS_MILESTONES, passFree, passPaid, passDay, passStreak } from '../src/core/pass.js';
import { decoOwns } from '../src/core/deco.js';

const NOW = new Date(2026, 10, 27, 10, 0, 0).getTime();
const DAY = 86400e3;
const at = (d) => NOW + (d - 1) * DAY; // 시즌 d일째
const act = (s, type, payload, now = NOW) => applyAction(s, { type, payload }, { now });
const fresh = () => { const s = createInitialState(NOW, { seed: 'pass-seed' }); s.field.at = NOW; return s; };

test('패스 가격 3,900원 · 30일 · 보상표가 매일 채워져 있다', () => {
  assert.equal(PASS.price, 3900);
  assert.equal(PASS.priceLabel, '3,900원');
  for (let d = 1; d <= PASS.days; d++) {
    assert.ok(Object.keys(passFree(d)).length > 0, `무료 ${d}일`);
    assert.equal(passPaid(d).pieces, 1, `패스 ${d}일 달력조각`);
  }
  assert.deepEqual(PASS_MILESTONES.map((m) => m.d), [7, 14, 21, 30]);
});

test('출석: 하루 1번, 무료 보상만 받고 개근 보상은 패스가 있어야', () => {
  let s = fresh();
  const gold0 = s.hero.gold;
  const r = act(s, 'pass/checkin', {});
  s = r.state;
  assert.equal(s.pass.att[1], 'a');
  assert.equal(s.hero.gold, gold0 + passFree(1).gold);
  assert.throws(() => act(s, 'pass/checkin', {}), /이미 출석/);
  for (let d = 2; d <= 7; d++) s = act(s, 'pass/checkin', {}, at(d)).state;
  assert.equal(passStreak(s.pass, s.daily.day), 7);
  assert.deepEqual(s.pass.ms, {}, '패스 없으면 개근 보상 없음');
});

test('구매: 지난 출석의 패스 보상과 도달한 개근 단계를 한꺼번에 받는다', () => {
  let s = fresh();
  for (let d = 1; d <= 7; d++) s = act(s, 'pass/checkin', {}, at(d)).state;
  const pieces0 = s.deco.pieces;
  const r = act(s, 'pass/buy', {}, at(7));
  s = r.state;
  assert.equal(s.pass.bought, true);
  assert.equal(Object.keys(s.pass.paid).length, 7);
  assert.equal(s.pass.ms[7], true);
  assert.equal(s.deco.pieces, pieces0 + 7 + 3, '매일 1 × 7 + 7일 개근 3');
  assert.ok(r.events.some((e) => e.type === 'passBought' && e.days === 7));
  assert.throws(() => act(s, 'pass/buy', {}, at(7)), /이미/);
  // 구매 뒤 출석하면 패스 보상도 바로
  s = act(s, 'pass/checkin', {}, at(8)).state;
  assert.equal(s.pass.paid[8], true);
});

test('결석-출석권: 지난 빈 날만 메우고, 메우면 개근 보상이 이어진다', () => {
  let s = fresh();
  s = act(s, 'pass/buy', {}).state;
  for (let d = 1; d <= 14; d++) if (d !== 5) s = act(s, 'pass/checkin', {}, at(d)).state;
  assert.equal(s.pass.ms[7], undefined, '5일 결석이라 7일 개근 없음');
  assert.throws(() => act(s, 'pass/fill', { day: 5 }, at(14)), /출석권이 없어요/);
  s.pass.tickets = 1;
  assert.throws(() => act(s, 'pass/fill', { day: 14 }, at(14)), /지난 날만/);
  assert.throws(() => act(s, 'pass/fill', { day: 4 }, at(14)), /이미 출석/);
  s = act(s, 'pass/fill', { day: 5 }, at(14)).state;
  assert.equal(s.pass.att[5], 'f');
  assert.equal(s.pass.tickets, 0);
  assert.equal(s.pass.ms[7], true);
  assert.equal(s.pass.ms[14], true);
  assert.ok(decoOwns(s, 'markerColor', 'passmint'), '14일 한정 싸인펜 색');
  assert.equal(s.pass.paid[5], undefined, '메운 날은 그날 보상 없음');
  // 15일째 보상으로 출석권
  s = act(s, 'pass/checkin', {}, at(15)).state;
  assert.equal(s.pass.tickets, 1);
});

test('패스: 한정 테마는 사면 바로, 30일 개근은 한정 글꼴 · 새 시즌에 또 받으면 달력조각으로', () => {
  let s = fresh();
  assert.ok(!decoOwns(s, 'theme', 'passwinter'));
  s = act(s, 'pass/buy', {}).state;
  assert.ok(decoOwns(s, 'theme', 'passwinter') && !decoOwns(s, 'font', 'passdohyeon'));
  for (let d = 1; d <= 30; d++) s = act(s, 'pass/checkin', {}, at(d)).state;
  assert.deepEqual(Object.keys(s.pass.ms).map(Number).sort((a, b) => a - b), [7, 14, 21, 30]);
  assert.ok(decoOwns(s, 'theme', 'passwinter'));
  assert.equal(s.deco.use.theme, 'passwinter');
  assert.throws(() => { const f = fresh(); f.deco.pieces = 999; act(f, 'deco/buy', { cat: 'theme', id: 'passwinter' }); }, /패스로만/);
  // 31일째: 새 시즌, 출석권은 남는다
  const tickets = s.pass.tickets;
  s = act(s, 'pass/checkin', {}, at(31)).state;
  assert.equal(s.pass.season, 2);
  assert.equal(s.pass.bought, false);
  assert.equal(s.pass.tickets, tickets);
  assert.equal(passDay(s.pass, s.daily.day), 1);
  // 오래 지나도 그대로 갖는다
  s = act(s, 'pass/checkin', {}, at(61)).state;
  assert.ok(decoOwns(s, 'theme', 'passwinter'));
  assert.equal(s.deco.use.theme, 'passwinter');
  // 예전 저장(30일 기한)도 계속 갖는 것으로 바뀐다
  const old = JSON.parse(JSON.stringify(s));
  old.deco.limited['theme:passwinter'] = '2026-01-01';
  assert.ok(decoOwns(migrate(old, at(200)), 'theme', 'passwinter'));
  // 다음 시즌에 또 개근하면 같은 꾸미기 대신 달력조각 (테마 10은 살 때, 글꼴 5 + 원래 조각 10은 30일째)
  const start = 61;
  const again = act(s, 'pass/buy', {}, at(start));
  assert.equal(again.events.find((e) => e.type === 'reward' && /바로 받는/.test(e.title)).pieces, 10);
  s = again.state;
  let ev = [];
  for (let d = start + 1; d < start + 30; d++) { const r = act(s, 'pass/checkin', {}, at(d)); s = r.state; if (d === start + 29) ev = r.events; }
  const ms = ev.find((e) => e.type === 'reward' && /30일 개근/.test(e.title));
  assert.equal(ms.pieces, 15);
  assert.equal(ms.deco, undefined);
});

test('저장 데이터: 패스가 없거나 깨져도 복구된다', () => {
  const s = fresh();
  const raw = JSON.parse(JSON.stringify(s));
  delete raw.pass;
  assert.equal(migrate(raw, NOW).pass.bought, false);
  raw.pass = { start: 5, att: 'x', tickets: -3 };
  const m = migrate(raw, NOW).pass;
  assert.equal(typeof m.start, 'string');
  assert.deepEqual(m.att, {});
  assert.equal(m.tickets, 0);
});
