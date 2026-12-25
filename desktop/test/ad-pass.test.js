import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createInitialState, applyAction, migrate, ActionError } from '../src/core/engine.js';
import { AD_PASS, adPassLeft } from '../src/core/pass.js';
import { AD_REWARD, AD_EXTRA, RAID } from '../src/core/constants.js';

const DAY = 86400e3;
const NOW = new Date(2027, 2, 10, 12, 0).getTime();
const act = (s, type, payload = {}, now = NOW) => applyAction(s, { type, payload }, { now });
const fresh = () => createInitialState(NOW, { seed: 'adp' });
const today = fresh().daily.day;
const buy = (s, token, now = NOW) => act(s, 'adPass/buy', { token }, now).state;

test('광고 패스: 30일, 또 사면 이어지고, 같은 결제는 한 번만', () => {
  let s = fresh();
  assert.equal(adPassLeft(s, today), 0);
  assert.throws(() => act(s, 'adPass/buy', {}), ActionError);
  s = buy(s, 'A');
  assert.equal(adPassLeft(s, today), AD_PASS.days);
  assert.equal(adPassLeft(buy(s, 'A'), today), AD_PASS.days);
  assert.equal(adPassLeft(buy(s, 'B'), today), AD_PASS.days * 2);
  const later = act(s, 'system/tick', {}, NOW + 30 * DAY).state;
  assert.equal(adPassLeft(later, later.daily.day), 0, '30일 뒤에는 끝');
  assert.equal(adPassLeft(buy(later, 'C', NOW + 30 * DAY), later.daily.day), AD_PASS.days);
  // 저장 · 출시 초기화 뒤에도 남는다
  const raw = JSON.parse(JSON.stringify(s));
  assert.equal(adPassLeft(migrate(raw, NOW), today), AD_PASS.days);
  raw.meta.launch = 0;
  assert.equal(adPassLeft(migrate(raw, NOW), today), AD_PASS.days);
  raw.adPass = { until: 'x', tokens: 5 };
  assert.deepEqual(migrate(raw, NOW).adPass, { until: null, tokens: [] });
});

test('한 번에 받기: 하나씩 광고를 본 것과 똑같은 보상 · 횟수', () => {
  const s0 = buy(fresh(), 'A');
  assert.throws(() => act(fresh(), 'ad/all'), /광고 패스/);
  let one = act(s0, 'ad/raidTicket').state;
  for (let i = 0; i < AD_EXTRA.boost.perDay; i++) one = act(one, 'ad/boost').state;
  for (let i = 0; i < AD_REWARD.perDay; i++) one = act(one, 'ad/reward').state;
  const r = act(s0, 'ad/all');
  const all = r.state;
  for (const k of ['ads', 'adBoost', 'adRaid']) assert.equal(all.daily[k], one.daily[k], k);
  assert.equal(all.hero.gold, one.hero.gold);
  assert.equal(all.deco.pieces, one.deco.pieces);
  assert.equal(all.raid.tickets, one.raid.tickets);
  assert.deepEqual(all.gems, one.gems);
  assert.equal(all.inventory.length, one.inventory.length);
  assert.equal(all.adx.boostUntil, one.adx.boostUntil);
  const ev = r.events.find((e) => e.type === 'adAll');
  assert.equal(ev.n, 1 + AD_EXTRA.boost.perDay + AD_REWARD.perDay);
  assert.equal(ev.boostMin, AD_EXTRA.boost.perDay * AD_EXTRA.boost.minutes);
  assert.equal(ev.chests, 1);
  assert.equal(ev.tickets, 1);
  assert.equal(r.events.filter((e) => e.type === 'reward' && e.source === 'ad').length, 0, '알림은 하나로');
  // 상인 물건은 그대로, 더 받을 것이 없으면 안내
  assert.deepEqual(all.gearShop, s0.gearShop.slot ? s0.gearShop : all.gearShop);
  assert.equal(all.daily.gearReroll || 0, 0);
  assert.throws(() => act(all, 'ad/all'), /없어요/);
  // 다음 날 다시 (입장권이 가득하면 그것만 빠진다)
  const full = structuredClone(all);
  full.raid.tickets = RAID.ticketMax;
  assert.equal(act(full, 'ad/all', {}, NOW + DAY).events.find((e) => e.type === 'adAll').tickets, 0);
});
