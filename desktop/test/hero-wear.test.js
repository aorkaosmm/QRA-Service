import { test } from 'node:test';
import assert from 'node:assert/strict';

import { HELM_WORN, ARMOR_WORN, CAPE_WORN, WEAR_MX, WEAR_MY, WEAR_W, WEAR_H } from '../src/shared/hero-wear.js';
import {
  composeHero, dressedBody, gearFrom, HERO_FRAMES, HERO_HAND, HERO_POSES, HERO_BASE_PALETTE,
} from '../src/shared/sprites.js';
import { wearLook, wornKey } from '../src/shared/item-art.js';
import { worldPlayers, playerView } from '../src/core/world.js';

const STEPS = [{ orn: false, grand: false }, { orn: true, grand: false }, { orn: true, grand: true }];
const BODIES = ['idle0', 'idle1', 'walk0', 'walk1', 'hurt', 'blink', 'faint'];
const OPEN = [0, 1, 2, 3, 5, 6, 9];
const CLOSED = [4, 7, 8];
/** 작업 격자(24×22)에서 프레임 (x, y) 칸 */
const at = (rows, x, y) => rows[y + WEAR_MY][x + WEAR_MX];
/** 장비 없는 몸 그림 (같은 자세) */
const bare = (key) => dressedBody(key, {});
const it = (slot, arch, grade, extra = {}) => ({ slot, base: `${slot}-${arch}-${grade}`, rarity: 'rare', ...extra });

test('장착 모양: 분류마다 10종, 작업 격자 안, 쓰인 글자는 모두 용사 팔레트 칸', () => {
  assert.equal(WEAR_W, 24);
  assert.equal(WEAR_H, 22);
  const letters = new Set([...Object.keys(HERO_BASE_PALETTE), '.', '_']);
  const check = (s, where, { x0 = -WEAR_MX, x1 = 15 + WEAR_MX, y0 = -WEAR_MY, y1 = 15 } = {}) => {
    assert.ok(s.top >= y0 && s.top + s.rows.length - 1 <= y1, `${where}: 위아래 ${s.top}`);
    for (const r of s.rows) {
      assert.ok(s.left >= x0 && s.left + r.length - 1 <= x1, `${where}: 좌우 ${s.left}+${r.length}`);
      for (const ch of r) assert.ok(letters.has(ch), `${where}: 글자 ${ch}`);
    }
  };
  assert.equal(HELM_WORN.length, 10);
  HELM_WORN.forEach((h, i) => { for (const k of ['base', 'orn', 'grand']) check(h[k], `투구 ${i} ${k}`); });
  assert.equal(ARMOR_WORN.length, 10);
  ARMOR_WORN.forEach((a, i) => { for (const k of ['back', 'front', 'body', 'legs', 'apart']) if (a[k]) check(a[k], `갑옷 ${i} ${k}`); });
  // 망토는 composeHero 캔버스(32×24, 프레임 (0, 0) = (8, 7~9))에 그린다. 끝단은 발 높이(y 15)까지, 걸음에 들썩일 때 한 줄 더(y 16)
  assert.equal(CAPE_WORN.length, 10);
  CAPE_WORN.forEach((c, i) => check(c, `망토 ${i}`, { x0: -8, x1: 23, y0: -7, y1: 16 }));
  // 모자 밑 머리카락 칸은 늘 머리 색 (투구 색이 칠해지지 않는다)
  assert.deepEqual([HERO_BASE_PALETTE.m, HERO_BASE_PALETTE.M, HERO_BASE_PALETTE.u], [HERO_BASE_PALETTE.h, HERO_BASE_PALETTE.H, HERO_BASE_PALETTE.j]);
});

test('투구 10종 = 얼굴이 보이는 모자 7종 + 얼굴을 다 덮는 투구 3종', () => {
  assert.deepEqual(HELM_WORN.map((h, i) => (h.open ? i : -1)).filter((i) => i >= 0), OPEN);
  for (const arch of CLOSED) {
    const h = HELM_WORN[arch];
    // 덮는 투구는 아래 끝이 y 9 (그 아래는 목가리개 y 10)
    assert.equal(h.base.top + h.base.rows.length - 1, 9, `투구 ${arch}`);
    for (const step of STEPS) for (const key of BODIES) for (const armor of [null, ...ARMOR_WORN.map((_, a) => ({ arch: a, ...step }))]) {
      const rows = dressedBody(key, { helmet: { arch, ...step }, armor });
      // 피부 · 눈 · 볼은 손(어깨 아래)에만: 얼굴은 하나도 안 보인다
      rows.forEach((r, Y) => [...r].forEach((ch, X) => {
        if ('sSer'.includes(ch)) assert.ok(Y - WEAR_MY >= 11, `투구 ${arch} ${key} 갑옷 ${armor && armor.arch}: (${X - WEAR_MX}, ${Y - WEAR_MY}) ${ch}`);
      }));
    }
  }
  for (const arch of OPEN) {
    for (const step of STEPS) for (const key of BODIES) for (const armor of [null, ...ARMOR_WORN.map((_, a) => ({ arch: a, ...step }))]) {
      const rows = dressedBody(key, { helmet: { arch, ...step }, armor });
      const plain = bare(key);
      // 얼굴(눈 · 볼 · 뺨: x 7~13, y 6~9)은 맨머리와 똑같다 — 갑옷의 높은 어깨판도 얼굴 앞으로 올라오지 않는다
      for (let y = 6; y <= 9; y++) for (let x = 7; x <= 13; x++) {
        const fy = key === 'idle1' ? y + 1 : key === 'walk1' ? y - 1 : y;
        assert.equal(at(rows, x, fy), at(plain, x, fy), `모자 ${arch} ${key} 갑옷 ${armor && armor.arch} (${x}, ${fy})`);
      }
      // 투구 색 칸(h H j)은 모자 모양에서만 — 바탕 머리카락은 m M u 로 남는다
      if (key === 'idle0' && !armor) {
        const hat = new Set();
        for (const k of ['base', 'orn', 'grand']) {
          const s = HELM_WORN[arch][k];
          if (k !== 'base' && !step[k]) continue;
          s.rows.forEach((r, i) => [...r].forEach((ch, j) => { if (ch !== '.' && ch !== '_') hat.add(`${s.left + j},${s.top + i}`); }));
        }
        rows.forEach((r, Y) => [...r].forEach((ch, X) => {
          if ('hHj'.includes(ch)) assert.ok(hat.has(`${X - WEAR_MX},${Y - WEAR_MY}`), `모자 ${arch}: (${X - WEAR_MX}, ${Y - WEAR_MY}) 머리카락이 투구 색`);
        }));
      }
    }
    // 눈을 깜빡이면 모자를 써도 눈이 감긴다
    const open = dressedBody('idle0', { helmet: { arch, orn: true, grand: true } });
    const shut = dressedBody('blink', { helmet: { arch, orn: true, grand: true } });
    assert.equal(at(open, 9, 7), 'e');
    assert.equal(at(open, 12, 8), 'e');
    assert.notEqual(open.join(''), shut.join(''), `모자 ${arch}: 깜빡임`);
  }
});

test('투구 · 갑옷 · 망토 모양이 서로 다르고, 투구는 장식 단계마다 더 화려해진다', () => {
  for (const step of STEPS) {
    const helms = new Set(HELM_WORN.map((_, arch) => dressedBody('idle0', { helmet: { arch, ...step } }).join('/')));
    const arms = new Set(ARMOR_WORN.map((_, arch) => dressedBody('idle0', { armor: { arch, ...step } }).join('/')));
    assert.equal(helms.size, 10);
    assert.equal(arms.size, 10);
  }
  HELM_WORN.forEach((_, arch) => {
    const [a, b, c] = STEPS.map((step) => dressedBody('idle0', { helmet: { arch, ...step } }).join('/'));
    assert.notEqual(a, b, `투구 ${arch}: 장식`);
    assert.notEqual(b, c, `투구 ${arch}: 큰 장식`);
  });
  const capes = new Set(CAPE_WORN.map((_, arch) => composeHero('idle0', { cape: it('cape', arch, 1) }).rows.join('/')));
  assert.equal(capes.size, 10);
  // 같은 모양이라도 아이템이 다르면(희귀도 · 재질) 색이 다르다
  const p1 = composeHero('idle0', { helmet: it('helmet', 2, 0, { rarity: 'common' }) }).palette;
  const p2 = composeHero('idle0', { helmet: it('helmet', 2, 2, { rarity: 'legendary' }) }).palette;
  assert.notEqual(p1.h, p2.h);
});

test('장비가 없으면 예전 용사 그림 그대로, 손(무기 손잡이 자리)은 갑옷을 입어도 그 자리', () => {
  const LEAN = { atk0: -1, atk1: 1 };
  const BODY = { atk0: 'idle0', atk1: 'walk0', atk2: 'idle0' };
  for (const pose of HERO_POSES) {
    const want = Array.from({ length: 24 }, () => Array(32).fill('.'));
    HERO_FRAMES[BODY[pose] || pose].forEach((r, y) => [...r].forEach((ch, x) => { if (ch !== '.') want[8 + y][8 + x + (LEAN[pose] || 0)] = ch; }));
    // (atk1 의 휘두름 빛 6 은 무기와 상관없이 그린다 — 몸만 비교)
    assert.deepEqual(composeHero(pose, {}).rows.map((r) => r.replace(/6/g, '.')), want.map((r) => r.join('')), pose);
  }
  // 작업 격자로 입혀도 맨몸은 프레임 그대로 (밖으로 넘친 칸 없음)
  for (const key of BODIES.filter((k) => k !== 'faint')) {
    const rows = bare(key);
    rows.forEach((r, Y) => [...r].forEach((ch, X) => {
      const x = X - WEAR_MX;
      const y = Y - WEAR_MY;
      assert.equal(ch, x >= 0 && x < 16 && y >= 0 && y < 16 ? HERO_FRAMES[key][y][x] : '.', `${key} (${x}, ${y})`);
    }));
  }
  for (let arch = 0; arch < 10; arch++) {
    const rows = dressedBody('idle0', { armor: { arch, orn: true, grand: true } });
    assert.notEqual(at(rows, HERO_HAND.x, HERO_HAND.y), '.', `갑옷 ${arch}: 손`);
    assert.notEqual(at(rows, HERO_HAND.x, HERO_HAND.y), 'o', `갑옷 ${arch}: 손`);
  }
});

test('가상 플레이어도 레벨에 맞는 장비 모습을 입는다 (사람마다 늘 같은 모양)', () => {
  const players = worldPlayers().slice(0, 40).map((p) => playerView(p, '2026-12-07'));
  const keys = new Set();
  for (const p of players) {
    const looks = p.gear.looks;
    for (const slot of ['weapon', 'helmet', 'armor', 'cape']) {
      if (!p.gear[slot]) { assert.equal(looks[slot], undefined); continue; }
      const cat = slot === 'weapon' ? p.gear.weaponType : slot;
      assert.match(looks[slot], new RegExp(`^${cat}-\\d-${p.level >= 61 ? 2 : p.level >= 31 ? 1 : 0}$`), `${p.id} ${slot}`);
    }
    const g = gearFrom({ ...p.gear, job: p.job });
    const L = wearLook(g);
    for (const slot of ['helmet', 'armor', 'cape']) assert.equal(Boolean(L[slot]), Boolean(p.gear[slot]), `${p.id} ${slot}`);
    keys.add(wornKey(g));
    // 같은 사람은 늘 같은 모습
    assert.deepEqual(playerView(worldPlayers().find((q) => q.id === p.id), '2026-12-08').gear.looks, looks);
  }
  assert.ok(keys.size >= 30, `모습 ${keys.size}가지`);
  // 모습 정보가 없는 예전 요약(등급만)은 맨몸 그림에 등급 색
  const old = gearFrom({ weapon: 'epic', helmet: 'rare', armor: 'epic', cape: 'legendary', weaponType: 'sword' });
  assert.deepEqual(wearLook(old), { helmet: null, armor: null, cape: null });
  assert.equal(wornKey(old), '-/-/-/-');
});
