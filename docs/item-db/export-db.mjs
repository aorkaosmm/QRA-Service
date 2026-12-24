// 게임 코드(desktop/src/core)의 장비 · 옵션 · 사냥터 표를 엑셀용 JSON 으로 뽑는다.
//   node docs/item-db/export-db.mjs <out.json>
// 엑셀은 make_xlsx.py 가 이 JSON 으로 만든다 (README 참고). 값은 게임이 실제로 쓰는 표 그대로.
import { allLegendSkills, LEGEND_MECHS, LEGEND_THEMES, VOLUME_LABELS } from '../../desktop/src/core/legend-skills.js';
import { writeFileSync } from 'node:fs';
import {
  BASES, AFFIXES, UNIQUES, SETS, SET_PIECES, RAID_SETS, RAID_PIECES, JOB_WEAPONS, THEMES, CAT_LABELS,
  TIER_REQ, TIER_LV, tierOdds, RARITY_ILVL, SOURCE_ILVL, ILVL_JITTER, ILVL_MAX, itemPower, baseById, themeById, setById, itemDbCounts,
} from '../../desktop/src/core/item-db.js';
import { RARITY_BASE } from '../../desktop/src/core/items.js';
import { MOD_DEFS, modText } from '../../desktop/src/core/mods.js';
import { RARITIES, RARITY_ORDER, PITY, SLOTS, RAID_GEAR_MULT } from '../../desktop/src/core/constants.js';
import { JOBS, jobPathName } from '../../desktop/src/core/jobs.js';
import {
  FIELD_STAGES, FIELD_KILL_TARGET, ONE_SHOT_SEC, ELITE_WORTH, MONSTER_PROJ, BOSS_SKILL_KINDS,
} from '../../desktop/src/core/field-stages.js';

const out = process.argv[2];
if (!out) throw new Error('usage: node export-db.mjs <out.json>');

const catLabel = (c) => CAT_LABELS[c] || c;
const ARCH_LABEL = {
  slime: '슬라임형', mush: '버섯형', plant: '식물형', beast: '짐승형', imp: '소인형', crab: '갑각형', golem: '골렘형', ghost: '유령형', bat: '박쥐형', knight: '기사형',
};
const slotLabel = (s) => (SLOTS[s] && SLOTS[s].label) || s;
const num = (v) => (Math.abs(v) >= 100 || Number.isInteger(v) ? Math.round(v) : Math.round(v * 10) / 10);

/** 범위 옵션 글자: 공격력 +15~25%, 재사용 대기시간 감소 8~10% */
function rangeText(k, lo, hi) {
  const d = MOD_DEFS[k];
  if (!d) return `${k} ${lo}~${hi}`;
  const a = num(lo);
  const b = num(hi);
  const v = a === b ? `${a}` : `${a}~${b}`;
  if (k === 'cdr') return `${d.label} ${v}%`;
  return `${d.label} +${v}${d.unit}`;
}

/** 정해진 옵션(유니크 · 세트 · 직업 무기): 고정 수치(f)는 그 장비 요구 레벨의 아이템 힘에 비례 */
function fixedText(d, lv) {
  const star = d.x ? '★ ' : '';
  if (d.f) {
    const p = itemPower(lv);
    return `${star}${rangeText(d.k, Math.max(1, Math.round(p * d.f[0])), Math.max(1, Math.round(p * d.f[1])))} (레벨 비례)`;
  }
  return `${star}${rangeText(d.k, d.lo, d.hi)}`;
}
const bonusText = (b) => (b ? Object.entries(b).map(([k, v]) => modText(k, v)).join(', ') : '');
const jobName = (id) => (JOBS[id] ? JOBS[id].name : id);

/** 장비를 얻는 곳 (화면 글자와 같게) */
const SOURCE_NAMES = {
  quest: '임무 보상', shop: '상점 상자', field: '사냥터 드랍', auction: '경매장', admin: '관리자',
  perfect: '퍼펙트 데이', levelup: '레벨 달성 보상', fieldStage: '사냥터 보스', fieldBoss: '필드 보스', job: '전직 기념', raid: '레이드',
};
/** 티어 확률 표에 넣을 아이템 레벨 */
const ODDS_LEVELS = [1, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 85, 90, 95, 100];
const AFFIX_COUNT = {
  common: '없음 (바탕 기본 옵션만)',
  uncommon: '1개 (접두 또는 접미)',
  rare: '1~2개 (접두 1 + 접미 1: 50%, 접두만 25%, 접미만 25%)',
  epic: '3~6개 (3개 30% · 4개 40% · 5개 22% · 6개 8%, 접두 · 접미 각 최대 3)',
  legendary: '유니크(고정 옵션 + ★ 고유 옵션) 또는 세트 장비(25%)',
};

const data = {
  counts: itemDbCounts(),
  killTarget: FIELD_KILL_TARGET,
  oneShotSec: ONE_SHOT_SEC,
  eliteWorth: ELITE_WORTH,
  raidGearMult: RAID_GEAR_MULT,
  pity: PITY,
  rarities: RARITY_ORDER.map((k) => ({
    key: k, label: RARITIES[k].label, weight: RARITIES[k].weight, statMult: RARITIES[k].mult, baseMult: RARITY_BASE[k],
    sell: RARITIES[k].sell, color: RARITIES[k].color, affixes: AFFIX_COUNT[k],
  })),
  tiers: TIER_REQ.map((req, i) => ({ tier: i + 1, req, flatLv: TIER_LV[i], flatPower: Math.round(itemPower(TIER_LV[i]) * 10) / 10 })),
  tierOdds: ODDS_LEVELS.map((ilvl) => ({ ilvl, odds: tierOdds(ilvl).map((p) => Math.round(p * 10000) / 10000) })),
  ilvl: {
    max: ILVL_MAX,
    jitter: ILVL_JITTER,
    rarity: RARITY_ORDER.map((k) => ({ label: RARITIES[k].label, bonus: RARITY_ILVL[k] || 0 })),
    source: Object.entries(SOURCE_NAMES).map(([k, label]) => ({ key: k, label, bonus: SOURCE_ILVL[k] || 0 })),
  },
  mods: Object.entries(MOD_DEFS).map(([k, d]) => ({
    k, label: d.label, unit: d.unit === '%' ? '%' : '고정', group: { offense: '공격', defense: '방어', utility: '편의' }[d.group] || d.group,
    cap: d.cap ?? '', local: d.local ? '이 장비 능력치에 곱함' : '',
  })),
  bases: BASES.map((b) => ({
    id: b.id, cat: catLabel(b.cat), slot: slotLabel(b.slot), name: b.name, arch: b.arch, grade: b.grade + 1, req: b.req,
    implicit: modText(b.implicit.k, b.implicit.v), atk: b.prof.atk, def: b.prof.def, hp: b.prof.hp, luck: b.prof.luck, mat: b.mat,
  })),
  affixes: AFFIXES.map((a) => ({
    id: a.id, fam: a.fam, kind: a.kind === 'p' ? '접두' : '접미', stat: MOD_DEFS[a.k].label + (MOD_DEFS[a.k].local ? ' (이 장비)' : ''),
    name: a.name, tier: a.tier, req: a.req, lo: a.lo, hi: a.hi, unit: MOD_DEFS[a.k].unit === '%' ? '%' : '',
    text: rangeText(a.k, a.lo, a.hi), cats: a.cats.map(catLabel).join(', '),
  })),
  legendSkills: allLegendSkills().map((x) => ({
    id: x.id, weapon: x.weapon.name, cat: CAT_LABELS[x.cat] || x.cat, lv: x.lv, theme: (THEMES.find((t) => t.id === x.theme) || {}).label || x.theme,
    kind: x.weapon.uid ? '유니크' : x.weapon.raid ? '레이드' : '세트', name: x.name, move: x.auto.label, desc: LEGEND_MECHS[x.mech].desc.replace('{p}', `공격력의 ${Math.round(x.auto.mult * 100)}%`),
    mult: x.auto.mult, cd: x.auto.cd, effect: LEGEND_THEMES[x.theme].fxLabel, scale: x.auto.scale, vol: VOLUME_LABELS[x.auto.vol],
  })),
  uniques: UNIQUES.map((u) => ({
    id: u.id, name: u.name, cat: catLabel(u.cat), slot: slotLabel(baseById(u.base).slot), base: baseById(u.base).name, lv: u.lv,
    theme: (themeById(u.theme) || {}).label || u.theme, mods: u.mods.map((d) => fixedText(d, u.lv)), flavor: u.flavor || '',
  })),
  sets: SETS.map((s) => ({
    id: s.id, name: s.name, cls: jobName(s.cls), weapon: catLabel(s.weapon), theme: (themeById(s.theme) || {}).label || s.theme, lv: s.lv,
    bonus2: bonusText(s.bonus[2]), bonus4: bonusText(s.bonus[4]), pieces: s.pieces.map((p) => p.name).join(', '),
  })),
  setPieces: SET_PIECES.map((p) => ({
    id: p.id, set: setById(p.set).name, slot: slotLabel(p.slot), cat: catLabel(p.cat), name: p.name, base: baseById(p.base).name, lv: p.lv,
    mods: p.mods.map((d) => fixedText(d, p.lv)),
  })),
  raidSets: RAID_SETS.map((s) => ({
    tier: s.tier, name: s.name, boss: s.boss, bonus2: bonusText(s.bonus[2]), bonus4: bonusText(s.bonus[4]), lv: s.pieces[0].lv,
  })),
  raidPieces: RAID_PIECES.map((p) => {
    const set = RAID_SETS.find((s) => s.pieces.includes(p));
    return { id: p.id, tier: set.tier, set: set.name, boss: set.boss, slot: slotLabel(p.slot), cat: catLabel(p.cat), name: p.name, lv: p.lv };
  }),
  jobWeapons: JOB_WEAPONS.map((w) => ({
    id: w.id, job: jobName(w.job), path: jobPathName(pathOf(w.job)), tier: w.tier, cat: catLabel(w.cat), name: w.name, lv: w.lv,
    rarity: RARITIES[w.rarity].label, mods: w.mods.map((d) => fixedText(d, w.lv)),
  })),
  themes: THEMES.map((t) => ({ id: t.id, label: t.label, keys: t.keys.map((k) => MOD_DEFS[k].label).join(', '), special: MOD_DEFS[t.special] ? MOD_DEFS[t.special].label : t.special })),
  stages: FIELD_STAGES.map((st) => ({
    n: st.n, name: st.name, level: st.level, desc: st.desc, itemLevel: st.itemLevel, bossItemLevel: st.bossItemLevel,
    dropChance: st.dropChance, weights: st.weights, bossWeights: st.bossWeights, xpPer100: st.xpPer100, coin: st.coin, coinCap: st.coinCap,
    bossXp: st.bossXp, bossGold: st.bossGold, boss: st.boss.name,
  })),
  monsters: FIELD_STAGES.flatMap((st) => [
    ...st.monsters.map((m) => ({
      stage: st.n, stageName: st.name, kind: m.role === 'ranged' ? '원거리' : '근거리', name: m.name, arch: ARCH_LABEL[m.arch] || m.arch,
      hp: m.hp, atk: Math.round(m.atk * 10) / 10, def: m.def, speed: m.speed ?? 1, range: m.range ?? '', shotCd: m.shotCd ?? '',
      proj: m.proj ? MONSTER_PROJ[m.proj].label : '', skill: '', skillDesc: '',
    })),
    {
      stage: st.n, stageName: st.name, kind: '필드 보스', name: st.boss.name, arch: ARCH_LABEL[st.boss.arch] || st.boss.arch, hp: st.boss.hp, atk: Math.round(st.boss.atk * 10) / 10,
      def: st.boss.def, speed: st.boss.speed ?? 1, range: '', shotCd: '', proj: '',
      skill: `${st.boss.skill.name} (${BOSS_SKILL_KINDS[st.boss.skill.kind] || st.boss.skill.kind}, ${st.boss.skill.cd}초마다)`, skillDesc: st.boss.skill.desc,
    },
  ]),
};

/** 직업 id → 1차부터 그 직업까지 길 */
function pathOf(id) {
  const path = [];
  for (let j = JOBS[id]; j; j = j.parent ? JOBS[j.parent] : null) path.unshift(j.id);
  return path;
}

writeFileSync(out, `${JSON.stringify(data, null, 1)}\n`);
console.log(`exported ${data.bases.length} bases · ${data.affixes.length} affixes · ${data.uniques.length} uniques · ${data.setPieces.length} set pieces · ${data.raidPieces.length} raid pieces · ${data.jobWeapons.length} job weapons · ${data.stages.length} stages`);
