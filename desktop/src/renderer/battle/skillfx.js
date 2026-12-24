// 필드 스킬(자동 시전 84종) · 기본 공격 투사체. Windows 작업표시줄 필드(battle.js)와 안드로이드 네이티브 필드(SkillFx.java)가 같은 규칙을 쓴다.
// 직업마다 메커니즘(mech)이 하나씩, 84개가 모두 다르게 움직인다. 시전하면 메커니즘이 조각(ent)들을 만든다:
//   mv(용사 움직임: 돌진 · 도약 · 순간이동) · proj(투사체) · zone(장판 · 벽) · pet(소환수) · beam(광선) · wave(파동) · strike(내리꽂기 · 표식) · boom(폭발 그림)
// 좌표는 필드 도트 단위: x = 오른쪽, y = 땅(0)에서 위로. 그리기는 painter(g):
//   g.px(x, y, w, h, color, a) · g.glow(x, y, r, color, a)(더해지는 빛) · g.line · g.ring(cx, cy, rx, ry, color, a, from, to) · g.disc
//   g.sprite(name, frame, x, y, flip, a) — 스킬 그림(skill-art.js), 발밑 가운데가 (x, y)
//   g.hero(x, y, flip, color, a, pose) — 시전한 용사 모습을 한 색으로 (잔상 · 분신). color 가 null 이면 본래 색 그대로
// 세계(w)에게 묻고 알린다:
//   w.foes(x, r) → 가까운 순 [{ id, x, y, s(크기), hp(남은 비율), maxHp }] · w.foe(id) → { x, y, s } (죽었으면 null)
//   w.hit(x0, x1, m, fx, E) · w.hitOne(id, m, fx, E) — 공격력 × m 피해 + 효과 E (st() 목록)
//   w.pull(x0, x1, cx, speed, dt) 끌어당기기(음수면 밀어내기) · w.move(x0, x1, dx) 함께 밀고 가기 · w.wall(x0, x1) 막는 벽(이번 프레임)
//   w.taunt(x) 미끼 · w.heal(비율) · w.buff(종류, 초) · w.shake(세기) · w.bounds() → [왼쪽, 오른쪽] · w.burst(x, y, color, n)
// 용사 움직임은 fx.mv = { x, y, pose, a, face } 로 알리고 필드가 시전한 쪽(용사 · 파티원)을 그 자리에 놓는다 (없으면 null).

import { MECHS } from '../../core/skills.js';
import { legendWeaponStub } from '../../core/legend-skills.js';
import { itemArt, itemArtKey } from '../../shared/item-art.js';

const R = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, u) => a + (b - a) * u;
const easeOut = (u) => 1 - (1 - u) * (1 - u);
const easeIn = (u) => u * u;
const TAU = Math.PI * 2;
const fade = (u) => clamp(1 - u, 0, 1);
const sgn = (v) => (v > 0 ? 1 : v < 0 ? -1 : 0);
const hump = (u) => 4 * u * (1 - u);

/**
 * 효과 하나. k = slow(v 비율) · stun · root(look) · freeze(끝날 때 m 피해) · burn(m, v = 번지는 횟수) · bleed(m) · poison(m, 겹침) · fear
 * · vuln(v 받는 피해 증가) · frog · lift(끝날 때 m 피해) · link(v 나눠 받기) · mark(죽으면 m 폭발) · push(v, x = 밀어내는 중심) · up(v) · crit · exec(v 체력 비율)
 */
export const st = (k, t = 0, v = 0, m = 0, look = '', x = NaN) => ({ k, t, v, m, look, x });
const PUSH = (v, x) => st('push', 0, v, 0, '', x);
const UP = (v) => st('up', 0, v);
const NONE = [];

/* ───────────── 시전 · 진행 ───────────── */

/**
 * 자동 시전 스킬 하나를 만든다 (조각은 처음 진행할 때 세계를 보고 만든다).
 * a = { mech, color, color2, mult, reach, name } (skills.js 의 자동 시전 스킬), o = { x: 시전한 쪽 x, dir, tx: 목표 x, near: 가까운 적 x 목록, hand: 손 높이, boss }
 */
export function castFx(a, o) {
  const dir = o.dir || 1;
  const near = o.near && o.near.length ? o.near.slice() : [o.tx ?? o.x + dir * 30];
  // 전설 무기 고유 스킬은 동작표(a.seq)를 재생한다
  const lg = a.mech === 'legend' && a.seq ? a : null;
  const mech = lg ? 'legend' : MECHS[a.mech] ? a.mech : 'dash';
  return {
    mech, lg, name: a.name || '', c: a.color || '#ffffff', c2: a.color2 || '#ffffff', mult: a.mult || 1,
    x: o.x, ox: o.x, dir, tx: o.tx ?? near[0], near, hand: o.hand ?? 11, reach: a.reach || (MECHS[mech] || {}).reach || 60,
    boss: Boolean(o.boss), t: 0, dur: 0.2, ents: [], bits: [], mv: null, started: false,
  };
}

/** 한 프레임 진행. followX = 시전한 쪽의 지금 x. 끝나면 false */
export function stepFx(fx, dt, w, followX = null) {
  if (followX !== null && followX !== undefined && Number.isFinite(followX)) fx.ox = followX;
  if (!fx.started) {
    fx.started = true;
    CAST[fx.mech](fx, w);
  }
  fx.t += dt;
  fx.mv = null;
  for (let i = 0; i < fx.ents.length; i++) {
    const e = fx.ents[i];
    if (e.done || fx.t < e.t0) continue;
    e.age = fx.t - e.t0;
    if (!STEP[e.k](e, fx, dt, w)) e.done = true;
  }
  fx.ents = fx.ents.filter((e) => !e.done);
  stepBits(fx, dt);
  return fx.ents.length > 0 || fx.bits.length > 0 || fx.t < fx.dur;
}

export function drawFx(fx, g) {
  for (const e of fx.ents) if (fx.t >= e.t0 && !e.done) DRAW[e.k](e, fx, g);
  for (const b of fx.bits) g.px(b.x, b.y, b.s, b.s, b.c, fade(b.t / b.life) * (b.a ?? 1));
}

/* ───────────── 도우미 ───────────── */

function ent(fx, k, mode, t0, p) {
  const e = { age: 0, done: false, ...p, k, mode, t0: fx.t + t0 };
  fx.ents.push(e);
  return e;
}
/** 가까운 적 (시전한 쪽에서) */
function targets(fx, w, r = fx.reach) { return w.foes(fx.ox, r) || []; }
function firstFoe(fx, w, r = fx.reach) { const l = targets(fx, w, r); return l.length ? l[0] : null; }
function farFoe(fx, w) { const l = targets(fx, w); return l.length ? l[l.length - 1] : null; }
const aimX = (fx, f) => (f ? f.x : fx.tx);
const bodyY = (f) => f.y + 5 * f.s;
/** 시전한 쪽에서 앞으로 lo~hi 사이로 맞춘 x */
function along(fx, x, lo, hi) { return fx.x + fx.dir * clamp((x - fx.x) * fx.dir, lo, hi); }
function inside(w, x, pad = 6) { const b = w.bounds(); return clamp(x, b[0] + pad, b[1] - pad); }
/** 점 (x, y) 반지름 r 안에 몸이 닿는 적 */
function touching(w, x, y, r, useY = true) {
  const out = [];
  for (const f of w.foes(x, r + 18)) {
    if (Math.abs(f.x - x) > r + 2 + f.s * 3) continue;
    if (useY && Math.abs(bodyY(f) - y) > r + 3 + 5 * f.s) continue;
    out.push(f);
  }
  return out;
}

function bit(fx, x, y, vx, vy, life, c, s = 1, g = 0, a = 1) {
  if (fx.bits.length < 220) fx.bits.push({ x, y, vx, vy, life, t: 0, c, s, g, a });
}
function spray(fx, x, y, n, c, sp = 40, up = 50, life = 0.5, g = 160, s = 1) {
  for (let i = 0; i < n; i++) bit(fx, x, y, R(-sp, sp), R(up * 0.3, up), R(life * 0.6, life), c, s, g);
}
function stepBits(fx, dt) {
  for (const b of fx.bits) {
    b.t += dt;
    b.vy -= b.g * dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    if (b.y < 0) { b.y = 0; b.vy = 0; b.vx *= 0.5; }
  }
  if (fx.bits.some((b) => b.t >= b.life)) fx.bits = fx.bits.filter((b) => b.t < b.life);
}
/** 폭발 그림 (피해는 부른 쪽이 준다) */
function boom(fx, look, x, y, r, life = 0.45, c = fx.c, c2 = fx.c2) {
  return ent(fx, 'boom', look, 0, { x, y, r, life, c, c2 });
}
/** 터뜨리기: 범위 피해 + 폭발 그림 + 파편 */
function blast(fx, w, x, r, m, E, look = 'fire', shake = 2) {
  if (m > 0) w.hit(x - r, x + r, m, fx, E);
  boom(fx, look, x, 3, r);
  spray(fx, x, 2, 6, look === 'frost' ? '#ffffff' : fx.c2, r * 3, 60, 0.45);
  if (shake) w.shake(shake);
}
function setMv(fx, x, y, pose, a = 1, face = fx.dir) { fx.mv = { x, y, pose, a, face }; }
function mv(fx, mode, p = {}) { return ent(fx, 'mv', mode, p.t0 || 0, { x0: fx.x, x1: fx.x, y: 0, trail: [], m: fx.mult, n: -1, ...p }); }
function hold(fx, pose, dur, t0 = 0) { return mv(fx, 'pose', { pose, dur, t0 }); }
function trailAdd(e, fx, x, y) {
  const last = e.trail[e.trail.length - 1];
  // 매 프레임 남기면 겹쳐서 빛 덩어리가 된다: 시간 · 거리 간격을 둔다
  if (!last || fx.t - last.t >= 0.045 || Math.hypot(x - last.x, y - last.y) >= 5) e.trail.push({ x, y, t: fx.t });
  while (e.trail.length && fx.t - e.trail[0].t > 0.3) e.trail.shift();
}
/** 투사체 하나 (기본값 + p) */
function shot(fx, mode, t0, p) {
  return ent(fx, 'proj', mode, t0, { x: fx.x + fx.dir * 6, y: fx.hand, vx: 0, vy: 0, life: 2, hit: 'none', r: 4, m: 0, E: NONE, on: '', look: 'arrow', hits: new Set(), useY: true, ...p });
}
/** (x, y)에서 적 f 의 몸으로 sp 속도로 가는 투사체 속도 */
function aimAt(x, y, f, sp, fallbackX, dir) {
  const tx = f ? f.x : fallbackX;
  const ty = f ? bodyY(f) : y;
  const dx = tx - x || dir;
  const dy = ty - y;
  const d = Math.hypot(dx, dy) || 1;
  return { vx: (dx / d) * sp, vy: (dy / d) * sp, t: d / sp };
}

/* ───────────── 메커니즘 84종: 시전하면 조각을 만든다 ───────────── */

/** 이 메커니즘을 움직일 수 있나 (점검용) */
export const hasMech = (mech) => Object.prototype.hasOwnProperty.call(CAST, mech);

/** 시전한 쪽이 직접 움직이는 메커니즘 (돌진 · 도약 · 순간이동 · 회전): 둘이 겹치면 뒤의 것을 잠깐 미룬다 */
const MOVES = new Set(['dash', 'rush', 'dive', 'spin', 'blinks', 'iai', 'teleport', 'vault', 'flip', 'twirl', 'gather', 'legend']);
export const movesHero = (mech) => MOVES.has(mech);

const CAST = {
  // ── 전사 ──
  dash(fx, w) {
    const tx = aimX(fx, firstFoe(fx, w));
    mv(fx, 'dash', { x1: fx.boss ? tx - fx.dir * 8 : inside(w, along(fx, tx + fx.dir * 14, 20, 48)) });
  },
  rush(fx, w) {
    const tx = aimX(fx, firstFoe(fx, w));
    mv(fx, 'rush', { x1: fx.boss ? tx - fx.dir * 10 : inside(w, along(fx, tx + fx.dir * 6, 16, 46)) });
  },
  wall(fx, w) {
    const wx = along(fx, aimX(fx, firstFoe(fx, w)) - fx.dir * 8, 8, 22);
    ent(fx, 'zone', 'wall', 0, { x: wx, life: 4.3, tick: 0.5, acc: 0, m: fx.mult * 0.1, rise: false });
    hold(fx, 'atk2', 0.3);
  },
  guards(fx) {
    for (let i = 0; i < 2; i++) {
      ent(fx, 'pet', 'guard', i * 0.12, { x: fx.x - fx.dir * (5 + i * 9), y: 0, face: fx.dir, life: 2.7, cd: 0.25, m: fx.mult / 8, act: 0 });
    }
  },
  dive(fx, w) {
    const tx = aimX(fx, firstFoe(fx, w));
    mv(fx, 'dive', { x1: fx.boss ? tx - fx.dir * 6 : inside(w, tx) });
  },
  hammer(fx, w) {
    const L = clamp(Math.abs(aimX(fx, firstFoe(fx, w)) - fx.x) + 16, 30, fx.reach + 6);
    shot(fx, 'boomer', 0.08, { x0: fx.x + fx.dir * 6, L, T: 0.45, look: 'hammer', hit: 'boomer', m: fx.mult * 0.5, back: new Set(), life: 1.2, r: 5 });
    hold(fx, 'atk1', 0.2);
  },
  spin(fx, w) {
    const tx = aimX(fx, firstFoe(fx, w));
    mv(fx, 'spin', { x1: fx.boss ? tx - fx.dir * 10 : inside(w, along(fx, tx + fx.dir * 10, 8, 40)), acc: 0 });
  },
  gather(fx) {
    mv(fx, 'hop', { dur: 0.7, h: 22 });
    ent(fx, 'wave', 'gather', 0.3, { x: fx.x, life: 1.0, r: 46 });
  },
  blinks(fx, w) {
    const list = targets(fx, w).slice(0, 5);
    const ids = list.length >= 2 ? list.map((f) => f.id) : list.length ? [list[0].id, list[0].id, list[0].id] : [];
    mv(fx, 'blink', { ids, single: list.length < 2, lines: [], cur: fx.x, face: fx.dir });
  },
  roar(fx) {
    hold(fx, 'atk0', 0.55);
    ent(fx, 'wave', 'roar', 0.05, { x: fx.x, life: 0.7, r: 34 });
  },
  execute(fx, w) {
    let best = null;
    for (const f of targets(fx, w)) if (!best || f.hp < best.hp) best = f;
    ent(fx, 'strike', 'scythe', 0, { id: best ? best.id : -99, x: best ? best.x : fx.tx, y: best ? best.y : 0, s: best ? best.s : 1, life: 1.0, m: fx.mult });
  },
  wave(fx) {
    hold(fx, 'atk1', 0.25);
    shot(fx, 'line', 0.05, { y: fx.hand - 3, vx: fx.dir * 150, life: (fx.reach + 12) / 150, look: 'crescent', hit: 'pierce', r: 5, m: fx.mult, E: [PUSH(20, fx.x)], useY: false });
  },
  swords(fx, w) {
    const list = targets(fx, w).slice(0, 6);
    if (!list.length) list.push({ id: -99, x: fx.tx, y: 0, s: 1 });
    list.forEach((f, i) => ent(fx, 'strike', 'sword', i * 0.07, { id: f.id, x: f.x, drop: 0.95 - i * 0.07, life: 1.5 - i * 0.07, m: fx.mult * 0.6 }));
  },
  orbit(fx) {
    for (let i = 0; i < 3; i++) {
      shot(fx, 'orbit', 0, { ang: (i * TAU) / 3, rx: 15, ry: 6, cy: 9, spin: 7.5 * fx.dir, life: 4, look: 'blade', hit: 'contact', cool: new Map(), cd: 0.35, m: fx.mult * 0.11, r: 4 });
    }
  },
  iai(fx, w) {
    const far = aimX(fx, farFoe(fx, w));
    mv(fx, 'iai', { x1: fx.boss ? far - fx.dir * 4 : inside(w, along(fx, far + fx.dir * 10, 24, 56)) });
  },
  teleport(fx, w) {
    const f = farFoe(fx, w);
    const sx = fx.boss ? aimX(fx, f) - fx.dir * 8 : inside(w, aimX(fx, f));
    const T = clamp(Math.abs(sx - fx.x) / 160, 0.15, 0.4);
    shot(fx, 'arc', 0, { x0: fx.x + fx.dir * 5, y0: fx.hand, x1: sx, y1: 2, T, h: 6, look: 'magicsword', on: 'stuck', life: T + 0.75 });
    mv(fx, 'tele', { x1: sx - fx.dir * 4, sx, at: T + 0.12 });
  },
  pillar(fx, w) {
    ent(fx, 'strike', 'pillar', 0, { x: aimX(fx, firstFoe(fx, w)), life: 0.8, m: fx.mult });
    ent(fx, 'strike', 'heal', 0.3, { life: 0.9 });
  },
  dome(fx) {
    ent(fx, 'zone', 'dome', 0, { life: 3, r: 20, tick: 0.5, acc: 0.25, m: fx.mult / 6 });
  },
  chains(fx, w) {
    targets(fx, w).slice(0, 6).forEach((f, i) => ent(fx, 'strike', 'chain', i * 0.05, { id: f.id, x: f.x, y: f.y, s: f.s, life: 2.3, m: fx.mult * 0.4 }));
    hold(fx, 'atk0', 0.4);
  },
  vault(fx, w) {
    const far = aimX(fx, farFoe(fx, w));
    mv(fx, 'vault', { x1: fx.boss ? far - fx.dir * 8 : inside(w, along(fx, far + fx.dir * 12, 24, 58)), drops: 0 });
  },
  bell(fx) {
    ent(fx, 'wave', 'bell', 0, { life: 1.7, n: 0, m: fx.mult / 3 });
  },

  // ── 궁수 ──
  rain(fx, w) {
    const tx = aimX(fx, firstFoe(fx, w));
    hold(fx, 'atk1', 0.3);
    for (let i = 0; i < 3; i++) shot(fx, 'line', i * 0.05, { y: fx.hand + 1, vx: fx.dir * 30, vy: 220, life: 0.22, look: 'arrow' });
    for (let i = 0; i < 8; i++) ent(fx, 'strike', 'arrow', 0.3 + i * 0.06, { x: i === 0 ? tx : tx + R(-16, 16), life: 0.55, m: fx.mult * 0.22 });
  },
  flip(fx, w) { mv(fx, 'flip', { x1: inside(w, fx.x - fx.dir * 18), fired: false }); },
  tornado(fx) {
    hold(fx, 'atk1', 0.2);
    shot(fx, 'line', 0, { vx: fx.dir * 160, vy: -50, life: 0.1, look: 'windarrow' });
    ent(fx, 'zone', 'tornado', 0.1, { x: fx.x + fx.dir * 14, life: 2.3, tick: 0.3, acc: 0.15, m: fx.mult / 7.5, sp: 26 });
  },
  wolves(fx) {
    for (let i = 0; i < 2; i++) {
      ent(fx, 'pet', 'wolf', i * 0.15, { x: fx.x - fx.dir * (4 + i * 7), y: 0, vy: 0, face: fx.dir, life: 4, cd: 0.1 + i * 0.25, m: fx.mult * 0.12, jump: 0, id: null });
    }
    ent(fx, 'boom', 'howl', 0, { x: fx.x - fx.dir * 6, y: 10, r: 10, life: 0.5 });
  },
  split(fx, w) {
    const f = firstFoe(fx, w);
    const v = aimAt(fx.x + fx.dir * 6, fx.hand, f, 200, fx.tx, fx.dir);
    hold(fx, 'atk1', 0.2);
    shot(fx, 'line', 0, { vx: v.vx, vy: v.vy, life: 1, look: 'goldarrow', hit: 'first', m: fx.mult * 0.4, on: 'split' });
  },
  vines(fx) {
    ent(fx, 'zone', 'vines', 0, { x0: fx.x + fx.dir * 4, len: 50, grow: 0.6, life: 3.0, tick: 0.6, acc: 0, m: fx.mult * 0.5, mt: fx.mult * 0.08, hits: new Set() });
    hold(fx, 'atk0', 0.35);
  },
  pierce(fx) {
    ent(fx, 'beam', 'sight', 0, { life: 0.45 });
    hold(fx, 'atk0', 0.45);
    shot(fx, 'line', 0.45, { vx: fx.dir * 420, life: (fx.reach + 14) / 420, look: 'snipe', hit: 'pierce', ramp: 0.25, m: fx.mult * 0.6, r: 4 });
  },
  hawk(fx, w) {
    ent(fx, 'pet', 'hawk', 0, { x: fx.x - fx.dir * 24, y: 34, face: fx.dir, life: 2.7, dives: [0.45, 1.15, 1.85], ki: 0, m: fx.mult / 3, cx: aimX(fx, firstFoe(fx, w)) });
  },
  clones(fx) {
    for (let i = 0; i < 2; i++) {
      ent(fx, 'pet', 'clone', 0, { x: fx.x - fx.dir * (12 + 12 * i), y: i * 2, face: fx.dir, life: 1.9, shots: [0.4 + i * 0.12, 0.8 + i * 0.12, 1.2 + i * 0.12], ki: 0, m: fx.mult / 6 });
    }
  },
  headshot(fx, w) {
    let best = null;
    for (const f of targets(fx, w)) if (!best || f.maxHp > best.maxHp) best = f;
    ent(fx, 'strike', 'reticle', 0, { id: best ? best.id : -99, x: best ? best.x : fx.tx, y: best ? best.y : 0, s: best ? best.s : 1, life: 1.05, m: fx.mult });
    hold(fx, 'atk0', 0.85);
  },
  zigzag(fx) {
    hold(fx, 'atk1', 0.2);
    shot(fx, 'zig', 0, { vx: fx.dir * 140, life: (fx.reach + 12) / 140, look: 'boltarrow', hit: 'pierce', r: 4, m: fx.mult, E: [st('stun', 0.4)] });
  },
  triple(fx, w) {
    const list = targets(fx, w);
    const E3 = [[st('burn', 3, 0, 0.06)], [st('slow', 3, 0.5)], [st('stun', 0.6)]];
    const L3 = ['firearrow', 'icearrow', 'boltarrow'];
    for (let i = 0; i < 3; i++) {
      const f = list.length ? list[i % list.length] : null;
      const v = aimAt(fx.x + fx.dir * 6, fx.hand, f, 210, fx.tx, fx.dir);
      shot(fx, 'line', i * 0.15, { vx: v.vx, vy: v.vy, life: 1, look: L3[i], hit: 'first', m: fx.mult * 0.35, E: E3[i], on: L3[i] });
    }
    hold(fx, 'atk1', 0.45);
  },
  wildfire(fx, w) {
    const f = firstFoe(fx, w);
    const v = aimAt(fx.x + fx.dir * 6, fx.hand, f, 190, fx.tx, fx.dir);
    hold(fx, 'atk1', 0.2);
    shot(fx, 'line', 0, { vx: v.vx, vy: v.vy, life: 1, look: 'firearrow', hit: 'first', m: fx.mult * 0.5, E: [st('burn', 4, 3, 0.08)], on: 'firearrow' });
  },
  bloom(fx) {
    hold(fx, 'atk1', 0.2);
    shot(fx, 'line', 0, { vx: fx.dir * 190, life: (fx.reach + 12) / 190, look: 'icearrow', hit: 'pierce', r: 4, m: fx.mult * 0.3, E: [st('slow', 2, 0.4)], on: 'bloom', useY: false });
  },
  prism(fx, w) {
    const f = firstFoe(fx, w);
    const v = aimAt(fx.x + fx.dir * 6, fx.hand, f, 320, fx.tx, fx.dir);
    hold(fx, 'atk1', 0.2);
    shot(fx, 'line', 0, { vx: v.vx, vy: v.vy, life: 1, look: 'lightarrow', hit: 'first', m: fx.mult * 0.5, E: [st('stun', 0.3)], on: 'prism' });
  },
  fox(fx) {
    ent(fx, 'pet', 'fox', 0, { x: fx.x, y: 12, face: fx.dir, life: 4.5, cd: 0.4, ang: 0, m: fx.mult * 0.12 });
  },
  trap(fx, w) {
    const list = targets(fx, w);
    hold(fx, 'atk2', 0.25);
    for (let i = 0; i < 2; i++) {
      const tx = list[i] ? list[i].x : aimX(fx, list[0]) + fx.dir * 10 * i;
      shot(fx, 'arc', i * 0.12, { x0: fx.x + fx.dir * 4, y0: fx.hand, x1: tx, y1: 0, T: 0.32, h: 12, look: 'trap', on: 'trap', life: 6, m: fx.mult * 0.55 });
    }
  },
  net(fx, w) {
    const tx = aimX(fx, firstFoe(fx, w));
    hold(fx, 'atk1', 0.25);
    shot(fx, 'arc', 0, { x0: fx.x + fx.dir * 5, y0: fx.hand, x1: tx, y1: 3, T: 0.35, h: 14, look: 'netball', on: 'net', life: 1, m: fx.mult });
  },
  cloud(fx, w) {
    const tx = aimX(fx, firstFoe(fx, w));
    hold(fx, 'atk2', 0.25);
    shot(fx, 'arc', 0, { x0: fx.x + fx.dir * 5, y0: fx.hand, x1: tx, y1: 1, T: 0.35, h: 14, look: 'vial', on: 'cloud', life: 1, m: fx.mult });
  },
  bounty(fx, w) {
    targets(fx, w).slice(0, 3).forEach((f, i) => ent(fx, 'strike', 'bounty', i * 0.1, { id: f.id, x: f.x, y: f.y, s: f.s, life: 0.9, m: fx.mult * 0.4 }));
    hold(fx, 'atk1', 0.35);
  },
  mines(fx, w) {
    const tx = aimX(fx, firstFoe(fx, w));
    hold(fx, 'atk2', 0.3);
    for (let i = 0; i < 5; i++) {
      shot(fx, 'arc', i * 0.06, { x0: fx.x + fx.dir * 4, y0: fx.hand, x1: tx + (i - 2) * 9, y1: 0, T: 0.3, h: 10, look: 'mine', on: 'mine', life: 6, m: fx.mult * 0.35, trig: -1 });
    }
  },

  // ── 거너 ──
  burst(fx, w) {
    const f = firstFoe(fx, w);
    hold(fx, 'atk1', 0.45);
    for (let i = 0; i < 5; i++) {
      const v = aimAt(fx.x + fx.dir * 7, fx.hand + R(-1, 1), f, 300, fx.tx, fx.dir);
      shot(fx, 'line', i * 0.07, { y: fx.hand + R(-1, 1), vx: v.vx, vy: v.vy, life: 0.5, look: 'bullet', hit: 'first', m: fx.mult * 0.22, on: 'muzzle' });
    }
  },
  twirl(fx) { mv(fx, 'twirl', {}); },
  buckshot(fx, w) {
    const f = firstFoe(fx, w);
    const base = Math.atan2((f ? bodyY(f) : fx.hand) - fx.hand, (aimX(fx, f) - fx.x) || fx.dir);
    for (let i = 0; i < 7; i++) {
      const ang = base + (i - 3) * 0.1;
      shot(fx, 'line', 0, { vx: Math.cos(ang) * 260, vy: Math.sin(ang) * 260, life: 34 / 260, look: 'pellet', hit: 'first', m: fx.mult * 0.2, E: [PUSH(80, fx.x)] });
    }
    boom(fx, 'muzzle', fx.x + fx.dir * 9, fx.hand, 8, 0.3);
    mv(fx, 'recoil', { x1: fx.x - fx.dir * 5, dur: 0.18 });
  },
  ricochet(fx, w) {
    const f = firstFoe(fx, w);
    hold(fx, 'atk1', 0.2);
    shot(fx, 'hop', 0, { id: f ? f.id : null, tx: aimX(fx, f), ty: f ? bodyY(f) : 6, sp: 300, life: 3, look: 'bullet', m: fx.mult * 0.3, n: 0, lines: [], px: fx.x + fx.dir * 6, py: fx.hand });
  },
  counter(fx, w) {
    const f = firstFoe(fx, w);
    const v = aimAt(fx.x + fx.dir * 7, fx.hand, f, 320, fx.tx, fx.dir);
    shot(fx, 'line', 0, { vx: v.vx, vy: v.vy, life: 0.6, look: 'bullet', hit: 'first', m: fx.mult * 0.3, on: 'muzzle' });
    ent(fx, 'zone', 'stance', 0, { life: 3, r: 18, cool: new Map(), shots: [], m: fx.mult * 0.25 });
  },
  flare(fx, w) {
    const tx = aimX(fx, firstFoe(fx, w));
    hold(fx, 'atk1', 0.25);
    shot(fx, 'arc', 0, { x0: fx.x + fx.dir * 6, y0: fx.hand, x1: tx, y1: 30, T: 0.45, h: 8, look: 'flare', on: 'flare', life: 1 });
  },
  bounce(fx, w) {
    const tx = aimX(fx, firstFoe(fx, w));
    const T = 0.45;
    hold(fx, 'atk1', 0.25);
    shot(fx, 'ball', 0, { vx: (tx - fx.x - fx.dir * 6) / T, vy: (0 - fx.hand) / T + 0.5 * 300 * T, g: 300, n: 3, rest: 0.62, life: 3, look: 'cannonball', on: 'shellboom', m: fx.mult / 3 });
    boom(fx, 'muzzle', fx.x + fx.dir * 9, fx.hand, 7, 0.25);
  },
  cluster(fx, w) {
    const tx = aimX(fx, firstFoe(fx, w));
    hold(fx, 'atk1', 0.3);
    shot(fx, 'arc', 0, { x0: fx.x + fx.dir * 6, y0: fx.hand, x1: tx, y1: 0, T: 0.75, h: 34, look: 'shell', on: 'cluster', life: 1, m: fx.mult * 0.22, split: 0.55 });
  },
  roll(fx) {
    hold(fx, 'atk1', 0.3);
    shot(fx, 'roll', 0.05, { x: fx.x + fx.dir * 8, y: 0, sp: 55, dist: 60, life: 1.4, look: 'ironball', hit: 'roll', m: fx.mult * 0.3, r: 5, rot: 0 });
    boom(fx, 'muzzle', fx.x + fx.dir * 9, 5, 9, 0.3);
  },
  missiles(fx, w) {
    const list = targets(fx, w);
    hold(fx, 'atk0', 0.35);
    for (let i = 0; i < 4; i++) {
      const f = list.length ? list[i % list.length] : null;
      const ang = Math.PI / 2 + (i - 1.5) * 0.28 * -fx.dir;
      shot(fx, 'home', i * 0.08, { x: fx.x - fx.dir * 2, y: 16, vx: Math.cos(ang) * 95, vy: Math.sin(ang) * 95, sp: 95, turn: 6.5, delay: 0.2, id: f ? f.id : null, fbx: fx.tx, life: 2.2, look: 'missile', hit: 'first', m: fx.mult * 0.3, on: 'missileboom', r: 4 });
    }
  },
  airraid(fx) {
    ent(fx, 'strike', 'plane', 0, { life: 1.5 });
    for (let i = 0; i < 6; i++) {
      shot(fx, 'fall', 0.3 + i * 0.12, { x: fx.x + fx.dir * (8 + i * 12), y: 40, vx: fx.dir * 12, sp: 95, look: 'bomb', on: 'bombboom', life: 2, m: fx.mult * 0.25 });
    }
  },
  turret(fx) {
    ent(fx, 'pet', 'turret', 0, { x: fx.x + fx.dir * 8, y: 14, vy: 0, face: fx.dir, life: 5, cd: 0.5, m: fx.mult * 0.08, fire: -1 });
  },
  tesla(fx) {
    ent(fx, 'pet', 'coil', 0, { x: fx.x + fx.dir * 10, y: 0, face: fx.dir, life: 4.2, cd: 0.4, m: fx.mult * 0.07, arcs: [], zapT: -1 });
  },
  mech(fx, w) {
    const tx = aimX(fx, firstFoe(fx, w));
    ent(fx, 'pet', 'mech', 0, { x: fx.boss ? tx - fx.dir * 8 : tx - fx.dir * 4, y: 60, face: fx.dir, life: 4.2, landed: false, cd: 0.4, punch: -1, m: fx.mult * 0.15, mi: fx.mult * 0.4 });
  },
  drones(fx, w) {
    const list = targets(fx, w);
    for (let i = 0; i < 3; i++) {
      const f = list.length ? list[i % list.length] : null;
      ent(fx, 'pet', 'drone', i * 0.1, { x: fx.x, y: 14, face: fx.dir, life: 3.6, cd: 0.5 + i * 0.15, id: f ? f.id : null, off: (i - 1) * 5, m: fx.mult * 0.07, laser: -1, lx: 0 });
    }
  },
  sweep(fx) {
    hold(fx, 'atk1', 0.9);
    ent(fx, 'beam', 'sweep', 0, { life: 0.95, hits: new Set(), m: fx.mult * 0.6, ex: fx.x + fx.dir * 8 });
  },
  flamer(fx) {
    hold(fx, 'atk1', 1.5);
    ent(fx, 'beam', 'flame', 0, { life: 1.5, acc: 0.25, m: fx.mult / 7 });
  },
  overheat(fx, w) {
    const len = clamp(Math.abs(aimX(fx, firstFoe(fx, w)) - fx.x) + 8, 16, 40);
    hold(fx, 'atk1', 0.3);
    ent(fx, 'beam', 'vent', 0, { life: 0.4, len, m: fx.mult * 0.4 });
    ent(fx, 'zone', 'heat', 0, { life: 4 });
    w.buff('fire', 4);
  },
  sticky(fx, w) {
    const f = firstFoe(fx, w);
    hold(fx, 'atk2', 0.25);
    shot(fx, 'arc', 0, { x0: fx.x + fx.dir * 5, y0: fx.hand, x1: aimX(fx, f), y1: f ? bodyY(f) : 3, T: 0.3, h: 10, look: 'bomb', on: 'stick', id: f ? f.id : null, life: 3, fuse: 2.0, m: fx.mult });
  },
  rail(fx) {
    hold(fx, 'atk0', 0.45);
    mv(fx, 'recoil', { t0: 0.45, x1: fx.x - fx.dir * 6, dur: 0.2 });
    ent(fx, 'beam', 'rail', 0, { life: 1.35, m: fx.mult, fired: false, blown: false });
  },
  frag(fx, w) {
    const tx = aimX(fx, firstFoe(fx, w));
    const T = 0.42;
    hold(fx, 'atk2', 0.25);
    shot(fx, 'ball', 0, { vx: (tx - fx.dir * 6 - fx.x) / T, vy: (0 - fx.hand) / T + 0.5 * 300 * T, g: 300, n: 1, rest: 0.4, fuse: 0.75, life: 3, look: 'grenade', on: 'frag', m: fx.mult });
  },

  // ── 마법사 ──
  orb(fx) {
    hold(fx, 'atk1', 0.25);
    shot(fx, 'line', 0.05, { vx: fx.dir * 45, life: 1.35, look: 'orb', on: 'orbpop', zap: 0, m: fx.mult, arcs: [] });
  },
  fireball(fx, w) {
    const f = firstFoe(fx, w);
    const v = aimAt(fx.x + fx.dir * 6, fx.hand, f, 130, fx.tx, fx.dir);
    hold(fx, 'atk1', 0.25);
    shot(fx, 'line', 0, { vx: v.vx, vy: v.vy, life: 1.2, look: 'fireball', hit: 'first', on: 'fireboom', m: fx.mult, r: 4 });
  },
  firering(fx, w) {
    const tx = aimX(fx, firstFoe(fx, w));
    hold(fx, 'atk0', 0.35);
    ent(fx, 'zone', 'ring', 0, { x: tx + fx.dir * 4, r: 16, life: 3.2, tick: 0.5, acc: 0.2, m: fx.mult * 0.16 });
  },
  phoenix(fx) {
    ent(fx, 'pet', 'phoenix', 0, { x: fx.x - fx.dir * 22, y: 18, face: fx.dir, life: 1.9, hits: new Set(), m: fx.mult * 0.8 });
  },
  meteor(fx, w) {
    ent(fx, 'strike', 'meteor', 0, { x: aimX(fx, firstFoe(fx, w)), life: 1.5, m: fx.mult });
    hold(fx, 'atk0', 0.6);
  },
  geyser(fx, w) {
    hold(fx, 'atk0', 0.3);
    ent(fx, 'zone', 'geyser', 0, { x: aimX(fx, firstFoe(fx, w)), r: 12, life: 2.7, at: [0.5, 1.3, 2.1], ki: 0, m: fx.mult / 3 });
  },
  nova(fx) {
    hold(fx, 'atk2', 0.3);
    ent(fx, 'wave', 'nova', 0, { x: fx.x, life: 0.6, r: 32, m: fx.mult });
  },
  blizzard(fx, w) {
    hold(fx, 'atk0', 0.35);
    ent(fx, 'zone', 'blizzard', 0, { x: aimX(fx, firstFoe(fx, w)), r: 18, life: 3.2, tick: 0.3, acc: 0.1, m: fx.mult / 10 });
  },
  zero(fx) {
    hold(fx, 'atk0', 0.5);
    ent(fx, 'wave', 'zero', 0, { x: fx.x, life: 0.8, r: 44, m: fx.mult, done2: false });
  },
  snowman(fx, w) {
    const tx = aimX(fx, firstFoe(fx, w));
    hold(fx, 'atk0', 0.3);
    ent(fx, 'pet', 'snowman', 0, { x: fx.boss ? tx - fx.dir * 12 : tx - fx.dir * 10, y: 0, face: -fx.dir, life: 3.1, m: fx.mult, wob: 0 });
  },
  spikes(fx) {
    hold(fx, 'atk2', 0.4);
    ent(fx, 'strike', 'spikes', 0, { life: 1.3, n: 0, hits: new Set(), m: fx.mult * 0.9, list: [] });
  },
  chain(fx, w) {
    hold(fx, 'atk1', 0.3);
    ent(fx, 'beam', 'zap', 0, { life: 0.75, hops: [], n: 0, hits: new Set(), m: fx.mult * 0.45, px: fx.x + fx.dir * 6, py: fx.hand, w0: w ? 0 : 0 });
  },
  storm(fx, w) {
    hold(fx, 'atk0', 0.3);
    ent(fx, 'zone', 'storm', 0, { x: along(fx, aimX(fx, firstFoe(fx, w)), 0, fx.reach), life: 3.2, tick: 0.45, acc: 0.1, m: fx.mult * 0.16, bolts: [] });
  },
  vortex(fx, w) {
    hold(fx, 'atk0', 0.35);
    ent(fx, 'zone', 'vortex', 0, { x: aimX(fx, firstFoe(fx, w)), life: 2.6, tick: 0.4, acc: 0, m: fx.mult * 0.06, mb: fx.mult * 0.5, burst: false });
  },
  sparks(fx, w) {
    const tx = aimX(fx, firstFoe(fx, w));
    hold(fx, 'atk1', 0.25);
    for (let i = 0; i < 6; i++) {
      // 둘은 목표로, 나머지는 제멋대로
      const T = 0.45;
      const vx = i < 2 ? (tx - fx.x) / T + R(-10, 10) : fx.dir * R(25, 95);
      shot(fx, 'spark', i * 0.04, { vx, vy: i < 2 ? 70 : R(40, 110), g: 260, life: 2, look: 'spark', hit: 'contact', cool: new Map(), cd: 0.4, m: fx.mult * 0.08, E: [st('stun', 0.15)], r: 3 });
    }
  },
  lift(fx) {
    hold(fx, 'atk0', 0.5);
    ent(fx, 'wave', 'lift', 0, { x: fx.x, life: 1.9, r: 46, m: fx.mult, ids: [], hit: false });
  },
  skeletons(fx, w) {
    const list = targets(fx, w);
    for (let i = 0; i < 3; i++) {
      const f = list.length ? list[i % list.length] : null;
      const x = (f ? f.x : fx.tx) - fx.dir * (7 + 5 * (i >> 1)) * (i === 1 ? -1 : 1);
      ent(fx, 'pet', 'skel', i * 0.15, { x: fx.boss ? aimX(fx, f) - fx.dir * (8 + i * 6) : x, y: 0, face: fx.dir, life: 3.9, cd: 0.6, m: fx.mult * 0.08, slash: -1 });
    }
    hold(fx, 'atk0', 0.4);
  },
  drain(fx, w) {
    hold(fx, 'atk1', 2.2);
    ent(fx, 'beam', 'drain', 0, { life: 2.2, ids: targets(fx, w).slice(0, 2).map((f) => f.id), acc: 0, m: fx.mult / 18 });
  },
  bones(fx, w) {
    const f = firstFoe(fx, w);
    hold(fx, 'atk0', 0.3);
    ent(fx, 'zone', 'bones', 0, { id: f ? f.id : null, x: aimX(fx, f), y: f ? f.y : 0, life: 2.2, tick: 0.25, acc: 0, m: fx.mult / 9, ang: 0 });
  },
  link(fx, w) {
    hold(fx, 'atk1', 0.35);
    const list = targets(fx, w).slice(0, 4);
    ent(fx, 'strike', 'link', 0, { ids: list.map((f) => f.id), pts: list.map((f) => [f.x, bodyY(f)]), life: 3.6, m: fx.mult * 0.3, hit: false });
  },
  hex(fx, w) {
    hold(fx, 'atk0', 0.4);
    targets(fx, w).slice(0, 3).forEach((f, i) => ent(fx, 'strike', 'hex', i * 0.08, { id: f.id, x: f.x, y: f.y, s: f.s, life: 0.8, m: fx.mult * 0.4 }));
  },
};

/* ───────────── 조각 진행 ───────────── */

const STEP = {};
const DRAW = {};

/* ── mv: 용사 움직임 ── */

STEP.mv = (e, fx, dt, w) => {
  const d = fx.dir;
  const t = e.age;
  switch (e.mode) {
    case 'pose':
      // 제자리 동작 (시전 자세 · 내뿜기): 움직이지 않고 맞을 수도 있다
      if (t >= e.dur) return false;
      setMv(fx, fx.ox, 0, e.pose);
      fx.mv.hold = true;
      return true;
    case 'recoil': {
      const D = e.dur || 0.15;
      if (t >= D) return false;
      setMv(fx, lerp(e.x0, e.x1, easeOut(t / D)), 0, 'atk2');
      return true;
    }
    case 'dash': {
      if (t < 0.08) { setMv(fx, e.x0 - d, 0, 'atk0'); return true; }
      if (t < 0.22) {
        const x = lerp(e.x0, e.x1, easeOut((t - 0.08) / 0.14));
        trailAdd(e, fx, x, 0);
        setMv(fx, x, 0, 'atk1');
        return true;
      }
      if (!e.hit) {
        e.hit = fx.t;
        w.hit(Math.min(e.x0, e.x1) - 4, Math.max(e.x0, e.x1) + 4, e.m, fx, [PUSH(45, e.x0)]);
        w.shake(2);
        boom(fx, 'slash', e.x1 + d * 5, 9, 10, 0.3);
      }
      if (t < 0.4) { setMv(fx, e.x1, 0, 'atk2'); return true; }
      if (fx.boss && t < 0.6) { setMv(fx, lerp(e.x1, e.x0, easeOut((t - 0.4) / 0.2)), 0, 'walk1', 1, -d); return true; }
      return t < 0.65;
    }
    case 'rush': {
      const run = Math.max(0.25, Math.abs(e.x1 - e.x0) / 110);
      if (t < 0.1) { setMv(fx, e.x0 - d * 2, 0, 'atk0'); return true; }
      if (t < 0.1 + run) {
        const x = lerp(e.x0, e.x1, (t - 0.1) / run);
        const dx = x - (e.px ?? e.x0);
        e.px = x;
        // 방패 앞의 적을 함께 밀고 간다
        if (dx * d > 0) w.move(Math.min(x + d * 2, x + d * 12), Math.max(x + d * 2, x + d * 12), dx);
        if (Math.random() < 0.5) bit(fx, x - d * 3, 1, -d * R(10, 30), R(5, 15), 0.3, '#d8d0c0');
        setMv(fx, x, 0, Math.floor(t * 14) % 2 ? 'walk0' : 'walk1');
        return true;
      }
      if (!e.hit) {
        e.hit = fx.t;
        w.hit(Math.min(e.x1 - d * 4, e.x1 + d * 16), Math.max(e.x1 - d * 4, e.x1 + d * 16), e.m, fx, [st('stun', 1.2), PUSH(70, e.x1)]);
        w.shake(3);
        boom(fx, 'shield', e.x1 + d * 8, 7, 9, 0.35);
      }
      if (t < 0.35 + run) { setMv(fx, e.x1, 0, 'atk2'); return true; }
      if (fx.boss && t < 0.6 + run) { setMv(fx, lerp(e.x1, e.x0, (t - 0.35 - run) / 0.25), 0, 'walk1', 1, -d); return true; }
      return false;
    }
    case 'spin': {
      const D = 1.2;
      if (t >= D + (fx.boss ? 0.3 : 0)) return false;
      let x;
      if (t < D) {
        x = lerp(e.x0, e.x1, clamp(t / (D * 0.85), 0, 1));
        e.acc += dt;
        if (e.acc >= 0.2) {
          e.acc -= 0.2;
          w.hit(x - 14, x + 14, e.m / 6, fx, [PUSH(25, x)]);
        }
        if (Math.random() < 0.4) bit(fx, x + R(-14, 14), R(3, 14), R(-20, 20), R(10, 30), 0.35, fx.c, 1, 120);
      } else {
        x = lerp(e.x1, e.x0, (t - D) / 0.3);
      }
      e.cx = x;
      setMv(fx, x, 0, t < D ? 'atk1' : 'walk1', 1, Math.floor(t / 0.06) % 2 ? -d : d);
      return true;
    }
    case 'hop': {
      // 뛰어올라(0.18초) 공중에 머물며 적을 끌어모은 뒤, 끝날 때 내려찍는다
      const UP = 0.18;
      const DROP = 0.1;
      if (t >= e.dur + 0.15) return false;
      let y;
      let pose;
      if (t < UP) { y = e.h * easeOut(t / UP); pose = 'walk1'; }
      else if (t < e.dur - DROP) { y = e.h + Math.sin((t - UP) * 14) * 1.2; pose = 'atk0'; }
      else if (t < e.dur) { const u = (t - e.dur + DROP) / DROP; y = e.h * (1 - easeIn(u)); pose = 'atk1'; trailAdd(e, fx, e.x0, y); }
      else { y = 0; pose = 'atk2'; }
      setMv(fx, e.x0, Math.max(0, y), pose);
      return true;
    }
    case 'dive': {
      const UP_T = 0.22;
      const AIR = 0.28;
      const DOWN = 0.12;
      if (t < UP_T) {
        const u = t / UP_T;
        const x = lerp(e.x0, e.x1, 0.15 * u);
        trailAdd(e, fx, x, 70 * easeIn(u));
        setMv(fx, x, 70 * easeIn(u), 'walk1');
        return true;
      }
      if (t < UP_T + AIR) { setMv(fx, e.x1 - d * 12, 70, 'atk0', 0); return true; }
      if (t < UP_T + AIR + DOWN) {
        const u = (t - UP_T - AIR) / DOWN;
        const x = lerp(e.x1 - d * 12, e.x1, u);
        const y = 60 * (1 - u);
        trailAdd(e, fx, x, y);
        setMv(fx, x, y, 'atk1');
        return true;
      }
      if (!e.hit) {
        e.hit = fx.t;
        w.hit(e.x1 - 14, e.x1 + 14, e.m * 0.7, fx, [UP(110), PUSH(40, e.x1)]);
        w.shake(5);
        boom(fx, 'fire', e.x1, 3, 15, 0.55);
        spray(fx, e.x1, 2, 12, fx.c2, 60, 90, 0.6);
        ent(fx, 'zone', 'burn', 0, { x: e.x1, r: 14, life: 3, tick: 0.5, acc: 0, m: (e.m * 0.3) / 6 });
      }
      const end = UP_T + AIR + DOWN;
      if (t < end + 0.3) { setMv(fx, e.x1, 0, 'atk2'); return true; }
      if (fx.boss && t < end + 0.65) {
        const u = (t - end - 0.3) / 0.35;
        setMv(fx, lerp(e.x1, e.x0, u), 14 * hump(u), 'walk1', 1, -d);
        return true;
      }
      return t < end + 0.6;
    }
    case 'blink': {
      const gap = 0.15;
      const n = e.ids.length;
      const k = Math.floor(t / gap);
      if (k >= n) {
        if (fx.boss && t < n * gap + 0.3) {
          if (!e.home) { e.home = true; e.lines.push({ x0: e.cur, x1: e.x0, t: fx.t }); e.cur = e.x0; }
          setMv(fx, e.x0, 0, 'idle0', 1, d);
          return true;
        }
        return t < n * gap + 0.35;
      }
      if (k !== e.n) {
        e.n = k;
        const f = w.foe(e.ids[k]);
        const tx = f ? f.x : e.cur + d * 10;
        const from = e.cur;
        let to;
        if (fx.boss) to = tx - d * (6 + (k % 2) * 8);
        else if (e.single) to = tx + (k % 2 ? 1 : -1) * d * 7;
        else to = tx - (sgn(tx - from) || d) * 6;
        to = inside(w, to);
        e.lines.push({ x0: from, x1: to, t: fx.t });
        e.cur = to;
        e.face = sgn(tx - to) || d;
        if (f) {
          w.hitOne(e.ids[k], e.m * 0.45, fx, [st('bleed', 2, 0, 0.03)]);
          w.heal(0.015);
          boom(fx, 'blood', tx, (f.y || 0) + 7, 8, 0.3);
        }
      }
      setMv(fx, e.cur, 0, t - k * gap < 0.05 ? 'atk0' : 'atk1', 1, e.face);
      return true;
    }
    case 'iai': {
      if (t < 0.35) {
        setMv(fx, e.x0, 0, 'atk0');
        if (Math.random() < 0.6) bit(fx, e.x0 + R(-6, 6), 1, 0, R(10, 25), 0.4, fx.c2);
        return true;
      }
      if (!e.flash) { e.flash = fx.t; w.shake(1); }
      if (t < 0.8) { setMv(fx, e.x1, 0, 'atk2', 1, d); return true; }
      if (!e.hit) {
        e.hit = fx.t;
        w.hit(Math.min(e.x0, e.x1) - 2, Math.max(e.x0, e.x1) + 2, e.m, fx, NONE);
        w.shake(4);
        e.cuts = [];
        for (let k = 0; k < 7; k++) e.cuts.push(lerp(e.x0, e.x1, (k + 0.5) / 7) + R(-2, 2));
      }
      if (fx.boss && t < 1.05) { setMv(fx, t < 0.95 ? e.x1 : e.x0, 0, 'idle0', 1, d); return true; }
      return t < 1.15;
    }
    case 'tele': {
      if (t < e.at) { setMv(fx, e.x0, 0, 'atk2'); return true; }
      if (t < e.at + 0.08) {
        if (!e.gone) { e.gone = true; spray(fx, e.x0, 8, 10, fx.c, 30, 40, 0.4, 0); }
        setMv(fx, e.x0, 0, 'atk2', 0);
        return true;
      }
      if (!e.hit && t >= e.at + 0.1) {
        e.hit = fx.t;
        blast(fx, w, e.sx, 18, e.m, [PUSH(60, e.sx)], 'arcane', 3);
      }
      if (t < e.at + 0.45) { setMv(fx, e.x1, 0, 'atk1'); return true; }
      if (fx.boss && t < e.at + 0.6) { setMv(fx, e.x0, 0, 'idle0', t < e.at + 0.5 ? 0 : 1); return true; }
      return t < e.at + 0.55;
    }
    case 'vault': {
      const D = 0.62;
      if (t < D) {
        const u = t / D;
        const x = lerp(e.x0, e.x1, u);
        const y = 24 * hump(u);
        trailAdd(e, fx, x, y);
        setMv(fx, x, y, 'walk1');
        const marks = [0.3, 0.5, 0.7];
        while (e.drops < 3 && u >= marks[e.drops]) {
          shot(fx, 'fall', 0, { x, y: y + 8, vx: d * 8, sp: 70, look: 'feather', on: 'featherboom', life: 2, m: e.m * 0.3 });
          e.drops += 1;
        }
        return true;
      }
      if (!e.hit) {
        e.hit = fx.t;
        w.hit(e.x1 - 8, e.x1 + 8, e.m * 0.1, fx, NONE);
        boom(fx, 'holy', e.x1, 2, 9, 0.35);
      }
      if (t < D + 0.2) { setMv(fx, e.x1, 0, 'atk2'); return true; }
      if (fx.boss && t < D + 0.75) {
        const u = (t - D - 0.2) / 0.55;
        setMv(fx, lerp(e.x1, e.x0, u), 18 * hump(u), 'walk1', 1, -d);
        return true;
      }
      return t < D + 0.5;
    }
    case 'flip': {
      const D = 0.5;
      if (t < D) {
        const u = t / D;
        const x = lerp(e.x0, e.x1, easeOut(u));
        const y = 16 * hump(u);
        setMv(fx, x, y, u < 0.45 ? 'walk1' : 'atk1', 1, d);
        if (!e.fired && u >= 0.45) {
          e.fired = true;
          const list = w.foes(x, fx.reach + 20);
          for (let i = 0; i < 3; i++) {
            const f = list.length ? list[i % list.length] : null;
            const v = aimAt(x + d * 5, y + 11, f, 200, fx.tx + d * i * 6, d);
            shot(fx, 'line', i * 0.04, { x: x + d * 5, y: y + 11, vx: v.vx, vy: v.vy, life: v.t + 0.3, look: 'arrow', hit: 'first', m: e.m * 0.45 });
          }
          ent(fx, 'boom', 'wind', 0, { x: e.x0, y: 1, r: 8, life: 0.35 });
        }
        return true;
      }
      if (fx.boss && t < D + 0.45) { setMv(fx, lerp(e.x1, e.x0, (t - D) / 0.45), 0, Math.floor(t * 10) % 2 ? 'walk0' : 'walk1', 1, d); return true; }
      return false;
    }
    case 'twirl': {
      const D = 0.9;
      if (t >= D) return false;
      const k = Math.floor(t / (D / 8));
      const face = k % 2 ? -d : d;
      if (k !== e.n) {
        e.n = k;
        shot(fx, 'line', 0, { x: e.x0 + face * 7, y: fx.hand, vx: face * 260, life: 0.28, look: 'bullet', hit: 'first', m: e.m * 0.16, on: 'muzzle' });
        ent(fx, 'boom', 'muzzle', 0, { x: e.x0 + face * 8, y: fx.hand, r: 5, life: 0.1 });
      }
      setMv(fx, e.x0, 0, 'atk1', 1, face);
      return true;
    }
    default:
      return false;
  }
};

DRAW.mv = (e, fx, g) => {
  const d = fx.dir;
  // 잔상
  for (const p of e.trail) {
    const a = 0.38 * fade((fx.t - p.t) / 0.3);
    if (a > 0.02) g.hero(p.x, p.y, d < 0, fx.c, a, 'atk1');
  }
  const m = fx.mv;
  switch (e.mode) {
    case 'dash': {
      if (e.age > 0.08 && e.age < 0.45) {
        const a = e.age < 0.22 ? 1 : fade((e.age - 0.22) / 0.2);
        const x0 = Math.min(e.x0, m ? m.x : e.x1);
        const x1 = Math.max(e.x0, m ? m.x : e.x1);
        for (const yy of [5, 9, 13]) g.line(x0, yy, x1, yy, yy === 9 ? fx.c2 : fx.c, a * (yy === 9 ? 0.75 : 0.3));
        if (m) g.glow(m.x, 9, 7, fx.c, 0.35 * a);
      }
      break;
    }
    case 'rush': {
      if (m && !e.hit) {
        const x = m.x + d * 6;
        g.px(x - (d > 0 ? 0 : 2), 2, 3, 11, '#5a6a8a', 1);
        g.px(x - (d > 0 ? 0 : 2) + (d > 0 ? 1 : 0), 3, 2, 9, fx.c, 1);
        g.px(x, 7, 1, 2, fx.c2, 1);
        g.glow(x + d * 2, 8, 10, fx.c, 0.55);
      }
      break;
    }
    case 'spin': {
      if (e.cx !== undefined && e.age < 1.2) {
        const phi = e.age * 26;
        g.ring(e.cx, 9, 14, 5, fx.c, 0.35);
        for (const off of [0, Math.PI]) {
          for (let j = 0; j < 7; j++) {
            const ang = phi + off - j * 0.22;
            g.px(e.cx + Math.cos(ang) * 14, 9 + Math.sin(ang) * 5, j < 2 ? 2 : 1, 1, j < 2 ? fx.c2 : fx.c, 1 - j / 8);
          }
        }
        g.glow(e.cx, 9, 18, fx.c, 0.45);
      }
      break;
    }
    case 'dive': {
      const t = e.age;
      if (t > 0.15 && t < 0.62) {
        // 내리꽂힐 자리: 그림자 · 과녁
        const u = clamp((t - 0.15) / 0.47, 0, 1);
        g.ring(e.x1, 1, 4 + 8 * u, 1 + 1.5 * u, fx.c, 0.4 + 0.5 * u);
        g.px(e.x1 - 6 * u, 0, 12 * u, 1, '#000000', 0.35);
        g.glow(e.x1, 2, 8 + 6 * u, fx.c, 0.35 * u);
      }
      if (m && t > 0.5 && t < 0.62) {
        g.line(m.x - d * 2, m.y + 30, m.x, m.y + 4, fx.c2, 0.9);
        g.glow(m.x, m.y + 8, 10, fx.c, 0.8);
      }
      break;
    }
    case 'blink': {
      for (const l of e.lines) {
        const a = fade((fx.t - l.t) / 0.25);
        if (a <= 0) continue;
        g.line(l.x0, 9, l.x1, 9, fx.c, a);
        g.line(l.x0, 10, l.x1, 10, fx.c2, a * 0.6);
        g.hero(l.x0, 0, d < 0, fx.c, a * 0.5, 'atk0');
        g.glow(l.x1, 9, 9, fx.c, 0.6 * a);
      }
      break;
    }
    case 'iai': {
      const t = e.age;
      if (t < 0.35) {
        g.glow(e.x0 + d * 4, 10, 6 + 14 * (t / 0.35), fx.c2, 0.5 * (t / 0.35));
        g.line(e.x0 - d * 3, 9, e.x0 + d * 6, 11, fx.c2, 0.6);
      } else if (e.flash && fx.t - e.flash < 0.2) {
        const a = fade((fx.t - e.flash) / 0.2);
        g.line(e.x0, 10, e.x1, 10, '#ffffff', a);
        g.line(e.x0, 9, e.x1, 9, fx.c2, a * 0.7);
        g.glow((e.x0 + e.x1) / 2, 10, 24, fx.c2, 0.6 * a);
      }
      if (e.cuts) {
        const a = fade((fx.t - e.hit) / 0.35);
        for (const cx of e.cuts) {
          g.line(cx - 4, 3, cx + 4, 15, '#ffffff', a);
          g.line(cx - 3, 3, cx + 5, 15, fx.c, a * 0.6);
          g.glow(cx, 9, 7, fx.c2, 0.5 * a);
        }
      }
      break;
    }
    case 'tele': {
      const t = e.age;
      if (t >= e.at - 0.05 && t < e.at + 0.35) {
        const u = clamp((t - e.at) / 0.35, 0, 1);
        g.ring(e.x1, 1, 4 + 10 * u, 1 + 3 * u, fx.c, fade(u));
        g.ring(e.x0, 1, 10 * (1 - u) + 2, 3 * (1 - u) + 1, fx.c2, fade(u) * 0.7);
        g.glow(e.x1, 8, 12, fx.c, 0.7 * fade(u));
      }
      break;
    }
    case 'vault': {
      if (m && e.age < 0.62) {
        const flap = Math.floor(e.age * 16) % 2;
        for (const s of [-1, 1]) {
          const bx = m.x - d * 3;
          for (let k = 0; k < 4; k++) g.px(bx - d * (2 + k * 2), m.y + 12 + (flap ? k : -k * 0.5) + s * 0, 2, 1, k % 2 ? fx.c2 : fx.c, 0.9);
        }
        g.glow(m.x - d * 4, m.y + 12, 8, fx.c, 0.35);
      }
      break;
    }
    case 'hop': {
      if (m) g.glow(m.x, 2, 8, fx.c, 0.4);
      break;
    }
    case 'pose': {
      if (fx.mech !== 'sweep' && fx.mech !== 'flamer' && fx.mech !== 'drain' && e.age < 0.3) g.glow(fx.ox + fx.dir * 6, fx.hand, 7, fx.c, 0.5 * fade(e.age / 0.3));
      break;
    }
    default:
      break;
  }
};

/* ── proj: 투사체 ── */

STEP.proj = (e, fx, dt, w) => {
  e.life -= dt;
  switch (e.mode) {
    case 'line':
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      if (e.look === 'orb') orbZap(e, fx, dt, w);
      if (e.y <= 0) { e.y = 0; return land(e, fx, w); }
      break;
    case 'zig': {
      e.x += e.vx * dt;
      const ph = (e.age / 0.12) % 2;
      e.y = 3 + 13 * (ph < 1 ? ph : 2 - ph);
      if (Math.random() < 0.5) bit(fx, e.x, e.y, 0, 0, 0.2, fx.c);
      break;
    }
    case 'arc': {
      const u = Math.min(1, e.age / e.T);
      e.x = lerp(e.x0, e.x1, u);
      e.y = lerp(e.y0, e.y1, u) + e.h * hump(u);
      if (e.on === 'cluster' && u >= e.split) return clusterSplit(e, fx, w);
      if (u >= 1) return land(e, fx, w);
      break;
    }
    case 'fall':
      e.x += (e.vx || 0) * dt;
      e.y -= e.sp * dt;
      if (e.y <= 0) { e.y = 0; return land(e, fx, w); }
      break;
    case 'home': {
      let f = e.id !== null && e.id !== undefined ? w.foe(e.id) : null;
      if (!f) {
        const l = w.foes(e.x, 90);
        f = l.length ? l[0] : null;
        if (f) e.id = f.id;
      }
      if (e.age > (e.delay || 0)) {
        const ang = Math.atan2((f ? bodyY(f) : 0) - e.y, (f ? f.x : e.fbx ?? e.x + fx.dir * 20) - e.x);
        let cur = Math.atan2(e.vy, e.vx);
        const diff = ((ang - cur + Math.PI * 3) % TAU) - Math.PI;
        cur += clamp(diff, -e.turn * dt, e.turn * dt);
        e.vx = Math.cos(cur) * e.sp;
        e.vy = Math.sin(cur) * e.sp;
        e.sp = Math.min(e.sp + 160 * dt, 210);
      }
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      if (e.look === 'missile' && Math.random() < 0.8) bit(fx, e.x - e.vx * 0.02, e.y - e.vy * 0.02, R(-4, 4), R(2, 8), 0.5, '#9aa3b2', 1, 0, 0.7);
      if (e.y <= 0) { e.y = 0; return land(e, fx, w); }
      break;
    }
    case 'boomer': {
      const T = e.T;
      const out = e.age < T;
      const u = out ? e.age / T : (e.age - T) / T;
      if (out) e.x = e.x0 + fx.dir * e.L * Math.sin((u * Math.PI) / 2);
      else e.x = lerp(e.x0 + fx.dir * e.L, fx.ox + fx.dir * 4, easeIn(Math.min(1, u)));
      e.y = fx.hand + Math.sin(u * Math.PI) * 2;
      const set = out ? e.hits : e.back;
      for (const f of touching(w, e.x, e.y, e.r, false)) {
        if (set.has(f.id)) continue;
        set.add(f.id);
        w.hitOne(f.id, e.m, fx, [PUSH(30, out ? e.x - fx.dir * 10 : e.x + fx.dir * 10)]);
        spray(fx, f.x, bodyY(f), 4, fx.c2, 30, 40, 0.3);
      }
      if (Math.random() < 0.5) bit(fx, e.x + R(-2, 2), e.y + R(-2, 2), 0, 0, 0.3, fx.c2);
      return e.age < T * 2;
    }
    case 'ball': {
      e.vy -= e.g * dt;
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      if (e.fuse !== undefined) {
        e.fuse -= dt;
        if (e.fuse <= 0) return land(e, fx, w);
      }
      if (e.y <= 0) {
        e.y = 0;
        if (e.on === 'shellboom') blast(fx, w, e.x, 10, e.m, [UP(50)], 'smoke', 2);
        if (e.n <= 0) {
          if (e.fuse !== undefined) { e.vy = 0; e.vx *= 0.8; e.g = 0; break; }
          return land(e, fx, w);
        }
        e.n -= 1;
        e.vy = Math.abs(e.vy) * e.rest;
        e.vx *= 0.8;
      }
      break;
    }
    case 'roll': {
      const dx = fx.dir * e.sp * dt;
      e.x += dx;
      e.rot += dt * 12;
      e.dist -= Math.abs(dx);
      w.move(Math.min(e.x + fx.dir * 3, e.x + fx.dir * 10), Math.max(e.x + fx.dir * 3, e.x + fx.dir * 10), dx);
      for (const f of touching(w, e.x + fx.dir * 4, 4, e.r, false)) {
        if (e.hits.has(f.id)) continue;
        e.hits.add(f.id);
        w.hitOne(f.id, e.m, fx, NONE);
      }
      if (Math.random() < 0.6) bit(fx, e.x - fx.dir * 5, 1, -fx.dir * R(5, 20), R(5, 15), 0.4, '#b8a68a');
      if (e.dist <= 0 || e.life <= 0) {
        blast(fx, w, e.x, 14, fx.mult * 0.7, [UP(90)], 'fire', 4);
        return false;
      }
      return true;
    }
    case 'orbit': {
      e.ang += e.spin * dt;
      const cx = fx.ox;
      e.x = cx + Math.cos(e.ang) * e.rx;
      e.y = e.cy + Math.sin(e.ang) * e.ry;
      break;
    }
    case 'spark': {
      e.vy -= e.g * dt;
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      if (e.y <= 0) {
        e.y = 0;
        e.vy = R(50, 100);
        e.vx = e.vx * 0.7 + R(-35, 35);
      }
      break;
    }
    case 'hop':
      return stepHop(e, fx, dt, w);
    case 'stuck':
      return e.life > 0;
    case 'trap':
      return stepTrap(e, fx, dt, w);
    case 'mine':
      return stepMine(e, fx, dt, w);
    case 'stick': {
      const f = e.id !== null ? w.foe(e.id) : null;
      if (f) { e.x = f.x; e.y = bodyY(f) + 2; } else if (e.y > 0) e.y = Math.max(0, e.y - 60 * dt);
      e.fuse -= dt;
      if (e.fuse <= 0) {
        blast(fx, w, e.x, 16, e.m, [UP(110), PUSH(50, e.x)], 'fire', 5);
        spray(fx, e.x, 4, 10, fx.c, 70, 90, 0.6);
        return false;
      }
      return true;
    }
    case 'hang': {
      e.y = Math.max(22, e.y - 2 * dt);
      if (Math.random() < 0.5) bit(fx, e.x + R(-1, 1), e.y - 1, R(-4, 4), -R(5, 15), 0.6, fx.c2, 1, 30);
      return e.life > 0;
    }
    default:
      break;
  }
  // 맞히기
  if (e.hit === 'first') {
    // 이미 맞힌 적(갈라진 화살의 처음 과녁)은 건너뛴다
    const list = touching(w, e.x, e.y, e.r, e.useY).filter((f) => !e.hits.has(f.id));
    if (list.length) {
      const f = list[0];
      w.hitOne(f.id, e.m, fx, e.E);
      return impact(e, fx, w, f);
    }
  } else if (e.hit === 'pierce') {
    for (const f of touching(w, e.x, e.y, e.r, e.useY)) {
      if (e.hits.has(f.id)) continue;
      e.hits.add(f.id);
      w.hitOne(f.id, e.m * (1 + (e.ramp || 0) * (e.hits.size - 1)), fx, e.E);
      spray(fx, f.x, bodyY(f), 4, fx.c2, 30, 30, 0.3);
      if (e.on === 'bloom') ent(fx, 'strike', 'bloom', 0.45, { id: f.id, x: f.x, y: f.y, life: 0.5, m: fx.mult * 0.4 });
    }
  } else if (e.hit === 'contact') {
    for (const f of touching(w, e.x, e.y, e.r, true)) {
      const last = e.cool.get(f.id);
      if (last !== undefined && fx.t - last < e.cd) continue;
      e.cool.set(f.id, fx.t);
      w.hitOne(f.id, e.m, fx, e.E);
      spray(fx, e.x, e.y, 3, fx.c2, 25, 25, 0.25);
    }
  }
  if (e.life <= 0) return land(e, fx, w);
  return true;
};

/** 처음 닿은 적에서 */
function impact(e, fx, w, f) {
  switch (e.on) {
    case 'fireboom':
      blast(fx, w, e.x, 12, 0, NONE, 'fire', 2);
      w.hit(e.x - 12, e.x + 12, e.m, fx, [st('burn', 3, 0, 0.05)]);
      return false;
    case 'missileboom':
      blast(fx, w, e.x, 8, e.m, NONE, 'fire', 1);
      return false;
    case 'split': {
      const d = fx.dir;
      for (let i = 0; i < 4; i++) {
        const ang = (i - 1.5) * 0.2;
        shot(fx, 'line', 0, { x: e.x + d * 2, y: e.y, vx: d * Math.cos(ang) * 190, vy: Math.sin(ang) * 190, life: 0.25, look: 'goldarrow', hit: 'first', m: fx.mult * 0.25, hits: new Set([f.id]) });
      }
      boom(fx, 'spark', e.x, e.y, 6, 0.25);
      return false;
    }
    case 'prism': {
      const others = w.foes(f.x, 44).filter((o) => o.id !== f.id).slice(0, 3);
      const segs = [];
      for (let i = 0; i < 3; i++) {
        const o = others[i] || null;
        const tx = o ? o.x : f.x + fx.dir * (14 + i * 9);
        const ty = o ? bodyY(o) : 1;
        segs.push({ x1: tx, y1: ty, id: o ? o.id : null, c: [fx.c, fx.c2, '#9fd8ff'][i] });
      }
      ent(fx, 'beam', 'prism', 0, { x: e.x, y: e.y, segs, life: 0.4, m: fx.mult * 0.35, done2: false });
      return false;
    }
    case 'stick':
      e.mode = 'stick';
      e.id = f.id;
      return true;
    case 'firearrow':
      boom(fx, 'fire', e.x, e.y, 6, 0.3);
      return false;
    case 'icearrow':
      boom(fx, 'frost', e.x, e.y, 6, 0.3);
      return false;
    case 'boltarrow':
      boom(fx, 'spark', e.x, e.y, 6, 0.3);
      return false;
    default:
      boom(fx, e.look === 'bullet' || e.look === 'pellet' ? 'hitspark' : 'spark', e.x, e.y, 4, 0.2);
      return false;
  }
}

/** 땅에 닿거나 다 날아갔을 때 */
function land(e, fx, w) {
  switch (e.on) {
    case 'stick':
      // 점착 폭탄: 노린 적에게 붙는다 (이미 쓰러졌으면 그 자리 땅에)
      e.mode = 'stick';
      if (e.id === null || e.id === undefined || !w.foe(e.id)) e.id = null;
      return true;
    case 'stuck':
      e.mode = 'stuck';
      e.y = 0;
      e.life = 0.6;
      w.hit(e.x - 4, e.x + 4, fx.mult * 0.1, fx, NONE);
      boom(fx, 'arcane', e.x, 1, 6, 0.3);
      return true;
    case 'trap':
      e.mode = 'trap';
      e.y = 0;
      e.armT = 0.15;
      e.life = 5;
      return true;
    case 'mine':
      e.mode = 'mine';
      e.y = 0;
      e.armT = 0.35;
      e.life = 5;
      return true;
    case 'net':
      w.hit(e.x - 14, e.x + 14, e.m, fx, [st('slow', 3, 0.7), st('vuln', 3, 0.25)]);
      ent(fx, 'zone', 'netv', 0, { x: e.x, r: 14, life: 3 });
      w.shake(1);
      return false;
    case 'cloud':
      ent(fx, 'zone', 'cloud', 0, { x: e.x, r: 14, life: 3.6, tick: 0.5, acc: 0.3, m: e.m * 0.05 });
      boom(fx, 'poison', e.x, 2, 8, 0.4);
      return false;
    case 'flare':
      e.mode = 'hang';
      e.life = 4.1;
      ent(fx, 'zone', 'flare', 0, { src: e, x: e.x, r: 18, life: 4, tick: 0.5, acc: 0.5, m: fx.mult * 0.06, first: true });
      return true;
    case 'shellboom':
      return false;
    case 'featherboom':
      blast(fx, w, e.x, 7, e.m, NONE, 'holy', 1);
      return false;
    case 'bombboom':
      blast(fx, w, e.x, 9, e.m, [UP(60)], 'fire', 2);
      return false;
    case 'bombletboom':
      blast(fx, w, e.x, 6, e.m, NONE, 'fire', 1);
      return false;
    case 'missileboom':
      blast(fx, w, e.x, 8, e.m, NONE, 'fire', 1);
      return false;
    case 'frag': {
      blast(fx, w, e.x, 10, e.m * 0.5, NONE, 'smoke', 3);
      for (let i = 0; i < 8; i++) {
        const ang = 0.25 + (i / 7) * (Math.PI - 0.5);
        shot(fx, 'line', 0, { x: e.x, y: 3, vx: Math.cos(ang) * R(80, 120), vy: Math.sin(ang) * R(60, 110), life: 0.5, look: 'shrapnel', hit: 'first', m: e.m * 0.08 });
      }
      return false;
    }
    case 'orbpop':
      blast(fx, w, e.x, 12, e.m * 0.4, NONE, 'arcane', 1);
      return false;
    case 'fireboom':
      blast(fx, w, e.x, 12, 0, NONE, 'fire', 1);
      w.hit(e.x - 12, e.x + 12, e.m, fx, [st('burn', 3, 0, 0.05)]);
      return false;
    default:
      if ((e.look === 'arrow' || e.look === 'goldarrow') && e.y <= 0.5) boom(fx, 'stuck', e.x, 0, 3, 0.6);
      return false;
  }
}

/** 마력 구체: 지나가며 가까운 적을 지진다 */
function orbZap(e, fx, dt, w) {
  e.zap -= dt;
  if (e.zap > 0) return;
  e.zap = 0.25;
  e.arcs = [];
  for (const f of w.foes(e.x, 14)) {
    if (Math.abs(f.x - e.x) > 14) continue;
    w.hitOne(f.id, e.m * 0.1, fx, NONE);
    e.arcs.push({ x: f.x, y: bodyY(f), t: fx.t });
  }
}

/** 집속탄: 공중에서 작은 폭탄 6개로 */
function clusterSplit(e, fx) {
  for (let i = 0; i < 6; i++) {
    shot(fx, 'ball', 0, { x: e.x, y: e.y, vx: fx.dir * 10 + (i - 2.5) * 11, vy: R(-10, 15), g: 260, n: 0, rest: 0, life: 2, look: 'bomblet', on: 'bombletboom', m: e.m, hit: 'none' });
  }
  boom(fx, 'spark', e.x, e.y, 8, 0.3);
  return false;
}

/** 도탄: 적 사이를 튕겨 다니는 총알 */
function stepHop(e, fx, dt, w) {
  const f = e.id !== null ? w.foe(e.id) : null;
  if (f) { e.tx = f.x; e.ty = bodyY(f); }
  const dx = e.tx - e.x;
  const dy = e.ty - e.y;
  const d = Math.hypot(dx, dy);
  const step = e.sp * dt;
  if (d > step) {
    e.x += (dx / d) * step;
    e.y += (dy / d) * step;
    return e.life > 0;
  }
  e.lines.push({ x0: e.px, y0: e.py, x1: e.tx, y1: e.ty, t: fx.t });
  e.px = e.tx;
  e.py = e.ty;
  e.x = e.tx;
  e.y = e.ty;
  if (e.id !== null && f) {
    w.hitOne(e.id, e.m, fx, NONE);
    e.hits.add(e.id);
    e.n += 1;
    boom(fx, 'hitspark', e.x, e.y, 5, 0.25);
  }
  if (e.n >= 6) return false;
  // 다음: 아직 안 맞은 가까운 적, 보스처럼 하나뿐이면 땅을 찍고 다시
  const next = w.foes(e.x, 40).find((o) => !e.hits.has(o.id));
  if (next) { e.id = next.id; e.tx = next.x; e.ty = bodyY(next); return true; }
  const only = w.foes(e.x, 40)[0];
  if (only && e.n < 3 && e.id !== null) {
    e.id = null;
    e.tx = e.x + fx.dir * R(6, 12);
    e.ty = 0;
    e.back = only.id;
    return true;
  }
  if (e.id === null && e.back !== undefined && e.back !== null) {
    const b = w.foe(e.back);
    e.back = null;
    if (b) { e.id = b.id; e.tx = b.x; e.ty = bodyY(b); return true; }
  }
  return false;
}

function stepTrap(e, fx, dt, w) {
  if (e.shut) return fx.t - e.shut < 2.5;
  e.armT -= dt;
  if (e.armT > 0) return true;
  const hit = touching(w, e.x, 2, 4, false);
  if (hit.length) {
    e.shut = fx.t;
    w.hit(e.x - 5, e.x + 5, e.m, fx, [st('root', 2.5, 0, 0, 'trap')]);
    spray(fx, e.x, 3, 6, '#ffffff', 30, 40, 0.3);
    w.shake(1);
    return true;
  }
  return e.life > 0;
}

function stepMine(e, fx, dt, w) {
  e.armT -= dt;
  let go = e.trig >= 0 && fx.t >= e.trig;
  if (!go && e.armT <= 0 && touching(w, e.x, 2, 3, false).length) go = true;
  if (!go && e.life <= 0) go = true;
  if (!go) return true;
  blast(fx, w, e.x, 9, e.m, [UP(70)], 'fire', 2);
  // 옆 지뢰도 터진다
  for (const o of fx.ents) {
    if (o !== e && o.k === 'proj' && o.mode === 'mine' && !o.done && o.trig < 0 && Math.abs(o.x - e.x) <= 12) o.trig = fx.t + 0.12;
  }
  return false;
}

DRAW.proj = (e, fx, g) => {
  const { c, c2 } = fx;
  const x = e.x;
  const y = e.y;
  const sp = Math.hypot(e.vx || 0, e.vy || 0) || 1;
  const ux = e.vx !== undefined && sp > 1 ? e.vx / sp : fx.dir;
  const uy = e.vy !== undefined && sp > 1 ? e.vy / sp : 0;
  switch (e.look) {
    case 'crescent': {
      for (let k = -5; k <= 5; k++) {
        const th = k * 0.27;
        g.px(x + fx.dir * Math.cos(th) * 7, y + Math.sin(th) * 7, 1, 1, c, 1);
        if (Math.abs(k) <= 3) g.px(x + fx.dir * Math.cos(th) * 5, y + Math.sin(th) * 5, 1, 1, c2, 1);
      }
      for (let k = 1; k < 4; k++) g.line(x - fx.dir * (6 + k * 4), y - 4 + k * 2, x - fx.dir * (2 + k * 4), y - 4 + k * 2, c, 0.35);
      g.glow(x + fx.dir * 3, y, 12, c, 0.6);
      break;
    }
    case 'hammer':
      g.sprite('hammer', Math.floor(e.age * 14) % 2 ? 'h1' : 'h0', x, y - 4, fx.dir < 0, 1);
      g.glow(x, y, 10, c, 0.6);
      break;
    case 'blade': {
      const a = e.age * 20;
      g.line(x - Math.cos(a) * 3, y - Math.sin(a) * 3, x + Math.cos(a) * 3, y + Math.sin(a) * 3, c2, 1);
      g.px(x, y, 1, 1, '#ffffff', 1);
      g.glow(x, y, 6, c, 0.7);
      break;
    }
    case 'magicsword':
      if (e.mode === 'stuck') {
        g.line(x - fx.dir * 4, 7, x, 0, '#d8c8ff', 1);
        g.px(x - fx.dir * 4 - 1, 7, 3, 1, c, 1);
        g.glow(x, 3, 9, c, 0.7 * fade(1 - e.life / 0.6));
      } else {
        g.line(x - fx.dir * 6, y + 1, x + fx.dir * 2, y - 1, '#e8e0ff', 1);
        g.px(x - fx.dir * 6, y, 1, 3, c, 1);
        g.glow(x, y, 9, c, 0.75);
      }
      break;
    case 'arrow':
    case 'goldarrow':
    case 'windarrow':
    case 'snipe':
    case 'firearrow':
    case 'icearrow':
    case 'lightarrow':
    case 'shadowarrow':
    case 'boltarrow': {
      const len = e.look === 'snipe' ? 8 : 5;
      const shaft = e.look === 'shadowarrow' ? '#3a2a5a' : '#c9a26b';
      g.line(x - ux * len, y - uy * len, x - ux, y - uy, shaft, 1);
      g.px(x, y, 1, 1, '#eef3fa', 1);
      const col = e.look === 'arrow' ? c : e.look === 'firearrow' ? '#ff7a3d' : e.look === 'icearrow' ? '#bfe8ff' : e.look === 'boltarrow' ? '#ffe066' : e.look === 'shadowarrow' ? '#7a5ae0' : e.look === 'goldarrow' ? '#ffd447' : e.look === 'windarrow' ? '#9ff5c8' : c;
      g.px(x - ux * len, y - uy * len + 1, 1, 1, col, 1);
      g.px(x - ux * len, y - uy * len - 1, 1, 1, col, 1);
      if (e.look === 'snipe') g.line(x - ux * 20, y, x - ux * len, y, c2, 0.4);
      if (e.look === 'firearrow' && Math.random() < 0.7) g.px(x - ux * 2 + R(-1, 1), y + R(0, 2), 1, 1, '#ffe066', 1);
      g.glow(x, y, e.look === 'arrow' ? 4 : 6, col, 0.65);
      break;
    }
    case 'bullet':
      g.line(x - ux * 5, y - uy * 5, x - ux, y - uy, c, 0.55);
      g.px(x, y, 1, 1, '#fffbe0', 1);
      g.glow(x, y, 4, c, 0.6);
      break;
    case 'pellet':
      g.px(x, y, 1, 1, '#fff3c4', 1);
      g.line(x - ux * 3, y - uy * 3, x, y, c, 0.5);
      g.glow(x, y, 3, c, 0.5);
      break;
    case 'shrapnel':
      g.px(x, y, 1, 1, '#d8d0c0', 1);
      g.glow(x, y, 3, '#ff9f43', 0.5);
      break;
    case 'cannonball':
    case 'ironball': {
      const r = e.look === 'ironball' ? 5 : 2;
      g.disc(x, y + r, r, '#3a3f4a', 1);
      g.px(x - r * 0.4 + Math.cos(e.rot || 0) * r * 0.4, y + r * 1.4, Math.max(1, r * 0.5), 1, '#8a929e', 1);
      if (e.look === 'cannonball') g.px(x, y + 2 * r + 1, 1, 1, '#ffe066', Math.floor(e.age * 20) % 2 ? 1 : 0.3);
      g.glow(x, y + r, r + 5, c2, 0.4);
      break;
    }
    case 'shell':
      g.disc(x, y, 1.8, '#4a4f5a', 1);
      g.px(x, y + 2, 1, 1, c2, Math.floor(e.age * 20) % 2 ? 1 : 0.3);
      g.glow(x, y + 1, 5, c2, 0.6);
      break;
    case 'bomblet':
      g.px(x - 1, y, 2, 2, '#3a3f4a', 1);
      g.px(x, y + 2, 1, 1, '#ff4d6d', Math.floor(e.age * 16) % 2 ? 1 : 0.3);
      g.glow(x, y + 1, 3, '#ff9f43', 0.5);
      break;
    case 'missile': {
      g.line(x - ux * 4, y - uy * 4, x, y, '#eef3fa', 1);
      g.px(x, y, 1, 1, '#ff4d6d', 1);
      g.px(x - ux * 5, y - uy * 5, 1, 1, '#ffe066', 1);
      g.glow(x - ux * 5, y - uy * 5, 5, '#ff9f43', 0.8);
      break;
    }
    case 'bomb':
      if (e.mode === 'stick' || e.mode === 'arc') {
        g.sprite('bomb', Math.floor(e.age * (e.mode === 'stick' ? 4 + 8 * (1 - (e.fuse || 0) / 2) : 6)) % 2 ? 'b1' : 'b0', x, y - 3, false, 1);
        if (e.mode === 'stick') g.glow(x, y, 4 + 6 * (1 - e.fuse / 2), '#ff4d6d', 0.5 + 0.4 * (Math.floor(e.age * 10) % 2));
      } else {
        g.sprite('bomb', 'b0', x, y, false, 1);
        g.px(x, y + 7, 1, 2, '#ffffff', 0.5);
      }
      g.glow(x, y + 2, 5, c, 0.5);
      break;
    case 'grenade':
      g.sprite('grenade', 'g', x, y, false, 1);
      g.glow(x, y + 2, 4, c2, 0.4 + 0.4 * (Math.floor(e.age * 12) % 2));
      break;
    case 'feather':
      g.px(x, y, 1, 3, '#ffffff', 1);
      g.px(x + (Math.floor(e.age * 8) % 2 ? 1 : -1), y + 1, 1, 2, c, 1);
      g.glow(x, y + 1, 5, c, 0.7);
      break;
    case 'trap':
      g.sprite('trap', e.shut ? 'shut' : 'open', x, y, false, e.shut ? fade((fx.t - e.shut - 2) / 0.5) : 1);
      if (!e.shut && e.mode === 'trap') g.glow(x, 1, 4, c2, 0.25);
      if (e.shut && fx.t - e.shut < 0.3) g.glow(x, 3, 9, '#ffffff', 0.8 * fade((fx.t - e.shut) / 0.3));
      break;
    case 'mine':
      g.sprite('mine', Math.floor(e.age * (e.trig >= 0 ? 16 : 3)) % 2 ? 'm1' : 'm0', x, y, false, 1);
      g.glow(x, y + 2, 4, '#ff4d6d', Math.floor(e.age * 3) % 2 ? 0.6 : 0.15);
      break;
    case 'netball':
      g.disc(x, y, 2, '#d8c48a', 1);
      g.line(x - 2, y - 2, x + 2, y + 2, '#8a7a5a', 1);
      g.glow(x, y, 4, c, 0.4);
      break;
    case 'vial':
      g.sprite('vial', 'v', x, y - 2, false, 1);
      g.glow(x, y, 5, c, 0.7);
      break;
    case 'flare': {
      const hang = e.mode === 'hang';
      g.disc(x, y, hang ? 2 : 1.3, '#ffffff', 1);
      g.glow(x, y, hang ? 22 : 8, c, hang ? 0.9 : 0.8);
      g.glow(x, y, 8, c2, 0.6);
      if (hang) g.line(x, y + 2, x, y + 7, '#d8d0c0', 0.6);
      break;
    }
    case 'orb': {
      g.disc(x, y, 3, c, 0.9);
      g.disc(x, y, 1.6, c2, 1);
      for (let k = 0; k < 3; k++) {
        const a = e.age * 9 + (k * TAU) / 3;
        g.px(x + Math.cos(a) * 5, y + Math.sin(a) * 3, 1, 1, c2, 0.9);
      }
      for (const arc of e.arcs || []) {
        const a = fade((fx.t - arc.t) / 0.2);
        if (a <= 0) continue;
        const mx = (x + arc.x) / 2 + R(-2, 2);
        const my = (y + arc.y) / 2 + R(-2, 2);
        g.line(x, y, mx, my, c2, a);
        g.line(mx, my, arc.x, arc.y, c, a);
        g.glow(arc.x, arc.y, 5, c, 0.6 * a);
      }
      g.glow(x, y, 12, c, 0.8);
      break;
    }
    case 'fireball': {
      for (let k = 1; k <= 4; k++) g.disc(x - ux * k * 2, y - uy * k * 2 + R(-0.5, 0.5), 2.4 - k * 0.45, k < 2 ? c2 : c, 0.7 - k * 0.12);
      g.disc(x, y, 2.6, c, 1);
      g.disc(x + ux * 0.6, y, 1.4, c2, 1);
      g.glow(x, y, 12, c, 0.85);
      if (Math.random() < 0.6) bit(fx, x - ux * 3, y + R(-1, 1), R(-8, 8), R(5, 15), 0.35, '#5a4a4a', 1, 0, 0.6);
      break;
    }
    case 'spark': {
      g.px(x, y, 1, 1, '#ffffff', 1);
      g.px(x + R(-2, 2), y + R(-2, 2), 1, 1, c, 1);
      g.line(x, y, x + R(-3, 3), y + R(-3, 3), c, 0.6);
      g.glow(x, y, 6, c, 0.75);
      break;
    }
    default:
      g.disc(x, y, 1.5, c, 1);
      g.glow(x, y, 5, c, 0.6);
  }
  if (e.mode === 'hop') {
    for (const l of e.lines) {
      const a = fade((fx.t - l.t) / 0.3);
      if (a > 0) {
        g.line(l.x0, l.y0, l.x1, l.y1, c2, a);
        g.glow(l.x1, l.y1, 5, c, 0.6 * a);
      }
    }
  }
};

/* ── zone: 장판 · 벽 ── */

function tick(e, dt) {
  e.acc += dt;
  if (e.acc < e.tick) return false;
  e.acc -= e.tick;
  return true;
}

STEP.zone = (e, fx, dt, w) => {
  const t = e.age;
  switch (e.mode) {
    case 'burn':
      if (tick(e, dt)) w.hit(e.x - e.r, e.x + e.r, e.m, fx, [st('burn', 1.5, 0, 0.03)]);
      if (Math.random() < 0.5) bit(fx, e.x + R(-e.r, e.r), 1, R(-3, 3), R(10, 25), 0.5, Math.random() < 0.5 ? fx.c : fx.c2);
      break;
    case 'wall': {
      if (!e.rise) {
        e.rise = true;
        w.hit(e.x - 5, e.x + 5, fx.mult * 0.25, fx, [UP(90)]);
        spray(fx, e.x, 2, 10, '#b8a68a', 30, 60, 0.5);
        w.shake(2);
      }
      if (t < e.life - 0.3) {
        w.wall(e.x - 3, e.x + 3);
        if (tick(e, dt)) w.hit(e.x - 7, e.x + 7, e.m, fx, [PUSH(55, e.x)]);
      }
      break;
    }
    case 'dome':
      e.x = fx.ox;
      w.pull(e.x - e.r, e.x + e.r, e.x, -110, dt);
      if (tick(e, dt)) w.hit(e.x - e.r, e.x + e.r, e.m, fx, NONE);
      break;
    case 'vines': {
      const f = Math.min(1, t / e.grow);
      const front = e.x0 + fx.dir * e.len * f;
      for (const foe of touching(w, front, 3, 3, false)) {
        if (e.hits.has(foe.id)) continue;
        e.hits.add(foe.id);
        w.hitOne(foe.id, e.m, fx, [st('root', 2.2, 0, 0, 'vine')]);
      }
      e.front = front;
      if (f >= 1 && tick(e, dt)) w.hit(Math.min(e.x0, front), Math.max(e.x0, front), e.mt, fx, NONE);
      break;
    }
    case 'cloud': {
      const l = w.foes(e.x, 60);
      if (l.length) e.x += sgn(l[0].x - e.x) * Math.min(8 * dt, Math.abs(l[0].x - e.x));
      if (tick(e, dt)) w.hit(e.x - e.r, e.x + e.r, e.m, fx, [st('poison', 2, 5, 0.04)]);
      break;
    }
    case 'blizzard':
      if (tick(e, dt)) w.hit(e.x - e.r, e.x + e.r, e.m, fx, [st('slow', 1, 0.5)]);
      if (Math.random() < 0.7) bit(fx, e.x + R(-e.r, e.r), 28, fx.dir * R(4, 10), -R(40, 60), 0.6, Math.random() < 0.5 ? '#ffffff' : fx.c2);
      break;
    case 'flare': {
      if (e.src && !e.src.done) e.x = e.src.x;
      if (e.first) {
        e.first = false;
        w.hit(e.x - e.r, e.x + e.r, fx.mult * 0.3, fx, NONE);
      }
      if (tick(e, dt)) w.hit(e.x - e.r, e.x + e.r, e.m, fx, [st('vuln', 1.1, 0.3), st('slow', 1.1, 0.3)]);
      break;
    }
    case 'geyser':
      if (e.ki < e.at.length && t >= e.at[e.ki]) {
        e.ki += 1;
        e.erupt = fx.t;
        w.hit(e.x - 10, e.x + 10, e.m, fx, [UP(120), st('burn', 2, 0, 0.04)]);
        spray(fx, e.x, 4, 14, fx.c2, 25, 140, 0.8);
        w.shake(2);
      }
      if (Math.random() < 0.25) bit(fx, e.x + R(-e.r, e.r), 1, 0, R(8, 16), 0.4, fx.c2);
      break;
    case 'storm': {
      const l = w.foes(e.x, 120);
      if (l.length) e.x += sgn(l[0].x - e.x) * Math.min(30 * dt, Math.abs(l[0].x - e.x));
      if (t > 0.35 && tick(e, dt)) {
        const bx = e.x + R(-6, 6);
        w.hit(bx - 6, bx + 6, e.m, fx, [st('stun', 0.25)]);
        e.bolts.push({ x: bx, t: fx.t, jag: [R(-2, 2), R(-2, 2), R(-2, 2), R(-2, 2)] });
        if (e.bolts.length > 4) e.bolts.shift();
      }
      break;
    }
    case 'vortex':
      if (t < e.life - 0.2) {
        w.pull(e.x - 30, e.x + 30, e.x, 42, dt);
        if (tick(e, dt)) w.hit(e.x - 10, e.x + 10, e.m, fx, NONE);
        if (Math.random() < 0.6) {
          const a = R(0, TAU);
          bit(fx, e.x + Math.cos(a) * 24, 4 + Math.abs(Math.sin(a)) * 12, -Math.cos(a) * 40, -Math.sin(a) * 8, 0.5, Math.random() < 0.5 ? fx.c : fx.c2);
        }
      } else if (!e.burst) {
        e.burst = true;
        blast(fx, w, e.x, 16, e.mb, [PUSH(90, e.x)], 'wind', 3);
      }
      break;
    case 'ring':
      if (t > 0.3 && t < e.life - 0.25) {
        w.wall(e.x - e.r - 2, e.x - e.r + 2);
        w.wall(e.x + e.r - 2, e.x + e.r + 2);
        if (tick(e, dt)) w.hit(e.x - e.r, e.x + e.r, e.m, fx, [st('burn', 1, 0, 0.04)]);
      }
      if (Math.random() < 0.8) {
        const side = Math.random() < 0.5 ? -1 : 1;
        bit(fx, e.x + side * e.r + R(-1, 1), R(0, 10), R(-2, 2), R(15, 35), 0.4, Math.random() < 0.5 ? fx.c : fx.c2);
      }
      break;
    case 'tornado': {
      const dx = fx.dir * e.sp * dt;
      const b = w.bounds();
      if (e.x + dx > b[0] + 4 && e.x + dx < b[1] - 4) {
        e.x += dx;
        w.move(e.x - 7, e.x + 7, dx);
      }
      if (tick(e, dt)) w.hit(e.x - 7, e.x + 7, e.m, fx, NONE);
      if (Math.random() < 0.5) bit(fx, e.x + R(-6, 6), R(2, 18), R(-30, 30), R(10, 30), 0.4, '#9be15d', 1, 0);
      break;
    }
    case 'stance': {
      e.x = fx.ox;
      for (const f of w.foes(e.x, e.r)) {
        if (Math.abs(f.x - e.x) > e.r) continue;
        const last = e.cool.get(f.id);
        if (last !== undefined && fx.t - last < 0.6) continue;
        e.cool.set(f.id, fx.t);
        w.hitOne(f.id, e.m, fx, [PUSH(110, e.x), st('stun', 0.3)]);
        e.shots.push({ x: f.x, y: bodyY(f), t: fx.t, side: sgn(f.x - e.x) || fx.dir });
        if (e.shots.length > 6) e.shots.shift();
      }
      break;
    }
    case 'bones': {
      const f = e.id !== null ? w.foe(e.id) : null;
      if (f) { e.x = f.x; e.y = f.y; }
      e.ang += dt * 9;
      if (tick(e, dt)) w.hit(e.x - 12, e.x + 12, e.m, fx, NONE);
      break;
    }
    default:
      break;
  }
  return t < e.life;
};

DRAW.zone = (e, fx, g) => {
  const { c, c2 } = fx;
  const t = e.age;
  const a = t < 0.2 ? t / 0.2 : t > e.life - 0.3 ? fade((t - (e.life - 0.3)) / 0.3) : 1;
  switch (e.mode) {
    case 'burn':
      g.px(e.x - e.r, 0, e.r * 2, 1, c, 0.6 * a);
      for (let k = 0; k < 5; k++) {
        const fx0 = e.x - e.r + ((k * 7 + Math.floor(t * 10)) % (e.r * 2));
        g.px(fx0, 1, 1, 2 + (k % 2), k % 2 ? c2 : c, 0.8 * a);
      }
      g.glow(e.x, 2, e.r + 4, c, 0.45 * a);
      break;
    case 'wall': {
      const rise = clamp(t / 0.25, 0, 1);
      const crumble = t > e.life - 0.3 ? fade((t - (e.life - 0.3)) / 0.3) : 1;
      const h = Math.round(16 * rise * crumble);
      for (let j = 0; j < h; j++) {
        const off = (j >> 1) % 2;
        g.px(e.x - 3, j, 7, 1, j % 2 ? '#8a7a64' : '#a8967a', 1);
        g.px(e.x - 3 + off * 3, j, 1, 1, '#5a4e40', 1);
      }
      if (h > 2) {
        g.px(e.x - 3, h, 7, 1, '#c8b89a', 1);
        for (const sx of [-4, 4]) for (let j = 2; j < h; j += 4) g.px(e.x + sx, j, 1, 1, '#e8f6ff', 0.9);
      }
      g.glow(e.x, h / 2, 10, c2, 0.3 * a);
      break;
    }
    case 'dome': {
      const x = e.x;
      g.ring(x, 0, e.r, 15, c, 0.75 * a, 0, Math.PI);
      g.ring(x, 0, e.r - 1, 14, c2, 0.35 * a, 0, Math.PI);
      for (let yy = 0; yy < 14; yy += 2) {
        const hw = e.r * Math.sqrt(1 - (yy / 15) ** 2);
        g.px(x - hw, yy, hw * 2, 1, c, 0.08 * a);
      }
      for (let k = 0; k < 5; k++) {
        const ang = 0.35 + k * 0.6 + t;
        g.px(x + Math.cos(ang) * (e.r - 4), Math.abs(Math.sin(ang)) * 11, 1, 3, c2, 0.5 * a);
        g.px(x + Math.cos(ang) * (e.r - 4) - 1, Math.abs(Math.sin(ang)) * 11 + 1, 3, 1, c2, 0.5 * a);
      }
      g.glow(x, 8, 24, c, 0.4 * a);
      break;
    }
    case 'vines': {
      const front = e.front ?? e.x0;
      const lo = Math.min(e.x0, front);
      const hi = Math.max(e.x0, front);
      for (let xx = lo; xx <= hi; xx += 1) {
        const vy = 1 + Math.sin(xx * 0.7 + t * 4) * 1.2;
        g.px(xx, vy, 1, 1, c, a);
        if (Math.round(xx) % 5 === 0) { g.px(xx, vy + 1, 1, 2, c2, a); g.px(xx + 1, vy + 2, 1, 1, '#7ad65d', a); }
        if (Math.round(xx) % 7 === 3) g.px(xx, 0, 1, 4 + Math.round(Math.sin(t * 6 + xx) * 1.5), '#2e8b57', a);
      }
      g.glow(front, 3, 8, c, 0.6 * a);
      g.glow((lo + hi) / 2, 2, 14, c, 0.25 * a);
      break;
    }
    case 'cloud': {
      for (let k = 0; k < 6; k++) {
        const dx = (k - 2.5) * 5 + Math.sin(t * 2 + k) * 2;
        const yy = 4 + Math.sin(t * 3 + k * 1.3) * 1.5 + (k % 2) * 2;
        g.disc(e.x + dx, yy, 3.5 + (k % 3), c, 0.32 * a);
        g.disc(e.x + dx, yy + 1, 1.5, c2, 0.2 * a);
      }
      for (let k = 0; k < 3; k++) g.px(e.x + ((k * 9 + t * 20) % 24) - 12, 1 + ((t * 10 + k * 3) % 8), 1, 1, '#e0ffb0', 0.8 * a);
      g.glow(e.x, 4, 18, c, 0.35 * a);
      break;
    }
    case 'blizzard': {
      for (let k = 0; k < 7; k++) g.disc(e.x + (k - 3) * 5, 28 + Math.sin(t * 2 + k) * 1.5, 3.5 + (k % 2), '#6a7890', 0.75 * a);
      for (let k = 0; k < 7; k++) g.disc(e.x + (k - 3) * 5 + 1, 29.5, 2.5, '#9aa8c0', 0.6 * a);
      for (let k = 0; k < 10; k++) {
        const sx = e.x - e.r + ((k * 11 + t * 30) % (e.r * 2));
        const sy = 26 - ((t * 60 + k * 13) % 26);
        g.line(sx, sy, sx - fx.dir, sy + 2, k % 2 ? '#ffffff' : c2, 0.9 * a);
      }
      g.px(e.x - e.r, 0, e.r * 2, 1, '#eaf6ff', 0.6 * a);
      g.glow(e.x, 14, 20, c2, 0.3 * a);
      break;
    }
    case 'flare': {
      const fy = e.src ? e.src.y : 26;
      for (let yy = 0; yy < fy; yy += 2) {
        const hw = (e.r * yy) / fy;
        g.px(e.x - (e.r - hw), fy - yy - 1, (e.r - hw) * 2, 1, c, 0.06 * a);
      }
      g.px(e.x - e.r, 0, e.r * 2, 1, c, 0.5 * a);
      g.glow(e.x, 2, e.r + 4, c, 0.4 * a);
      break;
    }
    case 'geyser': {
      g.ring(e.x, 0.5, e.r, 2, c, 0.9 * a);
      g.px(e.x - e.r + 1, 0, e.r * 2 - 2, 1, c2, 0.85 * a);
      for (let k = 0; k < 3; k++) g.disc(e.x - 8 + k * 8 + Math.sin(t * 5 + k) * 2, 1, 1 + ((t * 3 + k) % 1), c2, 0.8 * a);
      if (e.erupt && fx.t - e.erupt < 0.5) {
        const u = (fx.t - e.erupt) / 0.5;
        const h = 22 * Math.sin(Math.min(1, u * 2) * (Math.PI / 2)) * fade(u - 0.5);
        g.px(e.x - 3, 0, 7, h, c, 0.95);
        g.px(e.x - 1, 0, 3, h + 2, c2, 1);
        g.glow(e.x, h / 2, 14, c, 0.8 * fade(u));
      }
      g.glow(e.x, 2, e.r + 4, c, 0.45 * a);
      break;
    }
    case 'storm': {
      for (let k = 0; k < 5; k++) g.disc(e.x + (k - 2) * 5, 31 + Math.sin(t * 3 + k) * 1.2, 4 - Math.abs(k - 2) * 0.5, '#4a4f66', 0.85 * a);
      for (let k = 0; k < 4; k++) g.disc(e.x + (k - 1.5) * 5, 29, 2.5, '#6a7090', 0.7 * a);
      for (const b of e.bolts) {
        const u = (fx.t - b.t) / 0.25;
        if (u > 1) continue;
        let px0 = e.x;
        let py0 = 28;
        for (let k = 1; k <= 4; k++) {
          const nx = k === 4 ? b.x : lerp(e.x, b.x, k / 4) + b.jag[k - 1];
          const ny = 28 - 7 * k;
          g.line(px0, py0, nx, ny, '#ffffff', fade(u));
          g.line(px0 + 1, py0, nx + 1, ny, c, fade(u) * 0.8);
          px0 = nx;
          py0 = ny;
        }
        g.glow(b.x, 2, 12, c, 0.8 * fade(u));
      }
      g.glow(e.x, 30, 14, c, 0.2 * a);
      break;
    }
    case 'vortex': {
      for (let arm = 0; arm < 3; arm++) {
        for (let k = 0; k < 14; k++) {
          const ang = t * 8 + arm * (TAU / 3) + k * 0.35;
          const r = 3 + k * 1.8;
          g.px(e.x + Math.cos(ang) * r, 8 + Math.sin(ang) * r * 0.35, k < 4 ? 2 : 1, 1, k % 3 ? c : c2, a * (1 - k / 16));
        }
      }
      g.disc(e.x, 8, 2, '#1a1a2e', 0.8 * a);
      g.glow(e.x, 8, 20, c, 0.5 * a);
      break;
    }
    case 'ring': {
      const rise = clamp((t - 0.05) / 0.3, 0, 1);
      for (const side of [-1, 1]) {
        const wx = e.x + side * e.r;
        const h = Math.round(14 * rise * a + Math.sin(t * 20 + side) * 1.5);
        g.px(wx - 1, 0, 3, h, c, 0.9);
        g.px(wx, 0, 1, h + 2, c2, 1);
        g.glow(wx, h / 2, 9, c, 0.6 * a);
      }
      g.ring(e.x, 0.5, e.r, 2.5, c, 0.8 * a, 0, Math.PI);
      g.px(e.x - e.r, 0, e.r * 2, 1, c, 0.5 * a);
      g.glow(e.x, 3, e.r, c, 0.3 * a);
      break;
    }
    case 'tornado': {
      for (let k = 0; k < 9; k++) {
        const yy = k * 2.2;
        const r = 2 + k * 0.9;
        const ang = t * 14 + k * 0.7;
        g.ring(e.x + Math.sin(t * 6 + k * 0.4) * 1.2, yy + 1, r, 1, k % 2 ? c : c2, 0.55 * a, ang, ang + 4);
      }
      g.glow(e.x, 9, 14, c, 0.45 * a);
      break;
    }
    case 'stance': {
      const x = e.x;
      for (let k = 0; k < 12; k++) {
        const ang = (k / 12) * TAU + t * 1.5;
        g.px(x + Math.cos(ang) * e.r, 9 + Math.sin(ang) * 4, 1, 1, k % 3 ? c : c2, 0.6 * a);
      }
      for (const s of e.shots) {
        const u = (fx.t - s.t) / 0.2;
        if (u > 1) continue;
        g.line(x + s.side * 6, fx.hand, s.x, s.y, c2, fade(u));
        g.glow(s.x, s.y, 6, c, 0.8 * fade(u));
        g.glow(x + s.side * 7, fx.hand, 4, '#fff3a8', 0.9 * fade(u));
      }
      g.glow(x, 9, 10, c, 0.25 * a);
      break;
    }
    case 'netv': {
      const u = clamp(t / 0.2, 0, 1);
      const r = e.r * u;
      for (let k = -3; k <= 3; k++) {
        g.line(e.x + (k * r) / 3 - 3, 0, e.x + (k * r) / 3 + 3, 7, '#d8c48a', 0.7 * a);
        g.line(e.x + (k * r) / 3 + 3, 0, e.x + (k * r) / 3 - 3, 7, '#d8c48a', 0.7 * a);
      }
      g.ring(e.x, 0, r, 8, '#b8a46a', 0.8 * a, 0, Math.PI);
      g.glow(e.x, 3, 10, c, 0.25 * a);
      break;
    }
    case 'heat': {
      const x = fx.ox + fx.dir * 7;
      g.glow(x, fx.hand, 6 + Math.sin(t * 12) * 1.5, c, 0.7 * a);
      if (Math.floor(t * 12) % 3 === 0) g.px(x + R(-1, 1), fx.hand + R(1, 4), 1, 1, c2, 0.9 * a);
      break;
    }
    case 'bones': {
      for (let k = 0; k < 8; k++) {
        const ang = e.ang + (k * TAU) / 8;
        const bx = e.x + Math.cos(ang) * 10;
        const by = e.y + 7 + Math.sin(ang) * 4 + Math.sin(t * 5 + k) * 2;
        g.line(bx - 1, by, bx + 1, by + (k % 2 ? 1 : -1), '#e8e0d0', a);
        g.px(bx, by, 1, 1, '#ffffff', a);
      }
      g.glow(e.x, e.y + 7, 14, c, 0.35 * a);
      break;
    }
    default:
      break;
  }
};

/* ── pet: 소환수 ── */

STEP.pet = (e, fx, dt, w) => {
  const t = e.age;
  e.cd -= dt;
  switch (e.mode) {
    case 'guard': {
      const ahead = w.foes(e.x, 9).find((f) => (f.x - e.x) * e.face > -2 && Math.abs(f.x - e.x) < 9);
      if (ahead && e.cd <= 0) {
        e.cd = 0.45;
        e.act = fx.t;
        w.hit(Math.min(e.x, e.x + e.face * 11), Math.max(e.x, e.x + e.face * 11), e.m, fx, [PUSH(45, e.x)]);
      } else if (!ahead && t > 0.25) {
        e.x += e.face * 22 * dt;
      }
      break;
    }
    case 'wolf': {
      if (e.jump > 0) {
        e.jump -= dt;
        e.x += e.vx * dt;
        e.y = Math.max(0, 9 * hump(1 - e.jump / 0.25));
        if (e.jump <= 0) {
          e.y = 0;
          if (e.id !== null && w.foe(e.id)) {
            w.hitOne(e.id, e.m, fx, [st('bleed', 2, 0, 0.03)]);
            e.bite = fx.t;
            spray(fx, e.x + e.face * 3, 5, 4, '#ff4d6d', 20, 30, 0.3);
          }
        }
        break;
      }
      const l = w.foes(e.x, 120);
      const f = l.length ? l[0] : null;
      if (!f) { e.x += e.face * 30 * dt; break; }
      e.face = sgn(f.x - e.x) || e.face;
      const dist = Math.abs(f.x - e.x);
      if (dist < 12 && e.cd <= 0) {
        e.cd = 0.6;
        e.jump = 0.25;
        e.id = f.id;
        e.vx = (f.x - e.face * 3 - e.x) / 0.25;
      } else if (dist >= 6) {
        e.x += e.face * 70 * dt;
      }
      break;
    }
    case 'hawk': {
      const nd = e.ki < e.dives.length ? e.dives[e.ki] : 99;
      if (t >= nd - 0.18 && t < nd + 0.25) {
        if (!e.tgt) {
          const l = w.foes(e.x, 160);
          e.tgt = l.length ? { id: l[0].id, x: l[0].x, y: bodyY(l[0]) } : { id: null, x: e.cx, y: 4 };
          e.sx = e.x;
          e.sy = e.y;
        }
        const f = e.tgt.id !== null ? w.foe(e.tgt.id) : null;
        if (f) { e.tgt.x = f.x; e.tgt.y = bodyY(f); }
        if (t < nd) {
          const u = (t - (nd - 0.18)) / 0.18;
          e.x = lerp(e.sx, e.tgt.x, u);
          e.y = lerp(e.sy, e.tgt.y + 2, u * u);
          e.diving = true;
        } else {
          if (!e.struck) {
            e.struck = true;
            if (e.tgt.id !== null) w.hitOne(e.tgt.id, e.m, fx, [st('stun', 0.3)]);
            else w.hit(e.tgt.x - 4, e.tgt.x + 4, e.m, fx, NONE);
            spray(fx, e.x, e.y, 5, '#e0c08a', 25, 30, 0.4, 60);
          }
          const u = (t - nd) / 0.25;
          e.y = lerp(e.tgt.y + 2, 30, u);
          e.diving = false;
        }
        if (t >= nd + 0.24) { e.ki += 1; e.tgt = null; e.struck = false; }
      } else {
        const cx = e.tgt ? e.tgt.x : e.cx;
        e.x += (cx + Math.cos(t * 3) * 14 - e.x) * Math.min(1, dt * 3);
        e.y += (30 + Math.sin(t * 4) * 2 - e.y) * Math.min(1, dt * 3);
        e.face = Math.sin(t * 3) < 0 ? 1 : -1;
      }
      if (t > e.life - 0.4) { e.y += 50 * dt; e.x += fx.dir * 40 * dt; }
      break;
    }
    case 'fox': {
      e.ang += dt * 2.2;
      e.x = fx.ox + Math.cos(e.ang) * 12;
      e.y = 13 + Math.sin(e.ang * 2) * 3;
      e.face = -Math.sin(e.ang) >= 0 ? 1 : -1;
      if (e.cd <= 0 && t > 0.3) {
        const l = w.foes(e.x, 75);
        if (l.length) {
          e.cd = 0.5;
          const f = l[0];
          shot(fx, 'home', 0, { x: e.x, y: e.y + 2, vx: sgn(f.x - e.x) * 60, vy: 40, sp: 120, turn: 9, delay: 0, id: f.id, life: 1.5, look: 'spiritbolt', hit: 'first', m: e.m, r: 3 });
        }
      }
      break;
    }
    case 'turret': {
      // 떨어져서 착지
      if (e.y > 0) { e.vy -= 300 * dt; e.y = Math.max(0, e.y + e.vy * dt); if (e.y === 0) spray(fx, e.x, 1, 5, '#b8a68a', 20, 20, 0.3); break; }
      const l = w.foes(e.x, 75);
      if (l.length) e.face = sgn(l[0].x - e.x) || e.face;
      if (e.cd <= 0 && l.length && t < e.life - 0.2) {
        e.cd = 0.45;
        e.fire = fx.t;
        const v = aimAt(e.x + e.face * 5, 4, l[0], 260, e.x + e.face * 30, e.face);
        shot(fx, 'line', 0, { x: e.x + e.face * 5, y: 4, vx: v.vx, vy: v.vy, life: 0.45, look: 'bullet', hit: 'first', m: e.m });
      }
      break;
    }
    case 'coil': {
      if (e.cd <= 0 && t > 0.3 && t < e.life - 0.2) {
        e.cd = 0.6;
        e.zapT = fx.t;
        e.arcs = [];
        for (const f of w.foes(e.x, 40).slice(0, 3)) {
          if (Math.abs(f.x - e.x) > 40) continue;
          w.hitOne(f.id, e.m, fx, [st('stun', 0.2)]);
          e.arcs.push({ x: f.x, y: bodyY(f), jag: [R(-3, 3), R(-3, 3), R(-3, 3)] });
        }
      }
      break;
    }
    case 'mech': {
      if (!e.landed) {
        e.y = Math.max(0, e.y - 200 * dt);
        if (e.y <= 0) {
          e.landed = fx.t;
          blast(fx, w, e.x, 14, e.mi, [UP(100)], 'smoke', 5);
        }
        break;
      }
      if (t > e.life - 0.45) { e.y += 80 * dt; break; }
      const l = w.foes(e.x, 90);
      const f = l.length ? l[0] : null;
      if (f) {
        e.face = sgn(f.x - e.x) || e.face;
        if (Math.abs(f.x - e.x) > 11) { e.x += e.face * 14 * dt; e.walk = true; } else e.walk = false;
        if (Math.abs(f.x - e.x) <= 13 && e.cd <= 0 && fx.t - e.landed > 0.3) {
          e.cd = 0.7;
          e.punch = fx.t;
          w.hit(Math.min(e.x, e.x + e.face * 14), Math.max(e.x, e.x + e.face * 14), e.m, fx, [PUSH(80, e.x)]);
          w.shake(2);
          spray(fx, e.x + e.face * 9, 9, 4, '#ffe066', 30, 30, 0.3);
        }
      } else e.walk = false;
      break;
    }
    case 'drone': {
      let f = e.id !== null ? w.foe(e.id) : null;
      if (!f) {
        const l = w.foes(e.x, 120);
        f = l.length ? l[0] : null;
        e.id = f ? f.id : null;
      }
      const gx = (f ? f.x : fx.tx) + e.off;
      e.x += (gx - e.x) * Math.min(1, dt * 4);
      e.y += (24 + Math.sin(t * 5 + e.off) * 1.5 - e.y) * Math.min(1, dt * 4);
      if (t > e.life - 0.35) e.y += 60 * dt;
      if (e.cd <= 0 && f && t > 0.35 && t < e.life - 0.35 && Math.abs(f.x - e.x) < 8) {
        e.cd = 0.7;
        e.laser = fx.t;
        e.lx = f.x;
        w.hitOne(f.id, e.m, fx, NONE);
      }
      break;
    }
    case 'phoenix': {
      e.x += e.face * 95 * dt;
      e.y = 16 + Math.sin(t * 7) * 4;
      for (const f of touching(w, e.x, e.y, 6, false)) {
        if (e.hits.has(f.id)) continue;
        e.hits.add(f.id);
        w.hitOne(f.id, e.m, fx, [st('burn', 3, 0, 0.05)]);
        spray(fx, f.x, bodyY(f), 5, fx.c, 25, 40, 0.4);
      }
      bit(fx, e.x - e.face * 5, e.y, R(-6, 6), -R(10, 30), 0.6, Math.random() < 0.5 ? fx.c : fx.c2, 1, 40);
      const b = w.bounds();
      if (e.x < b[0] - 20 || e.x > b[1] + 20) return false;
      break;
    }
    case 'skel': {
      if (t < 0.45) break;
      const l = w.foes(e.x, 90);
      const f = l.length ? l[0] : null;
      if (f) {
        e.face = sgn(f.x - e.x) || e.face;
        if (Math.abs(f.x - e.x) > 8) { e.x += e.face * 16 * dt; e.walk = true; } else e.walk = false;
        if (Math.abs(f.x - e.x) <= 10 && e.cd <= 0) {
          e.cd = 0.6;
          e.slash = fx.t;
          w.hit(Math.min(e.x, e.x + e.face * 10), Math.max(e.x, e.x + e.face * 10), e.m, fx, NONE);
        }
      } else e.walk = false;
      break;
    }
    case 'snowman': {
      if (t < e.life - 0.1) {
        w.taunt(e.x);
        w.wall(e.x - 3, e.x + 3);
      } else if (!e.boom) {
        e.boom = true;
        blast(fx, w, e.x, 16, e.m, [st('freeze', 1.2)], 'frost', 3);
        spray(fx, e.x, 6, 14, '#ffffff', 50, 70, 0.6);
      }
      break;
    }
    case 'clone': {
      while (e.ki < e.shots.length && t >= e.shots[e.ki]) {
        const l = w.foes(e.x, 90);
        const f = l.length ? l[e.ki % l.length] : null;
        const v = aimAt(e.x + e.face * 6, e.y + 11, f, 190, fx.tx, e.face);
        shot(fx, 'line', 0, { x: e.x + e.face * 6, y: e.y + 11, vx: v.vx, vy: v.vy, life: v.t + 0.25, look: 'shadowarrow', hit: 'first', m: e.m });
        e.ki += 1;
        e.shotT = fx.t;
      }
      break;
    }
    default:
      break;
  }
  return t < e.life;
};

DRAW.pet = (e, fx, g) => {
  const t = e.age;
  const a = t < 0.2 ? t / 0.2 : t > e.life - 0.25 ? fade((t - (e.life - 0.25)) / 0.25) : 1;
  const flip = e.face < 0;
  const { c, c2 } = fx;
  switch (e.mode) {
    case 'guard': {
      const thrust = e.act && fx.t - e.act < 0.2;
      g.sprite('guard', thrust ? 'thrust' : Math.floor(t * 8) % 2 ? 'walk0' : 'walk1', e.x, 0, flip, 0.9 * a);
      g.glow(e.x, 8, 10, c2, 0.35 * a);
      if (thrust) g.glow(e.x + e.face * 10, 8, 6, c, 0.8);
      if (t < 0.3) g.ring(e.x, 1, 3 + 12 * t, 1 + 3 * t, c, fade(t / 0.3));
      break;
    }
    case 'wolf': {
      const frame = e.jump > 0 ? 'leap' : e.bite && fx.t - e.bite < 0.15 ? 'bite' : Math.floor(t * 12) % 2 ? 'run0' : 'run1';
      g.sprite('wolf', frame, e.x, e.y, flip, a);
      g.glow(e.x, e.y + 4, 8, c, 0.3 * a);
      break;
    }
    case 'hawk':
      g.sprite('hawk', e.diving ? 'dive' : Math.floor(t * 10) % 2 ? 'up' : 'down', e.x, e.y, flip, a);
      g.glow(e.x, e.y + 3, 8, c, 0.4 * a);
      break;
    case 'fox':
      g.sprite('fox', Math.floor(t * 8) % 2 ? 'f0' : 'f1', e.x, e.y - 4, flip, 0.95 * a);
      g.glow(e.x, e.y, 11, c, 0.7 * a);
      if (Math.random() < 0.5) g.px(e.x - e.face * 6 + R(-1, 1), e.y + R(-2, 2), 1, 1, c2, 0.8 * a);
      break;
    case 'turret': {
      const firing = e.fire > 0 && fx.t - e.fire < 0.08;
      g.sprite('turret', firing ? 'fire' : 'idle', e.x, e.y, flip, a);
      if (firing) g.glow(e.x + e.face * 6, 4, 5, '#fff3a8', 0.9);
      g.glow(e.x, 5, 6, c2, 0.3 * a);
      break;
    }
    case 'coil': {
      g.sprite('coil', Math.floor(t * 10) % 2 ? 'c0' : 'c1', e.x, 0, false, a);
      g.glow(e.x, 14, 6 + Math.sin(t * 20) * 1.5, c, 0.7 * a);
      if (e.zapT > 0 && fx.t - e.zapT < 0.18) {
        const u = fade((fx.t - e.zapT) / 0.18);
        for (const arc of e.arcs) {
          let px0 = e.x;
          let py0 = 14;
          for (let k = 1; k <= 3; k++) {
            const nx = lerp(e.x, arc.x, k / 3) + (k < 3 ? arc.jag[k - 1] : 0);
            const ny = lerp(14, arc.y, k / 3) + (k < 3 ? arc.jag[(k + 1) % 3] : 0);
            g.line(px0, py0, nx, ny, '#ffffff', u);
            g.line(px0, py0 + 1, nx, ny + 1, c, u * 0.7);
            px0 = nx;
            py0 = ny;
          }
          g.glow(arc.x, arc.y, 6, c, 0.8 * u);
        }
      }
      break;
    }
    case 'mech': {
      const punching = e.punch > 0 && fx.t - e.punch < 0.2;
      g.sprite('mech', punching ? 'punch' : e.walk && Math.floor(t * 6) % 2 ? 'walk' : 'idle', e.x, e.y, flip, a);
      if (!e.landed || t > e.life - 0.45) {
        g.px(e.x - 3, e.y - 4, 2, 4, '#ff9f43', 0.9);
        g.px(e.x + 1, e.y - 4, 2, 4, '#ff9f43', 0.9);
        g.glow(e.x, e.y - 2, 9, '#ff9f43', 0.8);
      }
      g.glow(e.x + e.face * 2, e.y + 15, 5, c2, 0.6 * a);
      break;
    }
    case 'drone': {
      g.sprite('drone', Math.floor(t * 16) % 2 ? 'd0' : 'd1', e.x, e.y, flip, a);
      g.glow(e.x, e.y + 1, 5, c, 0.4 * a);
      if (e.laser > 0 && fx.t - e.laser < 0.15) {
        const u = fade((fx.t - e.laser) / 0.15);
        g.px(e.lx, 0, 1, e.y, c2, u);
        g.glow(e.lx, 1, 6, c2, 0.9 * u);
        g.glow(e.x, e.y, 4, c2, 0.9 * u);
      }
      break;
    }
    case 'phoenix':
      g.sprite('phoenix', Math.floor(t * 9) % 2 ? 'up' : 'down', e.x, e.y - 4, flip, a);
      g.glow(e.x, e.y, 16, c, 0.8 * a);
      g.glow(e.x - e.face * 6, e.y, 10, c2, 0.5 * a);
      break;
    case 'skel': {
      const rise = clamp(t / 0.45, 0, 1);
      const slashing = e.slash > 0 && fx.t - e.slash < 0.2;
      g.sprite('skel', slashing ? 'slash' : e.walk && Math.floor(t * 6) % 2 ? 'walk0' : 'walk1', e.x, -14 * (1 - rise), flip, a);
      if (rise < 1) { g.px(e.x - 5, 0, 10, 1, '#5a4a3a', 0.9); g.glow(e.x, 1, 8, c2, 0.6); }
      g.glow(e.x + e.face, 12 - 14 * (1 - rise), 3, c2, 0.8 * a);
      break;
    }
    case 'snowman': {
      const wob = Math.sin(t * 9) * (t > e.life - 0.6 ? 1 : 0);
      g.sprite('snowman', 'idle', e.x + wob, 0, flip, a);
      g.glow(e.x, 7, 12, c, 0.35 * a);
      if (t < 0.25) spray(fx, e.x, 4, 2, '#ffffff', 20, 30, 0.4);
      break;
    }
    case 'clone': {
      const shooting = e.shotT && fx.t - e.shotT < 0.15;
      const pose = shooting ? 'atk1' : 'idle0';
      // 보랏빛 테두리 + 비치는 용사 모습 + 그림자 색 덧칠: 얼굴 · 무기가 보이는 분신
      for (const [ox, oy] of [[-1, 0], [1, 0], [0, 1]]) g.hero(e.x + ox, e.y + oy, flip, c2, 0.3 * a, pose);
      g.hero(e.x, e.y, flip, null, 0.75 * a, pose);
      g.hero(e.x, e.y, flip, '#3a2470', 0.5 * a, pose);
      g.glow(e.x, e.y + 10, 6, c, 0.2 * a);
      if (t < 0.25) for (let k = 0; k < 3; k++) g.px(e.x + R(-6, 6), e.y + R(0, 20), 1, 1, c, 0.8);
      break;
    }
    default:
      break;
  }
};

/* ── beam: 광선 ── */

STEP.beam = (e, fx, dt, w) => {
  const t = e.age;
  const d = fx.dir;
  switch (e.mode) {
    case 'sight':
      break;
    case 'sweep': {
      const u = clamp(t / 0.8, 0, 1);
      const nx = fx.ox + d * lerp(8, fx.reach, u);
      const lo = Math.min(e.ex, nx);
      const hi = Math.max(e.ex, nx);
      for (const f of w.foes((lo + hi) / 2, (hi - lo) / 2 + 8)) {
        if (e.hits.has(f.id) || f.x < lo - 4 || f.x > hi + 4) continue;
        e.hits.add(f.id);
        w.hitOne(f.id, e.m, fx, [st('burn', 2, 0, 0.05)]);
      }
      e.ex = nx;
      if (u < 1) bit(fx, nx, 0, R(-10, 10), R(10, 30), 0.35, Math.random() < 0.5 ? fx.c : '#ffe066', 1, 120);
      break;
    }
    case 'flame': {
      e.acc += dt;
      if (e.acc >= 0.25 && t < e.life - 0.05) {
        e.acc -= 0.25;
        w.hit(Math.min(fx.ox, fx.ox + d * 32), Math.max(fx.ox, fx.ox + d * 32), e.m, fx, [st('burn', 2, 0, 0.03)]);
      }
      for (let k = 0; k < 3; k++) {
        const sp = R(70, 110);
        const ang = R(-0.25, 0.25);
        bit(fx, fx.ox + d * 7, fx.hand, d * Math.cos(ang) * sp, Math.sin(ang) * sp, R(0.22, 0.32), Math.random() < 0.5 ? fx.c : fx.c2, Math.random() < 0.3 ? 2 : 1, -20);
      }
      break;
    }
    case 'vent':
      if (!e.hit) {
        e.hit = true;
        w.hit(Math.min(fx.ox, fx.ox + d * e.len), Math.max(fx.ox, fx.ox + d * e.len), e.m, fx, [st('burn', 2, 0, 0.04), PUSH(40, fx.ox)]);
        for (let k = 0; k < 14; k++) bit(fx, fx.ox + d * 7, fx.hand, d * R(60, 140), R(-30, 30), R(0.2, 0.35), Math.random() < 0.5 ? fx.c : fx.c2, 1, 0);
      }
      break;
    case 'rail':
      if (!e.fired && t >= 0.45) {
        e.fired = true;
        e.x0 = fx.ox + d * 7;
        e.x1 = d > 0 ? w.bounds()[1] + 10 : w.bounds()[0] - 10;
        w.hit(Math.min(e.x0, e.x1), Math.max(e.x0, e.x1), e.m * 0.5, fx, NONE);
        w.shake(4);
      }
      if (e.fired && !e.blown && t >= 0.95) {
        e.blown = true;
        w.hit(Math.min(e.x0, e.x1), Math.max(e.x0, e.x1), e.m * 0.5, fx, [UP(60)]);
        w.shake(3);
        for (let xx = e.x0; (xx - e.x1) * d < 0; xx += d * 12) boom(fx, 'plasma', xx + R(-2, 2), fx.hand + R(-2, 2), 7, 0.35);
      }
      if (!e.fired) {
        const a = R(0, TAU);
        bit(fx, fx.ox + d * 8 + Math.cos(a) * 10, fx.hand + Math.sin(a) * 8, -Math.cos(a) * 40, -Math.sin(a) * 30, 0.25, fx.c2);
      }
      break;
    case 'drain': {
      e.acc += dt;
      e.pts = [];
      for (const id of e.ids) {
        const f = w.foe(id);
        if (f) e.pts.push([f.x, bodyY(f)]);
      }
      if (e.acc >= 0.25) {
        e.acc -= 0.25;
        for (const id of e.ids) if (w.foe(id)) { w.hitOne(id, e.m, fx, NONE); w.heal(0.005); }
      }
      for (const p of e.pts) if (Math.random() < 0.5) bit(fx, p[0], p[1], (fx.ox - p[0]) * 1.8, (fx.hand - p[1]) * 1.8, 0.5, fx.c, 1, 0);
      break;
    }
    case 'prism':
      if (!e.done2) {
        e.done2 = true;
        for (const s of e.segs) {
          if (s.id !== null) w.hitOne(s.id, e.m, fx, NONE);
          else w.hit(s.x1 - 4, s.x1 + 4, e.m * 0.5, fx, NONE);
        }
      }
      break;
    case 'zap': {
      const gap = 0.07;
      while (e.n < 5 && t >= e.n * gap) {
        const from = e.hops.length ? e.hops[e.hops.length - 1] : { x: e.px, y: e.py, id: null };
        const next = w.foes(from.x, e.n === 0 ? fx.reach + 6 : 36).find((f) => !e.hits.has(f.id));
        let node;
        if (next) {
          e.hits.add(next.id);
          w.hitOne(next.id, e.m * (1 - 0.1 * e.n), fx, [st('stun', 0.2)]);
          node = { x: next.x, y: bodyY(next), id: next.id };
        } else if (fx.boss && e.hops.length) {
          const b = e.hops[0];
          node = { x: b.x + R(-4, 4), y: b.y + R(-5, 5), id: null };
          if (e.n < 3) w.hit(b.x - 4, b.x + 4, e.m * 0.5, fx, NONE);
        } else break;
        node.t = fx.t;
        node.jag = [R(-3, 3), R(-3, 3), R(-3, 3)];
        e.hops.push(node);
        e.n += 1;
      }
      if (e.n === 0 && t > 0.05) e.n = 5;
      break;
    }
    default:
      break;
  }
  return t < e.life;
};

DRAW.beam = (e, fx, g) => {
  const t = e.age;
  const d = fx.dir;
  const { c, c2 } = fx;
  const hx = fx.ox + d * 7;
  switch (e.mode) {
    case 'sight': {
      const flick = Math.floor(t * 30) % 2 ? 0.9 : 0.5;
      g.line(hx, fx.hand, hx + d * fx.reach, fx.hand, c2, 0.45 * flick);
      g.glow(hx + d * fx.reach, fx.hand, 4, c2, 0.6 * flick);
      g.glow(hx, fx.hand, 4, c2, 0.5);
      break;
    }
    case 'sweep': {
      const ex = e.ex;
      const a = t > 0.8 ? fade((t - 0.8) / 0.15) : 1;
      g.line(fx.ox + d * 2, 17, ex, 0, c, a);
      g.line(fx.ox + d * 2, 16, ex, 0, c2, a * 0.7);
      g.px(Math.min(fx.ox + d * 8, ex), 0, Math.abs(ex - fx.ox - d * 8), 1, '#ff9f43', 0.5 * a);
      g.glow(ex, 1, 9, c, 0.9 * a);
      g.glow(fx.ox + d * 2, 17, 4, c, 0.9 * a);
      break;
    }
    case 'flame': {
      const a = t > e.life - 0.2 ? fade((t - (e.life - 0.2)) / 0.2) : 1;
      for (let k = 0; k < 6; k++) g.glow(hx + d * (4 + k * 5), fx.hand + R(-1, 1), 5 + k, k % 2 ? c2 : c, 0.35 * a);
      break;
    }
    case 'vent': {
      const u = t / e.life;
      for (let k = 0; k < 5; k++) g.glow(hx + d * (k * e.len) / 5, fx.hand, 5 + k * 1.5, k % 2 ? c2 : c, 0.6 * fade(u));
      break;
    }
    case 'rail': {
      if (!e.fired) {
        const u = t / 0.45;
        g.glow(hx, fx.hand, 4 + 8 * u, c2, 0.5 + 0.4 * u);
        g.ring(hx, fx.hand, 10 * (1 - u) + 2, 8 * (1 - u) + 2, c, 0.6);
      } else if (t < 0.75) {
        const u = (t - 0.45) / 0.3;
        const a = fade(u);
        for (let dy = -2; dy <= 2; dy++) g.line(e.x0, fx.hand + dy, e.x1, fx.hand + dy, Math.abs(dy) < 1 ? '#ffffff' : c, a * (Math.abs(dy) > 1 ? 0.4 : 0.95));
        for (let xx = e.x0; (xx - e.x1) * d < 0; xx += d * 16) g.glow(xx, fx.hand, 8, c, 0.5 * a);
      } else if (!e.blown || t < 1.0) {
        g.line(e.x0, fx.hand, e.x1, fx.hand, c, 0.3);
      }
      break;
    }
    case 'drain': {
      for (const p of e.pts || []) {
        const n = 10;
        for (let k = 0; k <= n; k++) {
          const u = k / n;
          const xx = lerp(hx, p[0], u);
          const yy = lerp(fx.hand, p[1], u) + Math.sin(u * 9 + t * 14) * 1.5;
          g.px(xx, yy, 1, 1, k % 2 ? c : c2, 0.85);
        }
        g.glow(p[0], p[1], 7, c, 0.6);
      }
      g.glow(hx, fx.hand, 7, c2, 0.7);
      break;
    }
    case 'prism': {
      const a = fade(t / e.life);
      g.disc(e.x, e.y, 2.5 * a + 1, '#ffffff', a);
      for (const s of e.segs) {
        g.line(e.x, e.y, s.x1, s.y1, s.c, a);
        g.line(e.x, e.y + 1, s.x1, s.y1 + 1, '#ffffff', a * 0.5);
        g.glow(s.x1, s.y1, 6, s.c, 0.8 * a);
      }
      g.glow(e.x, e.y, 12, c, 0.9 * a);
      break;
    }
    case 'zap': {
      let prev = { x: hx, y: fx.hand };
      for (const n of e.hops) {
        const u = (fx.t - n.t) / 0.35;
        if (u <= 1) {
          const pts = [prev];
          for (let k = 1; k <= 3; k++) pts.push({ x: lerp(prev.x, n.x, k / 4), y: lerp(prev.y, n.y, k / 4) + n.jag[k - 1] * (Math.floor(fx.t * 30) % 2 ? 1 : -1) });
          pts.push(n);
          for (let k = 1; k < pts.length; k++) {
            g.line(pts[k - 1].x, pts[k - 1].y + 1, pts[k].x, pts[k].y + 1, c, fade(u) * 0.7);
            g.line(pts[k - 1].x, pts[k - 1].y, pts[k].x, pts[k].y, '#ffffff', fade(u));
          }
          g.glow(n.x, n.y, 8, c, 0.8 * fade(u));
        }
        prev = n;
      }
      g.glow(hx, fx.hand, 6, c, 0.6 * fade(t / e.life));
      break;
    }
    default:
      break;
  }
};

/* ── wave: 퍼지는 파동 ── */

STEP.wave = (e, fx, dt, w) => {
  const t = e.age;
  switch (e.mode) {
    case 'gather':
      if (t < 0.4) w.pull(e.x - e.r, e.x + e.r, e.x, 120, dt);
      if (!e.hit && t >= 0.4) {
        e.hit = true;
        w.hit(e.x - 24, e.x + 24, fx.mult, fx, [st('stun', 1.0), UP(60)]);
        w.shake(5);
        spray(fx, e.x, 1, 14, '#b8a68a', 60, 70, 0.6);
      }
      break;
    case 'roar':
      if (!e.hit && t >= 0.12) {
        e.hit = true;
        w.hit(e.x - e.r, e.x + e.r, fx.mult, fx, [PUSH(90, e.x), st('fear', 2)]);
        w.shake(3);
      }
      break;
    case 'nova':
      if (!e.hit && t >= 0.15) {
        e.hit = true;
        w.hit(e.x - e.r, e.x + e.r, e.m, fx, [st('slow', 3, 0.6)]);
      }
      break;
    case 'bell': {
      const at = [0.3, 0.75, 1.2];
      e.x = fx.ox;
      while (e.n < 3 && t >= at[e.n]) {
        e.n += 1;
        w.hit(e.x - 32, e.x + 32, e.m, fx, e.n === 3 ? [st('stun', 1.0)] : NONE);
        if (e.n === 3) w.shake(2);
      }
      break;
    }
    case 'zero':
      if (!e.hit && t >= 0.25) {
        e.hit = true;
        for (const f of w.foes(e.x, e.r)) if (Math.abs(f.x - e.x) <= e.r) w.hitOne(f.id, e.m * 0.3, fx, [st('freeze', 2, 0, e.m * 0.7)]);
        w.shake(2);
      }
      break;
    case 'lift':
      if (!e.hit && t >= 0.2) {
        e.hit = true;
        for (const f of w.foes(e.x, e.r)) {
          if (Math.abs(f.x - e.x) > e.r) continue;
          w.hitOne(f.id, e.m * 0.2, fx, [st('lift', 1.4, 0, e.m * 0.8)]);
          e.ids.push(f.id);
        }
      }
      if (e.hit && !e.slam && t >= 1.62) {
        e.slam = fx.t;
        e.pts = [];
        for (const id of e.ids) { const f = w.foe(id); if (f) e.pts.push(f.x); }
        if (!e.pts.length) e.pts.push(fx.tx);
        w.shake(3);
      }
      break;
    default:
      break;
  }
  return t < e.life;
};

DRAW.wave = (e, fx, g) => {
  const t = e.age;
  const { c, c2 } = fx;
  switch (e.mode) {
    case 'gather': {
      if (t < 0.4) {
        for (let k = 0; k < 6; k++) {
          const u = ((t * 3 + k / 6) % 1);
          const r = e.r * (1 - u);
          g.line(e.x - r, 2 + (k % 3) * 3, e.x - r + 4, 2 + (k % 3) * 3, c, 0.6 * u);
          g.line(e.x + r, 2 + (k % 3) * 3, e.x + r - 4, 2 + (k % 3) * 3, c, 0.6 * u);
        }
        g.glow(e.x, 4, 10 + 10 * (t / 0.4), c, 0.5);
      } else {
        const u = clamp((t - 0.4) / 0.45, 0, 1);
        g.ring(e.x, 0, 4 + 22 * u, 2 + 6 * u, c, fade(u), 0, Math.PI);
        g.ring(e.x, 0, 3 + 16 * u, 1 + 4 * u, c2, fade(u) * 0.8, 0, Math.PI);
        for (let k = -3; k <= 3; k++) g.line(e.x + k * 4 * u * 2, 0, e.x + k * 4 * u * 2 + k, 2, '#5a4a3a', fade(u));
        g.glow(e.x, 2, 20, c, 0.7 * fade(u));
      }
      break;
    }
    case 'roar': {
      for (let k = 0; k < 3; k++) {
        const u = clamp((t - k * 0.1) / 0.5, 0, 1);
        if (u <= 0 || u >= 1) continue;
        const r = 4 + e.r * u;
        g.ring(e.x, 14, r, r * 0.6, c, fade(u) * 0.9, -0.7, 0.7);
        g.ring(e.x, 14, r, r * 0.6, c, fade(u) * 0.9, Math.PI - 0.7, Math.PI + 0.7);
      }
      g.glow(e.x + fx.dir * 3, 15, 12, c, 0.5 * fade(t / 0.7));
      break;
    }
    case 'nova': {
      const u = clamp(t / 0.45, 0, 1);
      const r = 4 + e.r * u;
      g.ring(e.x, 6, r, r * 0.35 + 1, c, fade(u));
      g.ring(e.x, 6, r * 0.7, r * 0.25 + 1, c2, fade(u) * 0.7);
      for (let k = 0; k < 8; k++) {
        const ang = (k / 8) * TAU;
        const sx = e.x + Math.cos(ang) * r;
        const sy = 6 + Math.sin(ang) * (r * 0.35 + 1);
        g.px(sx - 1, sy, 3, 1, '#ffffff', fade(u));
        g.px(sx, sy - 1, 1, 3, '#ffffff', fade(u));
      }
      g.px(e.x - r, 0, r * 2, 1, '#eaf6ff', 0.5 * fade(u));
      g.glow(e.x, 7, 12 + 14 * u, c, 0.55 * fade(u));
      break;
    }
    case 'bell': {
      const at = [0.3, 0.75, 1.2];
      const a = t < 0.15 ? t / 0.15 : t > e.life - 0.25 ? fade((t - (e.life - 0.25)) / 0.25) : 1;
      let swing = 'b1';
      for (const s of at) if (t >= s && t < s + 0.2) swing = (t - s) < 0.1 ? 'b0' : 'b2';
      g.sprite('bell', swing, e.x, 24, false, a);
      g.glow(e.x, 28, 10, c, 0.6 * a);
      for (const s of at) {
        const u = (t - s) / 0.4;
        if (u < 0 || u > 1) continue;
        g.ring(e.x, 8, 4 + 30 * u, 3 + 9 * u, c, fade(u));
        g.ring(e.x, 8, 2 + 24 * u, 2 + 7 * u, c2, fade(u) * 0.6);
        g.glow(e.x, 26, 14, c2, 0.6 * fade(u));
      }
      break;
    }
    case 'zero': {
      const u = clamp(t / 0.3, 0, 1);
      const r = e.r * u;
      g.ring(e.x, 3, r, r * 0.25 + 1, '#ffffff', fade(t / 0.8));
      g.ring(e.x, 3, r * 0.8, r * 0.2 + 1, c, fade(t / 0.8));
      for (let k = 0; k < 10; k++) {
        const xx = e.x + ((k - 4.5) / 4.5) * r;
        const h = 2 + ((k * 7) % 4);
        g.px(xx, 0, 1, h * u, c, 0.9 * fade(t / 0.8));
        g.px(xx, h * u, 1, 1, '#ffffff', fade(t / 0.8));
      }
      g.px(e.x - r, 0, r * 2, 1, '#eaf6ff', 0.7 * fade(t / 0.8));
      g.glow(e.x, 6, 10 + r, c, 0.6 * fade(t / 0.8));
      break;
    }
    case 'lift': {
      if (t < 0.4) {
        const u = t / 0.4;
        g.ring(e.x, 1, 6 + e.r * u, 2 + 4 * u, c, fade(u));
        g.glow(fx.ox + fx.dir * 6, fx.hand + 4, 8, c, 0.7);
      }
      if (e.slam && fx.t - e.slam < 0.3) {
        const u = (fx.t - e.slam) / 0.3;
        for (const x of e.pts) {
          let px0 = x + 3;
          let py0 = 40;
          for (let k = 1; k <= 5; k++) {
            const nx = k === 5 ? x : x + (k % 2 ? -2 : 2);
            const ny = 40 - 8 * k;
            g.line(px0, py0, nx, ny, '#ffffff', fade(u));
            g.line(px0 + 1, py0, nx + 1, ny, c, fade(u) * 0.7);
            px0 = nx;
            py0 = ny;
          }
          g.glow(x, 2, 12, c, 0.9 * fade(u));
        }
      }
      break;
    }
    default:
      break;
  }
};

/* ── strike: 내리꽂기 · 표식 ── */

STEP.strike = (e, fx, dt, w) => {
  const t = e.age;
  switch (e.mode) {
    case 'scythe': {
      const f = e.id !== null ? w.foe(e.id) : null;
      if (f && t < 0.5) { e.x = f.x; e.y = f.y; }
      if (!e.hit && t >= 0.5) {
        e.hit = true;
        if (f) w.hitOne(e.id, e.m * 0.8, fx, [st('exec', 0, 0.35)]);
        w.hit(e.x - 9, e.x + 9, e.m * 0.2, fx, NONE);
        w.shake(4);
        spray(fx, e.x, 6, 8, fx.c2, 30, 60, 0.5);
      }
      break;
    }
    case 'sword': {
      const f = e.id !== null ? w.foe(e.id) : null;
      if (f && t < e.drop) e.x = f.x;
      if (!e.hit && t >= e.drop + 0.1) {
        e.hit = true;
        w.hit(e.x - 5, e.x + 5, e.m, fx, NONE);
        spray(fx, e.x, 1, 5, fx.c2, 25, 40, 0.35);
        w.shake(1);
      }
      break;
    }
    case 'pillar':
      if (!e.hit && t >= 0.3) {
        e.hit = true;
        w.hit(e.x - 8, e.x + 8, e.m, fx, NONE);
      }
      break;
    case 'heal':
      if (!e.hit) { e.hit = true; w.heal(0.06); }
      break;
    case 'chain': {
      const f = w.foe(e.id);
      if (f) { e.x = f.x; e.y = f.y; e.s = f.s; }
      if (!e.hit && t >= 0.2) {
        e.hit = true;
        w.hitOne(e.id, e.m, fx, [st('root', 2, 0, 0, 'chain'), st('burn', 2, 0, 0.05)]);
      }
      break;
    }
    case 'arrow':
      if (!e.hit && t >= 0.22) {
        e.hit = true;
        w.hit(e.x - 3, e.x + 3, e.m, fx, NONE);
        spray(fx, e.x, 1, 2, '#b8a68a', 15, 20, 0.3);
      }
      break;
    case 'reticle': {
      const f = e.id !== null ? w.foe(e.id) : null;
      if (f) { e.x = f.x; e.y = f.y; e.s = f.s; }
      if (!e.hit && t >= 0.85) {
        e.hit = true;
        if (f) w.hitOne(e.id, e.m, fx, [st('crit'), st('stun', 1.0)]);
        else w.hit(e.x - 5, e.x + 5, e.m, fx, [st('crit')]);
        w.shake(3);
        e.shotT = fx.t;
      }
      break;
    }
    case 'bounty': {
      const f = w.foe(e.id);
      if (f) { e.x = f.x; e.y = f.y; e.s = f.s; }
      if (!e.hit && t >= 0.15) {
        e.hit = true;
        w.hitOne(e.id, e.m, fx, [st('mark', 6, 0, fx.mult * 0.8, '', NaN)]);
      }
      break;
    }
    case 'plane':
      break;
    case 'meteor':
      if (!e.hit && t >= 1.0) {
        e.hit = true;
        w.hit(e.x - 18, e.x + 18, e.m, fx, [PUSH(100, e.x), UP(80)]);
        w.shake(7);
        boom(fx, 'fire', e.x, 3, 20, 0.7);
        for (let k = 0; k < 8; k++) bit(fx, e.x, 4, R(-70, 70), R(60, 130), R(0.6, 0.9), k % 2 ? '#5a4a3a' : fx.c, 2, 260);
      }
      break;
    case 'spikes': {
      const d = fx.dir;
      while (e.n < 10 && t >= e.n * 0.045) {
        const sx = fx.x + d * (6 + e.n * 6);
        e.list.push({ x: sx, t: fx.t });
        for (const f of touching(w, sx, 3, 3, false)) {
          if (e.hits.has(f.id)) continue;
          e.hits.add(f.id);
          w.hitOne(f.id, e.m, fx, [UP(90), st('slow', 2, 0.4)]);
        }
        e.n += 1;
      }
      break;
    }
    case 'bloom': {
      const f = w.foe(e.id);
      if (f) { e.x = f.x; e.y = f.y; }
      if (!e.hit && t >= 0.25) {
        e.hit = true;
        w.hit(e.x - 8, e.x + 8, e.m, fx, [st('freeze', 1.0)]);
      }
      break;
    }
    case 'link': {
      e.pts = [];
      for (const id of e.ids) { const f = w.foe(id); if (f) e.pts.push([f.x, bodyY(f)]); }
      if (!e.hit && t >= 0.25) {
        e.hit = true;
        const g = Math.floor(R(1, 1e6));
        for (const id of e.ids) w.hitOne(id, e.m, fx, [st('link', 3.5, 0.5, 0, '', g)]);
      }
      break;
    }
    case 'hex': {
      const f = w.foe(e.id);
      if (f) { e.x = f.x; e.y = f.y; e.s = f.s; }
      if (!e.hit && t >= 0.3) {
        e.hit = true;
        w.hitOne(e.id, e.m, fx, [st('frog', 3)]);
        spray(fx, e.x, 6, 10, '#d8c8ff', 30, 40, 0.5, 20);
      }
      break;
    }
    default:
      break;
  }
  return t < e.life;
};

DRAW.strike = (e, fx, g) => {
  const t = e.age;
  const { c, c2 } = fx;
  switch (e.mode) {
    case 'scythe': {
      const top = 10 + 8 * (e.s || 1);
      if (t < 0.5) {
        const a = clamp(t / 0.25, 0, 1);
        g.sprite('scythe', 'up', e.x - fx.dir * 4, e.y + top, fx.dir < 0, a * 0.9);
        g.glow(e.x, e.y + top + 6, 12, c, 0.5 * a);
        g.disc(e.x, 0.5, 6, '#1a1030', 0.4 * a);
      } else {
        const u = clamp((t - 0.5) / 0.4, 0, 1);
        g.sprite('scythe', 'down', e.x, e.y + 2, fx.dir < 0, fade(u));
        g.ring(e.x, e.y + 8, 10, 10, c2, fade(u), fx.dir > 0 ? -1.4 : Math.PI - 0.2, fx.dir > 0 ? 0.2 : Math.PI + 1.4);
        g.glow(e.x, e.y + 6, 16, c, 0.8 * fade(u));
      }
      break;
    }
    case 'sword': {
      const top = 30;
      if (t < e.drop) {
        const a = clamp(t / 0.2, 0, 1);
        g.sprite('sword', 's', e.x, top + Math.sin(t * 6 + e.x) * 1.2, false, a);
        g.glow(e.x, top + 6, 7, c2, 0.6 * a);
      } else if (t < e.drop + 0.1) {
        const u = (t - e.drop) / 0.1;
        const y = top * (1 - u);
        g.sprite('sword', 's', e.x, y, false, 1);
        g.line(e.x, y + 14, e.x, y + 26, c2, 0.6);
        g.glow(e.x, y + 4, 8, c, 0.8);
      } else {
        const u = (t - e.drop - 0.1) / (e.life - e.drop - 0.1);
        g.sprite('sword', 's', e.x, -4, false, fade(u));
        g.ring(e.x, 0.5, 3 + 8 * u, 1 + 2 * u, c2, fade(u));
        g.glow(e.x, 3, 10, c, 0.7 * fade(u));
      }
      break;
    }
    case 'pillar': {
      const top = g.H + 2;
      const u = t / e.life;
      if (t < 0.3) {
        const k = t / 0.3;
        g.ring(e.x, 1, 9 - 5 * k, 2, c, 0.8);
        g.glow(e.x, 2, 6, c, 0.5 * k);
      } else {
        const a = fade((t - 0.3) / 0.5);
        g.px(e.x - 3, 0, 7, top, c, a * 0.5);
        g.px(e.x - 1, 0, 3, top, c2, a * 0.85);
        g.px(e.x - 5, 0, 1, top, c, a * 0.25);
        g.px(e.x + 5, 0, 1, top, c, a * 0.25);
        g.ring(e.x, 1, 4 + 10 * (u - 0.3), 2 + 2 * u, c2, a);
        g.glow(e.x, 3, 16, c, 0.8 * a);
        g.glow(e.x, top / 2, 10, c, 0.35 * a);
      }
      break;
    }
    case 'heal': {
      const u = t / e.life;
      const x = fx.ox;
      g.ring(x, 1, 6 + 4 * u, 2, '#6fdc8c', fade(u));
      for (let k = 0; k < 4; k++) {
        const yy = ((t * 30 + k * 6) % 22);
        g.px(x - 6 + k * 4, yy, 1, 3, '#b8ffcf', fade(u));
        g.px(x - 7 + k * 4, yy + 1, 3, 1, '#b8ffcf', fade(u));
      }
      g.glow(x, 10, 14, '#6fdc8c', 0.5 * fade(u));
      break;
    }
    case 'chain': {
      const a = t < 0.2 ? t / 0.2 : t > e.life - 0.3 ? fade((t - (e.life - 0.3)) / 0.3) : 1;
      const top = e.y + 6 * (e.s || 1);
      const grow = clamp(t / 0.2, 0, 1);
      for (const sx of [-6, 6]) {
        const ax = e.x + sx;
        const bx = lerp(ax, e.x, grow);
        const by = lerp(0, top, grow);
        const n = 6;
        for (let k = 0; k <= n; k++) {
          const px = lerp(ax, bx, k / n);
          const py = lerp(0, by, k / n);
          g.px(px, py, 1, 1, k % 2 ? c : c2, a);
        }
      }
      g.glow(e.x, top, 7, c, 0.5 * a);
      break;
    }
    case 'arrow': {
      const top = g.H + 4;
      if (t < 0.22) {
        const u = t / 0.22;
        const y = top * (1 - u);
        const x = e.x + (1 - u) * 6 * fx.dir;
        g.px(x, y + 5, 1, 4, c, 0.3);
        g.px(x, y, 1, 4, '#d8c9a8', 1);
        g.px(x - 1, y, 3, 1, c2, 1);
        g.glow(x, y + 1, 5, c, 0.5);
      } else {
        const u = (t - 0.22) / (e.life - 0.22);
        g.line(e.x, 0, e.x - fx.dir, 4, '#c9a26b', fade(u));
        g.px(e.x - fx.dir - (fx.dir > 0 ? 1 : 0), 4, 2, 1, c, fade(u));
        g.ring(e.x, 0.5, 2 + 5 * u, 1 + u, c, fade(u));
        g.glow(e.x, 2, 5, c, 0.5 * fade(u));
      }
      break;
    }
    case 'reticle': {
      const by = e.y + 5 * (e.s || 1);
      if (t < 0.85) {
        const u = t / 0.85;
        const r = 12 - 7 * u;
        g.ring(e.x, by, r, r, c, 0.9);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) g.line(e.x + dx * (r - 2), by + dy * (r - 2), e.x + dx * (r + 3), by + dy * (r + 3), c, 0.9);
        g.glow(e.x, by, 6, c, 0.3 + 0.5 * u);
        g.line(fx.ox + fx.dir * 7, fx.hand, e.x, by, c, 0.15 + 0.2 * (Math.floor(t * 20) % 2));
      } else {
        const u = (fx.t - (e.shotT || fx.t)) / 0.2;
        g.line(fx.ox + fx.dir * 7, fx.hand, e.x, by, '#ffffff', fade(u));
        g.disc(e.x, by, 4 * fade(u), c2, fade(u));
        g.glow(e.x, by, 14, c, 0.9 * fade(u));
      }
      break;
    }
    case 'bounty': {
      const a = fade((t - 0.6) / 0.3);
      const by = e.y + 10 * (e.s || 1) + 6;
      if (t < 0.15) {
        const u = t / 0.15;
        g.line(fx.ox + fx.dir * 6, fx.hand, lerp(fx.ox + fx.dir * 6, e.x, u), lerp(fx.hand, by - 4, u), c2, 0.9);
      }
      g.disc(e.x, by, 2.5, c, a);
      g.px(e.x, by - 2, 1, 5, '#8a5a00', a);
      g.glow(e.x, by, 8, c, 0.7 * a);
      break;
    }
    case 'plane': {
      const u = t / e.life;
      const b0 = fx.x - fx.dir * 30;
      const x = b0 + fx.dir * 130 * u;
      g.sprite('plane', 'p', x, 36, fx.dir < 0, 1);
      g.px(x - 8, 0, 16, 1, '#000000', 0.25);
      g.glow(x - fx.dir * 7, 38, 5, '#ff9f43', 0.6);
      break;
    }
    case 'meteor': {
      const u = clamp(t / 1.0, 0, 1);
      g.disc(e.x, 0.5, 3 + 9 * u, '#000000', 0.25 + 0.2 * u);
      g.ring(e.x, 0.5, 4 + 12 * u, 1 + 2 * u, c, 0.5 * u);
      if (t >= 0.4 && t < 1.0) {
        const k = (t - 0.4) / 0.6;
        const mx = lerp(e.x - fx.dir * 34, e.x, k);
        const my = lerp(48, 2, k);
        for (let j = 1; j <= 6; j++) g.disc(mx - fx.dir * j * 3, my + j * 4, 4 - j * 0.5, j < 3 ? c2 : c, 0.6 - j * 0.08);
        g.disc(mx, my, 4.5, '#5a3a2a', 1);
        g.disc(mx + fx.dir, my + 1, 2.5, c, 1);
        g.glow(mx, my, 18, c, 0.9);
      }
      if (t >= 1.0) {
        const k = (t - 1.0) / (e.life - 1.0);
        g.px(e.x - 12, 0, 24, 1, '#3a2a2a', fade(k));
        g.glow(e.x, 2, 14, c, 0.6 * fade(k));
      }
      break;
    }
    case 'spikes': {
      for (const s of e.list) {
        const u = (fx.t - s.t) / 0.9;
        if (u > 1) continue;
        const h = Math.round(Math.min(1, u * 6) * 9 * (u > 0.7 ? fade((u - 0.7) / 0.3) : 1));
        for (let j = 0; j < h; j++) {
          const wd = Math.max(1, Math.round(5 * (1 - j / (h + 1))));
          g.px(s.x - Math.floor(wd / 2), j, wd, 1, j > h - 3 ? '#ffffff' : c, 0.95);
        }
        g.glow(s.x, h / 2, 6, c2, 0.4 * fade(u));
      }
      break;
    }
    case 'bloom': {
      const u = t / e.life;
      const by = e.y + 6;
      const r = u < 0.5 ? 2 + 6 * (u / 0.5) : 8 * fade((u - 0.5) / 0.5) + 2;
      for (let k = 0; k < 6; k++) {
        const ang = (k / 6) * TAU + t * 2;
        g.line(e.x, by, e.x + Math.cos(ang) * r, by + Math.sin(ang) * r, k % 2 ? c : '#ffffff', 0.9);
      }
      g.glow(e.x, by, 10, c, 0.8 * (u < 0.5 ? u * 2 : fade((u - 0.5) / 0.5)));
      break;
    }
    case 'link': {
      const a = t < 0.25 ? t / 0.25 : t > e.life - 0.3 ? fade((t - (e.life - 0.3)) / 0.3) : 0.85;
      const pts = e.pts && e.pts.length ? e.pts : [];
      for (let i = 1; i < pts.length; i++) {
        const [x0, y0] = pts[i - 1];
        const [x1, y1] = pts[i];
        const n = Math.max(4, Math.round(Math.abs(x1 - x0) / 3));
        for (let k = 0; k <= n; k++) {
          const u = k / n;
          const sag = Math.sin(u * Math.PI) * -3;
          g.px(lerp(x0, x1, u), lerp(y0, y1, u) + sag + Math.sin(t * 6 + k) * 0.5, 1, 1, k % 2 ? c : c2, a);
        }
      }
      for (const [x0, y0] of pts) {
        g.ring(x0, y0, 3, 3, c, a * 0.8);
        g.glow(x0, y0, 7, c, 0.5 * a);
      }
      if (!pts.length) g.glow(fx.ox, fx.hand, 6, c, 0.5 * a);
      break;
    }
    case 'hex': {
      const a = fade((t - 0.4) / 0.4);
      const u = clamp(t / 0.3, 0, 1);
      g.ring(e.x, 0.5, 9 * u, 2.5 * u, c, a);
      g.ring(e.x, 0.5, 6 * u, 1.5 * u, c2, a * 0.8);
      for (let k = 0; k < 5; k++) {
        const ang = (k / 5) * TAU + t * 3;
        g.px(e.x + Math.cos(ang) * 8 * u, 0.5 + Math.sin(ang) * 2 * u, 1, 2, c2, a);
      }
      g.glow(e.x, 4, 10, c, 0.6 * a);
      break;
    }
    default:
      break;
  }
};

/* ── boom: 폭발 · 번쩍임 그림 ── */

STEP.boom = (e) => e.age < e.life;

DRAW.boom = (e, fx, g) => {
  const u = clamp(e.age / e.life, 0, 1);
  const a = fade(u);
  const { x, y, r } = e;
  const c = e.c || fx.c;
  const c2 = e.c2 || fx.c2;
  switch (e.mode) {
    case 'fire':
    case 'smoke': {
      if (e.mode === 'smoke') for (let k = 0; k < 5; k++) g.disc(x + Math.cos(k * 1.3) * r * 0.5 * u, y + 2 + k * u * 2, r * 0.35 * (0.5 + u), '#6a6f7a', 0.5 * a);
      g.disc(x, y + 1, r * (0.3 + 0.6 * u), c, 0.75 * a);
      g.disc(x, y + 1, r * (0.2 + 0.4 * u), c2, a);
      g.ring(x, y, r * (0.5 + 0.8 * u), r * (0.3 + 0.5 * u), c, 0.7 * a);
      g.glow(x, y + 2, r * 1.6, c, 0.9 * a);
      break;
    }
    case 'holy':
    case 'arcane':
    case 'plasma':
    case 'frost':
    case 'poison':
    case 'wind': {
      const col = e.mode === 'frost' ? '#bfe8ff' : e.mode === 'poison' ? '#9be15d' : e.mode === 'wind' ? '#d8fff0' : c;
      g.ring(x, y, r * (0.3 + u), r * (0.2 + 0.6 * u), col, a);
      g.ring(x, y, r * 0.7 * (0.3 + u), r * 0.5 * (0.2 + 0.6 * u), c2, a * 0.7);
      if (e.mode === 'holy') g.px(x, y, 1, r * 1.5 * a, c2, a);
      if (e.mode === 'frost') for (let k = 0; k < 6; k++) g.px(x + Math.cos(k) * r * u, y + Math.sin(k) * r * 0.5 * u, 1, 1, '#ffffff', a);
      g.glow(x, y + 2, r * 1.4, col, 0.8 * a);
      break;
    }
    case 'slash': {
      for (let k = -4; k <= 4; k++) {
        const th = k * 0.3;
        g.px(x + fx.dir * Math.cos(th) * r, y + Math.sin(th) * r, 1, 1, c2, a);
        if (Math.abs(k) < 3) g.px(x + fx.dir * Math.cos(th) * (r - 2), y + Math.sin(th) * (r - 2), 1, 1, c, a);
      }
      g.glow(x, y, r + 4, c, 0.6 * a);
      break;
    }
    case 'shield':
      g.ring(x, y, r * (0.5 + u), r * (0.6 + u), c, a, -1.2, 1.2);
      g.ring(x, y, r * (0.3 + u), r * (0.4 + u), c2, a, -1, 1);
      g.glow(x, y, r + 6, c, 0.8 * a);
      break;
    case 'blood':
      for (let k = 0; k < 4; k++) g.line(x - 4 + k * 2, y + 4 - k, x + 4 - k * 2, y - 4 + k, k % 2 ? c : c2, a);
      g.glow(x, y, r + 2, c, 0.6 * a);
      break;
    case 'howl':
      for (let k = 0; k < 3; k++) {
        const rr = 3 + (u + k * 0.3) * r;
        g.ring(x, y, rr, rr * 0.6, c, a * 0.6, -0.8, 0.8);
        g.ring(x, y, rr, rr * 0.6, c, a * 0.6, Math.PI - 0.8, Math.PI + 0.8);
      }
      g.glow(x, y, r, c, 0.3 * a);
      break;
    case 'muzzle':
      g.glow(x, y, r, '#fff3a8', 0.9 * a);
      g.px(x - 1, y, 3, 1, '#ffffff', a);
      g.px(x, y - 1, 1, 3, '#ffffff', a);
      break;
    case 'spark':
    case 'hitspark':
      for (let k = 0; k < 4; k++) {
        const ang = k * 1.57 + 0.4;
        g.line(x, y, x + Math.cos(ang) * r * (0.5 + u), y + Math.sin(ang) * r * (0.5 + u), k % 2 ? c : '#ffffff', a);
      }
      g.glow(x, y, r + 3, c, 0.7 * a);
      break;
    case 'stuck':
      g.line(x, 0, x - fx.dir, 3, '#c9a26b', a);
      g.px(x - fx.dir, 3, 1, 1, c, a);
      g.glow(x, 1, 3, c, 0.3 * a);
      break;
    default:
      g.disc(x, y, r * (1 - u), c, a);
      g.glow(x, y, r + 3, c, 0.6 * a);
  }
};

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
  if (s.fire) {
    // 과열 화염탄: 불붙은 탄
    g.disc(s.x, y, 1.5, '#ff7a3d', 1);
    g.px(s.x - d * 2, y, 2, 1, '#ffe066', 1);
    g.glow(s.x, y, 6, '#ff5a2a', 0.85);
    return;
  }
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

/* ───────────── 몬스터 상태 이상 그림 (필드가 몬스터 위에 그린다) ───────────── */

/**
 * 몬스터 하나의 상태 그림. m = { x, y, w(몸 폭), h(몸 높이), st(상태: stun · root · rootLook · freeze · burn · poison · bleed · slow · fear · vuln · lift · mark · link), t }
 */
export function drawStatus(m, g) {
  const s = m.st;
  if (!s) return;
  const top = m.y + m.h;
  const t = m.t;
  if (s.freeze > 0) {
    g.px(m.x - m.w / 2 - 1, m.y, m.w + 2, m.h + 1, '#bfe8ff', 0.45);
    g.px(m.x - m.w / 2 - 1, m.y + m.h, m.w + 2, 1, '#ffffff', 0.8);
    g.px(m.x - m.w / 2 + 1, m.y + 2, 1, m.h - 3, '#ffffff', 0.6);
    g.glow(m.x, m.y + m.h / 2, m.w, '#9fd8ff', 0.35);
  }
  if (s.stun > 0) {
    for (let k = 0; k < 3; k++) {
      const ang = t * 6 + (k * TAU) / 3;
      g.px(m.x + Math.cos(ang) * 5, top + 2 + Math.sin(ang) * 1.5, 1, 1, '#ffe066', 1);
    }
    g.glow(m.x, top + 2, 4, '#ffe066', 0.4);
  }
  if (s.root > 0) {
    const look = s.rootLook || 'vine';
    const col = look === 'chain' ? '#ffd447' : look === 'trap' ? '#9aa3b2' : '#4cd98a';
    for (let k = -1; k <= 1; k++) g.line(m.x + k * 3, 0, m.x + k * 2 + Math.sin(t * 4 + k) * 1, 4, col, 0.9);
    g.px(m.x - m.w / 2, 1, m.w, 1, col, 0.7);
  }
  if (s.burn > 0 && Math.floor(t * 10) % 2) {
    g.px(m.x + Math.sin(t * 13) * m.w * 0.3, m.y + m.h * 0.6, 1, 2, '#ff9f43', 0.9);
    g.glow(m.x, m.y + m.h * 0.5, 5, '#ff7a3d', 0.4);
  }
  if (s.poison > 0 && Math.floor(t * 6) % 2) g.px(m.x + Math.cos(t * 7) * m.w * 0.3, top - 1 + ((t * 8) % 4), 1, 1, '#9be15d', 0.9);
  if (s.bleed > 0 && Math.floor(t * 8) % 3 === 0) g.px(m.x + Math.sin(t * 11) * 2, m.y + m.h * 0.4, 1, 1, '#ff4d6d', 0.9);
  if (s.slow > 0 && !(s.freeze > 0)) g.px(m.x - m.w / 2, m.y, m.w, 1, '#9fd8ff', 0.6);
  if (s.fear > 0) { g.px(m.x, top + 2, 1, 3, '#d8c8ff', 1); g.px(m.x, top, 1, 1, '#d8c8ff', 1); }
  if (s.vuln > 0) { g.px(m.x + m.w / 2, top, 1, 2, '#ff6d6d', 1); g.px(m.x + m.w / 2 - 1, top, 3, 1, '#ff6d6d', 1); }
  if (s.lift > 0) { g.ring(m.x, m.y - 1, 5 + Math.sin(t * 10), 1.5, '#bfe8ff', 0.7); g.glow(m.x, m.y - 1, 6, '#bfe8ff', 0.4); }
  if (s.mark > 0) { g.disc(m.x, top + 5, 2, '#ffd447', 1); g.px(m.x, top + 3, 1, 4, '#8a5a00', 1); g.glow(m.x, top + 5, 5, '#ffd447', 0.5); }
  if (s.link > 0) g.ring(m.x, m.y + m.h / 2, m.w / 2 + 2, m.h / 2 + 1, '#7fe3ff', 0.45);
}

/* ───────────── 전설 무기 고유 스킬: 동작표 재생 (legend-skills.js, 안드로이드 LegendFx.java 와 같은 식) ───────────── */

CAST.legend = (fx, w) => {
  const a = fx.lg;
  const f = firstFoe(fx, w);
  const tx = aimX(fx, f);
  const stub = a.legend ? legendWeaponStub(a.legend) : null;
  const x1 = fx.boss ? tx : inside(w, along(fx, tx, 16, fx.reach));
  ent(fx, 'lg', a.lg || '', 0, {
    x0: fx.x, x1, S: a.scale || 1, vol: a.vol || 1, T: a.seq.T, seq: a.seq, hi: 0, b: w.bounds(), pil: [],
    art: stub ? itemArt(stub) : null, artKey: stub ? itemArtKey(stub) : '', cat: stub ? stub.weaponType : 'sword',
  });
};
/** 용사가 화면 위로 나가지 않는 높이 */
const LG_TOP = 25;
const lgX = (e, fx, u, o) => clamp(e.x0 + (e.x1 - e.x0) * u + fx.dir * o * e.S, e.b[0] + 2, e.b[1] - 2);
/** 용사 자리 (시각 t 의 함수라서 잔상 · 쏜 자리도 그대로 구한다) */
function lgHero(e, fx, t) {
  const m = e.seq.m;
  let s = m[m.length - 1];
  for (const q of m) if (t < q[3]) { s = q; break; }
  const v = clamp((t - s[2]) / Math.max(0.001, s[3] - s[2]), 0, 1);
  const u = s[10] === 1 ? easeOut(v) : s[10] === 2 ? easeIn(v) : v;
  const dir = s[12] === 2 ? (Math.floor(t / 0.06) % 2 ? -fx.dir : fx.dir) : s[12] * fx.dir;
  return {
    x: lerp(lgX(e, fx, s[4], s[5]), lgX(e, fx, s[7], s[8]), u), y: Math.min(LG_TOP, Math.max(0, lerp(s[6], s[9], u) + s[11] * hump(u)) * e.S),
    pose: s[0], a: s[13], face: dir,
  };
}
const lgWin = (t, a, b) => clamp(Math.min((t - a) / 0.08, (b - t) / 0.12), 0, 1);

STEP.lg = (e, fx, dt, w) => {
  const t = e.age;
  const back = fx.boss ? 0.3 : 0;
  if (t >= e.T + back) return false;
  const p = lgHero(e, fx, Math.min(t, e.T));
  if (t > e.T) setMv(fx, lerp(p.x, e.x0, (t - e.T) / back), 0, Math.floor(t * 14) % 2 ? 'walk0' : 'walk1', 1, p.x > e.x0 ? -1 : 1);
  else setMv(fx, p.x, p.y, p.pose, p.a, p.face);
  const H = e.seq.h;
  while (e.hi < H.length && t >= H[e.hi][2]) {
    const h = H[e.hi++];
    const last = e.hi === H.length;
    const x = lgX(e, fx, h[3], h[4]);
    const r = h[5] * e.S;
    const look = h[0] === 'theme' ? fx.lg.look : h[0];
    const q = fx.lg.fx;
    w.hit(x - r, x + r, fx.mult * h[6], fx, last ? [st(q[0], q[1], q[2], fx.mult * q[3]), PUSH(40, x)] : NONE);
    if (last && fx.lg.heal > 0) w.heal(fx.lg.heal);
    boom(fx, look, x, 4 * e.S, r * (last ? 1 : 0.7), last ? 0.55 : 0.35);
    spray(fx, x, 2, Math.round((last ? 12 : 4) * e.S * e.S), last ? fx.c2 : fx.c, r * 3, 40 + 40 * e.S, 0.55, 160, last && e.vol > 1 ? 2 : 1);
    w.shake(last ? 1 + e.vol : 1);
    if (!last) continue;
    // 레벨이 높을수록 볼륨이 커진다: 2단계 = 충격파, 3단계 = 빛기둥 + 여진
    if (e.vol >= 2) ent(fx, 'boom', 'wind', 0.1, { x, y: 3, r: r * 1.35, life: 0.5, c: fx.c, c2: fx.c2 });
    if (e.vol >= 3) {
      for (const k of [-1, 1]) ent(fx, 'boom', look, 0.16, { x: x + k * r * 0.85, y: 3, r: r * 0.6, life: 0.5, c: fx.c, c2: fx.c2 });
      e.pil.push([t, x, r], [t + 0.1, x - r * 0.8, r * 0.5], [t + 0.1, x + r * 0.8, r * 0.5]);
    } else if (e.vol === 2) e.pil.push([t, x, r * 0.7]);
  }
  return true;
};

DRAW.lg = (e, fx, g) => {
  const t = e.age;
  if (t > e.T + 0.02) return;
  const p = lgHero(e, fx, t);
  for (const q of e.seq.d) if (t >= q[2] && t < q[3]) LG_DRAW[q[0]](e, fx, g, q, t, p, lgWin(t, q[2], q[3]));
  for (const [pt, x, r] of e.pil) {
    const u = (t - pt) / 0.5;
    if (u < 0 || u >= 1) continue;
    const a = fade(u);
    const wd = Math.max(1, r * 0.5 * a);
    g.px(x - wd / 2, 0, wd, g.H, fx.c, 0.35 * a);
    g.px(x - wd / 5, 0, wd / 2.5, g.H, fx.c2, 0.75 * a);
    g.glow(x, 6, r * 1.3, fx.c, 0.8 * a);
  }
};

/** 용사에게 붙은 것의 높이: 머리 위(o > 10, 헬기)는 작아져도 머리에 닿지 않고, 화면 위로 나가지 않게 */
const lgRideY = (e, g, p, o) => Math.min(Math.max(p.y + o * e.S, o > 10 ? p.y + 22 : 0), g.H - 11 * e.S);
const lgSprite = (e, fx, g, name, t, x, y, flip, a, sc) => g.spriteS(name, Math.floor(t * 12) % 2 ? 'b' : 'a', x, y, flip, a, sc);
/** 무기 그림의 한 변(도트): 1 = 아이콘 크기 */
const lgSize = (e, s) => 16 * s * (0.35 + 0.5 * e.S);
/** 날아가는 것 하나 (화살 · 탄 · 폭탄 · 구슬 · 포탄) */
function lgShot(e, fx, g, look, x, y, dx, dy, a) {
  const d = Math.hypot(dx, dy) || 1;
  const ux = dx / d;
  const uy = dy / d;
  const S = e.S;
  if (look === 'bomb') { g.disc(x, y, 2.2 * S, '#2a2433', a); g.px(x, y + 2 * S, 1, 1, '#ffe08a', a); g.glow(x, y, 6 * S, '#ff9f43', 0.5 * a); return; }
  if (look === 'orb') { g.disc(x, y, 2.4 * S, fx.c, a); g.disc(x, y, 1.2 * S, fx.c2, a); g.glow(x, y, 9 * S, fx.c, 0.8 * a); return; }
  if (look === 'shell') { g.line(x - ux * 9 * S, y - uy * 9 * S, x, y, fx.c, 0.7 * a); g.disc(x, y, 2 * S, '#ffe9a8', a); g.glow(x, y, 9 * S, '#ff9f43', 0.9 * a); return; }
  const L = (look === 'big' ? 13 : look === 'bullet' ? 5 : 8) * S;
  g.line(x - ux * L, y - uy * L, x, y, look === 'bullet' ? '#ffe9a8' : fx.c, a);
  if (look === 'big') { g.line(x - ux * L, y - uy * L + 1, x, y + 1, fx.c2, a); g.glow(x, y, 9 * S, fx.c, 0.8 * a); }
  g.px(x, y, 1, 1, '#ffffff', a);
  g.glow(x, y, 4 * S, fx.c, 0.55 * a);
}
/** 거대한 무기: (x, y) 가운데, 가리키는 각도(도, 앞 = 0 · 위 = 90) */
function lgWeapon(e, fx, g, x, y, ang, size, a) {
  const px = lgSize(e, size);
  g.glow(x, y, px * 0.75, fx.c, 0.55 * a);
  if (e.art) g.weapon(e.artKey, e.art, e.cat, x, y, px, ang, fx.dir < 0, a);
}

const LG_DRAW = {
  spr(e, fx, g, q, t, p, a) {
    const gr = easeOut(clamp((t - q[2]) / 0.18, 0, 1));
    const x = lgX(e, fx, q[4], q[5]);
    lgSprite(e, fx, g, q[1], t, x, q[6] * e.S, fx.dir < 0, a, e.S * (0.3 + 0.7 * gr));
    g.glow(x, 3, 12 * e.S, fx.c, 0.45 * a);
  },
  ride(e, fx, g, q, t, p, a) {
    const x = p.x + fx.dir * q[4] * e.S;
    const y = lgRideY(e, g, p, q[5]);
    lgSprite(e, fx, g, q[1], t, x, y, p.face < 0, a, e.S);
    g.glow(x, y + 6 * e.S, 16 * e.S, fx.c, (t - q[2] < 0.25 ? 0.9 : 0.35) * a);
  },
  rope(e, fx, g, q, t, p, a) {
    const x = lgX(e, fx, q[4], q[5]);
    const y = q[6] * e.S;
    const col = q[1] === 'vine' ? '#6fbf5a' : q[1] === 'chain' ? '#dfe5ef' : fx.c2;
    const u = clamp((t - q[2]) / 0.1, 0, 1);
    const hx = p.x + p.face * 3;
    const hy = p.y + 11;
    g.line(hx, hy, lerp(hx, x, u), lerp(hy, y, u), col, 0.9 * a);
    if (q[1] === 'chain') for (let k = 1; k < 6; k++) g.px(lerp(hx, x, (u * k) / 6), lerp(hy, y, (u * k) / 6) - 1, 2, 3, '#8a93a5', a);
    g.glow(x, y, 5 * e.S, fx.c, 0.7 * a * u);
  },
  ropeh(e, fx, g, q, t, p, a) {
    g.line(p.x, p.y + 12, p.x + fx.dir * q[4] * e.S, lgRideY(e, g, p, q[5]), '#c9b48a', a);
  },
  wpn(e, fx, g, q, t, p, a) {
    const u = easeIn(clamp((t - q[2]) / Math.min(0.28, q[3] - q[2]), 0, 1));
    lgWeapon(e, fx, g, lerp(lgX(e, fx, q[4], q[5]), lgX(e, fx, q[8], q[9]), u), lerp(q[6], q[10], u) * e.S, lerp(q[7], q[11], u), q[12], 0.92 * a);
  },
  wpnh(e, fx, g, q, t, p, a) {
    const u = clamp((t - q[2]) / (q[3] - q[2]), 0, 1);
    lgWeapon(e, fx, g, p.x + fx.dir * q[4] * e.S, p.y + q[5] * e.S, lerp(q[6], q[7], u), q[8], 0.95 * a);
  },
  spin(e, fx, g, q, t, p, a) {
    const r = q[4] * e.S;
    const cy = p.y + 9;
    const phi = t * 26;
    g.ring(p.x, cy, r, r * 0.8, fx.c, 0.3 * a);
    for (let k = 0; k < 2; k++) {
      for (let j = 0; j < 10; j++) {
        const an = phi + k * Math.PI - j * 0.17;
        const s = j < 3 ? 2 : 1;
        g.px(p.x + Math.cos(an) * r, cy + Math.sin(an) * r * 0.8, s, s, j < 3 ? fx.c2 : fx.c, (1 - j / 11) * a);
        if (j < 6) g.px(p.x + Math.cos(an) * r * 0.75, cy + Math.sin(an) * r * 0.6, 1, 1, fx.c, (0.7 - j / 10) * a);
      }
    }
    g.glow(p.x, cy, r * 1.4, fx.c, 0.6 * a);
  },
  arc(e, fx, g, q, t) {
    const u = clamp((t - q[2]) / (q[3] - q[2]), 0, 1);
    const a = fade(u);
    const x = lgX(e, fx, q[4], q[5]);
    const y = q[6] * e.S;
    const r = q[7] * e.S;
    const head = 2.2 - 3.4 * clamp(u * 2.4, 0, 1);
    for (let j = 0; j < 22; j++) {
      const an = head + j * 0.09;
      if (an > 2.3) break;
      const k = 1 - j / 22;
      for (let n = 0; n < 1 + e.vol; n++) g.px(x + fx.dir * Math.cos(an) * (r - n * 1.5), y + Math.sin(an) * (r - n * 1.5), 1, 1, n ? fx.c : fx.c2, a * k);
    }
    g.glow(x + fx.dir * r * 0.4, y, r * 1.2, fx.c, 0.6 * a);
  },
  cut(e, fx, g, q, t) {
    const u = clamp((t - q[2]) / (q[3] - q[2]), 0, 1);
    const a = fade(u);
    const k = clamp(u * 3, 0, 1);
    const x0 = lgX(e, fx, q[4], q[5]);
    const y0 = q[6] * e.S + 6;
    const x1 = lerp(x0, lgX(e, fx, q[7], q[8]), k);
    const y1 = lerp(y0, q[9] * e.S + 6, k);
    for (let n = -e.vol; n <= e.vol; n++) g.line(x0, y0 + n, x1, y1 + n, n ? fx.c : fx.c2, a * (n ? 0.5 : 1));
    g.glow((x0 + x1) / 2, (y0 + y1) / 2, 12 * e.S, fx.c, 0.5 * a);
  },
  trail(e, fx, g, q, t) {
    for (let k = 5; k >= 1; k--) {
      const b = t - k * 0.045;
      if (b < q[2]) continue;
      const o = lgHero(e, fx, b);
      if (o.a > 0) g.hero(o.x, o.y, o.face < 0, fx.c, 0.34 * (1 - k / 6), o.pose);
    }
  },
  ground(e, fx, g, q, t, p, a) {
    const x0 = lgX(e, fx, q[4], q[5]);
    const xe = lgX(e, fx, q[6], q[7]);
    if (q[1] === 'rail') {
      const x1 = lerp(x0, xe, clamp((t - q[2]) / 0.3, 0, 1));
      g.line(x0, 1, x1, 1, '#c4ccda', a);
      const n = Math.floor(Math.abs(x1 - x0) / 4);
      for (let k = 0; k <= n; k++) g.px(x0 + sgn(x1 - x0) * k * 4, 0, 2, 1, '#8a5a34', a);
      return;
    }
    const x1 = (xe - x0) * (p.x - x0) > 0 ? (Math.abs(p.x - x0) < Math.abs(xe - x0) ? p.x : xe) : x0;
    const n = Math.floor(Math.abs(x1 - x0) / 3);
    for (let k = 0; k <= n; k++) {
      const x = x0 + sgn(x1 - x0) * k * 3;
      const f = 0.5 + 0.5 * Math.sin(k * 2.1 + t * 22);
      if (q[1] === 'dust') g.px(x, f * 3 * e.S, 2, 2, '#d8d0c0', 0.45 * a * (0.4 + k / (n + 1)));
      else if (q[1] === 'fire') { g.px(x, 0, 2, (1.5 + 4 * f) * e.S, '#ff7a2a', 0.8 * a); g.px(x, 0, 1, (1 + 2 * f) * e.S, '#ffe08a', a); } else g.px(x, f * 2, 2, 1, k % 2 ? fx.c : fx.c2, 0.8 * a);
      if (k % 5 === 0) g.glow(x, 2, 7 * e.S, q[1] === 'fire' ? '#ff7a2a' : fx.c, (q[1] === 'dust' ? 0.15 : 0.45) * a);
    }
  },
  portal(e, fx, g, q, t, p, a) {
    const x = lgX(e, fx, q[4], q[5]);
    const y = Math.min(q[6] * e.S, g.H - 8);
    const r = q[7] * e.S * easeOut(clamp((t - q[2]) / 0.15, 0, 1));
    const rx = q[6] > 20 ? r : r * 0.55;
    const ry = q[6] > 20 ? r * 0.3 : r;
    g.disc(x, y, Math.min(rx, ry), '#1a1030', 0.75 * a);
    g.ring(x, y, rx, ry, fx.c, a);
    g.ring(x, y, rx * 0.75, ry * 0.75, fx.c2, 0.7 * a, t * 8, t * 8 + 4);
    g.glow(x, y, r * 1.6, fx.c, 0.8 * a);
  },
  shoth(e, fx, g, q, t) {
    const o = lgHero(e, fx, q[2]);
    const x0 = o.x + o.face * 5;
    const y0 = o.y + 9;
    const x1 = lgX(e, fx, q[4], q[5]);
    const y1 = q[6] * e.S;
    const u = (t - q[2]) / (q[3] - q[2]);
    if (u < 0.35) g.glow(x0, y0, 6 * e.S, '#fff3a8', 0.8 * (1 - u / 0.35));
    lgShot(e, fx, g, q[1], lerp(x0, x1, u), lerp(y0, y1, q[1] === 'bomb' ? easeIn(u) : u), x1 - x0, y1 - y0, 1);
  },
  shot(e, fx, g, q, t) {
    const x0 = lgX(e, fx, q[4], q[5]);
    const x1 = lgX(e, fx, q[7], q[8]);
    const u = (t - q[2]) / (q[3] - q[2]);
    lgShot(e, fx, g, q[1], lerp(x0, x1, u), lerp(q[6], q[9], u) * e.S, x1 - x0, (q[9] - q[6]) * e.S, 1);
  },
  bigarrow(e, fx, g, q, t, p, a) {
    const u = easeIn(clamp((t - q[2]) / (q[3] - q[2]), 0, 1));
    const x0 = lgX(e, fx, q[4], q[5]);
    const x1 = lgX(e, fx, q[7], q[8]);
    const y0 = q[6] * e.S;
    const y1 = q[9] * e.S;
    const x = lerp(x0, x1, u);
    const y = lerp(y0, y1, u);
    const d = Math.hypot(x1 - x0, y1 - y0) || 1;
    const ux = (x1 - x0) / d;
    const uy = (y1 - y0) / d;
    const L = q[10] * e.S;
    for (let n = -1; n <= 1; n++) g.line(x - ux * L - uy * n, y - uy * L + ux * n, x + ux * L * 0.6 - uy * n, y + uy * L * 0.6 + ux * n, n ? fx.c : fx.c2, a);
    for (let k = 0; k < 5; k++) {
      const s = (5 - k) * 0.8 * e.S;
      const bx = x + ux * (L * 0.6 + k);
      const by = y + uy * (L * 0.6 + k);
      g.line(bx - uy * s, by + ux * s, bx + uy * s, by - ux * s, '#ffffff', a);
      const cx = x - ux * (L - k * 1.5);
      const cy = y - uy * (L - k * 1.5);
      g.line(cx - uy * 3 * e.S, cy + ux * 3 * e.S, cx + uy * 3 * e.S, cy - ux * 3 * e.S, fx.c, 0.8 * a);
    }
    g.glow(x, y, L * 1.2, fx.c, 0.7 * a);
  },
  muzzle(e, fx, g, q, t, p, a) {
    const x = lgX(e, fx, q[4], q[5]);
    const y = q[6] * e.S;
    const r = q[7] * e.S;
    g.disc(x, y, r * 0.5 * a, '#ffb84a', a);
    g.disc(x, y, r * 0.25 * a, '#ffffff', a);
    g.glow(x, y, r * 1.8, '#ffb84a', a);
  },
  rune(e, fx, g, q, t, p, a) {
    const x = lgX(e, fx, q[4], q[5]);
    const r = q[6] * e.S * easeOut(clamp((t - q[2]) / 0.25, 0, 1));
    g.ring(x, 2, r, r * 0.22, fx.c, 0.85 * a);
    g.ring(x, 2, r * 0.7, r * 0.15, fx.c2, 0.7 * a);
    for (let k = 0; k < 8; k++) {
      const an = t * 3 + (k * TAU) / 8;
      g.px(x + Math.cos(an) * r * 0.85, 2 + Math.sin(an) * r * 0.19, 1, 1 + 2 * e.S, fx.c2, a);
    }
    g.glow(x, 3, r * 1.1, fx.c, 0.5 * a);
  },
  swirl(e, fx, g, q, t, p, a) {
    const x = lgX(e, fx, q[4], q[5]);
    for (let k = 0; k < 24; k++) {
      const an = t * 14 + k * 0.6;
      const h = k * 1.1 * e.S;
      const r = (q[6] * e.S * (6 + k)) / 30;
      g.px(x + Math.cos(an) * r, h, 2, 1, k % 3 ? fx.c : fx.c2, 0.8 * a);
    }
    g.glow(x, 10 * e.S, q[6] * e.S, fx.c, 0.5 * a);
  },
  sparkle(e, fx, g, q, t) {
    for (let k = 1; k <= 14; k++) {
      const b = t - k * 0.04;
      if (b < q[2]) break;
      const o = lgHero(e, fx, b);
      const s = Math.sin(k * 7.3 + Math.floor(t * 10));
      g.px(o.x - fx.dir * 5 * e.S + s * 3, o.y + 1 - k * 0.5 + Math.cos(k * 3.1) * 3, 1, 1, k % 2 ? fx.c2 : fx.c, 1 - k / 15);
      if (k % 5 === 0) g.glow(o.x, o.y + 2, 7 * e.S, fx.c, 0.35 * (1 - k / 15));
    }
  },
  beamh(e, fx, g, q, t, p, a) {
    const u = clamp((t - q[2]) / (q[3] - q[2]), 0, 1);
    const x = lerp(lgX(e, fx, q[4], q[5]), lgX(e, fx, q[6], q[7]), u);
    const n = Math.ceil(1.5 * e.S);
    for (let k = -n; k <= n; k++) g.line(p.x + p.face * 5, p.y + 9, x + k, 0, k ? fx.c : '#ffffff', a * (k ? 0.55 : 1));
    g.disc(x, 1, 3 * e.S, fx.c2, a);
    g.glow(x, 2, 13 * e.S, fx.c, a);
    g.glow(p.x + p.face * 5, p.y + 9, 7 * e.S, fx.c2, 0.8 * a);
  },
  breath(e, fx, g, q, t, p, a) {
    const x0 = p.x + fx.dir * 14 * e.S;
    const y0 = p.y + 2 * e.S;
    const x1 = lgX(e, fx, q[4], q[5]) + fx.dir * 6;
    for (let k = 0; k < 26; k++) {
      const u = (k / 26 + t * 2.4) % 1;
      const r = (1 + 5 * u) * e.S;
      g.disc(lerp(x0, x1, u), lerp(y0, q[6], u) + Math.sin(k * 5 + t * 9) * r * 0.5, r * 0.55, k % 3 ? fx.c : fx.c2, a * (0.75 - 0.5 * u));
    }
    g.glow(x1, 4, 15 * e.S, fx.c, 0.85 * a);
    g.glow(x0, y0, 8 * e.S, fx.c2, 0.8 * a);
  },
  orbh(e, fx, g, q, t, p, a) {
    const x = p.x + fx.dir * q[4] * e.S;
    const y = p.y + q[5];
    const r = q[6] * e.S;
    if (q[1] === 'star') {
      g.disc(x, y, r * 0.6, fx.c, a);
      g.disc(x, y, r * 0.35, '#ffffff', a);
      for (let k = 0; k < 5; k++) {
        const an = t * 9 + (k * TAU) / 5;
        g.line(x, y, x + Math.cos(an) * r * 1.2, y + Math.sin(an) * r * 1.2, fx.c2, a);
      }
      g.glow(x, y, r * 2.4, fx.c, a);
      return;
    }
    g.disc(x, y, r, fx.c, 0.28 * a);
    g.ring(x, y, r, r, fx.c, a);
    for (let k = 0; k < 3; k++) g.ring(x, y, r * 0.8, r * 0.8, fx.c2, 0.8 * a, -t * 12 + k * 2.1, -t * 12 + k * 2.1 + 0.9);
    g.px(x - r * 0.4, y + r * 0.45, 2, 2, '#ffffff', a);
    g.glow(x, y, r * 1.6, fx.c, 0.55 * a);
  },
  /* 벼락: 하늘에서 땅까지 꺾이는 줄기 + 땅에 퍼지는 빛 */
  bolt(e, fx, g, q, t, p, a) {
    const x = lgX(e, fx, q[4], q[5]);
    const r = q[6] * e.S;
    const n = 8;
    const f = Math.floor(t * 20);
    let px = x + Math.sin(f * 3.7) * r * 0.6;
    let py = g.H;
    for (let k = 1; k <= n; k++) {
      const nx = k === n ? x : x + Math.sin(f * 5.3 + k * 2.9) * r * 0.45;
      const ny = g.H * (1 - k / n);
      for (let i = -1; i <= 1; i++) g.line(px + i, py, nx + i, ny, i ? fx.c : '#ffffff', a * (i ? 0.6 : 1));
      if (k === 3 || k === 5) g.line(nx, ny, nx + (k === 3 ? 1 : -1) * r * 0.6, ny - g.H / n, fx.c2, 0.7 * a);
      px = nx;
      py = ny;
    }
    g.ring(x, 1, r, r * 0.22, fx.c2, 0.8 * a);
    g.glow(x, 2, r * 1.6, fx.c, a);
    g.glow(x, g.H * 0.5, r * 1.2, fx.c, 0.45 * a);
  },
  /* 땅에서 솟는 가시 7개 (가운데가 가장 높다) */
  spikes(e, fx, g, q, t, p, a) {
    const x = lgX(e, fx, q[4], q[5]);
    const r = q[6] * e.S;
    for (let k = -3; k <= 3; k++) {
      const up = easeOut(clamp((t - q[2] - Math.abs(k) * 0.03) / 0.12, 0, 1));
      const h = q[7] * e.S * (1 - Math.abs(k) * 0.2) * up;
      const w = Math.max(1, r * 0.13);
      const cx = x + (k * r) / 3;
      for (let i = 0; i < 4; i++) g.px(cx - w * (1 - i / 4), (h * i) / 4, 2 * w * (1 - i / 4), h / 4 + 0.5, i < 2 ? fx.c : fx.c2, 0.9 * a);
      g.px(cx, h, 1, 1.5, '#ffffff', a * up);
    }
    g.glow(x, q[7] * e.S * 0.35, r * 1.3, fx.c, 0.75 * a);
  },
  /* 손에서 곧게 뻗는 굵은 광선 */
  laser(e, fx, g, q, t, p, a) {
    const x0 = p.x + p.face * 6;
    const y0 = p.y + 9;
    const x1 = lerp(x0, lgX(e, fx, q[4], q[5]), clamp((t - q[2]) / 0.08, 0, 1));
    const y1 = q[6] * e.S;
    const n = Math.ceil(2 * e.S);
    for (let k = -n; k <= n; k++) g.line(x0, y0 + k * 0.6, x1, y1 + k, Math.abs(k) < n * 0.5 ? '#ffffff' : fx.c, a * (Math.abs(k) < n * 0.5 ? 1 : 0.6));
    g.disc(x0, y0, 3 * e.S, fx.c2, a);
    for (let k = 0; k <= 3; k++) g.glow(lerp(x0, x1, k / 3), lerp(y0, y1, k / 3), 10 * e.S, fx.c, 0.7 * a);
  },
  /* 가운데를 겨누고 도는 무기들 (반지름 r0 → r1) */
  orbit(e, fx, g, q, t, p, a) {
    const x = lgX(e, fx, q[4], q[5]);
    const y = q[6] * e.S;
    const u = clamp((t - q[2]) / (q[3] - q[2]), 0, 1);
    const r = lerp(q[7], q[8], easeIn(u)) * e.S;
    g.ring(x, y, r, r * 0.75, fx.c, 0.5 * a);
    for (let k = 0; k < q[9]; k++) {
      const an = (k * TAU) / q[9] + u * 3;
      const deg = Math.atan2(-Math.sin(an) * 0.75, -Math.cos(an) * fx.dir) * (180 / Math.PI);
      lgWeapon(e, fx, g, x + Math.cos(an) * r, Math.max(3, y + Math.sin(an) * r * 0.75), deg, 0.8, 0.95 * a);
    }
  },
  /* 땅에 퍼지는 둥근 충격 + 반구 */
  nova(e, fx, g, q, t) {
    const u = clamp((t - q[2]) / (q[3] - q[2]), 0, 1);
    const a = fade(u);
    const x = lgX(e, fx, q[4], q[5]);
    const r = q[6] * e.S * easeOut(u);
    g.ring(x, 1, r, r * 0.25, fx.c2, a);
    g.ring(x, 1, r * 0.8, r * 0.2, fx.c, 0.8 * a);
    g.ring(x, 0, r * 0.9, r * 0.9, fx.c, 0.55 * a, 0, Math.PI);
    g.glow(x, 3, r * 1.3, fx.c, 0.8 * a);
  },
  /* 하늘에서 내려오는 빛기둥 */
  col(e, fx, g, q, t, p, a) {
    const x = lgX(e, fx, q[4], q[5]);
    const w = q[6] * e.S * easeOut(clamp((t - q[2]) / 0.14, 0, 1)) * (0.9 + 0.1 * Math.sin(t * 40));
    g.px(x - w / 2, 0, w, g.H, fx.c, 0.4 * a);
    g.px(x - w / 3.2, 0, w / 1.6, g.H, fx.c2, 0.6 * a);
    g.px(x - w / 8, 0, w / 4, g.H, '#ffffff', 0.9 * a);
    for (let k = 0; k < 8; k++) g.px(x + Math.sin(k * 2.4) * w * 0.7, (k * 6 + t * 60) % g.H, 1, 2, fx.c2, a);
    g.glow(x, 4, w * 1.3, fx.c, a);
    g.glow(x, g.H * 0.6, w, fx.c, 0.5 * a);
  },
  /* 한 색으로 빛나는 분신 (q[1] = 자세) */
  clone(e, fx, g, q, t, p, a) {
    const x = lgX(e, fx, q[4], q[5]);
    const y = Math.min(q[6] * e.S, LG_TOP);
    g.hero(x, y, q[7] * fx.dir < 0, fx.c, 0.8 * a, q[1]);
    g.glow(x, y + 7, 11, fx.c, 0.5 * a);
  },
  comet(e, fx, g, q, t) {
    for (let k = 9; k >= 1; k--) {
      const b = t - k * 0.03;
      if (b < q[2]) continue;
      const o = lgHero(e, fx, b);
      g.disc(o.x, o.y + 6, 3.2 * e.S * (1 - k / 11), k % 2 ? fx.c : fx.c2, 0.6 * (1 - k / 11));
      if (k % 3 === 0) g.glow(o.x, o.y + 6, 9 * e.S, fx.c, 0.4 * (1 - k / 11));
    }
  },
};
/** 그림 종류 (점검용) */
export const LEGEND_DRAWS = Object.keys(LG_DRAW);
