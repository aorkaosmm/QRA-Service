// 레이드 · 필드 보스 도트 그림 (슬라임이 아닌 보스 9가지 체형 × 색).
// 26×22 칸에 도형으로 그리고 외곽선을 두른다. 오른쪽을 보고, 아래 맞춤.
// frames: idle · squash(웅크림) · stretch(뻗음) · hurt — boss-moves.js 의 동작이 쓰는 이름과 같다.
// Windows 필드(sprite-canvas bossSprite)와 안드로이드 필드(sprites.json 의 bosses)가 같은 그림을 쓴다.
import { INK } from './sprites.js';
import { resample, padRows } from './pixel.js';

export const BOSS_W = 26;
export const BOSS_H = 22;

function pen() {
  const g = Array.from({ length: BOSS_H }, () => Array(BOSS_W).fill('.'));
  const dot = (x, y, c) => { const i = Math.round(x); const j = Math.round(y); if (i >= 1 && j >= 1 && i < BOSS_W - 1 && j < BOSS_H - 1) g[j][i] = c; };
  /** 타원: c 몸 · l 윗면 · d 아랫면 */
  const ell = (cx, cy, rx, ry, c, l = c, d = c) => {
    for (let y = 0; y < BOSS_H; y++) for (let x = 0; x < BOSS_W; x++) {
      const u = (x - cx) / rx; const v = (y - cy) / ry;
      if (u * u + v * v <= 1.02) dot(x, y, v < -0.45 ? l : v > 0.4 ? d : c);
    }
  };
  const box = (x0, y0, x1, y1, c) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) dot(x, y, c); };
  const poly = (pts, c) => {
    for (let y = 0; y < BOSS_H; y++) for (let x = 0; x < BOSS_W; x++) {
      let hit = false;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [xi, yi] = pts[i]; const [xj, yj] = pts[j];
        if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
      }
      if (hit) dot(x, y, c);
    }
  };
  const line = (x0, y0, x1, y1, c, t = 1) => {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let i = 0; i <= n; i++) for (let k = 0; k < t; k++) dot(x0 + ((x1 - x0) * i) / n + k, y0 + ((y1 - y0) * i) / n, c);
  };
  const dots = (c, ...ps) => ps.forEach(([x, y]) => dot(x, y, c));
  /** 바깥 외곽선 */
  const done = () => g.map((r, y) => r.map((c, x) => {
    if (c !== '.') return c;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const q = g[y + dy] && g[y + dy][x + dx]; if (q && q !== '.') return 'o'; }
    return '.';
  }).join(''));
  return { dot, ell, box, poly, line, dots, done };
}

/* 체형마다 그리는 법. f: 0 기본 · 1 웅크림(날개 · 팔 내림) · 2 뻗음(날개 · 팔 올림) */
const DRAW = {
  mushqueen(p) {
    p.ell(13, 15, 5, 5.5, 'g', 'g', 'G');
    p.ell(12.5, 8, 11, 5.5, 'a', 'l', 'a');
    p.box(2, 11, 23, 11, 'A');
    p.ell(7, 7, 1.6, 1.4, 'w'); p.ell(13, 5.4, 1.8, 1.2, 'w'); p.ell(19, 8, 1.6, 1.3, 'w');
    p.dots('y', [10, 2], [13, 1], [16, 2], [10, 3], [11, 3], [12, 3], [13, 3], [14, 3], [15, 3], [16, 3], [13, 2]);
    p.box(12, 14, 12, 15, 'e'); p.box(16, 14, 16, 15, 'e'); p.dots('m', [13, 17], [14, 17], [15, 17]);
    p.dots('a', [11, 16], [17, 16]);
  },
  drake(p, f) {
    const up = f === 2 ? -1 : f === 1 ? 5 : 1;
    p.poly([[11, 12], [2, 3 + up], [1, 9 + up], [4, 8 + up], [4, 12 + up], [7, 10 + up], [9, 14]], 'a');
    p.line(10, 11, 2, 3 + up, 'A'); p.line(10, 12, 4, 11 + up, 'A'); p.line(10, 11, 1, 8 + up, 'A');
    p.line(7, 17, 2, 19, 'b', 2); p.line(1, 18, 3, 18, 'B'); p.dots('a', [1, 17], [1, 19]);
    p.ell(11.5, 15, 5.5, 4, 'b', 'l', 's');
    p.box(8, 18, 10, 20, 'B'); p.box(14, 18, 16, 20, 'b'); p.dots('w', [11, 20], [17, 20]);
    p.poly([[13, 15], [15, 5], [20, 5], [18, 15]], 'b'); p.line(17, 14, 18, 8, 's', 2);
    p.ell(18.5, 6, 4, 2.8, 'b', 'l', 'b'); p.box(20, 5, 23, 7, 'b'); p.box(20, 8, 23, 8, 'm'); p.box(19, 9, 22, 9, 'B'); p.dots('w', [21, 8], [23, 8]);
    p.dots('e', [19, 5], [20, 5]); p.dots('B', [23, 5]);
    p.line(16, 4, 13, 1, 'h'); p.line(18, 3, 16, 1, 'h');
    p.dots('a', [14, 7], [13, 9], [12, 11]);
  },
  icequeen(p, f) {
    p.poly([[13, 10], [5, 21], [22, 21], [16, 10]], 'b'); p.poly([[13, 11], [9, 21], [15, 21], [15, 11]], 'l'); p.line(6, 20, 21, 20, 'w');
    p.poly([[11, 9], [2, 20], [7, 20], [12, 13]], 'a');
    p.box(12, 9, 16, 12, 'b'); p.dots('y', [14, 10]);
    p.ell(14, 6, 4, 3.6, 'k'); p.box(10, 5, 11, 12, 'h'); p.box(11, 3, 16, 4, 'h'); p.box(9, 7, 10, 13, 'h'); p.dots('h', [12, 5]);
    p.dots('e', [15, 6], [15, 7], [17, 6], [17, 7]); p.dots('m', [16, 8]);
    p.dots('y', [11, 2], [12, 2], [13, 2], [14, 2], [15, 2], [16, 2], [17, 2], [11, 1], [14, 1], [17, 1]);
    const y = f === 2 ? 4 : f === 1 ? 10 : 7;
    p.line(16, 11, 21, y + 4, 'k', 2); p.line(22, y - 2, 22, 19, 's'); p.ell(22, y - 1, 2, 2, 'i', 'w', 'i');
  },
  ironknight(p, f) {
    p.box(8, 17, 11, 20, 'B'); p.box(14, 17, 17, 20, 'b'); p.box(8, 20, 12, 20, 'b'); p.box(14, 20, 18, 20, 'l');
    p.box(8, 9, 17, 16, 'b'); p.box(8, 9, 17, 9, 'l'); p.box(8, 15, 17, 16, 'B'); p.ell(13, 12.5, 1.8, 1.8, 'a', 'w', 'a');
    p.ell(6, 10, 3.4, 2.8, 'b', 'l', 'B'); p.ell(19, 10, 3.4, 2.8, 'b', 'l', 'B');
    p.box(10, 3, 16, 8, 'b'); p.box(10, 3, 16, 3, 'l'); p.box(12, 5, 17, 6, 'k'); p.dots('e', [13, 5], [16, 5]); p.dots('B', [13, 7], [15, 7]);
    p.line(10, 4, 7, 1, 'h'); p.line(16, 3, 19, 1, 'h'); p.line(12, 2, 14, 1, 'r');
    p.box(4, 12, 6, 16, 'B'); p.ell(5, 17, 2.3, 1.8, 'l', 'l', 'b');
    if (f === 2) { p.box(20, 5, 21, 9, 'b'); p.line(21, 4, 24, 1, 'l', 2); }
    else { p.box(19, 12, 21, 14, 'b'); p.box(21, f ? 13 : 4, 22, 14, 'l'); p.box(20, 15, 23, 15, 'h'); if (f) p.box(21, 16, 22, 20, 'l'); }
  },
  giant(p, f) {
    p.box(8, 17, 11, 20, 'B'); p.box(14, 17, 17, 20, 'b'); p.box(7, 15, 18, 17, 's'); p.dots('S', [8, 18], [10, 18], [15, 18], [17, 18]); p.box(11, 15, 14, 15, 'a');
    p.ell(12.5, 11, 6.5, 5, 'b', 'l', 'B'); p.dots('a', [10, 11], [11, 12], [12, 11], [13, 12], [14, 11]);
    p.ell(14, 5, 4.4, 3.8, 'b', 'l', 'b'); p.box(10, 1, 17, 2, 'h'); p.box(9, 3, 10, 6, 'h'); p.box(12, 8, 18, 8, 'h'); p.box(13, 9, 17, 10, 'h');
    p.box(14, 4, 17, 5, 'w'); p.dots('e', [16, 4], [16, 5]); p.dots('m', [15, 7], [16, 7]);
    p.line(6, 10, 3, 15, 'b', 3); p.ell(4, 16, 2, 1.8, 'l', 'l', 'B');
    if (f === 2) { p.line(18, 9, 20, 5, 'b', 2); p.box(17, 1, 24, 4, 'k'); p.box(17, 1, 24, 1, 'a'); }
    else { p.line(18, 9, 20, 13, 'b', 3); p.line(21, 13, 21, f ? 17 : 6, 's', 2); if (f) p.box(18, 17, 24, 20, 'k'); else { p.box(18, 3, 24, 7, 'k'); p.box(18, 3, 24, 3, 'a'); } }
  },
  kraken(p, f) {
    const s = f === 2 ? -2 : f === 1 ? 2 : 0;
    p.line(6, 16, 2, 11 + s, 'B', 2); p.line(2, 11 + s, 4, 8 + s, 'b', 2);
    p.line(19, 15, 22, 11 + s, 'b', 2); p.line(22, 11 + s, 21, 7 + s, 'b', 2); p.dots('a', [22, 13 + s], [21, 10 + s]);
    for (const [x, d] of [[5, -2], [9, -1], [13, 1], [17, 2]]) { p.line(x + 1, 15, x + d, 20, 'b', 3); p.dots('a', [x + d + 1, 18], [x + d + 1, 20]); }
    p.ell(12.5, 8, 7, 7, 'b', 'l', 'B'); p.box(7, 11, 18, 14, 'b'); p.dots('l', [9, 6], [8, 8], [11, 4]); p.dots('B', [7, 5], [10, 8], [17, 4]);
    p.ell(12.5, 11, 1.8, 1.9, 'w'); p.ell(17.5, 11, 1.8, 1.9, 'w'); p.box(13, 11, 13, 12, 'e'); p.box(18, 11, 18, 12, 'e');
    p.line(10, 8, 13, 9, 'o'); p.line(16, 9, 19, 8, 'o'); p.box(14, 14, 16, 14, 'm');
  },
  demon(p, f) {
    const u = f === 2 ? -1 : f === 1 ? 4 : 1;
    p.poly([[11, 12], [1, 2 + u], [1, 13 + u], [4, 10 + u], [6, 14 + u], [9, 13]], 'a'); p.poly([[16, 11], [24, 2 + u], [25, 12 + u], [22, 10 + u], [19, 13]], 'A');
    p.line(10, 11, 2, 3 + u, 'A'); p.line(10, 12, 3, 10 + u, 'A');
    p.poly([[9, 13], [6, 20], [10, 18], [13, 21], [16, 18], [20, 20], [18, 13]], 's'); p.poly([[13, 13], [12, 20], [15, 18], [16, 13]], 'S');
    p.ell(13.5, 12, 5, 3.6, 'b', 'l', 'B'); p.dots('e', [13, 12], [14, 13], [15, 12], [14, 11]);
    p.ell(14, 6, 4, 3.6, 'b', 'l', 'B'); p.line(11, 4, 7, 1, 'h', 2); p.line(16, 4, 20, 1, 'h', 2); p.dots('h', [7, 2], [21, 2]);
    p.dots('e', [13, 6], [14, 7], [17, 6], [16, 7]); p.box(14, 9, 17, 9, 'm'); p.dots('w', [14, 9], [17, 9]);
    p.line(18, 12, 21, 14 + u, 'b', 2); p.dots('w', [22, 15 + u], [21, 16 + u]);
  },
  phoenix(p, f) {
    const u = f === 2 ? -2 : f === 1 ? 6 : 0;
    p.poly([[13, 12], [10, 3 + u], [6, 1 + u], [6, 7 + u], [10, 13]], 'A');
    p.poly([[12, 11], [7, 4 + u], [1, 2 + u], [2, 6 + u], [1, 8 + u], [4, 9 + u], [4, 12 + u], [8, 12 + u], [12, 15]], 'a');
    p.poly([[11, 11], [7, 6 + u], [4, 5 + u], [6, 9 + u], [9, 11 + u], [12, 14]], 'l');
    p.line(10, 15, 3, 20, 'a', 2); p.line(11, 16, 7, 20, 'c', 2); p.line(13, 16, 12, 20, 'a', 2); p.dots('l', [3, 20], [7, 20], [12, 20]);
    p.ell(13.5, 13, 3.8, 4, 'b', 'l', 'c'); p.poly([[12, 11], [14, 4], [18, 5], [17, 12]], 'b');
    p.ell(16.5, 5.5, 2.8, 2.4, 'b', 'l', 'b'); p.box(19, 5, 21, 5, 'y'); p.dots('y', [19, 6], [20, 6]); p.dots('e', [17, 5], [17, 6]);
    p.line(15, 3, 12, 1, 'c'); p.line(16, 3, 15, 1, 'a'); p.dots('c', [18, 2], [17, 3]); p.line(15, 17, 16, 19, 'y'); p.dots('y', [17, 19]);
  },
  treant(p, f) {
    const u = f === 2 ? -2 : f === 1 ? 2 : 0;
    p.box(9, 9, 17, 18, 'b'); p.box(9, 9, 10, 18, 'B'); p.box(16, 10, 17, 17, 'l'); p.line(12, 15, 12, 18, 'B'); p.line(15, 16, 15, 18, 'B');
    p.line(9, 18, 5, 20, 'b', 3); p.line(12, 18, 12, 20, 'B', 3); p.line(16, 18, 19, 20, 'b', 3);
    p.line(9, 13, 4, 11 + u, 'b', 2); p.line(4, 11 + u, 2, 8 + u, 'B', 2); p.line(17, 13, 21, 11 + u, 'b', 2); p.line(21, 11 + u, 22, 7 + u, 'b', 2);
    p.ell(8, 6, 5.5, 3.8, 'a', 'g', 'A'); p.ell(18, 6, 5.5, 3.6, 'a', 'g', 'A'); p.ell(13, 4.5, 6, 3.6, 'a', 'g', 'a');
    p.dots('r', [6, 5], [11, 3], [17, 4], [20, 7], [9, 8]); p.dots('a', [2, 7 + u], [23, 6 + u], [1, 8 + u], [22, 6 + u]);
    p.box(12, 11, 13, 12, 'e'); p.box(16, 11, 17, 12, 'e'); p.line(11, 10, 13, 10, 'o'); p.box(13, 14, 16, 15, 'm'); p.dots('w', [14, 14]);
  },
};

const trim = (rows) => { let i = 0; while (i < rows.length - 1 && !/[^.]/.test(rows[i])) i++; return rows.slice(i); };
function framesOf(arch) {
  const make = (f) => { const p = pen(); DRAW[arch](p, f); return p.done(); };
  const low = trim(make(1));
  const idle = make(0);
  return {
    idle,
    squash: padRows(resample(low, BOSS_W, Math.max(8, low.length - 1)), BOSS_W, BOSS_H),
    stretch: make(2),
    hurt: idle.map((r) => r.replace(/e/g, 'o')),
  };
}
export const BOSS_ARCHS = Object.fromEntries(Object.keys(DRAW).map((k) => [k, framesOf(k)]));

/** 보스 그림 id → 체형 + 색 */
export const BOSS_ART = {
  // 레이드
  'mush-queen': { arch: 'mushqueen', pal: { a: '#9a4fd0', A: '#5e2a8a', l: '#c98aff', w: '#f6e6ff', g: '#f3e2c4', G: '#cbb08a', e: INK, m: '#7a2a4a', y: '#ffd447' } },
  'fire-drake': { arch: 'drake', pal: { b: '#d8402a', B: '#8a2018', l: '#ff7a4a', s: '#ffc46a', a: '#ff8a3a', A: '#a8300f', e: '#ffe95a', m: '#3a0a0a', w: '#ffffff', h: '#ffe0a8' } },
  'ice-queen': { arch: 'icequeen', pal: { b: '#6fb8e8', l: '#bfe8ff', a: '#3f78b8', k: '#eaf2ff', h: '#d8ecff', e: '#2a4a8a', m: '#c0506a', y: '#ffe07a', w: '#ffffff', s: '#8aa0c0', i: '#7fe3ff' } },
  'steel-knight': { arch: 'ironknight', pal: { b: '#8a96ac', B: '#535d74', l: '#d8e0ec', a: '#ff4a3a', w: '#ffd0c0', k: '#1e2230', e: '#ff4a3a', h: '#c8a050', r: '#d83a3a' } },
  'storm-giant': { arch: 'giant', pal: { b: '#7a8ad8', B: '#4a5498', l: '#a8b8ff', s: '#6a4a2a', S: '#4a321c', a: '#ffe14d', h: '#f0f4ff', w: '#ffffff', e: '#ff8a1a', m: '#2a1a3a', k: '#5a6078' } },
  'abyss-kraken': { arch: 'kraken', pal: { b: '#6a4fc0', B: '#3e2c80', l: '#9a80f0', a: '#ff9ad8', w: '#ffffff', e: '#1a0a3a', m: '#2a0a3a' } },
  'shadow-lord': { arch: 'demon', pal: { b: '#4a3a70', B: '#2a2044', l: '#7a64b0', a: '#6a2a8a', A: '#3e1658', s: '#2e2448', S: '#8a2a5a', e: '#ff3a5a', h: '#d8c8b0', m: '#1a0a1a', w: '#ffffff' } },
  'prism-phoenix': { arch: 'phoenix', pal: { b: '#ff7ad0', l: '#fff3a8', c: '#7affd0', a: '#6ab8ff', A: '#a06aff', y: '#ffd447', e: INK } },
  // 필드 보스
  'gold-drake': { arch: 'drake', pal: { b: '#e0a82a', B: '#946414', l: '#ffe07a', s: '#fff3c0', a: '#c8502a', A: '#7a2a14', e: '#ff3a3a', m: '#3a1a0a', w: '#ffffff', h: '#ffffff' } },
  'elder-treant': { arch: 'treant', pal: { b: '#8a6238', B: '#5a3c20', l: '#b0854e', a: '#4f9a3a', A: '#2f6a2a', g: '#8fd45a', r: '#ff5a5a', e: '#ffe95a', m: '#2a1608', w: '#fff0c0' } },
  'sea-kraken': { arch: 'kraken', pal: { b: '#e0604a', B: '#98342e', l: '#ff9a7a', a: '#ffe0b0', w: '#ffffff', e: '#1a1423', m: '#4a0a1a' } },
  'thunder-giant': { arch: 'giant', pal: { b: '#d09a6a', B: '#8a5a3a', l: '#f0c090', s: '#3a5aa0', S: '#26407a', a: '#7fe3ff', h: '#c0502a', w: '#ffffff', e: '#1a4a8a', m: '#4a1a1a', k: '#8a90a0' } },
  'crimson-lord': { arch: 'demon', pal: { b: '#c03040', B: '#781a2a', l: '#f06a6a', a: '#3a2a3a', A: '#241824', s: '#2a2030', S: '#d8a030', e: '#ffe95a', h: '#f0e0c0', m: '#2a0a0a', w: '#ffffff' } },
  'sun-phoenix': { arch: 'phoenix', pal: { b: '#ff8a2a', l: '#ffe95a', c: '#ff3a3a', a: '#ff5a2a', A: '#c02a1a', y: '#fff3c0', e: INK } },
};
for (const a of Object.values(BOSS_ART)) a.pal.o = INK;
