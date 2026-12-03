// 사냥 화면의 장소 그림: 여관(2층 객실 · 1층 식당), 던전 가는 길, 던전 · 보스 무대.
// 좌표는 도트 단위이고 r = { x0, w, top, H } (H = 바닥선, 용사 발이 닿는 줄).
import { spriteCanvas } from '../shared/sprite-canvas.js';

const O = '#1a1423';

/* ── 스프라이트 ─────────────────────────────── */

const KEEPER = [
  '....oooooo....',
  '...owwwwwwo...',
  '..owwwwwwwwo..',
  '..owwwwwwwwo..',
  '...oooooooo...',
  '...osssssso...',
  '...ossssseo...',
  '...ossssssso..',
  '....oshhsso...',
  '.....oooo.....',
  '...oaaaaaao...',
  '..oaawwwwaao..',
  '.osaawwwwaaso.',
  '.osoawwwwaoso.',
  '..o.awwwwa.o..',
  '....awwwwa....',
  '....aaaaaa....',
  '....obbobbo...',
  '....obbobbo...',
  '....obbobbo...',
  '....oo..oo....',
];
const KEEPER_WALK = [...KEEPER.slice(0, 17), '...obbo.obbo..', '...obbo.obbo..', '..obbo...obbo.', '..oo......oo..'];
const KEEPER_PAL = { o: O, w: '#ffffff', s: '#ffd6ae', e: O, h: '#5b3b29', a: '#7a5232', b: '#3b3550' };

const SOUP = [
  'ooooooooo',
  'oyywyyyyo',
  '.oyyyyyo.',
  '.occccco.',
  '..occco..',
  '...ooo...',
];
const SOUP_PAL = { o: O, y: '#e8a33a', w: '#fff3c4', c: '#d9d2c3' };

const MEAT = [
  '...oooooo...',
  '..ommMmmmo..',
  'woommmmmmoow',
  'wwommmmmmoww',
  'woommmmmmoow',
  '..oooooooo..',
];
const MEAT_PAL = { o: O, m: '#b5542a', M: '#e07a40', w: '#f4e9d0' };

const TRAY = ['oooooooooooo', '.oggggggggo.'];
const TRAY_PAL = { o: O, g: '#b7c0cc' };

export const keeperSprite = (walk, flip) => spriteCanvas(walk ? KEEPER_WALK : KEEPER, KEEPER_PAL, { flip, key: `keeper:${walk ? 1 : 0}` });
export const soupSprite = () => spriteCanvas(SOUP, SOUP_PAL, { key: 'soup' });
export const meatSprite = () => spriteCanvas(MEAT, MEAT_PAL, { key: 'meat' });
export const traySprite = () => spriteCanvas(TRAY, TRAY_PAL, { key: 'tray' });

/* ── 공통 ─────────────────────────────── */

function rect(ctx, color, x, y, w, h) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function glow(ctx, x, y, rad, color) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
  g.addColorStop(0, color);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
}

/** 판 너비·위치: 가운데 cx 근처, 화면 안 */
export function panelRect(W, H, cx, w, h) {
  const ww = Math.min(W - 4, w);
  const hh = Math.min(H - 2, h);
  const x0 = Math.round(Math.max(2, Math.min(W - ww - 2, cx - ww / 2)));
  return { x0, w: ww, top: H - hh, h: hh, H, x1: x0 + ww };
}

function frame(ctx, r) {
  rect(ctx, O, r.x0 - 1, r.top - 1, r.w + 2, r.h + 1);
}

function floorStrip(ctx, r, floor, line) {
  rect(ctx, floor, r.x0, r.H - 3, r.w, 3);
  rect(ctx, line, r.x0, r.H - 3, r.w, 1);
}

function woodWall(ctx, r, wall, plank, beam) {
  rect(ctx, wall, r.x0, r.top, r.w, r.h);
  for (let x = r.x0 + 6; x < r.x1; x += 9) rect(ctx, plank, x, r.top + 2, 1, r.h - 5);
  rect(ctx, beam, r.x0, r.top, r.w, 2);
}

function door(ctx, x, fy, inside, { light = false } = {}) {
  rect(ctx, '#3b281c', x - 1, fy - 17, 12, 17);
  rect(ctx, inside, x, fy - 16, 10, 16);
  if (light) glow(ctx, x + 5, fy - 8, 10, 'rgba(255,240,180,0.35)');
  rect(ctx, '#ffd447', x + 7, fy - 8, 1, 1);
}

/* ── 여관 ─────────────────────────────── */

export const INN_W = 150;

/** 객실 배치 */
export function roomLayout(r) {
  return { bedX: r.x0 + 6, bedW: 30, doorX: r.x1 - 16, wanderL: r.x0 + 40, wanderR: r.x1 - 22 };
}

/** 식당 배치 */
export function hallLayout(r) {
  return { counterX: r.x0 + 6, keeperX: r.x0 + 26, tableX: r.x0 + Math.round(r.w * 0.58), doorX: r.x0 + 2, stairsX: r.x1 - 16 };
}

/** 2층 객실: 창문 · 침대(머리판 오른쪽) · 등불 · 계단으로 가는 문 */
export function drawInnRoom(ctx, r, t, { night }) {
  frame(ctx, r);
  woodWall(ctx, r, '#5c3f28', '#4e3521', '#3b281c');
  const fy = r.H - 3;
  const L = roomLayout(r);
  // 창문
  const wx = r.x0 + 46;
  const wy = r.top + 7;
  rect(ctx, '#3b281c', wx - 1, wy - 1, 16, 12);
  rect(ctx, night ? '#1e2a4a' : '#8fd0ff', wx, wy, 14, 10);
  if (night) {
    rect(ctx, '#fff8d0', wx + 3, wy + 2, 1, 1);
    rect(ctx, '#fff8d0', wx + 10, wy + 6, 1, 1);
    rect(ctx, '#ffe9a8', wx + 9, wy + 1, 2, 2);
  } else {
    rect(ctx, '#ffffff', wx + 2, wy + 6, 5, 2);
    rect(ctx, '#ffffff', wx + 9, wy + 3, 4, 1);
  }
  rect(ctx, '#3b281c', wx + 7, wy, 1, 10);
  rect(ctx, '#3b281c', wx, wy + 5, 14, 1);
  // 등불
  const lx = r.x0 + 80;
  const ly = r.top + 9;
  glow(ctx, lx + 1, ly + 2, 12 + Math.sin(t * 4) * 1, 'rgba(255,212,71,0.22)');
  rect(ctx, '#3b281c', lx, ly - 4, 1, 4);
  rect(ctx, O, lx - 2, ly - 1, 5, 6);
  rect(ctx, '#ffd447', lx - 1, ly, 3, 4);
  // 침대
  const bx = L.bedX;
  const bw = L.bedW;
  rect(ctx, O, bx - 1, fy - 9, bw + 2, 9);
  rect(ctx, '#7d4a22', bx, fy - 5, bw, 4);
  rect(ctx, '#f4f1ea', bx, fy - 8, bw - 2, 3);
  rect(ctx, '#c0504d', bx, fy - 8, bw - 13, 4);
  rect(ctx, '#9a3a38', bx, fy - 5, bw - 13, 1);
  rect(ctx, O, bx + bw - 3, fy - 16, 5, 16);
  rect(ctx, '#7d4a22', bx + bw - 2, fy - 15, 3, 14);
  rect(ctx, '#ffffff', bx + bw - 10, fy - 10, 7, 2);
  rect(ctx, '#5a3518', bx, fy - 1, 2, 1);
  // 계단 문 + 작은 계단 그림
  door(ctx, L.doorX, fy, '#2a1c12');
  for (let i = 0; i < 4; i++) rect(ctx, '#6b4f33', L.doorX + 1 + i * 2, fy - 3 - i * 3, 9 - i * 2, 1);
  floorStrip(ctx, r, '#8a6a45', '#6b4f33');
}

/** 1층 식당: 카운터 · 술통 · 등불 · 식탁 · 의자 · 바깥문(왼쪽, 밝음) · 계단(오른쪽) */
export function drawInnHall(ctx, r, t) {
  frame(ctx, r);
  woodWall(ctx, r, '#6b4a2f', '#5a3d26', '#3b281c');
  const fy = r.H - 3;
  const L = hallLayout(r);
  // 바깥문
  door(ctx, L.doorX + 2, fy, '#ffe9a8', { light: true });
  // 카운터
  const cx = L.counterX + 16;
  rect(ctx, O, cx - 1, fy - 13, 30, 13);
  rect(ctx, '#4a3020', cx, fy - 12, 28, 12);
  rect(ctx, '#8a5a33', cx - 1, fy - 14, 30, 2);
  rect(ctx, '#d9d2c3', cx + 4, fy - 17, 3, 3);
  rect(ctx, '#d9d2c3', cx + 20, fy - 17, 3, 3);
  rect(ctx, '#ffd447', cx + 4, fy - 17, 3, 1);
  // 선반 병
  for (let i = 0; i < 4; i++) rect(ctx, ['#4cd98a', '#b46cff', '#ff6d6d', '#4aa8ff'][i], cx + 3 + i * 6, r.top + 8, 2, 4);
  rect(ctx, '#3b281c', cx, r.top + 12, 28, 1);
  // 등불 두 개
  for (const lx of [r.x0 + Math.round(r.w * 0.45), r.x0 + Math.round(r.w * 0.75)]) {
    glow(ctx, lx, r.top + 9, 11 + Math.sin(t * 5 + lx) * 1, 'rgba(255,200,90,0.25)');
    rect(ctx, '#3b281c', lx, r.top + 2, 1, 5);
    rect(ctx, '#ffd447', lx - 1, r.top + 7, 3, 3);
  }
  // 식탁 + 의자
  const tx = L.tableX;
  rect(ctx, O, tx - 13, fy - 11, 26, 3);
  rect(ctx, '#a0703a', tx - 12, fy - 10, 24, 2);
  rect(ctx, '#5a3d26', tx - 10, fy - 8, 2, 8);
  rect(ctx, '#5a3d26', tx + 8, fy - 8, 2, 8);
  for (const sx of [tx - 22, tx + 16]) {
    rect(ctx, O, sx - 1, fy - 6, 8, 3);
    rect(ctx, '#7a5232', sx, fy - 5, 6, 1);
    rect(ctx, '#5a3d26', sx + 1, fy - 4, 1, 4);
    rect(ctx, '#5a3d26', sx + 4, fy - 4, 1, 4);
  }
  // 계단(올라가는 쪽)
  for (let i = 0; i < 5; i++) rect(ctx, '#7a5a3a', L.stairsX + i * 2, fy - 3 - i * 3, 12 - i * 2, 3);
  floorStrip(ctx, r, '#7a5a3a', '#5a3d26');
}

/* ── 던전 가는 길 ─────────────────────────────── */

/**
 * 스크롤되는 길. scroll = 지나온 거리(도트). sign = { x, text } 월드 좌표, gate = { x, type, theme } 월드 좌표
 * @returns {{ sign?: { x, y }, gateX?: number }} 화면 좌표 (한글 표지판 글씨는 battle.js 가 그린다)
 */
export function drawRoad(ctx, r, t, { scroll, sky, ground, sign, gate }) {
  frame(ctx, r);
  ctx.save();
  ctx.beginPath();
  ctx.rect(r.x0, r.top, r.w, r.h);
  ctx.clip();
  const g = ctx.createLinearGradient(0, r.top, 0, r.H);
  g.addColorStop(0, sky[0]);
  g.addColorStop(1, sky[1]);
  ctx.fillStyle = g;
  ctx.fillRect(r.x0, r.top, r.w, r.h);
  // 먼 산 (천천히)
  ctx.fillStyle = 'rgba(40,30,70,0.45)';
  for (let i = -1; i < r.w / 30 + 2; i++) {
    const mx = r.x0 + ((i * 30 - scroll * 0.25) % (r.w + 60) + r.w + 60) % (r.w + 60) - 30;
    ctx.beginPath();
    ctx.moveTo(mx, r.H - 6);
    ctx.lineTo(mx + 15, r.H - 22 - (i % 2) * 6);
    ctx.lineTo(mx + 30, r.H - 6);
    ctx.fill();
  }
  // 나무 (중간 속도)
  for (let i = 0; i < r.w / 26 + 3; i++) {
    const tx = r.x0 + ((((i * 26 + 11) - scroll * 0.6) % (r.w + 52)) + r.w + 52) % (r.w + 52) - 26;
    rect(ctx, '#3b281c', tx + 3, r.H - 12, 2, 7);
    rect(ctx, '#2f8f48', tx, r.H - 19, 8, 8);
    rect(ctx, '#62d46f', tx + 1, r.H - 18, 3, 2);
  }
  // 땅 + 길 점선
  rect(ctx, ground, r.x0, r.H - 5, r.w, 5);
  for (let x = r.x0 - 8 + ((-scroll) % 10 + 10) % 10; x < r.x1; x += 10) rect(ctx, 'rgba(255,255,255,0.35)', x, r.H - 3, 4, 1);
  const out = {};
  // 표지판
  if (sign) {
    const sx = r.x0 + sign.x - scroll;
    if (sx > r.x0 - 30 && sx < r.x1 + 30) {
      rect(ctx, '#5a3d26', sx, r.H - 14, 2, 9);
      rect(ctx, O, sx - 9, r.H - 21, 21, 8);
      rect(ctx, '#c9a06a', sx - 8, r.H - 20, 19, 6);
      rect(ctx, O, sx + 12, r.H - 18, 2, 2);
      out.sign = { x: sx + 1, y: r.H - 17 };
    }
  }
  // 입구
  if (gate) {
    const gx = r.x0 + gate.x - scroll;
    if (gx < r.x1 + 40) drawGate(ctx, gx, r.H - 5, t, gate);
    out.gateX = gx;
  }
  ctx.restore();
  return out;
}

/** 입구: cave(요일 던전) · fort(레이드) · arena(필드 보스). x = 입구 가운데 */
function drawGate(ctx, x, fy, t, { type, accent }) {
  if (type === 'cave') {
    ctx.fillStyle = '#6b6f80';
    ctx.beginPath();
    ctx.moveTo(x - 24, fy);
    ctx.lineTo(x - 18, fy - 22);
    ctx.lineTo(x - 4, fy - 30);
    ctx.lineTo(x + 12, fy - 27);
    ctx.lineTo(x + 24, fy - 14);
    ctx.lineTo(x + 28, fy);
    ctx.fill();
    rect(ctx, '#1a1028', x - 7, fy - 15, 14, 15);
    rect(ctx, '#1a1028', x - 5, fy - 17, 10, 2);
    for (const [cx, cy] of [[-14, -8], [16, -6], [8, -22]]) {
      rect(ctx, accent, x + cx, fy + cy, 2, 3);
      glow(ctx, x + cx + 1, fy + cy + 1, 5, `${accent}55`);
    }
    return;
  }
  if (type === 'fort') {
    rect(ctx, O, x - 23, fy - 29, 46, 29);
    rect(ctx, '#6a707f', x - 22, fy - 28, 44, 28);
    for (let i = 0; i < 5; i++) rect(ctx, '#6a707f', x - 22 + i * 10, fy - 32, 5, 4);
    for (let y = fy - 24; y < fy; y += 5) rect(ctx, '#4f5462', x - 22, y, 44, 1);
    rect(ctx, '#140c1c', x - 8, fy - 18, 16, 18);
    rect(ctx, '#140c1c', x - 6, fy - 20, 12, 2);
    for (const tx of [x - 15, x + 13]) {
      rect(ctx, '#3b281c', tx, fy - 16, 2, 5);
      const f = Math.sin(t * 12 + tx) > 0 ? 1 : 0;
      rect(ctx, '#ff9f43', tx - f, fy - 20, 2 + f, 4);
      glow(ctx, tx + 1, fy - 18, 7, 'rgba(255,159,67,0.4)');
    }
    return;
  }
  // arena: 나무 울타리 + 왕관 깃발
  for (let i = -3; i <= 3; i++) {
    if (Math.abs(i) <= 0) continue;
    rect(ctx, O, x + i * 7 - 1, fy - 19, 5, 19);
    rect(ctx, '#8a5a33', x + i * 7, fy - 18, 3, 18);
  }
  rect(ctx, '#3b281c', x - 1, fy - 34, 2, 34);
  const wave = Math.round(Math.sin(t * 6));
  rect(ctx, O, x + 1, fy - 34 + wave, 14, 9);
  rect(ctx, '#ff4d6d', x + 2, fy - 33 + wave, 12, 7);
  rect(ctx, '#ffd447', x + 5, fy - 31 + wave, 6, 3);
}

/* ── 던전 · 보스 무대 ─────────────────────────────── */

export function drawStage(ctx, r, t, { sky, ground, accent, kind }) {
  frame(ctx, r);
  const g = ctx.createLinearGradient(0, r.top, 0, r.H);
  g.addColorStop(0, sky[0]);
  g.addColorStop(1, sky[1]);
  ctx.fillStyle = g;
  ctx.fillRect(r.x0, r.top, r.w, r.h);
  if (kind === 'day') {
    // 동굴 천장 바위 + 반짝이는 보석
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    for (let x = r.x0; x < r.x1; x += 12) {
      ctx.beginPath();
      ctx.moveTo(x, r.top);
      ctx.lineTo(x + 6, r.top + 6 + ((x * 7) % 5));
      ctx.lineTo(x + 12, r.top);
      ctx.fill();
    }
    for (let i = 0; i < r.w / 24; i++) {
      const gx = r.x0 + 8 + i * 24 + ((i * 13) % 9);
      const gy = r.top + 10 + ((i * 17) % 12);
      const on = Math.sin(t * 3 + i) > 0.2;
      rect(ctx, accent, gx, gy, 2, 3);
      if (on) glow(ctx, gx + 1, gy + 1, 5, `${accent}66`);
    }
  } else {
    // 보스 무대: 기둥 + 횃불
    for (const px of [r.x0 + 6, r.x1 - 12]) {
      rect(ctx, 'rgba(0,0,0,0.3)', px, r.top + 4, 6, r.h - 8);
      rect(ctx, 'rgba(255,255,255,0.08)', px + 1, r.top + 4, 1, r.h - 8);
      const f = Math.sin(t * 10 + px) > 0 ? 1 : 0;
      rect(ctx, '#ff9f43', px + 2 - f, r.top + 2, 2 + f, 3);
      glow(ctx, px + 3, r.top + 4, 8, 'rgba(255,159,67,0.35)');
    }
  }
  rect(ctx, ground, r.x0, r.H - 4, r.w, 4);
  rect(ctx, 'rgba(0,0,0,0.25)', r.x0, r.H - 4, r.w, 1);
}

/** 레이드 보스 색별 무대 */
export const RAID_THEMES = {
  green: { sky: ['#0f2418', '#24553a'], ground: '#3f7a43' },
  poison: { sky: ['#1a1428', '#3a2a4a'], ground: '#4f6a2f' },
  red: { sky: ['#2a0f14', '#6b1d22'], ground: '#8a3a2a' },
  frost: { sky: ['#0f2236', '#3a6f99'], ground: '#9fc9e0' },
  metal: { sky: ['#1a1d24', '#454b59'], ground: '#6a707f' },
  gold: { sky: ['#2a210f', '#6b5422'], ground: '#a3823a' },
  abyss: { sky: ['#050b1c', '#12244d'], ground: '#1f3a6b' },
  shadow: { sky: ['#0c0814', '#2a1840'], ground: '#3a2a52' },
  rainbow: { sky: ['#2b1d4a', '#7a4a6e'], ground: '#6b5aa8' },
};
export const FIELD_BOSS_THEME = { sky: ['#1b1433', '#3d2a5c'], ground: '#4a3b6b' };
