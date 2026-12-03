import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createInitialState, applyAction, migrate } from '../src/core/engine.js';
import { heroStats, combatPower } from '../src/core/progression.js';
import { makeItem, sellPrice, itemScore } from '../src/core/items.js';
import { marketValue } from '../src/core/market.js';
import {
  ENHANCE, enhOf, enhanceCap, enhanceRate, enhanceBonus, enhanceCost, breakCost, awakenCost,
  effectiveStats, potPercents, POT_GRADES, cubeCost, rollCube, rollPotLines,
} from '../src/core/forge.js';
import { createRng } from '../src/core/rng.js';
import { RAID } from '../src/core/constants.js';

const NOW = new Date(2026, 11, 3, 10, 0, 0).getTime();
const act = (s, type, payload, now = NOW) => applyAction(s, { type, payload }, { now });

function rich() {
  const s = createInitialState(NOW, { seed: 'forge-seed' });
  s.hero.gold = 10_000_000;
  for (const k of Object.keys(s.gems)) s.gems[k] = 100_000;
  return s;
}
function addItem(s, props = {}) {
  const it = makeItem({ slot: 'weapon', rarity: 'epic', name: '시험 검', level: 20, atk: 100, luck: 10, now: NOW, ...props });
  s.inventory.push(it);
  return it;
}
const find = (s, id) => s.inventory.find((x) => x.id === id);

test('강화 확률·보너스·비용 표', () => {
  const it = makeItem({ slot: 'weapon', rarity: 'epic', name: 'x', level: 20, atk: 100, now: NOW });
  assert.equal(enhanceRate(it), 1);
  assert.equal(enhanceRate({ ...it, enh: { lv: 14 } }), 0.3);
  assert.equal(enhanceRate({ ...it, enh: { lv: 14, fails: 4 } }), 0.5, '장인의 기운 +5%p × 4');
  assert.ok(Math.abs(enhanceBonus(10) - 0.4) < 1e-9);
  assert.ok(Math.abs(enhanceBonus(15) - 0.7) < 1e-9);
  assert.equal(enhanceCap(it), 15);
  assert.equal(enhanceCap({ ...it, enh: { breaks: 3 } }), 30);
  assert.deepEqual(enhanceCost({ ...it, enh: { lv: 9 } }).gems, {});
  assert.deepEqual(enhanceCost({ ...it, enh: { lv: 12 } }).gems, { ruby: 6 }, '+10부터 무기는 루비');
  assert.equal(effectiveStats({ ...it, enh: { lv: 10 } }).atk, 140);
});

test('강화: 성공하면 +1, 실패는 장인의 기운, +10부터 하락 가능, 최대에서 막힘', () => {
  let s = rich();
  const it = addItem(s);
  const before = combatPower(s);
  s.hero.equipment.weapon = it.id;
  const cpEquip = combatPower(s);
  s = act(s, 'item/enhance', { id: it.id }).state;
  assert.equal(enhOf(find(s, it.id)).lv, 1, '+0 → +1 은 100%');
  assert.ok(combatPower(s) > cpEquip && cpEquip > before);
  // 많이 두드려서 결과 종류 확인
  const seen = new Set();
  for (let i = 0; i < 400 && enhOf(find(s, it.id)).lv < 15; i++) {
    const r = act(s, 'item/enhance', { id: it.id });
    s = r.state;
    const ev = r.events.find((e) => e.type === 'forge');
    seen.add(ev.result);
    if (ev.result === 'drop') assert.ok(ev.lv >= ENHANCE.dropFrom - 1);
    if (ev.result === 'fail') assert.ok(ev.fails >= 1);
  }
  assert.equal(enhOf(find(s, it.id)).lv, 15);
  assert.ok(seen.has('success') && seen.has('fail'));
  assert.throws(() => act(s, 'item/enhance', { id: it.id }), /돌파하면/);
});

test('강화 비용이 모자라면 막힌다', () => {
  const s = createInitialState(NOW, { seed: 'poor' });
  s.hero.gold = 0;
  const it = addItem(s);
  assert.throws(() => act(s, 'item/enhance', { id: it.id }), /골드가 부족/);
  it.enh = { lv: 12 };
  s.hero.gold = 999999;
  assert.throws(() => act(s, 'item/enhance', { id: it.id }), /루비/);
});

test('돌파: +15에서 같은 부위·같거나 높은 등급 재료를 먹고 최대 +20, 3번까지', () => {
  let s = rich();
  const it = addItem(s, { enh: undefined });
  find(s, it.id).enh = { lv: 14 };
  const low = addItem(s, { rarity: 'rare', name: '희귀 재료' });
  const helm = makeItem({ slot: 'helmet', rarity: 'epic', name: '투구', level: 5, def: 5, now: NOW });
  s.inventory.push(helm);
  const mat = addItem(s, { name: '영웅 재료' });
  assert.throws(() => act(s, 'item/breakthrough', { id: it.id, materialId: mat.id }), /\+15까지/);
  find(s, it.id).enh = { lv: 15 };
  assert.throws(() => act(s, 'item/breakthrough', { id: it.id, materialId: low.id }), /재료는/);
  assert.throws(() => act(s, 'item/breakthrough', { id: it.id, materialId: helm.id }), /재료는/);
  const gold = s.hero.gold;
  s = act(s, 'item/breakthrough', { id: it.id, materialId: mat.id }).state;
  assert.equal(enhOf(find(s, it.id)).breaks, 1);
  assert.equal(enhanceCap(find(s, it.id)), 20);
  assert.ok(!s.inventory.some((x) => x.id === mat.id), '재료는 사라진다');
  assert.equal(s.hero.gold, gold - breakCost({ ...it, enh: { breaks: 0 } }).gold);
  assert.equal(effectiveStats(find(s, it.id)).atk, Math.round(100 * (1 + 0.7 + 0.1)));
  find(s, it.id).enh = { lv: 30, breaks: 3 };
  assert.throws(() => act(s, 'item/breakthrough', { id: it.id, materialId: low.id }), /3번까지/);
});

test('각성: 영웅·전설만, 돌파 횟수만큼, 2단계부터 잠재능력 4줄', () => {
  let s = rich();
  const common = addItem(s, { rarity: 'rare' });
  assert.throws(() => act(s, 'item/awaken', { id: common.id }), /영웅·전설/);
  const it = addItem(s);
  assert.throws(() => act(s, 'item/awaken', { id: it.id }), /돌파 1회/);
  s = act(s, 'item/potential', { id: it.id }).state;
  assert.equal(find(s, it.id).pot.lines.length, 3);
  find(s, it.id).enh = { lv: 20, breaks: 2 };
  s = act(s, 'item/awaken', { id: it.id }).state;
  assert.equal(enhOf(find(s, it.id)).awaken, 1);
  assert.equal(find(s, it.id).pot.lines.length, 3);
  s = act(s, 'item/awaken', { id: it.id }).state;
  assert.equal(enhOf(find(s, it.id)).awaken, 2);
  assert.equal(find(s, it.id).pot.lines.length, 4);
  assert.throws(() => act(s, 'item/awaken', { id: it.id }), /돌파 3회/);
  assert.ok(awakenCost({ ...it, enh: { awaken: 1 } }).gold > awakenCost(it).gold);
});

test('잠재능력: 개방 → 빨간 큐브(바로 바뀜) · 검은 큐브(고르기)', () => {
  let s = rich();
  const it = addItem(s, { rarity: 'legendary' });
  assert.throws(() => act(s, 'item/cube', { id: it.id, kind: 'red' }), /먼저 잠재능력/);
  s = act(s, 'item/potential', { id: it.id }).state;
  const pot0 = find(s, it.id).pot;
  assert.ok(['epic', 'unique'].includes(pot0.grade), '전설 장비는 에픽 이상');
  assert.throws(() => act(s, 'item/potential', { id: it.id }), /이미/);
  const r1 = act(s, 'item/cube', { id: it.id, kind: 'red' });
  s = r1.state;
  assert.equal(find(s, it.id).potNext, undefined);
  assert.deepEqual(find(s, it.id).pot, r1.events.find((e) => e.type === 'forge').after);
  const r2 = act(s, 'item/cube', { id: it.id, kind: 'black' });
  s = r2.state;
  const ev = r2.events.find((e) => e.type === 'forge');
  assert.ok(ev.pending && find(s, it.id).potNext);
  assert.throws(() => act(s, 'item/cube', { id: it.id, kind: 'red' }), /먼저 골라/);
  const keep = structuredClone(find(s, it.id).pot);
  s = act(s, 'item/cubeChoose', { id: it.id, keep: 'before' }).state;
  assert.deepEqual(find(s, it.id).pot, keep);
  s = act(s, 'item/cube', { id: it.id, kind: 'black' }).state;
  const next = structuredClone(find(s, it.id).potNext);
  s = act(s, 'item/cubeChoose', { id: it.id, keep: 'after' }).state;
  assert.deepEqual(find(s, it.id).pot, next);
  assert.ok(cubeCost(it, 'black').gold > cubeCost(it, 'red').gold);
});

test('큐브를 많이 돌리면 등급이 오른다 (검은 큐브가 더 잘 오름)', () => {
  const it = makeItem({ slot: 'cape', rarity: 'rare', name: '망토', level: 10, luck: 5, now: NOW });
  const ups = { red: 0, black: 0 };
  for (const kind of ['red', 'black']) {
    const rng = createRng(`ups-${kind}`);
    for (let i = 0; i < 2000; i++) {
      const r = rollCube(rng, { ...it, pot: { grade: 'rare', lines: [] } }, kind);
      if (r.grade !== 'rare') ups[kind] += 1;
    }
  }
  assert.ok(ups.red > 60 && ups.red < 200, `빨간 ${ups.red}`);
  assert.ok(ups.black > ups.red * 1.6, `검은 ${ups.black}`);
  const lines = rollPotLines(createRng('l'), it, 'legendary');
  assert.equal(lines[0].g, 'legendary');
});

test('잠재능력 옵션이 능력치·치명타·골드·보스 피해에 들어간다', () => {
  const s = rich();
  const it = addItem(s);
  s.hero.equipment.weapon = it.id;
  const base = heroStats(s);
  it.pot = { grade: 'legendary', lines: [{ k: 'atkPct', v: 12 }, { k: 'crit', v: 4 }, { k: 'boss', v: 16 }, { k: 'gold', v: 8 }] };
  const st = heroStats(s);
  assert.ok(st.atk > base.atk);
  assert.ok(Math.abs(st.critChance - base.critChance - 0.04) < 1e-9);
  assert.equal(st.bossBonus, 0.16);
  assert.equal(st.goldBonus, 0.08);
  assert.deepEqual(potPercents([it]).atkPct, 12);
  assert.ok(itemScore(it) >= itemScore({ ...it, pot: undefined }));
});

test('강화·잠재가 높은 장비는 팔 때도 비싸다', () => {
  const it = makeItem({ slot: 'armor', rarity: 'epic', name: '갑옷', level: 20, def: 30, hp: 100, now: NOW });
  const up = { ...it, enh: { lv: 12, breaks: 0 }, pot: { grade: 'unique', lines: [] } };
  assert.ok(sellPrice(up) > sellPrice(it) * 2);
  assert.ok(marketValue(up) > marketValue(it) * 2);
});

test('레이드는 걸어간 뒤 시작, 필드 보스는 걸어간 만큼 늦게 합류', () => {
  let s = rich();
  s = act(s, 'raid/start', { tier: 1 }).state;
  assert.equal(s.raid.session.fightAt - s.raid.session.startedAt, RAID.travelSec * 1000);
  const r = act(s, 'raid/finish', { giveUp: true }, NOW + 2000);
  assert.equal(r.state.raid.session, null);
});

test('예전 저장 파일에 장비 성장 기록이 채워진다', () => {
  const s = createInitialState(NOW, { seed: 'm' });
  delete s.forge;
  assert.deepEqual(migrate(s, NOW).forge, { n: 0 });
  assert.equal(POT_GRADES.legendary.label, '레전드리');
});
