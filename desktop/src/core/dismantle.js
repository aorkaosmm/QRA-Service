// 장비 분해: 필요 없는 장비를 보석 조각으로 바꾼다. (강화 · 돌파 · 각성 · 보석 합성에 쓰는 그 조각)
// 수량은 등급 · 레벨로만 정해져서, 분해하기 전에 받을 것을 정확히 보여 줄 수 있다.
import { GEM_ORDER, RARITIES, RARITY_ORDER } from './constants.js';
import { classWeapon } from './jobs.js';
import { itemScore, weaponTypeOf } from './items.js';
import { enhOf } from './forge.js';
import { socketFilled } from './sockets.js';

/** 등급별 기본 조각 수 (Lv100 이면 두 배) */
export const DISMANTLE_GEMS = { common: 1, uncommon: 2, rare: 5, epic: 15, legendary: 50 };
/** 부위별로 나오는 보석 두 가지 (앞의 것이 강화 보석이고, 홀수면 하나 더) */
export const DISMANTLE_COLORS = { weapon: ['ruby', 'amber'], helmet: ['topaz', 'amethyst'], armor: ['emerald', 'amber'], cape: ['sapphire', 'amethyst'] };

/** 이 장비를 분해하면 나오는 보석 조각 { 색: 개수 } */
export function dismantleYield(item) {
  const n = Math.max(1, Math.round(DISMANTLE_GEMS[item.rarity] * (1 + Math.max(1, item.level || 1) / 100)));
  const [a, b] = DISMANTLE_COLORS[item.slot];
  const out = { [a]: Math.ceil(n / 2) };
  if (n > 1) out[b] = Math.floor(n / 2);
  return out;
}

export function dismantleTotal(items) {
  const sum = {};
  for (const it of items) for (const [g, n] of Object.entries(dismantleYield(it))) sum[g] = (sum[g] || 0) + n;
  return Object.fromEntries(GEM_ORDER.filter((g) => sum[g]).map((g) => [g, sum[g]]));
}

/** 공들인 장비인가: 강화 · 돌파 · 각성 · 잠재능력 · 박힌 룬/보석 (한꺼번에 분해할 때는 뺀다) */
export function isInvested(item) {
  const e = enhOf(item);
  return Boolean(e.lv || e.breaks || e.awaken || item.pot || item.potNext || item.rw || socketFilled(item));
}

/** 지금 직업이 쓸 수 있고, 장착 중인 것보다 좋은 장비인가 */
function isUpgrade(state, item) {
  const need = classWeapon(state.job ? state.job.path : []);
  if (item.slot === 'weapon' && need && weaponTypeOf(item) !== need) return false;
  const cur = state.inventory.find((x) => x.id === state.hero.equipment[item.slot]);
  return !cur || itemScore(item) > itemScore(cur);
}

/**
 * 한꺼번에 분해할 장비를 등급별로 고른다. 장착 중 · 잠금 · 공들인 장비는 늘 빼고, keepBetter 면 지금 것보다 좋은 장비도 뺀다.
 * @returns {{ [rarity]: object[] }}
 */
export function dismantleGroups(state, { keepBetter = true } = {}) {
  const equipped = new Set(Object.values(state.hero.equipment).filter(Boolean));
  const out = Object.fromEntries(RARITY_ORDER.map((r) => [r, []]));
  for (const it of state.inventory) {
    if (!RARITIES[it.rarity] || equipped.has(it.id) || it.locked || isInvested(it)) continue;
    if (keepBetter && isUpgrade(state, it)) continue;
    out[it.rarity].push(it);
  }
  return out;
}
