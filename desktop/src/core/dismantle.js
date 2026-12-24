// 장비 분해: 장비 → 장비 조각(등급 · 레벨 단계별) + 그 장비에 쓴 보석(강화 · 돌파 · 각성에 낸 보석 조각, 홈에 박은 보석).
// 받을 것이 정해져 있어서 분해하기 전에 정확히 보여 줄 수 있다.
import { GEM_ORDER, RARITIES, RARITY_ORDER } from './constants.js';
import { classWeapon } from './jobs.js';
import { itemScore, weaponTypeOf } from './items.js';
import { enhOf, spentGems } from './forge.js';
import { socketFilled, socketsOf } from './sockets.js';
import { SHARD_BANDS, SHARD_YIELD, SHARD_YIELD_CRAFTED, bandOf } from './craft.js';

/**
 * 장비들을 분해하면 받는 것
 * @returns {{ shards: [{ rarity, band, n }], gems: { 색: 조각 수 }, stones: [{ color, tier, n }] }}
 */
export function dismantleTotal(items) {
  const sh = {};
  const gems = {};
  const st = {};
  for (const it of items) {
    const k = `${it.rarity}|${bandOf(it.level).n}`;
    sh[k] = (sh[k] || 0) + (it.craft ? SHARD_YIELD_CRAFTED : SHARD_YIELD);
    for (const [g, n] of Object.entries(spentGems(it))) gems[g] = (gems[g] || 0) + n;
    for (const x of socketsOf(it)) if (x && x.t === 'gem') st[`${x.color}|${x.tier}`] = (st[`${x.color}|${x.tier}`] || 0) + 1;
  }
  return {
    shards: RARITY_ORDER.flatMap((r) => SHARD_BANDS.filter((b) => sh[`${r}|${b.n}`]).map((b) => ({ rarity: r, band: b.n, n: sh[`${r}|${b.n}`] }))),
    gems: Object.fromEntries(GEM_ORDER.filter((g) => gems[g]).map((g) => [g, gems[g]])),
    stones: Object.entries(st).map(([k, n]) => ({ color: k.split('|')[0], tier: Number(k.split('|')[1]), n })),
  };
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
