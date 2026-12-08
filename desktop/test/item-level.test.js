// 숨은 아이템 레벨 · 아이템 레벨별 옵션 티어 · 티어 수치 · 예전 저장 장비 옮기기
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { setAdminEnabled, createInitialState, applyAction, migrate } from '../src/core/engine.js';
setAdminEnabled(true);
import { generateItem, raidItem, uniqueItem, jobWeaponItem, RARITY_BASE } from '../src/core/items.js';
import {
  TIER_REQ, TIER_LV, KEY_RANGE, tierOdds, tierRange, bestTier, rollItemLevel, itemLevelOf,
  RARITY_ILVL, SOURCE_ILVL, ILVL_JITTER, ILVL_MAX, UNIQUES, itemPower, ITEM_POWER, roundVal,
} from '../src/core/item-db.js';
import { upgradeLegacyItem, legacyTierRange, legacyBestTier } from '../src/core/item-upgrade.js';
import { createRng } from '../src/core/rng.js';
import { SAVE_VERSION } from '../src/core/constants.js';

const NOW = new Date(2026, 11, 5, 10, 0, 0).getTime();
const act = (s, type, payload = {}, now = NOW) => applyAction(s, { type, payload }, { now });

test('숨은 아이템 레벨 = 떨어진 레벨 + 등급 · 얻은 곳 보너스 + 흔들림(-2~+3), 1~100', () => {
  for (const rarity of ['common', 'rare', 'epic', 'legendary']) {
    for (const source of ['quest', 'field', 'fieldBoss', 'raid', 'perfect', 'levelup']) {
      const rng = createRng(`il|${rarity}|${source}`);
      for (let i = 0; i < 240; i++) {
        const L = 1 + (i % 120);
        const il = rollItemLevel(rng, L, rarity, source);
        const mid = L + RARITY_ILVL[rarity] + (SOURCE_ILVL[source] || 0);
        const lo = Math.max(1, Math.min(ILVL_MAX, mid + ILVL_JITTER[0]));
        const hi = Math.min(ILVL_MAX, mid + ILVL_JITTER[1]);
        assert.ok(il >= lo && il <= hi, `${rarity} ${source} L${L} → ${il}`);
      }
    }
  }
  // 등급 · 얻은 곳이 좋을수록 아이템 레벨이 높다
  assert.ok(itemLevelOf(30, 'epic', 'quest') > itemLevelOf(30, 'rare', 'quest'));
  assert.ok(itemLevelOf(30, 'rare', 'quest') > itemLevelOf(30, 'common', 'quest'));
  assert.ok(itemLevelOf(30, 'epic', 'raid') > itemLevelOf(30, 'epic', 'quest'));
  assert.equal(itemLevelOf(300, 'legendary', 'raid'), ILVL_MAX);
  // 모든 장비에 붙는다 (일반 · 희귀 · 영웅 · 유니크 · 세트 · 레이드 · 직업 무기)
  const rng = createRng('il-items');
  const e = generateItem(rng, { level: 40, rarity: 'epic', source: 'quest' });
  assert.ok(e.ilvl >= 43 && e.ilvl <= 48, `영웅 ${e.ilvl}`);
  const c = generateItem(rng, { level: 40, rarity: 'common', source: 'field' });
  assert.ok(c.ilvl >= 38 && c.ilvl <= 43, `일반 ${c.ilvl}`);
  const ri = raidItem(rng, { tier: 3, level: 40, rarity: 'epic', slot: 'armor' });
  assert.ok(ri.ilvl >= 47 && ri.ilvl <= 52, `레이드 ${ri.ilvl}`);
  const u = UNIQUES.find((x) => x.cat === 'cape' && x.lv >= 50);
  const ui = uniqueItem(rng, u, 30);
  assert.ok(ui.ilvl >= itemLevelOf(u.lv, 'legendary', 'quest'), `유니크 ${ui.ilvl}`);
  const jw = jobWeaponItem(rng, 'archer', 12);
  assert.equal(jw.ilvl, itemLevelOf(12, 'common', 'job'));
  for (let i = 0; i < 40; i++) {
    const l = generateItem(rng, { level: 20 + i, rarity: 'legendary', source: 'quest' });
    assert.ok(l.ilvl >= 1 && l.ilvl <= ILVL_MAX && (l.uid || l.set), l.name);
  }
});

test('티어 확률: 아이템 레벨이 안 되는 티어는 0, 합은 1, 레벨이 오를수록 좋은 티어', () => {
  let prevMean = 9;
  for (let il = 1; il <= ILVL_MAX; il++) {
    const o = tierOdds(il);
    assert.equal(o.length, 8);
    assert.ok(Math.abs(o.reduce((a, b) => a + b, 0) - 1) < 1e-9, `합 @${il}`);
    o.forEach((p, i) => { if (il < TIER_REQ[i]) assert.equal(p, 0, `T${i + 1} @${il}`); });
    assert.ok(o[bestTier(il) - 1] > 0, `가장 높은 열린 티어 @${il}`);
    const mean = o.reduce((a, p, i) => a + p * (i + 1), 0);
    assert.ok(mean <= prevMean + 1e-9, `평균 티어가 거꾸로 감 @${il}: ${mean} > ${prevMean}`);
    prevMean = mean;
  }
  // 세 단계 넘게 아래인 티어는 안 붙는다
  const o50 = tierOdds(50);
  assert.equal(o50[6], 0);
  assert.equal(o50[7], 0);
  // 막 열린 티어는 드물고, 한 단계 아래가 가장 흔하다
  const o36 = tierOdds(TIER_REQ[3]);
  assert.ok(o36[3] > 0.1 && o36[3] < 0.25, `막 열린 T4 ${o36[3]}`);
  assert.ok(o36[4] > o36[3] && o36[4] > o36[5]);
  // 최고 레벨: T1 이 가장 흔한 쪽 (그래도 절반은 안 넘는다)
  const o100 = tierOdds(ILVL_MAX);
  assert.ok(o100[0] > 0.35 && o100[0] < 0.55, `T1 @100 ${o100[0]}`);
});

test('레벨 24 영웅 장비는 대부분 T5~T6, 레벨 80은 T1~T2 (가장 낮은 티어만 붙지 않는다)', () => {
  const dist = (level, rarity) => {
    const hist = new Array(9).fill(0);
    let n = 0;
    for (let i = 0; i < 600; i++) {
      const it = generateItem(createRng(`dist|${level}|${rarity}|${i}`), { level, rarity, source: 'quest' });
      for (const m of it.mods) if (m.t) { hist[m.t] += 1; n += 1; }
    }
    return (a, b) => hist.slice(a, b + 1).reduce((x, y) => x + y, 0) / n;
  };
  const e24 = dist(24, 'epic');
  assert.ok(e24(5, 6) > 0.65, `영웅 L24 T5~T6 ${e24(5, 6)}`);
  assert.ok(e24(8, 8) < 0.08, `영웅 L24 T8 ${e24(8, 8)}`);
  const r24 = dist(24, 'rare');
  assert.ok(r24(5, 6) > 0.55, `희귀 L24 T5~T6 ${r24(5, 6)}`);
  const e80 = dist(80, 'epic');
  assert.ok(e80(1, 2) > 0.6, `영웅 L80 T1~T2 ${e80(1, 2)}`);
  assert.equal(e80(6, 8), 0);
});

test('티어 수치: 좋은 티어일수록 크고, 낮은 티어도 쓸 만하다', () => {
  for (const k of Object.keys(KEY_RANGE)) {
    for (let t = 2; t <= 8; t++) {
      const [lo, hi] = tierRange(k, t);
      const [blo, bhi] = tierRange(k, t - 1);
      assert.ok(blo >= lo && bhi >= hi && bhi > lo, `${k} T${t}`);
    }
    if (!KEY_RANGE[k].flat) {
      const t8 = tierRange(k, 8);
      const t1 = tierRange(k, 1);
      assert.ok(t8[1] >= t1[1] / 6, `${k} T8 ${t8} · T1 ${t1}`);
    }
  }
  // 고정 수치 = 티어 기준 레벨의 아이템 힘 × 배율 → 그 레벨 영웅 무기 공격력의 약 20%
  for (let t = 1; t <= 8; t++) {
    const [lo, hi] = tierRange('atk', t);
    const ratio = (lo + hi) / 2 / (itemPower(TIER_LV[t - 1]) * RARITY_BASE.epic);
    assert.ok(ratio > 0.15 && ratio < 0.35, `공격력 T${t} ${ratio}`);
  }
  // 예전 표 × 장비 힘 배율보다 크다 (같은 티어의 위쪽 끝, 반올림 여유)
  for (const k of Object.keys(KEY_RANGE)) for (let t = 1; t <= 8; t++) assert.ok(tierRange(k, t)[1] >= legacyTierRange(k, t)[1] * ITEM_POWER - 0.51, `${k} T${t}`);
});

/* ── 예전 저장 ─────────────────────────────── */

function legacySave() {
  const s = createInitialState(NOW, { seed: 'legacy' });
  delete s.version;
  // 예전 표로 굴린 영웅 검: (바탕 51 + 날 선 T8 +1) × 잔혹한 T6 +20% = 62, 신속의 T7 공격 속도 4.1%
  const sword = {
    id: 'it_old_sword', slot: 'weapon', weaponType: 'sword', rarity: 'epic', name: '폭풍 갈망', level: 24, atk: 62, def: 0, hp: 0, luck: 10,
    locked: false, source: 'quest', createdAt: NOW, base: 'sword-0-0',
    mods: [
      { k: 'aspd', v: 4, a: 'i' },
      { k: 'atk', v: 1, a: 'p', t: 8, id: 'sharp8', n: '날 선' },
      { k: 'atkLocal', v: 20, a: 'p', t: 6, id: 'cruel6', n: '잔혹한' },
      { k: 'aspd', v: 4.1, a: 's', t: 7, id: 'haste7', n: '신속의' },
    ],
  };
  // 예전 표로 굴린 유니크: 퍼센트 옵션은 예전 정의의 맨 아래 값
  const u = UNIQUES.find((x) => x.lv >= 30 && x.mods.some((d) => !d.f && !d.x));
  const lvl = u.lv;
  const uniq = uniqueItem(createRng('legacy-u'), u, lvl, { now: NOW });
  uniq.id = 'it_old_unique';
  delete uniq.ilvl;
  const pctIdx = uniq.mods.findIndex((m, i) => i > 0 && !u.mods[i - 1].f && !u.mods[i - 1].x);
  const d = u.mods[pctIdx - 1];
  const oldRef = legacyTierRange(d.k, legacyBestTier(u.lv));
  const newRef = tierRange(d.k, bestTier(u.lv));
  uniq.mods[pctIdx].v = roundVal(d.k, d.lo * (oldRef[0] / newRef[0]));
  s.inventory = [sword, uniq];
  s.hero.equipment.weapon = sword.id;
  return { raw: JSON.parse(JSON.stringify(s)), u, pctIdx };
}

test('예전 저장(버전 1) 장비: 티어 · 굴린 위치는 그대로, 수치만 새 표로 · 녹은 능력치도 다시 계산', () => {
  const { raw, u, pctIdx } = legacySave();
  const before = JSON.stringify(raw);
  const s = migrate(raw, NOW);
  assert.equal(s.version, SAVE_VERSION);
  assert.equal(JSON.stringify(raw), before, '받은 원본은 그대로');
  const sword = s.inventory.find((x) => x.id === 'it_old_sword');
  assert.equal(sword.ilvl, itemLevelOf(24, 'epic', 'quest'));
  assert.deepEqual(sword.mods.map((m) => m.t || null), [null, 8, 6, 7]); // 티어 그대로
  assert.equal(sword.mods[0].v, 4); // 바탕 기본 옵션은 그대로
  const [a8lo, a8hi] = tierRange('atk', 8);
  assert.equal(sword.mods[1].v, Math.round((a8lo + a8hi) / 2)); // 예전 T8 은 범위가 1~1 이라 가운데로
  const [c6lo, c6hi] = tierRange('atkLocal', 6);
  const [o6lo, o6hi] = legacyTierRange('atkLocal', 6);
  assert.equal(sword.mods[2].v, roundVal('atkLocal', c6lo + (c6hi - c6lo) * ((20 - o6lo) / (o6hi - o6lo))));
  const [h7lo, h7hi] = tierRange('aspd', 7);
  assert.ok(sword.mods[3].v >= h7lo && sword.mods[3].v <= h7hi, `공격 속도 ${sword.mods[3].v}`);
  // 공격력 다시 녹이기: (62 / 1.2 - 1 + 새 고정) × (1 + 새 %)
  const expectAtk = Math.round((62 / 1.2 - 1 + sword.mods[1].v) * (1 + sword.mods[2].v / 100));
  assert.equal(sword.atk, expectAtk);
  assert.ok(sword.atk > 62 * ITEM_POWER);
  // 유니크 퍼센트 옵션: 예전 맨 아래 값 → 새 정의 맨 아래 값
  const uniq = s.inventory.find((x) => x.id === 'it_old_unique');
  const d = u.mods[pctIdx - 1];
  assert.ok(Math.abs(uniq.mods[pctIdx].v - d.lo) <= (d.lo >= 5 ? 1 : 0.15), `${d.k} ${uniq.mods[pctIdx].v} vs ${d.lo}`);
  assert.ok(uniq.ilvl >= itemLevelOf(u.lv, 'legendary', 'quest'));
  // 한 번 옮긴 저장은 다시 옮기지 않는다
  const again = migrate(JSON.parse(JSON.stringify(s)), NOW);
  assert.deepEqual(again.inventory, s.inventory);
  // 같은 원본을 두 번 넘겨도 결과가 같다
  assert.deepEqual(migrate(raw, NOW).inventory, s.inventory);
});

test('예전 장비 옮기기: 관리자가 만든 장비는 손으로 정한 능력치를 그대로 둔다', () => {
  const it = {
    id: 'x', slot: 'armor', rarity: 'rare', name: '관리자 갑옷', level: 30, atk: 0, def: 123, hp: 456, luck: 0, source: 'admin', createdAt: NOW,
    mods: [{ k: 'hpPct', v: 3, a: 'i' }, { k: 'hp', v: 10, a: 'p', t: 7, id: 'healthy7', n: '건강한' }],
  };
  upgradeLegacyItem(it);
  assert.equal(it.def, 123);
  assert.equal(it.hp, 456);
  assert.ok(it.mods[1].v > 10);
});

test('관리자: 숨은 아이템 레벨을 정해서 만들고, 바꾸면 옵션을 그 레벨로 다시 굴린다', () => {
  let s = act(createInitialState(NOW, { seed: 'adm-il' }), 'admin/unlock', { key: '848715' }).state;
  s = act(s, 'admin/item', { slot: 'armor', rarity: 'epic', level: 20, ilvl: 90 }).state;
  const it = s.inventory[s.inventory.length - 1];
  assert.equal(it.ilvl, 90);
  const tiers = it.mods.filter((x) => x.t).map((x) => x.t);
  assert.ok(tiers.length >= 3 && tiers.every((t) => t <= 4), `ilvl 90 → ${tiers}`);
  const low = act(s, 'admin/item', { id: it.id, ilvl: 5 }).state.inventory.find((x) => x.id === it.id);
  assert.equal(low.ilvl, 5);
  assert.ok(low.mods.filter((x) => x.t).every((m) => m.t === 8));
  // 같은 값이면 다시 굴리지 않는다
  const same = act(s, 'admin/item', { id: it.id, ilvl: 90 }).state.inventory.find((x) => x.id === it.id);
  assert.deepEqual(same.mods, it.mods);
});
