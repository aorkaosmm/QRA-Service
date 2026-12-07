import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

import {
  BASES, UNIQUES, SETS, SET_PIECES, JOB_WEAPONS, ITEM_CATS, WEAPON_CATS, RAID_SETS, setById,
} from '../src/core/item-db.js';
import { createRng } from '../src/core/rng.js';
import { setItem, raidItem, generateItem, uniqueItem, jobWeaponItem } from '../src/core/items.js';
import {
  ART, itemArt, itemArtKey, itemShape, wornColors, wornKey, setLook, raidColors,
} from '../src/shared/item-art.js';
import {
  setFxOf, setFxParts, setFxOutline, SET_FX_KINDS, THEME_FX, RAID_FX,
} from '../src/shared/set-fx.js';
import { composeHero } from '../src/shared/sprites.js';

const HEX = /^#[0-9a-f]{6}$/;
const mk = (cat, extra) => ({ slot: WEAPON_CATS.includes(cat) ? 'weapon' : cat, ...(WEAPON_CATS.includes(cat) ? { weaponType: cat } : {}), ...extra });
/** 보이는 그대로의 그림 (칸마다 색) */
const look = (item) => {
  const a = itemArt(item);
  return a.rows.map((r) => [...r].map((ch) => (ch === '.' ? '.' : a.palette[ch])).join(',')).join('/');
};

test('장비 그림은 16×16 도트, 쓰인 글자마다 색이 있다 (분류 7 · 등급 4)', () => {
  assert.equal(ART, 16);
  for (const cat of ITEM_CATS) {
    for (const rarity of ['common', 'rare', 'epic', 'legendary']) {
      const b = BASES.find((x) => x.cat === cat);
      const a = itemArt(mk(cat, { base: b.id, rarity }));
      assert.equal(a.rows.length, 16, `${cat} ${rarity}`);
      for (const r of a.rows) assert.equal(r.length, 16, `${cat} ${rarity}`);
      const used = new Set(a.rows.join('').replace(/\./g, ''));
      assert.ok(used.size >= 4, `${cat}: 색이 너무 적다`);
      for (const ch of used) assert.equal(typeof a.palette[ch], 'string', `${cat} ${rarity}: '${ch}' 색 없음`);
      // 외곽선(먹색)이 있어서 어떤 배경에서도 모양이 보인다
      assert.ok(a.rows.join('').includes('o'), `${cat}: 외곽선 없음`);
    }
  }
});

test('모든 장비 그림이 서로 다르다: 기본 210 · 유니크 1050 · 세트 160 · 전직 무기 84', () => {
  const seen = new Map();
  const add = (name, item) => {
    const k = look(item);
    assert.ok(!seen.has(k), `${name} 그림이 ${seen.get(k)} 와 같다`);
    seen.set(k, name);
  };
  for (const b of BASES) add(`기본 ${b.id}`, mk(b.cat, { base: b.id, rarity: 'common' }));
  for (const u of UNIQUES) add(`유니크 ${u.id}`, mk(u.cat, { base: u.base, rarity: 'legendary', uid: u.id }));
  for (const p of SET_PIECES) add(`세트 ${p.id}`, mk(p.cat, { base: p.base, rarity: 'legendary', set: p.set }));
  for (const w of JOB_WEAPONS) add(`전직 ${w.id}`, mk(w.cat, { base: `${w.cat}-${w.tier * 3}-1`, rarity: w.rarity, jw: w.id }));
  assert.equal(seen.size, BASES.length + UNIQUES.length + SET_PIECES.length + JOB_WEAPONS.length);
});

test('레이드 세트(보스 10)는 보스마다 색이 다르고, 같은 세트 4부위는 같은 색 계열', () => {
  const sig = new Set();
  for (let t = 1; t <= RAID_SETS.length; t++) {
    const c = raidColors(t);
    assert.match(c.c1, HEX);
    assert.match(c.c2, HEX);
    sig.add(`${c.c1}${c.c2}`);
    const arts = ['helmet', 'armor', 'cape'].map((cat) => itemArt(mk(cat, { base: BASES.find((b) => b.cat === cat).id, rarity: 'epic', raid: t })));
    for (const a of arts) assert.ok(Object.values(a.palette).includes(c.c2) || Object.values(a.palette).includes(c.c1) || t === 10, `레이드 ${t}: 세트 색`);
  }
  assert.equal(sig.size, RAID_SETS.length);
});

test('예전 저장의 장비(기본 · 고유 정보 없음)도 이름 · 레벨로 늘 같은 그림', () => {
  const old = { id: 'x1', slot: 'weapon', weaponType: 'bow', rarity: 'epic', name: '오래된 사냥꾼의 활', level: 44 };
  const a = itemArt(old);
  assert.equal(a.rows.length, 16);
  assert.deepEqual(itemArt({ ...old }), a);
  const s = itemShape(old);
  assert.equal(s.cat, 'bow');
  assert.equal(s.grade, 1);
  assert.ok(s.arch >= 0 && s.arch < 10);
  assert.equal(itemShape({ ...old, level: 80 }).grade, 2);
  assert.equal(itemShape({ ...old, level: 5 }).grade, 0);
  // 그림 열쇠: 그림을 정하는 값만 (공격력 · 강화 수치 같은 건 무관)
  assert.equal(itemArtKey(old), itemArtKey({ ...old, atk: 999, enh: 7 }));
  assert.notEqual(itemArtKey(old), itemArtKey({ ...old, rarity: 'legendary' }));
});

test('장착 모습: 투구 · 갑옷 · 망토 · 무기 그림 색이 용사 그림에 그대로 (Windows · 안드로이드 같은 표)', () => {
  assert.deepEqual(wornColors({}), {});
  assert.equal(wornKey({}), '-/-/-/-');
  const rng = createRng('worn');
  const set = SETS.find((s) => s.theme === 'holy');
  const gear = Object.fromEntries(['weapon', 'helmet', 'armor', 'cape'].map((slot) => [slot, setItem(rng, set.pieces.find((p) => p.slot === slot), 60)]));
  const c = wornColors(gear);
  assert.deepEqual(Object.keys(c).sort(), ['1', '2', '3', '4', '5', 'A', 'C', 'H', 'a', 'c', 'h', 'j', 'q'].sort());
  for (const v of Object.values(c)) assert.match(v, HEX);
  // 그 색은 장비 아이콘 팔레트에서 온다
  const helmPal = Object.values(itemArt(gear.helmet).palette).map((x) => String(x).slice(0, 7));
  assert.ok(helmPal.includes(c.h));
  const capePal = Object.values(itemArt(gear.cape).palette).map((x) => String(x).slice(0, 7));
  assert.ok(capePal.includes(c.c));
  // composeHero 팔레트에 들어간다 (직업 망토가 없으면)
  const hero = composeHero('idle0', gear);
  assert.equal(hero.palette.h, c.h);
  assert.equal(hero.palette.a, c.a);
  assert.equal(hero.palette['1'], c['1']);
  // 모습 열쇠: 장비가 바뀌면 바뀐다
  const k = wornKey(gear);
  assert.equal(k.split('/').length, 4);
  const other = generateItem(rng, { level: 60, rarity: 'rare', slot: 'helmet' });
  assert.notEqual(wornKey({ ...gear, helmet: other }), k);
  assert.equal(wornKey({ ...gear, helmet: null }).split('/')[1], '-');
});

test('풀세트 이펙트: 같은 세트(또는 레이드 세트) 4부위를 모두 껴야 켜진다', () => {
  const rng = createRng('setfx');
  const SL = ['weapon', 'helmet', 'armor', 'cape'];
  for (const set of SETS) {
    const gear = Object.fromEntries(SL.map((slot) => [slot, setItem(rng, set.pieces.find((p) => p.slot === slot), 60)]));
    const fx = setFxOf(gear);
    assert.ok(fx, set.id);
    assert.equal(fx.kind, THEME_FX[set.theme], set.id);
    assert.equal(fx.id, set.id);
    const L = setLook(set.id);
    assert.equal(fx.c1, L.trim);
    assert.equal(fx.c2, L.gem);
    assert.match(fx.c1, HEX);
    // 3부위면 꺼진다
    assert.equal(setFxOf({ ...gear, cape: generateItem(rng, { level: 60, rarity: 'legendary', slot: 'cape' }) }), null, set.id);
    assert.equal(setFxOf({ ...gear, cape: null }), null);
  }
  // 테마 16가지 → 무늬 16가지 (모두 다르다)
  assert.equal(new Set(Object.values(THEME_FX)).size, 16);
  assert.deepEqual([...SET_FX_KINDS].sort(), [...new Set(Object.values(THEME_FX))].sort());
  // 레이드 세트
  for (let tier = 1; tier <= 10; tier++) {
    const gear = Object.fromEntries(SL.map((slot) => [slot, raidItem(rng, { tier, level: 60, rarity: 'legendary', slot })]));
    const fx = setFxOf(gear);
    assert.equal(fx.kind, RAID_FX[tier]);
    assert.equal(fx.id, `R${tier}`);
    assert.equal(fx.c1, raidColors(tier).c1);
  }
  // 세트 2 + 레이드 2: 꺼진다 · 배열로 줘도 된다
  const s = SETS[0];
  const mixed = [setItem(rng, s.pieces[0], 30), setItem(rng, s.pieces[1], 30), raidItem(rng, { tier: 1, level: 30, rarity: 'epic', slot: 'armor' }), raidItem(rng, { tier: 1, level: 30, rarity: 'epic', slot: 'cape' })];
  assert.equal(setFxOf(mixed), null);
  assert.equal(setFxOf(null), null);
  // 유니크 · 전직 무기는 세트가 아니다
  assert.equal(setFxOf([uniqueItem(rng, UNIQUES[0], 30), jobWeaponItem(rng, 'warrior', 30)]), null);
});

test('풀세트 이펙트 무늬 16가지: 늘 같은 식(시각만으로 정해짐) · 용사 둘레 · 모두 다른 모양', () => {
  const shapes = new Set();
  for (const kind of SET_FX_KINDS) {
    for (const t of [0, 0.5, 3.21, 100.7]) {
      const a = setFxParts(kind, t);
      assert.deepEqual(setFxParts(kind, t), a, `${kind} t=${t}`);
      assert.ok(a.dots.length >= 5, `${kind}: 도트가 너무 적다`);
      // 몸을 감싸는 세트 빛은 모든 무늬에
      assert.ok(a.glows.some((g) => g.y === 9 && g.r === 13 && g.c === 1), kind);
      for (const g of a.glows) assert.ok(g.a > 0 && g.a <= 1 && g.r > 0, kind);
      for (const d of a.dots) {
        assert.ok(d.a >= 0 && d.a <= 1, `${kind}: 투명도`);
        assert.ok(Math.abs(d.x) <= 14 && d.y >= -2 && d.y <= 24, `${kind}: 용사 둘레 밖 (${d.x}, ${d.y})`);
        assert.ok(d.c === 0 || d.c === 1);
        assert.equal(typeof d.front, 'boolean');
      }
    }
    // 움직인다
    assert.notDeepEqual(setFxParts(kind, 0.3).dots, setFxParts(kind, 0.9).dots, kind);
    shapes.add(JSON.stringify(setFxParts(kind, 1.7).dots.map((d) => [Math.round(d.x), Math.round(d.y)])));
  }
  assert.equal(shapes.size, SET_FX_KINDS.length);
  // 모르는 무늬는 학자 무늬
  assert.deepEqual(setFxParts('???', 2), setFxParts('glyphs', 2));
  // 테두리는 숨 쉬듯 0.25 ~ 0.65
  for (let t = 0; t < 5; t += 0.05) {
    const a = setFxOutline(t);
    assert.ok(a >= 0.25 - 1e-9 && a <= 0.65 + 1e-9);
  }
});

test('안드로이드 테스트 자료(setfx-from-app.json)가 지금 식과 같다 (식을 바꾸면 scripts/make-test-fixtures.mjs 다시 실행)', () => {
  const file = fileURLToPath(new URL('../../mobile-app/android/app/src/test/resources/setfx-from-app.json', import.meta.url));
  if (!fs.existsSync(file)) return;
  const fx = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const kind of SET_FX_KINDS) {
    for (const sc of fx.parts[kind]) {
      const { t, ...parts } = sc;
      assert.deepEqual(parts, JSON.parse(JSON.stringify(setFxParts(kind, t))), `${kind} t=${t}: 자료가 낡았다`);
    }
  }
  for (const o of fx.outline) assert.equal(o.a, setFxOutline(o.t));
  assert.equal(fx.full.setup.gear.setFx.kind, THEME_FX[setById(fx.full.set).theme]);
});
