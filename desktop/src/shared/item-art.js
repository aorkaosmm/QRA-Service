// 장비 그림 (16×16 도트, 직접 설계한 오리지널 아트).
// 바탕 70종(분류마다 10)은 저마다 다른 실루엣으로, 재질 3단계는 색과 장식으로, 등급은 보석 · 룬 · 빛으로 구분한다.
// 유니크는 테마(16)마다 다른 장식 + 아이템마다 다른 색 조합, 세트는 세트마다 같은 색 · 문양,
// 레이드는 보스마다 다른 모양, 직업 무기는 직업 색. 같은 그림을 패널 · 상자 · 대장간 · 필드(Windows · 안드로이드)가 같이 쓴다.
//
// 글자 = 팔레트 칸: o 외곽선 · w 반짝임 · x 밝은 금속 · m 금속 · M 금속 그늘 · d 짙은 금속
//   y 장식(금테) · Y 장식 그늘 · z 장식 밝은 면 · n 손잡이 · 나무 · 가죽 · N 그늘 · b 밝은 면
//   g 보석 · G 보석 그늘 · h 보석 반짝임 · c 천 · C 천 그늘 · k 천 밝은 면 · v 안쪽(어두운 속)
//   r 룬 · 문양 · f 빛 · 불꽃(테마) · F 빛 밝은 면 · e 옅은 빛(반투명) · u 털 · U 털 그늘 · s 활시위(외곽선 없음)
//   q 반짝임 · Q 옅은 반짝임 (둘 다 외곽선 없음) · 1~6 무지개(태초 레이드)

import { baseById, uniqueById, setById, UNIQUES } from '../core/item-db.js';
import { RAID_BOSSES } from '../core/constants.js';
import { JOBS } from '../core/jobs.js';
import { JOB_CAPES, JOB_AURAS } from './job-looks.js';

export const ART = 16;
/** 무기 그림이 가리키는 각도 (도, 오른쪽 = 0 · 위 = 90) — 거대한 무기를 돌려 그릴 때 */
export const WEAPON_ART_ANGLE = { sword: 45, staff: 45, gun: 5, bow: 135 };
const INK = '#1a1423';

/* ── 격자 도구 ─────────────────────────────── */

const blank = () => Array.from({ length: ART }, () => Array(ART).fill('.'));
const toRows = (g) => g.map((r) => r.join(''));
const grid = (rows) => rows.map((r) => [...r.padEnd(ART, '.')].slice(0, ART));
const inside = (x, y) => x >= 0 && y >= 0 && x < ART && y < ART;
const getAt = (g, x, y) => (inside(x, y) ? g[y][x] : null);
/** 왼쪽 반(8칸)을 거울로 붙여 16칸으로. 오른쪽(그늘 쪽)은 밝은 글자를 한 단계 어둡게 */
const DARKER = { x: 'm', m: 'M', k: 'c', c: 'C', z: 'y', y: 'Y', b: 'n', n: 'N', u: 'U', F: 'f' };
function mirror(half, shadeRight = true) {
  return half.map((r) => {
    const right = [...r].reverse().map((ch, i) => (shadeRight && i >= 2 && DARKER[ch] ? DARKER[ch] : ch));
    return r + right.join('');
  });
}

/** 외곽선을 만들지 않는 칸: 빈칸 · 외곽선 · 옅은 빛(e · Q) · 반짝임(q) · 활시위(s) */
const SOFT = new Set(['.', 'o', 'e', 's', 'q', 'Q']);
/** 빈칸 중 칠한 칸과 맞닿은(상하좌우) 곳을 외곽선으로 */
function outline(g) {
  const out = g.map((r) => [...r]);
  for (let y = 0; y < ART; y++) {
    for (let x = 0; x < ART; x++) {
      if (g[y][x] !== '.') continue;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const v = inside(x + dx, y + dy) ? g[y + dy][x + dx] : '.';
        if (!SOFT.has(v)) { out[y][x] = 'o'; break; }
      }
    }
  }
  return out;
}

/*
 * 대각선 좌표 (검 · 지팡이): a = x - y (손잡이 → 끝, 오른쪽 위로), c = x + y (가로지름, 오른쪽 아래로).
 * c = 15 · 16 두 줄이 가운데 축. 한 줄(가로 행)에서 왼쪽 칸이 c 가 작다 → 밝은 면, 오른쪽이 그늘.
 */
function putAC(g, a, c, ch) {
  if (((a + c) & 1) !== 0) return;
  const x = (a + c) / 2;
  const y = (c - a) / 2;
  if (inside(x, y)) g[y][x] = ch;
}
const getAC = (g, a, c) => {
  if (((a + c) & 1) !== 0) return null;
  const x = (a + c) / 2;
  const y = (c - a) / 2;
  return inside(x, y) ? g[y][x] : null;
};

/** 칼날 · 몸통: a0..a1 동안 c 범위 [lo(a), hi(a)] 를 밝은 면 → 그늘로 칠한다 */
function band(g, a0, a1, lo, hi, shade = bladeShade) {
  for (let a = a0; a <= a1; a++) {
    const L = typeof lo === 'function' ? lo(a) : lo;
    const H = typeof hi === 'function' ? hi(a) : hi;
    for (let c = L; c <= H; c++) putAC(g, a, c, shade(c - L, H - L, a));
  }
}
function bladeShade(i, n) {
  if (n <= 0) return 'x';
  if (i === 0) return 'x';
  if (i === n && n >= 2) return 'M';
  return 'm';
}
const gripShade = (i, n, a) => (Math.floor(a / 2) % 2 === 0 ? (i === 0 ? 'b' : 'n') : 'N');
const trimShade = (i, n) => (i === 0 ? 'z' : i === n && n >= 2 ? 'Y' : 'y');

/** 칼날 끝을 뾰족하게: 맨 끝 몇 칸의 폭을 줄인다 */
const taper = (tip, lo, hi, len = 2) => [
  (a) => (a > tip - len ? Math.max(lo, Math.min(hi, 15 + Math.floor((a - (tip - len)) / 2))) : lo),
  (a) => (a > tip - len ? Math.min(hi, Math.max(lo, 16 - Math.floor((a - (tip - len)) / 2))) : hi),
];

/* ── 검 10종 ─────────────────────────────── */
// 각 함수는 (g, opt) 로 칠한다. opt.gem = 보석 칸을 쓸지, opt.ornate = 재질 장식(정예 이상), opt.grand = 최상급 장식

function pommel(g, a, opt, size = 1) {
  band(g, a - size, a, 15 - (size > 1 ? 1 : 0), 16 + (size > 1 ? 1 : 0), trimShade);
  if (opt.gem) putAC(g, a - (size > 1 ? 1 : 0), 15 + ((a - (size > 1 ? 1 : 0)) & 1 ? 0 : 1), 'g');
}

const SWORDS = [
  // 0 숏소드: 짧고 넓적한 날 + 일자 가드
  (g, o) => {
    band(g, -1, 8, 15, 16);
    putAC(g, 9, 15, 'w');
    band(g, -3, -2, 12, 19, trimShade);
    band(g, -8, -4, 15, 16, gripShade);
    pommel(g, -9, o);
  },
  // 1 롱소드: 긴 곧은 날 + 끝이 살짝 굽은 가드 + 둥근 폼멜
  (g, o) => {
    band(g, -3, 12, 15, 16);
    putAC(g, 13, 15, 'w');
    band(g, -5, -4, 12, 19, trimShade);
    putAC(g, -3, 11, 'y'); putAC(g, -3, 19, 'Y');
    band(g, -10, -6, 15, 16, gripShade);
    pommel(g, -12, o, 2);
    if (o.ornate) for (let a = -1; a <= 7; a += 4) putAC(g, a, 16, 'M');
  },
  // 2 브로드소드: 넓은 날(4칸) + 가운데 홈 + 바구니 가드
  (g, o) => {
    band(g, -3, 10, 14, 17, (i, n) => (i === 0 ? 'x' : i === 1 ? 'm' : i === 2 ? (o.ornate ? 'M' : 'm') : 'M'));
    band(g, 11, 12, 15, 16);
    putAC(g, 13, 15, 'w');
    band(g, -5, -4, 11, 20, trimShade);
    band(g, -7, -6, 12, 13, trimShade); band(g, -7, -6, 18, 19, trimShade);
    band(g, -10, -6, 15, 16, gripShade);
    pommel(g, -12, o, 2);
  },
  // 3 세이버: 살짝 휜 날 + 손을 감싸는 D자 가드
  (g, o) => {
    const off = (a) => (a > 6 ? 1 : 0) + (a > 10 ? 1 : 0);
    band(g, -3, 12, (a) => 15 + off(a), (a) => 16 + off(a));
    putAC(g, 13, 17, 'w');
    band(g, -5, -4, 13, 18, trimShade);
    band(g, -11, -5, 19, 19, trimShade);
    band(g, -12, -11, 16, 19, trimShade);
    band(g, -10, -6, 15, 16, gripShade);
    pommel(g, -12, o, 1);
  },
  // 4 시미터: 크게 휘며 끝으로 갈수록 넓어지는 날
  (g, o) => {
    const off = (a) => (a > 3 ? 1 : 0) + (a > 7 ? 1 : 0) + (a > 10 ? 1 : 0);
    const wide = (a) => (a > 4 && a < 11 ? 1 : 0);
    band(g, -3, 12, (a) => 15 + off(a), (a) => 16 + off(a) + wide(a));
    putAC(g, 13, 18, 'w');
    band(g, -5, -4, 13, 18, trimShade);
    band(g, -10, -6, 15, 16, gripShade);
    pommel(g, -11, o, 1);
    putAC(g, -12, 14, 'y');
  },
  // 5 에스톡: 바늘처럼 가는 긴 날 + 둥근 컵 가드
  (g, o) => {
    band(g, -3, 13, 15, 15, () => 'x');
    band(g, -3, 11, 16, 16, () => 'M');
    band(g, -6, -4, 13, 18, trimShade);
    putAC(g, -5, 12, 'z'); putAC(g, -5, 19, 'Y');
    band(g, -11, -7, 15, 16, gripShade);
    pommel(g, -12, o, 1);
  },
  // 6 카타나: 아주 살짝 휜 날 + 둥근 츠바 + 마름모 무늬 손잡이
  (g, o) => {
    const off = (a) => (a > 8 ? 1 : 0);
    band(g, -2, 13, (a) => 15 + off(a), (a) => 16 + off(a), (i, n, a) => (i === 0 ? (a % 3 === 0 ? 'w' : 'x') : 'm'));
    band(g, -4, -3, 13, 18, (i) => (i === 0 ? 'z' : 'Y'));
    band(g, -12, -5, 15, 16, (i, n, a) => ((a & 1) === 0 ? (i === 0 ? 'b' : 'n') : 'N'));
    band(g, -13, -13, 15, 16, trimShade);
  },
  // 7 바스타드 소드: 긴 날 + 칼끝 쪽으로 꺾인 가드 + 긴 손잡이
  (g, o) => {
    band(g, -2, 12, 15, 16);
    putAC(g, 13, 15, 'w');
    band(g, -4, -3, 12, 19, trimShade);
    putAC(g, -2, 11, 'y'); putAC(g, -1, 10, 'y'); putAC(g, -2, 19, 'Y'); putAC(g, -1, 20, 'Y');
    band(g, -11, -5, 15, 16, gripShade);
    pommel(g, -13, o, 1);
    if (o.ornate) band(g, 0, 4, 16, 16, () => 'M');
  },
  // 8 클레이모어: 넓고 긴 날 + 앞으로 기운 큰 가드 + 네잎 장식
  (g, o) => {
    band(g, -1, 11, 14, 17, (i, n) => (i === 0 ? 'x' : i === 3 ? 'M' : 'm'));
    band(g, 12, 13, 15, 16);
    putAC(g, 13, 15, 'w');
    band(g, -3, -2, 10, 21, trimShade);
    for (const c of [9, 22]) { putAC(g, -1, c, 'y'); putAC(g, -3, c, 'y'); putAC(g, -2, c + (c < 15 ? -1 : 1), 'z'); }
    band(g, -10, -4, 15, 16, gripShade);
    pommel(g, -12, o, 2);
  },
  // 9 플랑베르주: 물결치는 불꽃 날 + 양옆 고리
  (g, o) => {
    const wave = (a) => (Math.floor(a / 2) % 2 === 0 ? 1 : 0);
    band(g, -3, 12, (a) => 15 - wave(a), (a) => 16 + wave(a));
    putAC(g, 13, 15, 'w');
    band(g, -5, -4, 12, 19, trimShade);
    putAC(g, -3, 13, 'y'); putAC(g, -3, 18, 'Y');
    band(g, -10, -6, 15, 16, gripShade);
    pommel(g, -12, o, 2);
  },
];

/* ── 도형 도구 (빛은 왼쪽 위에서) ─────────────────────────────── */

/** 칸 하나 칠하기 (격자 밖은 무시) */
const px = (g, x, y, ch) => { if (inside(x, y)) g[y][x] = ch; };
/** 타원 채우기: 왼쪽 위가 밝고 오른쪽 아래가 그늘. tone = { hi, mid, lo, spec } */
function ellipse(g, cx, cy, rx, ry, tone = METAL, cut = null) {
  for (let y = 0; y < ART; y++) {
    for (let x = 0; x < ART; x++) {
      const nx = (x + 0.5 - cx) / rx;
      const ny = (y + 0.5 - cy) / ry;
      if (nx * nx + ny * ny > 1) continue;
      if (cut && !cut(x, y)) continue;
      const l = -(nx + ny * 1.1);
      g[y][x] = tone.spec && Math.abs(nx + 0.38) < 0.22 && Math.abs(ny + 0.42) < 0.2 ? tone.spec : l > 0.55 ? tone.hi : l < -0.45 ? tone.lo : tone.mid;
    }
  }
}
/** 직사각형 (x0..x1, y0..y1 포함). 위 · 왼쪽 가장자리는 밝게, 오른쪽 · 아래는 그늘 */
function rect(g, x0, y0, x1, y1, tone = METAL, edge = true) {
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      let ch = tone.mid;
      if (edge && (y === y0 || x === x0) && tone.hi) ch = tone.hi;
      if (edge && (x === x1 || y === y1) && tone.lo && x1 > x0) ch = tone.lo;
      px(g, x, y, ch);
    }
  }
}
/** 선 (브레젠험) */
function line(g, x0, y0, x1, y1, ch) {
  const dx = Math.abs(x1 - x0);
  const dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  for (;;) {
    px(g, x0, y0, typeof ch === 'function' ? ch(x0, y0) : ch);
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x0 += sx; }
    if (e2 <= dx) { err += dx; y0 += sy; }
  }
}
/** 다각형 채우기 (점 = [[x, y], ...], 칸 가운데 기준). 가운데 x 보다 왼쪽은 밝은 면, 오른쪽은 그늘 */
function poly(g, pts, tone = METAL, split = null) {
  const xs = pts.map((p) => p[0]);
  const mid = split ?? (Math.min(...xs) + Math.max(...xs)) / 2;
  for (let y = 0; y < ART; y++) {
    for (let x = 0; x < ART; x++) {
      const X = x + 0.5;
      const Y = y + 0.5;
      let inPoly = false;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [xi, yi] = pts[i];
        const [xj, yj] = pts[j];
        if ((yi > Y) !== (yj > Y) && X < ((xj - xi) * (Y - yi)) / (yj - yi) + xi) inPoly = !inPoly;
      }
      if (inPoly) g[y][x] = X < mid - 0.6 ? tone.hi : X > mid + 0.6 ? tone.lo : tone.mid;
    }
  }
}
/** 왼쪽 반만 그리고 거울로 (도형 함수를 그대로 쓰고 오른쪽을 지운 뒤 뒤집어 붙인다) */
function symmetric(g, darkenRight = true) {
  for (let y = 0; y < ART; y++) {
    for (let x = 0; x < 8; x++) {
      const ch = g[y][x];
      g[y][15 - x] = darkenRight && x <= 5 && DARKER[ch] ? DARKER[ch] : ch;
    }
  }
}
const METAL = { hi: 'x', mid: 'm', lo: 'M', spec: 'w' };
const TRIM = { hi: 'z', mid: 'y', lo: 'Y' };
const WOOD = { hi: 'b', mid: 'n', lo: 'N' };
const CLOTH = { hi: 'k', mid: 'c', lo: 'C' };
const GEM = { hi: 'h', mid: 'g', lo: 'G', spec: 'h' };
const FUR = { hi: 'u', mid: 'u', lo: 'U' };
const DARK = { hi: 'v', mid: 'v', lo: 'v' };
const GLOW = { hi: 'F', mid: 'f', lo: 'f' };

/* ── 지팡이 10종: 대각선 자루 + 머리 ─────────────────────────────── */

function shaft(g, a0, a1, tone = 'wood') {
  const sh = tone === 'bone'
    ? (i, n, a) => (a % 4 === 0 ? 'U' : i === 0 ? 'u' : 'U')
    : (i, n, a) => (i === 0 ? 'b' : (a % 6 === 0 ? 'N' : 'n'));
  band(g, a0, a1, 15, 16, sh);
}

const STAFFS = [
  // 0 지팡이: 옹이진 나무 머리 + 감긴 가지
  (g, o) => {
    shaft(g, -13, 4);
    ellipse(g, 11.6, 4.3, 2.6, 2.8, WOOD);
    px(g, 13, 1, 'n'); px(g, 14, 2, 'N'); px(g, 9, 2, 'b');
    px(g, 11, 4, o.gem ? 'g' : 'N'); px(g, 12, 4, o.gem ? 'G' : 'N');
    px(g, 8, 7, 'c'); px(g, 7, 7, 'k'); px(g, 8, 8, 'C');
  },
  // 1 완드: 짧고 가는 자루 + 별 모양 끝
  (g, o) => {
    band(g, -7, 4, 15, 15, () => 'b');
    band(g, -7, 2, 16, 16, () => 'N');
    band(g, -9, -8, 15, 16, trimShade);
    poly(g, [[11, 1], [12, 3.5], [14.5, 4], [12.5, 5.5], [13, 8], [11, 6.5], [9, 8], [9.5, 5.5], [7.5, 4], [10, 3.5]], GEM);
    px(g, 11, 4, 'h');
  },
  // 2 마도봉: 금속 덧댄 막대 + 떠 있는 고리
  (g, o) => {
    shaft(g, -13, 6);
    band(g, 5, 9, 15, 16, (i) => (i === 0 ? 'z' : 'y'));
    band(g, -3, -2, 15, 16, trimShade);
    for (const [x, y] of [[10, 1], [11, 1], [12, 1], [13, 2], [14, 3], [14, 4], [13, 5], [9, 2], [8, 3], [8, 4], [9, 5]]) px(g, x, y, 'F');
    px(g, 12, 4, 'w');
  },
  // 3 수정 지팡이: 뾰족한 수정 세 덩이
  (g, o) => {
    shaft(g, -13, 3);
    band(g, 2, 3, 14, 17, trimShade);
    poly(g, [[10, 7], [11.5, 0.5], [13, 7]], GEM);
    poly(g, [[8, 7.5], [8.5, 3], [10.5, 7]], GEM);
    poly(g, [[12.5, 7], [14.5, 3.5], [15, 8]], GEM);
  },
  // 4 룬 지팡이: 마름모 돌 머리 + 빛나는 룬
  (g, o) => {
    shaft(g, -13, 3);
    poly(g, [[11.5, 0.2], [15.2, 4], [11.5, 7.8], [7.8, 4]], { hi: 'x', mid: 'm', lo: 'M' }, 11.5);
    px(g, 11, 2, 'r'); px(g, 11, 3, 'r'); px(g, 12, 3, 'r'); px(g, 11, 4, 'r'); px(g, 10, 5, 'r'); px(g, 12, 5, 'r');
  },
  // 5 뼈 완드: 뼈 자루 + 작은 해골 + 장식 고리
  (g, o) => {
    shaft(g, -11, 3, 'bone');
    band(g, -1, 0, 15, 16, trimShade);
    band(g, -13, -12, 14, 17, (i) => (i === 0 ? 'u' : 'U'));
    ellipse(g, 11.5, 3.8, 3, 2.9, { hi: 'u', mid: 'u', lo: 'U' });
    px(g, 10, 4, 'v'); px(g, 12, 4, 'v'); px(g, 11, 5, 'U'); px(g, 10, 6, 'U'); px(g, 12, 6, 'U');
    if (o.gem) { px(g, 10, 4, 'g'); px(g, 12, 4, 'g'); }
  },
  // 6 셉터: 짧고 화려한 금 머리 + 날개 모양 돌기
  (g, o) => {
    shaft(g, -11, 2);
    band(g, -13, -12, 15, 16, trimShade);
    ellipse(g, 11.5, 4.5, 2.7, 2.7, TRIM);
    px(g, 11, 0, 'y'); px(g, 11, 1, 'z'); px(g, 15, 4, 'Y'); px(g, 14, 4, 'y'); px(g, 8, 4, 'z'); px(g, 11, 8, 'Y');
    px(g, 11, 4, 'g'); px(g, 12, 4, 'G'); px(g, 11, 3, 'h');
  },
  // 7 별 지팡이: 큰 별 + 빛 알갱이
  (g, o) => {
    shaft(g, -13, 2);
    poly(g, [[11.5, 0], [12.8, 3.2], [16, 3.6], [13.6, 5.7], [14.4, 9], [11.5, 7.2], [8.6, 9], [9.4, 5.7], [7, 3.6], [10.2, 3.2]], TRIM, 11.5);
    px(g, 11, 4, o.gem ? 'g' : 'z'); px(g, 11, 5, o.gem ? 'G' : 'y');
  },
  // 8 대마도사의 홀: 초승달 집게가 감싼 구슬
  (g, o) => {
    shaft(g, -13, 2);
    for (const [x, y] of [[8, 4], [8, 3], [9, 2], [10, 1], [11, 1], [8, 5], [9, 6], [14, 7], [15, 6], [15, 5], [14, 2], [15, 3], [15, 4]]) px(g, x, y, x < 12 ? 'z' : 'Y');
    ellipse(g, 12, 4.2, 2.1, 2.1, GEM);
    px(g, 13, 1, 'y');
  },
  // 9 현자의 지팡이: 갈고리 머리 + 매달린 등불
  (g, o) => {
    shaft(g, -13, 6);
    for (const [x, y] of [[11, 4], [11, 3], [11, 2], [12, 1], [13, 1], [14, 2], [14, 3]]) px(g, x, y, 'n');
    px(g, 12, 2, 'b');
    px(g, 14, 4, 'y');
    rect(g, 13, 5, 15, 7, { hi: 'F', mid: 'f', lo: 'Y' });
    px(g, 14, 8, 'Y');
  },
];

/* ── 활 10종 (대각선: 시위는 오른쪽 아래, 활대는 왼쪽 위로 휜다) ─────────────────────────────── */

/** 굵은 선: 점 목록을 잇는 띠를 반폭 r(t) 로 칠한다. 빛은 왼쪽 위. tone 이 함수면 (t, s) → 글자 */
function stroke(g, pts, r, tone = WOOD) {
  for (let y = 0; y < ART; y++) {
    for (let x = 0; x < ART; x++) {
      const X = x + 0.5;
      const Y = y + 0.5;
      let best = 1e9;
      let bx = 0;
      let by = 0;
      let bt = 0;
      for (let i = 0; i < pts.length - 1; i++) {
        const [x0, y0] = pts[i];
        const [x1, y1] = pts[i + 1];
        const dx = x1 - x0;
        const dy = y1 - y0;
        const t = Math.max(0, Math.min(1, ((X - x0) * dx + (Y - y0) * dy) / (dx * dx + dy * dy || 1)));
        const d = (X - x0 - dx * t) ** 2 + (Y - y0 - dy * t) ** 2;
        if (d < best) { best = d; bx = x0 + dx * t; by = y0 + dy * t; bt = (i + t) / (pts.length - 1); }
      }
      const rr = typeof r === 'function' ? r(bt) : r;
      if (best > rr * rr) continue;
      const s = (-(X - bx) - (Y - by)) * Math.SQRT1_2 / Math.max(0.5, rr);
      const ch = typeof tone === 'function' ? tone(bt, s) : s > 0.3 ? tone.hi : s < -0.3 ? tone.lo : tone.mid;
      if (ch) g[y][x] = ch;
    }
  }
}
/** 활대 곡선: 대각선 좌표 a ∈ [-A, A], c(u) = C0 - B(1 - u²) + f(u) (u = a / A) */
function bowCurve(A, C0, B, f = () => 0, n = 33) {
  return Array.from({ length: n }, (_, i) => {
    const u = -1 + (2 * i) / (n - 1);
    const a = u * A;
    const c = C0 - B * (1 - u * u) + f(u);
    return [(a + c) / 2, (c - a) / 2];
  });
}
/** 곡선 위 t(0~1) 지점 */
const at = (pts, t) => {
  const f = Math.max(0, Math.min(1, t)) * (pts.length - 1);
  const i = Math.min(pts.length - 2, Math.floor(f));
  const k = f - i;
  return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * k, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * k];
};
/** 시위: 두 점을 잇는 가는 줄 (외곽선 없음) */
function bowString(g, p0, p1) {
  line(g, Math.round(p0[0] - 0.5), Math.round(p0[1] - 0.5), Math.round(p1[0] - 0.5), Math.round(p1[1] - 0.5), 's');
}
/** 손잡이 감개: 곡선 가운데 t 범위를 가죽 · 장식 색으로 */
const gripTone = (base, lo = 0.43, hi = 0.57, wrap = 'N', edge = 'y') => (t, s) => {
  if (t >= lo && t <= hi) return Math.abs(t - lo) < 0.025 || Math.abs(t - hi) < 0.025 ? edge : s > 0.3 ? 'n' : wrap;
  return typeof base === 'function' ? base(t, s) : s > 0.3 ? base.hi : s < -0.3 ? base.lo : base.mid;
};
const taperR = (mid, tip) => (t) => tip + (mid - tip) * (1 - Math.abs(t - 0.5) * 2) ** 0.7;

/** 활 한 자루: 활대 + 시위(끝 두 점 사이) + 손잡이 */
function bow(g, o, { A, C0, B, f, r, tone = WOOD, nock = 1, grip = true }) {
  const pts = bowCurve(A, C0, B, f);
  stroke(g, pts, r, grip ? gripTone(tone) : tone);
  const i0 = Math.round((1 - nock) * (pts.length - 1) / 2);
  bowString(g, pts[i0], pts[pts.length - 1 - i0]);
  if (o.gem) { const [x, y] = at(pts, 0.5); px(g, Math.floor(x), Math.floor(y), 'g'); }
  return pts;
}

const BOWS = [
  // 0 단궁: 짧고 단순한 활
  (g, o) => {
    bow(g, o, { A: 8.5, C0: 18, B: 7, r: 0.8 });
  },
  // 1 사냥활: 중간 길이 + 시위에 건 화살 (깃은 천 색)
  (g, o) => {
    const pts = bow(g, o, { A: 10, C0: 18.5, B: 7.5, r: taperR(1.0, 0.6) });
    const [gx, gy] = at(pts, 0.5);
    line(g, 11, 11, Math.floor(gx) - 2, Math.floor(gy) - 2, (x, y) => (getAt(g, x, y) === '.' || getAt(g, x, y) === 's' ? 'b' : getAt(g, x, y)));
    px(g, Math.floor(gx) - 3, Math.floor(gy) - 3, 'x'); px(g, Math.floor(gx) - 2, Math.floor(gy) - 3, 'm'); px(g, Math.floor(gx) - 3, Math.floor(gy) - 2, 'm');
    for (const [x, y, ch] of [[12, 11, 'c'], [11, 12, 'C'], [12, 12, 'k'], [13, 12, 'c'], [12, 13, 'C']]) px(g, x, y, ch);
  },
  // 2 장궁: 대각선을 다 쓰는 길고 가는 활
  (g, o) => {
    bow(g, o, { A: 13, C0: 17.5, B: 6, r: taperR(0.95, 0.55) });
  },
  // 3 복합궁: 바깥은 나무, 안쪽은 뿔을 덧댄 두 겹 활대 + 뼈 끝
  (g, o) => {
    const lam = (t, s) => (t < 0.06 || t > 0.94 ? 'u' : s > 0.1 ? 'b' : s > -0.25 ? 'n' : 'U');
    bow(g, o, { A: 10.5, C0: 18.5, B: 7.5, r: taperR(1.35, 0.7), tone: lam });
  },
  // 4 각궁: 깊게 휜 짧은 활대 + 앞으로 꺾인 뿔 귀 + 붉은 감개
  (g, o) => {
    const hook = (u) => -7 * Math.max(0, (Math.abs(u) - 0.75) / 0.25);
    const tone = (t, s) => (t < 0.12 || t > 0.88 ? (s > 0 ? 'u' : 'U') : (Math.abs(t - 0.3) < 0.035 || Math.abs(t - 0.7) < 0.035) ? 'c' : s > 0.3 ? 'b' : s < -0.3 ? 'N' : 'n');
    bow(g, o, { A: 10.5, C0: 19.5, B: 9, f: hook, r: taperR(1.15, 0.75), tone, nock: 0.75 });
  },
  // 5 반곡궁: 끝이 앞으로 휘는 활 + 금속 끝
  (g, o) => {
    const hook = (u) => -3.2 * Math.max(0, (Math.abs(u) - 0.8) / 0.2) ** 2;
    const tone = (t, s) => (t < 0.07 || t > 0.93 ? (s > 0 ? 'x' : 'M') : s > 0.3 ? 'b' : s < -0.3 ? 'N' : 'n');
    bow(g, o, { A: 11, C0: 18.5, B: 7, f: hook, r: taperR(1.0, 0.6), tone, nock: 0.84 });
  },
  // 6 전투활: 양끝과 손잡이에 칼날
  (g, o) => {
    const pts = bow(g, o, { A: 10, C0: 19, B: 7, r: taperR(1.05, 0.75) });
    const [x0, y0] = pts[0];
    const [x1, y1] = pts[pts.length - 1];
    for (const [x, y, ch] of [[x0 - 1.5, y0 + 0.5, 'x'], [x0 - 2.5, y0 + 1.5, 'm'], [x0 - 1.5, y0 + 1.5, 'M'], [x1 + 0.5, y1 - 1.5, 'x'], [x1 + 1.5, y1 - 2.5, 'm'], [x1 + 1.5, y1 - 1.5, 'M']]) px(g, Math.floor(x), Math.floor(y), ch);
    const [gx, gy] = at(pts, 0.5);
    for (const [dx, dy, ch] of [[-1, -1, 'x'], [-2, -2, 'x'], [-1, -2, 'm'], [-2, -1, 'm'], [-3, -3, 'w'], [0, -1, 'M'], [-1, 0, 'M']]) px(g, Math.floor(gx) + dx, Math.floor(gy) + dy, ch);
  },
  // 7 연궁: 개머리판이 달린 연발 쇠뇌
  (g, o) => {
    rect(g, 1, 7, 14, 8, WOOD);
    rect(g, 1, 9, 4, 11, WOOD);
    rect(g, 6, 4, 9, 6, METAL);
    for (let x = 6; x <= 9; x++) px(g, x, 3, x === 6 ? 'y' : 'Y');
    limb(g, 2, 13, (y) => 12.5 - 1.8 * (1 - ((y - 7.5) / 6) ** 2), { hi: 'x', mid: 'm', lo: 'M' }, 2);
    for (let y = 2; y <= 13; y++) if (y < 7 || y > 8) px(g, 9 + (y < 4 || y > 11 ? 1 : 0), y, 's');
    px(g, 15, 7, 'x');
  },
  // 8 대궁: 굵은 활대에 쇠판을 덧댄 큰 활
  (g, o) => {
    const tone = (t, s) => ([0.2, 0.8].some((p) => Math.abs(t - p) < 0.045) ? (s > 0.3 ? 'x' : s < -0.3 ? 'M' : 'm') : t < 0.04 || t > 0.96 ? 'y' : s > 0.3 ? 'b' : s < -0.3 ? 'N' : 'n');
    bow(g, o, { A: 13, C0: 19.5, B: 8.5, r: taperR(1.7, 0.85), tone });
  },
  // 9 뿔활: 마디진 뿔 두 개를 이은 활 (끝이 안으로 말린다)
  (g, o) => {
    const curl = (u) => 3 * Math.max(0, (Math.abs(u) - 0.78) / 0.22) ** 2;
    const tone = (t, s) => (Math.floor(t * 18) % 2 === 0 ? (s > 0.2 ? 'u' : 'U') : s > 0.5 ? 'u' : 'U');
    bow(g, o, { A: 11, C0: 18.5, B: 7, f: curl, r: taperR(1.4, 0.55), tone, nock: 0.8 });
  },
];

/** 세로 활대 (쇠뇌 팔) */
function limb(g, y0, y1, fx, tone = WOOD, thick = 2) {
  for (let y = y0; y <= y1; y++) {
    const x = Math.round(fx(y));
    for (let k = 0; k < thick; k++) px(g, x - k, y, k === 0 ? tone.hi : k === thick - 1 && thick > 2 ? tone.lo : tone.mid);
  }
}

/* ── 총 10종 (옆모습, 총구는 오른쪽) ─────────────────────────────── */

const GUNS = [
  // 0 화승총: 긴 총열 + 나무 몸통 + 불붙은 심지를 문 용두
  (g, o) => {
    rect(g, 5, 5, 15, 6, METAL);
    rect(g, 1, 7, 10, 8, WOOD);
    rect(g, 0, 8, 3, 10, WOOD);
    for (const [x, y] of [[6, 4], [5, 3]]) px(g, x, y, 'y');
    px(g, 4, 2, 'f'); px(g, 4, 1, 'F');
    px(g, 7, 9, 'y'); px(g, 7, 10, 'Y');
    if (o.ornate) for (const x of [9, 13]) { px(g, x, 5, 'z'); px(g, x, 6, 'y'); }
  },
  // 1 권총: 짧은 부싯돌 권총 + 휜 손잡이 + 방아쇠 울
  (g, o) => {
    rect(g, 6, 5, 15, 6, METAL);
    rect(g, 4, 5, 7, 7, TRIM);
    rect(g, 2, 7, 5, 8, WOOD);
    rect(g, 1, 9, 4, 11, WOOD);
    px(g, 1, 12, 'y'); px(g, 2, 12, 'Y');
    px(g, 4, 4, 'M'); px(g, 5, 3, 'm');
    for (const [x, y] of [[6, 8], [7, 9], [8, 8]]) px(g, x, y, 'y');
  },
  // 2 리볼버: 원통 탄창 + 손잡이
  (g, o) => {
    rect(g, 9, 5, 15, 6, METAL);
    ellipse(g, 7.5, 6.5, 2.4, 2.1, METAL);
    for (const [x, y] of [[6, 6], [8, 6], [7, 7]]) px(g, x, y, 'v');
    rect(g, 4, 5, 5, 8, METAL);
    rect(g, 2, 8, 5, 12, WOOD);
    px(g, 15, 4, 'x');
    for (const [x, y] of [[6, 9], [7, 10], [8, 9]]) px(g, x, y, 'y');
  },
  // 3 머스킷: 아주 긴 총열 + 총검
  (g, o) => {
    rect(g, 3, 6, 12, 7, METAL);
    rect(g, 0, 8, 9, 9, WOOD);
    rect(g, 0, 10, 2, 11, WOOD);
    for (const [x, y, ch] of [[13, 6, 'x'], [14, 5, 'x'], [15, 4, 'w'], [13, 7, 'M'], [14, 6, 'm']]) px(g, x, y, ch);
    px(g, 6, 5, 'y'); px(g, 5, 10, 'y');
  },
  // 4 데린저: 위아래 쌍총열 + 상아 손잡이
  (g, o) => {
    rect(g, 6, 4, 13, 5, METAL);
    rect(g, 6, 6, 13, 7, METAL);
    rect(g, 4, 4, 6, 8, TRIM);
    rect(g, 3, 8, 5, 11, FUR);
    px(g, 2, 11, 'U'); px(g, 3, 12, 'U');
    px(g, 7, 8, 'y'); px(g, 7, 9, 'Y');
    px(g, 13, 4, 'v'); px(g, 13, 6, 'v');
  },
  // 5 카빈: 짧은 소총 + 휜 탄창 + 멜빵 고리
  (g, o) => {
    rect(g, 7, 5, 15, 6, METAL);
    rect(g, 1, 7, 11, 8, WOOD);
    rect(g, 0, 7, 2, 10, WOOD);
    rect(g, 7, 9, 8, 10, METAL);
    px(g, 8, 11, 'M'); px(g, 9, 11, 'M');
    px(g, 12, 7, 'y'); px(g, 4, 9, 'y');
  },
  // 6 블런더버스: 나팔처럼 벌어진 총구 + 놋쇠 띠
  (g, o) => {
    rect(g, 6, 5, 12, 7, TRIM);
    rect(g, 13, 4, 13, 8, TRIM);
    rect(g, 14, 3, 15, 9, TRIM);
    for (let y = 5; y <= 7; y++) px(g, 15, y, 'v');
    rect(g, 1, 7, 7, 9, WOOD);
    rect(g, 0, 9, 3, 11, WOOD);
    for (const x of [8, 11]) for (let y = 5; y <= 7; y++) px(g, x, y, 'Y');
  },
  // 7 연발총: 놋쇠 몸통 + 관형 탄창 + 지렛대 고리
  (g, o) => {
    rect(g, 6, 5, 15, 6, METAL);
    rect(g, 7, 7, 14, 7, { hi: 'M', mid: 'M', lo: 'M' });
    rect(g, 3, 5, 6, 8, TRIM);
    rect(g, 0, 7, 3, 10, WOOD);
    for (const [x, y] of [[3, 9], [3, 10], [4, 11], [5, 11], [6, 11], [7, 10], [7, 9]]) px(g, x, y, 'y');
  },
  // 8 저격총: 긴 총열 + 망원 조준경 + 두 발 받침
  (g, o) => {
    rect(g, 5, 7, 14, 7, METAL);
    rect(g, 15, 6, 15, 8, METAL);
    rect(g, 0, 8, 7, 9, WOOD);
    rect(g, 0, 10, 2, 11, WOOD);
    rect(g, 3, 4, 10, 5, { hi: 'm', mid: 'M', lo: 'd' });
    px(g, 3, 4, 'g'); px(g, 10, 4, 'h'); px(g, 10, 5, 'g');
    px(g, 5, 6, 'd'); px(g, 8, 6, 'd');
    for (const [x, y] of [[11, 8], [10, 9], [12, 9], [9, 10], [13, 10]]) px(g, x, y, 'M');
  },
  // 9 핸드캐논: 굵고 짧은 포신 + 쇠테 + 나무 손잡이
  (g, o) => {
    rect(g, 6, 4, 14, 8, METAL);
    for (const x of [7, 10, 13]) rect(g, x, 3, x, 9, TRIM);
    px(g, 15, 5, 'v'); px(g, 15, 6, 'v'); px(g, 15, 7, 'v');
    px(g, 15, 4, 'M'); px(g, 15, 8, 'M');
    rect(g, 1, 8, 6, 9, WOOD);
    rect(g, 0, 10, 2, 11, WOOD);
    px(g, 8, 2, 'f'); px(g, 8, 1, 'F');
  },
];

/* ── 투구 10종 (앞모습, 좌우 대칭) ─────────────────────────────── */

const HELMETS = [
  // 0 가죽 모자: 둥근 가죽 모자 + 바느질 줄 + 접힌 챙
  (g, o) => {
    ellipse(g, 8, 9.2, 6, 6.2, WOOD, (x, y) => y <= 10);
    rect(g, 1, 10, 7, 11, { hi: 'n', mid: 'N', lo: 'N' }, false);
    px(g, 7, 5, 'N'); px(g, 7, 7, 'N'); px(g, 7, 9, 'N');
    symmetric(g);
  },
  // 1 두건: 뾰족한 두건 + 얼굴 자리 그늘
  (g, o) => {
    poly(g, [[8, 1], [3.2, 6], [2, 14.5], [8, 15]], CLOTH, 4.5);
    ellipse(g, 8, 10, 3.6, 3.8, DARK);
    for (let y = 7; y <= 13; y++) if (g[y][4] === 'k') px(g, 4, y, 'c');
    symmetric(g);
  },
  // 2 철모: 둥근 머리 + 넓은 챙
  (g, o) => {
    ellipse(g, 8, 9, 4.8, 5.5, METAL, (x, y) => y <= 9);
    rect(g, 0, 10, 7, 11, { hi: 'x', mid: 'm', lo: 'M' });
    px(g, 7, 3, 'y'); px(g, 7, 4, 'Y');
    symmetric(g);
  },
  // 3 사슬 코이프: 머리 · 목을 덮는 사슬 + 얼굴 구멍
  (g, o) => {
    ellipse(g, 8, 8, 6, 6.8, METAL);
    rect(g, 2, 11, 7, 14, METAL, false);
    for (let y = 2; y <= 14; y++) for (let x = 0; x < 8; x++) if ('xmM'.includes(g[y][x]) && (x + y) % 2) g[y][x] = g[y][x] === 'x' ? 'm' : 'M';
    ellipse(g, 8, 9.5, 3.2, 3.4, DARK);
    symmetric(g);
  },
  // 4 바이저 투구: 뾰족한 머리 + 얼굴 가리개 + 눈 틈
  (g, o) => {
    poly(g, [[8, 0.5], [3, 7], [3, 14], [8, 14.5]], METAL, 5.5);
    rect(g, 3, 8, 7, 8, DARK);
    for (const [x, y] of [[5, 10], [7, 10], [6, 12]]) px(g, x, y, 'v');
    rect(g, 3, 7, 7, 7, TRIM, false);
    symmetric(g);
  },
  // 5 뿔 투구: 둥근 투구 + 위로 휜 큰 뿔
  (g, o) => {
    ellipse(g, 8, 10, 4.6, 4.8, METAL, (x, y) => y <= 12);
    rect(g, 3, 11, 7, 12, TRIM);
    rect(g, 7, 7, 7, 12, { hi: 'm', mid: 'M', lo: 'M' }, false);
    for (const [x, y] of [[3, 8], [2, 7], [1, 6], [1, 5], [0, 4], [0, 3], [1, 2]]) px(g, x, y, 'u');
    for (const [x, y] of [[2, 8], [1, 7], [0, 6], [0, 5]]) px(g, x, y, 'U');
    symmetric(g);
  },
  // 6 서클릿: 가는 머리띠 + 이마 보석
  (g, o) => {
    for (const [x, y] of [[1, 8], [2, 9], [3, 9], [4, 10], [5, 10], [6, 10], [7, 10]]) px(g, x, y, 'y');
    for (const [x, y] of [[2, 10], [3, 10], [4, 11], [5, 11], [6, 11], [7, 11]]) px(g, x, y, 'Y');
    px(g, 7, 8, 'z'); px(g, 7, 9, 'y'); px(g, 6, 9, 'z');
    symmetric(g, false);
    ellipse(g, 8, 8.2, 1.6, 1.8, GEM);
  },
  // 7 그레이트 헬름: 통 모양 + 십자 눈 틈 + 못
  (g, o) => {
    rect(g, 2, 3, 7, 14, METAL);
    rect(g, 3, 2, 7, 2, METAL, false);
    rect(g, 3, 7, 7, 7, DARK);
    rect(g, 7, 7, 7, 11, DARK);
    for (const [x, y] of [[3, 4], [3, 12], [5, 13]]) px(g, x, y, 'z');
    rect(g, 2, 9, 2, 9, TRIM, false);
    symmetric(g);
  },
  // 8 가면: 눈구멍 뚫린 가면 + 장식 줄
  (g, o) => {
    ellipse(g, 8, 8.5, 6, 6.6, METAL);
    ellipse(g, 5.2, 7.6, 1.6, 1.1, DARK);
    for (const [x, y] of [[3, 4], [4, 4], [5, 5], [7, 3], [7, 4]]) px(g, x, y, 'y');
    for (const [x, y] of [[6, 11], [7, 12], [4, 11]]) px(g, x, y, 'M');
    symmetric(g);
  },
  // 9 왕관: 띠 + 뾰족한 끝 다섯 + 보석
  (g, o) => {
    rect(g, 1, 9, 7, 12, TRIM);
    poly(g, [[1, 9.5], [1.5, 4], [3.5, 9]], TRIM);
    poly(g, [[4, 9.5], [5.2, 2.5], [6.5, 9]], TRIM);
    poly(g, [[7, 9.5], [8, 1], [9, 9.5]], TRIM, 8);
    px(g, 3, 10, 'g'); px(g, 3, 11, 'G'); px(g, 7, 10, 'g'); px(g, 7, 11, 'G');
    px(g, 1, 3, 'h'); px(g, 5, 2, 'h');
    symmetric(g);
  },
];

/* ── 갑옷 10종 (앞모습) ─────────────────────────────── */

/** 몸통 틀: 어깨 · 몸판 · 허리 (tone 으로) */
function torso(g, tone, { shoulder = 1, waist = 13, sleeve = true, neck = true } = {}) {
  poly(g, [[1 - shoulder * 0.5, 3.5], [5, 2], [8, 2.5], [8, waist + 1], [3, waist + 1], [3, 7], [1.2, 9]], tone, 5);
  if (sleeve) rect(g, 0, 4, 1, 9, tone, false);
  if (neck) ellipse(g, 8, 2.4, 2.3, 1.6, DARK);
}

const ARMORS = [
  // 0 누빈 옷: 누빔 줄이 있는 천 옷
  (g, o) => {
    torso(g, CLOTH);
    for (let y = 4; y <= 13; y++) { px(g, 5, y, 'C'); if (y % 3 === 0) for (let x = 3; x <= 7; x++) px(g, x, y, 'C'); }
    symmetric(g);
  },
  // 1 가죽 갑옷: 가죽 조끼 + 띠 · 버클
  (g, o) => {
    torso(g, WOOD);
    for (let x = 1; x <= 7; x++) px(g, x, 10 - Math.floor(x / 3), 'N');
    px(g, 7, 7, 'y'); px(g, 7, 12, 'y'); rect(g, 3, 12, 7, 12, { hi: 'N', mid: 'N', lo: 'N' }, false); px(g, 7, 12, 'z');
    symmetric(g);
  },
  // 2 사슬 갑옷: 고리 무늬 + 긴 소매
  (g, o) => {
    torso(g, METAL);
    for (let y = 2; y <= 14; y++) for (let x = 0; x < 8; x++) if ('xmM'.includes(g[y][x]) && (x + y) % 2) g[y][x] = g[y][x] === 'x' ? 'm' : 'M';
    rect(g, 3, 13, 7, 13, WOOD, false);
    symmetric(g);
  },
  // 3 비늘 갑옷: 겹친 비늘
  (g, o) => {
    torso(g, METAL);
    for (let y = 4; y <= 13; y++) for (let x = 1; x < 8; x++) if ('xmM'.includes(g[y][x]) && (x + (y % 2) * 1) % 2 === 0) g[y][x] = 'M';
    symmetric(g);
  },
  // 4 브리간딘: 천 위에 박힌 징
  (g, o) => {
    torso(g, CLOTH);
    for (let y = 4; y <= 12; y += 2) for (let x = 3 + (y % 4 ? 1 : 0); x <= 7; x += 2) px(g, x, y, 'z');
    rect(g, 0, 3, 2, 5, METAL);
    symmetric(g);
  },
  // 5 수도사 로브: 발까지 오는 로브 + 밧줄 띠 + 등의 두건
  (g, o) => {
    poly(g, [[1.5, 4], [5, 2], [8, 2.5], [8, 16], [1, 16], [2.5, 8]], CLOTH, 5);
    ellipse(g, 8, 3, 3.6, 2.4, { hi: 'C', mid: 'C', lo: 'C' });
    ellipse(g, 8, 2.6, 2.2, 1.4, DARK);
    rect(g, 2, 9, 7, 9, TRIM, false);
    px(g, 6, 10, 'y'); px(g, 6, 11, 'Y');
    symmetric(g);
  },
  // 6 반판금: 가슴판 + 둥근 어깨 + 천 치마
  (g, o) => {
    torso(g, CLOTH, { waist: 14 });
    poly(g, [[3, 3], [8, 2.6], [8, 10.5], [4, 10], [3, 7]], METAL, 5);
    ellipse(g, 2.4, 4.4, 2.5, 2, METAL);
    rect(g, 3, 10, 7, 10, TRIM, false);
    symmetric(g);
  },
  // 7 판금: 큰 어깨판 + 겹친 판 + 허리 판
  (g, o) => {
    torso(g, METAL, { shoulder: 2 });
    ellipse(g, 2.2, 4, 2.8, 2.6, METAL);
    for (const y of [8, 11]) rect(g, 3, y, 7, y, { hi: 'M', mid: 'M', lo: 'M' }, false);
    rect(g, 1, 3, 1, 3, TRIM, false); px(g, 7, 5, 'y');
    rect(g, 3, 13, 7, 14, TRIM);
    symmetric(g);
  },
  // 8 마법사 로브: 높은 깃 + 가운데 금테 + 별 문양
  (g, o) => {
    poly(g, [[1.5, 4], [5, 2.5], [8, 3], [8, 16], [0.5, 16], [2.5, 8]], CLOTH, 5);
    poly(g, [[3, 0.5], [6, 3], [4, 4], [2.5, 3]], { hi: 'k', mid: 'c', lo: 'C' });
    for (let y = 4; y <= 15; y++) px(g, 7, y, 'y');
    px(g, 4, 9, 'r'); px(g, 3, 10, 'r'); px(g, 5, 10, 'r'); px(g, 4, 11, 'r'); px(g, 4, 10, 'F');
    ellipse(g, 8, 3.2, 1.8, 1.2, DARK);
    symmetric(g);
  },
  // 9 용비늘 갑옷: 가시 돋은 어깨 + 용 비늘
  (g, o) => {
    torso(g, METAL, { shoulder: 2 });
    for (let y = 4; y <= 13; y++) for (let x = 2; x < 8; x++) if ('xmM'.includes(g[y][x]) && (x + (y % 2)) % 2 === 0) g[y][x] = y % 3 ? 'M' : 'd';
    ellipse(g, 2.2, 4.2, 2.6, 2.2, TRIM);
    for (const [x, y] of [[0, 1], [1, 2], [2, 0], [3, 2]]) px(g, x, y, 'u');
    px(g, 7, 7, 'g'); px(g, 7, 8, 'G');
    symmetric(g);
  },
];

/* ── 망토 10종 (뒷모습) ─────────────────────────────── */

const CAPES = [
  // 0 여행자 망토: 짧은 망토 + 접힌 두건
  (g, o) => {
    poly(g, [[4, 2], [8, 1.5], [8, 13], [1.5, 13]], CLOTH, 5);
    ellipse(g, 8, 2.8, 3.4, 2.2, { hi: 'C', mid: 'C', lo: 'C' });
    for (let y = 6; y <= 12; y += 3) px(g, 4, y, 'C');
    symmetric(g);
  },
  // 1 사냥꾼 외투: 털 깃 + 가죽 덧댐
  (g, o) => {
    poly(g, [[3.5, 3], [8, 2.5], [8, 14], [1, 14]], CLOTH, 5);
    ellipse(g, 8, 3, 5, 2.4, FUR);
    for (const x of [3, 5, 7]) px(g, x, 4, 'U');
    rect(g, 2, 13, 7, 13, WOOD, false);
    symmetric(g);
  },
  // 2 비단 망토: 물결치는 끝단 + 윤기
  (g, o) => {
    poly(g, [[4.5, 1.5], [8, 1], [8, 14], [0.5, 14]], CLOTH, 5);
    for (let x = 0; x < 8; x++) if (x % 3 === 0) px(g, x, 14, '.');
    for (let y = 3; y <= 12; y++) px(g, 3 + (y % 4 === 0 ? 1 : 0), y, 'k');
    rect(g, 6, 1, 7, 1, TRIM, false);
    symmetric(g);
  },
  // 3 깃털 망토: 깃털 끝단 + 깃털 무늬
  (g, o) => {
    poly(g, [[4, 2], [8, 1.5], [8, 12], [1, 12]], CLOTH, 5);
    for (let x = 0; x < 8; x += 2) { px(g, x, 13, 'c'); px(g, x + 1, 13, 'C'); px(g, x, 14, 'C'); }
    for (let y = 4; y <= 11; y += 2) for (let x = 2 + (y % 4 ? 1 : 0); x < 8; x += 2) px(g, x, y, 'k');
    symmetric(g);
  },
  // 4 기사 망토: 긴 망토 + 등의 문장(방패) + 걸쇠
  (g, o) => {
    poly(g, [[4.5, 1.5], [8, 1], [8, 15], [1, 15]], CLOTH, 5);
    poly(g, [[5.5, 5], [8, 5], [8, 11], [6, 9.5]], TRIM, 8);
    px(g, 7, 7, 'r'); px(g, 7, 8, 'r');
    px(g, 5, 1, 'y'); px(g, 6, 1, 'z');
    symmetric(g);
  },
  // 5 그림자 망토: 너덜너덜한 끝단 + 어두운 천
  (g, o) => {
    poly(g, [[4, 1.5], [8, 1], [8, 15], [0.5, 15]], CLOTH, 5);
    for (const [x, y] of [[1, 14], [1, 13], [3, 14], [4, 15], [6, 14], [2, 12], [0, 14]]) px(g, x, y, '.');
    for (const [x, y] of [[2, 6], [3, 9], [5, 11]]) px(g, x, y, 'e');
    symmetric(g);
  },
  // 6 마법사 망토: 높이 솟은 깃 + 별 무늬
  (g, o) => {
    poly(g, [[4, 3], [8, 2.5], [8, 15], [1, 15]], CLOTH, 5);
    poly(g, [[1.5, 0.5], [5.5, 2.5], [8, 3], [8, 4.5], [3, 4.5]], { hi: 'k', mid: 'c', lo: 'C' });
    for (const [x, y] of [[3, 8], [6, 11], [2, 12], [5, 6]]) px(g, x, y, 'F');
    rect(g, 1, 14, 7, 14, TRIM, false);
    symmetric(g);
  },
  // 7 성기사 망토: 금 십자 + 금테
  (g, o) => {
    poly(g, [[4.5, 1.5], [8, 1], [8, 15], [1, 15]], CLOTH, 5);
    rect(g, 7, 4, 7, 12, TRIM, false);
    rect(g, 5, 6, 7, 6, TRIM, false);
    for (let y = 2; y <= 14; y++) { const x = Math.ceil(4.5 - ((y - 1.5) * 3.5) / 13.5); px(g, x, y, 'y'); }
    rect(g, 1, 14, 7, 14, TRIM, false);
    symmetric(g);
  },
  // 8 왕실 망토: 흰 담비털 깃 · 끝단(검은 점) + 걸쇠
  (g, o) => {
    poly(g, [[4, 2], [8, 1.5], [8, 15], [0.5, 15]], CLOTH, 5);
    ellipse(g, 8, 2.6, 5.4, 2.4, FUR);
    rect(g, 1, 13, 7, 14, FUR, false);
    for (const [x, y] of [[4, 3], [2, 13], [5, 14], [6, 2]]) px(g, x, y, 'o');
    px(g, 7, 4, 'g'); px(g, 7, 5, 'G');
    symmetric(g);
  },
  // 9 날개 망토: 깃털이 펼쳐진 날개 모양
  (g, o) => {
    poly(g, [[0, 2], [5, 2], [8, 3], [8, 12], [6, 13], [3, 12], [0, 9]], CLOTH, 4);
    for (const [x0, y0] of [[0, 8], [1, 10], [3, 11]]) for (let k = 0; k < 3; k++) px(g, x0 + k, y0 + k, 'C');
    for (let x = 0; x < 6; x++) px(g, x, 2, 'k');
    px(g, 7, 4, 'y');
    symmetric(g);
  },
];

/* ── 분류별 그림 만들기 ─────────────────────────────── */

const SHAPES = { sword: SWORDS, staff: STAFFS, bow: BOWS, gun: GUNS, helmet: HELMETS, armor: ARMORS, cape: CAPES };
/** 바탕 그림 (외곽선 전) */
function drawRaw(cat, arch, opt = {}) {
  const g = blank();
  const list = SHAPES[cat] || SHAPES.sword;
  list[Math.max(0, Math.min(list.length - 1, arch | 0))](g, opt);
  return g;
}

/** 바탕 그림 (격자, 외곽선 포함) */
export function baseArt(cat, arch, opt = {}) {
  return outline(drawRaw(cat, arch, opt));
}

/* ── 팔레트 ─────────────────────────────── */

/** 모든 그림이 같이 쓰는 기본 색 (안쪽 그늘 · 뼈 · 털 · 옅은 빛) */
const COMMON_COLORS = { o: INK, w: '#ffffff', v: '#2a2233', u: '#f1ead8', U: '#bdb196', e: '#8a6ad866', s: '#d8cfb8' };

/** 재질 3단계 팔레트 (분류마다). g · G · h = 그 재질의 기본 보석 · 수정 색, r = 룬, f · F = 등불 · 심지 빛 */
export const MATERIAL_PALETTES = {
  sword: [
    { x: '#d8dee8', m: '#9aa4b2', M: '#5f6879', d: '#3d4452', y: '#9a7448', Y: '#5e4126', z: '#c9a06a', n: '#6b4a2e', N: '#46301e', b: '#8f6640', g: '#d0d6de', G: '#7d8794', h: '#ffffff', r: '#7fe3ff', f: '#ffb347', F: '#fff1b0' },
    { x: '#f0f6ff', m: '#bccadc', M: '#6c7d98', d: '#43506a', y: '#cdd5df', Y: '#7c889a', z: '#ffffff', n: '#4f5f8a', N: '#33405e', b: '#7486b4', g: '#9fd0ff', G: '#4f7fbf', h: '#ffffff', r: '#9fe8ff', f: '#ffd447', F: '#fff6c8' },
    { x: '#f4ffff', m: '#a6eaf2', M: '#4aa2bf', d: '#256684', y: '#ffd86b', Y: '#bd861c', z: '#fff4b8', n: '#2c5878', N: '#1b384f', b: '#4c88aa', g: '#7ff5ff', G: '#2fa6c8', h: '#ffffff', r: '#c4ffff', f: '#9ff6ff', F: '#ffffff' },
  ],
  staff: [
    { x: '#e6dccb', m: '#b8a98f', M: '#7d6f5a', d: '#54493a', y: '#c49a52', Y: '#80582a', z: '#efcf8a', n: '#c49a6c', N: '#8a6440', b: '#e6c49a', c: '#6fbf73', C: '#3f8a4a', k: '#a6e6a0', g: '#9be8a0', G: '#3f9b55', h: '#e8ffe8', r: '#ffd447', f: '#ffb347', F: '#fff1b0' },
    { x: '#ffffff', m: '#d9e4ff', M: '#8fa6d8', d: '#5a6c9a', y: '#dfe8f5', Y: '#8b9ab8', z: '#ffffff', n: '#8d94b8', N: '#5c6286', b: '#c0c8e8', c: '#9fd0ff', C: '#5a8fc8', k: '#d8ecff', g: '#bfe0ff', G: '#6f9fe0', h: '#ffffff', r: '#7fe3ff', f: '#d8f2ff', F: '#ffffff' },
    { x: '#ffd6ff', m: '#c07bff', M: '#6c33c8', d: '#3e1a7a', y: '#ff9fe8', Y: '#b0408f', z: '#ffe0f8', n: '#4b3d7c', N: '#2c2252', b: '#7461b0', c: '#ff8fd0', C: '#b04a8f', k: '#ffc8ec', g: '#ff6df0', G: '#a8309a', h: '#ffe8fb', r: '#ffe14d', f: '#ff9ff3', F: '#fff0fb' },
  ],
  bow: [
    { x: '#e0e6ee', m: '#a8b1bd', M: '#6a7383', d: '#454c58', y: '#9a7448', Y: '#5e4126', z: '#c9a06a', n: '#b5793f', N: '#7a4c22', b: '#e0a567', c: '#d9573b', C: '#8f2f20', k: '#ff9a7a', g: '#d9573b', G: '#8f2f20', h: '#ffd0c0', r: '#ffd447', f: '#ffb347', F: '#fff1b0' },
    { x: '#f0f6ff', m: '#bccadc', M: '#6c7d98', d: '#43506a', y: '#cdd5df', Y: '#7c889a', z: '#ffffff', n: '#5a4a4a', N: '#2f2626', b: '#8a7472', c: '#3f6fd8', C: '#24449a', k: '#8fb0ff', g: '#9fd0ff', G: '#4f7fbf', h: '#ffffff', r: '#9fe8ff', f: '#ffd447', F: '#fff6c8' },
    { x: '#f4ffff', m: '#a6eaf2', M: '#4aa2bf', d: '#256684', y: '#ffd86b', Y: '#bd861c', z: '#fff4b8', n: '#e3cf8f', N: '#a68c4a', b: '#fff4c2', c: '#6fdc8c', C: '#3f9b55', k: '#b8ffb8', g: '#8affb0', G: '#2f9b5a', h: '#ffffff', r: '#b8ff8a', f: '#d8ff9a', F: '#ffffff' },
  ],
  gun: [
    { x: '#f2c58f', m: '#c98a4b', M: '#8a5428', d: '#5a3418', y: '#e0b050', Y: '#9a6a1c', z: '#fff0a8', n: '#7a4a2c', N: '#4f2f1c', b: '#a06a42', g: '#ff6d4a', G: '#a8301a', h: '#ffd0c0', r: '#ffd447', f: '#ff8a3d', F: '#ffe08a' },
    { x: '#e8eef8', m: '#a9b4c4', M: '#5f6a7c', d: '#3a4252', y: '#cdd5df', Y: '#7c889a', z: '#ffffff', n: '#7a4a2c', N: '#4a2c1a', b: '#a06a42', g: '#7fd8ff', G: '#2f7fbf', h: '#ffffff', r: '#9fe8ff', f: '#ff8a3d', F: '#ffe08a' },
    { x: '#ffe6a8', m: '#f0a040', M: '#b0601c', d: '#6e3410', y: '#ffd86b', Y: '#bd861c', z: '#fff4b8', n: '#4a2e4a', N: '#2a1a2a', b: '#6e4a6e', g: '#ff4d6d', G: '#a01a3a', h: '#ffd0d8', r: '#ffe14d', f: '#ff6a2a', F: '#ffe066' },
  ],
  helmet: [
    { x: '#d0d6de', m: '#9aa3ae', M: '#616a77', d: '#3e4550', y: '#b08a5a', Y: '#6e5232', z: '#dcc08a', n: '#9a6a3e', N: '#6a4424', b: '#c48e58', c: '#7a8a5a', C: '#4e5a38', k: '#a6b47e', g: '#c9d1dc', G: '#7d8794', h: '#ffffff', r: '#7fe3ff', f: '#ffb347', F: '#fff1b0' },
    { x: '#f2f6ff', m: '#c2cedd', M: '#74849c', d: '#4a566c', y: '#ffc83a', Y: '#b87a14', z: '#fff1a8', n: '#6a5440', N: '#43342a', b: '#8f765c', c: '#3d5fa8', C: '#263d70', k: '#6f8fd8', g: '#4aa8ff', G: '#1f5fbf', h: '#c4e6ff', r: '#9fe8ff', f: '#ffd447', F: '#fff6c8' },
    { x: '#f5d7a1', m: '#c99a52', M: '#8a5e2a', d: '#5a3a18', y: '#4fd1c5', Y: '#1f8a80', z: '#b0fff4', n: '#5e4a3a', N: '#3a2c22', b: '#86705a', c: '#a8323e', C: '#6a1c26', k: '#e0606a', g: '#4fd1c5', G: '#1f8a80', h: '#d8fffa', r: '#4fd1c5', f: '#ffb347', F: '#fff1b0' },
  ],
  armor: [
    { x: '#d0d6de', m: '#9aa3ae', M: '#616a77', d: '#3e4550', y: '#b08a5a', Y: '#6e5232', z: '#dcc08a', n: '#9a6a3e', N: '#6a4424', b: '#c48e58', c: '#b8a582', C: '#7f6f52', k: '#e0d2ae', g: '#c9d1dc', G: '#7d8794', h: '#ffffff', r: '#7fe3ff', f: '#ffb347', F: '#fff1b0' },
    { x: '#f2f6ff', m: '#c2cedd', M: '#74849c', d: '#4a566c', y: '#ffc83a', Y: '#b87a14', z: '#fff1a8', n: '#6a5440', N: '#43342a', b: '#8f765c', c: '#3d5fa8', C: '#263d70', k: '#6f8fd8', g: '#4aa8ff', G: '#1f5fbf', h: '#c4e6ff', r: '#9fe8ff', f: '#ffd447', F: '#fff6c8' },
    { x: '#f5d7a1', m: '#c99a52', M: '#8a5e2a', d: '#5a3a18', y: '#4fd1c5', Y: '#1f8a80', z: '#b0fff4', n: '#5e4a3a', N: '#3a2c22', b: '#86705a', c: '#7a2a8a', C: '#4a165a', k: '#b860c8', g: '#4fd1c5', G: '#1f8a80', h: '#d8fffa', r: '#4fd1c5', f: '#ffb347', F: '#fff1b0' },
  ],
  cape: [
    { x: '#d0d6de', m: '#9aa3ae', M: '#616a77', d: '#3e4550', y: '#b08a5a', Y: '#6e5232', z: '#dcc08a', n: '#9a6a3e', N: '#6a4424', b: '#c48e58', c: '#8c6f4e', C: '#5c4630', k: '#b8966c', g: '#c9d1dc', G: '#7d8794', h: '#ffffff', r: '#e6d2a0', f: '#ffd447', F: '#fff6c8' },
    { x: '#f2f6ff', m: '#c2cedd', M: '#74849c', d: '#4a566c', y: '#ffc83a', Y: '#b87a14', z: '#fff1a8', n: '#6a5440', N: '#43342a', b: '#8f765c', c: '#2f5fae', C: '#1d3c74', k: '#6f95e0', g: '#4aa8ff', G: '#1f5fbf', h: '#c4e6ff', r: '#ffc83a', f: '#ffd447', F: '#fff6c8' },
    { x: '#f5d7a1', m: '#c99a52', M: '#8a5e2a', d: '#5a3a18', y: '#ffd86b', Y: '#bd861c', z: '#fff4b8', n: '#5e4a3a', N: '#3a2c22', b: '#86705a', c: '#b02c3e', C: '#6e1626', k: '#e85a6c', g: '#ffd86b', G: '#bd861c', h: '#fff4b8', r: '#ffd86b', f: '#ffd447', F: '#fff6c8' },
  ],
};

/** 확인용: 바탕 그림 + 재질 팔레트 (보석 칸은 등급 없이 숨김) */
export function previewBase(cat, arch, grade) {
  const g = baseArt(cat, arch, { gem: grade === 2, ornate: grade >= 1, grand: grade === 2 });
  const pal = MATERIAL_PALETTES[cat] ? MATERIAL_PALETTES[cat][grade] : MATERIAL_PALETTES.sword[grade];
  return { rows: toRows(g), palette: { ...COMMON_COLORS, ...pal } };
}

/* ══ 아이템 그림 ═════════════════════════════════════════ */

/* ── 색 도구 ─────────────────────────────── */

const clamp01 = (v) => Math.max(0, Math.min(1, v));
function hexToHsl(hex) {
  const n = parseInt(hex.slice(1, 7), 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const l = (mx + mn) / 2;
  let h = 0;
  let s = 0;
  if (mx !== mn) {
    const d = mx - mn;
    s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    h = (mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60;
  }
  return [h, s, l];
}
function hslToHex(h, s, l) {
  const H = ((h % 360) + 360) % 360;
  const S = clamp01(s);
  const L = clamp01(l);
  const c = (1 - Math.abs(2 * L - 1)) * S;
  const x = c * (1 - Math.abs(((H / 60) % 2) - 1));
  const m = L - c / 2;
  const [r, g, b] = H < 60 ? [c, x, 0] : H < 120 ? [x, c, 0] : H < 180 ? [0, c, x] : H < 240 ? [0, x, c] : H < 300 ? [x, 0, c] : [c, 0, x];
  const to = (v) => Math.round((v + m) * 255).toString(16).padStart(2, '0');
  return `#${to(r)}${to(g)}${to(b)}`;
}
/** 색 하나 → [밝은 면, 기본, 그늘, 짙은 그늘]. 밝은 면은 노란 쪽, 그늘은 푸른 쪽으로 색이 살짝 돈다 */
export function ramp(hex) {
  const [h, s, l] = hexToHsl(hex);
  const toward = (target, amt) => {
    const d = ((target - h + 540) % 360) - 180;
    return h + Math.sign(d) * Math.min(Math.abs(d), amt);
  };
  return [
    hslToHex(toward(55, 10), s * 0.92, l + (1 - l) * 0.45),
    hex,
    hslToHex(toward(250, 14), Math.min(1, s * 1.05 + 0.04), l * 0.62),
    hslToHex(toward(255, 20), Math.min(1, s * 1.05 + 0.05), l * 0.4),
  ];
}
const tint = (hex, k) => {
  const [h, s, l] = hexToHsl(hex);
  return hslToHex(h, s * (1 - k * 0.4), l + (1 - l) * k);
};

/** 색 묶음의 색상을 deg 만큼 돌린다 */
function hueTurn(look, deg) {
  const out = {};
  for (const [k, v] of Object.entries(look)) {
    if (typeof v !== 'string' || v[0] !== '#') { out[k] = v; continue; }
    const [h, s, l] = hexToHsl(v);
    out[k] = hslToHex(h + deg, s, l);
  }
  return out;
}
/** 색 묶음 { metal, trim, cloth, wood, gem, glow, rune } → 팔레트 글자 */
function lookPalette(look) {
  const p = {};
  if (look.metal) { const [a, b, c, d] = ramp(look.metal); Object.assign(p, { x: a, m: b, M: c, d }); }
  if (look.trim) { const [a, b, c] = ramp(look.trim); Object.assign(p, { z: a, y: b, Y: c }); }
  if (look.cloth) { const [a, b, c] = ramp(look.cloth); Object.assign(p, { k: a, c: b, C: c }); }
  if (look.wood) { const [a, b, c] = ramp(look.wood); Object.assign(p, { b: a, n: b, N: c }); }
  if (look.gem) Object.assign(p, { h: tint(look.gem, 0.65), g: look.gem, G: ramp(look.gem)[2] });
  if (look.glow) Object.assign(p, { F: tint(look.glow, 0.6), f: look.glow, q: tint(look.glow, 0.45), Q: `${look.glow}99`, e: `${look.glow}55` });
  if (look.rune) p.r = look.rune;
  return p;
}

/* ── 무늬 도구 ─────────────────────────────── */

const solid = (g, x, y) => inside(x, y) && !SOFT.has(g[y][x]);
const empty = (g, x, y) => inside(x, y) && g[y][x] === '.';
/** 그림에서 떨어진 빈칸 (상하좌우에 칠한 칸이 없다 = 외곽선 자리가 아니다) */
const clear = (g, x, y) => empty(g, x, y) && ![[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => solid(g, x + dx, y + dy));
const lattice = (x, y, gap, ph) => (((x * 7 + y * 3 + ph) % gap) + gap) % gap === 0;
/** 속 칸용 엇갈린 점 격자: 두 줄마다, 줄 안에서는 gap 칸마다 (다음 줄은 반 칸 밀린다) */
const dots = (x, y, gap, ph) => (y + ph) % 2 === 0 && (((x + ph + ((y + ph) >> 1) * (gap >> 1)) % gap) + gap) % gap === 0;
function eachCell(fn) { for (let y = 0; y < ART; y++) for (let x = 0; x < ART; x++) fn(x, y); }
/** 칠한 칸 중 (dx, dy) 쪽이 빈 칸 */
function edgeCells(g, dx, dy) {
  const out = [];
  eachCell((x, y) => { if (solid(g, x, y) && empty(g, x + dx, y + dy)) out.push([x, y]); });
  return out;
}
/** 속 칸 (상하좌우가 모두 칠한 칸) */
function innerCells(g) {
  const out = [];
  eachCell((x, y) => { if (solid(g, x, y) && solid(g, x + 1, y) && solid(g, x - 1, y) && solid(g, x, y + 1) && solid(g, x, y - 1)) out.push([x, y]); });
  return out;
}
/** 외곽선 바로 바깥 고리 (그림에서 두 칸 떨어진 빈칸) */
function haloCells(g) {
  const ring = new Set();
  eachCell((x, y) => { if (empty(g, x, y) && !clear(g, x, y)) ring.add(y * ART + x); });
  const out = [];
  eachCell((x, y) => {
    if (!empty(g, x, y) || ring.has(y * ART + x)) return;
    if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => inside(x + dx, y + dy) && ring.has((y + dy) * ART + x + dx))) out.push([x, y]);
  });
  return out;
}
/** 맨 아래 칸 (같으면 왼쪽) · 맨 위 칸 (같으면 오른쪽) */
function lowest(g) {
  let best = null;
  eachCell((x, y) => { if (solid(g, x, y) && (!best || y > best[1] || (y === best[1] && x < best[0]))) best = [x, y]; });
  return best || [8, 8];
}
function highest(g) {
  let best = null;
  eachCell((x, y) => { if (solid(g, x, y) && (!best || y < best[1] || (y === best[1] && x > best[0]))) best = [x, y]; });
  return best || [8, 8];
}
/** 빈 자리를 찾아 반짝이(가운데 q + 상하좌우 Q)를 n개 */
function sparkles(g, R, n, big = true) {
  const spots = [];
  eachCell((x, y) => {
    if (!clear(g, x, y)) return;
    if (big && ![[1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dy]) => clear(g, x + dx, y + dy))) return;
    spots.push([x, y]);
  });
  for (let i = 0; i < n && spots.length; i++) {
    const [x, y] = spots.splice(Math.floor(R() * spots.length), 1)[0];
    px(g, x, y, 'q');
    if (big) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) px(g, x + dx, y + dy, 'Q');
    for (let k = spots.length - 1; k >= 0; k--) if (Math.abs(spots[k][0] - x) + Math.abs(spots[k][1] - y) < 4) spots.splice(k, 1);
  }
}
/** 칠한 칸 중 금속 · 천 · 장식 칸 */
const BODY = new Set(['x', 'm', 'M', 'k', 'c', 'C', 'y', 'z', 'Y', 'b', 'n', 'N', 'u', 'U']);

function prng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hash32(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/* ── 테마 무늬 16종 (유니크 · 세트가 같이 쓴다) ─────────────────────────────── */

const MOTIFS = {
  /** 광전: 가장자리에 몇 칸 걸러 쇠 가시 */
  spikes(g, R, cat, amt = 1) {
    const gap = (amt < 1 ? 6 : 4) + Math.floor(R() * 2);
    const ph = Math.floor(R() * gap);
    for (const [dx, dy] of [[0, -1], [-1, 0], [1, 0]]) {
      for (const [x, y] of edgeCells(g, dx, dy)) {
        if (!lattice(x, y, gap, ph) || !empty(g, x + dx, y + dy)) continue;
        if (inside(x + 2 * dx, y + 2 * dy) && !empty(g, x + 2 * dx, y + 2 * dy)) continue;
        px(g, x + dx, y + dy, dy < 0 ? 'x' : 'm');
      }
    }
  },
  /** 수호: 속 칸에 장식 징 + 가운데 보석 */
  studs(g, R) {
    const inner = innerCells(g);
    const ph = Math.floor(R() * 4);
    for (const [x, y] of inner) if (dots(x, y, 4, ph)) px(g, x, y, 'z');
    if (inner.length) { const [x, y] = inner[Math.floor(inner.length / 2)]; px(g, x, y, 'g'); }
    else for (const [x, y] of edgeCells(g, 0, -1)) if (lattice(x, y, 5, ph) && BODY.has(g[y][x])) px(g, x, y, 'z');
  },
  /** 사냥꾼: 깃털 술 (투구는 위로 꽂은 깃, 망토 · 갑옷은 깃털 끝단) */
  feathers(g, R, cat) {
    if (cat === 'helmet') {
      const [x, y] = highest(g);
      const side = x >= 8 ? 1 : -1;
      for (const [dx, dy, ch] of [[side, 0, 'c'], [side, -1, 'k'], [2 * side, -1, 'c'], [2 * side, -2, 'k'], [2 * side, -3, 'C'], [3 * side, -3, 'c']]) {
        if (empty(g, x + dx, y + dy)) px(g, x + dx, y + dy, ch);
      }
      return;
    }
    if (cat === 'armor' || cat === 'cape') {
      const ph = Math.floor(R() * 2);
      for (const [x, y] of edgeCells(g, 0, 1)) if ((x + ph) % 2 === 0 && y < 15) px(g, x, y + 1, x < 8 ? 'k' : 'C');
      return;
    }
    const [x, y] = lowest(g);
    for (const [dx, dy, ch] of [[0, 1, 'y'], [0, 2, 'c'], [-1, 2, 'k'], [-1, 3, 'c'], [0, 3, 'C'], [-1, 4, 'C']]) {
      if (empty(g, x + dx, y + dy)) px(g, x + dx, y + dy, ch);
    }
  },
  /** 마도: 몸통에 빛나는 룬 + 떠다니는 반짝임 */
  runes(g, R, cat, amt = 1) {
    const inner = innerCells(g);
    const ph = Math.floor(R() * 3);
    const pool = inner.length > 6 ? inner : [];
    if (pool.length) for (const [x, y] of pool) { if (dots(x, y, 3, ph)) px(g, x, y, 'r'); }
    else eachCell((x, y) => { if (solid(g, x, y) && 'xm'.includes(g[y][x]) && lattice(x, y, 3, ph)) px(g, x, y, 'r'); });
    if (amt >= 1) sparkles(g, R, 2, false);
  },
  /** 황금: 박힌 보석 + 반짝임 */
  jewels(g, R) {
    const ph = Math.floor(R() * 5);
    let first = true;
    eachCell((x, y) => {
      if (!solid(g, x, y) || !BODY.has(g[y][x]) || !dots(x, y, 5, ph)) return;
      px(g, x, y, first ? 'h' : 'g');
      first = false;
    });
    sparkles(g, R, 1, true);
  },
  /** 거인 사냥: 아래 · 왼쪽으로 한 칸 두꺼워진 무거운 몸 + 위로 솟은 뼈 가시 */
  bulk(g, R) {
    const add = [];
    eachCell((x, y) => { if (empty(g, x, y) && (solid(g, x + 1, y) || solid(g, x, y - 1)) && R() < 0.85) add.push([x, y]); });
    for (const [x, y] of add) px(g, x, y, 'd');
    const ph = Math.floor(R() * 4);
    for (const [x, y] of edgeCells(g, 0, -1)) if (lattice(x, y, 4, ph) && empty(g, x, y - 1)) px(g, x, y - 1, 'u');
  },
  /** 질풍: 왼쪽으로 흩날리는 바람 줄 */
  wisps(g, R) {
    const ph = Math.floor(R() * 3);
    for (const [x, y] of edgeCells(g, -1, 0)) {
      if (!lattice(x, y, 3, ph)) continue;
      for (const k of [2, 3, 4]) if (clear(g, x - k, y)) px(g, x - k, y, k === 2 ? 'q' : 'Q');
    }
    for (const [x, y] of edgeCells(g, 0, -1)) if (lattice(x, y, 5, ph) && BODY.has(g[y][x])) px(g, x, y, 'F');
  },
  /** 화염: 위쪽 가장자리에서 피어오르는 불꽃 + 불씨 */
  flames(g, R, cat, amt = 1) {
    const ph = Math.floor(R() * 2);
    const gap = amt < 1 ? 4 : 2;
    for (const [x, y] of edgeCells(g, 0, -1)) {
      if (!lattice(x, y, gap, ph)) continue;
      px(g, x, y - 1, 'f');
      if (amt >= 1 && lattice(x, y, 4, ph) && empty(g, x, y - 2)) px(g, x, y - 2, 'F');
    }
    if (amt >= 1) sparkles(g, R, 2, false);
  },
  /** 서리: 아래쪽 가장자리에 매달린 고드름 + 반짝임 */
  icicles(g, R, cat, amt = 1) {
    const ph = Math.floor(R() * 2);
    const gap = amt < 1 ? 4 : 2;
    for (const [x, y] of edgeCells(g, 0, 1)) {
      if (!lattice(x, y, gap, ph)) continue;
      px(g, x, y + 1, 'h');
      if (amt >= 1 && lattice(x, y, 4, ph) && empty(g, x, y + 2)) px(g, x, y + 2, 'g');
    }
    if (amt >= 1) sparkles(g, R, 1, true);
  },
  /** 뇌전: 빈 자리에 지그재그 번개 + 몸통에 번뜩임 */
  sparks(g, R, cat, amt = 1) {
    const spots = [];
    eachCell((x, y) => { if (clear(g, x, y) && clear(g, x - 1, y + 1) && clear(g, x, y + 2) && clear(g, x - 1, y + 3)) spots.push([x, y]); });
    for (let i = 0; i < (amt < 1 ? 1 : 2) && spots.length; i++) {
      const [x, y] = spots.splice(Math.floor(R() * spots.length), 1)[0];
      for (const [dx, dy, ch] of [[0, 0, 'q'], [-1, 1, 'q'], [0, 2, 'q'], [-1, 3, 'Q']]) px(g, x + dx, y + dy, ch);
      for (let k = spots.length - 1; k >= 0; k--) if (Math.abs(spots[k][0] - x) + Math.abs(spots[k][1] - y) < 5) spots.splice(k, 1);
    }
    const ph = Math.floor(R() * 3);
    if (amt >= 1) for (const [x, y] of edgeCells(g, 0, -1)) if (lattice(x, y, 3, ph) && BODY.has(g[y][x])) px(g, x, y, 'F');
  },
  /** 생명: 가장자리에 돋은 잎 */
  leaves(g, R) {
    const ph = Math.floor(R() * 4);
    for (const [dx, dy] of [[0, -1], [-1, 0], [1, 0], [0, 1]]) {
      for (const [x, y] of edgeCells(g, dx, dy)) {
        if (!lattice(x, y, 4, ph) || !empty(g, x + dx, y + dy)) continue;
        px(g, x + dx, y + dy, 'r');
        const ex = x + dx + (dy !== 0 ? 1 : 0);
        const ey = y + dy + (dx !== 0 ? -1 : 0);
        if (empty(g, ex, ey)) px(g, ex, ey, 'f');
      }
    }
  },
  /** 그림자: 둘레에 옅은 연기 + 위로 오르는 그림자 줄기 */
  smoke(g, R) {
    const ph = Math.floor(R() * 2);
    for (const [x, y] of haloCells(g)) if ((x + y + ph) % 2 === 0) px(g, x, y, 'e');
    for (const [x, y] of edgeCells(g, 0, -1)) if (lattice(x, y, 5, ph) && clear(g, x, y - 2)) { px(g, x, y - 2, 'Q'); if (clear(g, x + 1, y - 3)) px(g, x + 1, y - 3, 'Q'); }
  },
  /** 성스러움: 둘레를 감싼 빛 + 반짝임 */
  halo(g, R) {
    for (const [x, y] of haloCells(g)) px(g, x, y, 'e');
    sparkles(g, R, 1, true);
  },
  /** 학자: 매달린 책갈피 끈 + 글씨 같은 룬 줄 */
  script(g, R, cat) {
    const ph = Math.floor(R() * 2);
    eachCell((x, y) => { if (solid(g, x, y) && BODY.has(g[y][x]) && solid(g, x - 1, y) && solid(g, x + 1, y) && y % 3 === ph && x % 2 === 0) px(g, x, y, 'r'); });
    const [x, y] = cat === 'helmet' || cat === 'armor' ? highest(g) : lowest(g);
    const dir = cat === 'helmet' || cat === 'armor' ? -1 : 1;
    for (const [dx, dy, ch] of [[0, dir, 'c'], [0, 2 * dir, 'c'], [1, 3 * dir, 'C'], [-1, 3 * dir, 'C']]) if (empty(g, x + dx, y + dy)) px(g, x + dx, y + dy, ch);
  },
  /** 피: 아래쪽 가장자리에서 떨어지는 핏방울 */
  drips(g, R) {
    const ph = Math.floor(R() * 3);
    for (const [x, y] of edgeCells(g, 0, 1)) {
      if (!lattice(x, y, 3, ph)) continue;
      px(g, x, y + 1, 'r');
      if (lattice(x, y, 6, ph) && empty(g, x, y + 2)) px(g, x, y + 2, 'r');
    }
  },
  /** 별: 둘레에 별 반짝임 + 몸통 반짝임 */
  stars(g, R) {
    sparkles(g, R, 3, true);
    const ph = Math.floor(R() * 6);
    eachCell((x, y) => { if (solid(g, x, y) && BODY.has(g[y][x]) && dots(x, y, 6, ph)) px(g, x, y, 'w'); });
  },
  /** 레이드: 아래로 늘어진 슬라임 + 위에 맺힌 방울 */
  slime(g, R) {
    const ph = Math.floor(R() * 3);
    for (const [x, y] of edgeCells(g, 0, 1)) {
      if (!lattice(x, y, 3, ph)) continue;
      px(g, x, y + 1, 'Q');
      if (lattice(x, y, 6, ph) && empty(g, x, y + 2)) px(g, x, y + 2, 'Q');
    }
    for (const [x, y] of edgeCells(g, 0, -1)) if (lattice(x, y, 4, ph) && BODY.has(g[y][x])) px(g, x, y, 'F');
  },
};

/** 유니크 테마 → 무늬 + 색 3벌 (같은 테마라도 아이템마다 다른 색) */
const THEME_LOOKS = {
  berserk: { motif: 'spikes', looks: [
    { metal: '#8a6a64', trim: '#e0552a', cloth: '#9a1f1f', wood: '#5a3020', gem: '#ff3b2a', glow: '#ff7a3d', rune: '#ff4a2a' },
    { metal: '#5e5560', trim: '#c0392b', cloth: '#3a1a1a', wood: '#3a2420', gem: '#ff2a4a', glow: '#ff5a3a', rune: '#ff2a4a' },
    { metal: '#b08a6a', trim: '#ff8a3d', cloth: '#b3202a', wood: '#6a3a22', gem: '#ffb02a', glow: '#ffa040', rune: '#ff8a3d' },
  ] },
  guard: { motif: 'studs', looks: [
    { metal: '#c8d4e6', trim: '#ffc83a', cloth: '#2f4f9a', wood: '#6a5440', gem: '#4aa8ff', glow: '#bfe0ff', rune: '#7fc8ff' },
    { metal: '#e8ecf2', trim: '#7fa8d8', cloth: '#1f3a6a', wood: '#5a4a3a', gem: '#ffd447', glow: '#fff1a8', rune: '#ffd447' },
    { metal: '#a8b4c4', trim: '#e0c080', cloth: '#6a2a2a', wood: '#4a3a2a', gem: '#ff6a5a', glow: '#ffd0a0', rune: '#ffb090' },
  ] },
  hunter: { motif: 'feathers', looks: [
    { metal: '#b8b8a0', trim: '#c9a06a', cloth: '#4f7f3a', wood: '#8a5a2e', gem: '#9be15d', glow: '#d8ff9a', rune: '#9be15d' },
    { metal: '#a0a8a0', trim: '#e0c080', cloth: '#8a4a2a', wood: '#5a3a1e', gem: '#ffcc33', glow: '#ffe68a', rune: '#ffcc33' },
    { metal: '#c0c8b8', trim: '#a0c060', cloth: '#2a5a4a', wood: '#7a6a4a', gem: '#ff8a3d', glow: '#ffc080', rune: '#ff8a3d' },
  ] },
  arcane: { motif: 'runes', looks: [
    { metal: '#b0a0e0', trim: '#e0b0ff', cloth: '#5a2aa0', wood: '#3a2a6a', gem: '#c07bff', glow: '#d8b0ff', rune: '#e0a0ff' },
    { metal: '#90b0e0', trim: '#7fe3ff', cloth: '#2a3a8a', wood: '#2a2a5a', gem: '#5fd0ff', glow: '#a0f0ff', rune: '#7fe3ff' },
    { metal: '#d0a0d0', trim: '#ff9fe8', cloth: '#7a2a7a', wood: '#4a2a4a', gem: '#ff6df0', glow: '#ffb0f0', rune: '#ff9ff3' },
  ] },
  gold: { motif: 'jewels', looks: [
    { metal: '#ffd76a', trim: '#fff0a0', cloth: '#8a1a2a', wood: '#7a4a1e', gem: '#ff3a5a', glow: '#fff4b8', rune: '#ffe680' },
    { metal: '#e8c050', trim: '#ffffff', cloth: '#1a3a6a', wood: '#5a3a1e', gem: '#3ad0ff', glow: '#fff4b8', rune: '#ffe680' },
    { metal: '#f0b040', trim: '#ffe0a0', cloth: '#2a5a2a', wood: '#6a4a2a', gem: '#3aff8a', glow: '#fff4b8', rune: '#ffe680' },
  ] },
  giant: { motif: 'bulk', looks: [
    { metal: '#707680', trim: '#c8b890', cloth: '#5a4a3a', wood: '#4a3a2a', gem: '#ff8a3d', glow: '#ffc080', rune: '#ff8a3d' },
    { metal: '#8a7a6a', trim: '#e0d0b0', cloth: '#3a4a3a', wood: '#3a2a1e', gem: '#7fd06a', glow: '#c0ffa0', rune: '#7fd06a' },
    { metal: '#5a6070', trim: '#d0a060', cloth: '#6a2a1a', wood: '#2a2a2a', gem: '#ff4a3a', glow: '#ffa080', rune: '#ff4a3a' },
  ] },
  wind: { motif: 'wisps', looks: [
    { metal: '#d8f4ee', trim: '#8affd8', cloth: '#3fa89a', wood: '#a8c8b0', gem: '#5fffd0', glow: '#c8fff0', rune: '#8affd8' },
    { metal: '#e0ecff', trim: '#ffffff', cloth: '#5a8ad8', wood: '#a0b0c8', gem: '#8fd0ff', glow: '#e0f4ff', rune: '#bfe8ff' },
    { metal: '#e8f0d8', trim: '#d0ff8a', cloth: '#6aa04a', wood: '#b0a880', gem: '#b0ff6a', glow: '#eaffc8', rune: '#d0ff8a' },
  ] },
  fire: { motif: 'flames', looks: [
    { metal: '#c07050', trim: '#ffb02a', cloth: '#c0281a', wood: '#5a2a1a', gem: '#ff8a1f', glow: '#ffcc33', rune: '#ff6a1f' },
    { metal: '#4a3a3a', trim: '#ff6a1f', cloth: '#7a1a0a', wood: '#2a1a1a', gem: '#ffd02a', glow: '#ff8a1f', rune: '#ffb02a' },
    { metal: '#e0a070', trim: '#ffe066', cloth: '#e0501a', wood: '#7a3a1a', gem: '#ff3a1f', glow: '#ffe066', rune: '#ff3a1f' },
  ] },
  frost: { motif: 'icicles', looks: [
    { metal: '#d8f0ff', trim: '#ffffff', cloth: '#4a8ac8', wood: '#a0b8d0', gem: '#8fe0ff', glow: '#e0f8ff', rune: '#bfefff' },
    { metal: '#b0d0f0', trim: '#c0f0ff', cloth: '#2a4a8a', wood: '#7a90b0', gem: '#5fb8ff', glow: '#c0e8ff', rune: '#8fd0ff' },
    { metal: '#e8f8ff', trim: '#a0e8ff', cloth: '#6a7ab8', wood: '#c0d0e0', gem: '#c0a8ff', glow: '#f0f0ff', rune: '#d0c0ff' },
  ] },
  storm: { motif: 'sparks', looks: [
    { metal: '#b0b8d8', trim: '#ffe14d', cloth: '#3a3a9a', wood: '#3a3a5a', gem: '#ffe14d', glow: '#fff6a0', rune: '#ffe14d' },
    { metal: '#c8d0e8', trim: '#66e0ff', cloth: '#2a4a7a', wood: '#2a3a4a', gem: '#66e0ff', glow: '#c0f8ff', rune: '#66e0ff' },
    { metal: '#a0a0c0', trim: '#e0a0ff', cloth: '#4a2a7a', wood: '#3a2a4a', gem: '#ffffff', glow: '#f0e0ff', rune: '#e0a0ff' },
  ] },
  life: { motif: 'leaves', looks: [
    { metal: '#c0d8a8', trim: '#e0c060', cloth: '#3f8f3a', wood: '#7a5a2e', gem: '#ff6a8a', glow: '#d8ffb0', rune: '#6fdc5c' },
    { metal: '#d8e8c0', trim: '#ffb0c0', cloth: '#5aa060', wood: '#8a6a3a', gem: '#ffe14d', glow: '#f0ffd0', rune: '#9be15d' },
    { metal: '#a8c8a0', trim: '#c0e060', cloth: '#2a6a3a', wood: '#5a4020', gem: '#c07bff', glow: '#d0ffc0', rune: '#4fc85a' },
  ] },
  shadow: { motif: 'smoke', looks: [
    { metal: '#5a5a6e', trim: '#9a7ae0', cloth: '#2a2238', wood: '#2a2430', gem: '#c04dff', glow: '#a080ff', rune: '#b080ff' },
    { metal: '#4a4a54', trim: '#ff4d6d', cloth: '#1e1a24', wood: '#241e24', gem: '#ff2a4a', glow: '#ff6a80', rune: '#ff4d6d' },
    { metal: '#606878', trim: '#5fd0c0', cloth: '#1a2a30', wood: '#20282a', gem: '#5fffe0', glow: '#80fff0', rune: '#5fd0c0' },
  ] },
  holy: { motif: 'halo', looks: [
    { metal: '#f4f6fa', trim: '#ffcc33', cloth: '#e8e2d0', wood: '#c8b090', gem: '#ffe680', glow: '#fff6c8', rune: '#ffd447' },
    { metal: '#eef2ff', trim: '#9fd0ff', cloth: '#d0dcf0', wood: '#b0b8c8', gem: '#8fd0ff', glow: '#eaf6ff', rune: '#bfe0ff' },
    { metal: '#fff4e0', trim: '#ffb060', cloth: '#f0d8b0', wood: '#c8a070', gem: '#ff9ab0', glow: '#fff0e0', rune: '#ffc890' },
  ] },
  scholar: { motif: 'script', looks: [
    { metal: '#c8c0b0', trim: '#c9a06a', cloth: '#2a4aa0', wood: '#6a4a2e', gem: '#7fe3ff', glow: '#d8f6ff', rune: '#7fe3ff' },
    { metal: '#b8b0a8', trim: '#e0c890', cloth: '#7a2a3a', wood: '#5a3a2a', gem: '#ffd447', glow: '#fff1b0', rune: '#ffd447' },
    { metal: '#d0c8b8', trim: '#a8d0a0', cloth: '#2a5a4a', wood: '#7a5a3a', gem: '#c0f06a', glow: '#eaffc0', rune: '#a0e070' },
  ] },
  blood: { motif: 'drips', looks: [
    { metal: '#a07a7a', trim: '#c0392b', cloth: '#6a0f1a', wood: '#3a1a1a', gem: '#ff1a3a', glow: '#ff5a6a', rune: '#d01a2a' },
    { metal: '#6a5a5e', trim: '#e0a0a0', cloth: '#4a0a14', wood: '#2a1418', gem: '#ff4a6a', glow: '#ff8a9a', rune: '#c0142a' },
    { metal: '#c09090', trim: '#ffd0a0', cloth: '#8a1a2a', wood: '#4a2020', gem: '#a0002a', glow: '#ff3a4a', rune: '#e0203a' },
  ] },
  star: { motif: 'stars', looks: [
    { metal: '#d8d8ff', trim: '#ffe680', cloth: '#1a2060', wood: '#2a2a50', gem: '#fff6a0', glow: '#fffbe0', rune: '#ffe680' },
    { metal: '#e8e0ff', trim: '#ff9ff3', cloth: '#3a1a6a', wood: '#3a2a5a', gem: '#ff9ff3', glow: '#ffe8fb', rune: '#ff9ff3' },
    { metal: '#c8e0ff', trim: '#8affff', cloth: '#0f2a4a', wood: '#1a2a40', gem: '#8affff', glow: '#e0ffff', rune: '#8affff' },
  ] },
};
export const THEME_MOTIFS = Object.fromEntries(Object.entries(THEME_LOOKS).map(([k, v]) => [k, v.motif]));

/* ── 세트 40종: 세트마다 같은 색 · 문장 (네 부위가 한 벌로 보이게) ─────────────────────────────── */

/** 문장 (6×5): # = 문장 색(장식 밝은 면), + = 보석, v = 어두운 속 */
const EMBLEMS = {
  sun: ['#.##.#', '.####.', '##++##', '.####.', '#.##.#'],
  lion: ['#.#.#.', '#.#.#.', '######', '.#++#.', '..##..'],
  shield: ['######', '#+##+#', '######', '.####.', '..##..'],
  axes: ['##..##', '.####.', '..++..', '.####.', '##..##'],
  cross: ['..##..', '######', '..++..', '..##..', '..##..'],
  sword: ['..##..', '..##..', '..##..', '######', '..++..'],
  bolt: ['...##.', '..##..', '.####.', '..##..', '.##...'],
  fang: ['#....#', '##..##', '######', '.#++#.', '..##..'],
  crescent: ['..###.', '.##...', '.#+...', '.##...', '..###.'],
  mountain: ['..##..', '.####.', '.#++#.', '######', '######'],
  leaf: ['....##', '..####', '.##+#.', '####..', '#.....'],
  swirl: ['.####.', '#....#', '#.##.#', '#.#+..', '.##...'],
  eye: ['.####.', '##..##', '#.++.#', '##..##', '.####.'],
  moon: ['.####.', '##++##', '#....#', '##..##', '.####.'],
  snake: ['.###+.', '#.....', '.####.', '.....#', '.###..'],
  star: ['..##..', '######', '.#++#.', '.####.', '##..##'],
  wolf: ['#....#', '##..##', '#+##+#', '.####.', '..##..'],
  paw: ['#.##.#', '......', '.####.', '##++##', '.####.'],
  feather: ['....##', '...###', '..#+#.', '.###..', '#.....'],
  skull: ['.####.', '#v##v#', '######', '.#..#.', '.####.'],
  gear: ['.#..#.', '######', '##++##', '######', '.#..#.'],
  ball: ['.####.', '######', '##+###', '######', '.####.'],
  flask: ['..##..', '..##..', '.####.', '##++##', '######'],
  badge: ['..##..', '######', '.#++#.', '.####.', '##..##'],
  comet: ['#.....', '.#..##', '..##+#', '..####', '...##.'],
  flame: ['..#...', '..##..', '.####.', '##++##', '.####.'],
  piston: ['######', '..##..', '.####.', '.#++#.', '.####.'],
  book: ['######', '#+##.#', '######', '#.##.#', '######'],
  wing: ['#.....', '##....', '###++.', '######', '.#####'],
  snowflake: ['#.##.#', '.####.', '##++##', '.####.', '#.##.#'],
  heart: ['.#..#.', '######', '##++##', '.####.', '..##..'],
  hourglass: ['######', '.#++#.', '..##..', '.####.', '######'],
  crystal: ['..##..', '.####.', '##++##', '.####.', '..##..'],
};

/** [쇠, 천, 장식, 보석, 문장] (S01 ~ S40 순서) */
const SET_LOOKS = [
  ['#dfe6f0', '#f2a65a', '#ffd76a', '#7fc8ff', 'sun'], ['#c9a27a', '#b3202a', '#ffcf4a', '#ff4a3a', 'lion'],
  ['#9aa6b8', '#3a4a6a', '#cfd8e6', '#4aa8ff', 'shield'], ['#5a4a50', '#7a0f1a', '#c0392b', '#ff1a3a', 'axes'],
  ['#f4f6fa', '#e8e2d0', '#ffcc33', '#ffe680', 'cross'], ['#bfe8f0', '#1f2a44', '#9fe8ff', '#5fd0ff', 'sword'],
  ['#8fa0c8', '#3d4fa8', '#ffe14d', '#ffe14d', 'bolt'], ['#6e7a5a', '#5a3a1a', '#d9a441', '#ff6a2a', 'fang'],
  ['#7a6a9a', '#3a2850', '#ff9a5a', '#c07bff', 'crescent'], ['#8a7a5a', '#4a6a2a', '#c9b27a', '#7fd06a', 'mountain'],
  ['#a8b89a', '#3f7f3a', '#c9a06a', '#9be15d', 'leaf'], ['#d8f0ec', '#5fc8b8', '#ffffff', '#8affd8', 'swirl'],
  ['#c8b8a0', '#8a5a2e', '#ffd447', '#ffcc33', 'eye'], ['#c8d0e8', '#2a3360', '#e6ecff', '#d8e6ff', 'moon'],
  ['#d8c8f0', '#6a4ab0', '#8affd8', '#d08bff', 'swirl'], ['#7a8a5a', '#2a4a2a', '#a6f04a', '#a6f04a', 'snake'],
  ['#e8e0ff', '#1a2050', '#ffe680', '#fff6a0', 'star'], ['#e0f0ff', '#8ab0c8', '#ffffff', '#9fe0ff', 'wolf'],
  ['#c0a080', '#a0682e', '#e0c080', '#ff8a3d', 'paw'], ['#fff0e0', '#ff9a8a', '#ffd76a', '#ffb0d0', 'feather'],
  ['#b0a090', '#5a2a1a', '#d9a441', '#ff4a3a', 'skull'], ['#e0b060', '#4a4a4a', '#ffd27a', '#ff9f43', 'gear'],
  ['#6a7060', '#4a5a2a', '#c9d1e0', '#ffb347', 'ball'], ['#9a8aa0', '#4a2a5a', '#7fff9a', '#7fff9a', 'flask'],
  ['#c0c8d8', '#2a3a5a', '#66ccff', '#66ccff', 'bolt'], ['#e0c890', '#c08040', '#ffd700', '#ffd700', 'badge'],
  ['#d0d8ff', '#3a2a6a', '#ff8a3d', '#ffcc66', 'comet'], ['#a07060', '#c0281a', '#ff8a1f', '#ffcc33', 'flame'],
  ['#8a8a7a', '#3a3a2a', '#ffd633', '#ffd633', 'bolt'], ['#b8a890', '#6a4a3a', '#e08a4a', '#ffe0b0', 'piston'],
  ['#e0d8c0', '#2a4aa0', '#ffd76a', '#7fe3ff', 'book'], ['#ffd0a0', '#e0401a', '#ffc93b', '#ff8a1f', 'wing'],
  ['#f0faff', '#6fb7e8', '#ffffff', '#bfe8ff', 'snowflake'], ['#b0b8e0', '#3a2a8a', '#ffe14d', '#5f8bff', 'bolt'],
  ['#c8c0a8', '#1a2a1e', '#9be15d', '#9be15d', 'skull'], ['#f0e8ff', '#4a2a8a', '#ffe680', '#ff9ff3', 'star'],
  ['#4a3a3a', '#8a1a0a', '#ff6a1f', '#ffb31f', 'heart'], ['#e0d0a0', '#2a5a6a', '#ffd76a', '#8affff', 'hourglass'],
  ['#c0b0d8', '#2a1a3a', '#d8c0ff', '#b9a8ff', 'crescent'], ['#e8f8ff', '#5a9ac8', '#c0ffff', '#7ff5ff', 'crystal'],
];
/** 세트 id(S01) → 0부터 */
const setIndex = (id) => Math.max(0, (parseInt(String(id).replace(/\D/g, ''), 10) || 1) - 1) % SET_LOOKS.length;
/** 세트 색 묶음 */
export function setLook(id) {
  const [metal, cloth, trim, gem, emblem] = SET_LOOKS[setIndex(id)];
  return { metal, cloth, trim, gem, glow: trim, rune: gem, wood: cloth, emblem };
}

/** 문장 그리기 (그림이 있는 칸 위에만): 갑옷 · 망토는 가운데 6×5, 투구는 이마에 2×2 보석 */
function drawEmblem(g, cat, name) {
  const em = EMBLEMS[name] || EMBLEMS.shield;
  if (cat === 'helmet') {
    let best = null;
    eachCell((x, y) => { if ((x === 7 || x === 8) && y >= 4 && y <= 10 && solid(g, x, y) && solid(g, x, y + 1) && (!best || y < best)) best = y; });
    if (best != null) { px(g, 7, best, 'h'); px(g, 8, best, 'g'); px(g, 7, best + 1, 'g'); px(g, 8, best + 1, 'G'); }
    return;
  }
  if (cat !== 'armor' && cat !== 'cape') return;
  const ox = 5;
  const oy = cat === 'armor' ? 5 : 5;
  em.forEach((row, dy) => [...row].forEach((ch, dx) => {
    const x = ox + dx;
    const y = oy + dy;
    if (ch === '.' || !solid(g, x, y)) return;
    px(g, x, y, ch === '#' ? (dx < 3 ? 'z' : 'y') : ch === '+' ? 'g' : 'v');
  }));
}

/* ── 레이드 10종: 보스 색 + 슬라임 무늬 (+ 뿔 · 왕관) ─────────────────────────────── */

const RAID_LOOKS = {
  green: { metal: '#a8e0a0', trim: '#ffe14d', cloth: '#4fbf5a', wood: '#5a8a4a', gem: '#7fff7a', glow: '#7fef7a', rune: '#7fff7a' },
  poison: { metal: '#c0a8d0', trim: '#a6f04a', cloth: '#8a3fb0', wood: '#5a3a6a', gem: '#a6f04a', glow: '#c070f0', rune: '#a6f04a' },
  red: { metal: '#6a3a32', trim: '#ff8a1f', cloth: '#c0281a', wood: '#4a2018', gem: '#ffcc33', glow: '#ff6a2a', rune: '#ff8a1f' },
  frost: { metal: '#e0f4ff', trim: '#ffffff', cloth: '#5fa8e0', wood: '#a0c0d8', gem: '#bfe8ff', glow: '#9fe0ff', rune: '#bfe8ff' },
  metal: { metal: '#a8b4c8', trim: '#d8e0ec', cloth: '#4a5468', wood: '#4a4a52', gem: '#ff4a3a', glow: '#c8d4e6', rune: '#ff4a3a' },
  gold: { metal: '#ffd76a', trim: '#fff4b0', cloth: '#3a3a8a', wood: '#6a4a1e', gem: '#ffe14d', glow: '#ffe14d', rune: '#ffe14d' },
  abyss: { metal: '#4a3a6a', trim: '#9a5ae0', cloth: '#2a1a4a', wood: '#2a1e3a', gem: '#c04dff', glow: '#8a4ae0', rune: '#c04dff' },
  emperor: { metal: '#ffd76a', trim: '#fff0a0', cloth: '#8a1a2a', wood: '#7a4a1e', gem: '#ff4a6a', glow: '#ffd76a', rune: '#ff4a6a' },
  shadow: { metal: '#3a3a4a', trim: '#7a5ae0', cloth: '#1a1a24', wood: '#22202a', gem: '#ff2a4a', glow: '#6a4ad0', rune: '#ff2a4a' },
  rainbow: { metal: '#f0f0ff', trim: '#ffffff', cloth: '#6a4ab0', wood: '#b0a0d0', gem: '#ff6df0', glow: '#ff9ff3', rune: '#8affff' },
};
const RAINBOW = { 1: '#ff5a5a', 2: '#ffa63d', 3: '#ffe14d', 4: '#6fdc5c', 5: '#5fb8ff', 6: '#b46cff' };
function raidLook(tier) {
  const b = RAID_BOSSES.find((r) => r.tier === tier) || RAID_BOSSES[0];
  const key = b.tier === 8 ? 'emperor' : b.color;
  return { boss: b, look: RAID_LOOKS[key] || RAID_LOOKS.green };
}
/** 투구 위 뿔 · 왕관 */
function raidCrest(g, boss) {
  const [, top] = highest(g);
  if (boss.horns) {
    for (const [x, y] of [[3, top + 1], [2, top], [2, top - 1], [1, top - 2], [12, top + 1], [13, top], [13, top - 1], [14, top - 2]]) if (empty(g, x, y)) px(g, x, y, x < 8 ? 'u' : 'U');
  }
  if (boss.crown) {
    for (const [x, y] of [[6, top - 1], [9, top - 1], [7, top - 1], [8, top - 1], [6, top - 2], [9, top - 2], [7, top - 3], [8, top - 3]]) if (empty(g, x, y)) px(g, x, y, x < 8 ? 'z' : 'y');
  }
}

/* ── 직업 무기: 직업 색 ─────────────────────────────── */

const CLASS_LOOKS = {
  warrior: { metal: '#d4d0d8', trim: '#e0b050', cloth: '#c23a3a', wood: '#6a3a2e', gem: '#ff5a5a', glow: '#ffb0a0', rune: '#ff6b6b' },
  archer: { metal: '#c0d0b0', trim: '#c9a06a', cloth: '#3f8f4a', wood: '#8a5a2e', gem: '#9be15d', glow: '#d8ff9a', rune: '#9be15d' },
  gunner: { metal: '#c0c8d8', trim: '#d9a441', cloth: '#2f5fae', wood: '#3a4a6a', gem: '#4aa8ff', glow: '#a8d8ff', rune: '#4aa8ff' },
  mage: { metal: '#c0b0e8', trim: '#e0b0ff', cloth: '#5a3fb0', wood: '#3a2a6a', gem: '#c07bff', glow: '#d8b0ff', rune: '#c07bff' },
};
function jobWeaponLook(jwId) {
  const j = JOBS[String(jwId).replace(/^J-/, '')];
  if (!j) return { look: CLASS_LOOKS.warrior, motif: null, tier: 1 };
  const base = CLASS_LOOKS[j.classId] || CLASS_LOOKS.warrior;
  const second = j.tier === 3 ? j.parent : j.tier === 2 ? j.id : null;
  const cape = second ? JOB_CAPES[second] : null;
  if (!cape) return { look: base, motif: null, tier: j.tier };
  const glow = j.tier === 3 ? JOB_AURAS[j.id] || cape.mark : cape.mark;
  return { look: { ...base, cloth: cape.cape, wood: cape.cape, trim: cape.mark, gem: glow, glow, rune: cape.mark }, motif: j.tier === 3 ? 'halo' : 'runes', tier: j.tier };
}

/* ── 제작 장비: 단계(1~5)마다 쇠 · 천 · 장식 색 ─────────────────────────────── */

const CRAFT_LOOKS = [
  { metal: '#c98a5a', trim: '#8a5a34', cloth: '#a8794a', wood: '#7a5230' }, // 구리
  { metal: '#b8b0a0', trim: '#5f8f8a', cloth: '#4f7f78', wood: '#6a5a44' }, // 무쇠 · 청록
  { metal: '#d8dce8', trim: '#c9803a', cloth: '#8a4a2a', wood: '#5a3a2a' }, // 은빛 · 주황
  { metal: '#6f7f9a', trim: '#e0b84a', cloth: '#2f4a7a', wood: '#3a3444' }, // 푸른 강철 · 금
  { metal: '#f4ead0', trim: '#e0603a', cloth: '#6a1f3a', wood: '#4a2434' }, // 백금 · 진홍
];

/* ── 등급 · 속성 ─────────────────────────────── */

const RARITY_GEM = { uncommon: '#5cd65c', rare: '#4a9dff', epic: '#b65cff', legendary: '#ffe03a' };
const ELEMENTS = { fire: { color: '#ff6a2a', motif: 'flames' }, cold: { color: '#7fd8ff', motif: 'icicles' }, lightning: { color: '#ffe14d', motif: 'sparks' } };
/** 장비에 붙은 속성 옵션 (가장 높은 것) */
function elementOf(item) {
  let best = null;
  for (const m of Array.isArray(item.mods) ? item.mods : []) if (ELEMENTS[m.k] && (!best || m.v > best.v)) best = m;
  return best ? best.k : null;
}

/* ── 유니크마다 다른 그림 ─────────────────────────────── */

let UNIQUE_VARIANT = null;
/** 바탕 모양(재질 무시) + 테마 열쇠 */
const archTheme = (base, theme) => `${String(base).split('-').slice(0, 2).join('-')}|${theme}`;
/** 같은 모양 · 같은 테마를 쓰는 유니크 사이의 순번 (색 · 무늬 자리가 달라진다) */
function uniqueVariant(uid) {
  if (!UNIQUE_VARIANT) {
    UNIQUE_VARIANT = new Map();
    const seen = new Map();
    for (const u of UNIQUES) {
      const key = archTheme(u.base, u.theme);
      const k = seen.get(key) || 0;
      seen.set(key, k + 1);
      UNIQUE_VARIANT.set(u.id, k);
    }
  }
  return UNIQUE_VARIANT.get(uid) || 0;
}

/* ── 아이템 → 그림 ─────────────────────────────── */

/** 장비의 분류 · 바탕 모양(0~9) · 재질(0~2). 예전 장비(바탕 없음)는 이름으로 모양을, 레벨로 재질을 정한다 */
export function itemShape(item) {
  const wt = item && item.slot === 'weapon' ? item.weaponType || 'sword' : null;
  const cat0 = wt || (item && item.slot) || 'sword';
  const b = item && item.base ? baseById(item.base) : null;
  if (b) return { cat: b.cat, arch: Number(String(b.id).split('-')[1]) || 0, grade: b.grade };
  const cat = SHAPES[cat0] ? cat0 : 'sword';
  const lv = Number(item && item.level) || 1;
  return { cat, arch: hash32(String((item && (item.name || item.id)) || cat)) % 10, grade: lv >= 61 ? 2 : lv >= 31 ? 1 : 0 };
}

/** 그림 열쇠 (같은 열쇠 = 같은 그림) */
export function itemArtKey(item) {
  if (!item) return 'none';
  const s = itemShape(item);
  return [s.cat, s.arch, s.grade, item.rarity || 'common', item.uid || '', item.set || '', item.raid || '', item.jw || '', elementOf(item) || '', item.craft ? `c${item.craft}` : ''].join('|');
}

const ART_CACHE = new Map();
/** 장비 그림 { rows: 16줄, palette } — 패널 · 상자 · 대장간 · 필드가 같이 쓴다 */
export function itemArt(item) {
  const key = itemArtKey(item);
  const hit = ART_CACHE.get(key);
  if (hit) return hit;
  const art = buildArt(item || {});
  ART_CACHE.set(key, art);
  if (ART_CACHE.size > 4000) ART_CACHE.delete(ART_CACHE.keys().next().value);
  return art;
}

function buildArt(item) {
  const { cat, arch, grade } = itemShape(item);
  const rarity = item.rarity || 'common';
  const special = item.uid || item.set || item.raid || item.jw || item.craft;
  const opt = { gem: grade === 2 || rarity !== 'common' || !!special, ornate: grade >= 1 || !!special, grand: grade === 2 };
  const g = drawRaw(cat, arch, opt);
  const pal = { ...COMMON_COLORS, ...(MATERIAL_PALETTES[cat] || MATERIAL_PALETTES.sword)[grade] };
  const u = item.uid ? uniqueById(item.uid) : null;
  if (u && THEME_LOOKS[u.theme]) {
    const T = THEME_LOOKS[u.theme];
    const k = uniqueVariant(u.id);
    const hb = hash32(archTheme(u.base, u.theme));
    const look = T.looks[(hb + k) % T.looks.length];
    // 같은 바탕 · 테마가 셋을 넘으면 색을 돌려서라도 다르게
    const turn = Math.floor(k / T.looks.length) * 27;
    Object.assign(pal, lookPalette(turn ? hueTurn(look, turn) : look));
    MOTIFS[T.motif](g, prng(hb + k * 7919), cat);
  } else if (item.set) {
    const L = setLook(item.set);
    const def = setById(item.set);
    Object.assign(pal, lookPalette(L));
    drawEmblem(g, cat, L.emblem);
    const motif = def && THEME_LOOKS[def.theme] ? THEME_LOOKS[def.theme].motif : null;
    if (motif) MOTIFS[motif](g, prng(hash32(String(item.set))), cat, 0.5);
  } else if (item.raid) {
    const { boss, look } = raidLook(Number(item.raid));
    Object.assign(pal, lookPalette(look), { e: `${look.glow}66`, Q: `${look.glow}bb` });
    if (cat === 'helmet') raidCrest(g, boss);
    MOTIFS.slime(g, prng(hash32(`raid${boss.tier}${cat}${arch}`)), cat);
    if (boss.color === 'rainbow') {
      Object.assign(pal, RAINBOW);
      eachCell((x, y) => { if (solid(g, x, y) && 'xzkbu'.includes(g[y][x])) g[y][x] = String(1 + (((x + y) >> 1) % 6)); });
    }
  } else if (item.jw) {
    const J = jobWeaponLook(item.jw);
    Object.assign(pal, lookPalette(J.look));
    if (J.motif) MOTIFS[J.motif](g, prng(hash32(String(item.jw))), cat, J.tier >= 3 ? 1 : 0.5);
  } else if (item.craft) {
    // 제작 장비: 단계마다 다른 색 + 못 자국 · 톱니 문장, 보석은 등급(또는 속성) 색
    const el = elementOf(item);
    const gem = el ? ELEMENTS[el].color : RARITY_GEM[rarity] || '#e8e4d8';
    Object.assign(pal, lookPalette({ ...CRAFT_LOOKS[Math.max(0, Math.min(CRAFT_LOOKS.length - 1, item.craft - 1))], gem, glow: gem, rune: gem }));
    drawEmblem(g, cat, 'gear');
    const R = prng(hash32(`craft${item.craft}${cat}${arch}${rarity}`));
    MOTIFS.studs(g, R, cat, 0.6);
    if (rarity === 'epic' || rarity === 'legendary') MOTIFS.runes(g, R, cat, 0.4);
  } else {
    const el = elementOf(item);
    const gem = el ? ELEMENTS[el].color : RARITY_GEM[rarity];
    if (gem) Object.assign(pal, { h: tint(gem, 0.65), g: gem, G: ramp(gem)[2], r: gem, f: gem, F: tint(gem, 0.6), q: tint(gem, 0.45), Q: `${gem}99`, e: `${gem}55` });
    const R = prng(hash32(itemArtKey(item)));
    if (rarity === 'epic' || rarity === 'legendary') {
      MOTIFS.runes(g, R, cat, 0.5);
      if (el) MOTIFS[ELEMENTS[el].motif](g, R, cat, 0.5);
      else sparkles(g, R, 1, rarity === 'legendary');
    } else if (rarity === 'rare' && el) {
      MOTIFS[ELEMENTS[el].motif](g, R, cat, 0.5);
    }
  }
  return { rows: toRows(outline(g)), palette: pal };
}

/* ── 장착한 모습: 용사 그림 색을 장비 그림 색으로 ─────────────────────────────── */

/** 투구 · 갑옷 모양마다 겉면 재질 (장착 모습 hero-wear.js 의 기본 칸을 어떤 색 묶음으로 칠할지) */
const HELMET_SKIN = ['wood', 'cloth', 'metal', 'metal', 'metal', 'metal', 'metal', 'metal', 'metal', 'metal'];
const ARMOR_SKIN = ['cloth', 'wood', 'metal', 'metal', 'cloth', 'cloth', 'metal', 'metal', 'cloth', 'metal'];
/** 갑옷 받침 재질 (띠 · 치마 · 장화 · 술): 천 갑옷은 가죽, 쇠 갑옷은 가죽 또는 천 */
const ARMOR_SECOND = ['wood', 'cloth', 'wood', 'wood', 'metal', 'wood', 'cloth', 'wood', 'wood', 'wood'];
/** 재질 → [기본, 그늘, 밝은 면] 글자 */
const SKIN_LETTERS = { metal: ['m', 'M', 'x'], wood: ['n', 'N', 'b'], cloth: ['c', 'C', 'k'], trim: ['y', 'Y', 'z'] };
/** 무기 종류 → 용사가 든 무기 칸 1~5 (밝은 면 · 기본 · 가드 · 손잡이 · 그늘)에 쓸 글자 */
const WEAPON_LETTERS = { sword: ['x', 'm', 'y', 'n', 'Y'], bow: ['b', 'n', 'y', 'N', 'N'], gun: ['x', 'm', 'y', 'n', 'M'], staff: ['h', 'g', 'y', 'n', 'G'] };
/**
 * 진짜 장비인지: 바탕 · 고유 정보가 있거나, 가방에 든 장비(id · 이름 — 바탕이 없는 예전 저장 장비도 이름으로 그림이 정해진다).
 * 등급만 있는 요약 { rarity } (모습 정보가 없는 파티원)은 아니다 → 맨몸 그림에 등급 색만
 */
export const realItem = (it) => Boolean(it && typeof it === 'object' && (it.base || it.uid || it.set || it.raid || it.jw || it.id || it.name));
/** 그림에 실제로 쓴 색 (rainbow 등 숫자 칸은 빼고 6자리로) */
const solidColor = (v) => (typeof v === 'string' && v.length >= 7 ? v.slice(0, 7) : null);

/**
 * 장착 장비 → 용사 그림 색 바꾸기 { 글자: 색 } (글자 뜻은 hero-wear.js):
 * 투구 = h H j(겉면) · I J K(장식) · i(보석) · t(눈빛) · n N(뿔), 갑옷 = a A q · y z Z · d D p(받침) · g,
 * 망토 = c C · E F(장식) · x(빛) · n N(털), 무기 = 1~5.
 * Windows(composeHero)와 안드로이드(fieldSetup 의 gear.palette)가 같은 표를 쓴다.
 */
export function wornColors(gear = {}) {
  const out = {};
  const put = (keys, pal, letters) => keys.forEach((k, i) => { const c = solidColor(pal[letters[i]]); if (c) out[k] = c; });
  if (realItem(gear.helmet)) {
    const s = itemShape(gear.helmet);
    const pal = itemArt(gear.helmet).palette;
    put(['h', 'H', 'j'], pal, SKIN_LETTERS[HELMET_SKIN[s.arch] || 'metal']);
    put(['I', 'J', 'K', 'i', 't', 'n', 'N'], pal, ['y', 'z', 'Y', 'g', 'F', 'u', 'U']);
  }
  if (realItem(gear.armor)) {
    const s = itemShape(gear.armor);
    const pal = itemArt(gear.armor).palette;
    put(['a', 'A', 'q'], pal, SKIN_LETTERS[ARMOR_SKIN[s.arch] || 'metal']);
    put(['y', 'z', 'Z', 'g'], pal, ['y', 'z', 'Y', 'g']);
    put(['d', 'D', 'p'], pal, SKIN_LETTERS[ARMOR_SECOND[s.arch] || 'wood']);
  }
  if (realItem(gear.cape)) {
    const pal = itemArt(gear.cape).palette;
    put(['c', 'C', 'E', 'F', 'x'], pal, ['c', 'C', 'y', 'z', 'F']);
    if (!out.n) put(['n', 'N'], pal, ['u', 'U']);
  }
  if (realItem(gear.weapon)) {
    const s = itemShape(gear.weapon);
    put(['1', '2', '3', '4', '5'], itemArt(gear.weapon).palette, WEAPON_LETTERS[s.cat] || WEAPON_LETTERS.sword);
  }
  return out;
}

/**
 * 장착 모습 모양 { helmet, armor, cape: { arch(0~9), orn(장식), grand(큰 장식) } | null } (hero-wear.js 가 그린다).
 * 재질 1단계 이상 · 특별 장비(유니크 · 세트 · 레이드 · 직업 무기)는 장식, 3단계 · 세트 · 레이드는 큰 장식
 */
export function wearLook(gear = {}) {
  const one = (it) => {
    if (!realItem(it)) return null;
    const s = itemShape(it);
    const special = Boolean(it.uid || it.set || it.raid || it.jw || it.craft);
    return { arch: Math.max(0, Math.min(9, s.arch | 0)), orn: s.grade >= 1 || special, grand: s.grade === 2 || Boolean(it.set || it.raid) };
  };
  return { helmet: one(gear.helmet), armor: one(gear.armor), cape: one(gear.cape) };
}

/** 장착 모습 열쇠 (그림 캐시 · 필드 비교용) */
export function wornKey(gear = {}) {
  return ['weapon', 'helmet', 'armor', 'cape'].map((s) => (realItem(gear[s]) ? itemArtKey(gear[s]) : '-')).join('/');
}

/** 레이드 보스 세트 색 { c1 빛, c2 보석 } */
export function raidColors(tier) {
  const { look } = raidLook(Number(tier));
  return { c1: look.glow, c2: look.gem };
}
