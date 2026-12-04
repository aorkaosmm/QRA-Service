// 사냥터 단계 몬스터 · 보스 그림: 원거리 몬스터 투사체, 보스 스킬 예고와 효과 (광원 포함).
// 좌표는 도트, y = 땅에서 위로. g = 그리기 도구 { px, glow, line, ring, disc, H } (battle.js 의 G).
// 안드로이드 StageFx.java 가 같은 그림을 그린다 (같은 순서 · 같은 값).

const TAU = Math.PI * 2;
const clamp01 = (u) => Math.max(0, Math.min(1, u));
/** 정해진 값의 흔들림 (같은 입력 → 같은 값, 두 필드가 같은 모양) */
export function noise(a) {
  const v = Math.sin(a * 12.9898) * 43758.5453;
  return v - Math.floor(v);
}

/* ── 원거리 몬스터 투사체 ─────────────────────────── */

export function drawMobShot(s, g) {
  const d = s.vx < 0 ? -1 : 1;
  if (s.glow > 0) g.glow(s.x, s.y, s.glow, s.color, 0.7);
  switch (s.kind) {
    case 'sting':
      g.line(s.x - d * 3, s.y, s.x - d, s.y, '#3a2a1a', 1);
      g.px(s.x, s.y, 1, 1, s.color, 1);
      break;
    case 'ice':
      g.line(s.x - d * 4, s.y, s.x - d, s.y, s.color, 0.9);
      g.px(s.x, s.y, 1, 1, '#ffffff', 1);
      g.px(s.x - d * 2, s.y + 1, 1, 1, '#ffffff', 0.6);
      break;
    case 'spark':
      g.px(s.x, s.y, 1, 1, '#ffffff', 1);
      g.px(s.x - d, s.y + (Math.floor(s.t * 30) % 2 ? 1 : -1), 1, 1, s.color, 1);
      g.px(s.x - d * 2, s.y, 1, 1, s.color, 0.7);
      break;
    case 'seed':
    case 'rock':
    case 'poison':
      g.px(s.x - 1, s.y - 1, 2, 2, s.color, 1);
      g.px(s.x - 1, s.y, 1, 1, '#ffffff', 0.55);
      if (s.kind === 'rock') g.px(s.x, s.y - 1, 1, 1, '#6a5c4a', 1);
      if (s.kind === 'seed') g.px(s.x, s.y - 1, 1, 1, '#3f8f48', 1);
      break;
    default: {
      // 빛 구슬 (저주 · 불 · 어둠 · 심연)
      g.disc(s.x, s.y, s.size >= 3 ? 2 : 1.5, s.color, 1);
      g.px(s.x, s.y, 1, 1, s.kind === 'dark' || s.kind === 'abyss' ? '#efe2ff' : '#ffffff', 1);
      g.px(s.x - d * 2, s.y, 1, 1, s.color, 0.5);
    }
  }
}

/** 투사체가 용사에게 맞은 자리 */
export function drawMobHit(x, y, color, u, g) {
  const a = 1 - clamp01(u);
  g.ring(x, y, 2 + 4 * u, 2 + 4 * u, color, a);
  g.px(x, y, 1, 1, '#ffffff', a);
  g.glow(x, y, 6, color, 0.6 * a);
}

/* ── 보스 스킬 예고 (힘 모으기 + 맞을 자리 표시) ───────────────── */

/** 땅 위 띠 (x0~x1, 높이 0~hgt) */
function band(g, x0, x1, hgt, color, a) {
  if (x1 < x0) [x0, x1] = [x1, x0];
  g.px(x0, 0, x1 - x0 + 1, hgt, color, a);
}

/**
 * b = 보스 { x, y, size, face }, c = 시전 { t, dir, spots }, sk = 스킬 (field-stages.js), wide = 필드 폭
 */
export function drawTele(b, c, sk, g, wide) {
  const u = clamp01(c.t / Math.max(0.1, sk.tele));
  const blink = 0.55 + 0.45 * Math.sin(c.t * 18);
  const col = sk.color;
  const cy = b.y + 7 * b.size;
  g.glow(b.x, cy, 8 + 10 * u, col, 0.25 + 0.45 * u);
  switch (sk.kind) {
    case 'nova': {
      const R = sk.radius;
      band(g, b.x - R, b.x + R, 1, col, (0.15 + 0.25 * u) * blink);
      g.px(b.x - R, 0, 1, 4, col, blink);
      g.px(b.x + R, 0, 1, 4, col, blink);
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * TAU + c.t * 3;
        const rr = 4 + (R - 4) * (1 - u);
        g.px(b.x + Math.cos(a) * rr, cy + Math.sin(a) * rr * 0.45, 1, 1, i % 2 ? '#ffffff' : col, 0.85);
      }
      break;
    }
    case 'charge': {
      for (let k = 0; k < 6; k++) {
        const x = b.x + c.dir * (6 * b.size + k * 7 + ((c.t * 28) % 7));
        g.px(x, 1, 2, 1, col, (0.35 + 0.55 * u) * (1 - k / 7));
        g.px(x + c.dir, 2, 1, 1, col, (0.35 + 0.55 * u) * (1 - k / 7));
      }
      break;
    }
    case 'drop': {
      const meteor = sk.obj === 'meteor';
      for (const x of c.spots) {
        const rr = sk.radius * (0.35 + 0.65 * u);
        band(g, x - rr, x + rr, 1, '#000000', 0.2 + 0.25 * u);
        g.ring(x, 1, sk.radius, 1.3, col, 0.55 * blink);
        if (meteor) g.glow(x, g.H - 2, 6 + 10 * u, col, 0.55 * u);
      }
      break;
    }
    case 'pool':
      for (const x of c.spots) {
        g.ring(x, 0.5, sk.radius, 1, col, 0.6 * blink);
        g.px(x, 1, 1, 1, col, 0.8 * u);
      }
      break;
    case 'tornado':
      for (let i = 0; i < 4; i++) {
        const a0 = c.t * 9 + i * 1.3;
        g.ring(b.x + c.dir * 8, 2 + i * 2, 3 + i, 1, col, 0.6 * u, a0, a0 + 3.4);
      }
      break;
    case 'spikes':
      for (let i = 0; i < sk.count; i++) {
        const x = b.x + c.dir * (12 + i * sk.step);
        const on = u * sk.count > i;
        g.px(x - 1, 0, 3, 1, col, (on ? 0.9 : 0.3) * blink);
        if (on) g.px(x + (i % 2 ? 1 : -1), 1, 1, 1, '#ffffff', 0.7);
      }
      break;
    case 'summon':
      for (const x of c.spots) {
        g.ring(x, 1, 7, 2, col, 0.6 + 0.3 * blink);
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * TAU + c.t * 4;
          g.px(x + Math.cos(a) * 7, 1 + Math.sin(a) * 2, 1, 1, '#ffffff', 0.8);
        }
        g.glow(x, 2, 6, col, 0.45 * u);
      }
      break;
    case 'bolt':
      for (const x of c.spots) {
        g.ring(x, 1, sk.radius, 1.2, col, 0.6 * blink);
        g.px(x, 0, 1, 3, col, blink);
        g.px(x - 6, g.H - 4, 12, 3, '#5a5f7a', 0.75);
        g.px(x - 4, g.H - 2, 8, 2, '#767c9a', 0.75);
        if (noise(Math.floor(c.t * 20) + x) > 0.72) g.glow(x, g.H - 3, 8, col, 0.7);
      }
      break;
    case 'beam': {
      const x0 = b.x + c.dir * 8 * b.size * 0.5;
      const x1 = c.dir > 0 ? wide + 2 : -2;
      const y = Math.max(2, sk.height / 2);
      g.line(x0, y, x1, y, col, (0.25 + 0.5 * u) * blink);
      g.glow(x0, y, 4 + 10 * u, col, 0.4 + 0.5 * u);
      break;
    }
    default:
  }
}

/* ── 보스 스킬 효과 (hazard) ─────────────────────── */

/**
 * z.kind: nova(폭발) · drop(떨어지는 바위/운석) · glob(독액 덩이) · pool(독 웅덩이) · tornado(회오리) ·
 *   spike(얼음 가시) · bolt(낙뢰) · beam(광선) · rise(소환 빛)
 */
export function drawHazard(z, g, wide) {
  switch (z.kind) {
    case 'nova': {
      const u = clamp01(z.t / z.life);
      const r = 4 + (z.r - 4) * (1 - (1 - clamp01(z.t / 0.3)) ** 2);
      const a = 1 - u;
      g.glow(z.x, z.y, r * 1.2, z.color, 0.8 * a);
      band(g, z.x - r, z.x + r, 2, z.color, 0.45 * a);
      g.ring(z.x, z.y, r, r * 0.55, z.color, a);
      g.ring(z.x, z.y, r * 0.7, r * 0.4, '#ffffff', 0.6 * a);
      break;
    }
    case 'drop': {
      const meteor = z.obj === 'meteor';
      if (z.hitT >= 0) {
        // 땅에 부딪힌 자리
        const u = clamp01(z.hitT / 0.45);
        const a = 1 - u;
        g.ring(z.x, 1, z.r * (0.6 + 0.8 * u), 2 + 2 * u, meteor ? '#ffd08a' : z.color, a);
        g.glow(z.x, 2, meteor ? 18 : 8, z.color, (meteor ? 0.95 : 0.5) * a);
        if (meteor) band(g, z.x - z.r, z.x + z.r, 2, '#ff7a2a', 0.5 * a);
        break;
      }
      if (z.t < z.delay) break;
      const near = clamp01(1 - z.y / (g.H + 10));
      band(g, z.x - z.r * near, z.x + z.r * near, 1, '#000000', 0.3 * near);
      if (meteor) {
        g.line(z.x, z.y, z.x - 3, z.y + 8, '#ffd08a', 0.6);
        g.glow(z.x, z.y, 14, z.color, 0.9);
        g.disc(z.x, z.y, 4, '#ff7a2a', 1);
        g.disc(z.x, z.y, 2.5, '#ffd08a', 1);
        g.px(z.x, z.y, 1, 1, '#ffffff', 1);
      } else {
        g.line(z.x, z.y + 3, z.x, z.y + 7, '#ffffff', 0.35);
        g.disc(z.x, z.y, 2.5, '#9a8a74', 1);
        g.px(z.x - 1, z.y, 2, 1, '#d6c8b0', 1);
        g.px(z.x + 1, z.y - 2, 1, 1, '#6a5c4a', 1);
      }
      break;
    }
    case 'glob':
      g.glow(z.x, z.y, 4, z.color, 0.6);
      g.disc(z.x, z.y, 1.5, z.color, 1);
      g.px(z.x, z.y, 1, 1, '#ffffff', 0.7);
      break;
    case 'pool': {
      const a = clamp01(z.t / 0.15) * clamp01((z.life - z.t) / 0.5);
      band(g, z.x - z.r, z.x + z.r, 1, z.color, 0.75 * a);
      band(g, z.x - z.r + 2, z.x + z.r - 2, 2, z.color, 0.4 * a);
      for (let k = 0; k < 4; k++) {
        const bt = (z.t * 1.4 + noise(k + z.seed)) % 1;
        const bx = z.x - z.r + 2 + noise(k * 7 + z.seed) * (2 * z.r - 4);
        g.px(bx, 1 + bt * 4, 1, 1, '#ffffff', a * (1 - bt));
      }
      g.glow(z.x, 1, z.r + 2, z.color, 0.35 * a);
      break;
    }
    case 'tornado': {
      const a = clamp01(z.t / 0.2) * clamp01((z.life - z.t) / 0.3);
      for (let yy = 0; yy < 16; yy++) {
        const wy = (z.w / 2) * (0.35 + (0.65 * yy) / 15);
        const off = Math.sin(z.t * 14 + yy * 0.8) * 1.5;
        g.px(z.x + off - wy, yy, wy * 2, 1, z.color, 0.35 * a);
        g.px(z.x + off + Math.sin(z.t * 20 + yy) * wy * 0.8, yy, 1, 1, '#ffffff', 0.7 * a);
      }
      g.glow(z.x, 7, 10, z.color, 0.3 * a);
      break;
    }
    case 'spike': {
      const k = z.t - z.delay;
      if (k < 0) break;
      const hgt = k < 0.08 ? 10 * (k / 0.08) : k < 0.45 ? 10 : 10 * (1 - (k - 0.45) / 0.15);
      for (let yy = 0; yy < hgt; yy++) {
        const w = Math.max(1, Math.round((1 - yy / 10) * 4));
        g.px(z.x - w / 2, yy, w, 1, z.color, 1);
        if (yy % 2 === 0) g.px(z.x - w / 2, yy, 1, 1, '#ffffff', 0.8);
      }
      if (k < 0.25) g.glow(z.x, 3, 7, z.color, 0.6 * (1 - k / 0.25));
      break;
    }
    case 'bolt': {
      const k = z.t - z.delay;
      if (k < 0) break;
      const a = 1 - clamp01(k / 0.3);
      let x = z.x;
      for (let yy = g.H; yy > 0; yy -= 3) {
        const nx = z.x + (noise(yy * 0.37 + z.seed + Math.floor(k * 30)) - 0.5) * 4;
        g.line(x, yy, nx, yy - 3, '#ffffff', a);
        g.line(x + 1, yy, nx + 1, yy - 3, z.color, 0.8 * a);
        x = nx;
      }
      g.glow(z.x, 1, 10, z.color, a);
      g.glow(z.x, g.H / 2, 8, z.color, 0.5 * a);
      break;
    }
    case 'beam': {
      const a = clamp01(z.t / 0.08) * clamp01((z.life - z.t) / 0.2);
      const x1 = z.dir > 0 ? wide + 2 : -2;
      band(g, z.x, x1, z.hgt, z.color, 0.55 * a);
      g.px(Math.min(z.x, x1), z.hgt * 0.35, Math.abs(x1 - z.x), Math.max(1, z.hgt * 0.3), '#ffffff', 0.85 * a);
      for (let x = Math.min(z.x, x1); x < Math.max(z.x, x1); x += 12) g.glow(x, z.hgt / 2, z.hgt, z.color, 0.35 * a);
      for (let i = 0; i < 6; i++) {
        const fx = z.x + z.dir * noise(i + Math.floor(z.t * 24)) * Math.abs(x1 - z.x);
        g.px(fx, z.hgt, 2, 1, '#ffffff', 0.8 * a);
      }
      break;
    }
    case 'rise': {
      const u = clamp01(z.t / z.life);
      g.glow(z.x, 3, 8, z.color, 0.7 * (1 - u));
      g.ring(z.x, 1, 7 * (1 - u * 0.5), 2, z.color, 1 - u);
      for (let k = 0; k < 4; k++) g.px(z.x - 4 + k * 3, 2 + u * 10 + k, 1, 1, '#ffffff', 1 - u);
      break;
    }
    default:
  }
}
