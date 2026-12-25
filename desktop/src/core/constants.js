// 게임 밸런스·분류 상수. 메인 프로세스, 렌더러, (향후) 모바일·서버가 함께 쓰는 순수 데이터.

export const SAVE_VERSION = 3;

/** 임무 분류 */
export const CATEGORIES = {
  todo:     { key: 'todo',     label: '할 일', color: '#f2c94c', icon: 'cat_todo' },
  study:    { key: 'study',    label: '공부',  color: '#56ccf2', icon: 'cat_study' },
  work:     { key: 'work',     label: '업무',  color: '#bb86fc', icon: 'cat_work' },
  meal:     { key: 'meal',     label: '식사',  color: '#ff9f5a', icon: 'cat_meal' },
  exercise: { key: 'exercise', label: '운동',  color: '#6fdc8c', icon: 'cat_exercise' },
  life:     { key: 'life',     label: '생활',  color: '#a7b0c0', icon: 'cat_life' },
};
export const CATEGORY_ORDER = ['meal', 'study', 'work', 'todo', 'exercise', 'life'];

/** 난이도별 기본 보상 */
export const DIFFICULTIES = {
  easy:   { key: 'easy',   label: '쉬움',   stars: 1, xp: 1100, gold: [2, 5],   drop: 0.08, heal: 0.10 },
  normal: { key: 'normal', label: '보통',   stars: 2, xp: 2200, gold: [5, 10],  drop: 0.12, heal: 0.15 },
  hard:   { key: 'hard',   label: '어려움', stars: 3, xp: 3800, gold: [10, 18], drop: 0.18, heal: 0.25 },
};
/** 일정 완료 장비 상자 확률: 난이도 확률 + 행운·드롭률 보너스의 절반, 최대 30% */
/**
 * 오늘의 집중: 하루에 처음 끝낸 perDay 개는 경험치를 크게 더 준다 (할 일이 가장 빠른 성장 방법이 되도록).
 * 하루 횟수가 정해져 있어 할 일을 수십 개 만들어 체크해도 더 받지 못한다.
 */
export const FOCUS = { perDay: 5, base: 5000, perLevel: 200, cap: 11000 };
export const focusXp = (level) => Math.min(FOCUS.cap, FOCUS.base + FOCUS.perLevel * Math.max(1, level));
export const QUEST_DROP = { bonusMul: 0.5, cap: 0.3 };
export const questDropChance = (difficulty, dropBonus = 0) => {
  const d = DIFFICULTIES[difficulty] || DIFFICULTIES.normal;
  return Math.min(QUEST_DROP.cap, d.drop + Math.max(0, dropBonus) * QUEST_DROP.bonusMul);
};

/** 장비 등급. weight = 드롭 시 등급 가중치(%) */
export const RARITIES = {
  common:    { key: 'common',    label: '일반', rank: 0, weight: 70,  color: '#f4f6fa', mult: 1.0, sell: 5 },
  uncommon:  { key: 'uncommon',  label: '고급', rank: 1, weight: 22,  color: '#5cd65c', mult: 1.3, sell: 10 },
  rare:      { key: 'rare',      label: '희귀', rank: 2, weight: 6.5, color: '#4a9dff', mult: 1.6, sell: 20 },
  epic:      { key: 'epic',      label: '영웅', rank: 3, weight: 1.3, color: '#b65cff', mult: 2.4, sell: 60 },
  legendary: { key: 'legendary', label: '전설', rank: 4, weight: 0.2, color: '#ffe03a', mult: 3.6, sell: 200 },
};
export const RARITY_ORDER = ['common', 'uncommon', 'rare', 'epic', 'legendary'];

/** 천장(보장) — 장비 드롭 N회 동안 해당 등급 이상이 안 나오면 다음 드롭에서 보장 */
export const PITY = { epic: 80, legendary: 300 };

/** 장비 부위 */
export const SLOTS = {
  weapon: { key: 'weapon', label: '무기', icon: 'item_weapon' },
  helmet: { key: 'helmet', label: '투구', icon: 'item_helmet' },
  armor:  { key: 'armor',  label: '갑옷', icon: 'item_armor' },
  cape:   { key: 'cape',   label: '망토', icon: 'item_cape' },
};
export const SLOT_ORDER = ['weapon', 'helmet', 'armor', 'cape'];

/**
 * 떠돌이 장비 상인: 무작위 장비 5개를 골드로. 낮 12시 · 밤 12시에 새 물건으로 바뀌고, 광고를 보면 바로 바뀐다 (하루 10번).
 * 희귀까지는 흔하고, 영웅은 희귀의 1/20, 전설은 영웅의 1/20. 천장(PITY)은 쓰지 않는다.
 * priceMul: 경매장 시세의 몇 배에 파는지 (희귀 하나 = 광고까지 다 본 하루 골드의 2~3배, 등급마다 약 6~8배 차이)
 */
export const GEAR_SHOP = {
  size: 5, hours: 12, rerolls: 10,
  weights: { common: 38.95, uncommon: 36, rare: 23.8, epic: 1.19, legendary: 0.06 },
  priceMul: { common: 4, uncommon: 12, rare: 48, epic: 80, legendary: 150 },
};
/** 레벨업 상자 (5레벨마다) · 레이드 덤 장비 */
export const GOLD_CHEST_WEIGHTS = { common: 45, uncommon: 40, rare: 13, epic: 1.8, legendary: 0.2 };
/**
 * 나만의 보상 3단계: 단계마다 보상 1개만 정하고, 셋 중 하루에 한 번만 쓸 수 있다.
 * 쓰면 골드를 내고 chance 확률로 그 단계의 보물 상자를 받는다.
 */
export const MY_REWARD_TIERS = [
  { key: 'good', label: '좋음', cost: 100, chance: 0.6, chest: '작은 보물 상자', weights: { common: 60, uncommon: 32, rare: 7, epic: 0.9, legendary: 0.1 } },
  { key: 'great', label: '아주 좋음', cost: 500, chance: 0.7, chest: '보물 상자', weights: { common: 35, uncommon: 45, rare: 17, epic: 2.7, legendary: 0.3 } },
  { key: 'best', label: '매우 좋음', cost: 1000, chance: 0.8, chest: '빛나는 보물 상자', weights: { uncommon: 30, rare: 50, epic: 17, legendary: 3 } },
];
export const myRewardTier = (key) => MY_REWARD_TIERS.find((t) => t.key === key) || null;
export const AD_CHEST_WEIGHTS = { common: 35, uncommon: 45, rare: 17, epic: 2.7, legendary: 0.3 };
/**
 * 보상형 광고: 하루 7번. 1~5번째 골드(사냥터 단계마다 늘어남) · 6번째 보석 조각 · 7번째 달력조각,
 * 7번을 모두 보면 레벨 구간에 맞는 광고 보상 상자를 더 준다.
 */
export const AD_REWARD = { perDay: 7, goldBase: 100, goldPerStage: 100, gems: 5, pieces: 1 };
/** 광고 보상 상자 3단계 (용사 레벨 구간). 장비 · 골드 · 보석 조각 · 룬을 한꺼번에 */
/* 길드 주간 광고 상자: 길드원 광고 합계(이번 주, 서버가 센다)가 단계에 닿으면, 이번 주 3번 이상 본 길드원이 받는다.
   서버 SQL(_guild_ad_need)의 기준과 같아야 한다. */
export const GUILD_AD_MIN_MINE = 3;
export const GUILD_AD_TIERS = [
  { tier: 1, need: 30,  name: '길드 나무 상자', kind: 'wood', items: 1, weights: { common: 40, uncommon: 45, rare: 13, epic: 1.8, legendary: 0.2 }, gold: 1500, gems: 3, pieces: 1 },
  { tier: 2, need: 100, name: '길드 황금 상자', kind: 'gold', items: 1, weights: { uncommon: 40, rare: 45, epic: 13, legendary: 2 }, gold: 4000, gems: 6, pieces: 2 },
  { tier: 3, need: 250, name: '길드 전설 상자', kind: 'raid', items: 2, weights: { rare: 55, epic: 38, legendary: 7 }, gold: 10000, gems: 10, pieces: 3 },
];
export const guildAdTier = (t) => GUILD_AD_TIERS.find((x) => x.tier === Number(t)) || null;

export const AD_CHESTS = [
  { tier: 1, minLv: 1, name: '광고 보물 상자', kind: 'wood', items: 1, weights: AD_CHEST_WEIGHTS, gold: 1000, gems: 3, runeChance: 0.5, runes: 1 },
  { tier: 2, minLv: 40, name: '빛나는 광고 상자', kind: 'gold', items: 1, weights: { uncommon: 35, rare: 48, epic: 15, legendary: 2 }, gold: 3000, gems: 5, runeChance: 1, runes: 1 },
  { tier: 3, minLv: 90, name: '전설의 광고 상자', kind: 'raid', items: 3, weights: { rare: 50, epic: 42, legendary: 8 }, gold: 8000, gems: 8, runeChance: 1, runes: 2 },
];
/**
 * 광고 보상 7단계 말고 따로 보는 광고 (모두 사용자가 버튼을 눌러야 시작)
 * boost: 사냥 부스터 (minutes 동안 사냥 경험치 · 장비 · 룬 드롭 +xp/+drop, 남은 시간에 이어 붙는다)
 * idle: 자리를 비운 동안(minMin 분 이상) 사냥한 경험치 · 골드를 한 번 더
 * raid: 레이드 입장권 +1 · chest: 레이드 · 필드 보스 보상 뒤 "상자 하나 더"
 * streak: 일일임무를 놓친 어제 하루를 연속 기록에서 지킨다 (everyDays 일에 한 번, 보상 · 퍼펙트 데이는 없음)
 */
export const AD_EXTRA = {
  boost: { perDay: 4, minutes: 30, xp: 0.3, drop: 0.3 },
  idle: { perDay: 1, minMin: 240, mult: 0.5 },
  raid: { perDay: 1 },
  chest: { perDay: 2 },
  streak: { everyDays: 7 },
  // 3차 전직(Lv90) 전에는 부스터 · 비운 동안 보상 효과 절반 (초반 레벨업이 광고로 너무 빨라지지 않게)
  earlyLv: 90, earlyScale: 0.5,
};
/** 광고 부스터 · 비운 동안 보상 배율 (레벨별) */
export const adExtraScale = (level) => ((level || 1) < AD_EXTRA.earlyLv ? AD_EXTRA.earlyScale : 1);
export const adBoostPct = (level) => AD_EXTRA.boost.xp * adExtraScale(level);
export const adIdleMult = (level) => AD_EXTRA.idle.mult * adExtraScale(level);
export const adChestFor = (level) => [...AD_CHESTS].reverse().find((c) => (level || 1) >= c.minLv) || AD_CHESTS[0];

/** 전투(작업표시줄) 관련 */
export const BATTLE = {
  coinDailyCap: 60,       // 슬라임 동전으로 하루에 얻을 수 있는 최대 골드
  spawnRates: {
    low:    { label: '낮음', interval: [12, 20], max: 1 },
    normal: { label: '보통', interval: [6, 12],  max: 2 },
    high:   { label: '높음', interval: [3, 6],   max: 4 },
  },
};

/** 일정 그룹(캘린더). color가 null이면 임무 분류 색을 따른다 */
export const DEFAULT_GROUP_ID = 'g_default';
export const DEFAULT_GROUPS = [
  { id: 'g_default', name: '기본', color: null },
  { id: 'g_personal', name: '개인', color: '#4a9dff' },
  { id: 'g_company', name: '회사', color: '#b46cff' },
  { id: 'g_family', name: '가족', color: '#ff8a5c' },
];
export const GROUP_COLORS = ['#4aa8ff', '#b46cff', '#ff8a5c', '#6fdc8c', '#f2c94c', '#ff6b9a', '#56ccf2', '#a7b0c0'];

export const WEEKDAYS_KO = ['일', '월', '화', '수', '목', '금', '토'];

export const DEFAULT_SETTINGS = {
  dayStartHour: 0,          // 하루 시작 시각(0~6시)
  battleEnabled: true,
  battleInteractive: true,  // 슬라임/용사 클릭 상호작용
  spawnRate: 'high', // 슬라임 출현은 늘 높음 (설정에서 고르지 않음)
  widgetAlwaysOnTop: false,
  widgetOpacity: 0.94,
  theme: 'dark',            // Windows 위젯 테마
  appTheme: 'system',       // 웹 · 안드로이드 앱 테마: system(기기 설정) · dark · light
  notifications: true,
  notifyLeadMinutes: 0,
  notifyBoss: true,         // 필드 보스 5분 전 알림
  notifyAds: true,          // 남은 광고 보상 알림 (저녁 8시 30분)
  launchAtLogin: false,
  sound: false,
  reduceFx: false,          // 흔들림 · 번쩍임 · 순간 멈춤 줄이기
};

/** 경험치 숫자 크기: 예전의 100배 (몬스터 한 마리마다 오르는 것이 보이게). 예전 저장은 engine.js scaleXp 가 옮긴다 */
export const XP_SCALE = 100;
/** 레벨 n → n+1에 필요한 경험치 */
export function xpToNext(level) {
  return (60 + (level - 1) * 40) * XP_SCALE;
}

/* ── 던전 · 레이드 · 랭킹 ─────────────────────────────── */

/** 보석 6색. label = 보상으로 받는 보석 조각 이름, name = 홈에 박는 보석 이름 (sockets.js) */
export const GEMS = {
  ruby:     { key: 'ruby',     label: '루비 조각', name: '루비',     color: '#ff4d6d', shade: '#b82a48', light: '#ffc2cf' },
  amber:    { key: 'amber',    label: '호박석 조각', name: '호박석',   color: '#ff9f43', shade: '#c2621a', light: '#ffd9b0' },
  topaz:    { key: 'topaz',    label: '토파즈 조각', name: '토파즈',   color: '#ffd447', shade: '#c28a14', light: '#fff3a8' },
  emerald:  { key: 'emerald',  label: '에메랄드 조각', name: '에메랄드', color: '#4cd98a', shade: '#21875a', light: '#b8f5d2' },
  sapphire: { key: 'sapphire', label: '사파이어 조각', name: '사파이어', color: '#4a9dff', shade: '#2763c4', light: '#bfe0ff' },
  amethyst: { key: 'amethyst', label: '자수정 조각', name: '자수정',   color: '#b46cff', shade: '#6c3fc1', light: '#e1ccff' },
};
export const GEM_ORDER = ['ruby', 'amber', 'topaz', 'emerald', 'sapphire', 'amethyst'];

/** 요일 던전 (인덱스 = 요일, 0=일). 일요일은 6색 보석이 모두 나온다 */
export const DAY_DUNGEONS = [
  { day: 0, key: 'rainbow', name: '무지개 보물고', gems: GEM_ORDER,    monster: 'gold',   sky: ['#2b1d4a', '#5a3d8a'], ground: '#6b5aa8' },
  { day: 1, key: 'flame',   name: '불꽃 동굴',     gems: ['ruby'],     monster: 'red',    sky: ['#2a0f14', '#6b1d22'], ground: '#8a3a2a' },
  { day: 2, key: 'desert',  name: '호박빛 사막',   gems: ['amber'],    monster: 'amber',  sky: ['#3a2210', '#9a5a22'], ground: '#c9893f' },
  { day: 3, key: 'thunder', name: '번개 탑',       gems: ['topaz'],    monster: 'gold',   sky: ['#1c1b2e', '#4a4470'], ground: '#77708f' },
  { day: 4, key: 'forest',  name: '이끼 숲',       gems: ['emerald'],  monster: 'green',  sky: ['#0f2418', '#24553a'], ground: '#3f7a43' },
  { day: 5, key: 'abyss',   name: '심해 신전',     gems: ['sapphire'], monster: 'blue',   sky: ['#081a33', '#14457a'], ground: '#2a5d8c' },
  { day: 6, key: 'shadow',  name: '그림자 성',     gems: ['amethyst'], monster: 'purple', sky: ['#160f24', '#3a2458'], ground: '#4d3a6e' },
];
/** 요일 던전: 하루 1시간, 1분마다 보석 1개(전투력 단계마다 +10%) */
/** 보석 조각이 나오는 양 배율 (요일 던전 · 필드 보스 · 레이드 상자 모두) */
export const GEM_DROP_RATE = 0.1;
export const DAY_DUNGEON = { dailySec: 3600, gemsPerMin: 1 * GEM_DROP_RATE, bandBonus: 0.1 };

/** 필드 보스: 매일 21:00에 나타나 5분 동안 싸운다. 한 맵 20명, 파티는 4명까지 함께 입장 */
export const FIELD_BOSS = {
  openHour: 21,
  durationSec: 300,
  mapSize: 20,
  partyMax: 4,
  skillCooldownSec: 15,
  tapsPerSecMax: 5,
  /** 보스 맵까지 걸어가는 시간 (그만큼 늦게 합류) */
  travelSec: 4,
};
/** 요일마다 다른 필드 보스 (0 = 일요일). art · motion 이 없으면 슬라임 (color + 왕관) */
export const FIELD_BOSSES = [
  { id: 'slime-king',    name: '거대 황금 슬라임 왕', color: 'gold',    crown: true, aura: ['holy', '#ffd447', '#fff3a8'] },
  { id: 'gold-drake',    name: '황금 비늘 드래곤',    color: 'gold',    art: 'gold-drake',    motion: 'fly', aura: ['fire', '#ffb52e', '#fff3a8'] },
  { id: 'elder-treant',  name: '천년 고목 거인',      color: 'green',   art: 'elder-treant',  motion: 'walk', aura: ['spore', '#8fe05a', '#fff3a8'] },
  { id: 'sea-kraken',    name: '붉은 바다 크라켄',    color: 'abyss',   art: 'sea-kraken',    motion: 'glide', aura: ['water', '#4ac8ff', '#ff9a7a'] },
  { id: 'thunder-giant', name: '천둥 망치 거인',      color: 'metal',   art: 'thunder-giant', motion: 'walk', aura: ['spark', '#7fe3ff', '#ffffff'] },
  { id: 'crimson-lord',  name: '진홍의 마왕',         color: 'red',     art: 'crimson-lord',  motion: 'fly', aura: ['dark', '#ff3a4a', '#ffb03a'] },
  { id: 'sun-phoenix',   name: '태양 불사조',         color: 'gold',    art: 'sun-phoenix',   motion: 'fly', aura: ['fire', '#ff7a2a', '#ffe95a'] },
];
/** 그 시각(ms · Date)의 요일에 나오는 필드 보스 */
export const fieldBossOn = (at) => FIELD_BOSSES[new Date(at).getDay()];
/** 필드 · 던전 탭에 넘기는 보스 모습 */
export const bossLook = (b) => ({ color: b.color, crown: Boolean(b.crown), horns: Boolean(b.horns), art: b.art || '', motion: b.motion || '', aura: b.aura || null });
/** 사냥터 단계(1~10) 보스의 오라 종류. 색은 그 보스 스킬 색 */
export const STAGE_AURAS = ['spore', 'holy', 'spore', 'water', 'fire', 'frost', 'fire', 'dark', 'spark', 'dark'];

/** 필드 보스 딜 순위별 보상 (gold 는 전투력 단계마다 +15%) */
export const FIELD_BOSS_REWARDS = [
  { maxRank: 1,  label: '1위',     gold: 600, gems: 3,  item: 0.8, weights: { uncommon: 30, rare: 52, epic: 16, legendary: 2 } },
  { maxRank: 3,  label: '2~3위',   gold: 400, gems: 2,  item: 0.6, weights: { uncommon: 50, rare: 41, epic: 8.5, legendary: 0.5 } },
  { maxRank: 10, label: '4~10위',  gold: 250, gems: 1,  item: 0.4, weights: { common: 25, uncommon: 50, rare: 22, epic: 3 } },
  { maxRank: 20, label: '11~20위', gold: 120, gems: 1,  item: 0.2, weights: { common: 60, uncommon: 35, rare: 5 } },
];

/** 전투력 단계(밴드) 1~10의 시작 전투력 */
export const POWER_BANDS = [0, 300, 600, 1000, 1500, 2100, 2800, 3600, 4500, 5500];

/** 레이드: 입장권 하루 1개(최대 10개), 전투 60초, 파티 4명까지. 토벌에 성공할 때만 입장권을 쓴다 */
export const RAID = { ticketMax: 10, startTickets: 3, durationSec: 60, partyMax: 4, skillCooldownSec: 15, tapsPerSecMax: 5, travelSec: 4 };
export const RAID_BOSSES = [
  { tier: 1,  name: '끈적끈적 왕슬라임', set: '끈적이',     color: 'green',  horns: false, crown: true, aura: ['spore', '#6fdc8c', '#d8ffb0'] },
  { tier: 2,  name: '독버섯 여왕', set: '독버섯',     color: 'poison', horns: false, crown: false, art: 'mush-queen', motion: 'walk', aura: ['spore', '#c98aff', '#ff9ad8'] },
  { tier: 3,  name: '화염 드래곤', set: '화염군주',   color: 'red',    horns: true,  crown: false, art: 'fire-drake', motion: 'fly', aura: ['fire', '#ff6a2a', '#ffd447'] },
  { tier: 4,  name: '서리 여왕', set: '서리여왕',   color: 'frost',  horns: false, crown: true, art: 'ice-queen', motion: 'glide', aura: ['frost', '#7fd8ff', '#eaf6ff'] },
  { tier: 5,  name: '강철 기사단장', set: '강철기사',   color: 'metal',  horns: true,  crown: false, art: 'steel-knight', motion: 'walk', aura: ['spark', '#ff6a4a', '#ffd0a0'] },
  { tier: 6,  name: '번개 거인', set: '뇌전거인',   color: 'gold',   horns: true,  crown: false, art: 'storm-giant', motion: 'walk', aura: ['spark', '#ffe14d', '#fffbd0'] },
  { tier: 7,  name: '심연의 크라켄', set: '심연',       color: 'abyss',  horns: true,  crown: false, art: 'abyss-kraken', motion: 'glide', aura: ['water', '#6a7fff', '#c08aff'] },
  { tier: 8,  name: '황금 슬라임 황제', set: '황금황제',   color: 'gold',   horns: false, crown: true, aura: ['holy', '#ffd447', '#fff3a8'] },
  { tier: 9,  name: '그림자 마왕', set: '그림자마왕', color: 'shadow', horns: true,  crown: true, art: 'shadow-lord', motion: 'fly', aura: ['dark', '#a04dff', '#ff3a6a'] },
  { tier: 10, name: '태초의 무지개 불사조', set: '태초',       color: 'rainbow', horns: true, crown: true, art: 'prism-phoenix', motion: 'fly', aura: ['prism', '#ff7ad0', '#7affd0'] },
];
/** 레이드 장비는 같은 레벨 일반 장비보다 능력치가 35% 높다 */
export const RAID_GEAR_MULT = 1.35;
