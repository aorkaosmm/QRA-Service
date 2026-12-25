import test from 'node:test';
import assert from 'node:assert/strict';
import { applyAction, createInitialState, migrate } from '../src/core/engine.js';
import { dismantleGroups, isInvested } from '../src/core/dismantle.js';
import { craftItem, generateItem, itemScore } from '../src/core/items.js';
import { createRng } from '../src/core/rng.js';
import { itemArt } from '../src/shared/item-art.js';
import { marketQuery } from '../src/renderer/shared/market-live.js';

const mk = (id, over = {}) => ({ id, name: id, slot: 'helmet', rarity: 'common', level: 10, atk: 0, def: 5, hp: 0, luck: 0, mods: [], source: 'field', createdAt: 1, ...over });
function state(items, equip = {}) {
  const s = createInitialState(Date.now());
  s.inventory = items;
  Object.assign(s.hero.equipment, { weapon: null, helmet: null, armor: null, cape: null }, equip);
  return s;
}

const act = (s, type, payload) => applyAction(s, { type, payload }, { now: Date.now() });

test('분해: 등급 · 레벨 단계에 맞는 장비 조각이 나오고 보석은 안 나온다', () => {
  const s = state([mk('a'), mk('b', { slot: 'armor', rarity: 'rare', level: 50 }), mk('c', { rarity: 'rare', level: 45, craft: 3 }), mk('keep')]);
  const gems = structuredClone(s.gems);
  const r = act(s, 'item/dismantle', { ids: ['a', 'b', 'c'] });
  assert.deepEqual(r.state.inventory.map((x) => x.id), ['keep']);
  assert.equal(r.state.shards.common[0], 2);
  assert.equal(r.state.shards.rare[2], 3); // 드롭 2 + 제작 1
  assert.deepEqual(r.state.gems, gems);
  assert.ok(r.events.some((e) => e.type === 'dismantled' && e.count === 3));
});

test('분해: 강화 · 돌파 · 각성에 쓴 보석 조각과 박은 보석을 돌려준다 (실패에 쓴 것까지)', () => {
  const s = state([mk('a', { rarity: 'epic', enh: { lv: 11, fails: 0, breaks: 1, awaken: 0 }, sockets: [{ t: 'gem', color: 'ruby', tier: 2 }, null] })]);
  s.hero.gold = 1e9;
  for (const g of Object.keys(s.gems)) s.gems[g] = 1000;
  let cur = s;
  for (let i = 0; i < 5; i++) cur = act(cur, 'item/enhance', { id: 'a' }).state;
  const paid = 1000 - cur.gems.topaz;
  assert.ok(paid >= 2); // 강화가 실패해 단계가 내려가면 그 뒤 비용은 줄어든다
  const end = act(cur, 'item/dismantle', { ids: ['a'] }).state;
  // 지금까지 낸 것 전부 + 기록 전에 든 최소 비용(+10→+11 의 2개, 1차 돌파 10개씩)
  assert.equal(end.gems.topaz, 1000 + 2 + 10);
  assert.equal(end.gems.ruby, 1010);
  assert.equal(end.gemStones.ruby[1], (s.gemStones.ruby[1] || 0) + 1);
});

test('제작: 조각과 골드를 내고 제작 전용 장비를 받는다', () => {
  const s = state([mk('a')]);
  s.hero.gold = 1e6;
  s.shards.epic[0] = 12;
  const r = act(s, 'item/craft', { cat: 'bow', rarity: 'epic', band: 1 });
  const it = r.events.find((e) => e.type === 'crafted').item;
  assert.equal(r.state.shards.epic[0], 0);
  assert.ok(r.state.hero.gold < 1e6);
  assert.equal(it.craft, 1);
  assert.equal(it.weaponType, 'bow');
  assert.ok(it.level >= 1 && it.level <= 19 && !it.uid);
  assert.throws(() => act(r.state, 'item/craft', { cat: 'bow', rarity: 'epic', band: 1 }));
  assert.throws(() => act(s, 'item/craft', { cat: 'spoon', rarity: 'epic', band: 1 }));
  assert.throws(() => act(s, 'item/craft', { cat: 'bow', rarity: 'epic', band: 9 }));
  // 저장을 다시 읽어도 조각이 남고, 예전 저장에는 0으로 생긴다
  assert.deepEqual(migrate(JSON.parse(JSON.stringify(s))).shards, s.shards);
  const old = JSON.parse(JSON.stringify(s));
  delete old.shards;
  assert.equal(migrate(old).shards.rare[4], 0);
});

test('조각 합치기: 5 · 10개 → 한 등급 위 1개', () => {
  const s = state([mk('a')]);
  s.shards.common[1] = 11;
  assert.equal(act(s, 'shard/merge', { rarity: 'common', band: 2 }).state.shards.uncommon[1], 1);
  const all = act(s, 'shard/merge', { rarity: 'common', band: 2, all: true }).state;
  assert.deepEqual([all.shards.common[1], all.shards.uncommon[1]], [1, 2]);
  assert.throws(() => act(s, 'shard/merge', { rarity: 'legendary', band: 2 }));
});

test('제작 장비: 대개 드롭보다 약하지만 넘어서는 것도 나온다', () => {
  const rng = createRng('craft-test');
  for (const rarity of ['rare', 'epic']) for (const level of [20, 60, 100]) {
    const drop = Array.from({ length: 600 }, () => itemScore(generateItem(rng, { level, rarity, slot: 'armor', source: 'field' }))).sort((a, b) => a - b);
    const made = Array.from({ length: 600 }, () => itemScore(craftItem(rng, { cat: 'armor', rarity, level }))).sort((a, b) => a - b);
    assert.ok(made[300] < drop[300], `${rarity} ${level} 가운데 값`);
    assert.ok(made.filter((x) => x > drop[300]).length > 600 * 0.12, `${rarity} ${level} 대체 가능`);
  }
});

test('제작 장비 그림은 드롭 장비와 다르고 단계마다 다르다', () => {
  const rng = createRng('craft-art');
  const it = generateItem(rng, { level: 30, rarity: 'rare', slot: 'cape', source: 'field' });
  const looks = [it, ...[1, 2, 3, 4, 5].map((craft) => ({ ...it, craft }))].map((x) => JSON.stringify(itemArt(x)));
  assert.equal(new Set(looks).size, 6);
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
