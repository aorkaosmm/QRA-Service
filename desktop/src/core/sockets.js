// 홈(소켓) · 룬 · 룬워드 · 보석.
// - 홈 뚫기: 골드로 장비에 홈을 하나씩 (무기 6 · 갑옷 6 · 투구 4 · 망토 4). 보석만 박혀 있으면 더 뚫을 수 있고, 룬이 박혔거나 룬워드면 더 뚫을 수 없다.
// - 박기: 빈 홈에 앞에서부터 룬 또는 보석을 하나씩. 홈 수와 룬 순서가 룬워드와 같고 일반 등급 장비면 룬워드 장비가 된다.
// - 룬: A ~ Z (26종, 뒤로 갈수록 귀하고 강하다). 같은 룬 3개 + 골드 → 다음 룬 (N부터는 보석도 1개).
// - 보석: 보상으로 받는 것은 보석 조각(s.gems). 조각 10 → 보석, 보석 10 → 상급(실패 10%), 상급 100 → 완벽한 보석(실패 20%). 모두 골드가 든다.
// 홈 안의 룬 · 보석 · 룬워드 옵션은 장비 옵션과 같은 열쇠(mods.js)를 쓴다.

import { GEMS, GEM_ORDER, RARITIES } from './constants.js';
import { sumMods } from './mods.js';

/* ── 홈 ─────────────────────────────── */

/** 부위별 최대 홈 수 */
export const SOCKET_MAX = { weapon: 6, armor: 6, helmet: 4, cape: 4 };
/** n번째(0부터) 홈 비용 배율: 4번째까지 두 배씩, 5 · 6번째는 1.5배씩 */
const SOCKET_COST_MULT = [1, 2, 4, 8, 12, 18];

export const socketsOf = (item) => (item && Array.isArray(item.sockets) ? item.sockets : []);
/** 비어 있는 홈 수 */
export const emptySockets = (item) => socketsOf(item).filter((x) => !x).length;
/** 무언가 박혀 있나 */
export const socketFilled = (item) => socketsOf(item).some(Boolean);
/** 룬이 박혀 있나 (룬워드는 홈 수가 맞아야 해서, 룬이 있으면 홈을 더 뚫지 않는다) */
export const socketHasRune = (item) => socketsOf(item).some((x) => x && x.t === 'rune');
/** 홈 뚫기 비용 배율 (절반) */
const SOCKET_COST_SCALE = 0.5;

/** n번째(0부터) 홈을 뚫는 골드: 장비 레벨이 높을수록 · 홈이 늘수록 크게 오른다 */
export function socketCost(item, n = socketsOf(item).length) {
  const base = 1500 + 75 * Math.max(1, item.level || 1);
  const rare = 1 + 0.25 * RARITIES[item.rarity].rank;
  return Math.round((base * (SOCKET_COST_MULT[n] ?? 2 ** n) * rare * SOCKET_COST_SCALE) / 100) * 100;
}

/** 홈을 비우는(안의 것은 사라진다) 골드 */
export const socketClearCost = (item) => Math.round((2000 + 60 * Math.max(1, item.level || 1)) / 100) * 100;

/** 홈을 더 뚫을 수 있나 (이유 글자 또는 null) */
export function cantAddSocket(item) {
  const max = SOCKET_MAX[item.slot] || 0;
  if (socketsOf(item).length >= max) return `이 부위는 홈이 최대 ${max}개예요.`;
  if (socketHasRune(item) || item.rw) return '룬이 박힌 장비에는 홈을 더 뚫을 수 없어요. 먼저 홈을 비워 주세요. (보석만 박혀 있으면 뚫을 수 있어요)';
  return null;
}

/* ── 룬 ─────────────────────────────── */

export const RUNE_IDS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
const RUNE_LV = [1, 3, 5, 8, 11, 14, 17, 21, 25, 29, 33, 37, 41, 46, 51, 56, 61, 67, 73, 79, 86, 93, 100, 110, 120, 130];
/** 룬 하나의 옵션: w = 무기에 박았을 때, a = 투구 · 갑옷 · 망토에 박았을 때 */
const RUNE_MODS = {
  A: [{ fire: 4 }, { hp: 15 }],
  B: [{ cold: 5 }, { def: 6 }],
  C: [{ lightning: 6 }, { luck: 4 }],
  D: [{ atkPct: 4 }, { regen: 0.5 }],
  E: [{ crit: 2 }, { hpPct: 4 }],
  F: [{ aspd: 5 }, { defPct: 5 }],
  G: [{ leech: 1 }, { move: 5 }],
  H: [{ onKill: 2 }, { dodge: 3 }],
  I: [{ skillDmg: 8 }, { gold: 10 }],
  J: [{ critDmg: 12 }, { xp: 4 }],
  K: [{ boss: 10 }, { drop: 5 }],
  L: [{ range: 5 }, { cdr: 3 }],
  M: [{ multicast: 3 }, { luckPct: 8 }],
  N: [{ atk: 18 }, { hp: 120 }],
  O: [{ fire: 40 }, { defPct: 10 }],
  P: [{ cold: 45 }, { hpPct: 10 }],
  Q: [{ atkPct: 10 }, { dodge: 6 }],
  R: [{ aspd: 10 }, { regen: 1.2 }],
  S: [{ crit: 5 }, { drop: 10 }],
  T: [{ critDmg: 30 }, { gold: 25 }],
  U: [{ skillDmg: 20 }, { cdr: 6 }],
  V: [{ lightning: 70 }, { def: 60 }],
  W: [{ boss: 25 }, { xp: 10 }],
  X: [{ multicast: 7 }, { leech: 2 }],
  Y: [{ atkPct: 16 }, { hpPct: 15 }],
  Z: [{ atk: 60 }, { skillDmg: 15 }],
};
export const RUNES = Object.fromEntries(RUNE_IDS.map((id, i) => [id, { id, rank: i + 1, lv: RUNE_LV[i], name: `${id} 룬`, w: RUNE_MODS[id][0], a: RUNE_MODS[id][1] }]));
export const runeRank = (id) => (RUNES[id] ? RUNES[id].rank : 0);

/** 같은 룬 3개 → 다음 룬: 골드 (N 이상은 보석 1개도) */
export function runeUpgradeCost(id) {
  const r = runeRank(id);
  const gold = Math.round((300 * 1.32 ** (r - 1)) / 10) * 10;
  const gem = r >= 14 ? { color: GEM_ORDER[r % 6], tier: r >= 20 ? 2 : 1 } : null;
  return { runes: 3, gold, gem };
}
export const nextRune = (id) => RUNE_IDS[RUNE_IDS.indexOf(id) + 1] || null;

/** 사냥터 단계에서 나올 수 있는 가장 높은 룬 순위 (1단계 C · 5단계 M · 10단계 Z) */
export const stageRuneMax = (stage) => Math.min(26, Math.round(2.6 * stage));
/** 처치 한 마리당 룬이 떨어질 확률 */
export const RUNE_DROP_CHANCE = 1 / 3000;

/** 룬 고르기: 높은 룬일수록 드물게 (한 단계마다 0.72배), minRank ~ maxRank */
export function rollRune(rng, maxRank, minRank = 1) {
  const hi = Math.max(1, Math.min(26, maxRank));
  const lo = Math.max(1, Math.min(hi, minRank));
  const w = {};
  for (let r = lo; r <= hi; r++) w[RUNE_IDS[r - 1]] = 0.72 ** (r - lo);
  return rng.weighted(w);
}

/** 룬 확률표 [[id, %], …]: rollRune 과 같은 계산 (화면에 보여 줄 때) */
export function runeOdds(maxRank, minRank = 1) {
  const hi = Math.max(1, Math.min(26, maxRank));
  const lo = Math.max(1, Math.min(hi, minRank));
  const w = [];
  for (let r = lo; r <= hi; r++) w.push([RUNE_IDS[r - 1], 0.72 ** (r - lo)]);
  const sum = w.reduce((a, [, v]) => a + v, 0);
  return w.map(([id, v]) => [id, (v / sum) * 100]);
}

/* ── 보석 ─────────────────────────────── */

/** 보석 단계: 1 보석 · 2 상급 · 3 완벽한 (0 = 보석 조각, 보상으로 받는 것) */
export const GEM_TIERS = [
  { tier: 1, prefix: '', need: 10, gold: 1000, fail: 0, lose: 0 }, // lose = 실패하면 잃는 재료 수 (골드는 모두)
  { tier: 2, prefix: '상급 ', need: 10, gold: 10000, fail: 0.1, lose: 5 },
  { tier: 3, prefix: '완벽한 ', need: 100, gold: 50000, fail: 0.2, lose: 50 },
];
export const gemName = (color, tier) => `${GEM_TIERS[tier - 1].prefix}${GEMS[color].name}`;
/** 보석 옵션 (무기 / 투구 · 갑옷 · 망토), 단계별 값 */
const GEM_MODS = {
  ruby: { w: ['fire', [10, 22, 40]], a: ['hp', [40, 90, 160]] },
  amber: { w: ['atkPct', [3, 6, 10]], a: ['luck', [5, 10, 18]] },
  topaz: { w: ['lightning', [12, 26, 45]], a: ['drop', [3, 6, 10]] },
  emerald: { w: ['critDmg', [8, 15, 25]], a: ['dodge', [2, 4, 6]] },
  sapphire: { w: ['cold', [11, 24, 42]], a: ['def', [10, 22, 40]] },
  amethyst: { w: ['skillDmg', [5, 10, 16]], a: ['hpPct', [3, 6, 10]] },
};
export function gemMods(color, tier, slot) {
  const g = GEM_MODS[color];
  if (!g) return {};
  const [k, vals] = slot === 'weapon' ? g.w : g.a;
  return { [k]: vals[Math.max(1, Math.min(3, tier)) - 1] };
}
export const emptyGemStones = () => Object.fromEntries(GEM_ORDER.map((g) => [g, [0, 0, 0]]));

/* ── 룬워드 ─────────────────────────────── */

const W = ['weapon'];
const A = ['armor'];
const C = ['cape'];
const H = ['helmet'];
/**
 * 룬워드: 홈 수 = 룬 수인 일반 등급 장비에 룬을 순서대로 박으면 완성된다.
 * 옵션은 룬 자체 옵션에 더해진다. 요구 레벨 = 가장 높은 룬의 레벨.
 */
export const RUNEWORDS = [
  // 무기
  { id: 'dawn', name: '새벽', runes: 'AB', slots: W, mods: { atkPct: 12, fire: 8, aspd: 6 } },
  { id: 'gale', name: '칼바람', runes: 'BC', slots: W, mods: { cold: 12, lightning: 10, aspd: 8 } },
  { id: 'ember', name: '불씨', runes: 'AD', slots: W, mods: { atkPct: 15, fire: 15, crit: 2 } },
  { id: 'wanderer', name: '방랑자', runes: 'BAE', slots: W, mods: { atkPct: 14, gold: 15, xp: 5, move: 8 } },
  { id: 'hunter', name: '사냥꾼의 맹세', runes: 'DEF', slots: W, mods: { atkPct: 20, crit: 4, aspd: 10, onKill: 2 } },
  { id: 'chain', name: '번개 사슬', runes: 'CFI', slots: W, mods: { lightning: 40, skillDmg: 20, multicast: 4, aspd: 8 } },
  { id: 'bloodoath', name: '피의 서약', runes: 'GHE', slots: W, mods: { leech: 3, onKill: 4, atkPct: 18, critDmg: 20 } },
  { id: 'oakheart', name: '참나무 심장', runes: 'IJK', slots: W, mods: { skillDmg: 30, critDmg: 25, boss: 15, hpPct: 8 } },
  { id: 'silver', name: '은빛 화살', runes: 'FLK', slots: W, mods: { range: 12, aspd: 15, atkPct: 22, boss: 12 } },
  { id: 'stormeye', name: '폭풍의 눈', runes: 'MLC', slots: W, mods: { multicast: 8, cdr: 8, lightning: 60, skillDmg: 25 } },
  { id: 'frostcrown', name: '서리 군주', runes: 'HIJK', slots: W, mods: { atkPct: 30, crit: 6, critDmg: 35, onKill: 4, gold: 20 } },
  { id: 'dragonbreath', name: '용의 숨결', runes: 'NOF', slots: W, mods: { fire: 120, atkPct: 30, aspd: 12, boss: 20 } },
  { id: 'frozentime', name: '얼어붙은 시간', runes: 'PMQ', slots: W, mods: { cold: 130, cdr: 10, multicast: 8, atkPct: 25 } },
  { id: 'nameless', name: '이름 없는 칼날', runes: 'NQRS', slots: W, mods: { atk: 60, atkPct: 45, aspd: 20, crit: 8, critDmg: 40 } },
  { id: 'thunderhammer', name: '천둥 망치', runes: 'RVS', slots: W, mods: { lightning: 150, aspd: 18, crit: 6, boss: 30 } },
  { id: 'dusksong', name: '황혼의 노래', runes: 'SUT', slots: W, mods: { skillDmg: 55, critDmg: 50, crit: 7, multicast: 6 } },
  { id: 'kingsfall', name: '왕의 몰락', runes: 'WTQ', slots: W, mods: { boss: 60, atkPct: 40, critDmg: 45, leech: 3 } },
  { id: 'abyss', name: '심연', runes: 'VXU', slots: W, mods: { lightning: 200, multicast: 12, skillDmg: 60, cdr: 12 } },
  { id: 'eternalflame', name: '영원의 불꽃', runes: 'YOZW', slots: W, mods: { fire: 250, atkPct: 60, atk: 80, boss: 50, aspd: 20 } },
  // 무기 홈 6개 (낮은 단계 · 높은 단계)
  { id: 'dawnbanner', name: '여명의 군기', runes: 'ADGBHE', slots: W, mods: { atkPct: 35, fire: 25, cold: 20, aspd: 14, crit: 5, onKill: 3 } },
  { id: 'doomsday', name: '종말의 날', runes: 'ZYXWVU', slots: W, mods: { atk: 120, atkPct: 100, skillDmg: 90, multicast: 18, critDmg: 90, boss: 60 } },
  { id: 'laststar', name: '최후의 별', runes: 'ZXYV', slots: W, mods: { atkPct: 75, skillDmg: 75, multicast: 15, crit: 10, critDmg: 70, cdr: 15 } },
  // 무기 추가 (홈 4 · 5 · 6, 저 · 중 · 고)
  { id: 'ironvow', name: '강철 맹세', runes: 'BCADE', slots: W, mods: { atkPct: 22, aspd: 10, crit: 3, fire: 10, onKill: 2 } },
  { id: 'moonblade', name: '달빛 칼날', runes: 'IKJML', slots: W, mods: { atkPct: 40, critDmg: 35, skillDmg: 30, cold: 50, aspd: 12 } },
  { id: 'starfall', name: '별똥비', runes: 'VWXYU', slots: W, mods: { atk: 100, atkPct: 85, lightning: 220, multicast: 15, critDmg: 75, boss: 50 } },
  { id: 'ashcrown', name: '잿빛 왕관', runes: 'LMNO', slots: W, mods: { fire: 110, atkPct: 38, crit: 6, boss: 20 } },
  { id: 'warbanner', name: '전쟁 깃발', runes: 'KLMNOP', slots: W, mods: { atk: 70, atkPct: 60, aspd: 18, crit: 8, critDmg: 50, onKill: 4 } },
  // 갑옷
  { id: 'ward', name: '수호', runes: 'AB', slots: A, mods: { def: 20, hpPct: 10, regen: 0.5 } },
  { id: 'breeze', name: '바람결', runes: 'CG', slots: A, mods: { dodge: 5, move: 10, luck: 10, defPct: 8 } },
  { id: 'calm', name: '평온', runes: 'DE', slots: A, mods: { hpPct: 12, regen: 1, defPct: 8 } },
  { id: 'shieldwall', name: '방패벽', runes: 'BFH', slots: A, mods: { defPct: 25, hp: 150, dodge: 4, onKill: 2 } },
  { id: 'sage', name: '현자의 옷', runes: 'IJL', slots: A, mods: { cdr: 8, skillDmg: 15, xp: 8, hpPct: 10 } },
  { id: 'phoenix', name: '불사조 깃', runes: 'AEGH', slots: A, mods: { hpPct: 20, leech: 2, regen: 1.5, fire: 20, onKill: 3 } },
  { id: 'giantblood', name: '거인의 피', runes: 'NPF', slots: A, mods: { hp: 600, hpPct: 25, defPct: 20, regen: 1.5 } },
  { id: 'shadow', name: '그림자 장막', runes: 'QRH', slots: A, mods: { dodge: 12, aspd: 12, atkPct: 15, move: 12 } },
  { id: 'luckystar', name: '행운의 별', runes: 'MKIS', slots: A, mods: { drop: 25, gold: 40, luckPct: 20, crit: 4 } },
  { id: 'fortress', name: '철벽 요새', runes: 'OVP', slots: A, mods: { def: 250, defPct: 45, hpPct: 25, dodge: 6 } },
  { id: 'soulmail', name: '영혼 갑주', runes: 'UWT', slots: A, mods: { skillDmg: 35, boss: 25, cdr: 10, hpPct: 20 } },
  { id: 'heaven', name: '천상의 갑옷', runes: 'XYZ', slots: A, mods: { hpPct: 40, defPct: 40, atkPct: 25, multicast: 6, leech: 3 } },
  { id: 'dragonscale', name: '용비늘', runes: 'NSVY', slots: A, mods: { def: 300, hp: 900, crit: 6, critDmg: 40, boss: 30 } },
  { id: 'timemail', name: '시간의 갑주', runes: 'LUXZ', slots: A, mods: { cdr: 18, multicast: 10, skillDmg: 50, aspd: 15, xp: 12 } },
  // 갑옷 홈 6개 (낮은 단계 · 높은 단계)
  { id: 'pioneer', name: '개척자의 갑옷', runes: 'BAEDGH', slots: A, mods: { hpPct: 30, defPct: 30, def: 60, regen: 2, dodge: 6, move: 10 } },
  { id: 'twilightgods', name: '신들의 황혼', runes: 'ZYXVWP', slots: A, mods: { hpPct: 55, defPct: 55, def: 400, atkPct: 35, multicast: 8, leech: 4, cdr: 12 } },
  // 갑옷 추가 (홈 4 · 5 · 6, 저 · 중 · 고)
  { id: 'leathercoat', name: '가죽 외투', runes: 'CBDEF', slots: A, mods: { hpPct: 18, defPct: 18, def: 40, regen: 1, dodge: 4 } },
  { id: 'knightplate', name: '기사 판금', runes: 'MNLOP', slots: A, mods: { hp: 700, hpPct: 30, defPct: 35, def: 180, onKill: 3 } },
  { id: 'eclipse', name: '일식의 갑주', runes: 'WVXUY', slots: A, mods: { hpPct: 50, defPct: 50, def: 350, skillDmg: 40, cdr: 12, leech: 3 } },
  { id: 'bastion', name: '보루', runes: 'OMPN', slots: A, mods: { def: 200, defPct: 35, hpPct: 22, regen: 1.5 } },
  { id: 'oathguard', name: '서약의 수호', runes: 'JLKNMO', slots: A, mods: { hpPct: 38, defPct: 38, def: 200, dodge: 8, regen: 2, cdr: 6 } },
  // 투구 홈 4개 (낮은 단계 · 높은 단계)
  { id: 'watcheye', name: '파수꾼의 눈', runes: 'CEGH', slots: H, mods: { luck: 12, xp: 8, hpPct: 10, dodge: 4, cdr: 4 } },
  { id: 'crownless', name: '왕관 없는 왕', runes: 'WXYZ', slots: H, mods: { boss: 35, crit: 8, critDmg: 50, cdr: 12, xp: 15 } },
  { id: 'leafband', name: '잎사귀 띠', runes: 'BD', slots: H, mods: { hpPct: 6, xp: 5, luck: 6 } },
  { id: 'ironhelm', name: '무쇠 투구', runes: 'NO', slots: H, mods: { def: 120, hpPct: 15, crit: 3 } },
  { id: 'halo', name: '후광', runes: 'XW', slots: H, mods: { hpPct: 25, cdr: 10, skillDmg: 30, xp: 10 } },
  { id: 'brightmind', name: '총명', runes: 'ACE', slots: H, mods: { xp: 8, cdr: 3, hpPct: 8, luck: 8 } },
  { id: 'wolfhelm', name: '늑대 투구', runes: 'MPO', slots: H, mods: { crit: 5, critDmg: 30, hpPct: 18, dodge: 6 } },
  { id: 'stormcrown', name: '폭풍관', runes: 'UVW', slots: H, mods: { lightning: 120, multicast: 8, cdr: 10, boss: 25 } },
  { id: 'farsight', name: '천리안', runes: 'KMNL', slots: H, mods: { luckPct: 15, drop: 15, crit: 5, xp: 10, cdr: 6 } },
  // 망토
  { id: 'traveler', name: '여행자', runes: 'AC', slots: C, mods: { move: 10, luck: 8, gold: 10 } },
  { id: 'shade', name: '그늘', runes: 'BG', slots: C, mods: { dodge: 6, hp: 60 } },
  { id: 'windwing', name: '바람의 날개', runes: 'FH', slots: C, mods: { aspd: 8, move: 12, dodge: 4 } },
  { id: 'scholar', name: '학자', runes: 'IJ', slots: C, mods: { xp: 10, skillDmg: 12, cdr: 4 } },
  { id: 'goldhand', name: '황금 손', runes: 'KM', slots: C, mods: { gold: 35, drop: 15, luckPct: 10 } },
  { id: 'unbowed', name: '불굴', runes: 'NP', slots: C, mods: { hpPct: 18, defPct: 15, regen: 1 } },
  { id: 'huntking', name: '사냥의 왕', runes: 'QS', slots: C, mods: { atkPct: 20, crit: 5, boss: 15 } },
  { id: 'starlight', name: '별빛', runes: 'TU', slots: C, mods: { skillDmg: 30, multicast: 6, critDmg: 25 } },
  { id: 'sovereign', name: '군주', runes: 'WX', slots: C, mods: { boss: 40, atkPct: 25, leech: 2 } },
  { id: 'sky', name: '창공', runes: 'YZ', slots: C, mods: { atkPct: 35, skillDmg: 35, multicast: 8, cdr: 8 } },
  // 망토 홈 4개 (낮은 단계 · 높은 단계)
  { id: 'pilgrim', name: '순례자의 망토', runes: 'ACGH', slots: C, mods: { move: 15, dodge: 6, luck: 12, gold: 20, hpPct: 8 } },
  { id: 'galaxy', name: '은하', runes: 'TUYZ', slots: C, mods: { atkPct: 45, skillDmg: 45, multicast: 10, cdr: 12, critDmg: 40 } },
  { id: 'mossveil', name: '이끼 망토', runes: 'BDF', slots: C, mods: { dodge: 5, move: 10, hp: 80, regen: 0.5 } },
  { id: 'nightcloak', name: '밤의 장막', runes: 'LNO', slots: C, mods: { dodge: 10, aspd: 10, atkPct: 18, crit: 4 } },
  { id: 'aurora', name: '오로라', runes: 'VWX', slots: C, mods: { atkPct: 35, skillDmg: 40, multicast: 9, boss: 30 } },
  { id: 'merchant', name: '상인의 망토', runes: 'JLMO', slots: C, mods: { gold: 40, drop: 20, luckPct: 15, move: 12 } },
];
const RW_BY_ID = new Map(RUNEWORDS.map((r) => [r.id, r]));
export const runewordById = (id) => RW_BY_ID.get(id) || null;
/** 룬워드 요구 레벨 = 가장 높은 룬의 레벨 */
export const runewordLevel = (rw) => Math.max(...rw.runes.split('').map((id) => RUNES[id].lv));

/** 박힌 룬 순서로 맞는 룬워드 (일반 등급 · 홈이 꽉 찼을 때만) */
export function matchRuneword(item) {
  const so = socketsOf(item);
  if (item.rarity !== 'common' || !so.length || so.some((x) => !x || x.t !== 'rune')) return null;
  const seq = so.map((x) => x.id).join('');
  return RUNEWORDS.find((r) => r.runes === seq && r.slots.includes(item.slot)) || null;
}

/** 이 장비(부위 · 홈 수 · 일반 등급)로 만들 수 있는 룬워드 */
export function runewordsFor(item) {
  if (!item || item.rarity !== 'common') return [];
  const n = socketsOf(item).length;
  return RUNEWORDS.filter((r) => r.slots.includes(item.slot) && (!n || r.runes.length === n));
}

/* ── 옵션 합 ─────────────────────────────── */

/** 홈 하나의 옵션 */
export function socketContentMods(x, slot) {
  if (!x) return {};
  if (x.t === 'rune') return { ...(slot === 'weapon' ? RUNES[x.id].w : RUNES[x.id].a) };
  if (x.t === 'gem') return gemMods(x.color, x.tier, slot);
  return {};
}

/** 장비 홈(룬 · 보석) + 룬워드 옵션 합 {k: v} */
export function socketMods(item) {
  const so = socketsOf(item);
  if (!so.length) return {};
  const lists = so.map((x) => socketContentMods(x, item.slot));
  const rw = item.rw ? runewordById(item.rw) : null;
  if (rw) lists.push(rw.mods);
  return sumMods(...lists);
}

/** 홈 내용 글자 */
export function socketLabel(x) {
  if (!x) return '빈 홈';
  if (x.t === 'rune') return RUNES[x.id].name;
  if (x.t === 'gem') return gemName(x.color, x.tier);
  return '?';
}
