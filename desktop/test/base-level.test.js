import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateItem, raidItem } from '../src/core/items.js';
import { baseById, basesFor, catOf } from '../src/core/item-db.js';
import { fieldStage } from '../src/core/field-stages.js';
import { createRng } from '../src/core/rng.js';

test('사냥터 단계마다 바탕 장비가 레벨 구간에 맞는다 (드롭 · 상점 · 상자 · 레이드)', () => {
  for (const source of ['field', 'shop', 'reward', 'ad', 'quest', 'fieldBoss', 'raid']) {
    for (let n = 1; n <= 10; n++) {
      const L = fieldStage(n).itemLevel;
      const rng = createRng(`${source}${n}`);
      for (let i = 0; i < 200; i++) {
        const rarity = ['common', 'uncommon', 'rare', 'epic'][i % 4];
        const it = source === 'raid' ? raidItem(rng, { tier: n, level: L, rarity }) : generateItem(rng, { level: L, rarity, source });
        const b = baseById(it.base);
        const top = Math.max(...basesFor(catOf(it.slot, it.weaponType), L).map((x) => x.req));
        assert.ok(b.req <= L, `${source} ${n}단계 ${it.name}: ${b.req} > ${L}`);
        assert.ok(b.req >= top - 13, `${source} ${n}단계 ${it.name}: ${b.req} (최고 ${top})`);
      }
    }
  }
});

test('전설도 대부분 지금 레벨 구간에서 나온다', () => {
  for (let n = 3; n <= 10; n++) {
    const L = fieldStage(n).itemLevel;
    const rng = createRng(`leg${n}`);
    let old = 0;
    for (let i = 0; i < 1000; i++) if (baseById(generateItem(rng, { level: L, rarity: 'legendary', source: 'field' }).base).req < Math.min(L, 87) - 32) old += 1;
    assert.ok(old < 150, `${n}단계: 오래된 바탕 ${old}/1000`);
  }
});
