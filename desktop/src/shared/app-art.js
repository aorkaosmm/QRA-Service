// CalendaRPG 대표 그림 (직접 그린 오리지널 도트): 용사의 등 뒤에서 본 장면.
// 용사가 벽에 걸린 달력 칸을 색연필로 칠하고 있다. 앱 아이콘은 이 장면(32×32)을 그대로,
// 로그인 화면은 같은 장면을 크게 키우고 방(창문 · 밤하늘 · 책장 · 책상)을 둘러 그린다.
// 브라우저 · Node 공용 순수 함수 (결과: { w, h, data: Uint8ClampedArray RGBA })

import { hexToRgba } from './pixel.js';

export const ART = {
  ink: '#1a1423',
  paper: '#f6f0e0', paperShade: '#d8cdb4', grid: '#b4a68a',
  head: '#e2574c', headShade: '#a8352f', headLight: '#ff8a7a',
  ring: '#d6d9e2', ringShade: '#6d7584',
  cells: ['#ffd447', '#62c277', '#4aa8ff', '#b672ff', '#ff8fb8'],
  hair: '#7a4a2c', hairShade: '#53301b', hairLight: '#a8703f',
  skin: '#ffd6ae', skinShade: '#eba882',
  tunic: '#3f9b55', tunicShade: '#2b6d3b',
  cape: '#d64545', capeShade: '#952c33', capeLight: '#f07a6a',
  pencil: '#ff6fa5', pencilShade: '#c23f77', wood: '#f3d3a0',
  desk: '#8a5a34', deskShade: '#5b3920', deskLight: '#b07a4a',
  wall: '#2c2540', wallShade: '#241e35', wallLight: '#3a3154',
  iconBg: '#2c2540',
};

/** 아주 작은 RGBA 캔버스 */
export class Pix {
  constructor(w, h) {
    this.w = w;
    this.h = h;
    this.data = new Uint8ClampedArray(w * h * 4);
    this.cache = {};
  }
  rgba(c) {
    return this.cache[c] || (this.cache[c] = hexToRgba(c));
  }
  set(x, y, c) {
    x = Math.round(x); y = Math.round(y);
    if (!c || x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    this.data.set(this.rgba(c), (y * this.w + x) * 4);
  }
  rect(x, y, w, h, c) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, c);
  }
  /** 문자열 격자 그림 붙이기 */
  sprite(rows, pal, ox, oy) {
    rows.forEach((row, y) => [...row].forEach((ch, x) => { if (ch !== '.') this.set(ox + x, oy + y, pal[ch]); }));
  }
  /** 두께 1 선 (브레젠험) */
  line(x0, y0, x1, y1, c) {
    let dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      this.set(x0, y0, c);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  }
  /** 점점이 섞기(디더) 사각형 */
  dither(x, y, w, h, c, phase = 0) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if ((x + i + y + j + phase) % 2 === 0) this.set(x + i, y + j, c);
  }
  image() {
    return { w: this.w, h: this.h, data: this.data };
  }
}

/* ── 장면 조각 ── */

// 용사 뒷모습 (머리 · 귀 · 목 · 망토 어깨). 오른팔은 따로 그린다
const HERO_BACK = [
  '....ooooooo.....',
  '...ojjjhhhhoo...',
  '..ojjhhhhhhhho..',
  '..ojhhhhhhhhHo..',
  '.oohhhhhhhhhHoo.',
  '.oShhhhhhhhhHSo.',
  '.oSHhhhhhhhHHSo.',
  '..ooHhhhhhHHoo..',
  '...ooHHHHHHo....',
  '..oooossssooooo.',
  '.olcccCssCccccco',
  'olccccCCCCcccccc',
  'olccccccccccccCc',
  'ocCcccccccccccCc',
  'ocCccccccccccCCc',
  'ocCcccccccccccCc',
];

const HERO_PAL = (A) => ({
  o: A.ink, h: A.hair, H: A.hairShade, j: A.hairLight, s: A.skin, S: A.skinShade,
  c: A.cape, C: A.capeShade, l: A.capeLight,
});

// 오른팔: 어깨에서 달력 쪽으로 뻗은 소매 + 손 (색연필은 따로)
const ARM = [
  '.......oo',
  '......oso',
  '.....oaSo',
  '....oaao.',
  '...oaaAo.',
  '..oaaAo..',
  '.oaaAo...',
  'oaaAo....',
  'aaAo.....',
];

/** 벽걸이 달력: (x, y) 왼쪽 위, 칸 5열 × 4줄 */
function drawCalendar(px, A, x, y) {
  const W = 22, H = 22;
  // 그림자 · 외곽선 · 종이
  px.rect(x + 1, y + 1, W, H, A.wallShade);
  px.rect(x, y, W, H, A.ink);
  px.rect(x + 1, y + 1, W - 2, H - 2, A.paper);
  px.rect(x + 1, y + H - 3, W - 2, 2, A.paperShade);
  // 머리띠(빨강)
  px.rect(x + 1, y + 1, W - 2, 5, A.head);
  px.rect(x + 1, y + 5, W - 2, 1, A.headShade);
  px.rect(x + 2, y + 2, W - 4, 1, A.headLight);
  // 머리띠 글씨 느낌(흰 점 줄)
  for (let i = 0; i < 7; i++) px.set(x + 8 + i, y + 3, i % 2 ? A.head : A.paper);
  // 고리
  for (const rx of [x + 4, x + W - 5]) {
    px.rect(rx, y - 2, 1, 4, A.ringShade);
    px.rect(rx + 1, y - 2, 1, 3, A.ring);
  }
  // 칸 (3×3, 간격 4)
  const gx = x + 2, gy = y + 7;
  const filled = { '0,0': 0, '1,0': 0, '2,0': 1, '3,0': 2, '4,0': 3, '0,1': 1, '1,1': 2, '2,1': 4, '3,1': 0, '0,2': 3, '1,2': 1 };
  for (let r = 0; r < 4; r++) {
    for (let cIdx = 0; cIdx < 5; cIdx++) {
      const cx = gx + cIdx * 4, cy = gy + r * 4;
      px.rect(cx, cy, 3, 3, A.paper);
      // 칸 테두리(아래·오른쪽 선)
      px.rect(cx + 3, cy, 1, 3, A.grid);
      px.rect(cx, cy + 3, 4, 1, A.grid);
      const k = filled[`${cIdx},${r}`];
      if (k !== undefined) px.rect(cx, cy, 3, 3, A.cells[k]);
    }
  }
  // 지금 칠하는 칸: (2,2) 분홍 빗금 반쯤
  const cx = gx + 2 * 4, cy = gy + 2 * 4;
  px.set(cx, cy, A.cells[4]); px.set(cx + 1, cy, A.cells[4]); px.set(cx, cy + 1, A.cells[4]);
  px.set(cx + 2, cy, A.cells[4]); px.set(cx, cy + 2, A.cells[4]);
  return { brush: { x: cx + 1, y: cy + 1 } };
}

/**
 * 아이콘 핵심 장면 (32×32) 을 (ox, oy) 에 그린다. bg 가 있으면 벽부터 채운다
 */
export function paintCore(px, ox = 0, oy = 0, { bg = true, A = ART } = {}) {
  if (bg) {
    px.rect(ox, oy, 32, 32, A.wall);
    px.dither(ox, oy + 24, 32, 2, A.wallShade);
  }
  const { brush } = drawCalendar(px, A, ox + 8, oy + 3);
  // 책상 모서리(아래)
  px.rect(ox, oy + 27, 32, 5, A.desk);
  px.rect(ox, oy + 27, 32, 1, A.deskLight);
  px.rect(ox, oy + 31, 32, 1, A.deskShade);
  // 책상 위 색연필 두 자루
  px.line(ox + 22, oy + 29, ox + 28, oy + 29, A.cells[2]);
  px.set(ox + 29, oy + 29, A.wood);
  px.line(ox + 21, oy + 30, ox + 26, oy + 30, A.cells[0]);
  px.set(ox + 27, oy + 30, A.wood);
  // 용사 (등 뒤)
  px.sprite(HERO_BACK, HERO_PAL(A), ox + 1, oy + 16);
  // 오른팔 → 손: 손끝은 브러시 칸 아래쪽
  const armPal = { o: A.ink, a: A.tunic, A: A.tunicShade, s: A.skin, S: A.skinShade };
  px.sprite(ARM, armPal, ox + 14, oy + 18);
  // 색연필: 손(약 22,19)에서 칠하는 칸으로
  const hx = ox + 22, hy = oy + 19;
  px.line(hx + 1, hy, brush.x + 1, brush.y + 1, A.pencil);
  px.line(hx + 1, hy + 1, brush.x + 2, brush.y + 2, A.pencilShade);
  px.set(brush.x + 1, brush.y + 1, A.wood);
  px.set(brush.x, brush.y, A.cells[4]);
  px.set(hx, hy - 1, A.skin);
  return px;
}

/** 앱 아이콘 원본 (32×32, 배경 포함) */
export function iconArt(A = ART) {
  return paintCore(new Pix(32, 32), 0, 0, { A }).image();
}

/** 아이콘 원본 (배경 없음: 안드로이드 적응형 전경용은 쓰지 않고, 둥근 판 위 합성용) */
export function iconArtNoBg(A = ART) {
  return paintCore(new Pix(32, 32), 0, 0, { bg: false, A }).image();
}

/**
 * 로그인 화면 배경: 같은 장면을 가운데 크게 두고 방을 둘러 그린다.
 * w×h 는 도트 단위(화면에서는 정수 배율로 키운다). 장면은 위쪽 40% 즈음.
 */
export function coverArt(w = 60, h = 104, A = ART) {
  const px = new Pix(w, h);
  // 벽 (위는 조금 밝게, 아래는 어둡게 디더)
  px.rect(0, 0, w, h, A.wall);
  // 벽지 세로 줄무늬
  for (let x = 3; x < w; x += 8) for (let y = 0; y < h; y += 2) px.set(x, y, A.wallShade);
  const ox = Math.floor((w - 32) / 2);
  const oy = Math.max(6, Math.floor(h * 0.22));
  // 창문 (왼쪽 위): 밤하늘 · 달 · 별
  const wx = 3, wy = oy - 3, ww = Math.max(10, ox - 6), wh = 16;
  if (ww >= 8) {
    px.rect(wx - 1, wy - 1, ww + 2, wh + 2, A.deskShade);
    px.rect(wx, wy, ww, wh, '#1b2a55');
    px.dither(wx, wy + wh - 5, ww, 5, '#2b3f7a');
    px.rect(wx + ww - 5, wy + 2, 3, 3, '#fff1b0');
    px.set(wx + ww - 5, wy + 2, '#1b2a55');
    for (const [sx, sy] of [[1, 2], [3, 7], [ww - 8, 10], [2, 12], [ww - 3, 9]]) px.set(wx + sx, wy + sy, '#ffffff');
    px.rect(wx + Math.floor(ww / 2), wy, 1, wh, A.deskShade);
    px.rect(wx, wy + Math.floor(wh / 2), ww, 1, A.deskShade);
    px.rect(wx - 2, wy + wh + 1, ww + 4, 1, A.deskLight);
  }
  // 책장 (오른쪽 위): 선반 두 칸 + 책
  const bx = ox + 32 + 3, bw = w - bx - 2;
  if (bw >= 6) {
    const books = ['#e2574c', '#4aa8ff', '#ffd447', '#62c277', '#b672ff', '#ff8fb8'];
    for (let s = 0; s < 2; s++) {
      const sy = oy + 2 + s * 10;
      let x = bx;
      let i = s * 2;
      while (x < bx + bw - 1) {
        const bh = 5 + ((i * 7) % 3);
        px.rect(x, sy + 8 - bh, 2, bh, books[i % books.length]);
        px.set(x, sy + 8 - bh, A.ink);
        x += 3;
        i++;
      }
      px.rect(bx - 1, sy + 8, bw + 1, 2, A.desk);
      px.rect(bx - 1, sy + 9, bw + 1, 1, A.deskShade);
    }
  }
  // 핵심 장면 (벽은 이미 그렸으니 배경 없이)
  paintCore(px, ox, oy, { bg: false, A });
  // 책상을 화면 끝까지 늘리고, 그 아래는 마루
  const dy = oy + 27;
  px.rect(0, dy, w, 5, A.desk);
  px.rect(0, dy, w, 1, A.deskLight);
  px.rect(0, dy + 4, w, 1, A.deskShade);
  paintCore(px, ox, oy, { bg: false, A }); // 책상 위 소품 · 용사가 책상 위로 오도록 다시
  // 책상 위 왼쪽: 물약 병 · 오른쪽: 촛대
  px.rect(ox - 6, dy - 4, 3, 4, '#62c277');
  px.rect(ox - 5, dy - 5, 1, 1, A.deskLight);
  px.set(ox - 6, dy - 4, '#a6f0b8');
  px.rect(ox + 36, dy - 3, 2, 3, A.paper);
  px.set(ox + 36, dy - 5, '#ffd447');
  px.set(ox + 37, dy - 4, '#ff8a1f');
  // 마루 (나뭇결)
  const fy = dy + 5;
  px.rect(0, fy, w, h - fy, '#3b2a2a');
  for (let y = fy + 3; y < h; y += 4) {
    px.rect(0, y, w, 1, '#2e2020');
    for (let x = (y * 5) % 11; x < w; x += 11) px.set(x, y - 1, '#2e2020');
  }
  // 의자에 앉은 용사: 망토가 책상 아래로 이어지고, 양옆으로 의자 등받이
  const by = oy + 32;
  px.rect(ox, by, 1, 14, A.ink);
  px.rect(ox + 1, by, 15, 14, A.cape);
  px.rect(ox + 2, by, 1, 14, A.capeShade);
  px.rect(ox + 15, by, 1, 14, A.capeShade);
  px.rect(ox + 16, by, 1, 14, A.ink);
  for (let y = by + 3; y < by + 14; y += 5) px.rect(ox + 5, y, 7, 1, A.capeShade);
  px.rect(ox - 3, by - 2, 3, 16, A.deskShade);
  px.rect(ox - 2, by - 2, 1, 16, A.desk);
  px.rect(ox + 17, by - 2, 3, 16, A.deskShade);
  px.rect(ox + 18, by - 2, 1, 16, A.desk);
  px.rect(ox - 3, by + 8, 23, 2, A.deskShade);
  return { ...px.image(), scene: { x: ox, y: oy, size: 32 } };
}

/**
 * 여백을 둔 아이콘 (안드로이드 적응형 아이콘 전경처럼 가장자리가 잘리는 곳용): w×w, 장면은 가운데,
 * 벽 · 책상이 가장자리까지 이어진다
 */
export function paddedIconArt(w = 48, A = ART) {
  const px = new Pix(w, w);
  const o = Math.floor((w - 32) / 2);
  px.rect(0, 0, w, w, A.wall);
  paintCore(px, o, o, { A });
  const dy = o + 27;
  px.rect(0, dy, w, w - dy, A.desk);
  px.rect(0, dy, w, 1, A.deskLight);
  px.rect(0, dy + 4, w, w - dy - 4, A.deskShade);
  paintCore(px, o, o, { bg: false, A });
  px.rect(o + 1, o + 32, 15, w, A.cape);
  px.rect(o, o + 32, 1, w, A.ink);
  px.rect(o + 2, o + 32, 1, w, A.capeShade);
  px.rect(o + 15, o + 32, 1, w, A.capeShade);
  px.rect(o + 16, o + 32, 1, w, A.ink);
  return px.image();
}

/** 가장 가까운 점으로 아무 크기나 늘리기 */
export function scaleNearest(img, W, H = W) {
  const out = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    const sy = Math.min(img.h - 1, Math.floor((y * img.h) / H));
    for (let x = 0; x < W; x++) {
      const sx = Math.min(img.w - 1, Math.floor((x * img.w) / W));
      out.set(img.data.subarray((sy * img.w + sx) * 4, (sy * img.w + sx) * 4 + 4), (y * W + x) * 4);
    }
  }
  return { w: W, h: H, data: out };
}

/** 모양(mask(x,y) → bool) 밖을 투명하게 */
export function clipTo(img, mask) {
  for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) if (!mask(x + 0.5, y + 0.5)) img.data[(y * img.w + x) * 4 + 3] = 0;
  return img;
}
