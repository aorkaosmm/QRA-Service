import test from 'node:test';
import assert from 'node:assert/strict';
import { applyAction, createInitialState } from '../src/core/engine.js';
import { dismantleGroups, dismantleTotal, dismantleYield, isInvested, DISMANTLE_GEMS } from '../src/core/dismantle.js';
import { RARITY_ORDER } from '../src/core/constants.js';
import { marketQuery } from '../src/renderer/shared/market-live.js';

const mk = (id, over = {}) => ({ id, name: id, slot: 'helmet', rarity: 'common', level: 10, atk: 0, def: 5, hp: 0, luck: 0, mods: [], source: 'field', createdAt: 1, ...over });
function state(items, equip = {}) {
  const s = createInitialState(Date.now());
  s.inventory = items;
  Object.assign(s.hero.equipment, { weapon: null, helmet: null, armor: null, cape: null }, equip);
  return s;
}

test('분해: 등급이 높을수록 · 레벨이 높을수록 조각이 많다', () => {
  const total = (it) => Object.values(dismantleYield(it)).reduce((a, n) => a + n, 0);
  let prev = 0;
  for (const rarity of RARITY_ORDER) {
    const n = total(mk('a', { rarity }));
    assert.ok(n > prev || rarity === 'common');
    assert.equal(total(mk('a', { rarity, level: 100 })), DISMANTLE_GEMS[rarity] * 2);
    prev = n;
  }
});

test('분해: 고른 장비만 사라지고 보여 준 만큼 조각을 받는다', () => {
  const items = [mk('a'), mk('b', { slot: 'armor', rarity: 'epic', level: 50 }), mk('keep')];
  const s = state(items);
  const want = dismantleTotal(items.slice(0, 2));
  const before = { ...s.gems };
  const r = applyAction(s, { type: 'item/dismantle', payload: { ids: ['a', 'b'] } }, { now: Date.now() });
  assert.deepEqual(r.state.inventory.map((x) => x.id), ['keep']);
  for (const [g, n] of Object.entries(want)) assert.equal(r.state.gems[g] - (before[g] || 0), n);
  assert.ok(r.events.some((e) => e.type === 'dismantled' && e.count === 2));
});

test('분해: 잠금 · 장착 · 없는 장비는 거절한다', () => {
  const s = state([mk('a', { locked: true }), mk('b'), mk('c')], { helmet: 'b' });
  for (const ids of [['a'], ['b'], ['x'], [], ['c', 'a']]) assert.throws(() => applyAction(s, { type: 'item/dismantle', payload: { ids } }, { now: Date.now() }));
});

test('분해: 한꺼번에 고를 때 공들인 것 · 지금보다 좋은 것은 뺀다', () => {
  const s = state([
    mk('worn', { def: 20 }), mk('weak'), mk('better', { def: 90 }), mk('lock', { locked: true }),
    mk('enh', { enh: { lv: 3 } }), mk('pot', { pot: { grade: 'rare', lines: [] } }), mk('rune', { sockets: [{ t: 'rune', id: 'A' }] }),
  ], { helmet: 'worn' });
  assert.deepEqual(dismantleGroups(s).common.map((x) => x.id), ['weak']);
  assert.deepEqual(dismantleGroups(s, { keepBetter: false }).common.map((x) => x.id), ['weak', 'better']);
  assert.ok(isInvested(s.inventory[4]) && !isInvested(s.inventory[1]));
});

test('거래소: 필터가 서버 조회 조건이 된다', () => {
  const q = (f) => decodeURIComponent(marketQuery({ cat: 'all', rarity: 'all', job: 'all', min: 0, max: 0, q: '', sort: 'price', ...f }));
  assert.equal(q({}), '&order=price.asc');
  assert.match(q({ cat: 'bow', rarity: 'epic', min: 20, max: 40 }), /slot=eq\.weapon.*rarity=eq\.epic.*level=gte\.20.*level=lte\.40.*weaponType\.eq\.bow/);
  assert.match(q({ job: 'staff' }), /slot\.neq\.weapon,item->>weaponType\.eq\.staff/);
  assert.equal(q({ cat: 'gem', rarity: 'epic', min: 5, job: 'bow' }), '&kind=eq.gem&order=price.asc');
  // 이름에 특수 문자를 넣어도 조건이 늘어나지 않는다
  const raw = marketQuery({ cat: 'all', rarity: 'all', job: 'all', q: '왕")&x=1', sort: 'price' });
  assert.deepEqual(raw.slice(1).split('&').map((x) => x.split('=')[0]), ['and', 'order']);
  assert.match(decodeURIComponent(raw), /ilike\."\*왕&x=1\*"/);
});
