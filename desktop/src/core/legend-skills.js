// 전설 무기 고유 스킬: 전설 무기(유니크 · 세트 무기)마다 하나. 용사가 직접 움직이며 공격한다 (와이어 · 탱크 · 순간이동 · 빗자루 …).
// 760개가 저마다 다른 동작이다: 다가가기 × 공격의 쌍이 겹치지 않고(무기 종류마다 14 × 14), 마무리 14가지가 더해진다 (legend-moves.js).
// 색 · 마지막 효과는 무기 테마(16가지)를 따르고, 장비 레벨이 높을수록 이펙트가 커진다 (legendScale).
//
// 동작은 '동작표'(자료)이고, Windows(skillfx.js)와 안드로이드(LegendFx.java)가 같은 표를 재생한다.
// 줄 하나 = [종류, 이름, 숫자들...]. 자리는 (u, o, y): u = 시전한 자리 0 → 목표 1, o = 앞으로 몇 도트, y = 높이 (o · y 는 크기 배율을 곱한다)
//   m 용사 길  [자세, '', t0, t1, u0, o0, y0, u1, o1, y1, 빠르기(0 고르게 · 1 끝에서 느리게 · 2 끝에서 빠르게), 휨, 방향(1 앞 · -1 뒤 · 2 돌기), 투명도]
//   d 그림     [종류, 그림 이름, t0, t1, ...] (skillfx.js 의 LG_DRAW)
//   h 피해     [터지는 모양(theme = 무기 테마), '', t, u, o, 반지름, 몫]. 몫의 합 = 1

import { APPROACH, ATTACK, FINISH, WEAPON_TIP, buildSeq } from './legend-moves.js';
import { UNIQUES, SETS, RAID_SETS, BASES, uniqueById, setById, WEAPON_CATS } from './item-db.js';
import { JOBS } from './jobs.js';
import { hashString } from './rng.js';

/** 테마 → 색 3벌 · 터지는 모양 · 마지막 타격 효과 [효과, 초, 값, 피해 몫] */
export const LEGEND_THEMES = {
  berserk: { cols: [['#ff5a3a', '#ffe0b0'], ['#ff3b4a', '#ffd0c0'], ['#ff8a3d', '#fff0c0']], look: 'fire', fx: ['bleed', 3, 0, 0.05], fxLabel: '출혈' },
  guard: { cols: [['#7fc8ff', '#ffffff'], ['#ffd447', '#fff6d8'], ['#a8c8ff', '#ffffff']], look: 'shield', fx: ['stun', 0.7, 0, 0], fxLabel: '기절' },
  hunter: { cols: [['#9be15d', '#f4ffd8'], ['#ffcc33', '#fff6d0'], ['#5fd08a', '#e8ffe8']], look: 'spark', fx: ['vuln', 3, 0.2, 0], fxLabel: '받는 피해 20% 증가' },
  arcane: { cols: [['#c07bff', '#f0d8ff'], ['#7fe3ff', '#ffffff'], ['#ff8af0', '#ffe8fc']], look: 'arcane', fx: ['stun', 0.5, 0, 0], fxLabel: '기절' },
  gold: { cols: [['#ffd447', '#fffbe0'], ['#ffb84a', '#fff4c8'], ['#ffe680', '#ffffff']], look: 'holy', fx: ['slow', 2.5, 0.4, 0], fxLabel: '둔화' },
  giant: { cols: [['#ffa060', '#ffe8c8'], ['#b0d080', '#f0ffd8'], ['#e0b070', '#fff0d8']], look: 'smoke', fx: ['stun', 0.8, 0, 0], fxLabel: '기절' },
  wind: { cols: [['#8affd8', '#ffffff'], ['#a8dcff', '#ffffff'], ['#d0ff8a', '#ffffff']], look: 'wind', fx: ['slow', 2, 0.35, 0], fxLabel: '둔화' },
  fire: { cols: [['#ff7a2a', '#fff0a8'], ['#ff4a2a', '#ffd070'], ['#ffa02a', '#fff8d0']], look: 'fire', fx: ['burn', 3, 0, 0.06], fxLabel: '화상' },
  frost: { cols: [['#8fd8ff', '#ffffff'], ['#b0ecff', '#ffffff'], ['#70b0ff', '#e8f8ff']], look: 'frost', fx: ['slow', 3, 0.55, 0], fxLabel: '강한 둔화' },
  storm: { cols: [['#ffe95a', '#ffffff'], ['#9fb8ff', '#ffffff'], ['#c8a0ff', '#fff8ff']], look: 'plasma', fx: ['stun', 0.6, 0, 0], fxLabel: '감전 기절' },
  life: { cols: [['#6fe08a', '#f0fff0'], ['#ff8aa8', '#fff0f4'], ['#a0e860', '#f8ffe0']], look: 'holy', fx: ['slow', 2, 0.3, 0], heal: 0.03, fxLabel: '체력 3% 회복 · 둔화' },
  shadow: { cols: [['#9a7aff', '#e8dcff'], ['#7a6ac8', '#d8d0ff'], ['#c86aff', '#f8e0ff']], look: 'arcane', fx: ['vuln', 3, 0.2, 0], fxLabel: '받는 피해 20% 증가' },
  holy: { cols: [['#fff0a0', '#ffffff'], ['#ffe0b0', '#ffffff'], ['#e8f0ff', '#ffffff']], look: 'holy', fx: ['stun', 0.5, 0, 0], heal: 0.02, fxLabel: '체력 2% 회복 · 기절' },
  scholar: { cols: [['#7fb8ff', '#f0f8ff'], ['#70e0c8', '#f0fffa'], ['#c8a8ff', '#f8f0ff']], look: 'arcane', fx: ['slow', 2.5, 0.4, 0], fxLabel: '둔화' },
  blood: { cols: [['#ff4d6d', '#ffd0d8'], ['#e0304a', '#ffb0b8'], ['#ff7a8a', '#ffe8ec']], look: 'blood', fx: ['bleed', 3, 0, 0.06], heal: 0.02, fxLabel: '출혈 · 체력 2% 회복' },
  star: { cols: [['#a8c0ff', '#ffffff'], ['#ffe08a', '#ffffff'], ['#ffa8f0', '#ffffff']], look: 'holy', fx: ['vuln', 2.5, 0.15, 0], fxLabel: '받는 피해 15% 증가' },
};

/** 재사용 대기(초) · 이펙트 크기: Lv1 0.75배 → Lv90 이상 1.65배 */
export const LEGEND_CD = 13;
const LEGEND_REACH = 72;
const lvU = (lv) => Math.max(0, Math.min(1, ((Number(lv) || 1) - 1) / 89));
export const legendScale = (lv) => Math.round((0.75 + 0.9 * lvU(lv)) * 100) / 100;
/** 이펙트 단계 (1 작음 · 2 중간 · 3 웅장): 단계마다 충격파 · 빛기둥 · 여진이 더해진다 */
export const legendVolume = (lv) => { const s = legendScale(lv); return s >= 1.35 ? 3 : s >= 1.05 ? 2 : 1; };
export const VOLUME_LABELS = { 1: '작음', 2: '중간', 3: '웅장' };
const multAt = (lv) => Math.round((1.8 + 1.2 * lvU(lv)) * 100) / 100;

/** 레이드 단계마다 무기 테마 (보스에 맞게) */
const RAID_THEMES = ['life', 'blood', 'fire', 'frost', 'guard', 'storm', 'shadow', 'gold', 'berserk', 'star'];

/** 무기 종류마다 n번째 전설 무기의 부품 [다가가기, 공격, 마무리]. (다가가기, 공격) 쌍은 196번째까지 겹치지 않고, 이웃한 무기는 셋 다 다르다 */
function partsAt(cat, n) {
  const A = Object.keys(APPROACH[cat]);
  const B = Object.keys(ATTACK[cat]);
  const C = Object.keys(FINISH);
  const r = Math.floor(n / A.length);
  return [A[n % A.length], B[(n * 3 + r) % B.length], C[(n + r * 5) % C.length]];
}

/** 전설 무기 → { parts, name, color, color2 } (이름 = 다가가기 + 공격이라 모두 다르고, 동작과 늘 맞는다) */
const TABLE = (() => {
  const out = new Map();
  const count = {};
  const seen = {};
  const add = (id, cat, theme0, lv) => {
    const theme = LEGEND_THEMES[theme0] ? theme0 : 'arcane';
    const n = (count[cat] = (count[cat] ?? -1) + 1);
    const k = (seen[cat + theme] = (seen[cat + theme] ?? -1) + 1);
    const parts = partsAt(cat, n);
    const [color, color2] = LEGEND_THEMES[theme].cols[k % 3];
    out.set(id, { id, cat, theme, lv, parts, mech: parts.join('-'), name: `${APPROACH[cat][parts[0]].nm} ${ATTACK[cat][parts[1]].nm}`, color, color2 });
  };
  for (const u of UNIQUES) if (WEAPON_CATS.includes(u.cat)) add(u.id, u.cat, u.theme, u.lv);
  for (const s of SETS) add(s.id, s.weapon, s.theme, s.lv);
  for (const r of RAID_SETS) for (const p of r.pieces) if (WEAPON_CATS.includes(p.cat)) add(p.id, p.cat, RAID_THEMES[r.tier - 1], p.lv);
  return out;
})();
const SEQS = new Map();
/** 동작표 (처음 쓸 때 만든다) */
function seqOf(d) {
  if (!SEQS.has(d.id)) SEQS.set(d.id, buildSeq(APPROACH[d.cat][d.parts[0]], ATTACK[d.cat][d.parts[1]], FINISH[d.parts[2]]));
  return SEQS.get(d.id);
}
/** 어떤 움직임인지 한 문장 */
const motion = (d) => `${APPROACH[d.cat][d.parts[0]].ds} ${ATTACK[d.cat][d.parts[1]].ds}, ${FINISH[d.parts[2]].ds}`;

/** 'lg:U0001:34' = 전설 무기 열쇠 : 장비 레벨 (자동 시전 스킬의 job 자리에 들어간다) */
export const isLegendKey = (k) => typeof k === 'string' && k.startsWith('lg:');
export function legendAutoByKey(key) {
  if (!isLegendKey(key)) return null;
  const [, id, l] = key.split(':');
  const d = TABLE.get(id);
  if (!d) return null;
  const lv = Math.max(1, Math.min(200, Number(l) || d.lv));
  const th = LEGEND_THEMES[d.theme];
  return {
    job: `lg:${id}:${lv}`, legend: id, tier: 4, name: d.name, mech: 'legend', tip: WEAPON_TIP[d.cat] || null, lg: d.mech, label: '고유 스킬', color: d.color, color2: d.color2,
    cd: LEGEND_CD, mult: multAt(lv), reach: LEGEND_REACH, scale: legendScale(lv), vol: legendVolume(lv),
    seq: seqOf(d), look: th.look, fx: th.fx, heal: th.heal || 0,
  };
}

/** 장비 → 고유 스킬 (전설 무기가 아니면 null) */
export function legendSkillOf(item) {
  if (!item || item.slot !== 'weapon' || item.rarity !== 'legendary') return null;
  const cat = item.weaponType || 'sword';
  let id = item.uid || item.set || (item.raid ? `R${item.raid}-${cat}` : null);
  if (!id || !TABLE.has(id)) {
    // 번호가 없는 예전 전설 무기: 이름으로 하나 정한다
    const pool = UNIQUES.filter((u) => u.cat === cat);
    id = pool[hashString(String(item.name || item.id || cat)) % pool.length].id;
  }
  return legendAutoByKey(`lg:${id}:${Math.round(item.level) || 1}`);
}

/** 설명 한 줄 */
export function legendDesc(a) {
  const d = TABLE.get(a.legend);
  return `${a.cd}초마다 ${motion(d)} 공격력의 ${Math.round(a.mult * 100)}% 피해 + ${LEGEND_THEMES[d.theme].fxLabel}`;
}

/** 그림을 만들 장비 모양 (item-art.js) */
export function legendWeaponStub(id) {
  const u = uniqueById(id);
  if (u) return { slot: 'weapon', weaponType: u.cat, rarity: 'legendary', base: u.base, uid: u.id, level: u.lv, name: u.name };
  const raid = /^R(\d+)-(\w+)$/.exec(id);
  if (raid) {
    const r = RAID_SETS[Number(raid[1]) - 1];
    const p = r.pieces.find((x) => x.id === id);
    const base = BASES.filter((b) => b.cat === p.cat && b.req <= p.lv).sort((a, b) => b.req - a.req)[0];
    return { slot: 'weapon', weaponType: p.cat, rarity: 'legendary', base: base.id, raid: r.tier, level: p.lv, name: p.name };
  }
  const s = setById(id);
  const p = s && s.pieces.find((x) => x.slot === 'weapon');
  return p ? { slot: 'weapon', weaponType: p.cat, rarity: 'legendary', base: p.base, set: s.id, level: p.lv, name: p.name } : null;
}

/** 자동 시전 스킬이 휘두르는 거대한 무기: 전설 무기 고유 스킬은 그 무기, 3차 직업 스킬은 그 직업의 전용 무기 */
export function skillWeaponStub(a) {
  if (a.legend) return legendWeaponStub(a.legend);
  const j = JOBS[a.job];
  if (!j || !a.seq) return null;
  const arch = hashString(j.id) % 10;
  return { slot: 'weapon', weaponType: j.weapon, rarity: 'legendary', base: `${j.weapon}-${arch}-2`, jw: `J-${j.id}` };
}

/** 전설 무기 전부 (목록 · 엑셀) */
export const allLegendSkills = () => [...TABLE.values()].map((d) => ({ ...d, motion: motion(d), moves: [APPROACH[d.cat][d.parts[0]].nm, ATTACK[d.cat][d.parts[1]].nm, FINISH[d.parts[2]].nm], weapon: legendWeaponStub(d.id), auto: legendAutoByKey(`lg:${d.id}:${d.lv}`) }));
