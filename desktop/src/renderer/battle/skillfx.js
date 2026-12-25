// 필드 스킬(자동 시전 84종) · 기본 공격 투사체. Windows 작업표시줄 필드(battle.js)와 안드로이드 네이티브 필드(SkillFx.java)가 같은 규칙을 쓴다.
// 스킬마다 동작표(core/job-moves.js · legend-moves.js)가 하나씩 있고, 여기서 시각에 맞춰 용사를 움직이고 · 때리고 · 그린다.
// 조각(ent)은 둘뿐: lg(동작표 재생) · boom(폭발 그림)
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

import { skillWeaponStub } from '../../core/legend-skills.js';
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
  const mech = 'legend';
  return {
    mech, lg, name: a.name || '', c: a.color || '#ffffff', c2: a.color2 || '#ffffff', mult: a.mult || 1,
    x: o.x, ox: o.x, dir, tx: o.tx ?? near[0], near, hand: o.hand ?? 11, reach: a.reach || 60,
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
const aimX = (fx, f) => (f ? f.x : fx.tx);
/** 시전한 쪽에서 앞으로 lo~hi 사이로 맞춘 x */
function along(fx, x, lo, hi) { return fx.x + fx.dir * clamp((x - fx.x) * fx.dir, lo, hi); }
function inside(w, x, pad = 6) { const b = w.bounds(); return clamp(x, b[0] + pad, b[1] - pad); }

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
function setMv(fx, x, y, pose, a = 1, face = fx.dir) { fx.mv = { x, y, pose, a, face }; }

const CAST = {};

/* ───────────── 조각 진행 ───────────── */

const STEP = {};
const DRAW = {};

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
/** 원거리 평타가 나가는 자리 (쏘는 자세 atk1): 총구 · 활에 메긴 화살촉 · 지팡이 끝 */
export const SHOT_FROM = { bullet: [12, 5], arrow: [15, 5], magic: [13, 3] };
/** 쏘는 자리. 적이 총구보다 가까이 붙어 있으면 적 앞에서 (gap = 적까지 거리) */
export function shotFrom(proj, x, y, dir, gap = Infinity) {
  const [o, up] = SHOT_FROM[proj] || SHOT_FROM.arrow;
  return { x: x + dir * Math.max(3, Math.min(o, gap)), y: y + up };
}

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

/* ───────────── 직업 스킬 · 전설 무기 고유 스킬: 동작표 재생 (legend-skills.js · job-moves.js, 안드로이드 LegendFx.java 와 같은 식) ───────────── */

CAST.legend = (fx, w) => {
  const a = fx.lg;
  const f = firstFoe(fx, w);
  const tx = aimX(fx, f);
  const stub = skillWeaponStub(a);
  const x1 = fx.boss ? tx : inside(w, along(fx, tx, 16, fx.reach));
  ent(fx, 'lg', a.lg || '', 0, {
    x0: fx.x, x1, S: a.scale || 1, vol: a.vol || 1, T: a.seq.T, seq: a.seq, hi: 0, b: w.bounds(), pil: [], tip: a.tip || null,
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
  // 직업 스킬은 용사가 제자리에서: 몸은 건드리지 않고, 손의 자리만 지금 용사를 따라간다
  const still = Boolean(fx.lg.still);
  if (still) e.x0 = fx.ox;
  const back = fx.boss && !still ? 0.3 : 0;
  if (t >= e.T + back) return false;
  const p = lgHero(e, fx, Math.min(t, e.T));
  if (still) fx.mv = null;
  else if (t > e.T) setMv(fx, lerp(p.x, e.x0, (t - e.T) / back), 0, Math.floor(t * 14) % 2 ? 'walk0' : 'walk1', 1, p.x > e.x0 ? -1 : 1);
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
      if (fx.lg.pil !== false) e.pil.push([t, x, r], [t + 0.1, x - r * 0.8, r * 0.5], [t + 0.1, x + r * 0.8, r * 0.5]);
    } else if (e.vol === 2 && fx.lg.pil !== false) e.pil.push([t, x, r * 0.7]);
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
/** 그림 이름 뒤에 ':장면1,장면2'가 붙으면 그 장면을 번갈아 그린다 */
function lgSprite(e, fx, g, art, t, x, y, flip, a, sc) {
  const [name, fr] = art.split(':');
  const f = fr ? fr.split(',') : ['a', 'b'];
  g.spriteS(name, f[Math.floor(t * 12) % f.length], x, y, flip, a, sc);
}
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

/** 덩어리 색 [몸, 밝은 곳, 꼬리, 테두리] */
const LG_METEOR = {
  fire: ['#c2401a', '#ffb347', '#ff7a2a', '#ffe08a'], ice: ['#7fc0f0', '#e8f8ff', '#a8dcff', '#ffffff'],
  iron: ['#4a5160', '#8f9ab0', '#8a93a5', '#d5dcea'], rock: ['#6e5a48', '#a68c70', '#b09a80', '#d8c8a8'],
  dark: ['#1a1030', '#3a2060', '#7a4ad0', '#c8a0ff'],
};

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
  /* 날아가는 그림 (늑대 · 불사조 · 폭격기 · 거대한 망치 …) */
  fly(e, fx, g, q, t, p, a) {
    const v = clamp((t - q[2]) / (q[3] - q[2]), 0, 1);
    const u = q[11] === 1 ? easeOut(v) : q[11] === 2 ? easeIn(v) : v;
    const x = lerp(lgX(e, fx, q[4], q[5]), lgX(e, fx, q[7], q[8]), u);
    const y = lerp(q[6], q[9], u) * e.S;
    const k = q[10] * e.S;
    lgSprite(e, fx, g, q[1], t, x, y, q[12] * fx.dir < 0, clamp((t - q[2]) / 0.05, 0, 1), k);
    g.glow(x, y + 5 * k, 11 * k, fx.c, 0.5 * a);
  },
  /* 꼬리를 끄는 큰 덩어리: 운석 · 포탄 · 빙산 · 바위 · 마력 */
  meteor(e, fx, g, q, t, p, a) {
    const M = LG_METEOR[q[1]] || [fx.c, fx.c2, fx.c, fx.c];
    // 떨어지는 것은 땅에 닿는 순간까지 또렷하고, 튀어 오르는 조각만 서서히 사라진다
    if (q[9] <= q[6]) a = clamp((t - q[2]) / 0.08, 0, 1);
    const v = clamp((t - q[2]) / (q[3] - q[2]), 0, 1);
    const x0 = lgX(e, fx, q[4], q[5]);
    const x1 = lgX(e, fx, q[7], q[8]);
    const at = (u) => [lerp(x0, x1, u), lerp(q[6], q[9], u) * e.S];
    const r = q[10] * e.S;
    const far = Math.hypot(x1 - x0, (q[9] - q[6]) * e.S);
    if (far > 1) for (let k = 7; k >= 1; k--) {
      const u = v - (k * r * 0.45) / far;
      if (u < 0) continue;
      const [tx, ty] = at(u);
      g.disc(tx, ty, r * (1 - k / 9), k % 2 ? M[2] : M[3], 0.45 * (1 - k / 9) * a);
    }
    const [x, y] = at(v);
    g.glow(x, y, r * 2.2, M[2], 0.8 * a);
    const lump = q[1] === 'rock' || q[1] === 'ice';
    // 바위 · 얼음은 울퉁불퉁하게
    if (lump) for (let k = 0; k < 6; k++) g.disc(x + Math.cos(k * 1.05 + 0.4) * r * 0.62, y + Math.sin(k * 1.05 + 0.4) * r * 0.62, r * (k % 2 ? 0.46 : 0.58), k % 3 ? M[0] : M[2], a);
    g.disc(x, y, lump ? r * 0.8 : r, M[0], a);
    g.disc(x - r * 0.18 * fx.dir, y + r * 0.2, r * 0.66, M[1], 0.9 * a);
    for (let k = 0; k < 4; k++) g.px(x + Math.cos(k * 1.9 + 1) * r * 0.5, y + Math.sin(k * 2.7) * r * 0.5, Math.max(1, r * 0.22), Math.max(1, r * 0.16), k % 2 ? M[0] : M[3], 0.8 * a);
    if (!lump) g.ring(x, y, r, r, M[3], 0.8 * a);
  },
  /* 타오르는 불바다 (스킬 색 불꽃 혀) */
  flame(e, fx, g, q, t, p, a) {
    const x = lgX(e, fx, q[4], q[5]);
    const r = q[6] * e.S;
    const gr = easeOut(clamp((t - q[2]) / 0.16, 0, 1));
    const n = Math.max(3, Math.round(r / 2.5));
    for (let k = -n; k <= n; k++) {
      const c = 1 - Math.abs(k) / (n + 1);
      const h = q[7] * e.S * gr * (0.25 + 0.75 * c) * (0.72 + 0.28 * Math.sin(t * 19 + k * 2.3));
      const cx = x + (k * r) / n;
      const wv = Math.sin(t * 11 + k) * 1.5;
      const w = Math.max(1.5, (r / n) * 1.3);
      g.px(cx - w / 2, 0, w, h * 0.5, fx.c, 0.75 * a);
      g.px(cx - w / 3 + wv * 0.5, h * 0.5, w * 0.67, h * 0.3, fx.c, 0.65 * a);
      g.px(cx - w / 6 + wv, h * 0.8, w / 3, h * 0.2, fx.c2, 0.7 * a);
      g.px(cx - w / 4, 0, w / 2, h * 0.42 * c, fx.c2, 0.85 * a);
    }
    g.glow(x, q[7] * e.S * 0.3, r * 1.5, fx.c, 0.8 * a);
    g.glow(x, q[7] * e.S * 0.7, r, fx.c, 0.45 * a);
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
    const x1 = fx.lg.still ? xe : (xe - x0) * (p.x - x0) > 0 ? (Math.abs(p.x - x0) < Math.abs(xe - x0) ? p.x : xe) : x0;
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
    const x0 = o.x + o.face * (e.tip ? e.tip[0] : 5);
    const y0 = o.y + (e.tip ? e.tip[1] : 9);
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
    const hx = p.x + p.face * (e.tip ? e.tip[0] : 5);
    const hy = p.y + (e.tip ? e.tip[1] : 9);
    for (let k = -n; k <= n; k++) g.line(hx, hy, x + k, 0, k ? fx.c : '#ffffff', a * (k ? 0.55 : 1));
    g.disc(x, 1, 3 * e.S, fx.c2, a);
    g.glow(x, 2, 13 * e.S, fx.c, a);
    g.glow(hx, hy, 7 * e.S, fx.c2, 0.8 * a);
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
    const x0 = p.x + p.face * (e.tip ? e.tip[0] : 6);
    const y0 = p.y + (e.tip ? e.tip[1] : 9);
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
