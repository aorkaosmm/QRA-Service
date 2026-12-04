// 필드 스킬 이펙트 · 기본 공격 투사체. Windows 작업표시줄 필드(battle.js)와 안드로이드 네이티브 필드(SkillFx.java)가 같은 규칙을 쓴다.
// 좌표는 필드 도트 단위: x = 오른쪽, y = 땅(0)에서 위로. 그리기는 painter(g)의 기본 도형 5개만 쓴다.
//   g.px(x, y, w, h, color, a)  — 왼쪽 아래가 (x, y)인 사각형
//   g.glow(x, y, r, color, a)   — 더해지는 빛(광원)
//   g.line(x0, y0, x1, y1, color, a)
//   g.ring(cx, cy, rx, ry, color, a, from, to) — 타원 테두리 (라디안, 0 = 오른쪽, 위가 +)
//   g.disc(cx, cy, r, color, a) — 채운 원
// 피해는 world(w)로 알린다: w.hit(x0, x1, m, fx) = [x0, x1] 안의 적에게 공격력 × m, w.near(x, range) = 가까운 적 x 목록,
// w.any(x0, x1) = 그 사이에 적이 있는지, w.burst(x, y, color, n) = 파편.

import { FX_REACH } from '../../core/skills.js';

const R = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const TAU = Math.PI * 2;

/** 하늘에서 내리꽂는 기둥 (나머지는 땅에서 솟는다) */
const SKY_PILLAR = { holy: true, bolt: true };
/** 날아다니는 소환수 */
const FLYING = { hawk: true, spirit: true, drone: true, phoenix: true };
/** 멀리서 쏘는 소환수 */
const SHOOTER = { turret: true, drone: true };

/**
 * 자동 시전 스킬 하나를 만든다.
 * a = { fx, shape, color, color2, n, mult, reach } (skills.js 의 자동 시전 스킬), o = { x: 용사 x, dir: 바라보는 쪽, tx: 목표 x, near: 가까운 적 x 목록, hand: 손 높이 }
 */
export function castFx(a, o) {
  const n = Math.max(1, a.n || 1);
  const dir = o.dir || 1;
  const x = o.x;
  const hand = o.hand ?? 11;
  const near = (o.near && o.near.length ? o.near : [o.tx ?? x + dir * 30]).slice();
  const tx = o.tx ?? near[0];
  const reach = a.reach || FX_REACH[a.fx] || 60;
  const fx = {
    fx: a.fx, shape: a.shape, c: a.color || '#ffffff', c2: a.color2 || '#ffffff', n, mult: a.mult || 1, x, dir, tx, hand, reach,
    t: 0, dur: 0.5, hits: [], parts: [], follow: false, boss: Boolean(o.boss),
  };
  const add = (at, x0, x1, m, extra = {}) => fx.hits.push({ at, x0: Math.min(x0, x1), x1: Math.max(x0, x1), m, done: false, ...extra });
  switch (a.fx) {
    case 'slash': {
      for (let i = 0; i < n; i++) {
        const t0 = i * 0.12;
        fx.parts.push({ t0, y: hand - 3 + (i % 2) * 5 });
        add(t0 + 0.06, x + dir * 4, x + dir * 46, fx.mult / n);
      }
      fx.dur = (n - 1) * 0.12 + 0.34;
      break;
    }
    case 'whirl': {
      fx.follow = true;
      for (let i = 0; i < n; i++) add(0.3 * i + 0.15, x - 22, x + 22, fx.mult / n, { follow: true });
      fx.dur = 0.3 * n + 0.12;
      break;
    }
    case 'beam': {
      for (let i = 0; i < n; i++) {
        fx.parts.push({ t0: i * 0.1, jit: n > 1 ? R(-1.5, 1.5) : 0 });
        add(i * 0.1 + 0.02, x + dir * 6, x + dir * reach, fx.mult / n);
      }
      fx.dur = (n - 1) * 0.1 + 0.22;
      break;
    }
    case 'pillar': {
      for (let i = 0; i < n; i++) {
        const px = near[i % near.length] + (i >= near.length ? (i % 2 ? 9 : -9) : 0);
        const t0 = i * 0.12;
        fx.parts.push({ t0, x: px, jag: [R(-2, 2), R(-2, 2), R(-2, 2), R(-2, 2), R(-2, 2), R(-2, 2), R(-2, 2), R(-2, 2)] });
        add(t0 + 0.14, px - 7, px + 7, fx.mult * (n > 1 ? 0.6 : 1));
      }
      fx.dur = (n - 1) * 0.12 + 0.5;
      break;
    }
    case 'rain': {
      for (let j = 0; j < n; j++) {
        const t0 = n > 1 ? (0.55 * j) / (n - 1) : 0;
        const xj = tx + (n > 1 ? R(-14, 14) : 0);
        fx.parts.push({ t0, x: xj, fall: 0.3 });
        add(t0 + 0.3, xj - 5, xj + 5, fx.mult * (n > 1 ? 0.45 : 1));
      }
      fx.dur = (n > 1 ? 0.55 : 0) + 0.3 + 0.25;
      break;
    }
    case 'orb': {
      let end = 0;
      for (let i = 0; i < n; i++) {
        const t0 = i * 0.15;
        const x0 = x + dir * 6;
        const x1 = near[i % near.length];
        const fly = clamp(Math.abs(x1 - x0) / 100, 0.12, 0.7);
        fx.parts.push({ t0, x0, x1, fly });
        add(t0 + fly, x1 - 14, x1 + 14, fx.mult / n, { boom: x1 });
        end = Math.max(end, t0 + fly + 0.35);
      }
      fx.dur = end;
      break;
    }
    case 'nova': {
      add(0.15, x - 30, x + 30, fx.mult);
      fx.dur = 0.5;
      break;
    }
    case 'quake': {
      add(0.12, x - 46, x + 46, fx.mult);
      for (let i = 0; i < 10; i++) fx.parts.push({ x: x + R(-10, 10), y: 1, vx: R(-45, 45), vy: R(40, 95), s: Math.random() < 0.4 ? 2 : 1 });
      fx.dur = 0.6;
      break;
    }
    case 'chain': {
      const nodes = [{ x: x + dir * 6, y: hand }];
      const targets = near.slice(0, n);
      // 보스전처럼 목표가 하나면 그 몸 위를 n번 튄다
      const hops = fx.boss ? n : targets.length;
      for (let k = 0; k < hops; k++) {
        const bx = targets[Math.min(k, targets.length - 1)] + (fx.boss ? R(-5, 3) : 0);
        nodes.push({ x: bx, y: fx.boss ? R(5, 16) : 6 });
      }
      for (let k = 1; k < nodes.length; k++) {
        const t0 = (k - 1) * 0.08;
        fx.parts.push({ t0, a: nodes[k - 1], b: nodes[k], jag: [R(-3, 3), R(-3, 3), R(-3, 3)] });
        if (!fx.boss || k === 1) add(t0 + 0.01, nodes[k].x - 3, nodes[k].x + 3, fx.mult);
      }
      fx.dur = (nodes.length - 2) * 0.08 + 0.3;
      break;
    }
    case 'bomb': {
      let end = 0;
      for (let j = 0; j < n; j++) {
        const t0 = j * 0.15;
        const x1 = near[j % near.length] + (near.length < n ? (j - (n - 1) / 2) * 6 : 0);
        const fly = fx.shape === 'rocket' ? 0.4 : 0.5;
        fx.parts.push({ t0, x0: x + dir * 6, x1, fly });
        add(t0 + fly, x1 - 16, x1 + 16, fx.mult / n, { boom: x1 });
        end = Math.max(end, t0 + fly + 0.4);
      }
      fx.dur = end;
      break;
    }
    case 'summon': {
      const fly = Boolean(FLYING[fx.shape]);
      fx.sx = x - dir * 8;
      fx.sy = fly ? 15 : 0;
      fx.cx = fx.sx;
      fx.cy = fx.sy;
      fx.home = fx.sx;
      const t0 = fx.shape === 'mech' ? 0.6 : 0.5;
      for (let k = 0; k < 3; k++) add(t0 + k * 0.5, 0, 0, fx.mult / 3, { dyn: true, r: fx.shape === 'mech' ? 12 : 5 });
      fx.dur = 1.95;
      break;
    }
    case 'aura': {
      fx.follow = true;
      add(0.2, x - 22, x + 22, fx.mult / 2, { follow: true });
      add(0.65, x - 22, x + 22, fx.mult / 2, { follow: true });
      fx.dur = 1.0;
      break;
    }
    case 'cloud': {
      fx.cx = tx;
      for (let k = 0; k < 4; k++) add(0.3 + k * 0.5, tx - 15, tx + 15, fx.mult / 4);
      for (let k = 0; k < 7; k++) fx.parts.push({ dx: R(-13, 13), r: R(2.5, 5), ph: R(0, TAU), sp: R(1.5, 3) });
      fx.dur = 2.1;
      break;
    }
    case 'trap': {
      let end = 0;
      for (let j = 0; j < n; j++) {
        const t0 = j * 0.12;
        const x1 = near[j % near.length] + (near.length < n ? (j - (n - 1) / 2) * 10 : 0);
        fx.parts.push({ t0, x0: x, x1, fly: 0.3, trig: null });
        add(0, x1 - 10, x1 + 10, fx.mult / n, { trap: j, boom: x1 });
        end = Math.max(end, t0 + 1.4 + 0.4);
      }
      fx.dur = end;
      break;
    }
    default:
      add(0.1, x - 20, x + 20, fx.mult);
      fx.dur = 0.4;
  }
  return fx;
}

/** 한 프레임 진행: 정해진 때가 되면 w.hit 으로 피해를 알린다. 끝나면 false */
export function stepFx(fx, dt, w, followX = null) {
  fx.t += dt;
  if (fx.follow && followX !== null) fx.x = followX;
  for (const h of fx.hits) {
    if (h.done) continue;
    if (h.trap !== undefined) {
      const p = fx.parts[h.trap];
      const armed = fx.t >= p.t0 + p.fly + 0.15;
      if (armed && (w.any(p.x1 - 6, p.x1 + 6) || fx.t >= p.t0 + 1.4)) {
        h.done = true;
        p.trig = fx.t;
        w.hit(h.x0, h.x1, h.m, fx);
        if (fx.shape === 'bomb') w.burst(p.x1, 4, fx.c, 10);
      }
      continue;
    }
    if (fx.t < h.at) continue;
    h.done = true;
    if (h.dyn) {
      const tgt = w.near(fx.cx, fx.reach)[0];
      const tx = tgt ?? fx.cx + fx.dir * 10;
      fx.lastTarget = tx;
      w.hit(tx - h.r, tx + h.r, h.m, fx);
      continue;
    }
    if (h.follow) { const d = fx.x - (h.x0 + h.x1) / 2; h.x0 += d; h.x1 += d; }
    w.hit(h.x0, h.x1, h.m, fx);
    if (h.boom !== undefined) w.burst(h.boom, 5, fx.c, fx.fx === 'bomb' ? 12 : 6);
  }
  if (fx.fx === 'quake') {
    for (const r of fx.parts) {
      r.vy -= 300 * dt;
      r.x += r.vx * dt;
      r.y = Math.max(0, r.y + r.vy * dt);
    }
  }
  if (fx.fx === 'summon') stepSummon(fx, w);
  return fx.t < fx.dur;
}

/** 소환수: 공격 때마다 목표에게 달려들었다 돌아온다 (포탑 · 드론은 제자리에서 쏜다) */
function stepSummon(fx, w) {
  const t = fx.t;
  const ranged = Boolean(SHOOTER[fx.shape]);
  const next = fx.hits.find((h) => !h.done);
  const prev = [...fx.hits].reverse().find((h) => h.done);
  if (ranged) { fx.cx = fx.sx; fx.cy = fx.sy + (FLYING[fx.shape] ? Math.sin(t * 6) * 1.5 : 0); return; }
  const lead = 0.18;
  if (next && t >= next.at - lead) {
    const tgt = w.near(fx.cx, fx.reach)[0] ?? fx.home + fx.dir * 14;
    const u = clamp((t - (next.at - lead)) / lead, 0, 1);
    const stop = tgt - Math.sign(tgt - fx.home || fx.dir) * 4;
    fx.cx = fx.home + (stop - fx.home) * u;
    fx.face = Math.sign(tgt - fx.home) || fx.dir;
  } else if (prev && t < prev.at + 0.25) {
    const from = fx.lastTarget !== undefined ? fx.lastTarget - Math.sign(fx.lastTarget - fx.home || fx.dir) * 4 : fx.home;
    const u = clamp((t - prev.at) / 0.25, 0, 1);
    fx.cx = from + (fx.home - from) * u;
  } else {
    fx.cx = fx.home;
  }
  fx.cy = fx.sy + (FLYING[fx.shape] ? Math.sin(t * 7) * 2 : 0);
}

/* ───────────── 그리기 ───────────── */

const fade = (u) => clamp(1 - u, 0, 1);

export function drawFx(fx, g) {
  switch (fx.fx) {
    case 'slash': return drawSlash(fx, g);
    case 'whirl': return drawWhirl(fx, g);
    case 'beam': return drawBeam(fx, g);
    case 'pillar': return drawPillar(fx, g);
    case 'rain': return drawRain(fx, g);
    case 'orb': return drawOrb(fx, g);
    case 'nova': return drawNova(fx, g);
    case 'quake': return drawQuake(fx, g);
    case 'chain': return drawChain(fx, g);
    case 'bomb': return drawBomb(fx, g);
    case 'summon': return drawSummon(fx, g);
    case 'aura': return drawAura(fx, g);
    case 'cloud': return drawCloud(fx, g);
    case 'trap': return drawTrap(fx, g);
    default: return drawNova(fx, g);
  }
}

function drawSlash(fx, g) {
  const { dir, c, c2 } = fx;
  for (const p of fx.parts) {
    const u = (fx.t - p.t0) / 0.34;
    if (u < 0 || u > 1) continue;
    const a = 1 - u * 0.75;
    const cx = fx.x + dir * (6 + 40 * u);
    const cy = p.y + 2;
    if (fx.shape === 'cross') {
      g.line(cx - 4, cy - 4, cx + 4, cy + 4, c, a);
      g.line(cx - 4, cy + 4, cx + 4, cy - 4, c, a);
      g.px(cx - 1, cy - 1, 2, 2, c2, a);
      g.glow(cx, cy, 11, c, 0.55 * a);
      continue;
    }
    const big = fx.shape === 'reaper';
    const r = big ? 9 : 7;
    const steps = big ? 6 : 5;
    for (let k = -steps; k <= steps; k++) {
      const th = k * (big ? 0.25 : 0.27);
      const ox = Math.cos(th);
      const oy = Math.sin(th);
      g.px(cx + dir * ox * r, cy + oy * r, 1, 1, c, a);
      if (big) g.px(cx + dir * ox * (r - 1), cy + oy * (r - 1), 1, 1, c, a * 0.8);
      if (Math.abs(k) <= steps - 2) g.px(cx + dir * ox * (r - 2), cy + oy * (r - 2), 1, 1, c2, a);
    }
    if (big) for (let j = 1; j <= 2; j++) g.ring(cx - dir * 4 * j, cy, r - 1, r - 1, c, a * 0.25, dir > 0 ? -1.2 : Math.PI - 1.2, dir > 0 ? 1.2 : Math.PI + 1.2);
    if (fx.shape === 'holy') { g.px(cx + dir * 2, cy + 5, 1, 3, c2, a); g.px(cx + dir * 1, cy + 6, 3, 1, c2, a); }
    g.glow(cx + dir * 3, cy, big ? 13 : 11, c, 0.55 * a);
  }
}

function drawWhirl(fx, g) {
  const { c, c2 } = fx;
  const span = 0.3 * fx.n;
  const a = fx.t < 0.08 ? fx.t / 0.08 : fx.t > span ? fade((fx.t - span) / 0.12) : 1;
  const cx = fx.x;
  const cy = 9;
  g.ring(cx, cy, 15, 5, c, 0.3 * a);
  const phi = (fx.t / 0.3) * TAU * fx.dir;
  for (const off of [0, Math.PI]) {
    for (let j = 0; j < 7; j++) {
      const ang = phi + off - j * 0.22 * fx.dir;
      g.px(cx + Math.cos(ang) * 15, cy + Math.sin(ang) * 5, j < 2 ? 2 : 1, 1, j < 2 ? c2 : c, a * (1 - j / 8));
    }
    g.glow(cx + Math.cos(phi + off) * 15, cy + Math.sin(phi + off) * 5, 6, c2, 0.6 * a);
  }
  if (fx.shape === 'storm') {
    for (let k = 0; k < 10; k++) {
      const ang = phi * 1.4 + k * 0.63;
      const r = 6 + k * 1.2;
      g.px(cx + Math.cos(ang) * r, 3 + k * 1.8, 2, 1, k % 2 ? c2 : c, a * 0.7);
    }
  } else if (fx.shape === 'blood') {
    for (let k = 0; k < 4; k++) g.px(cx + R(-16, 16), R(2, 14), 1, 1, '#ff4d4d', a * 0.8);
  } else {
    for (let k = 0; k < 2; k++) g.px(cx + R(-15, 15), R(4, 13), 1, 1, '#ffffff', a);
  }
  g.glow(cx, cy, 18, c, 0.4 * a);
}

const BEAM_W = { lance: 3, wave: 3, cut: 1, wind: 2, snipe: 1, shadow: 2, laser: 2, flame: 4, plasma: 4 };

function drawBeam(fx, g) {
  const { dir, c, c2 } = fx;
  for (const p of fx.parts) {
    const u = (fx.t - p.t0) / 0.2;
    if (u < 0 || u > 1) continue;
    const a = fade(u);
    const x0 = fx.x + dir * 7;
    const x1 = fx.x + dir * fx.reach;
    const y = fx.hand + p.jit;
    if (fx.shape === 'burst') {
      const sx = x0 + dir * fx.reach * u;
      g.line(sx - dir * 7, y, sx, y, c, 0.9);
      g.px(sx, y, 1, 1, c2, 1);
      g.glow(sx, y, 4, c, 0.6);
      if (u < 0.35) g.glow(x0, y, 6, c2, 0.8 * (1 - u / 0.35));
      continue;
    }
    if (fx.shape === 'wave') {
      for (let xx = 0; xx <= fx.reach - 7; xx += 1) {
        const wy = y + Math.sin(xx * 0.35 - fx.t * 30) * 2;
        g.px(x0 + dir * xx, wy, 1, 2, c, a * 0.85);
        if (xx % 3 === 0) g.px(x0 + dir * xx, wy + 1, 1, 1, c2, a);
      }
      g.glow(x1, y, 9, c, 0.5 * a);
      continue;
    }
    const w = BEAM_W[fx.shape] || 2;
    const half = (w - 1) / 2;
    for (let d = -half; d <= half; d += 1) g.line(x0, y + d, x1, y + d, c, a * (Math.abs(d) > 1 ? 0.45 : 0.8));
    g.line(x0, y, x1, y, c2, a);
    if (fx.shape === 'lance') { g.px(x1, y - 2, 1, 5, c2, a); g.px(x1 + dir, y - 1, 1, 3, c, a); g.px(x1 + dir * 2, y, 1, 1, c, a); }
    if (fx.shape === 'flame') for (let k = 0; k < 6; k++) g.disc(x0 + dir * R(4, fx.reach - 4), y + R(-2, 2), R(1, 2.5), Math.random() < 0.5 ? c : c2, a * 0.6);
    if (fx.shape === 'plasma') for (let xx = 10; xx < fx.reach; xx += 12) g.ring(x0 + dir * xx, y, 2, 3, c2, a * 0.7);
    if (fx.shape === 'cut') g.glow((x0 + x1) / 2, y, 20, c2, 0.5 * a);
    for (let xx = 10; xx < fx.reach; xx += 16) g.glow(x0 + dir * xx, y, 7, c, 0.35 * a);
    g.glow(x0, y, 9, c, 0.7 * a);
  }
}

function drawPillar(fx, g) {
  const { c, c2 } = fx;
  const top = g.H + 2;
  for (const p of fx.parts) {
    const u = (fx.t - p.t0) / 0.5;
    if (u < 0 || u > 1) continue;
    const a = u < 0.3 ? 1 : fade((u - 0.3) / 0.7);
    const x = p.x;
    if (SKY_PILLAR[fx.shape]) {
      const grow = clamp(u / 0.15, 0, 1);
      const y0 = top - top * grow;
      if (fx.shape === 'bolt') {
        let px0 = x;
        let py0 = top;
        const seg = top / p.jag.length;
        for (let k = 1; k <= p.jag.length; k++) {
          const ny = Math.max(y0, top - seg * k);
          const nx = x + (k === p.jag.length ? 0 : p.jag[k - 1]);
          g.line(px0, py0, nx, ny, c, a);
          g.line(px0 + 1, py0, nx + 1, ny, c2, a);
          px0 = nx;
          py0 = ny;
          if (ny <= y0) break;
        }
      } else {
        g.px(x - 2, y0, 5, top - y0, c, a * 0.55);
        g.px(x - 1, y0, 3, top - y0, c2, a * 0.8);
        g.px(x - 4, y0, 1, top - y0, c, a * 0.25);
        g.px(x + 4, y0, 1, top - y0, c, a * 0.25);
      }
      g.glow(x, 2, 15, c, 0.75 * a);
      g.glow(x, top / 2, 10, c, 0.35 * a);
      if (grow >= 1) g.ring(x, 1, 4 + 8 * u, 2 + 2 * u, c2, a * 0.8);
      continue;
    }
    if (fx.shape === 'mark') {
      const r = u < 0.3 ? 10 - 5 * (u / 0.3) : 5;
      g.ring(x, 7, r, r, c, a);
      g.line(x - r - 2, 7, x - r + 2, 7, c, a);
      g.line(x + r - 2, 7, x + r + 2, 7, c, a);
      g.line(x, 7 - r - 2, x, 7 - r + 2, c, a);
      g.line(x, 7 + r - 2, x, 7 + r + 2, c, a);
      if (u > 0.28) { const v = (u - 0.28) / 0.72; g.disc(x, 7, 2 + 7 * v, c2, (1 - v) * 0.8); g.glow(x, 7, 16, c, (1 - v) * 0.8); }
      continue;
    }
    const hgt = Math.round(Math.min(1, u / 0.18) * (fx.shape === 'bone' ? 14 : fx.shape === 'ice' ? 22 : 28));
    if (fx.shape === 'flame') {
      g.px(x - 2, 0, 5, hgt, c, a);
      g.px(x - 1, 0, 3, Math.max(1, hgt - 3), c2, a);
      g.px(x - 1 + (Math.floor(fx.t * 20) % 2), hgt, 2, 2, c2, a);
      g.glow(x, hgt / 2, 12, c, 0.6 * a);
    } else if (fx.shape === 'ice') {
      for (let j = 0; j < hgt; j++) {
        const w = Math.max(1, Math.round(6 * (1 - j / (hgt + 1))));
        g.px(x - Math.floor(w / 2), j, w, 1, c, a);
      }
      g.px(x, 2, 1, Math.max(1, hgt - 5), c2, a * 0.8);
      g.glow(x, hgt / 2, 12, c, 0.5 * a);
    } else {
      for (const ox of [-4, 0, 4]) {
        const hh = Math.round(hgt * (ox ? 0.75 : 1));
        for (let j = 0; j < hh; j++) g.px(x + ox - (j < hh - 2 ? 1 : 0), j, j < hh - 2 ? 3 : 1, 1, c, a);
        g.px(x + ox, hh, 1, 1, c2, a);
      }
      g.glow(x, 6, 10, c, 0.35 * a);
    }
  }
}

function drawRain(fx, g) {
  const { c, c2 } = fx;
  const top = g.H + 4;
  for (const p of fx.parts) {
    const u = (fx.t - p.t0) / p.fall;
    if (u < 0) continue;
    if (u < 1) {
      const y = top - top * u;
      const x = p.x + (1 - u) * 6 * fx.dir;
      switch (fx.shape) {
        case 'blade': g.px(x, y, 1, 5, '#eef3fa', 1); g.px(x - 1, y + 5, 3, 1, c, 1); g.px(x, y + 6, 1, 1, c2, 1); g.glow(x, y + 2, 5, c, 0.4); break;
        case 'fire': g.px(x, y, 1, 5, c, 1); g.px(x, y, 2, 2, c2, 1); g.glow(x, y + 1, 6, c, 0.6); break;
        case 'light': g.px(x, y, 1, 6, c2, 1); g.glow(x, y + 1, 5, c, 0.7); break;
        case 'shell': g.px(x, y + 3, 1, 3, '#9aa3b2', 0.3); g.disc(x, y, 1.5, '#3a3f4a', 1); g.px(x, y + 2, 1, 1, c2, Math.floor(fx.t * 20) % 2 ? 1 : 0.4); g.glow(x, y + 2, 4, c2, 0.6); break;
        case 'shard': g.px(x, y, 1, 4, c, 1); g.px(x - 1, y + 2, 3, 1, c2, 0.9); g.glow(x, y + 2, 4, c, 0.4); break;
        case 'meteor':
          g.line(x, y, x - 6 * fx.dir, y + 9, c, 0.6);
          g.disc(x, y, 2.5, c, 1);
          g.disc(x, y, 1.2, c2, 1);
          g.glow(x, y, 10, c, 0.8);
          break;
        default: g.px(x, y + 5, 1, 4, c, 0.3); g.px(x, y, 1, 4, '#d8c9a8', 1); g.px(x - 1, y, 3, 1, c2, 1); g.px(x, y + 4, 1, 1, c, 1); g.glow(x, y + 1, 5, c2, 0.5);
      }
      continue;
    }
    const v = (fx.t - p.t0 - p.fall) / 0.25;
    if (v > 1) continue;
    const big = fx.shape === 'meteor' || fx.shape === 'shell';
    g.ring(p.x, 1, (big ? 4 : 2) + (big ? 9 : 6) * v, 1 + 2 * v, c, fade(v));
    g.glow(p.x, 2, big ? 12 : 7, c, 0.6 * fade(v));
  }
}

function drawOrb(fx, g) {
  const { c, c2 } = fx;
  for (const p of fx.parts) {
    const u = (fx.t - p.t0) / p.fly;
    if (u < 0) continue;
    if (u < 1) {
      const ox = p.x0 + (p.x1 - p.x0) * u;
      const oy = fx.hand + Math.sin(u * Math.PI) * 4;
      const back = Math.sign(p.x1 - p.x0) || 1;
      g.px(ox - back * 3, oy, 1, 1, c, 0.45);
      g.px(ox - back * 5, oy, 1, 1, c, 0.2);
      const core = fx.shape === 'dark' ? '#1a1030' : c2;
      g.disc(ox, oy, 2, c, 1);
      g.px(ox, oy, 1, 1, core, 1);
      if (fx.shape === 'spirit' || fx.shape === 'ice') g.px(ox + R(-3, 3), oy + R(-3, 3), 1, 1, c2, 0.9);
      g.glow(ox, oy, 9, c, 0.75);
      continue;
    }
    const v = (fx.t - p.t0 - p.fly) / 0.35;
    if (v > 1) continue;
    g.ring(p.x1, 6, 3 + 12 * v, 2 + 6 * v, c, fade(v));
    g.disc(p.x1, 6, 6 * (1 - v), c2, 0.8 * fade(v));
    g.glow(p.x1, 6, 18 - 6 * v, c, 0.8 * fade(v));
  }
}

function drawNova(fx, g) {
  const { c, c2 } = fx;
  const u = clamp(fx.t / 0.45, 0, 1);
  const a = fade(u);
  const r = 4 + 28 * u;
  const cy = 6;
  g.ring(fx.x, cy, r, r * 0.35 + 1, c, a);
  g.ring(fx.x, cy, r - 1, r * 0.35, c, a * 0.7);
  g.ring(fx.x, cy, r * 0.7, r * 0.25 + 1, c2, a * 0.6);
  if (fx.shape === 'fire') for (let k = 0; k < 8; k++) { const ang = R(0, Math.PI); g.px(fx.x + Math.cos(ang) * r, cy + Math.sin(ang) * (r * 0.35 + 1) + 1, 1, 2, c2, a); }
  if (fx.shape === 'frost') for (let k = 0; k < 6; k++) { const ang = R(0, TAU); g.px(fx.x + Math.cos(ang) * r, cy + Math.sin(ang) * r * 0.35, 1, 1, '#ffffff', a); }
  if (fx.shape === 'holy') for (const ox of [-r * 0.6, 0, r * 0.6]) g.px(fx.x + ox, cy, 1, 8, c2, a * 0.6);
  if (fx.shape === 'dark') g.disc(fx.x, cy + 2, 4 * a, '#1a1030', a * 0.7);
  g.glow(fx.x, 8, 12 + 14 * u, c, 0.55 * a);
}

function drawQuake(fx, g) {
  const { c, c2 } = fx;
  const u = clamp(fx.t / 0.45, 0, 1);
  const a = fade(u);
  for (const d of [-1, 1]) {
    const front = fx.x + d * 46 * u;
    for (let j = 0; j < 7; j++) g.px(front - d * j * 0.6, j, 2, 1, j < 2 ? c2 : c, a * (1 - j / 8));
    g.line(fx.x, 0, front, 0, c, a * 0.6);
  }
  if (fx.shape === 'blast') g.ring(fx.x, 0, 6 + 30 * u, 4 + 14 * u, c, a, 0, Math.PI);
  for (const r of fx.parts) g.px(r.x, r.y, r.s, r.s, r.s > 1 ? '#8a6a4a' : c, fade(fx.t / 0.6));
  g.glow(fx.x, 2, 18, c, 0.6 * a);
  g.glow(fx.x, 2, 8, c2, 0.5 * a);
}

function drawChain(fx, g) {
  const { c, c2 } = fx;
  for (const p of fx.parts) {
    const u = (fx.t - p.t0) / 0.3;
    if (u < 0 || u > 1) continue;
    const a = fade(u);
    if (fx.shape === 'ricochet') {
      g.line(p.a.x, p.a.y, p.b.x, p.b.y, c2, a);
      g.px(p.b.x, p.b.y, 1, 1, '#ffffff', a);
      g.glow(p.b.x, p.b.y, 6, c, 0.7 * a);
      continue;
    }
    const pts = [p.a];
    for (let k = 1; k <= 3; k++) {
      const f = k / 4;
      pts.push({ x: p.a.x + (p.b.x - p.a.x) * f, y: p.a.y + (p.b.y - p.a.y) * f + p.jag[k - 1] });
    }
    pts.push(p.b);
    for (let k = 1; k < pts.length; k++) {
      g.line(pts[k - 1].x, pts[k - 1].y + 1, pts[k].x, pts[k].y + 1, c, a * 0.7);
      g.line(pts[k - 1].x, pts[k - 1].y, pts[k].x, pts[k].y, c2, a);
    }
    g.glow(p.b.x, p.b.y, 8, c, 0.8 * a);
    g.glow(p.a.x, p.a.y, 5, c, 0.5 * a);
  }
}

function drawBomb(fx, g) {
  const { c, c2 } = fx;
  for (const p of fx.parts) {
    const u = (fx.t - p.t0) / p.fly;
    if (u < 0) continue;
    if (u < 1) {
      const arc = fx.shape === 'rocket' ? 8 : 22;
      const bx = p.x0 + (p.x1 - p.x0) * u;
      const by = fx.hand * (1 - u) + 2 * u + arc * u * (1 - u);
      const back = Math.sign(p.x1 - p.x0) || 1;
      switch (fx.shape) {
        case 'rocket':
          g.line(bx - back * 4, by, bx, by, c, 1);
          g.px(bx - back * 5, by, 1, 1, c2, 1);
          g.px(bx - back * 7, by, 2, 1, '#ff7a3d', 0.7);
          g.glow(bx - back * 5, by, 5, '#ff9f43', 0.7);
          break;
        case 'flare': g.disc(bx, by, 1.5, c2, 1); g.px(bx - back * 2, by - 1, 1, 1, c, 0.6); g.glow(bx, by, 7, c, 0.8); break;
        case 'grenade': g.disc(bx, by, 1.5, c, 1); g.px(bx, by + 2, 1, 1, c2, 1); g.glow(bx, by + 2, 4, c2, 0.7); break;
        case 'arrow': g.line(bx - back * 5, by, bx, by, '#d8c9a8', 1); g.px(bx, by, 1, 1, c, 1); g.glow(bx, by, 5, c, 0.8); break;
        default:
          g.px(bx - back * 3, by + 1, 2, 1, '#9aa3b2', 0.35);
          g.disc(bx, by, 1.8, '#4a4f5a', 1);
          g.px(bx, by + 2, 1, 1, c2, Math.floor(fx.t * 20) % 2 ? 1 : 0.3);
          g.glow(bx, by + 2, 5, c2, 0.65);
      }
      continue;
    }
    const v = (fx.t - p.t0 - p.fly) / 0.4;
    if (v > 1) continue;
    g.disc(p.x1, 4, 3 + 9 * v, c, 0.75 * fade(v));
    g.disc(p.x1, 4, 2 + 5 * v, c2, fade(v));
    g.ring(p.x1, 4, 6 + 12 * v, 4 + 8 * v, c, 0.7 * fade(v));
    g.glow(p.x1, 6, 22, c, 0.9 * fade(v));
  }
}

function drawSummon(fx, g) {
  const { c, c2 } = fx;
  const t = fx.t;
  const a = t < 0.15 ? t / 0.15 : t > fx.dur - 0.2 ? fade((t - (fx.dur - 0.2)) / 0.2) : 1;
  const x = fx.cx;
  const y = fx.cy;
  const f = fx.face || fx.dir;
  const flap = Math.floor(t * 10) % 2;
  switch (fx.shape) {
    case 'wolf':
      g.px(x - 4, y + 2, 8, 3, c, a);
      g.px(x + f * 3 - 1, y + 4, 3, 3, c, a);
      g.px(x + f * 4, y + 7, 1, 1, c, a);
      g.px(x + f * 5, y + 5, 1, 1, '#2a2633', a);
      g.px(x + f * 4, y + 5, 1, 1, c2, a);
      g.px(x - f * 5, y + 4, 2, 1, c, a);
      g.px(x - 3, y, 1, 2, c, a);
      g.px(x + 2 - flap, y, 1, 2, c, a);
      g.glow(x, y + 3, 10, c, 0.45 * a);
      break;
    case 'hawk':
      g.px(x - 1, y, 3, 2, c, a);
      g.px(x + f * 2, y + 1, 1, 1, c2, a);
      g.line(x - 1, y + 1, x - 5, y + (flap ? 4 : -2), c, a);
      g.line(x + 1, y + 1, x + 5, y + (flap ? 4 : -2), c, a);
      g.glow(x, y, 9, c, 0.45 * a);
      break;
    case 'spirit':
      g.disc(x, y, 3, c, a);
      g.px(x - 1, y + 1, 1, 1, '#1a1a2e', a);
      g.px(x + 1, y + 1, 1, 1, '#1a1a2e', a);
      g.px(x + R(-5, 5), y + R(-5, 5), 1, 1, c2, a);
      g.glow(x, y, 11, c, 0.75 * a);
      break;
    case 'turret':
      g.px(x - 3, 0, 7, 2, '#5a6270', a);
      g.px(x - 2, 2, 5, 3, c, a);
      g.px(x + f * 2, 3, 4, 1, '#3a3f4a', a);
      g.px(x, 5, 1, 1, c2, flap ? a : a * 0.4);
      g.glow(x, 5, 5, c2, (flap ? 0.7 : 0.3) * a);
      break;
    case 'mech':
      g.px(x - 3, 0, 2, 4, '#6a7280', a);
      g.px(x + 1, 0, 2, 4, '#6a7280', a);
      g.px(x - 4, 4, 8, 6, c, a);
      g.px(x - 2, 10, 4, 3, c, a);
      g.px(x + f, 11, 1, 1, c2, a);
      g.px(x + f * 4, 5 + flap, 2, 3, '#8a929e', a);
      g.glow(x + f, 11, 6, c2, 0.6 * a);
      break;
    case 'drone':
      g.px(x - 2, y, 5, 2, c, a);
      g.px(x - 4, y + 2, 2, 1, c2, flap ? a : a * 0.3);
      g.px(x + 3, y + 2, 2, 1, c2, flap ? a * 0.3 : a);
      g.px(x, y - 1, 1, 1, '#ff4d6d', a);
      g.glow(x, y, 6, c, 0.45 * a);
      break;
    case 'phoenix':
      g.disc(x, y, 2, c, a);
      g.line(x - 1, y + 1, x - 6, y + (flap ? 5 : -2), c2, a);
      g.line(x + 1, y + 1, x + 6, y + (flap ? 5 : -2), c2, a);
      g.px(x + f * 2, y + 1, 1, 1, '#ffffff', a);
      g.px(x - f * 4, y - 1, 2, 1, c, a * 0.6);
      g.glow(x, y, 13, c, 0.8 * a);
      break;
    case 'skull':
      g.px(x - 1, 7, 3, 3, c, a);
      g.px(x - 1, 8, 1, 1, '#1a1a2e', a);
      g.px(x + 1, 8, 1, 1, '#1a1a2e', a);
      g.px(x, 3, 1, 4, c, a);
      g.px(x - 1, 5, 3, 1, c, a);
      g.px(x - 1, 0, 1, 3, c, a);
      g.px(x + 1, 0, 1, 3, c, a);
      g.px(x + f * 2, 4 + flap, 1, 4, '#cfd6e0', a);
      g.glow(x, 6, 8, c2, 0.35 * a);
      break;
    default:
      g.disc(x, y + 3, 3, c, a);
      g.glow(x, y + 3, 9, c, 0.5 * a);
  }
  // 쏘는 소환수: 공격 순간 빛줄기
  if (SHOOTER[fx.shape] && fx.lastTarget !== undefined) {
    const last = [...fx.hits].reverse().find((h) => h.done);
    if (last && t - last.at < 0.12) {
      const sy = fx.shape === 'turret' ? 3 : y;
      g.line(x + f * 4, sy, fx.lastTarget, 6, c2, 1);
      g.glow(fx.lastTarget, 6, 6, c, 0.8);
      g.glow(x + f * 4, sy, 4, c2, 0.8);
    }
  }
  if (t < 0.2) {
    g.ring(fx.sx, fx.sy + 4, 4 + 20 * t, 3 + 10 * t, c2, (0.2 - t) * 4);
    g.glow(fx.sx, fx.sy + 4, 14, c2, (0.2 - t) * 3);
  }
}

function drawAura(fx, g) {
  const { c, c2 } = fx;
  const t = fx.t;
  const a = t < 0.1 ? t / 0.1 : t > 0.8 ? fade((t - 0.8) / 0.2) : 1;
  const x = fx.x;
  g.ring(x, 0, 22, 16, c, 0.8 * a, 0, Math.PI);
  g.ring(x, 0, 21, 15, c, 0.45 * a, 0, Math.PI);
  for (let yy = 0; yy < 15; yy += 2) {
    const hw = 22 * Math.sqrt(1 - (yy / 16) ** 2);
    g.px(x - hw, yy, hw * 2, 1, c, 0.1 * a);
  }
  for (const h of fx.hits) {
    const v = (t - h.at) / 0.3;
    if (v >= 0 && v <= 1) g.ring(x, 0, 6 + 18 * v, 4 + 12 * v, c2, fade(v), 0, Math.PI);
  }
  switch (fx.shape) {
    case 'shield':
      for (let k = 0; k < 7; k++) { const ang = 0.3 + k * 0.42; g.px(x + Math.cos(ang) * 17, Math.sin(ang) * 12, 2, 2, c2, 0.6 * a); }
      break;
    case 'holy':
      for (const ox of [-12, -6, 0, 6, 12]) g.px(x + ox, 0, 1, 14 - Math.abs(ox) * 0.6, c2, 0.4 * a);
      break;
    case 'ice':
      for (const ox of [-22, -14, 14, 22]) { g.px(x + ox, 0, 1, 5, c2, a); g.px(x + ox - 1, 0, 3, 2, c, a); }
      break;
    case 'vine':
      for (let xx = -22; xx <= 22; xx += 1) {
        const vy = 1 + Math.sin(xx * 0.6 + t * 6) * 1.2;
        g.px(x + xx, vy, 1, 1, c, a);
        if ((xx + 22) % 5 === 0) g.px(x + xx, vy + 1, 1, 1, c2, a);
      }
      break;
    default:
      break;
  }
  g.glow(x, 8, 26, c, 0.45 * a);
}

function drawCloud(fx, g) {
  const { c, c2 } = fx;
  const t = fx.t;
  const a = t < 0.2 ? t / 0.2 : t > 1.8 ? fade((t - 1.8) / 0.3) : 1;
  const cx = fx.cx;
  g.px(cx - 15, 0, 30, 1, c, 0.55 * a);
  for (const p of fx.parts) {
    const yy = 3 + Math.sin(t * p.sp + p.ph) * 1.5 + p.r * 0.6;
    const r = p.r * (0.9 + 0.1 * Math.sin(t * 3 + p.ph));
    g.disc(cx + p.dx + Math.sin(t + p.ph), yy, r, c, 0.38 * a);
    g.disc(cx + p.dx + Math.sin(t + p.ph), yy + 1, r * 0.5, c2, 0.18 * a);
  }
  if (fx.shape === 'lava' || fx.shape === 'fire') {
    for (let k = 0; k < 3; k++) g.px(cx + R(-14, 14), R(0, 6), 1, 2, c2, a);
  }
  if (fx.shape === 'curse') g.ring(cx, 4, 10 + Math.sin(t * 4) * 2, 3, c2, 0.4 * a);
  g.glow(cx, 4, 18, c, 0.35 * a);
}

function drawTrap(fx, g) {
  const { c, c2 } = fx;
  for (const p of fx.parts) {
    const u = (fx.t - p.t0) / p.fly;
    if (u < 0) continue;
    if (u < 1) {
      const bx = p.x0 + (p.x1 - p.x0) * u;
      const by = fx.hand * (1 - u) + 10 * u * (1 - u);
      g.px(bx - 1, by, 3, 2, c, 1);
      continue;
    }
    if (p.trig === null) {
      const x = p.x1;
      if (fx.shape === 'net') {
        g.line(x - 3, 0, x + 3, 2, c, 0.9);
        g.line(x - 3, 2, x + 3, 0, c, 0.9);
      } else if (fx.shape === 'bomb') {
        g.disc(x, 1.5, 1.5, '#2a2a33', 1);
        g.px(x, 3, 1, 1, Math.floor(fx.t * 8) % 2 ? '#ff4d6d' : c2, 1);
        g.glow(x, 3, 4, '#ff4d6d', Math.floor(fx.t * 8) % 2 ? 0.6 : 0.1);
      } else {
        g.px(x - 3, 0, 7, 1, '#6a6f7a', 1);
        for (const ox of [-2, 0, 2]) g.px(x + ox, 1, 1, 1, c, 1);
      }
      continue;
    }
    const v = (fx.t - p.trig) / 0.4;
    if (v > 1) continue;
    const x = p.x1;
    if (fx.shape === 'bomb') {
      g.disc(x, 4, 3 + 8 * v, c, 0.75 * fade(v));
      g.disc(x, 4, 2 + 4 * v, c2, fade(v));
      g.glow(x, 5, 20, c, 0.9 * fade(v));
    } else if (fx.shape === 'net') {
      const r = 4 + 8 * v;
      g.ring(x, 3, r, 2 + 3 * v, c, fade(v));
      g.line(x - r, 1, x + r, 6, c, fade(v));
      g.line(x - r, 6, x + r, 1, c, fade(v));
      g.glow(x, 3, 10, c2, 0.5 * fade(v));
    } else {
      for (let ox = -4; ox <= 4; ox += 2) g.px(x + ox, 0, 1, Math.round(6 * fade(v)) + 1, ox ? c : c2, fade(v));
      g.glow(x, 3, 10, c, 0.6 * fade(v));
    }
  }
}

/* ───────────── 기본 공격 투사체 ───────────── */

/**
 * 원거리 기본 공격 한 발. atk = heroStats().attack, o = { x, y, dir, color(광원색) }
 * 다 날아가면(사거리 × 1.3) 사라진다. 밀쳐내기 없음
 */
export function makeShot(atk, o) {
  // 목표 높이(ty)가 있으면 그 거리에서 목표 높이에 닿도록 조금씩 내려간다
  const dist = o.tx !== undefined ? Math.max(4, Math.abs(o.tx - o.x)) : atk.range;
  const vy = o.ty !== undefined ? ((o.ty - o.y) * atk.speed) / dist : 0;
  return { kind: atk.proj, x: o.x, y: o.y, dir: o.dir, vx: o.dir * atk.speed, vy, color: o.color, t: 0, life: (atk.range * 1.3) / atk.speed, glow: o.glow || null };
}

export function stepShot(s, dt) {
  s.t += dt;
  s.x += s.vx * dt;
  s.y = Math.max(1, s.y + s.vy * dt);
  if (s.kind === 'magic') s.wob = Math.sin(s.t * 30) * 0.8;
  return s.t < s.life;
}

export function drawShot(s, g) {
  const d = s.dir;
  const y = s.y + (s.wob || 0);
  if (s.kind === 'magic') {
    g.px(s.x - d * 3, y, 1, 1, s.color, 0.5);
    g.px(s.x - d * 5, y, 1, 1, s.color, 0.25);
    g.disc(s.x, y, 1.5, s.color, 1);
    g.px(s.x, y, 1, 1, '#ffffff', 1);
    g.glow(s.x, y, 6, s.glow || s.color, 0.75);
  } else if (s.kind === 'bullet') {
    g.line(s.x - d * 5, y, s.x - d, y, s.color, 0.55);
    g.px(s.x, y, 1, 1, '#fffbe0', 1);
    g.glow(s.x, y, 3, s.glow || s.color, 0.55);
  } else {
    g.line(s.x - d * 5, y, s.x - d, y, '#c9a26b', 1);
    g.px(s.x, y, 1, 1, '#eef3fa', 1);
    g.px(s.x - d * 5, y + 1, 1, 1, s.color, 1);
    g.px(s.x - d * 5, y - 1, 1, 1, s.color, 1);
    if (s.glow) g.glow(s.x, y, 4, s.glow, 0.6);
  }
}

/** 원거리 공격이 맞은 자리 */
export function drawShotHit(kind, x, y, color, u, g) {
  const a = fade(u);
  if (kind === 'magic') { g.ring(x, y, 2 + 4 * u, 2 + 4 * u, color, a); g.glow(x, y, 7, color, 0.6 * a); } else { g.px(x, y, 1, 1, '#ffffff', a); g.glow(x, y, 4, color, 0.5 * a); }
}
