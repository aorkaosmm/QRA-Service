// 장비 조각 · 제작 전용 장비.
// 장비를 분해하면 그 장비의 등급 · 레벨 단계에 맞는 장비 조각이 나오고, 같은 단계의 조각으로 제작 전용 장비를 만든다.
// 제작 장비: 바탕 능력치는 드롭 장비보다 낮지만 옵션 티어의 폭이 넓다 → 대개 조금 약하고, 가끔 드롭 장비를 넘는다.
import { RARITY_ORDER } from './constants.js';

/** 레벨 단계 (사냥터 두 단계가 한 묶음): 이름 · 레벨 구간 */
export const SHARD_BANDS = [
  { n: 1, label: '1단계', lo: 1, hi: 19, maker: '견습공' },
  { n: 2, label: '2단계', lo: 20, hi: 39, maker: '숙련공' },
  { n: 3, label: '3단계', lo: 40, hi: 59, maker: '장인' },
  { n: 4, label: '4단계', lo: 60, hi: 79, maker: '명장' },
  { n: 5, label: '5단계', lo: 80, hi: 100, maker: '거장' },
];
export const bandOf = (level) => SHARD_BANDS.findLast((b) => (Number(level) || 1) >= b.lo) || SHARD_BANDS[0];
export const bandByN = (n) => SHARD_BANDS.find((b) => b.n === Number(n)) || null;

/** 장비 1개를 분해하면 나오는 조각 수 (제작 장비는 하나만: 만들고 분해하기를 되풀이해도 늘지 않게) */
export const SHARD_YIELD = 2;
export const SHARD_YIELD_CRAFTED = 1;

/** 제작 전용 장비 이름 */
export const CRAFT_NOUNS = { sword: '단조검', bow: '합성궁', gun: '수제총', staff: '세공 지팡이', helmet: '단조 투구', armor: '맞춤 갑옷', cape: '직조 망토' };
/** 만드는 데 드는 조각 · 골드 (골드는 만들 장비 레벨이 높을수록 많다) */
const CRAFT_SHARDS = { common: 10, uncommon: 10, rare: 12, epic: 12, legendary: 15 };
const CRAFT_GOLD = { common: 100, uncommon: 250, rare: 600, epic: 3000, legendary: 12000 };
export const craftCost = (rarity, level) => ({ shards: CRAFT_SHARDS[rarity], gold: Math.round((CRAFT_GOLD[rarity] * (1 + level / 50)) / 10) * 10 });

/** 조각 합치기: 같은 단계의 아래 등급 조각 → 한 등급 위 조각 1개 */
export const SHARD_MERGE = { common: 5, uncommon: 5, rare: 10, epic: 10 };
export const nextShard = (rarity) => (SHARD_MERGE[rarity] ? RARITY_ORDER[RARITY_ORDER.indexOf(rarity) + 1] : null);

/** 제작 장비의 바탕 능력치 배율 */
export const CRAFT_BASE_MULT = 0.9;
/** 옵션 하나의 운: 낮은 티어 · 보통(드롭과 같음) · 지금 레벨에서 가장 높은 티어 */
export const CRAFT_LUCK = { low: 0.45, normal: 0.35, best: 0.2 };
/** 걸작: 가끔 옵션 대부분이 가장 높은 티어로, 수치도 높게 붙는다 */
export const CRAFT_MASTER = 0.15;
export const CRAFT_MASTER_LUCK = { low: 0, normal: 0.2, best: 0.8 };
export const CRAFT_LOW_ILVL = 12;

export const emptyShards = () => Object.fromEntries(RARITY_ORDER.map((r) => [r, SHARD_BANDS.map(() => 0)]));
export function cleanShards(raw) {
  const out = emptyShards();
  for (const r of RARITY_ORDER) for (let i = 0; i < SHARD_BANDS.length; i++) {
    const n = Math.floor(Number(raw && raw[r] && raw[r][i]) || 0);
    if (n > 0) out[r][i] = Math.min(n, 9999999);
  }
  return out;
}
