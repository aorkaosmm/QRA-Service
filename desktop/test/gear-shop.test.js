import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createInitialState, applyAction, migrate, gearShopSlot } from '../src/core/engine.js';
import { GEAR_SHOP } from '../src/core/constants.js';
import { sellPrice } from '../src/core/items.js';

const NOW = new Date(2026, 11, 24, 10, 0, 0).getTime();
const HOUR = 3600e3;
const act = (s, type, payload = {}, now = NOW) => applyAction(s, { type, payload }, { now });
const fresh = () => act(createInitialState(NOW, { seed: 'gs' }), 'system/tick').state;
const ids = (s) => s.gearShop.items.map((g) => g.item.id).join();

test('장비 상인: 5개, 같은 시간대에는 그대로, 12시마다 새 물건', () => {
  const s = fresh();
  assert.equal(s.gearShop.items.length, 5);
  assert.equal(ids(act(s, 'system/tick', {}, NOW + HOUR).state), ids(s));
  assert.equal(gearShopSlot(NOW).end, NOW + 2 * HOUR);
  const noon = act(s, 'system/tick', {}, NOW + 2 * HOUR).state;
  assert.notEqual(ids(noon), ids(s));
  assert.notEqual(ids(act(noon, 'system/tick', {}, NOW + 14 * HOUR).state), ids(noon));
  assert.equal(ids(migrate(JSON.parse(JSON.stringify(s)), NOW)), ids(s));
  const old = JSON.parse(JSON.stringify(s)); delete old.gearShop;
  assert.equal(act(migrate(old, NOW), 'system/tick').state.gearShop.items.length, 5);
});

test('장비 상인: 골드로 한 번만 사고, 되팔아 이득을 볼 수 없다', () => {
  const s = fresh();
  const g = s.gearShop.items[0];
  assert.throws(() => act({ ...s, hero: { ...s.hero, gold: 0 } }, 'gearShop/buy', { i: 0, id: g.item.id }), /골드가 부족/);
  s.hero.gold = 1e6;
  const r = act(s, 'gearShop/buy', { i: 0, id: g.item.id }).state;
  assert.equal(r.hero.gold, 1e6 - g.price);
  assert.ok(r.inventory.some((it) => it.id === g.item.id));
  assert.throws(() => act(r, 'gearShop/buy', { i: 0, id: g.item.id }), /이미 산/);
  assert.throws(() => act(r, 'gearShop/buy', { i: 1, id: 'x' }), /바뀌었어요/);
  for (const x of s.gearShop.items) assert.ok(x.price > sellPrice(x.item));
  const full = structuredClone(s);
  while (full.inventory.length < 300) full.inventory.push({ ...full.inventory[0], id: `f${full.inventory.length}` });
  assert.throws(() => act(full, 'gearShop/buy', { i: 0, id: g.item.id }), /가방이 가득/);
});

test('장비 상인: 광고로 하루 10번 바꾸기, 다음 날 다시 10번', () => {
  let s = fresh();
  for (let i = 0; i < 10; i++) { const n = act(s, 'gearShop/reroll').state; assert.notEqual(ids(n), ids(s)); s = n; }
  assert.throws(() => act(s, 'gearShop/reroll'), /하루 10번/);
  assert.equal(act(s, 'gearShop/reroll', {}, NOW + 24 * HOUR).state.daily.gearReroll, 1);
});

test('장비 상인: 등급은 위로 갈수록 급격히 드물다', () => {
  const n = {};
  for (let k = 0; k < 1200; k++) for (const g of act(createInitialState(NOW, { seed: `o${k}` }), 'system/tick').state.gearShop.items) n[g.item.rarity] = (n[g.item.rarity] || 0) + 1;
  assert.ok(n.rare / 6000 > 0.2 && n.rare / 6000 < 0.28);
  assert.ok((n.epic || 0) / 6000 < 0.02 && n.epic > 0);
  assert.ok((n.legendary || 0) / 6000 < 0.003);
  assert.ok(Math.abs(Object.values(GEAR_SHOP.weights).reduce((a, b) => a + b, 0) - 100) < 1e-9);
});

test('패스 결제: 같은 결제 토큰은 한 번만 지급, 다음 결제는 이번 시즌에 겹치면 거절', () => {
  const a = act(fresh(), 'pass/buy', { token: 'T1' }).state;
  assert.equal(a.pass.bought, true);
  const again = act(migrate(JSON.parse(JSON.stringify(a)), NOW), 'pass/buy', { token: 'T1' });
  assert.equal(again.events.some((e) => e.type === 'passBought'), false);
  assert.throws(() => act(a, 'pass/buy', { token: 'T2' }), /이미 가지고/);
  // 다음 시즌에도 예전 토큰으로 다시 열 수 없다
  const later = act(a, 'system/tick', {}, NOW + 31 * 24 * HOUR).state;
  assert.equal(later.pass.bought, false);
  assert.equal(act(later, 'pass/buy', { token: 'T1' }, NOW + 31 * 24 * HOUR).state.pass.bought, false);
});

test('모험 기록 초기화: 산 패스는 남고, 안 샀으면 새로 시작', () => {
  const T = new Date(2026, 11, 24, 9).getTime();
  const s = applyAction(createInitialState(T, { seed: 'rs' }), { type: 'pass/buy', payload: { token: 'tok-keep-1' } }, { now: T }).state;
  const r = applyAction(s, { type: 'data/reset' }, { now: T + 1000 }).state;
  assert.equal(r.pass.bought, true);
  assert.deepEqual(r.pass.tokens, s.pass.tokens);
});

test('장비 상인 가격: 첫날 버는 골드(광고 7번 포함)로는 희귀를 못 사고, 등급마다 차이가 크다', () => {
  const avg = {};
  for (let i = 0; i < 40; i++) {
    let s = createInitialState(NOW, { seed: `pr${i}` });
    s = applyAction(s, { type: 'gearShop/reroll', payload: {} }, { now: NOW }).state;
    for (const g of s.gearShop.items) (avg[g.item.rarity] ||= []).push(g.price);
  }
  const m = (k) => avg[k].reduce((a, b) => a + b, 0) / avg[k].length;
  assert.ok(Math.min(...avg.rare) > 2300, `희귀 최저 ${Math.min(...avg.rare)}`);
  assert.ok(m('uncommon') > m('common') * 4 && m('rare') > m('uncommon') * 6);
});
