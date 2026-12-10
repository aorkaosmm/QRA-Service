import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createInitialState, applyAction, migrate } from '../src/core/engine.js';
import { makeItem } from '../src/core/items.js';
import { effectiveStats } from '../src/core/forge.js';
import { heroStats } from '../src/core/progression.js';
import { GEM_ORDER } from '../src/core/constants.js';
import {
  SOCKET_MAX, socketCost, RUNES, RUNE_IDS, RUNEWORDS, runewordLevel, matchRuneword, socketMods, runeUpgradeCost, rollRune, stageRuneMax,
} from '../src/core/sockets.js';
import { createRng } from '../src/core/rng.js';

const NOW = Date.UTC(2027, 0, 4, 3, 0);
const act = (s, type, payload = {}, now = NOW) => applyAction(s, { type, payload }, { now });
function fresh() {
  const s = createInitialState(NOW, { seed: 'sock' });
  s.field.at = 9e14; // 방치 사냥 정산 끄기
  s.hero.gold = 10_000_000;
  s.hero.level = 99;
  return s;
}
function withItem(s, opt) {
  const it = makeItem({ slot: 'weapon', rarity: 'common', name: '연습 검', level: 20, atk: 30, source: 'test', now: NOW, ...opt });
  s.inventory.push(it);
  return it;
}

test('룬 26종 A~Z · 레벨은 뒤로 갈수록 높고, 룬워드는 모두 있는 룬 · 부위 홈 수 안', () => {
  assert.equal(RUNE_IDS.length, 26);
  for (let i = 1; i < 26; i++) assert.ok(RUNES[RUNE_IDS[i]].lv > RUNES[RUNE_IDS[i - 1]].lv);
  const ids = new Set();
  const seq = new Set();
  for (const rw of RUNEWORDS) {
    assert.ok(!ids.has(rw.id), rw.id);
    ids.add(rw.id);
    for (const sl of rw.slots) {
      assert.ok(rw.runes.length <= SOCKET_MAX[sl], `${rw.id} ${sl}`);
      const key = `${sl}|${rw.runes}`;
      assert.ok(!seq.has(key), `겹치는 룬 순서 ${key}`);
      seq.add(key);
    }
    for (const r of rw.runes) assert.ok(RUNES[r], `${rw.id} ${r}`);
    assert.ok(Object.keys(rw.mods).length >= 2);
  }
  assert.ok(RUNEWORDS.length >= 40);
});

test('홈 뚫기: 골드가 들고 부위 최대까지, 박힌 뒤에는 더 못 뚫는다', () => {
  let s = fresh();
  const it = withItem(s);
  const g0 = s.hero.gold;
  const c0 = socketCost(it);
  s = act(s, 'socket/add', { id: it.id }).state;
  assert.equal(s.hero.gold, g0 - c0);
  s.hero.gold = 1e9;
  for (let i = 1; i < 6; i++) s = act(s, 'socket/add', { id: it.id }).state;
  assert.equal(s.inventory.find((x) => x.id === it.id).sockets.length, 6);
  assert.throws(() => act(s, 'socket/add', { id: it.id }), /최대 6개/);
  assert.deepEqual(SOCKET_MAX, { weapon: 6, armor: 6, helmet: 4, cape: 4 });
  // 5 · 6번째 홈은 1.5배씩 (4번째까지는 두 배씩)
  assert.equal(socketCost(it, 4) / socketCost(it, 3), 1.5);
  // 투구는 4개
  const h = withItem(s, { slot: 'helmet', def: 5, atk: 0 });
  for (let i = 0; i < 4; i++) s = act(s, 'socket/add', { id: h.id }).state;
  assert.throws(() => act(s, 'socket/add', { id: h.id }), /최대 4개/);
  // 부위마다 최대 홈 수 룬워드가 낮은 단계 · 높은 단계에 하나씩
  for (const [sl, n] of Object.entries(SOCKET_MAX)) {
    const lv = RUNEWORDS.filter((r) => r.slots.includes(sl) && r.runes.length === n).map(runewordLevel).sort((a, b) => a - b);
    assert.ok(lv.length >= 2 && lv[0] <= 25 && lv[lv.length - 1] >= 120, `${sl} ${n}홈 ${lv}`);
  }
  // 신발은 없다
  assert.equal(SOCKET_MAX.shoes, undefined);
});

test('룬워드: 일반 장비 + 홈 수 = 룬 수 + 순서대로 → 이름 · 옵션, 비우면 되돌아간다', () => {
  let s = fresh();
  const it = withItem(s);
  s.runes = { A: 1, B: 1 };
  s = act(s, 'socket/add', { id: it.id }).state;
  s = act(s, 'socket/add', { id: it.id }).state;
  s = act(s, 'socket/insert', { id: it.id, kind: 'rune', rune: 'A' }).state;
  const r = act(s, 'socket/insert', { id: it.id, kind: 'rune', rune: 'B' });
  s = r.state;
  const x = s.inventory.find((y) => y.id === it.id);
  assert.equal(x.rw, 'dawn');
  assert.match(x.name, /새벽/);
  assert.deepEqual(s.runes, {});
  const m = socketMods(x);
  assert.equal(m.atkPct, 12 + 0); // 룬워드 공격력%
  assert.equal(m.fire, 4 + 8); // A 룬 화염 + 룬워드 화염
  assert.equal(m.cold, 5);
  // 장착하면 영웅 능력치에 들어간다
  const before = heroStats(s).mods.atkPct || 0;
  s = act(s, 'item/equip', { id: it.id }).state;
  assert.ok((heroStats(s).mods.atkPct || 0) >= before + 12);
  // 비우기
  s = act(s, 'socket/clear', { id: it.id }).state;
  const y = s.inventory.find((z) => z.id === it.id);
  assert.equal(y.rw, undefined);
  assert.equal(y.name, '연습 검');
  assert.deepEqual(y.sockets, [null, null]);
});

test('룬워드는 일반 등급만 · 순서가 다르면 안 된다', () => {
  let s = fresh();
  const blue = withItem(s, { rarity: 'rare' });
  const white = withItem(s);
  s.runes = { A: 2, B: 2 };
  for (const id of [blue.id, white.id]) for (let i = 0; i < 2; i++) s = act(s, 'socket/add', { id }).state;
  s = act(s, 'socket/insert', { id: blue.id, kind: 'rune', rune: 'A' }).state;
  s = act(s, 'socket/insert', { id: blue.id, kind: 'rune', rune: 'B' }).state;
  assert.equal(s.inventory.find((x) => x.id === blue.id).rw, undefined);
  s = act(s, 'socket/insert', { id: white.id, kind: 'rune', rune: 'B' }).state;
  s = act(s, 'socket/insert', { id: white.id, kind: 'rune', rune: 'A' }).state;
  assert.equal(matchRuneword(s.inventory.find((x) => x.id === white.id)), null);
});

test('룬 레벨 제한 · 없는 룬 · 빈 홈 없음', () => {
  let s = fresh();
  s.hero.level = 5;
  const it = withItem(s);
  s = act(s, 'socket/add', { id: it.id }).state;
  s.runes = { Z: 1 };
  assert.throws(() => act(s, 'socket/insert', { id: it.id, kind: 'rune', rune: 'Z' }), /레벨 130/);
  assert.throws(() => act(s, 'socket/insert', { id: it.id, kind: 'rune', rune: 'A' }), /없어요/);
  s.runes = { A: 2 };
  s = act(s, 'socket/insert', { id: it.id, kind: 'rune', rune: 'A' }).state;
  assert.throws(() => act(s, 'socket/insert', { id: it.id, kind: 'rune', rune: 'A' }), /빈 홈이 없어요/);
});

test('보석: 고정 능력치는 강화 배율 없이 더해지고, 퍼센트 옵션은 영웅 옵션으로', () => {
  let s = fresh();
  const it = withItem(s, { slot: 'armor', def: 20, hp: 50, atk: 0 });
  s = act(s, 'socket/add', { id: it.id }).state;
  s = act(s, 'socket/add', { id: it.id }).state;
  s.gemStones.ruby[2] = 1;
  s.gemStones.amethyst[0] = 1;
  const hp0 = effectiveStats(s.inventory.find((x) => x.id === it.id)).hp;
  s = act(s, 'socket/insert', { id: it.id, kind: 'gem', color: 'ruby', tier: 3 }).state;
  s = act(s, 'socket/insert', { id: it.id, kind: 'gem', color: 'amethyst', tier: 1 }).state;
  const x = s.inventory.find((y) => y.id === it.id);
  assert.equal(effectiveStats(x).hp, hp0 + 160);
  assert.equal(socketMods(x).hpPct, 3);
  assert.equal(s.gemStones.ruby[2], 0);
});

test('보석 만들기: 조각 10 → 보석 (골드), 상급 · 완벽은 실패하면 재료 5개 + 골드를 잃는다', () => {
  let s = fresh();
  s.gems.topaz = 25;
  const g0 = s.hero.gold;
  s = act(s, 'gem/craft', { color: 'topaz', tier: 1 }).state;
  assert.equal(s.gems.topaz, 15);
  assert.equal(s.gemStones.topaz[0], 1);
  assert.equal(s.hero.gold, g0 - 1000);
  assert.throws(() => act(s, 'gem/craft', { color: 'topaz', tier: 2 }), /9개 더/);
  // 상급 100번: 실패율 약 10%
  let ok = 0;
  let fail = 0;
  for (let i = 0; i < 300; i++) {
    s.gemStones.topaz[0] = 10;
    const r = act(s, 'gem/craft', { color: 'topaz', tier: 2 });
    s = r.state;
    const ev = r.events.find((e) => e.type === 'gemCraft');
    if (ev.ok) { ok++; assert.equal(s.gemStones.topaz[0], 0); } else { fail++; assert.equal(s.gemStones.topaz[0], 5); }
  }
  assert.ok(fail > 10 && fail < 60, `실패 ${fail}`);
  assert.equal(s.gemStones.topaz[1], ok);
});

test('룬 합성: 3개 + 골드 → 다음 룬, N부터는 보석도', () => {
  let s = fresh();
  s.runes = { A: 3 };
  s = act(s, 'rune/upgrade', { rune: 'A' }).state;
  assert.deepEqual(s.runes, { B: 1 });
  const c = runeUpgradeCost('N');
  assert.ok(c.gem);
  s.runes = { N: 3 };
  assert.throws(() => act(s, 'rune/upgrade', { rune: 'N' }), /필요해요/);
  s.gemStones[c.gem.color][c.gem.tier - 1] = 1;
  s = act(s, 'rune/upgrade', { rune: 'N' }).state;
  assert.equal(s.runes.O, 1);
  s.runes = { Z: 3 };
  assert.throws(() => act(s, 'rune/upgrade', { rune: 'Z' }), /가장 높은/);
});

test('룬 드롭: 사냥터 처치 · 단계 보스에서 단계에 맞는 룬', () => {
  const rng = createRng('r');
  for (let i = 0; i < 200; i++) {
    const id = rollRune(rng, stageRuneMax(3), stageRuneMax(3) - 4);
    assert.ok(RUNES[id].rank <= stageRuneMax(3) && RUNES[id].rank >= stageRuneMax(3) - 4);
  }
  let s = createInitialState(NOW, { seed: 'drop' });
  s.field.at = NOW;
  s = act(s, 'system/tick', {}, NOW + 3 * 86400e3).state;
  const n = Object.values(s.runes).reduce((a, b) => a + b, 0);
  assert.ok(n >= 1, `룬 ${n}`);
  for (const id of Object.keys(s.runes)) assert.ok(RUNES[id].rank <= stageRuneMax(s.field.best || s.field.stage));
});

test('저장 이전: 룬 · 보석 지갑이 없거나 망가져도 깨끗하게', () => {
  const s = createInitialState(NOW, { seed: 'mig' });
  const raw = JSON.parse(JSON.stringify(s));
  delete raw.gemStones;
  raw.runes = { A: '3', Q: -2, ZZ: 5 };
  const m = migrate(raw, NOW);
  assert.deepEqual(m.runes, { A: 3 });
  for (const g of GEM_ORDER) assert.deepEqual(m.gemStones[g], [0, 0, 0]);
  assert.ok(runewordLevel(RUNEWORDS[0]) >= 1);
});

test('저장 버전 2 → 3: 예전 장비 능력치 · 옵션을 장비 힘 배율만큼 한 번 낮춘다', async () => {
  const { ITEM_POWER } = await import('../src/core/item-db.js');
  const s = createInitialState(NOW, { seed: 'v2' });
  const raw = JSON.parse(JSON.stringify(s));
  raw.version = 2;
  const it = makeItem({ slot: 'armor', rarity: 'rare', name: '옛 갑옷', level: 30, def: 50, hp: 200, source: 'field', now: NOW });
  it.mods = [{ k: 'hpPct', v: 10, a: 'p', t: 3 }, { k: 'crit', v: 2.5, a: 's', t: 4 }];
  raw.inventory.push(it);
  const m = migrate(raw, NOW);
  const x = m.inventory.find((y) => y.id === it.id);
  assert.equal(x.def, Math.round(50 * ITEM_POWER));
  assert.equal(x.hp, Math.round(200 * ITEM_POWER));
  assert.equal(x.mods[0].v, Math.round(10 * ITEM_POWER));
  assert.equal(x.mods[1].v, Math.round(2.5 * ITEM_POWER * 10) / 10);
  assert.equal(raw.inventory.find((y) => y.id === it.id).def, 50, '받은 원본은 그대로');
  // 다시 불러와도 또 낮추지 않는다
  const again = migrate(JSON.parse(JSON.stringify(m)), NOW);
  assert.equal(again.inventory.find((y) => y.id === it.id).def, x.def);
});

test('홈 뚫기: 비용은 예전의 절반, 보석만 박혀 있으면 더 뚫을 수 있고 룬이 박히면 못 뚫는다', () => {
  let s = fresh();
  s.hero.gold = 1e9;
  s.hero.level = 99;
  const it = withItem(s);
  // Lv30 일반 장비 첫 홈: 예전 3,800G → 1,900G
  assert.equal(socketCost({ level: 30, rarity: 'common' }, 0), 1900);
  s = act(s, 'socket/add', { id: it.id }).state;
  // 보석 박기 → 그래도 더 뚫림
  s.gemStones.ruby = [5, 0, 0];
  s = act(s, 'socket/insert', { id: it.id, kind: 'gem', color: 'ruby', tier: 1 }).state;
  s = act(s, 'socket/add', { id: it.id }).state;
  const cur = s.inventory.find((x) => x.id === it.id);
  assert.equal(cur.sockets.length, 2);
  assert.equal(cur.sockets[0].t, 'gem');
  assert.equal(cur.sockets[1], null);
  // 룬 박기 → 더 못 뚫음
  s.runes.A = 1;
  s = act(s, 'socket/insert', { id: it.id, kind: 'rune', rune: 'A' }).state;
  assert.throws(() => act(s, 'socket/add', { id: it.id }), /룬이 박힌/);
});
