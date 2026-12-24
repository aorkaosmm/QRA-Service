// 장비 성장: 강화(+15, 돌파마다 +5 → 최대 +30) · 돌파 · 각성 · 잠재능력(큐브)
// 장비 객체에 enh = { lv, fails, breaks, awaken }, pot = { grade, lines }, potNext(검은 큐브 결과 대기)를 붙인다.

import { RARITIES, GEM_ORDER } from './constants.js';
import { socketMods } from './sockets.js';

export const ENHANCE = {
  baseMax: 15,
  breakStep: 5,
  maxBreaks: 3,
  /** +10부터 실패하면 이 확률로 한 단계 내려간다 */
  dropFrom: 10,
  dropChance: 0.5,
  /** 장인의 기운: 실패할 때마다 다음 확률 +5%p (성공하면 초기화) */
  pityStep: 0.05,
};

/** 현재 +n → +n+1 성공 확률 */
const RATES = [
  1, 0.95, 0.9, 0.85, 0.8, 0.75, 0.7, 0.65, 0.6, 0.55,
  0.5, 0.45, 0.4, 0.35, 0.3,
  0.3, 0.275, 0.25, 0.225, 0.2,
  0.2, 0.18, 0.16, 0.14, 0.12,
  0.12, 0.105, 0.09, 0.08, 0.07,
];

/** 등급별 비용 배율 */
const RARITY_COST = { common: 0.6, uncommon: 0.8, rare: 1, epic: 1.6, legendary: 2.5 };
/** 부위별 강화 보석 (+10부터) */
export const SLOT_GEM = { weapon: 'ruby', helmet: 'topaz', armor: 'emerald', cape: 'sapphire' };

export const enhOf = (item) => ({ lv: 0, fails: 0, breaks: 0, awaken: 0, ...(item && item.enh) });
export const enhanceCap = (item) => ENHANCE.baseMax + ENHANCE.breakStep * enhOf(item).breaks;

/** 강화 단계별 기본 능력치 보너스(비율): 1~10 +4%, 11~15 +6%, 16~20 +8%, 21~25 +10%, 26~30 +12% */
export function enhanceBonus(lv) {
  let b = 0;
  for (let i = 1; i <= lv; i++) b += i <= 10 ? 0.04 : i <= 15 ? 0.06 : i <= 20 ? 0.08 : i <= 25 ? 0.1 : 0.12;
  return b;
}

export function enhanceRate(item) {
  const e = enhOf(item);
  return Math.min(1, (RATES[e.lv] ?? 0.05) + e.fails * ENHANCE.pityStep);
}

export function enhanceCost(item) {
  const e = enhOf(item);
  const gold = Math.round((20 + item.level * 3) * (1 + e.lv * 0.6) * RARITY_COST[item.rarity]);
  const gems = e.lv >= 10 ? { [SLOT_GEM[item.slot]]: (e.lv - 9) * 2 } : {};
  return { gold, gems };
}

/**
 * 이 장비의 강화 · 돌파 · 각성에 낸 보석 조각 { 색: 개수 }. 낼 때마다 it.spent 에 적는다.
 * 적기 전에 키운 장비는 지금 단계까지 드는 최소 비용으로 계산한다 (실패에 쓴 것은 알 수 없다)
 */
export function spentGems(item) {
  const e = enhOf(item);
  const out = {};
  const add = (g, n) => { if (n > 0) out[g] = (out[g] || 0) + n; };
  for (let lv = 10; lv < e.lv; lv++) add(SLOT_GEM[item.slot], (lv - 9) * 2);
  for (const g of GEM_ORDER) {
    for (let b = 0; b < e.breaks; b++) add(g, 10 * (b + 1));
    for (let a = 0; a < e.awaken; a++) add(g, 30 * (a + 1));
  }
  for (const g of GEM_ORDER) if (item.spent && item.spent[g] > (out[g] || 0)) out[g] = item.spent[g];
  return out;
}

/* ── 돌파 ─────────────────────────────── */

export function breakCost(item) {
  const b = enhOf(item).breaks;
  const each = 10 * (b + 1);
  return {
    gold: Math.round(1000 * (b + 1) * RARITY_COST[item.rarity]),
    gems: Object.fromEntries(GEM_ORDER.map((g) => [g, each])),
  };
}

/** 돌파 재료: 같은 부위, 같거나 높은 등급의 다른 장비 (장착·잠금 제외) */
export function canBeMaterial(target, m, equippedIds) {
  return m.id !== target.id && m.slot === target.slot && !m.locked && !equippedIds.has(m.id)
    && RARITIES[m.rarity].rank >= RARITIES[target.rarity].rank;
}

/* ── 각성 ─────────────────────────────── */

export const AWAKEN_MAX = 3;
export const canAwakenRarity = (item) => item.rarity === 'epic' || item.rarity === 'legendary';

export function awakenCost(item) {
  const a = enhOf(item).awaken;
  const each = 30 * (a + 1);
  return {
    gold: Math.round(5000 * (a + 1) * RARITY_COST[item.rarity]),
    gems: Object.fromEntries(GEM_ORDER.map((g) => [g, each])),
  };
}

/* ── 잠재능력 ─────────────────────────────── */

export const POT_GRADES = {
  rare: { key: 'rare', label: '고급', rank: 0, color: '#4aa8ff', mult: 1 },
  epic: { key: 'epic', label: '희귀', rank: 1, color: '#b46cff', mult: 2 },
  unique: { key: 'unique', label: '영웅', rank: 2, color: '#ffc83a', mult: 3 },
  legendary: { key: 'legendary', label: '전설', rank: 3, color: '#6fdc8c', mult: 4 },
};
export const POT_ORDER = ['rare', 'epic', 'unique', 'legendary'];

/** 옵션 종류: pct = 퍼센트(능력치 비율), flat = 고정 수치(아이템 레벨 비례) */
export const POT_OPTIONS = {
  atkPct: { label: '공격력', unit: '%', base: 3 },
  defPct: { label: '방어력', unit: '%', base: 3 },
  hpPct: { label: '최대 체력', unit: '%', base: 3 },
  luckPct: { label: '행운', unit: '%', base: 4 },
  atk: { label: '공격력', unit: '', flat: 1 },
  def: { label: '방어력', unit: '', flat: 0.8 },
  hp: { label: '최대 체력', unit: '', flat: 4 },
  luck: { label: '행운', unit: '', flat: 0.8 },
  crit: { label: '치명타 확률', unit: '%', base: 1 },
  drop: { label: '장비 드롭률', unit: '%', base: 1 },
  gold: { label: '골드 획득', unit: '%', base: 2 },
  boss: { label: '보스 피해', unit: '%', base: 4 },
};
/** 부위별로 잘 나오는 옵션 (가중치) */
const SLOT_POOL = {
  weapon: { atkPct: 5, atk: 4, crit: 3, boss: 3, luckPct: 1, drop: 1 },
  helmet: { defPct: 3, hpPct: 3, def: 2, hp: 2, luckPct: 2, drop: 2, gold: 1 },
  armor: { defPct: 4, hpPct: 4, def: 3, hp: 3, boss: 1 },
  cape: { luckPct: 4, luck: 3, crit: 2, drop: 3, gold: 3, atkPct: 1 },
};

/** 잠재능력 한 줄의 수치 (등급 배율, 고정 수치는 장비 레벨 비례) */
export function potLineValue(key, grade, item) {
  const o = POT_OPTIONS[key];
  const m = POT_GRADES[grade].mult;
  if (o.flat) return Math.max(1, Math.round((2 + item.level * 0.3) * o.flat * m));
  return o.base * m;
}

/** 잠재능력 줄 수: 기본 3줄, 2단계 각성부터 4줄 */
export const potLineCount = (item) => (enhOf(item).awaken >= 2 ? 4 : 3);

export function rollPotLines(rng, item, grade) {
  const lines = [];
  const lower = POT_ORDER[Math.max(0, POT_GRADES[grade].rank - 1)];
  for (let i = 0; i < potLineCount(item); i++) {
    // 첫 줄은 항상 지금 등급, 나머지는 25% 확률로 한 단계 아래 수치
    const g = i === 0 || rng.next() >= 0.25 ? grade : lower;
    const key = rng.weighted(SLOT_POOL[item.slot]);
    lines.push({ k: key, v: potLineValue(key, g, item), g });
  }
  return lines;
}

/** 잠재능력 개방: 등급은 장비 등급에 따라 */
export function potUnlockCost(item) {
  return { gold: Math.round(500 * RARITY_COST[item.rarity]), gems: {} };
}
export function rollUnlockGrade(rng, item) {
  if (item.rarity === 'legendary') return rng.chance(0.1) ? 'unique' : 'epic';
  if (item.rarity === 'epic') return rng.chance(0.2) ? 'epic' : 'rare';
  return 'rare';
}

/** 큐브: 빨간 큐브(골드) · 검은 큐브(골드+보석, 결과를 보고 고름, 등급 상승 확률 높음) */
export const CUBES = {
  red: { key: 'red', label: '빨간 큐브', up: { rare: 0.06, epic: 0.018, unique: 0.003 }, choose: false },
  black: { key: 'black', label: '검은 큐브', up: { rare: 0.15, epic: 0.035, unique: 0.012 }, choose: true },
};

export function cubeCost(item, kind) {
  const gold = Math.round(200 * (1 + item.level / 20) * RARITY_COST[item.rarity]);
  if (kind === 'black') return { gold: gold * 2, gems: Object.fromEntries(GEM_ORDER.map((g) => [g, 5])) };
  return { gold, gems: {} };
}

export function rollCube(rng, item, kind) {
  const cube = CUBES[kind];
  let grade = item.pot.grade;
  const up = cube.up[grade];
  if (up && rng.chance(up)) grade = POT_ORDER[POT_GRADES[grade].rank + 1];
  return { grade, lines: rollPotLines(rng, item, grade) };
}

/* ── 능력치 ─────────────────────────────── */

/** 강화·돌파·각성·잠재(고정 수치)를 반영한 장비 능력치 */
export function effectiveStats(item) {
  const e = enhOf(item);
  const mult = 1 + enhanceBonus(e.lv) + 0.1 * e.breaks + 0.15 * e.awaken;
  const out = {
    atk: Math.round((item.atk || 0) * mult),
    def: Math.round((item.def || 0) * mult),
    hp: Math.round((item.hp || 0) * mult),
    luck: Math.round((item.luck || 0) * mult),
  };
  for (const l of (item.pot && item.pot.lines) || []) if (l.k in out) out[l.k] += l.v;
  // 홈(룬 · 보석 · 룬워드)의 고정 능력치는 강화 배율 없이 더한다
  if (item.sockets) {
    const sm = socketMods(item);
    for (const k of Object.keys(out)) if (sm[k]) out[k] += Math.round(sm[k]);
  }
  return out;
}

/** 장착 장비 잠재능력 퍼센트 옵션 합 */
export function potPercents(items) {
  const out = { atkPct: 0, defPct: 0, hpPct: 0, luckPct: 0, crit: 0, drop: 0, gold: 0, boss: 0 };
  for (const it of items) {
    if (!it || !it.pot) continue;
    for (const l of it.pot.lines) if (l.k in out) out[l.k] += l.v;
  }
  return out;
}

export function potLineText(l) {
  const o = POT_OPTIONS[l.k];
  return `${o.label} +${l.v}${o.unit}`;
}

/** 장비 이름 앞 강화 표시 */
export function enhLabel(item) {
  const e = enhOf(item);
  return e.lv ? `+${e.lv} ` : '';
}

/** 시세·판매가 배율 */
export function growthValueMult(item) {
  const e = enhOf(item);
  const pot = item.pot ? [1.2, 1.5, 2.2, 3.5][POT_GRADES[item.pot.grade].rank] : 1;
  return (1 + e.lv * 0.12 + e.breaks * 0.6 + e.awaken) * pot;
}
