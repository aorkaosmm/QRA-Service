// 풀세트 이펙트: 한 세트(또는 한 레이드 세트) 장비 네 부위를 모두 끼면 용사 둘레에 세트마다 다른 빛 무늬가 돈다.
// 무늬는 세트 테마(16)마다 다르고, 색은 세트 색(장식 · 보석)이라 같은 테마라도 세트마다 다르게 보인다.
// Windows 필드(battle.js) · 패널 초상(sprite-canvas.js drawHero)과 안드로이드 FieldRenderer.drawSetFx 가 같은 식을 쓴다.
import { setById } from '../core/item-db.js';
import { setLook, raidColors } from './item-art.js';

/** 테마 → 이펙트 무늬 */
export const THEME_FX = {
  berserk: 'rage', guard: 'shield', hunter: 'feathers', arcane: 'runes', gold: 'coins', giant: 'quake', wind: 'wind', fire: 'flames',
  frost: 'frost', storm: 'sparks', life: 'leaves', shadow: 'smoke', holy: 'halo', scholar: 'glyphs', blood: 'drips', star: 'stars',
};
/** 레이드 보스(1~10) → 이펙트 무늬 */
export const RAID_FX = { 1: 'drips', 2: 'smoke', 3: 'flames', 4: 'frost', 5: 'shield', 6: 'sparks', 7: 'runes', 8: 'coins', 9: 'smoke', 10: 'stars' };
export const SET_FX_KINDS = [...new Set([...Object.values(THEME_FX), ...Object.values(RAID_FX)])];

/**
 * 장착 장비(부위 → 장비) → 풀세트 이펙트 { kind, c1, c2, id } | null.
 * 같은 세트(S01 …) 또는 같은 레이드 세트 장비가 4개면 풀세트다 (세트 효과 4세트와 같은 기준).
 */
export function setFxOf(gear) {
  const list = (Array.isArray(gear) ? gear : Object.values(gear || {})).filter((it) => it && typeof it === 'object');
  const counts = new Map();
  for (const it of list) {
    const key = it.set ? `s:${it.set}` : it.raid ? `r:${it.raid}` : null;
    if (key) counts.set(key, (counts.get(key) || 0) + 1);
  }
  for (const [key, n] of counts) {
    if (n < 4) continue;
    const [kind, id] = key.split(':');
    if (kind === 's') {
      const def = setById(id);
      const L = setLook(id);
      return { kind: THEME_FX[def ? def.theme : ''] || 'stars', c1: L.trim, c2: L.gem, id };
    }
    const c = raidColors(Number(id));
    return { kind: RAID_FX[Number(id)] || 'stars', c1: c.c1, c2: c.c2, id: `R${id}` };
  }
  return null;
}

const TAU = Math.PI * 2;
/** 0 ~ 1 사이로 감기 */
const frac = (v) => ((v % 1) + 1) % 1;
/** 정수 → 0 ~ n-1 (안드로이드와 같은 결과가 나오도록 정수 곱셈 · 나머지만 쓴다) */
const pick = (s, mul, n) => (((s * mul) % n) + n) % n;

/**
 * 풀세트 테두리 진하기 (0 ~ 1): 용사 그림 둘레 1도트를 세트 장식 색으로 칠한 테두리가 천천히 숨 쉬듯 밝아졌다 어두워진다.
 * 무늬와 상관없이 풀세트면 늘 보여서, 작은 필드화면에서도 풀세트인 줄 한눈에 안다.
 */
export const setFxOutline = (t) => 0.45 + 0.2 * Math.sin(t * 3);

/**
 * 이펙트 한 장면 (도트 단위, 발밑 가운데 기준 · 위가 +y):
 *  glows = [{ x, y, r, c, a }] 용사 뒤 부드러운 빛, dots = [{ x, y, w, h, c, a, front }] 도트 (front = 용사 앞).
 *  c = 0 이면 세트 장식 색, 1 이면 세트 보석 색.
 */
export function setFxParts(kind, t) {
  const glows = [];
  const dots = [];
  const dot = (x, y, w, h, c, a, front) => dots.push({ x, y, w, h, c, a: Math.max(0, Math.min(1, a)), front });
  // 모든 무늬: 몸을 감싸는 은은한 세트 빛 (보석 색, 천천히 맥박)
  glows.push({ x: 0, y: 9, r: 13, c: 1, a: 0.2 + 0.07 * Math.sin(t * 2.4) });
  switch (kind) {
    case 'flames': // 화염: 발밑 불빛 + 피어오르는 불씨
      glows.push({ x: 0, y: 2, r: 10, c: 0, a: 0.35 });
      for (let k = 0; k < 10; k++) {
        const ph = frac(t * 0.9 + k / 10);
        dot(Math.sin(k * 2.1 + t * 1.7) * (5 + (k % 3) * 2), ph * 20, 1, 1, ph < 0.5 ? 1 : 0, 1 - ph, k % 2 === 0);
      }
      break;
    case 'rage': // 광전: 몸을 감싸고 일렁이는 붉은 불길
      glows.push({ x: 0, y: 7, r: 11, c: 0, a: 0.28 });
      for (let k = 0; k < 8; k++) {
        const h = Math.round(3 + 3 * Math.abs(Math.sin(t * 6 + k * 1.3)));
        const x = -7 + k * 2;
        dot(x, 1, 1, h, 0, 0.55, k % 2 === 0);
        dot(x, 1 + h, 1, 1, 1, 0.9, k % 2 === 0);
      }
      break;
    case 'frost': // 서리: 허리를 도는 눈송이 + 내리는 눈
      for (let k = 0; k < 8; k++) {
        const ang = t * 1.2 + (k * TAU) / 8;
        dot(Math.cos(ang) * 9, 7 + Math.sin(ang) * 3 + Math.sin(t * 2 + k) * 1.5, 1, 1, k % 2, 0.9, Math.sin(ang) < 0);
      }
      for (let k = 0; k < 4; k++) {
        const ph = frac(t * 0.5 + k / 4);
        dot(Math.sin(k * 1.9) * 8, 18 - ph * 18, 1, 1, 1, 1 - ph * 0.5, true);
      }
      break;
    case 'sparks': { // 뇌전: 몸 둘레에서 튀는 번개 조각 + 깜빡이는 빛
      const flick = Math.abs(Math.sin(t * 17));
      glows.push({ x: 0, y: 8, r: 9, c: 0, a: 0.15 + 0.15 * flick });
      for (let k = 0; k < 6; k++) {
        const s = Math.floor(t * 6) + k * 17;
        const x = pick(s, 37, 17) - 8;
        const y = 2 + pick(s, 53, 15);
        dot(x, y, 1, 1, k % 2, 0.95, k % 2 === 0);
        dot(x + 1, y + 1, 1, 1, k % 2, 0.7, k % 2 === 0);
      }
      break;
    }
    case 'halo': // 성스러움: 머리 위 빛 고리 + 빛기둥 + 오르는 빛
      glows.push({ x: 0, y: 9, r: 10, c: 1, a: 0.25 });
      for (let k = 0; k < 12; k++) {
        const ang = t * 1.5 + (k * TAU) / 12;
        dot(Math.cos(ang) * 5, 18 + Math.sin(ang) * 1.2, 1, 1, 0, 0.9, Math.sin(ang) < 0);
      }
      for (let k = 0; k < 3; k++) {
        const ph = frac(t * 0.6 + k / 3);
        dot(-4 + k * 4, 2 + ph * 14, 1, 1, 1, 1 - ph, true);
      }
      break;
    case 'smoke': // 그림자: 발밑 어둠 + 피어오르는 그림자 연기
      glows.push({ x: 0, y: 2, r: 11, c: 0, a: 0.3 });
      for (let k = 0; k < 8; k++) {
        const ph = frac(t * 0.6 + k / 8);
        dot(Math.sin(k * 2.7 + t) * 6 + Math.sin(ph * 6 + k) * 1.5, ph * 16, ph < 0.5 ? 2 : 1, 1, k % 3 === 0 ? 1 : 0, 0.85 * (1 - ph), k % 2 === 1);
      }
      break;
    case 'leaves': // 생명: 소용돌이치며 오르는 잎
      for (let k = 0; k < 8; k++) {
        const ph = frac(t * 0.4 + k / 8);
        const ang = ph * TAU * 1.5 + k;
        dot(Math.cos(ang) * (8 - ph * 3), ph * 18, 2, 1, k % 2, 1 - ph * 0.6, Math.sin(ang) < 0);
      }
      break;
    case 'stars': // 별: 둘레를 도는 반짝이는 별 (가운데 + 십자)
      for (let k = 0; k < 6; k++) {
        const ang = t * 0.8 + (k * TAU) / 6;
        const x = Math.cos(ang) * 10;
        const y = 8 + Math.sin(ang * 2) * 4;
        const tw = 0.5 + 0.5 * Math.sin(t * 6 + k * 1.7);
        const front = Math.sin(ang) < 0;
        dot(x, y, 1, 1, k % 2, tw, front);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) dot(x + dx, y + dy, 1, 1, k % 2, tw * 0.45, front);
      }
      break;
    case 'drips': // 피 · 슬라임: 허리를 도는 붉은 안개 + 떨어지는 방울
      for (let k = 0; k < 10; k++) {
        const ang = t * 2 + (k * TAU) / 10;
        dot(Math.cos(ang) * 8, 6 + Math.sin(ang) * 2.5, 1, 1, 0, 0.7, Math.sin(ang) < 0);
      }
      for (let k = 0; k < 4; k++) {
        const ph = frac(t * 0.8 + k / 4);
        dot(-6 + k * 4, 14 - ph * 14, 1, 2, 1, 1 - ph, true);
      }
      break;
    case 'wind': // 질풍: 몸을 감아 도는 바람 줄
      for (let k = 0; k < 6; k++) {
        const ang = t * 3 + (k * TAU) / 6;
        dot(Math.cos(ang) * 9 - 1, 3 + k * 2.2 + Math.sin(ang), 3, 1, k % 2, 0.55, Math.sin(ang) < 0);
      }
      break;
    case 'runes': // 마도: 허리 높이에서 도는 룬 고리
      glows.push({ x: 0, y: 7, r: 8, c: 1, a: 0.2 });
      for (let k = 0; k < 8; k++) {
        const ang = t + (k * TAU) / 8;
        dot(Math.cos(ang) * 10, 7 + Math.sin(ang) * 2.5, k % 2 ? 1 : 2, k % 2 ? 2 : 1, 0, 0.85, Math.sin(ang) < 0);
      }
      break;
    case 'shield': // 수호: 몸을 감싼 방패막 (빛이 둘레를 돈다)
      for (let k = 0; k < 20; k++) {
        const ang = (k * TAU) / 20;
        dot(Math.cos(ang) * 10, 8 + Math.sin(ang) * 10, 1, 1, k % 5 === 0 ? 1 : 0, 0.3 + 0.6 * Math.max(0, Math.sin(ang + t * 3)), true);
      }
      break;
    case 'feathers': // 사냥꾼: 흔들리며 내려앉는 깃털
      for (let k = 0; k < 5; k++) {
        const ph = frac(t * 0.35 + k / 5);
        dot(Math.sin(ph * TAU * 1.5 + k * 1.3) * 7, 20 - ph * 20, 2, 1, k % 2, 1 - ph * 0.4, k % 2 === 1);
      }
      break;
    case 'quake': { // 거인 사냥: 발밑에서 퍼지는 흙먼지 고리 + 튀는 돌
      const ph = frac(t * 0.8);
      for (let k = 0; k < 12; k++) {
        const ang = (k * TAU) / 12;
        const r = 4 + ph * 9;
        dot(Math.cos(ang) * r, 1 + Math.sin(ang) * 1.2, 1, 1, k % 2, (1 - ph) * 0.9, Math.sin(ang) < 0);
      }
      for (let k = 0; k < 3; k++) {
        const p2 = frac(t * 1.3 + k / 3);
        dot((k - 1) * 8, Math.sin(p2 * Math.PI) * 4, 1, 1, 1, 0.8, true);
      }
      break;
    }
    case 'coins': // 황금: 빙글 돌며 오르는 동전 + 반짝임
      for (let k = 0; k < 6; k++) {
        const ph = frac(t * 0.5 + k / 6);
        dot(Math.sin(k * 2.4) * 7, ph * 18, Math.abs(Math.sin(t * 6 + k)) > 0.5 ? 2 : 1, 2, 0, 1 - ph, k % 2 === 0);
      }
      for (let k = 0; k < 3; k++) dot(-6 + k * 6, 6 + k * 4, 1, 1, 1, Math.max(0, Math.sin(t * 5 + k * 2.1)), true);
      break;
    case 'glyphs': // 학자: 머리 높이에서 떠도는 글자 조각
    default:
      for (let k = 0; k < 6; k++) {
        const ang = t * 0.9 + (k * TAU) / 6;
        const x = Math.cos(ang) * 9;
        const y = 12 + Math.sin(ang) * 2 + Math.sin(t * 2 + k);
        const front = Math.sin(ang) < 0;
        dot(x, y, 1, 2, k % 2, 0.85, front);
        dot(x + 1, y + 1, 1, 1, k % 2, 0.85, front);
      }
      break;
  }
  return { glows, dots };
}
