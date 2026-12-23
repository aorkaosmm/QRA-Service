import { test } from 'node:test';
import assert from 'node:assert/strict';

import { BOSS_MOVE, BOSS_LAND, bossMoveAt, bossMotion, bossFace, bossSkills } from '../src/core/boss-moves.js';
import { FIELD_BOSSES, RAID_BOSSES, fieldBossOn } from '../src/core/constants.js';
import { BOSS_ART, BOSS_ARCHS, BOSS_W, BOSS_H } from '../src/shared/boss-art.js';

const FRAMES = new Set(['idle', 'squash', 'stretch', 'hurt']);
const IDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, ...FIELD_BOSSES.map((b) => b.id)];
const FXS = [...new Set(IDS.flatMap((id) => bossSkills(id).map((s) => s.fx)))];
const DT = 1 / 60;
const skill = (fx, reach = 40) => ({ kind: 'skill', sec: 7, fx, reach });
/** 동작 하나를 1/60초마다 [{ dx, dy, frame }] */
const trace = (move, dur) => Array.from({ length: Math.floor(dur / DT) }, (_, i) => bossMotion(move.sec + i * DT, move));

test('보스 스킬 모양은 11가지, 모두 몸이 움직인다 (가만히 서서 쓰는 스킬 없음)', () => {
  assert.deepEqual(FXS.sort(), ['beam', 'bolt', 'cloud', 'dash', 'orb', 'pillar', 'pool', 'rain', 'shock', 'slam', 'wave']);
  const looks = new Set();
  for (const fx of FXS) {
    const tr = trace(skill(fx), BOSS_MOVE.skill.dur);
    assert.ok(tr.some((p) => p.dx !== 0 || p.dy !== 0), `${fx}: 몸이 움직인다`);
    looks.add(tr.map((p) => `${p.dx},${p.dy},${p.frame}`).join('/'));
  }
  assert.equal(looks.size, FXS.length, '스킬마다 움직임이 다르다');
});

test('동작은 제자리에서 시작해 제자리로 끝나고, 오른쪽 끝을 넘지 않는다 (공격 · 돌진 · 파도 · 늪만 앞으로)', () => {
  const moves = [{ kind: 'attack', sec: 3 }, ...FXS.map((fx) => skill(fx))];
  for (const m of moves) {
    const dur = m.kind === 'attack' ? BOSS_MOVE.attack.dur : BOSS_MOVE.skill.dur;
    const tr = trace(m, dur);
    const name = m.fx || m.kind;
    assert.equal(tr[0].dy, 0, `${name}: 땅에서 시작`);
    assert.ok(Math.abs(tr[0].dx) <= 2, `${name}: 제자리에서 시작`);
    const last = bossMotion(m.sec + dur - 0.01, m);
    assert.deepEqual([Math.abs(last.dx) <= 1, last.dy], [true, 0], `${name}: 제자리로 끝 (${last.dx}, ${last.dy})`);
    // 동작이 끝나면 쉬는 동작(제자리)으로 이어진다
    const after = bossMotion(m.sec + dur, null);
    assert.deepEqual([after.dx, after.dy], [0, 0], `${name}: 끝난 뒤`);
    for (const [i, p] of tr.entries()) {
      assert.ok(FRAMES.has(p.frame), `${name}: 모양 ${p.frame}`);
      assert.ok(p.dx <= 6, `${name}: 오른쪽 끝을 넘지 않는다 (${p.dx})`);
      assert.ok(name === 'dash' || p.dx >= -14, `${name}: 용사를 지나치지 않는다 (${p.dx})`);
      assert.ok(p.dy >= 0 && p.dy <= 24, `${name}: 높이 ${p.dy}`);
      if (i === 0) continue;
      // 순간이동 없이 부드럽게 (1/60초에 몇 칸만)
      const q = tr[i - 1];
      assert.ok(Math.abs(p.dx - q.dx) <= 3, `${name} ${(i * DT).toFixed(2)}초: 옆으로 ${q.dx}→${p.dx}`);
      assert.ok(Math.abs(p.dy - q.dy) <= 4, `${name} ${(i * DT).toFixed(2)}초: 위아래 ${q.dy}→${p.dy}`);
    }
  }
  // 돌진은 시작할 때 정한 거리만큼 (용사 바로 앞까지)
  assert.equal(Math.min(...trace(skill('dash', 37), BOSS_MOVE.skill.dur).map((p) => p.dx)), -37);
  assert.ok(trace(skill('dash', 0), BOSS_MOVE.skill.dur).every((p) => p.dx === 0));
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

test('땅에 쿵 닿는 순간 = 몸이 내려앉는 때 (먼지 · 화면 흔들림이 몸과 맞는다)', () => {
  for (const [fx, land] of Object.entries(BOSS_LAND)) {
    assert.ok(FXS.includes(fx), fx);
    assert.ok(land.at > BOSS_MOVE.skill.cast - 0.2 && land.at < BOSS_MOVE.skill.dur, `${fx}: ${land.at}초`);
    const m = skill(fx);
    const down = bossMotion(m.sec + land.at + 0.01, m);
    assert.deepEqual([down.dy, down.frame], [0, 'squash'], `${fx}: 착지`);
    if (fx !== 'dash') assert.ok(bossMotion(m.sec + land.at - 0.02, m).dy > 0, `${fx}: 직전엔 공중`);
  }
});

test('보스는 용사 쪽을 본다 (그림은 오른쪽을 보니 용사가 왼쪽이면 뒤집는다)', () => {
  assert.equal(bossFace(100, 180), -1);
  assert.equal(bossFace(200, 180), 1);
  // 돌진해도 용사 앞에서 멈추니 늘 용사 쪽
  const heroX = 120;
  const bossX = 180;
  const reach = Math.max(0, bossX - (heroX + 18));
  for (const p of trace(skill('dash', reach), BOSS_MOVE.skill.dur)) assert.equal(bossFace(heroX, bossX + p.dx), -1);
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

test('날기 · 걷기 · 미끄러지기: 순간이동 없이 이어지고, 착지 때는 땅에 닿는다', () => {
  for (const motion of ['walk', 'glide', 'fly']) {
    let prev = null;
    for (let t = -6; t < 70; t += DT) {
      const sec = [0, 1].map((k) => Math.floor(t) - k).find((x) => { const m = bossMoveAt(x); return m && t - x < (m.kind === 'attack' ? 0.8 : 1.8); });
      const m = sec === undefined ? null : bossMoveAt(sec);
      const p = bossMotion(t, m && { ...m, sec, fx: 'orb' }, false, motion);
      assert.ok(FRAMES.has(p.frame) && p.dy >= 0 && p.dy <= 24 && p.dx <= 6);
      if (prev) assert.ok(Math.abs(p.dx - prev.dx) <= 3 && Math.abs(p.dy - prev.dy) <= 3, `${motion} ${t.toFixed(2)} ${prev.dy}→${p.dy}`);
      prev = p;
    }
    for (const [fx, land] of Object.entries(BOSS_LAND)) assert.equal(bossMotion(7 + land.at + 0.01, skill(fx), false, motion).dy, 0, `${motion} ${fx}`);
  }
});
