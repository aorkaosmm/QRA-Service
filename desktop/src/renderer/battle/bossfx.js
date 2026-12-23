// 보스의 빛: 보스마다 다른 오라 + 범위 스킬의 빛 (바닥 범위 표시 → 기 모으기 → 터지는 빛기둥 · 충격파 → 남은 불티).
// 그리기는 g 가 맡는다: g.px(x, y, 가로, 세로, 색, 진하기) · g.glow(x, y, 반지름, 색, 진하기). y 는 아래로 +.
// 안드로이드 BossFx.java 가 한 줄씩 같은 식이다.

export const AURA_RAINBOW = ['#ff4d6d', '#ff9f43', '#ffd447', '#6fdc8c', '#4aa8ff', '#c07bff'];
/** 스킬이 터지는 때 (시작부터 초) */
export const BURST_AT = { orb: 1.1, rain: 1.0, pillar: 0.9, bolt: 0.95, beam: 0.9, wave: 1.15, cloud: 0.85, shock: 0.95, pool: 0.9, slam: 1.05, dash: 1.0 };

const TAU = Math.PI * 2;
const frac = (v) => v - Math.floor(v);
const mod = (a, n) => ((a % n) + n) % n;
const clamp01 = (v) => Math.max(0, Math.min(1, v));

/**
 * 보스 오라. (bx, cy) 몸 가운데 · gy 땅 · w 몸 너비. front = false 는 몸 뒤, true 는 몸 앞에 그린다.
 * kind: fire 불꽃 · spark 전기 · frost 눈결정 · dark 어둠 소용돌이 · water 물방울 · spore 포자 · holy 빛살 · prism 무지개
 */
export function bossAura(g, bx, cy, gy, w, t, kind, c, d, front) {
  const p = 0.5 + 0.5 * Math.sin(t * 2.4);
  const tint = (i) => (kind === 'prism' ? AURA_RAINBOW[mod(i + Math.floor(t * 5), 6)] : i % 2 ? d : c);
  const R = w / 2;
  if (!front) {
    // 몸 뒤 후광 두 겹 + 발밑 빛 웅덩이
    g.glow(bx, cy, R + 12 + 3 * p, tint(0), 0.42 + 0.16 * p);
    g.glow(bx, cy, R + 1, tint(1), 0.4);
    g.px(bx - R - 5, gy - 1, w + 10, 2, tint(0), 0.3 + 0.2 * p);
    g.px(bx - R + 2, gy - 2, w - 4, 1, tint(1), 0.3 + 0.2 * p);
    if (kind === 'holy' || kind === 'prism' || kind === 'fire') {
      // 천천히 도는 빛살
      for (let k = 0; k < 8; k++) {
        const a = t * 0.5 + (k * TAU) / 8;
        for (let j = 0; j < 7; j++) {
          const r = R - 4 + j * 3;
          g.px(bx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.85, 2, 2, tint(k), 0.5 * (1 - j / 7));
        }
      }
    }
  }
  for (let i = front ? 1 : 0; i < 14; i += 2) {
    const q = frac(t * (kind === 'water' || kind === 'spore' ? 0.45 : 0.8) + i * 0.618);
    const side = mod(i * 37, 41) / 40 - 0.5; // -0.5 ~ 0.5
    const x0 = bx + side * (w + 10);
    const fade = Math.min(1, q * 5) * (1 - q);
    switch (kind) {
      case 'fire': {
        const s = q < 0.4 ? 3 : q < 0.7 ? 2 : 1;
        g.px(x0 + Math.sin(t * 6 + i) * 2, gy - 3 - q * 46, s, s + 1, q < 0.35 ? d : c, Math.min(1, fade * 1.6));
        break;
      }
      case 'spark': {
        // 셋 중 하나만 번쩍, 줄기마다 다른 모양
        const n = Math.floor(t * 9 + i * 0.37) * 13 + i * i * 5;
        if (mod(n, 3) !== 0) break;
        let x = bx + (mod(n * 29, 41) / 40 - 0.5) * (w + 14);
        let y = gy - 6 - mod(n * 17, 34);
        for (let j = 0; j < 5; j++) {
          const nx = x + mod(n * 5 + j * j * 3 + j * i, 9) - 4;
          g.px(Math.min(x, nx), y, Math.abs(nx - x) + 1, 1, j % 2 ? '#ffffff' : c, 0.9);
          g.px(nx, y, 1, 3, d, 0.9);
          x = nx;
          y += 3;
        }
        break;
      }
      case 'frost': {
        const x = x0 + Math.sin(t * 2 + i) * 3;
        const y = gy - 48 + q * 46;
        g.px(x - 1, y, 3, 1, d, Math.min(1, fade * 2.4));
        g.px(x, y - 1, 1, 3, '#ffffff', Math.min(1, fade * 2.4));
        break;
      }
      case 'dark': {
        // 바깥에서 몸으로 빨려 드는 소용돌이
        const a = i * 0.9 + t * 1.8 + q * 2;
        const r = (R + 12) * (1 - q) + 5;
        const s = q < 0.5 ? 3 : 2;
        g.px(bx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.7, s, s, i % 3 ? c : d, Math.min(1, fade * 2.6));
        break;
      }
      case 'water': {
        const x = x0 + Math.sin(t * 3 + i) * 2;
        const y = gy - 4 - q * 44;
        g.px(x, y, 3, 3, c, Math.min(1, fade * 1.6));
        g.px(x, y, 1, 1, '#ffffff', Math.min(1, fade * 2.4));
        break;
      }
      case 'spore': {
        const x = x0 + Math.sin(t * 1.4 + i * 2) * 6;
        const y = gy - 4 - q * 44;
        if (i % 4 < 2) g.glow(x + 1, y + 1, 5, c, fade);
        g.px(x, y, 2, 2, i % 3 ? d : c, Math.min(1, fade * 2.4));
        break;
      }
      default: {
        // holy · prism: 몸 둘레를 도는 빛 알갱이 (앞뒤로 나눠 그려 감싸 도는 것처럼)
        const a = (i / 14) * Math.PI + t * 1.6;
        const s = mod(Math.floor(a / Math.PI), 2) ? -1 : 1;
        const x = bx + Math.cos(a) * s * (R + 6);
        const y = cy + 6 + (front ? 1 : -1) * Math.abs(Math.sin(a)) * 8 - (i % 4) * 4;
        g.px(x, y, 2, 2, tint(i), 0.9);
        g.px(x, y, 1, 1, '#ffffff', 0.9);
      }
    }
  }
}

/**
 * 범위 스킬의 빛 (용사 · 파티원 앞). lo ~ hi 범위 · bx, cy 보스 몸 가운데 · gy 땅 · top 천장.
 * mt 스킬 시작부터 초 · hit 터지는 때 · tint(i) 색
 */
export function bossArea(g, lo, hi, bx, cy, gy, top, mt, hit, tint) {
  const w = hi - lo;
  const mid = (lo + hi) / 2;
  if (mt < hit) {
    // 바닥 범위 표시: 가운데부터 차오르고, 다 차면 터진다. 양 끝엔 빛 울타리
    const u = clamp01((mt - 0.1) / (hit - 0.1));
    const blink = 0.5 + 0.2 * Math.sin(mt * 22);
    g.px(lo, gy - 1, w, 2, tint(0), 0.35 + 0.2 * blink);
    g.px(mid - (w / 2) * u, gy - 2, w * u, 3, tint(1), 0.55 + 0.3 * blink);
    for (let j = 0; j < 7; j++) {
      const a = (1 - j / 7) * (0.25 + 0.45 * u);
      g.px(lo, gy - 4 - j * 3, 2, 3, tint(j), a);
      g.px(hi - 2, gy - 4 - j * 3, 2, 3, tint(j), a);
      g.px(lo + 2, gy - 4 - j * 3, w - 4, 3, tint(j), a * 0.22);
    }
    // 보스 몸으로 빛이 모인다
    const k = clamp01(mt / 0.7);
    g.glow(bx, cy, 14 + 20 * k, tint(0), 0.3 + 0.4 * k);
    for (let i = 0; i < 10; i++) {
      const q = frac(mt * 2.2 + i * 0.37);
      const a = (i * TAU) / 10 + mt * 2;
      const r = 34 * (1 - q);
      g.px(bx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.8, 2, 2, i % 2 ? '#ffffff' : tint(i), 0.9 * q);
    }
    return;
  }
  const e = clamp01((mt - hit) / 0.6);
  if (e < 1) {
    const f = 1 - e;
    // 범위 전체가 번쩍 → 커지는 빛 + 빛기둥 여러 줄 + 양옆으로 퍼지는 충격파
    g.px(lo - 4, top, w + 8, gy - top, tint(0), 0.3 * f * f);
    g.glow(mid, gy - 8, w * 0.5 + 10 + 18 * e, tint(0), 0.85 * f);
    g.glow(mid, gy - 8, w * 0.25 + 8, '#ffffff', 0.7 * f * f);
    for (let i = 0; i < 7; i++) {
      const x = lo + 3 + ((w - 6) * i) / 6;
      const h = (gy - top) * (0.55 + 0.45 * frac(i * 0.618)) * Math.min(1, e * 8) * (0.35 + 0.65 * f);
      g.px(x - 2, gy - h, 5, h, tint(i), 0.45 * f);
      g.px(x, gy - h, 1, h, '#ffffff', 0.75 * f);
    }
    const s = 1 - f * f;
    for (let j = 0; j < 8; j++) {
      const a = f * (1 - j / 9);
      g.px(mid - (w / 2 + 14) * s, gy - 1 - j * 2, 3, 2, j < 2 ? '#ffffff' : tint(j), a);
      g.px(mid + (w / 2 + 14) * s - 3, gy - 1 - j * 2, 3, 2, j < 2 ? '#ffffff' : tint(j), a);
    }
    for (let i = 0; i < 16; i++) {
      const vx = (mod(i * 53, 97) / 97 - 0.5) * (w + 30);
      const vy = 22 + mod(i * 31, 26);
      g.px(mid + vx * e, gy - 3 - vy * Math.sin(e * Math.PI * 0.8), 2, 2, i % 3 ? tint(i) : '#ffffff', f);
    }
  }
  // 남은 열기: 바닥 빛 + 떠오르는 불티
  const r = clamp01((1.8 - mt) / 0.5);
  g.px(lo, gy - 1, w, 2, tint(0), 0.55 * r);
  for (let i = 0; i < 9; i++) {
    const q = frac(mt * 1.1 + i * 0.618);
    g.px(lo + (mod(i * 41, 53) / 53) * w, gy - 3 - q * 26, 1, 2, tint(i), r * (1 - q));
  }
}
