// 장비 데이터베이스 (1,500종 이상): 기본 아이템 210 · 유니크 1,190 · 세트 160 · 레이드 세트 70 · 직업 무기 84
// 옵션 체계는 '접두사 · 접미사 + 아이템 레벨별 티어' 방식 (패스 오브 엑자일 2 참고):
//  - 일반(흰색)은 옵션 없음(바탕의 기본 옵션만), 희귀(파랑)는 옵션 1~2개, 영웅(보라)은 3~6개(접두 · 접미 각각 최대 3개)
//  - 전설(주황)은 이름이 정해진 유니크 또는 세트 장비 (정해진 옵션 + 고유 옵션)
//  - 장비마다 숨은 아이템 레벨(ilvl)이 있다: 떨어진 레벨 + 등급 · 얻은 곳 보너스 + 약간의 흔들림
//  - 옵션마다 티어 T1(가장 좋음) ~ T8. 아이템 레벨이 티어의 요구 레벨 이상이어야 붙고,
//    아이템 레벨에 맞는 티어(가장 높은 티어 ~ 한두 단계 아래)가 가장 잘 붙는다 (tierOdds)
// 이름 · 설명은 모두 이 게임을 위해 새로 지었다.

import { createRng, hashString } from './rng.js';
import { JOBS } from './jobs.js';
import { RAID_BOSSES } from './constants.js';

export const ITEM_CATS = ['sword', 'bow', 'gun', 'staff', 'helmet', 'armor', 'cape'];
export const WEAPON_CATS = ['sword', 'bow', 'gun', 'staff'];
export const ARMOR_CATS = ['helmet', 'armor', 'cape'];
export const CAT_LABELS = { sword: '검', bow: '활', gun: '총', staff: '지팡이', helmet: '투구', armor: '갑옷', cape: '망토' };
/** 장비 → 분류 (무기는 무기 종류) */
export const catOf = (slot, weaponType) => (slot === 'weapon' ? weaponType || 'sword' : slot);
export const slotOfCat = (cat) => (WEAPON_CATS.includes(cat) ? 'weapon' : cat);
/** 아이템 레벨 L 의 기준 힘 */
/**
 * 장비 힘 배율: 홈(룬 · 보석 · 룬워드)이 들어온 만큼 장비 자체 능력치 · 옵션을 낮춘 값 (성장 일정은 시뮬레이터로 맞춘다).
 * 시뮬레이터는 globalThis.__ITEM_POWER__ 로 바꿔 볼 수 있다.
 */
export const ITEM_POWER = typeof globalThis !== 'undefined' && Number(globalThis.__ITEM_POWER__) > 0 ? Number(globalThis.__ITEM_POWER__) : 0.6;
export const itemPower = (L) => (3 + Math.max(1, L) * 1.2) * ITEM_POWER;

/* ── 숨은 아이템 레벨 ─────────────────────────────── */

/** 아이템 레벨 상한 */
export const ILVL_MAX = 100;
/** 등급 보너스: 높은 등급일수록 조금 더 높은 아이템 레벨로 나온다 */
export const RARITY_ILVL = { common: 0, uncommon: 1, rare: 2, epic: 5, legendary: 7 };
/** 얻은 곳 보너스 (없는 곳 = 0: 일정 · 상점 · 사냥터 처치 · 경매장 · 관리자) */
export const SOURCE_ILVL = { perfect: 1, reward: 1, ad: 2, levelup: 2, fieldStage: 2, fieldBoss: 3, job: 3, raid: 4 };
/** 흔들림 (떨어질 때마다 -2 ~ +3) */
export const ILVL_JITTER = [-2, 3];

const clampIlvl = (v) => Math.max(1, Math.min(ILVL_MAX, v));
const ilvlMid = (level, rarity, source) => Math.max(1, Math.round(Number(level) || 1)) + (RARITY_ILVL[rarity] || 0) + (SOURCE_ILVL[source] || 0);

/** 흔들림 없는 아이템 레벨 (예전 장비 · 정해진 장비의 기준값) */
export const itemLevelOf = (level, rarity, source) => clampIlvl(ilvlMid(level, rarity, source));

/** 숨은 아이템 레벨 굴리기: 떨어진 레벨 + 등급 · 얻은 곳 보너스 + 흔들림 (상한 100은 마지막에) */
export function rollItemLevel(rng, level, rarity, source) {
  return clampIlvl(ilvlMid(level, rarity, source) + rng.int(ILVL_JITTER[0], ILVL_JITTER[1]));
}

/* ── 옵션 티어 ─────────────────────────────── */

/** 티어가 붙는 최소 아이템 레벨 (T1 → T8) */
export const TIER_REQ = [75, 60, 47, 36, 26, 17, 8, 1];
/** 고정 수치 옵션의 기준 레벨 (티어 구간의 가운데쯤): 값 = 이 레벨의 아이템 힘 × 배율 */
export const TIER_LV = [92, 67, 53, 41, 31, 21, 12, 5];

/** 아이템 레벨 → 티어 진행도 (T8이 열린 1레벨 = 0, T7 = 1 … T1이 열린 75레벨 = 7, 그 뒤 40레벨마다 +1) */
export function tierProgress(ilvl) {
  const I = Math.max(1, Number(ilvl) || 1);
  for (let i = 0; i < TIER_REQ.length; i++) {
    if (I < TIER_REQ[i]) continue;
    const span = i === 0 ? 40 : TIER_REQ[i - 1] - TIER_REQ[i];
    return 7 - i + (I - TIER_REQ[i]) / span;
  }
  return 0;
}

/**
 * 열린 지 z 티어 지난 티어의 무게: 막 열린 티어(z=0)는 드물게, 한 단계 아래(z≈1~1.5)가 가장 흔하게,
 * 세 단계 넘게 아래인 티어는 붙지 않는다 (가장 낮은 티어만 붙는 일이 없도록)
 */
const DEPTH_W = [[0, 0.35], [0.5, 0.85], [1, 1.1], [1.5, 1.0], [2, 0.6], [2.5, 0.3], [3, 0.12], [3.5, 0.05], [4, 0]];
function depthWeight(z) {
  if (z <= 0) return DEPTH_W[0][1];
  for (let i = 1; i < DEPTH_W.length; i++) {
    const [z1, w1] = DEPTH_W[i];
    if (z <= z1) {
      const [z0, w0] = DEPTH_W[i - 1];
      return w0 + ((w1 - w0) * (z - z0)) / (z1 - z0);
    }
  }
  return 0;
}

/** 아이템 레벨 ilvl 에서 티어별로 붙을 확률 [T1, …, T8] (합 1) */
export function tierOdds(ilvl) {
  const I = Math.max(1, Number(ilvl) || 1);
  const p = tierProgress(I);
  const w = TIER_REQ.map((req, i) => (I >= req ? depthWeight(p - (7 - i)) : 0));
  const sum = w.reduce((a, b) => a + b, 0) || 1;
  return w.map((x) => x / sum);
}

/**
 * 옵션 열쇠별 값의 범위.
 *  - flat(고정 수치) = 티어 기준 레벨(TIER_LV)의 아이템 힘 × 배율 → 그 레벨 장비 바탕 능력치의 약 20~30%
 *  - 퍼센트 = T8 · T1 범위 사이를 티어마다 고르게 나눈다 (T8도 T1의 약 1/4~1/3은 된다)
 */
export const KEY_RANGE = {
  atk: { flat: [0.3, 0.45] },
  def: { flat: [0.2, 0.3] },
  hp: { flat: [0.9, 1.35] },
  luck: { flat: [0.14, 0.21] },
  fire: { flat: [0.34, 0.52] },
  cold: { flat: [0.34, 0.52] },
  lightning: { flat: [0.34, 0.52] },
  atkLocal: { t8: [10, 15], t1: [62, 72] },
  defLocal: { t8: [10, 15], t1: [62, 72] },
  hpLocal: { t8: [10, 15], t1: [62, 72] },
  atkPct: { t8: [3, 5], t1: [20, 24] },
  defPct: { t8: [3, 5], t1: [20, 24] },
  hpPct: { t8: [3, 5], t1: [20, 24] },
  luckPct: { t8: [5, 8], t1: [26, 30] },
  crit: { t8: [1.5, 2], t1: [6.5, 7.5] },
  critDmg: { t8: [8, 12], t1: [40, 46] },
  aspd: { t8: [3, 5], t1: [18, 21] },
  skillDmg: { t8: [5, 8], t1: [32, 36] },
  cdr: { t8: [2, 3], t1: [10, 12] },
  multicast: { t8: [2, 4], t1: [12, 14] },
  boss: { t8: [5, 7], t1: [24, 28] },
  range: { t8: [3, 5], t1: [12, 14] },
  leech: { t8: [0.4, 0.6], t1: [2.4, 2.8] },
  regen: { t8: [0.3, 0.4], t1: [1.5, 1.8] },
  dodge: { t8: [2, 3], t1: [10, 12] },
  onKill: { t8: [1, 1.5], t1: [5, 6] },
  move: { t8: [3, 4], t1: [11, 13] },
  drop: { t8: [3, 4], t1: [12, 14] },
  gold: { t8: [5, 7], t1: [24, 28] },
  xp: { t8: [2, 3], t1: [10, 12] },
};

/** 값 반올림: 고정 수치 · 5 이상은 정수, 작은 퍼센트는 소수 한 자리 */
export function roundVal(k, v) {
  const r = KEY_RANGE[k];
  if ((r && r.flat) || Math.abs(v) >= 5) return Math.round(v);
  return Math.round(v * 10) / 10;
}

/** 티어(1~8)의 값 범위 [lo, hi] */
export function tierRange(k, tier) {
  const r = KEY_RANGE[k];
  const i = Math.max(1, Math.min(8, tier)) - 1;
  if (r.flat) {
    const p = itemPower(TIER_LV[i]);
    return [Math.max(1, Math.round(p * r.flat[0])), Math.max(1, Math.round(p * r.flat[1]))];
  }
  const u = (7 - i) / 7; // T8 = 0, T1 = 1
  const lo = (r.t8[0] + (r.t1[0] - r.t8[0]) * u) * ITEM_POWER;
  const hi = (r.t8[1] + (r.t1[1] - r.t8[1]) * u) * ITEM_POWER;
  return [roundVal(k, Math.max(0.1, lo)), roundVal(k, Math.max(0.1, hi))];
}

/** 아이템 레벨 L 에서 붙을 수 있는 가장 높은 티어 */
export function bestTier(L) {
  for (let i = 0; i < TIER_REQ.length; i++) if (L >= TIER_REQ[i]) return i + 1;
  return 8;
}

/* ── 접두사 · 접미사 ─────────────────────────────── */

const W = WEAPON_CATS;
const RANGED = ['bow', 'gun', 'staff'];
/** [id, 접두(p)/접미(s), 옵션 열쇠, 이름(낮은 · 중간 · 높은 티어), 붙는 분류] */
const FAMILIES = [
  ['sharp', 'p', 'atk', ['날 선', '예리한', '서슬 퍼런'], W],
  ['cruel', 'p', 'atkLocal', ['잔혹한', '무자비한', '학살자의'], W],
  ['fiery', 'p', 'fire', ['그을린', '불타는', '작열하는'], W],
  ['icy', 'p', 'cold', ['서늘한', '얼어붙은', '혹한의'], W],
  ['shock', 'p', 'lightning', ['따끔한', '번뜩이는', '뇌명의'], W],
  ['vamp', 'p', 'leech', ['거머리', '흡혈의', '피에 굶주린'], W],
  ['sturdy', 'p', 'def', ['단단한', '견고한', '철벽의'], ['helmet', 'armor', 'cape']],
  ['plated', 'p', 'defLocal', ['보강된', '강철 같은', '금강의'], ['helmet', 'armor']],
  ['healthy', 'p', 'hp', ['건강한', '강인한', '거인의'], ['helmet', 'armor', 'cape']],
  ['vital', 'p', 'hpLocal', ['생기 있는', '활력의', '불사의'], ['armor']],
  ['robust', 'p', 'hpPct', ['든든한', '굳건한', '태산 같은'], ['helmet', 'armor']],
  ['fierce', 'p', 'atkPct', ['사나운', '흉포한', '광폭한'], ['helmet', 'cape']],
  ['mystic', 'p', 'skillDmg', ['신비한', '주문술사의', '대마도사의'], ['staff', 'helmet', 'cape']],
  ['precise', 's', 'crit', ['정밀함의', '매눈의', '명궁의'], [...W, 'helmet', 'cape']],
  ['ruin', 's', 'critDmg', ['파괴의', '파멸의', '종말의'], [...W, 'cape']],
  ['haste', 's', 'aspd', ['신속의', '질풍의', '섬광의'], [...W, 'cape']],
  ['fortune', 's', 'luck', ['행운의', '복덩이의', '여신의'], ['helmet', 'armor', 'cape']],
  ['renewal', 's', 'regen', ['회복의', '재생의', '불사조의'], ['helmet', 'armor']],
  ['evasion', 's', 'dodge', ['바람의', '그림자의', '유령의'], ['armor', 'cape']],
  ['treasure', 's', 'drop', ['보물의', '탐험가의', '약탈자의'], ['helmet', 'cape']],
  ['wealth', 's', 'gold', ['동전의', '황금의', '왕실 금고의'], ['helmet', 'armor', 'cape']],
  ['giant', 's', 'boss', ['사냥의', '거인 사냥의', '용 사냥의'], W],
  ['time', 's', 'cdr', ['시간의', '영겁의', '시공의'], ['staff', 'helmet']],
  ['travel', 's', 'move', ['여행자의', '방랑자의', '순례자의'], ['armor', 'cape']],
  ['reach', 's', 'range', ['먼 곳의', '수평선의', '저 너머의'], RANGED],
  ['scholar', 's', 'xp', ['배움의', '학자의', '현자의'], ['helmet']],
  ['feast', 's', 'onKill', ['사냥감의', '포식자의', '아귀의'], W],
];

/** 접두 · 접미 옵션 표 (티어마다 한 줄): 216줄 */
export const AFFIXES = [];
for (const [fam, kind, k, names, cats] of FAMILIES) {
  for (let t = 1; t <= 8; t++) {
    const [lo, hi] = tierRange(k, t);
    AFFIXES.push({ id: `${fam}${t}`, fam, kind, k, tier: t, name: names[t <= 2 ? 2 : t <= 5 ? 1 : 0], req: TIER_REQ[t - 1], lo, hi, cats: [...cats] });
  }
}
export const AFFIX_FAMILIES = FAMILIES.map(([fam, kind, k, names, cats]) => ({ fam, kind, k, names, cats }));
export const affixById = (id) => AFFIXES.find((a) => a.id === id) || null;

/* ── 기본 아이템 (바탕) ─────────────────────────────── */

/**
 * 분류마다 바탕 10종 × 재질 3단계 = 30종. [이름, 요구 레벨, 능력치 배율, 기본 옵션(열쇠, 1단계 값)]
 * 재질이 오를 때마다 요구 레벨 +30, 능력치 +6%, 기본 옵션 ×1.5 · ×2
 */
const ARCH = {
  sword: [
    ['숏소드', 1, { atk: 0.92 }, ['aspd', 4]], ['롱소드', 3, { atk: 1 }, ['atkPct', 4]], ['브로드소드', 6, { atk: 1.02, hp: 0.15 }, ['defPct', 4]],
    ['세이버', 9, { atk: 0.96 }, ['crit', 2]], ['시미터', 12, { atk: 0.96 }, ['aspd', 6]], ['에스톡', 15, { atk: 1 }, ['critDmg', 10]],
    ['카타나', 18, { atk: 1.04 }, ['crit', 3]], ['바스타드 소드', 21, { atk: 1.08 }, ['atkPct', 6]], ['클레이모어', 24, { atk: 1.16 }, ['boss', 6]],
    ['플랑베르주', 27, { atk: 1.12 }, ['leech', 0.8]],
  ],
  bow: [
    ['단궁', 1, { atk: 0.92 }, ['crit', 2]], ['사냥활', 3, { atk: 0.96 }, ['range', 5]], ['장궁', 6, { atk: 1 }, ['range', 8]],
    ['복합궁', 9, { atk: 1.02 }, ['atkPct', 5]], ['각궁', 12, { atk: 1 }, ['crit', 3]], ['반곡궁', 15, { atk: 1 }, ['aspd', 6]],
    ['전투활', 18, { atk: 1.06 }, ['atkPct', 6]], ['연궁', 21, { atk: 0.98 }, ['aspd', 8]], ['대궁', 24, { atk: 1.14 }, ['critDmg', 12]],
    ['뿔활', 27, { atk: 1.08 }, ['crit', 4]],
  ],
  gun: [
    ['화승총', 1, { atk: 0.94 }, ['atkPct', 4]], ['권총', 3, { atk: 0.9 }, ['aspd', 6]], ['리볼버', 6, { atk: 0.96 }, ['crit', 2]],
    ['머스킷', 9, { atk: 1.06 }, ['range', 8]], ['데린저', 12, { atk: 0.9 }, ['aspd', 8]], ['카빈', 15, { atk: 1.02 }, ['atkPct', 6]],
    ['블런더버스', 18, { atk: 1.12 }, ['critDmg', 12]], ['연발총', 21, { atk: 0.98 }, ['aspd', 10]], ['저격총', 24, { atk: 1.14 }, ['range', 12]],
    ['핸드캐논', 27, { atk: 1.18 }, ['boss', 8]],
  ],
  staff: [
    ['지팡이', 1, { atk: 0.92, hp: 0.2 }, ['skillDmg', 6]], ['완드', 3, { atk: 0.9 }, ['cdr', 2]], ['마도봉', 6, { atk: 0.96 }, ['skillDmg', 8]],
    ['수정 지팡이', 9, { atk: 0.94, luck: 1.3 }, ['luckPct', 6]], ['룬 지팡이', 12, { atk: 1 }, ['skillDmg', 10]], ['뼈 완드', 15, { atk: 0.96 }, ['leech', 0.8]],
    ['셉터', 18, { atk: 1.02, hp: 0.3 }, ['hpPct', 5]], ['별 지팡이', 21, { atk: 1 }, ['cdr', 4]], ['대마도사의 홀', 24, { atk: 1.06 }, ['skillDmg', 12]],
    ['현자의 지팡이', 27, { atk: 1.02 }, ['xp', 5]],
  ],
  helmet: [
    ['가죽 모자', 1, { def: 0.8, hp: 0.9 }, ['dodge', 2]], ['두건', 3, { def: 0.7, hp: 0.9, luck: 1 }, ['luckPct', 4]], ['철모', 6, { def: 1.1 }, ['defPct', 4]],
    ['사슬 코이프', 9, { def: 1, hp: 1.1 }, ['hpPct', 4]], ['바이저 투구', 12, { def: 1.2 }, ['defPct', 6]], ['뿔 투구', 15, { def: 1, atk: 1 }, ['atkPct', 3]],
    ['서클릿', 18, { def: 0.7, hp: 0.9 }, ['skillDmg', 6]], ['그레이트 헬름', 21, { def: 1.25, hp: 1.1 }, ['hpPct', 6]], ['가면', 24, { def: 0.9 }, ['crit', 3]],
    ['왕관', 27, { def: 0.9, hp: 1 }, ['drop', 6]],
  ],
  armor: [
    ['누빈 옷', 1, { def: 0.8, hp: 1.05 }, ['hpPct', 3]], ['가죽 갑옷', 3, { def: 0.9 }, ['dodge', 3]], ['사슬 갑옷', 6, { def: 1.1 }, ['defPct', 5]],
    ['비늘 갑옷', 9, { def: 1.05, hp: 1.1 }, ['hpPct', 5]], ['브리간딘', 12, { def: 1.15 }, ['defPct', 6]], ['수도사 로브', 15, { def: 0.75, hp: 1.1 }, ['skillDmg', 6]],
    ['반판금 갑옷', 18, { def: 1.2 }, ['defPct', 8]], ['판금 갑옷', 21, { def: 1.3, hp: 1.05 }, ['hpPct', 8]], ['마법사 로브', 24, { def: 0.75, hp: 1.15 }, ['cdr', 4]],
    ['용비늘 갑옷', 27, { def: 1.25, hp: 1.15 }, ['regen', 0.6]],
  ],
  cape: [
    ['여행자 망토', 1, { luck: 1, atk: 1 }, ['move', 5]], ['사냥꾼 외투', 3, { luck: 0.9, atk: 1.2 }, ['crit', 2]], ['비단 망토', 6, { luck: 1.3 }, ['luckPct', 5]],
    ['깃털 망토', 9, { luck: 1 }, ['dodge', 3]], ['기사 망토', 12, { luck: 0.9, def: 1 }, ['defPct', 4]], ['그림자 망토', 15, { luck: 1, atk: 1.1 }, ['critDmg', 8]],
    ['마법사 망토', 18, { luck: 1.1 }, ['skillDmg', 6]], ['성기사 망토', 21, { luck: 0.9 }, ['regen', 0.5]], ['왕실 망토', 24, { luck: 1.2 }, ['gold', 8]],
    ['날개 망토', 27, { luck: 1, atk: 1.1 }, ['aspd', 5]],
  ],
};
const MATERIALS = {
  sword: ['철', '강철', '미스릴'], bow: ['참나무', '흑단', '세계수'], gun: ['청동', '강철', '오리하르콘'], staff: ['물푸레', '월장석', '성운'],
  helmet: ['', '정예', '고대'], armor: ['', '정예', '고대'], cape: ['', '정예', '고대'],
};

/** 기본 아이템 210종 */
export const BASES = [];
for (const cat of ITEM_CATS) {
  ARCH[cat].forEach(([name, req, prof, imp], ai) => {
    for (let m = 0; m < 3; m++) {
      const mat = MATERIALS[cat][m];
      const iv = roundVal(imp[0], imp[1] * [1, 1.5, 2][m]);
      BASES.push({
        id: `${cat}-${ai}-${m}`, cat, slot: slotOfCat(cat), name: mat ? `${mat} ${name}` : name, arch: name, grade: m,
        req: Math.min(90, req + m * 30), prof: { atk: 1, def: 1, hp: 1, luck: 1, ...prof }, mat: 1 + 0.06 * m,
        implicit: { k: imp[0], v: iv },
      });
    }
  });
}
const BASE_BY_ID = new Map(BASES.map((b) => [b.id, b]));
export const baseById = (id) => BASE_BY_ID.get(id) || null;
/** 이 분류에서 레벨 L 에 나올 수 있는 바탕 (요구 레벨 이하) */
export const basesFor = (cat, L) => BASES.filter((b) => b.cat === cat && b.req <= Math.max(1, L));

/* ── 영웅(보라) 장비 무작위 이름 ─────────────────────────────── */

export const RARE_NAME_A = ['폭풍', '피', '서리', '재앙', '심연', '황혼', '번개', '그림자', '맹독', '태양', '달', '별', '죽음', '분노', '용', '늑대',
  '까마귀', '해골', '뼈', '불꽃', '얼음', '바람', '대지', '강철', '수정', '유령', '악몽', '저주', '영혼', '천둥', '안개', '파멸', '고통', '광기',
  '혼돈', '여명', '밤', '사냥', '전쟁', '침묵'];
export const RARE_NAME_B = {
  sword: ['송곳니', '이빨', '칼날', '비명', '손톱', '가시', '절단기', '심판', '종말', '갈망', '분쇄자', '처형자'],
  bow: ['시위', '깃털', '날개', '궤적', '휘파람', '속삭임', '사냥꾼', '파수꾼', '추적자', '화살비', '눈', '뿔'],
  gun: ['포효', '천둥', '총성', '굉음', '선고', '심판', '불씨', '연기', '방아쇠', '파열', '경고', '탄식'],
  staff: ['지팡이', '홀', '뿌리', '가지', '등불', '주문', '예언', '수수께끼', '촛불', '열쇠', '파문', '환영'],
  helmet: ['왕관', '가면', '시선', '후광', '뿔', '투구', '머리', '눈', '생각', '꿈', '관', '면갑'],
  armor: ['갑주', '비늘', '껍질', '성벽', '요새', '외피', '방벽', '갑각', '보루', '수의', '망루', '심장'],
  cape: ['망토', '날개', '장막', '그림자', '휘장', '깃발', '베일', '안개', '노을', '물결', '자락', '여운'],
};

/* ── 유니크 ─────────────────────────────── */

/** 유니크 옵션 묶음(테마) */
export const THEMES = [
  { id: 'berserk', label: '광전', keys: ['atkLocal', 'aspd', 'leech', 'critDmg', 'atkPct'], special: 'onKill' },
  { id: 'guard', label: '수호', keys: ['defLocal', 'hpPct', 'regen', 'dodge', 'hp', 'def'], special: 'hpPct' },
  { id: 'hunter', label: '사냥꾼', keys: ['crit', 'critDmg', 'range', 'aspd', 'atk'], special: 'critDmg' },
  { id: 'arcane', label: '마도', keys: ['skillDmg', 'cdr', 'luckPct', 'atkPct'], special: 'multicast' },
  { id: 'gold', label: '황금', keys: ['gold', 'drop', 'luck', 'xp'], special: 'drop' },
  { id: 'giant', label: '거인 사냥', keys: ['boss', 'atkPct', 'critDmg', 'atk'], special: 'boss' },
  { id: 'wind', label: '질풍', keys: ['aspd', 'move', 'dodge', 'crit'], special: 'aspd' },
  { id: 'fire', label: '화염', keys: ['fire', 'atkPct', 'critDmg', 'skillDmg'], special: 'fire' },
  { id: 'frost', label: '서리', keys: ['cold', 'defPct', 'cdr', 'hpPct'], special: 'cold' },
  { id: 'storm', label: '뇌전', keys: ['lightning', 'crit', 'aspd', 'skillDmg'], special: 'lightning' },
  { id: 'life', label: '생명', keys: ['hp', 'hpPct', 'regen', 'leech'], special: 'onKill' },
  { id: 'shadow', label: '그림자', keys: ['dodge', 'critDmg', 'crit', 'move'], special: 'dodge' },
  { id: 'holy', label: '성스러움', keys: ['regen', 'defPct', 'skillDmg', 'hpPct'], special: 'regen' },
  { id: 'scholar', label: '학자', keys: ['xp', 'skillDmg', 'cdr', 'luck'], special: 'xp' },
  { id: 'blood', label: '피', keys: ['leech', 'atkPct', 'hpPct', 'critDmg'], special: 'leech' },
  { id: 'star', label: '별', keys: ['luckPct', 'crit', 'drop', 'skillDmg'], special: 'multicast' },
];
const THEME_BY_ID = Object.fromEntries(THEMES.map((t) => [t.id, t]));
export const themeById = (id) => THEME_BY_ID[id] || null;

/** 이 분류에 붙을 수 있는 열쇠인지 (유니크 · 세트) */
function keyFits(k, cat) {
  if (k === 'atkLocal') return W.includes(cat);
  if (k === 'defLocal') return cat === 'helmet' || cat === 'armor';
  if (k === 'hpLocal') return cat === 'armor';
  if (k === 'range') return RANGED.includes(cat);
  return true;
}

const EPITHETS = ['잿빛', '핏빛', '달빛', '별빛', '서리', '폭풍', '황혼', '새벽', '심연', '칠흑', '황금', '백은', '흑철', '비취', '홍옥', '청람',
  '자수정', '영원', '망각', '침묵', '울부짖는', '잠든', '깨어난', '부서진', '저주받은', '축복받은', '굶주린', '타오르는', '얼어붙은', '번개 치는',
  '속삭이는', '노래하는', '춤추는', '떠도는', '잊힌', '버려진', '불멸의', '이름 없는', '고독한', '광기의', '절망의', '희망의', '맹세의', '복수의',
  '심판의', '구원의', '종말의', '태초의', '여명의', '황야의', '사막의', '설원의', '화산의', '바다의', '하늘의', '대지의', '숲의', '늪의', '유령의',
  '망자의', '왕의', '여왕의', '기사의', '방랑자의', '사냥꾼의', '현자의', '광대의', '도둑의', '순례자의', '용의', '늑대의', '까마귀의', '뱀의',
  '사자의', '독수리의', '거미의', '박쥐의', '고래의', '여우의', '곰의', '올빼미의', '나비의', '전갈의', '불나방의', '반딧불의', '천둥의', '안개의',
  '그림자의', '빛의', '피의'];
const NOUNS = {
  sword: ['송곳니', '이빨', '칼날', '맹세', '단죄', '비명', '서약', '결의', '손톱', '가시', '낫', '심장', '눈물', '분노', '침묵', '노래', '약속',
    '최후', '첫걸음', '그림자', '불꽃', '번개'],
  bow: ['시위', '깃', '날개', '속삭임', '궤적', '노래', '한숨', '바람', '별똥별', '눈', '사냥', '추격', '달', '휘파람', '메아리', '가지', '뿔',
    '화살촉', '지평선', '숨결', '파수꾼', '고요'],
  gun: ['포효', '천둥', '심판', '비명', '불꽃', '총성', '숨결', '종소리', '탄식', '메아리', '최후통첩', '결투', '방아쇠', '화약', '연기', '굉음',
    '경고', '선고', '불씨', '증언', '작별', '맹세'],
  staff: ['지팡이', '홀', '뿌리', '가지', '등불', '눈물', '별', '꿈', '지혜', '기도', '주문', '수수께끼', '촛불', '나침반', '열쇠', '서고', '예언',
    '잔영', '불씨', '고요', '파문', '심지'],
  helmet: ['왕관', '관', '가면', '시선', '투구', '후광', '뿔', '머리띠', '눈', '기억', '생각', '꿈', '맹세', '얼굴', '침묵', '면류관', '이마',
    '깃털', '왕좌', '사색', '각성', '환영'],
  armor: ['갑주', '흉갑', '비늘', '껍질', '성벽', '심장', '가죽', '피부', '요새', '수의', '외피', '맹세', '방벽', '갑각', '뼈대', '보루', '품',
    '의지', '고동', '등딱지', '망루', '안식처'],
  cape: ['망토', '날개', '장막', '그림자', '외투', '휘장', '깃발', '베일', '밤', '안개', '노을', '바람', '자락', '물결', '커튼', '어스름', '숨결',
    '오로라', '은하', '궤적', '흔적', '여운'],
};
const HEROES = ['벨노르', '세라딘', '토르반', '바르크', '리센', '오렐', '노아르', '다리엔', '아스텔', '루멘', '그라샤', '데르온', '미라엘', '이소르',
  '루크렌', '자하르', '시엔', '카산', '에스펠', '로웬', '테오', '아이라', '한솔', '다온', '서린', '라온', '가람', '누리', '해솔', '별하', '이든',
  '마루', '보람', '나래', '도담', '아라', '시아', '하랑', '로아', '단비'];
const PLACES = ['잿빛 고원', '가라앉은 왕국', '서리 협곡', '불타는 사막', '고요한 늪', '별이 떨어진 언덕', '무너진 성채', '안개 항구', '거미 숲',
  '용의 무덤', '바람의 탑', '달빛 호수', '구리 광산', '잊힌 신전', '해적 만', '황금 시장', '얼음 동굴', '붉은 협곡', '은빛 강', '흑요석 산맥',
  '유령 마을', '첫눈 마을', '천둥 평원', '새벽 언덕', '버섯 골짜기', '소금 평원', '구름 정원', '등대 섬', '종이 도서관', '시계탑 도시',
  '여우 고개', '꽃잎 계곡', '유리 사막', '고래 무덤', '벼락 숲', '왕의 길', '동굴 시장', '별빛 대장간', '눈보라 요새', '마지막 여관'];

/** 받침 있으면 a, 없으면 b (을/를 · 으로/로) */
function josa(word, a, b) {
  const c = word.charCodeAt(word.length - 1);
  if (c < 0xac00 || c > 0xd7a3) return b;
  const jong = (c - 0xac00) % 28;
  if (a === '으로' && jong === 8) return b;
  return jong ? a : b;
}
const FLAVORS = [
  (p) => `${p}의 대장장이가 마지막으로 남긴 걸작.`,
  (p) => `${p}에서 발견되었을 때, 아직 따뜻했다.`,
  (p) => `주인을 여럿 갈아 치운 끝에 ${p}에 잠들어 있었다.`,
  (p) => `${p} 사람들은 이 이름을 함부로 부르지 않는다.`,
  (p) => `밤이 되면 ${p} 쪽으로 희미하게 빛난다.`,
  (p) => `${p}의 전설에 따르면, 이것은 한 번도 진 적이 없다.`,
  (p) => `${p}에서 온 상인은 이것만은 팔지 않겠다고 했다.`,
  (p) => `쥘 때마다 ${p}의 바람 냄새가 난다.`,
  (p) => `${p}${josa(p, '을', '를')} 지키던 이의 유품.`,
  (p) => `${p}에 떨어진 별의 조각으로 만들었다고 한다.`,
  (p) => `${p}의 아이들은 이 이야기를 들으며 잠든다.`,
  (p) => `오래전 ${p}에서 맺은 약속이 깃들어 있다.`,
  (p) => `${p}의 왕이 신하에게 내린 마지막 선물.`,
  (p) => `${p} 너머에서 누군가 아직 이것을 찾고 있다.`,
  (p) => `${p}의 폭풍 속에서도 빛을 잃지 않았다.`,
  (p) => `이것을 만든 장인은 ${p}${josa(p, '으로', '로')} 떠났다.`,
  (p) => `${p}의 기록에는 이름만 남아 있다.`,
  (p) => `${p}에서 백 번의 겨울을 견뎠다.`,
  (p) => `${p}의 노래 속에 이 물건이 나온다.`,
  (p) => `${p}의 수호자가 잠들기 전 마지막으로 쥔 것.`,
  (p) => `${p}에서는 이것을 본 날을 축제로 삼는다.`,
  (p) => `${p}의 지도 한구석에 이 이름이 적혀 있다.`,
  (p) => `${p}의 노인들은 이것이 스스로 주인을 고른다고 말한다.`,
  (p) => `${p}에서 돌아온 자는 이것 하나만 들고 있었다.`,
  (p) => `${p}의 경매에서 한 번도 낙찰된 적이 없다.`,
  (p) => `${p}의 첫 번째 아침에 만들어졌다고 전해진다.`,
  (p) => `한때 ${p}의 성문 위에 걸려 있었다.`,
  (p) => `${p}의 별자리 하나가 이것을 닮았다.`,
  (p) => `${p}의 시인이 이것에 바친 시는 아직 끝나지 않았다.`,
  (p) => `${p}에서 이것을 잃어버린 자는 아직 웃지 못한다.`,
];

/** 유니크 옵션 정의: 퍼센트는 정해진 범위, 고정 수치는 아이템 힘 배율(떨어질 때의 레벨로 정해짐) */
function uniqueMod(k, lv, boost = 1.2) {
  const r = KEY_RANGE[k];
  if (r.flat) return { k, f: [Math.round(r.flat[0] * boost * 100) / 100, Math.round(r.flat[1] * boost * 100) / 100] };
  const [lo, hi] = tierRange(k, bestTier(lv));
  return { k, lo: roundVal(k, lo * boost), hi: roundVal(k, hi * boost) };
}

const UNIQUE_PER_CAT = 150;
/** 낮은 레벨(Lv1~30) 유니크를 분류마다 20종 더 (앞의 1,050종은 이름 · 번호가 그대로) */
const UNIQUE_LOW_PER_CAT = 20;

/** 유니크 1,190종 (분류마다 150 + 낮은 레벨 20): 이름 · 바탕 · 요구 레벨 · 테마 · 옵션 · 고유 옵션 · 설명 */
export const UNIQUES = (() => {
  let rng = createRng('calendar-rpg-uniques-v1');
  const used = new Set();
  const out = [];
  let flavorIdx = 0;
  const make = (count0, lvOf) => ITEM_CATS.forEach((cat, ci) => {
    const nouns = NOUNS[cat];
    for (let i = 0; i < count0; i++) {
      let name = '';
      for (let tries = 0; tries < 400 && (!name || used.has(name)); tries++) {
        if (rng.chance(0.18)) name = `${rng.pick(HEROES)}의 ${rng.pick(nouns)}`;
        else name = `${rng.pick(EPITHETS)} ${rng.pick(nouns)}`;
      }
      used.add(name);
      const lv = lvOf(i);
      const pool = BASES.filter((b) => b.cat === cat && b.req <= lv);
      const base = pool.length > 3 ? pool.sort((a, b) => b.req - a.req).slice(0, 4)[rng.int(0, 3)] : pool[pool.length - 1] || BASES.find((b) => b.cat === cat);
      const theme = THEMES[(ci * 7 + i * 5 + rng.int(0, 15)) % THEMES.length];
      const keys = theme.keys.filter((k) => keyFits(k, cat));
      const count = lv >= 30 ? 4 : 3;
      const picked = [];
      const order = [...keys];
      for (let a = order.length - 1; a > 0; a--) { const b = Math.floor(rng.next() * (a + 1)); [order[a], order[b]] = [order[b], order[a]]; }
      for (const k of order) if (picked.length < count && !picked.includes(k)) picked.push(k);
      const mods = picked.map((k) => uniqueMod(k, lv));
      const sp = theme.special;
      mods.push({ ...uniqueMod(sp, lv, sp === 'multicast' ? 1.1 : 1.6), x: 1 });
      const place = PLACES[(flavorIdx * 7) % PLACES.length];
      const flavor = FLAVORS[Math.floor((flavorIdx * 7) / PLACES.length) % FLAVORS.length](place);
      flavorIdx += 1;
      out.push({ id: `U${String(out.length + 1).padStart(4, '0')}`, name, cat, base: base.id, lv, theme: theme.id, mods, flavor });
    }
  });
  make(UNIQUE_PER_CAT, (i) => Math.max(1, Math.round(1 + (i * 89) / (UNIQUE_PER_CAT - 1))));
  rng = createRng('calendar-rpg-uniques-low-v1');
  make(UNIQUE_LOW_PER_CAT, (i) => Math.max(1, Math.round(1 + (i * 29) / (UNIQUE_LOW_PER_CAT - 1))));
  return out;
})();
const UNIQUE_BY_ID = new Map(UNIQUES.map((u) => [u.id, u]));
export const uniqueById = (id) => UNIQUE_BY_ID.get(id) || null;
export const uniquesFor = (cat, L) => UNIQUES.filter((u) => u.cat === cat && u.lv <= Math.max(1, L));

/* ── 세트 ─────────────────────────────── */

const SET_NOUNS = {
  warrior: { weapon: '검', helmet: '투구', armor: '갑주', cape: '망토' },
  archer: { weapon: '활', helmet: '깃 모자', armor: '경갑', cape: '외투' },
  gunner: { weapon: '총', helmet: '모자', armor: '코트', cape: '망토' },
  mage: { weapon: '지팡이', helmet: '관', armor: '로브', cape: '망토' },
};
const CLASS_WEAPON = { warrior: 'sword', archer: 'bow', gunner: 'gun', mage: 'staff' };
/** [이름, 계열, 테마, 2세트 효과, 4세트 효과] — 레벨은 계열마다 1 · 10 · 20 … 90 */
const SET_DEFS = [
  ['새벽 기사단', 'warrior', 'guard', { defPct: 6 }, { hpPct: 10, regen: 1 }],
  ['붉은 사자', 'warrior', 'berserk', { atkPct: 6 }, { aspd: 10, leech: 1.5 }],
  ['강철 맹세', 'warrior', 'guard', { hpPct: 8 }, { defPct: 12, dodge: 5 }],
  ['광전사의 피', 'warrior', 'blood', { leech: 1.5 }, { atkPct: 12, onKill: 3 }],
  ['백은 성기사', 'warrior', 'holy', { regen: 0.8 }, { skillDmg: 18, hpPct: 10 }],
  ['검성의 유산', 'warrior', 'hunter', { crit: 4 }, { critDmg: 30, aspd: 8 }],
  ['폭풍 방패', 'warrior', 'storm', { defPct: 8 }, { multicast: 8, skillDmg: 12 }],
  ['용 사냥꾼', 'warrior', 'giant', { boss: 10 }, { atkPct: 14, critDmg: 20 }],
  ['황혼 근위대', 'warrior', 'shadow', { dodge: 5 }, { critDmg: 25, crit: 5 }],
  ['대지의 거인', 'warrior', 'life', { hpPct: 12 }, { defPct: 15, boss: 12 }],
  ['숲의 수호자', 'archer', 'life', { hpPct: 6 }, { regen: 1, range: 10 }],
  ['바람 사냥꾼', 'archer', 'wind', { aspd: 6 }, { move: 10, crit: 5 }],
  ['매의 눈', 'archer', 'hunter', { crit: 4 }, { critDmg: 25, range: 12 }],
  ['달빛 순찰대', 'archer', 'shadow', { dodge: 5 }, { aspd: 10, critDmg: 20 }],
  ['정령의 노래', 'archer', 'arcane', { skillDmg: 10 }, { cdr: 8, multicast: 8 }],
  ['독사의 길', 'archer', 'blood', { leech: 1.2 }, { crit: 6, skillDmg: 16 }],
  ['별빛 궁수', 'archer', 'star', { luckPct: 10 }, { drop: 10, crit: 6 }],
  ['서리 늑대', 'archer', 'frost', { defPct: 8 }, { aspd: 12, critDmg: 20 }],
  ['황야의 추적자', 'archer', 'giant', { boss: 10 }, { atkPct: 12, range: 15 }],
  ['새벽 깃털', 'archer', 'wind', { aspd: 8 }, { multicast: 10, skillDmg: 18 }],
  ['무법자의 총잡이', 'gunner', 'berserk', { aspd: 6 }, { critDmg: 25, atkPct: 8 }],
  ['황동 기계공', 'gunner', 'guard', { defPct: 6 }, { cdr: 8, skillDmg: 14 }],
  ['포병대의 긍지', 'gunner', 'giant', { boss: 8 }, { skillDmg: 18, range: 10 }],
  ['화약 연금술사', 'gunner', 'fire', { skillDmg: 8 }, { atkPct: 12, multicast: 8 }],
  ['강철 폭풍', 'gunner', 'storm', { aspd: 8 }, { aspd: 12, crit: 5 }],
  ['사막 보안관', 'gunner', 'gold', { gold: 12 }, { drop: 10, defPct: 10 }],
  ['별똥별 포수', 'gunner', 'star', { crit: 4 }, { critDmg: 30, luckPct: 12 }],
  ['붉은 불꽃', 'gunner', 'fire', { atkPct: 8 }, { skillDmg: 20, leech: 1.5 }],
  ['천둥 포대', 'gunner', 'storm', { boss: 10 }, { aspd: 14, boss: 15 }],
  ['증기 기사', 'gunner', 'guard', { hpPct: 10 }, { defPct: 15, cdr: 10 }],
  ['대현자의 지혜', 'mage', 'scholar', { xp: 6 }, { skillDmg: 16, cdr: 8 }],
  ['불사조의 불꽃', 'mage', 'fire', { regen: 0.8 }, { skillDmg: 18, hpPct: 10 }],
  ['서리 여왕', 'mage', 'frost', { defPct: 8 }, { cdr: 10, skillDmg: 14 }],
  ['폭풍 군주', 'mage', 'storm', { crit: 4 }, { multicast: 10, critDmg: 20 }],
  ['망자의 군주', 'mage', 'blood', { leech: 1.5 }, { skillDmg: 20, onKill: 3 }],
  ['별의 운명', 'mage', 'star', { luckPct: 10 }, { multicast: 10, drop: 8 }],
  ['용암의 심장', 'mage', 'fire', { hpPct: 8 }, { skillDmg: 22, defPct: 10 }],
  ['시간 술사', 'mage', 'arcane', { cdr: 6 }, { cdr: 10, multicast: 10 }],
  ['달의 마녀', 'mage', 'shadow', { dodge: 6 }, { critDmg: 25, skillDmg: 16 }],
  ['수정 탑', 'mage', 'arcane', { skillDmg: 12 }, { skillDmg: 25, luckPct: 15 }],
];

/** 세트 40종 (계열마다 10) · 세트 장비 160종 */
export const SETS = SET_DEFS.map(([name, cls, theme, b2, b4], i) => {
  const lv = 1 + (i % 10) * 10;
  const scale = 1 + lv / 60;
  const sc = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v > 0).map(([k, v]) => [k, roundVal(k, v * scale)]));
  const nouns = SET_NOUNS[cls];
  const t = THEME_BY_ID[theme];
  const pieces = ['weapon', 'helmet', 'armor', 'cape'].map((slot, pi) => {
    const cat = slot === 'weapon' ? CLASS_WEAPON[cls] : slot;
    const keys = t.keys.filter((k) => keyFits(k, cat));
    const k1 = keys[pi % keys.length];
    const k2 = keys[(pi + 1) % keys.length];
    const main = slot === 'weapon' ? 'atkLocal' : slot === 'armor' ? 'defLocal' : slot === 'helmet' ? 'hp' : 'luck';
    const pool = BASES.filter((b) => b.cat === cat && b.req <= lv);
    const base = pool.sort((a, b) => b.req - a.req)[0] || BASES.find((b) => b.cat === cat);
    return {
      id: `S${String(i + 1).padStart(2, '0')}-${slot}`, set: `S${String(i + 1).padStart(2, '0')}`, slot, cat, name: `${name}의 ${nouns[slot]}`, base: base.id, lv,
      mods: [uniqueMod(main, lv, 1), uniqueMod(k1, lv, 1), ...(k2 !== k1 ? [uniqueMod(k2, lv, 0.8)] : [])],
    };
  });
  return { id: `S${String(i + 1).padStart(2, '0')}`, name, cls, weapon: CLASS_WEAPON[cls], theme, lv, bonus: { 2: sc(b2), 4: sc(b4) }, pieces };
});
const SET_BY_ID = new Map(SETS.map((s) => [s.id, s]));
export const setById = (id) => SET_BY_ID.get(id) || null;
export const SET_PIECES = SETS.flatMap((s) => s.pieces);

/* ── 레이드 세트 (보스 10 × 무기 4종 + 방어구 3종) ─────────────────────────────── */

export const RAID_PIECE_NAMES = { sword: '대검', bow: '장궁', gun: '대포', staff: '지팡이', helmet: '투구', armor: '갑주', cape: '망토' };
const RAID_BONUS = {
  1: [{ hpPct: 8 }, { regen: 1.5, defPct: 10 }],
  2: [{ crit: 4 }, { leech: 2, critDmg: 20 }],
  3: [{ atkPct: 8 }, { skillDmg: 15, atkPct: 10 }],
  4: [{ defPct: 10 }, { cdr: 8, hpPct: 10 }],
  5: [{ defPct: 12 }, { hpPct: 12, boss: 10 }],
  6: [{ aspd: 8 }, { aspd: 10, critDmg: 20 }],
  7: [{ skillDmg: 10 }, { multicast: 10, skillDmg: 15 }],
  8: [{ gold: 15 }, { drop: 10, gold: 20, luckPct: 15 }],
  9: [{ critDmg: 20 }, { crit: 8, dodge: 8, atkPct: 12 }],
  10: [{ atkPct: 10, hpPct: 10 }, { skillDmg: 20, aspd: 10, boss: 15 }],
};
export const RAID_SETS = RAID_BOSSES.map((b) => ({
  tier: b.tier, name: b.set, boss: b.name, bonus: { 2: RAID_BONUS[b.tier][0], 4: RAID_BONUS[b.tier][1] },
  pieces: ITEM_CATS.map((cat) => ({ id: `R${b.tier}-${cat}`, cat, slot: slotOfCat(cat), name: `${b.set}의 ${RAID_PIECE_NAMES[cat]}`, lv: b.tier * 5 })),
}));
export const RAID_PIECES = RAID_SETS.flatMap((s) => s.pieces);

/* ── 직업 무기 (84) ─────────────────────────────── */

const JOB_WEAPON_NOUN = {
  warrior: ['', '견습검', '기사검', '영웅검'],
  archer: ['', '견습활', '명궁', '영웅궁'],
  gunner: ['', '견습총', '명총', '영웅총'],
  mage: ['', '견습 지팡이', '마도 지팡이', '영웅 지팡이'],
};
const FOCUS_MOD = { atk: 'atkPct', def: 'defPct', crit: 'crit', balance: 'atkPct', magic: 'skillDmg', hp: 'hpPct', support: 'regen' };
/** 전직 무기 등급 (차수 → 등급) */
export const JOB_WEAPON_RARITY = [null, 'common', 'uncommon', 'rare', 'epic'];
/** 전직하면 받는 그 직업만의 무기 */
// 영어 화면에서는 직업 이름이 영어지만, 저장되는 무기 이름은 늘 한국어로 (화면에서만 영어로 바꾼다)
const koName = (s) => (typeof __KO !== 'undefined' && __KO[s]) || s; // eslint-disable-line no-undef
export const JOB_WEAPONS = Object.values(JOBS).map((j) => {
  // 전직 무기: 1차 일반 · 2차 고급 · 3차 희귀 (4차가 생기면 영웅). 옵션은 등급에 맞게 무난한 수준
  const lv = [0, 10, 30, 90][j.tier];
  const fk = FOCUS_MOD[j.focus] || 'atkPct';
  const mods = [{ k: 'skillDmg', lo: 3 + 2 * j.tier, hi: 4 + 3 * j.tier }];
  if (j.tier >= 2) mods.push(fk === 'skillDmg' ? { k: 'cdr', lo: 1 + j.tier * 0.5, hi: 2 + j.tier * 0.5 } : uniqueMod(fk, lv, 0.6));
  if (j.tier >= 3) mods.push(uniqueMod(j.weapon === 'sword' ? 'atkLocal' : j.weapon === 'staff' ? 'cdr' : 'aspd', lv, 0.6));
  return {
    id: `J-${j.id}`, job: j.id, tier: j.tier, cat: j.weapon, name: `${koName(j.name)}의 ${JOB_WEAPON_NOUN[j.classId][j.tier]}`, lv,
    rarity: JOB_WEAPON_RARITY[j.tier], mods,
  };
});
const JOB_WEAPON_BY_JOB = new Map(JOB_WEAPONS.map((w) => [w.job, w]));
export const jobWeaponOf = (jobId) => JOB_WEAPON_BY_JOB.get(jobId) || null;

/** 데이터베이스 크기 */
export function itemDbCounts() {
  return {
    bases: BASES.length, uniques: UNIQUES.length, setPieces: SET_PIECES.length, raidPieces: RAID_PIECES.length, jobWeapons: JOB_WEAPONS.length,
    total: BASES.length + UNIQUES.length + SET_PIECES.length + RAID_PIECES.length + JOB_WEAPONS.length,
    affixes: AFFIXES.length, families: AFFIX_FAMILIES.length, sets: SETS.length,
  };
}

export { hashString };
