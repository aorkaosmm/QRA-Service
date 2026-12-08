// 예전 저장의 장비를 새 옵션 표로 옮긴다 (저장 버전 1 → 2, 한 번만).
//  - 접두 · 접미: 티어와 '굴린 위치'(범위 안 어디쯤이었는지)는 그대로, 값만 새 표의 같은 티어 범위로
//  - 유니크 · 세트 · 직업 무기의 정해진 옵션: 같은 방식으로 새 정의 범위로
//  - 장비 능력치에 녹은 옵션(고정 수치 · 이 장비 %)이 바뀌면 능력치도 다시 녹인다 (관리자가 만든 장비는 손으로 정한 능력치라 그대로)
//  - 숨은 아이템 레벨이 없으면 흔들림 없는 기준값을 넣는다

import { RAID_GEAR_MULT } from './constants.js';
import { MOD_DEFS } from './mods.js';
import {
  ITEM_POWER, KEY_RANGE, tierRange, bestTier, itemPower, roundVal, uniqueById, SET_PIECES, jobWeaponOf, itemLevelOf,
} from './item-db.js';

/** 저장 버전 1의 옵션 표 */
const LEGACY_TIER_REQ = [82, 66, 52, 38, 26, 16, 8, 1];
const LEGACY_RANGE = {
  atk: { flat: [0.15, 0.25] }, def: { flat: [0.1, 0.18] }, hp: { flat: [0.5, 0.9] }, luck: { flat: [0.1, 0.16] },
  fire: { flat: [0.1, 0.2] }, cold: { flat: [0.1, 0.2] }, lightning: { flat: [0.1, 0.2] },
  atkLocal: { t8: [6, 10], t1: [51, 60] }, defLocal: { t8: [6, 10], t1: [51, 60] }, hpLocal: { t8: [6, 10], t1: [51, 60] },
  atkPct: { t8: [2, 3], t1: [17, 20] }, defPct: { t8: [2, 3], t1: [17, 20] }, hpPct: { t8: [2, 3], t1: [17, 20] },
  luckPct: { t8: [3, 5], t1: [20, 25] }, crit: { t8: [1, 1.5], t1: [5, 6] }, critDmg: { t8: [5, 8], t1: [34, 40] },
  aspd: { t8: [2, 3], t1: [16, 18] }, skillDmg: { t8: [3, 5], t1: [26, 30] }, cdr: { t8: [1, 2], t1: [8, 10] },
  multicast: { t8: [2, 3], t1: [10, 12] }, boss: { t8: [3, 4], t1: [18, 21] }, range: { t8: [2, 3], t1: [10, 12] },
  leech: { t8: [0.3, 0.5], t1: [2, 2.5] }, regen: { t8: [0.2, 0.3], t1: [1.2, 1.5] }, dodge: { t8: [1, 2], t1: [8, 10] },
  onKill: { t8: [0.5, 1], t1: [4, 5] }, move: { t8: [2, 3], t1: [9, 11] }, drop: { t8: [2, 3], t1: [10, 12] },
  gold: { t8: [3, 5], t1: [18, 22] }, xp: { t8: [1, 2], t1: [8, 10] },
};

/** 예전 표의 티어 범위 (테스트 · 비교용으로도 내보낸다) */
export function legacyTierRange(k, tier) {
  const r = LEGACY_RANGE[k];
  const i = Math.max(1, Math.min(8, tier)) - 1;
  if (r.flat) {
    const p = itemPower(LEGACY_TIER_REQ[i]);
    return [Math.max(1, Math.round(p * r.flat[0])), Math.max(1, Math.round(p * r.flat[1]))];
  }
  const u = (7 - i) / 7;
  return [roundVal(k, r.t8[0] + (r.t1[0] - r.t8[0]) * u), roundVal(k, r.t8[1] + (r.t1[1] - r.t8[1]) * u)];
}
export function legacyBestTier(L) {
  for (let i = 0; i < LEGACY_TIER_REQ.length; i++) if (L >= LEGACY_TIER_REQ[i]) return i + 1;
  return 8;
}

const clamp01 = (u) => (Number.isFinite(u) ? Math.max(0, Math.min(1, u)) : 0.5);
/** [ol, oh] 안의 v 위치를 [nl, nh] 로 */
const remap = (v, ol, oh, nl, nh) => nl + (nh - nl) * (oh > ol ? clamp01((v - ol) / (oh - ol)) : 0.5);

/** 접두 · 접미 한 줄 */
function upgradeAffix(m) {
  if (!LEGACY_RANGE[m.k] || !KEY_RANGE[m.k] || !(m.t >= 1 && m.t <= 8)) return;
  const [ol, oh] = legacyTierRange(m.k, m.t);
  const [nl, nh] = tierRange(m.k, m.t);
  m.v = roundVal(m.k, remap(Number(m.v) || 0, ol, oh, nl, nh));
}

/**
 * 정해진 옵션 한 줄 (d = 지금 정의, lv = 정의의 요구 레벨, itemLv = 장비 레벨).
 * 예전 정의 범위 = 지금 정의 × (예전 표 / 지금 표) — 유니크 · 세트마다 다른 배율(boost)은 양쪽에 똑같이 곱해져 지워진다
 */
function upgradeFixed(m, d, lv, itemLv) {
  const k = m.k;
  const o = LEGACY_RANGE[k];
  const n = KEY_RANGE[k];
  if (!o || !n) return;
  if (d.f) {
    if (!o.flat || !n.flat) return;
    const P = itemPower(itemLv);
    const of0 = d.f[0] * (o.flat[0] / n.flat[0]);
    const of1 = d.f[1] * (o.flat[1] / n.flat[1]);
    m.v = Math.max(1, Math.round(P * remap((Number(m.v) || 0) / P, of0, of1, d.f[0], d.f[1])));
    return;
  }
  if (o.flat || n.flat) return;
  const oldRef = legacyTierRange(k, legacyBestTier(lv));
  const newRef = tierRange(k, bestTier(lv));
  const ol = d.lo * (oldRef[0] / newRef[0]);
  const oh = d.hi * (oldRef[1] / newRef[1]);
  m.v = roundVal(k, remap(Number(m.v) || 0, ol, oh, d.lo, d.hi));
}

/** 이름이 정해진 장비의 옵션 정의 (mods 와 같은 순서: 0번은 바탕 기본 옵션) + 정의 레벨 + 그대로 둘 줄 */
function namedDefs(it) {
  if (it.uid) {
    const u = uniqueById(it.uid);
    return u ? { defs: u.mods, lv: u.lv, keep: () => false } : null;
  }
  if (it.set) {
    const p = SET_PIECES.find((x) => x.set === it.set && x.slot === it.slot);
    return p ? { defs: p.mods, lv: p.lv, keep: () => false } : null;
  }
  if (it.jw) {
    const w = jobWeaponOf(String(it.jw).replace(/^J-/, ''));
    // 직업 무기의 스킬 피해 줄(0번)과 마도 계열의 재사용 줄(1번 cdr)은 표와 상관없는 고정 값
    return w ? { defs: w.mods, lv: w.lv, keep: (i, d) => i === 0 || (i === 1 && d.k === 'cdr') } : null;
  }
  return null;
}

/** 장비 능력치에 녹은 옵션 합: 고정 수치 · 이 장비 % */
function foldSums(mods) {
  const flat = { atk: 0, def: 0, hp: 0, luck: 0 };
  const local = { atk: 0, def: 0, hp: 0, luck: 0 };
  for (const m of mods) {
    const v = Number(m.v) || 0;
    if (m.k in flat) flat[m.k] += v;
    const st = MOD_DEFS[m.k] && MOD_DEFS[m.k].local;
    if (st) local[st] += v;
  }
  return { flat, local };
}

/** 예전 장비 하나를 새 표로 (제자리에서 고치고 돌려준다) */
export function upgradeLegacyItem(it) {
  if (!it || typeof it !== 'object') return it;
  if (!it.ilvl) it.ilvl = itemLevelOf(it.level, it.rarity, it.source);
  const mods = Array.isArray(it.mods) ? it.mods : null;
  if (!mods || !mods.length) return it;
  const before = foldSums(mods);
  const named = namedDefs(it);
  const fixed = named && named.defs.length === mods.length - 1 && named.defs.every((d, i) => d.k === mods[i + 1].k) ? named : null;
  mods.forEach((m, i) => {
    if (m.a === 'p' || m.a === 's') upgradeAffix(m);
    else if ((m.a === 'u' || m.a === 'x') && fixed && i > 0 && !fixed.keep(i - 1, fixed.defs[i - 1])) upgradeFixed(m, fixed.defs[i - 1], fixed.lv, it.level);
  });
  if (it.source === 'admin') return it;
  const after = foldSums(mods);
  // 레이드 장비는 녹인 뒤 ×1.35 를 했다
  const mult = it.raid && (it.source === 'raid' || it.source === 'auction') ? RAID_GEAR_MULT : 1;
  for (const k of ['atk', 'def', 'hp', 'luck']) {
    const fb = before.flat[k];
    const fa = after.flat[k];
    const lb = before.local[k];
    const la = after.local[k];
    if (fb === fa && lb === la) continue;
    let base = (Number(it[k]) || 0) / mult / (1 + lb / 100) - fb;
    if (base < 0.5) base = 0;
    const v = (base + fa) * (1 + la / 100) * mult;
    it[k] = v > 0 ? Math.max(1, Math.round(v)) : 0;
  }
  return it;
}

/** 저장 안의 모든 장비 (가방 · 경매장 매물 · 정산함) */
export function upgradeLegacyItems(s) {
  for (const it of s.inventory || []) upgradeLegacyItem(it);
  for (const l of (s.auction && s.auction.listings) || []) if (l && l.item) upgradeLegacyItem(l.item);
  for (const m of (s.auction && s.auction.mailbox) || []) if (m && m.item) upgradeLegacyItem(m.item);
  return s;
}

/**
 * 저장 버전 2 → 3: 홈(룬 · 보석 · 룬워드)이 들어오면서 장비 자체 능력치 · 옵션을 장비 힘 배율(ITEM_POWER)만큼 낮춘다.
 * 관리자가 손으로 만든 장비는 그대로 둔다.
 */
export function nerfItemForSockets(it) {
  if (!it || it.source === 'admin' || it.nerfed) return it;
  for (const k of ['atk', 'def', 'hp', 'luck']) {
    const v = Number(it[k]) || 0;
    if (v > 0) it[k] = Math.max(1, Math.round(v * ITEM_POWER));
  }
  for (const m of it.mods || []) {
    if (!Number.isFinite(m.v) || !MOD_DEFS[m.k]) continue;
    const v = m.v * ITEM_POWER;
    m.v = Number.isInteger(m.v) ? Math.max(1, Math.round(v)) : Math.max(0.1, Math.round(v * 10) / 10);
  }
  it.nerfed = 1;
  return it;
}
export function nerfItemsForSockets(s) {
  for (const it of s.inventory || []) nerfItemForSockets(it);
  for (const l of (s.auction && s.auction.listings) || []) if (l && l.item) nerfItemForSockets(l.item);
  for (const m of (s.auction && s.auction.mailbox) || []) if (m && m.item) nerfItemForSockets(m.item);
  return s;
}
