import { test } from 'node:test';
import assert from 'node:assert/strict';

import { BOSS_MOVE, bossMoveAt, bossMotion, bossFace, bossSkills, bossPatterns, hitSpan, hitsOnHero } from '../src/core/boss-moves.js';
import { FIELD_BOSSES, RAID_BOSSES, fieldBossOn } from '../src/core/constants.js';
import { BOSS_ART, BOSS_ARCHS, BOSS_W, BOSS_H } from '../src/shared/boss-art.js';

const FRAMES = new Set(['idle', 'squash', 'stretch', 'hurt']);
const IDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, ...FIELD_BOSSES.map((b) => b.id)];
const DT = 1 / 60;
const KINDS = ['orb', 'fall', 'bolt', 'blast', 'spikes', 'column', 'beam', 'chain', 'wave', 'tide', 'sweep', 'quake', 'claw', 'slash', 'vortex', 'cloud', 'pool', 'ring', 'cross', 'cage'];
const ALL = IDS.flatMap((id) => bossPatterns(id).map((def, i) => ({ id, i, def, name: `${id} ${def.name || def.desc}` })));
const move = (def, reach = 40) => ({ kind: 'skill', sec: 7, def, reach });
/** 동작 하나를 1/60초마다 [{ dx, dy, frame }] */
const trace = (m) => Array.from({ length: Math.floor(m.def.dur / DT) }, (_, i) => bossMotion(m.sec + i * DT, m));

test('보스 17종 × 3가지 공격이 모두 다르다: 공격 자리 · 순서, 몸의 움직임, 이름', () => {
  assert.equal(ALL.length, 51);
  const uniq = (f) => new Set(ALL.map(f)).size;
  // 색 · 생김새만 다른 것은 다른 패턴으로 치지 않는다
  assert.equal(uniq(({ def }) => JSON.stringify(def.hits.map((h) => h.slice(0, 4)))), 51, '공격');
  assert.equal(uniq(({ def }) => JSON.stringify(def.path)), 51, '움직임');
  assert.equal(uniq(({ def }) => def.desc), 51, '설명');
  assert.equal(new Set(ALL.filter((x) => x.i < 2).map(({ def }) => def.name)).size, 34, '스킬 이름');
  assert.deepEqual([...new Set(ALL.flatMap(({ def }) => def.hits.map((h) => h[0])))].sort(), [...KINDS].sort(), '공격 종류를 다 쓴다');
});

test('공격: 예고가 있고, 동작 안에 터지고, 무대 안에 있다', () => {
  for (const { i, def, name } of ALL) {
    // 다음 동작(4초 뒤) 전에 끝난다
    assert.ok(def.dur <= (i < 2 ? 3.6 : 1.5), `${name} 길이 ${def.dur}`);
    for (const [kind, at, a, b, tele] of def.hits) {
      assert.ok(KINDS.includes(kind), kind);
      assert.ok(tele >= 0.2 && at - tele >= 0 && at <= def.dur - 0.4, `${name} ${kind} ${at}`);
      if (a === -1) assert.ok(b >= 5 && b <= 30, name);
      else assert.ok(a >= 0 && a < b && b <= 1, `${name} ${a}~${b}`);
    }
    for (const at of def.land || []) assert.equal(bossMotion(7 + at + 0.001, move(def)).dy, 0, `${name} 착지 ${at}`);
  }
});

test('피해 합계는 패턴과 상관없이 같다: 용사에게 닿는 공격들이 나눠 갖고, 하나도 안 닿으면 마지막 공격', () => {
  assert.deepEqual(hitSpan(['orb', 1, 0.25, 0.5], 100, 200, 180), [125, 150]);
  assert.deepEqual(hitSpan(['orb', 1, -1, 9], 100, 200, 180), [171, 189]);
  for (const { def, name } of ALL) {
    for (const heroX of [100, 150, 198]) {
      const on = hitsOnHero(def.hits, 100, 200, heroX);
      assert.ok(on.length >= 1 && on.every((k) => def.hits[k]), name);
    }
  }
  assert.deepEqual(hitsOnHero([['orb', 1, 0, 0.1], ['orb', 2, 0, 0.2]], 100, 200, 190), [1]);
});

test('동작은 제자리에서 시작해 제자리로 끝나고, 용사를 지나치지 않고, 순간이동이 없다', () => {
  for (const { def, name } of ALL) {
    const tr = trace(move(def));
    assert.ok(tr.some((p) => p.dx !== 0 || p.dy !== 0 || p.frame !== tr[0].frame), `${name}: 몸이 움직인다`);
    assert.deepEqual([tr[0].dy, Math.abs(tr[0].dx) <= 1], [0, true], `${name}: 제자리에서 시작`);
    const last = bossMotion(7 + def.dur, move(def));
    assert.deepEqual([last.dx, last.dy], [0, 0], `${name}: 제자리로 끝`);
    const after = bossMotion(7 + def.dur, null);
    assert.deepEqual([after.dx, after.dy], [0, 0], `${name}: 끝난 뒤 쉬는 동작으로 이어진다`);
    for (const [i, p] of tr.entries()) {
      assert.ok([...FRAMES, 'hide'].includes(p.frame), `${name}: 모양 ${p.frame}`);
      assert.ok(p.dx <= 7 && p.dx >= -54, `${name}: 옆으로 ${p.dx}`);
      assert.ok(p.dy >= 0, `${name}: 높이 ${p.dy}`);
      if (i && p.frame !== 'hide' && tr[i - 1].frame !== 'hide') {
        assert.ok(Math.abs(p.dx - tr[i - 1].dx) <= 8 && Math.abs(p.dy - tr[i - 1].dy) <= 8, `${name} ${(i * DT).toFixed(2)}초`);
      }
    }
  }
});

test('쉬는 동안: 동작과 동작 사이에 용사 쪽으로 깡충 다가왔다가 제자리로, 동작이 시작할 때는 늘 제자리', () => {
  let prev = null;
  let minDx = 0;
  let maxDy = 0;
  for (let t = -6; t < 40; t += DT) {
    const p = bossMotion(t, null);
    assert.ok(FRAMES.has(p.frame));
    assert.ok(p.dx >= -6 && p.dx <= 0, `t=${t.toFixed(2)} dx ${p.dx}`);
    assert.ok(p.dy >= 0 && p.dy <= 5, `t=${t.toFixed(2)} dy ${p.dy}`);
    if (prev) assert.ok(Math.abs(p.dx - prev.dx) <= 2 && Math.abs(p.dy - prev.dy) <= 2, `t=${t.toFixed(2)} 부드럽게`);
    minDx = Math.min(minDx, p.dx);
    maxDy = Math.max(maxDy, p.dy);
    prev = p;
  }
  assert.equal(minDx, -6);
  assert.ok(maxDy >= 4, '깡충 뛴다');
  for (let sec = 0; sec < 60; sec++) {
    if (!bossMoveAt(sec)) continue;
    for (const t of [sec - 0.05, sec]) assert.deepEqual([bossMotion(t, null).dx, bossMotion(t, null).dy], [0, 0], `${sec}초 동작 직전`);
  }
  // 맞으면 쉬는 모양 대신 아파하는 모양, 같은 때는 늘 같은 모습 (작업표시줄 · 안드로이드가 같은 순간을 보여 준다)
  assert.equal(bossMotion(4.2, null, true).frame, 'hurt');
  assert.deepEqual(bossMotion(5.3, null), bossMotion(5.3, null));
  assert.deepEqual(bossMotion(-0.3, null).frame, bossMotion(1.7, null).frame);
});

test('보스는 용사 쪽을 본다 (그림은 오른쪽을 보니 용사가 왼쪽이면 뒤집는다)', () => {
  assert.equal(bossFace(100, 180), -1);
  assert.equal(bossFace(200, 180), 1);
  // 어떤 공격이든 용사 앞에서 멈추니 늘 용사 쪽
  const heroX = 120;
  const bossX = 180;
  const reach = Math.max(0, bossX - (heroX + 18));
  for (const { def } of ALL) for (const p of trace(move(def, reach))) assert.equal(bossFace(heroX, bossX + p.dx), -1);
});

test('보스 유형: 레이드 10단계 중 슬라임은 둘뿐, 필드 보스는 요일마다 다르고 그림 · 스킬이 모두 있다', () => {
  assert.equal(RAID_BOSSES.filter((b) => !b.art).length, 2);
  assert.equal(new Set(FIELD_BOSSES.map((b) => b.id)).size, 7);
  assert.equal(fieldBossOn(new Date(2026, 11, 21, 21).getTime()).id, 'gold-drake'); // 월요일
  for (const b of [...RAID_BOSSES, ...FIELD_BOSSES]) {
    if (b.id) assert.notEqual(bossSkills(b.id), bossSkills(1), b.name);
    if (!b.art) continue;
    const A = BOSS_ART[b.art];
    assert.ok(A && ['walk', 'glide', 'fly'].includes(b.motion), b.name);
    for (const f of FRAMES) {
      const rows = BOSS_ARCHS[A.arch][f];
      assert.equal(rows.length, BOSS_H);
      for (const r of rows) {
        assert.equal(r.length, BOSS_W);
        for (const c of r) assert.ok(c === '.' || A.pal[c], `${b.name} ${f} 색 ${c}`);
      }
    }
  }
});

test('날기 · 걷기 · 미끄러지기: 동작과 쉬는 동작이 순간이동 없이 이어진다', () => {
  for (const b of [...RAID_BOSSES, ...FIELD_BOSSES]) {
    const defs = bossPatterns(b.id || b.tier);
    let prev = null;
    for (let t = -6; t < 32; t += DT) {
      let m = null;
      for (let sec = Math.floor(t); sec > t - 4 && !m; sec--) {
        const at = bossMoveAt(sec);
        const def = at && defs[at.kind === 'skill' ? at.idx : 2];
        if (def && t - sec < def.dur) m = { ...at, sec, def, reach: 30 };
      }
      const p = bossMotion(t, m, false, b.motion || '');
      if (prev && p.frame !== 'hide' && prev.frame !== 'hide') assert.ok(Math.abs(p.dx - prev.dx) <= 7 && Math.abs(p.dy - prev.dy) <= 8, `${b.name} ${t.toFixed(2)} ${prev.dx},${prev.dy}→${p.dx},${p.dy}`);
      prev = p;
    }
  }
});
