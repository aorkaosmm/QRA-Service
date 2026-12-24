// 장비 생성: 등급 추첨(천장 포함) → 숨은 아이템 레벨 → 바탕(기본 아이템) → 등급별 옵션(접두 · 접미 티어) 또는 유니크 · 세트.
//  일반 = 옵션 없음, 희귀 = 옵션 1~2개, 영웅 = 옵션 3~6개(무작위 이름), 전설 = 유니크(75%) · 세트(25%)
//  아이템 레벨(it.ilvl, 화면에는 안 보임) = 떨어진 레벨 + 등급 · 얻은 곳 보너스 + 흔들림 → 바탕과 옵션 티어를 정한다
// 장비의 공격력 · 방어력 · 체력 · 행운(atk/def/hp/luck)에는 고정 수치 옵션과 '이 장비' 퍼센트 옵션이 이미 들어 있다.
// 나머지 옵션(치명타 · 공격 속도 · 스킬 피해 …)은 장착하면 용사 능력치에 더해진다 (progression.heroStats).

import { RARITIES, RARITY_ORDER, SLOT_ORDER, PITY, RAID_GEAR_MULT } from './constants.js';
import { newId } from './rng.js';
import { WEAPON_TYPES } from './jobs.js';
import { effectiveStats, growthValueMult } from './forge.js';
import { MOD_DEFS, modText, sumMods } from './mods.js';
import { socketMods } from './sockets.js';
import { CRAFT_BASE_MULT, CRAFT_LOW_ILVL, CRAFT_LUCK, CRAFT_MASTER, CRAFT_MASTER_LUCK, CRAFT_NOUNS, bandOf } from './craft.js';
import {
  AFFIXES, BASES, RARE_NAME_A, RARE_NAME_B, catOf, itemPower, roundVal, baseById, basesFor, uniqueById, uniquesFor,
  SETS, setById, RAID_SETS, RAID_PIECE_NAMES, jobWeaponOf, KEY_RANGE, themeById, tierOdds, rollItemLevel, itemLevelOf, ILVL_MAX, affixById,
} from './item-db.js';

/**
 * 등급별 바탕 능력치 배율. 등급의 힘은 바탕보다 옵션에서 나온다 (패스 오브 엑자일 2처럼):
 * 바탕은 조금만 오르고, 희귀 1~2줄 · 영웅 3~6줄 옵션이 나머지를 채운다
 */
export const RARITY_BASE = { common: 1.0, uncommon: 1.2, rare: 1.4, epic: 1.85, legendary: 2.9 };
/** 장비 자체 능력치에 녹아드는 옵션 (고정 수치 · 이 장비 퍼센트) */
const FOLDED = new Set(['atk', 'def', 'hp', 'luck', 'atkLocal', 'defLocal', 'hpLocal']);
export const isFoldedMod = (k) => FOLDED.has(k);

/** 무기 종류 (예전 무기는 모두 검) */
export function weaponTypeOf(item) {
  return item && item.slot === 'weapon' ? item.weaponType || 'sword' : null;
}
/** 장비 분류 (검 · 활 · 총 · 지팡이 · 투구 · 갑옷 · 망토) */
export const itemCat = (item) => catOf(item.slot, weaponTypeOf(item));

/** 천장 반영 등급 추첨. pity 객체를 갱신한다. */
export function rollRarity(rng, pity, weights) {
  const w = weights || Object.fromEntries(RARITY_ORDER.map((k) => [k, RARITIES[k].weight]));
  let rarity;
  if (pity.sinceLegendary + 1 >= PITY.legendary) {
    rarity = 'legendary';
  } else if (pity.sinceEpic + 1 >= PITY.epic) {
    rarity = rng.weighted({ epic: w.epic || RARITIES.epic.weight, legendary: w.legendary || RARITIES.legendary.weight });
  } else {
    rarity = rng.weighted(w);
  }
  const rank = RARITIES[rarity].rank;
  pity.sinceEpic = rank >= RARITIES.epic.rank ? 0 : pity.sinceEpic + 1;
  pity.sinceLegendary = rarity === 'legendary' ? 0 : pity.sinceLegendary + 1;
  return rarity;
}

/** 장비 힘(power) → 부위별 능력치. 무기 종류마다 조금씩 다르게: 활 = 행운↑, 총 = 공격↑, 지팡이 = 체력·행운 */
function statsFromPower(slot, rarity, power, wt) {
  const r = RARITIES[rarity] || RARITIES.common;
  const stats = { atk: 0, def: 0, hp: 0, luck: 0 };
  switch (slot) {
    case 'weapon':
      stats.atk = Math.round(power * ({ bow: 0.9, gun: 1.05, staff: 0.95 }[wt] || 1));
      stats.luck = Math.round(power * ({ bow: 0.3, gun: 0.15, staff: 0.2 }[wt] || 0)) + (r.rank >= RARITIES.epic.rank ? Math.round(power * 0.15) : 0);
      if (wt === 'staff') stats.hp = Math.round(power * 0.5);
      break;
    case 'helmet':
      stats.def = Math.max(1, Math.round(power * 0.5));
      stats.hp = Math.round(power * 2);
      break;
    case 'armor':
      stats.def = Math.max(1, Math.round(power * 0.8));
      stats.hp = Math.round(power * 3);
      break;
    case 'cape':
      stats.luck = Math.max(1, Math.round(power * 0.6));
      stats.atk = Math.round(power * 0.3);
      break;
    default:
      break;
  }
  return stats;
}

/** 이 레벨·등급 장비의 기준 능력치 (드롭 장비의 흔들림 없이 가운데 값) — 관리자 편집기 */
export function baseItemStats({ slot, rarity, level, weaponType = null }) {
  const rk = RARITIES[rarity] ? rarity : 'common';
  // 옵션까지 더한 평균 능력치 ≈ 등급 배율(RARITIES.mult) × 아이템 힘
  const power = Math.max(1, Math.round(itemPower(level) * RARITIES[rk].mult));
  const wt = slot === 'weapon' ? weaponType || 'sword' : null;
  return statsFromPower(slot, rk, power, wt);
}

export function makeItem({ slot, rarity, name, level = 1, atk = 0, def = 0, hp = 0, luck = 0, source = 'quest', now = Date.now(), weaponType = null }) {
  const it = {
    id: newId('it_'),
    slot,
    rarity,
    name,
    level,
    atk,
    def,
    hp,
    luck,
    locked: false,
    source,
    createdAt: now,
  };
  if (slot === 'weapon') it.weaponType = weaponType || 'sword';
  return it;
}

/* ── 바탕 · 옵션 ─────────────────────────────── */

/** 떨어진 레벨에 맞는 바탕: 요구 레벨이 장비 레벨 이하인 바탕 중 높은 쪽(최근 4종)에서 고른다 (숨은 아이템 레벨은 옵션 티어에만 쓴다) */
function pickBase(rng, cat, level) {
  const pool = basesFor(cat, level).sort((a, b) => b.req - a.req).slice(0, 4);
  return pool.length ? rng.pick(pool) : BASES.find((b) => b.cat === cat);
}

/** 바탕 → 장비 (능력치 · 기본 옵션) */
function baseItem(rng, base, L, rarity, { source, now, spread = 0.08 }) {
  const wt = base.slot === 'weapon' ? base.cat : null;
  const power = itemPower(L) * RARITY_BASE[rarity] * base.mat * rng.range(1 - spread, 1 + spread);
  const raw = statsFromPower(base.slot, rarity, power, wt);
  const st = {};
  for (const k of ['atk', 'def', 'hp', 'luck']) st[k] = raw[k] ? Math.max(1, Math.round(raw[k] * base.prof[k])) : 0;
  const it = makeItem({ slot: base.slot, rarity, name: base.name, level: L, ...st, source, now, weaponType: wt });
  it.base = base.id;
  it.mods = [{ k: base.implicit.k, v: base.implicit.v, a: 'i' }];
  return it;
}

const rollIn = (rng, k, lo, hi) => roundVal(k, lo + rng.next() * (hi - lo));

/** 아이템 레벨 ilvl 에서 티어 하나 뽑기 (tierOdds: 막 열린 티어는 드물고, 한 단계 아래가 가장 흔하다) */
export function rollTier(rng, ilvl) {
  const odds = tierOdds(ilvl);
  return Number(rng.weighted(Object.fromEntries(odds.map((w, i) => [i + 1, w]).filter(([, w]) => w > 0))));
}

/** 접두(p) · 접미(s) 옵션 하나: 아직 없는 묶음 중에서 고르고, 티어는 아이템 레벨로 */
function rollAffix(rng, cat, ilvl, kind, usedFams, craft = null) {
  const fams = new Map();
  for (const a of AFFIXES) {
    if (a.kind !== kind || a.req > ilvl || !a.cats.includes(cat) || usedFams.has(a.fam)) continue;
    if (!fams.has(a.fam)) fams.set(a.fam, new Map());
    fams.get(a.fam).set(a.tier, a);
  }
  if (!fams.size) return null;
  const famIds = [...fams.keys()];
  const fam = famIds[Math.floor(rng.next() * famIds.length)];
  const tiers = fams.get(fam);
  let tier;
  if (craft) {
    // 제작(craft = 운 표): 낮음 = 아이템 레벨을 낮춰 굴림 · 보통 = 드롭과 같음 · 최고 = 지금 열린 가장 높은 티어
    const luck = rng.weighted(craft);
    tier = luck === 'best' ? Math.min(...tiers.keys()) : rollTier(rng, luck === 'low' ? Math.max(1, ilvl - CRAFT_LOW_ILVL) : ilvl);
  } else tier = rollTier(rng, ilvl);
  const a = tiers.get(tier) || tiers.get(Math.max(...tiers.keys()));
  usedFams.add(fam);
  // 걸작은 티어 범위의 위쪽 절반에서
  const lo = craft === CRAFT_MASTER_LUCK ? (a.lo + a.hi) / 2 : a.lo;
  return { k: a.k, v: rollIn(rng, a.k, lo, a.hi), a: kind, t: a.tier, id: a.id, n: a.name };
}

/** 등급에 맞게 접두 · 접미 옵션을 붙인다 (고급 1, 희귀 1~2, 영웅 3~6) */
function rollAffixes(rng, it, cat, rarity, { extra = 0, craft = null } = {}) {
  let p = 0;
  let s = 0;
  if (rarity === 'uncommon') {
    if (rng.chance(0.5)) p = 1; else s = 1;
  } else if (rarity === 'rare') {
    const r = rng.next();
    if (r < 0.5) { p = 1; s = 1; } else if (r < 0.75) p = 1; else s = 1;
  } else if (rarity === 'epic' || rarity === 'legendary') {
    const n = Math.min(6, Number(rng.weighted({ 3: 30, 4: 40, 5: 22, 6: 8 })) + extra);
    p = rng.int(Math.max(1, n - 3), Math.min(3, n - 1));
    s = n - p;
  }
  const used = new Set();
  const out = [];
  const ilvl = it.ilvl || it.level;
  for (let i = 0; i < p; i++) { const m = rollAffix(rng, cat, ilvl, 'p', used, craft); if (m) out.push(m); }
  for (let i = 0; i < s; i++) { const m = rollAffix(rng, cat, ilvl, 's', used, craft); if (m) out.push(m); }
  it.mods.push(...out);
  return out;
}

/** 고정 수치 · 이 장비 퍼센트 옵션을 장비 능력치에 녹인다 */
function foldLocal(it, mods) {
  for (const m of mods) if (m.k === 'atk' || m.k === 'def' || m.k === 'hp' || m.k === 'luck') it[m.k] += m.v;
  for (const m of mods) {
    const local = MOD_DEFS[m.k] && MOD_DEFS[m.k].local;
    if (local) it[local] = Math.round(it[local] * (1 + m.v / 100));
  }
}

/** 희귀(파랑) 이름: 접미 + 접두 + 바탕 (예: 질풍의 날 선 철 숏소드) */
function magicName(base, mods) {
  const pre = mods.find((m) => m.a === 'p');
  const suf = mods.find((m) => m.a === 's');
  return [suf && suf.n, pre && pre.n, base.name].filter(Boolean).join(' ');
}

/** 정해진 옵션(유니크 · 세트 · 직업 무기)의 값: 고정 수치는 아이템 힘에 비례 */
function fixedMod(rng, d, L, a) {
  if (d.f) return { k: d.k, v: Math.max(1, Math.round(itemPower(L) * (d.f[0] + rng.next() * (d.f[1] - d.f[0])))), a, ...(d.x ? { x: 1 } : {}) };
  return { k: d.k, v: rollIn(rng, d.k, d.lo, d.hi), a, ...(d.x ? { x: 1 } : {}) };
}

/* ── 장비 만들기 ─────────────────────────────── */

/**
 * 무작위 장비 생성. 무기는 weaponType 을 정하거나, weaponPref(내 계열 무기)가 있으면 75% 확률로 그 무기
 */
export function generateItem(rng, { level, rarity, slot, source = 'quest', now = Date.now(), weaponType = null, weaponPref = null, ilvl = null }) {
  const s = slot || rng.pick(SLOT_ORDER);
  let wt = null;
  if (s === 'weapon') wt = weaponType || (weaponPref && rng.chance(0.75) ? weaponPref : rng.pick(WEAPON_TYPES));
  const cat = catOf(s, wt);
  const L = Math.max(1, Math.round(Number(level) || 1));
  const rk = RARITIES[rarity] ? rarity : 'common';
  // 숨은 아이템 레벨: 떨어진 레벨 + 등급 · 얻은 곳 보너스 + 흔들림 (관리자는 정해서 만들 수 있다)
  const il = ilvl ? clampIlvl(ilvl) : rollItemLevel(rng, L, rk, source);
  if (rk === 'legendary') {
    if (rng.chance(0.25)) {
      const piece = pickSetPiece(rng, cat, L);
      if (piece) return setItem(rng, piece, L, { source, now, ilvl: il });
    }
    const u = pickNear(rng, uniquesFor(cat, L), L) || rng.pick(uniquesFor(cat, 999).slice(0, 5));
    return uniqueItem(rng, u, L, { source, now, ilvl: il });
  }
  const base = pickBase(rng, cat, L);
  const it = baseItem(rng, base, L, rk, { source, now });
  it.ilvl = il;
  const added = rollAffixes(rng, it, cat, rk);
  foldLocal(it, it.mods);
  if (rk === 'rare' || rk === 'uncommon') it.name = magicName(base, added);
  else if (rk === 'epic') it.name = `${rng.pick(RARE_NAME_A)} ${rng.pick(RARE_NAME_B[cat])}`;
  return it;
}

const clampIlvl = (v) => Math.max(1, Math.min(ILVL_MAX, Math.round(Number(v) || 1)));

/** 유니크 장비 (u = item-db 의 유니크 정의). 장비 레벨 = max(드롭 레벨, 유니크 요구 레벨) */
export function uniqueItem(rng, u, L, { source = 'quest', now = Date.now(), ilvl = null } = {}) {
  const base = baseById(u.base);
  const lv = Math.max(L, u.lv);
  const it = baseItem(rng, base, lv, 'legendary', { source, now, spread: 0.03 });
  it.ilvl = Math.max(ilvl ? clampIlvl(ilvl) : 0, itemLevelOf(lv, 'legendary', source));
  it.name = u.name;
  it.uid = u.id;
  it.mods.push(...u.mods.map((d) => fixedMod(rng, d, lv, d.x ? 'x' : 'u')));
  foldLocal(it, it.mods);
  return it;
}

/** 전설(유니크 · 세트): 85%는 지금 레벨 구간(20레벨 안)의 것, 15%는 아래 구간 것도 (모으던 것을 이어 모을 수 있게) */
export const LEGEND_BAND = 20;
function pickNear(rng, pool, L) {
  if (!pool.length) return null;
  const top = Math.max(...pool.map((x) => x.lv));
  const near = pool.filter((x) => x.lv > Math.min(L, top) - LEGEND_BAND);
  return rng.pick(near.length && rng.chance(0.85) ? near : pool);
}

function pickSetPiece(rng, cat, L) {
  const pool = SETS.filter((s) => s.lv <= L).flatMap((s) => s.pieces).filter((p) => p.cat === cat);
  return pickNear(rng, pool, L);
}

/** 세트 장비 */
export function setItem(rng, piece, L, { source = 'quest', now = Date.now(), ilvl = null } = {}) {
  const base = baseById(piece.base);
  const lv = Math.max(L, piece.lv);
  const it = baseItem(rng, base, lv, 'legendary', { source, now, spread: 0.03 });
  it.ilvl = Math.max(ilvl ? clampIlvl(ilvl) : 0, itemLevelOf(lv, 'legendary', source));
  it.name = piece.name;
  it.set = piece.set;
  it.mods.push(...piece.mods.map((d) => fixedMod(rng, d, lv, 'u')));
  foldLocal(it, it.mods);
  return it;
}

/** 레이드 전용 장비: 보스 세트 이름 · 능력치 ×1.35 · 등급대로 옵션 (전설은 옵션 4~6개) */
export function raidItem(rng, { tier, level, rarity, slot, weaponPref = null, now = Date.now(), source = 'raid' }) {
  const s = slot || rng.pick(SLOT_ORDER);
  const wt = s === 'weapon' ? (weaponPref && rng.chance(0.75) ? weaponPref : rng.pick(WEAPON_TYPES)) : null;
  const cat = catOf(s, wt);
  const L = Math.max(1, Math.round(level));
  const il = rollItemLevel(rng, L, rarity, source);
  const base = pickBase(rng, cat, L);
  const it = baseItem(rng, base, L, rarity, { source, now });
  it.ilvl = il;
  rollAffixes(rng, it, cat, rarity === 'legendary' ? 'epic' : rarity, { extra: rarity === 'legendary' ? 1 : 0 });
  foldLocal(it, it.mods);
  for (const k of ['atk', 'def', 'hp', 'luck']) it[k] = Math.round(it[k] * RAID_GEAR_MULT);
  const set = RAID_SETS[Math.max(0, Math.min(RAID_SETS.length - 1, tier - 1))];
  it.name = `${set.name}의 ${RAID_PIECE_NAMES[cat]}`;
  it.raid = set.tier;
  return it;
}

/** 제작 전용 장비 (it.craft = 레벨 단계 1~5): 바탕은 드롭보다 낮고 옵션 티어의 폭이 넓다. 전설은 옵션 4~6개 (고유 스킬 · 유니크 옵션은 없다) */
export function craftItem(rng, { cat, rarity, level, now = Date.now() }) {
  const L = Math.max(1, Math.round(level));
  const base = pickBase(rng, cat, L);
  const it = baseItem(rng, base, L, rarity, { source: 'craft', now });
  for (const k of ['atk', 'def', 'hp', 'luck']) if (it[k]) it[k] = Math.max(1, Math.round(it[k] * CRAFT_BASE_MULT));
  it.ilvl = rollItemLevel(rng, L, rarity, 'craft');
  const master = rarity !== 'common' && rng.chance(CRAFT_MASTER);
  if (master) it.master = 1;
  const added = rollAffixes(rng, it, cat, rarity === 'legendary' ? 'epic' : rarity, { extra: (rarity === 'legendary' ? 1 : 0) + (master && rarity !== 'legendary' ? 1 : 0), craft: master ? CRAFT_MASTER_LUCK : CRAFT_LUCK });
  foldLocal(it, it.mods);
  const band = bandOf(L);
  it.craft = band.n;
  const name = `${band.maker}의 ${CRAFT_NOUNS[cat]}`;
  const pre = rarity === 'uncommon' || rarity === 'rare' ? added.find((m) => m.a === 'p') : null;
  it.name = pre ? `${pre.n} ${name}` : name;
  return it;
}

/** 전직 보상: 그 직업만의 무기 */
export function jobWeaponItem(rng, jobId, level, { now = Date.now() } = {}) {
  const w = jobWeaponOf(jobId);
  if (!w) return null;
  const L = Math.max(level, w.lv);
  const il = itemLevelOf(L, w.rarity, 'job');
  const base = pickBase(rng, w.cat, L);
  const it = baseItem(rng, base, L, w.rarity, { source: 'job', now, spread: 0.03 });
  it.ilvl = il;
  it.name = w.name;
  it.jw = w.id;
  it.mods.push(...w.mods.map((d) => fixedMod(rng, d, L, 'u')));
  foldLocal(it, it.mods);
  return it;
}

/* ── 옵션 읽기 ─────────────────────────────── */

/** 장비의 모든 옵션 (기본 · 접두 · 접미 · 유니크) */
export const itemMods = (item) => (item && Array.isArray(item.mods) ? item.mods : []);

/** 장착 장비들의 세트 효과: [{ id, name, count, total, bonus: [{ need, mods, on }] }] */
export function activeSets(items) {
  const counts = new Map();
  for (const it of items) {
    if (!it) continue;
    const key = it.set ? `s:${it.set}` : it.raid ? `r:${it.raid}` : null;
    if (key) counts.set(key, (counts.get(key) || 0) + 1);
  }
  const out = [];
  for (const [key, count] of counts) {
    const [kind, id] = key.split(':');
    const def = kind === 's' ? setById(id) : RAID_SETS.find((r) => String(r.tier) === id);
    if (!def) continue;
    out.push({
      id: kind === 's' ? def.id : `R${def.tier}`, name: kind === 's' ? def.name : `${def.name} (레이드)`, count, total: 4,
      bonus: [2, 4].map((need) => ({ need, mods: def.bonus[need], on: count >= need })),
    });
  }
  return out;
}

/** 장착 장비의 용사 능력치 옵션 합 (장비 능력치에 녹은 옵션 제외, 세트 효과 포함) */
export function gearMods(items) {
  const lists = [];
  for (const it of items) if (it) lists.push(itemMods(it).filter((m) => !FOLDED.has(m.k)));
  for (const it of items) if (it && it.sockets) lists.push(Object.entries(socketMods(it)).filter(([k]) => !FOLDED.has(k)).map(([k, v]) => ({ k, v })));
  for (const s of activeSets(items)) for (const b of s.bonus) if (b.on) lists.push(b.mods);
  return sumMods(...lists);
}

/** 접두 · 접미 옵션의 티어 범위 글자 (예: 7~10) */
function affixRange(m) {
  const a = m.id ? affixById(m.id) : null;
  if (!a) return null;
  return a.lo === a.hi ? `${a.lo}` : `${a.lo}~${a.hi}`;
}

/** 옵션 한 줄 화면용: { text, kind(implicit · prefix · suffix · unique · special), tier, range(티어 범위) } */
export function modLines(item) {
  return itemMods(item).map((m) => ({
    text: modText(m.k, m.v),
    kind: m.a === 'i' ? 'implicit' : m.a === 'p' ? 'prefix' : m.a === 's' ? 'suffix' : m.a === 'x' ? 'special' : 'unique',
    tier: m.t || null,
    name: m.n || null,
    key: m.k,
    range: m.a === 'p' || m.a === 's' ? affixRange(m) : null,
  }));
}

/** 장비 종류 이름 (유니크 · 세트 · 레이드 · 직업 무기 · 일반 바탕) */
export function itemKindLabel(item) {
  if (item.uid) return '유니크';
  if (item.set) return '세트';
  if (item.raid) return '레이드';
  if (item.jw) return '직업 무기';
  if (item.craft) return item.master ? '제작 걸작' : '제작';
  return RARITIES[item.rarity] ? RARITIES[item.rarity].label : '';
}

/** 바탕 이름 (예전 장비는 없음) */
export function baseName(item) {
  const b = item && item.base ? baseById(item.base) : null;
  return b ? b.name : null;
}

/** 유니크 설명 · 테마 */
export function uniqueInfo(item) {
  const u = item && item.uid ? uniqueById(item.uid) : null;
  if (!u) return null;
  const t = themeById(u.theme);
  return { flavor: u.flavor, theme: t ? t.label : '' };
}

export function sellPrice(item) {
  const r = RARITIES[item.rarity];
  const affix = itemMods(item).filter((m) => m.a !== 'i').length;
  const named = item.uid || item.set ? 1.5 : 1;
  return Math.round((r.sell + Math.floor(item.level * r.sell * 0.05)) * growthValueMult(item) * (1 + 0.08 * affix) * named * (item.craft ? 0.5 : 1));
}

/** 옵션 비교 가중치 (퍼센트 옵션 1 = 레벨에 맞는 공격력 몇) */
const MOD_SCORE = {
  atkPct: 1, defPct: 0.8, hpPct: 0.8, luckPct: 0.4, crit: 1.2, critDmg: 0.4, aspd: 1, skillDmg: 0.6, cdr: 0.8, multicast: 1.5,
  boss: 0.4, range: 0.3, leech: 1.5, regen: 2, dodge: 1, onKill: 0.8, move: 0.2, drop: 0.5, gold: 0.3, xp: 0.3,
};

/** 비교용 장비 점수 */
export function itemScore(item) {
  if (!item) return 0;
  const e = effectiveStats(item);
  let s = e.atk + e.def * 1.3 + e.hp * 0.25 + e.luck * 0.9;
  const scale = itemPower(item.level || 1) / 10;
  for (const m of itemMods(item)) {
    if (FOLDED.has(m.k)) continue;
    if (KEY_RANGE[m.k] && KEY_RANGE[m.k].flat) s += m.v;
    else s += (MOD_SCORE[m.k] || 0.3) * m.v * scale;
  }
  if (item.sockets) {
    for (const [k, v] of Object.entries(socketMods(item))) {
      if (FOLDED.has(k)) continue;
      if (KEY_RANGE[k] && KEY_RANGE[k].flat) s += v;
      else s += (MOD_SCORE[k] || 0.3) * v * scale;
    }
  }
  return s;
}
