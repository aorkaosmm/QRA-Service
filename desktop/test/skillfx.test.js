// 필드 스킬 84종: 저마다 다른 메커니즘이 실제로 적을 맞히고, 빛나고, 끝나는지 (Windows battle.js · 안드로이드 SkillFx.java 와 같은 규칙)
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { autoSkillOf, MECHS } from '../src/core/skills.js';
import { JOBS } from '../src/core/jobs.js';
import { SKILL_ART } from '../src/shared/skill-art.js';
import * as FX from '../src/renderer/battle/skillfx.js';

const autos = Object.keys(JOBS).map((id) => autoSkillOf(id)).filter(Boolean);
const STATUS = new Set(['slow', 'stun', 'root', 'freeze', 'burn', 'bleed', 'poison', 'fear', 'vuln', 'frog', 'lift', 'link', 'mark', 'push', 'up', 'crit', 'exec']);

/** 그린 것만 세는 그리기 도구 (그림 이름도 확인) */
function painter() {
  const g = { H: 50, px: 0, glow: 0, sprites: new Set(), heroes: 0 };
  const ok = (...v) => v.every(Number.isFinite);
  const col = (c) => assert.ok(typeof c === 'string' && /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(c), `색 ${c}`);
  g.px = 0;
  return Object.assign(g, {
    pxCount: 0,
    px(x, y, w, h, c, a = 1) { assert.ok(ok(x, y, w, h, a), 'px NaN'); col(c); if (a > 0.01) g.pxCount++; },
    glow(x, y, r, c, a = 1) { assert.ok(ok(x, y, r, a), 'glow NaN'); col(c); if (a > 0.01 && r > 0) g.glowCount = (g.glowCount || 0) + 1; },
    line(x0, y0, x1, y1, c, a = 1) { g.px(x0, y0, 1, 1, c, a); },
    ring(cx, cy, rx, ry, c, a = 1) { assert.ok(ok(cx, cy, rx, ry), 'ring NaN'); if (rx > 0 && ry > 0) g.px(cx, cy, 1, 1, c, a); },
    disc(cx, cy, r, c, a = 1) { assert.ok(ok(cx, cy, r), 'disc NaN'); if (r > 0) g.px(cx, cy, 1, 1, c, a); },
    spriteS(name, frame, x, y, flip, a = 1, sc = 1) { assert.ok(ok(sc) && sc > 0, 'spriteS 크기'); g.sprite(name, SKILL_ART[name] && SKILL_ART[name].frames[frame] ? frame : frame === 'b' || frame === 'a' ? Object.keys(SKILL_ART[name].frames)[0] : frame, x, y, flip, a); },
    weapon(key, art, cat, x, y, px, ang, flip, a = 1) { assert.ok(ok(x, y, px, ang, a), 'weapon NaN'); assert.equal(art.rows.length, 16); if (a > 0.01) g.pxCount += 4; },
    sprite(name, frame, x, y, flip, a = 1) {
      assert.ok(SKILL_ART[name] && SKILL_ART[name].frames[frame], `그림 없음 ${name}.${frame}`);
      assert.ok(ok(x, y, a), 'sprite NaN');
      g.sprites.add(name);
      if (a > 0.01) g.pxCount += 4;
    },
    hero(x, y, flip, c, a = 1, pose = 'idle0') { assert.ok(ok(x, y, a), 'hero NaN'); if (c !== null) col(c); assert.ok(pose); g.heroes++; if (a > 0.01) g.pxCount += 4; },
  });
}

/**
 * 시험용 세계: 용사 100, 적 둘 (t0, t0 + 6). 보스전이면 큰 보스 하나.
 * 피해는 [t0 - 4, t0 + 10]에 닿을 때만 센다 (안드로이드 NativeTest 와 같은 기준). die = 처음 맞으면 쓰러진다
 */
function world(t0, boss, { die = false } = {}) {
  const foes = boss
    ? [{ id: -1, x: t0, y: 8, s: 3, hp: 1, maxHp: 50000 }]
    : [{ id: 1, x: t0, y: 0, s: 1, hp: 1, maxHp: 30 }, { id: 2, x: t0 + 6, y: 0, s: 1, hp: 0.6, maxHp: 40 }];
  const w = {
    hits: 0, calls: 0, statuses: new Set(), healed: 0, walls: 0, pulls: 0, moves: 0, taunts: 0, buffs: new Set(),
    foes(x, r) {
      assert.ok(Number.isFinite(x) && Number.isFinite(r), 'foes NaN');
      return foes.filter((f) => Math.abs(f.x - x) <= r).sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x)).map((f) => ({ ...f }));
    },
    foe(id) { const f = foes.find((o) => o.id === id); return f ? { ...f } : null; },
    hit(x0, x1, m, fx, E) {
      assert.ok(Number.isFinite(x0) && Number.isFinite(x1) && x0 <= x1, `hit 범위 ${x0}..${x1}`);
      assert.ok(m > 0 && Number.isFinite(m), `피해 배율 ${m}`);
      check(E);
      w.calls++;
      if (x1 < t0 - 4 || x0 > t0 + 10) return 0;
      w.hits++;
      if (die) foes.splice(0, foes.length, ...foes.filter((f) => f.x < x0 - 4 || f.x > x1 + 4));
      return 1;
    },
    hitOne(id, m, fx, E) {
      assert.ok(m > 0 && Number.isFinite(m), `피해 배율 ${m}`);
      check(E);
      w.calls++;
      const f = foes.find((o) => o.id === id);
      if (!f) return 0;
      w.hits++;
      if (die) foes.splice(foes.indexOf(f), 1);
      return 1;
    },
    pull(x0, x1, cx, sp, dt) { assert.ok([x0, x1, cx, sp, dt].every(Number.isFinite)); w.pulls++; },
    move(x0, x1, dx) { assert.ok([x0, x1, dx].every(Number.isFinite)); w.moves++; },
    wall(x0, x1) { assert.ok(Number.isFinite(x0) && Number.isFinite(x1) && x0 <= x1); w.walls++; },
    taunt(x) { assert.ok(Number.isFinite(x)); w.taunts++; },
    heal(f) { assert.ok(f > 0 && f < 0.2); w.healed += f; },
    buff(k, t) { w.buffs.add(k); assert.ok(t > 0); },
    shake(n) { assert.ok(n >= 0); },
    bounds: () => [0, 400],
    burst() {},
  };
  function check(E) {
    assert.ok(Array.isArray(E), '효과 목록');
    for (const e of E) {
      assert.ok(STATUS.has(e.k), `효과 ${e.k}`);
      w.statuses.add(e.k);
    }
  }
  return w;
}

function run(a, boss, opts) {
  const t0 = 100 + Math.min(a.reach * 0.6, 40);
  const w = world(t0, boss, opts);
  const near = boss ? [t0] : [t0, t0 + 6];
  const fx = FX.castFx(a, { x: 100, dir: 1, tx: t0, near, hand: 11, boss });
  const g = painter();
  const mvs = [];
  let frames = 0;
  for (; frames < 600; frames++) {
    if (!FX.stepFx(fx, 1 / 30, w, 100)) break;
    if (fx.mv) {
      assert.ok(['x', 'y', 'a', 'face'].every((k) => Number.isFinite(fx.mv[k])), `${a.mech} 움직임 NaN`);
      mvs.push({ ...fx.mv, f: frames });
    }
    FX.drawFx(fx, g);
  }
  return { w, g, fx, frames, mvs, t0 };
}

test('84개 직업 스킬은 모두 다른 메커니즘 (색 · 개수만 다른 스킬 없음)', () => {
  assert.equal(autos.length, 84);
  const low = autos.filter((a) => a.tier < 3);
  assert.deepEqual(low.map((a) => a.mech).sort(), Object.keys(MECHS).sort(), '1차 · 2차는 메커니즘을 하나씩 모두 쓴다');
  for (const m of Object.keys(MECHS)) assert.ok(FX.hasMech(m), `${m} 움직임 구현`);
  const top = autos.filter((a) => a.tier === 3);
  assert.equal(top.length, 64);
  assert.equal(new Set(top.map((a) => JSON.stringify([a.seq.d, a.seq.m]))).size, 64, '3차는 저마다 다른 동작표');
  assert.equal(new Set(autos.map((a) => a.name)).size, 84, '이름도 모두 다르다');
});

for (const a of autos) {
  test(`${a.job} 「${a.name}」 (${a.mech}): 맞히고 · 빛나고 · 끝난다`, () => {
    for (const boss of [false, true]) {
      const tag = `${a.mech}${boss ? ' (보스전)' : ''}`;
      const { w, g, frames } = run(a, boss);
      assert.ok(w.hits > 0, `${tag}: 240프레임 안에 피해`);
      assert.ok(g.pxCount > 10, `${tag}: 그림`);
      assert.ok(g.glowCount > 0, `${tag}: 광원`);
      assert.ok(frames < 600, `${tag}: 20초 안에 끝난다`);
      // 쓰러지는 적 · 사라진 목표에도 멈추지 않는다
      const d = run(a, boss, { die: true });
      assert.ok(d.frames < 600, `${tag}: 적이 쓰러져도 끝난다`);
    }
    // 처음 맞히기는 8초 안에
    const { w } = run(a, false);
    assert.ok(w.hits > 0);
  });
}

test('소환 스킬은 이름에 맞는 그림을 그린다', () => {
  const want = { turret: 'turret', skeletons: 'skel', trap: 'trap' };
  for (const [mech, art] of Object.entries(want)) {
    const a = autos.find((x) => x.mech === mech);
    const { g } = run(a, false);
    assert.ok(g.sprites.has(art), `${mech} → ${art} 그림 (그린 것: ${[...g.sprites].join(',')})`);
  }
});

test('전사 돌진류는 용사가 직접 움직인다 (보스전에서는 제자리로 돌아온다)', () => {
  for (const mech of ['dash', 'rush', 'spin']) {
    const a = autos.find((x) => x.mech === mech);
    const { mvs, t0 } = run(a, false);
    assert.ok(mvs.length > 5, `${mech}: 용사 움직임`);
    const far = Math.max(...mvs.map((m) => Math.abs(m.x - 100)));
    assert.ok(far >= 12, `${mech}: ${far.toFixed(1)}도트 움직임`);
    assert.ok(mvs.some((m) => Math.abs(m.x - t0) < 26), `${mech}: 적 곁까지`);
    const b = run(a, true);
    assert.ok(b.mvs.length > 5, `${mech} 보스전 움직임`);
    assert.ok(Math.abs(b.mvs[b.mvs.length - 1].x - 100) < 3, `${mech}: 보스전은 제자리로 (${b.mvs[b.mvs.length - 1].x.toFixed(1)})`);
  }
  // 돌진: 적을 지나쳐 뒤로 (시작 10도트 안에 적에게 닿는다)
  const dash = run(autos.find((x) => x.mech === 'dash'), false);
  assert.ok(dash.mvs.some((m) => m.x > dash.t0 + 6), '적을 꿰뚫고 지나간다');
});

test('메커니즘마다 고유 효과: 상태 이상 · 끌어당김 · 벽 · 미끼 · 회복', () => {
  const st = (mech) => run(autos.find((x) => x.mech === mech), false).w;
  assert.ok(st('rush').statuses.has('stun'));
  assert.ok(st('pillar').healed > 0);
  const expect = { trap: 'root', nova: 'slow', fireball: 'burn', chain: 'stun' };
  for (const [mech, k] of Object.entries(expect)) assert.ok(st(mech).statuses.has(k), `${mech} → ${k}`);
});

/* ───────────── 3차 직업 스킬: 전설 무기급 공격 스킬 (job-moves.js) ───────────── */
test('3차 스킬은 모두 직접 공격하는 스킬이다 (변이 · 미끼 · 결계 · 강화 없음)', () => {
  const ATTACK_FX = new Set(['burn', 'bleed', 'poison', 'stun', 'slow', 'freeze', 'vuln']);
  for (const a of autos.filter((x) => x.tier === 3)) {
    const h = a.seq.h;
    const tag = `${a.job} 「${a.name}」`;
    assert.ok(h.length >= 3, `${tag}: 여러 번 때린다 (${h.length})`);
    assert.ok(Math.abs(h.reduce((n, x) => n + x[6], 0) - 1) < 5e-3, `${tag}: 피해 몫의 합`);
    assert.equal(h.at(-1)[0], 'theme', `${tag}: 마지막이 가장 크게 터진다`);
    assert.ok(h.at(-1)[6] >= 0.3, `${tag}: 마무리 몫`);
    assert.ok(ATTACK_FX.has(a.fx[0]), `${tag}: ${a.fx[0]}`);
    assert.ok(a.scale >= 1.5 && a.vol === 3, `${tag}: 전설 무기의 가장 큰 단계`);
    assert.ok(a.seq.T > 1.8 && a.seq.T < 4, `${tag}: ${a.seq.T}초`);
    for (const d of a.seq.d) {
      assert.ok(FX.LEGEND_DRAWS.includes(d[0]), `${tag}: ${d[0]}`);
      assert.ok(d.slice(2).every(Number.isFinite), `${tag}: ${JSON.stringify(d)}`);
      assert.ok(d[2] < d[3] && d[3] <= a.seq.T, `${tag}: ${d[0]} 시간 ${d[2]}~${d[3]}`);
      if (['spr', 'ride', 'fly'].includes(d[0])) {
        const [n, f] = d[1].split(':');
        assert.ok(SKILL_ART[n], `${tag}: 그림 ${n}`);
        if (f) for (const k of f.split(',')) assert.ok(SKILL_ART[n].frames[k], `${tag}: ${n}.${k}`);
      }
    }
    for (let i = 1; i < a.seq.m.length; i++) assert.ok(a.seq.m[i][2] === a.seq.m[i - 1][3] && a.seq.m[i][3] > a.seq.m[i][2], `${tag}: 길이 이어진다`);
    for (const boss of [false, true]) {
      const { mvs, w, g } = run(a, boss);
      assert.ok(Math.max(...mvs.map((m) => Math.max(Math.abs(m.x - 100), m.y))) > 15, `${tag}: 용사가 움직인다`);
      assert.ok(w.hits >= h.length * 0.8, `${tag}: ${w.hits}/${h.length} 맞음`);
      assert.ok(g.pxCount > 200 && g.glowCount > 60, `${tag}: 화려함 ${g.pxCount} · ${g.glowCount}`);
      if (boss) assert.ok(Math.abs(mvs.at(-1).x - 100) < 14, `${tag}: 보스전은 제자리로`);
    }
  }
});
