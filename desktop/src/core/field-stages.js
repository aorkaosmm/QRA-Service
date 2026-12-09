// 사냥터(필드) 10단계.
// 단계마다 몬스터 3종(근거리 2 · 원거리 1)과 고유 스킬 1개를 쓰는 보스 1마리가 있다.
// 사냥은 방치형: 화면과 상관없이 24시간 돌아가고, 1분 처치 = 1분 피해(평타 + 스킬) ÷ 몬스터 체력 (engine.js accrueField).
// 단계 처치 목표를 채우면 보스가 나타나고, 쓰러뜨리면 다음 단계로 넘어간다.
// 몬스터 체력 · 처치 목표 · 경험치는 FIELD_TUNING 한 표로 정하고, tools/sim-growth.mjs 로 성장 일정에 맞춘다.
// 단계가 오를수록 몬스터 능력치 · 처치 경험치 · 동전 · 드랍 확률과 등급 · 장비 레벨이 오른다.
// 이 표 하나를 엔진(처치 보고 · 보상)과 두 필드(Windows 작업표시줄 · 안드로이드 네이티브 필드)가 같이 쓴다.
import { BATTLE } from './constants.js';

export const FIELD_MAX_STAGE = 10;
/** 1방컷일 때 한 마리를 잡는 시간 = 기본 출현 속도(보통)에서 한 마리가 나오는 평균 간격 (6~12초 → 9초) */
export const ONE_SHOT_SEC = (BATTLE.spawnRates.normal.interval[0] + BATTLE.spawnRates.normal.interval[1]) / 2;
export const WEEK_SEC = 7 * 24 * 3600;
/**
 * 단계별 조정값 (tools/sim-growth.mjs 로 맞춘 값: 24시간 방치 기준 Lv30 3주 · Lv90(3차) 25주 · 10단계 78주 무렵, 홈·룬·보석 사용 포함):
 *  hpMult = 몬스터 체력 배율 (단계가 오를수록 지수적으로), target = 보스까지 처치 수, xpPer100 = 100마리당 경험치
 */
export const FIELD_TUNING = {
  hpMult: [1.54, 1.7, 3.5, 10.7, 29.5, 33, 34.9, 37.7, 38.5, 42],
  target: [504000, 605000, 706000, 1386000, 1800000, 1700000, 1610000, 1628000, 1760000, 2000000],
  xpPer100: [0.3, 0.58, 0.92, 1.1, 1.12, 1.16, 2.48, 3.48, 3.98, 4.47],
  /** 단계 보스 추천 성장 점수(progression.js growthScore): 장착 장비를 강화 · 돌파 · 각성 · 홈 · 보석 · 룬워드로 키워야 단계 보스가 나온다 */
  bossGrowth: [5, 10, 15, 20, 25, 60, 65, 70, 75, 80],
};
/** 1단계 보스까지 처치 수 (단계마다 다름: stage.target) */
export const FIELD_KILL_TARGET = FIELD_TUNING.target[0];
/** 정예(왕관) 몬스터 한 마리 = 처치 몇 마리 몫 (경험치) */
export const ELITE_WORTH = 10;

/**
 * 원거리 몬스터 투사체 모양. motion: arc(포물선) · line(곧게), size(도트), glow(빛 반지름), trail(꼬리 빛)
 */
export const MONSTER_PROJ = {
  seed: { label: '씨앗', motion: 'arc', size: 2, glow: 0, speed: 80, trail: false },
  sting: { label: '독침', motion: 'line', size: 1, glow: 3, speed: 115, trail: false },
  rock: { label: '돌멩이', motion: 'arc', size: 2, glow: 0, speed: 82, trail: false },
  poison: { label: '독액', motion: 'arc', size: 2, glow: 4, speed: 76, trail: false },
  curse: { label: '저주 구슬', motion: 'line', size: 2, glow: 6, speed: 72, trail: true },
  ice: { label: '얼음 조각', motion: 'line', size: 2, glow: 5, speed: 105, trail: false },
  fire: { label: '불덩이', motion: 'line', size: 2, glow: 7, speed: 92, trail: true },
  dark: { label: '어둠 구슬', motion: 'line', size: 2, glow: 7, speed: 76, trail: true },
  spark: { label: '번개 구슬', motion: 'line', size: 1, glow: 6, speed: 132, trail: true },
  abyss: { label: '심연 구슬', motion: 'line', size: 3, glow: 9, speed: 72, trail: true },
};

/** 보스 스킬 종류 설명 (패널 · 엑셀) */
export const BOSS_SKILL_KINDS = {
  nova: '보스 주변 폭발',
  charge: '돌진',
  drop: '하늘에서 떨어지기',
  pool: '독 웅덩이 (지속 피해)',
  tornado: '움직이는 회오리 (지속 피해)',
  spikes: '땅에서 솟는 가시 (줄지어)',
  summon: '부하 소환',
  bolt: '낙뢰',
  beam: '가로 광선',
};

// m(id, 이름, 체형, 역할, { 체력 · 공격 배율, 이동 빠르기, 원거리: 사거리 · 발사 간격 · 투사체 · 색 })
const m = (id, name, arch, role, o = {}) => ({
  id, name, arch, role, hp: o.hp ?? 1, atk: o.atk ?? 1, speed: o.speed ?? 1,
  ...(role === 'ranged' ? { range: o.range ?? 64, shotCd: o.shotCd ?? 2.8, proj: o.proj, projColor: o.color } : {}),
});

const STAGES = [
  {
    n: 1, key: 'meadow', name: '초록 들판', level: 1,
    desc: '바람이 잔잔한 시작의 들판. 말랑한 슬라임과 버섯이 뛰놀아요.',
    // 1단계는 원래 사냥터 그대로 (안드로이드 필드 배경: 먼 언덕은 하늘빛, 밤에는 정해 둔 색)
    theme: {
      grass: '#4f9a45', light: '#7ee07f', dark: '#3f7f3a', hill: '#6fae7a', far: '#9cc4e4',
      night: { grass: '#2b6d3b', light: '#3f9b55', dark: '#22552f', hill: '#1f1934', far: '#2a2142' },
    },
    monsters: [
      m('leaf-slime', '풀잎 슬라임', 'slime', 'melee', { hp: 1, atk: 1 }),
      m('little-mush', '꼬마 버섯', 'mush', 'melee', { hp: 1.25, atk: 0.85, speed: 0.9 }),
      m('seed-flower', '씨앗 뱉는 꽃', 'plant', 'ranged', { hp: 0.8, atk: 0.9, range: 60, shotCd: 2.8, proj: 'seed', color: '#b8f07a' }),
    ],
    boss: {
      id: 'mush-chief', name: '왕버섯 대장', arch: 'mush', crown: true, hp: 1, atk: 1,
      skill: { id: 'spore-burst', name: '포자 폭발', kind: 'nova', cd: 8, tele: 1.1, mult: 2.2, radius: 30, color: '#c6f27a',
        desc: '몸을 부풀렸다가 주변 30칸에 독 포자를 터뜨려요 (공격력의 220%)' },
    },
  },
  {
    n: 2, key: 'forest', name: '안개 숲', level: 10,
    desc: '아침 안개가 걷히지 않는 숲. 늑대 울음과 고블린 발소리가 들려요.',
    theme: { grass: '#3f7f4a', light: '#62b06a', dark: '#2f5f3a', hill: '#2c5a3c', far: '#4a7a5a' },
    monsters: [
      m('gray-wolf', '회색 늑대', 'beast', 'melee', { hp: 1, atk: 1.15, speed: 1.3 }),
      m('forest-goblin', '숲 고블린', 'imp', 'melee', { hp: 1.2, atk: 1 }),
      m('sting-wasp', '독침 말벌', 'bat', 'ranged', { hp: 0.75, atk: 0.9, range: 56, shotCd: 2.4, proj: 'sting', color: '#ffe066' }),
    ],
    boss: {
      id: 'alpha-wolf', name: '우두머리 늑대', arch: 'beast', crown: true, hp: 1, atk: 1.05,
      skill: { id: 'gale-charge', name: '질풍 돌진', kind: 'charge', cd: 8, tele: 0.9, mult: 2, speed: 170, color: '#e6ecf5',
        desc: '몸을 낮췄다가 용사를 향해 바람처럼 돌진해요 (부딪히면 공격력의 200%)' },
    },
  },
  {
    n: 3, key: 'canyon', name: '바위 협곡', level: 20,
    desc: '붉은 바위가 겹겹이 솟은 협곡. 단단한 게와 코볼트 무리가 살아요.',
    theme: { grass: '#9a7a52', light: '#c9a56e', dark: '#6e5538', hill: '#7a5a3e', far: '#a08060' },
    monsters: [
      m('rock-crab', '바위 게', 'crab', 'melee', { hp: 1.5, atk: 0.9, speed: 0.8 }),
      m('kobold', '코볼트 전사', 'knight', 'melee', { hp: 1.1, atk: 1.1 }),
      m('kobold-slinger', '코볼트 투석꾼', 'imp', 'ranged', { hp: 0.8, atk: 0.95, range: 66, shotCd: 2.6, proj: 'rock', color: '#c9b79c' }),
    ],
    boss: {
      id: 'rock-golem', name: '바위 골렘', arch: 'golem', crown: false, horns: true, hp: 1.1, atk: 1,
      skill: { id: 'rockfall', name: '낙석', kind: 'drop', obj: 'rock', count: 3, spread: 26, radius: 8, cd: 8, tele: 1.1, mult: 1.8, color: '#d8c3a0',
        desc: '땅을 내리쳐 용사 주변에 바위 3개를 떨어뜨려요 (맞으면 공격력의 180%)' },
    },
  },
  {
    n: 4, key: 'swamp', name: '독안개 늪', level: 30,
    desc: '발이 푹푹 빠지는 늪지대. 독 포자가 안개처럼 떠다녀요.',
    theme: { grass: '#4d6b3a', light: '#7a9a4e', dark: '#34492a', hill: '#3a4f34', far: '#5b6e4a' },
    monsters: [
      m('bog-slime', '늪 슬라임', 'slime', 'melee', { hp: 1.2, atk: 1 }),
      m('marsh-lizard', '늪 도마뱀', 'beast', 'melee', { hp: 1.1, atk: 1.15, speed: 1.1 }),
      m('spore-flower', '독포자 꽃', 'plant', 'ranged', { hp: 0.85, atk: 0.95, range: 64, shotCd: 2.6, proj: 'poison', color: '#a6e05a' }),
    ],
    boss: {
      id: 'maneater-queen', name: '식인꽃 여왕', arch: 'plant', crown: true, hp: 1.05, atk: 1,
      skill: { id: 'venom-pool', name: '독 웅덩이', kind: 'pool', count: 3, spread: 24, radius: 9, dur: 3.5, tick: 0.5, cd: 9, tele: 1, mult: 0.55, color: '#8fe05a',
        desc: '독액 세 덩이를 뱉어 3.5초 동안 남는 독 웅덩이를 만들어요 (0.5초마다 공격력의 55%)' },
    },
  },
  {
    n: 5, key: 'desert', name: '모래 사막', level: 40,
    desc: '뜨거운 모래바람이 부는 사막. 전갈과 미라 주술사가 길을 막아요.',
    theme: { grass: '#d9b46a', light: '#f0d58e', dark: '#a8853f', hill: '#c49a52', far: '#e3c27e' },
    monsters: [
      m('desert-scorpion', '사막 전갈', 'crab', 'melee', { hp: 1.3, atk: 1.1 }),
      m('sand-lizard', '모래 도마뱀', 'beast', 'melee', { hp: 1, atk: 1.15, speed: 1.35 }),
      m('mummy-caster', '미라 주술사', 'imp', 'ranged', { hp: 0.85, atk: 1, range: 70, shotCd: 2.8, proj: 'curse', color: '#d9a6ff' }),
    ],
    boss: {
      id: 'scorpion-king', name: '거대 왕전갈', arch: 'crab', crown: true, hp: 1.1, atk: 1.05,
      skill: { id: 'sandstorm', name: '모래 폭풍', kind: 'tornado', speed: 42, width: 10, dur: 4, tick: 0.4, cd: 9, tele: 0.9, mult: 0.7, color: '#f0cf86',
        desc: '꼬리를 휘둘러 모래 회오리를 보내요. 4초 동안 지나가며 0.4초마다 공격력의 70%' },
    },
  },
  {
    n: 6, key: 'tundra', name: '얼음 설원', level: 50,
    desc: '끝없이 하얀 설원. 숨을 쉬면 입김마저 얼어붙어요.',
    theme: { grass: '#dfeefa', light: '#ffffff', dark: '#a9c6de', hill: '#c3d9ec', far: '#e9f3fb' },
    monsters: [
      m('frost-wolf', '서리 늑대', 'beast', 'melee', { hp: 1.05, atk: 1.15, speed: 1.3 }),
      m('snow-golem', '눈덩이 골렘', 'golem', 'melee', { hp: 1.6, atk: 0.9, speed: 0.75 }),
      m('frost-wisp', '서리 정령', 'ghost', 'ranged', { hp: 0.8, atk: 1, range: 68, shotCd: 2.5, proj: 'ice', color: '#bfefff' }),
    ],
    boss: {
      id: 'frost-giant', name: '서리 거인', arch: 'golem', horns: true, hp: 1.15, atk: 1.05,
      skill: { id: 'ice-spikes', name: '얼음 가시', kind: 'spikes', count: 6, step: 11, interval: 0.12, radius: 5, cd: 8, tele: 0.9, mult: 1.7, color: '#9fe6ff',
        desc: '땅을 얼려 용사 쪽으로 얼음 가시 6개를 줄지어 솟게 해요 (공격력의 170%)' },
    },
  },
  {
    n: 7, key: 'volcano', name: '화산 지대', level: 60,
    desc: '용암이 흐르는 검은 대지. 하늘에서 불똥이 비처럼 내려요.',
    theme: { grass: '#5a3a36', light: '#8a4f3a', dark: '#3a2426', hill: '#4a2c2a', far: '#6e3f32' },
    monsters: [
      m('lava-slime', '용암 슬라임', 'slime', 'melee', { hp: 1.2, atk: 1.1 }),
      m('fire-beetle', '화염 딱정벌레', 'crab', 'melee', { hp: 1.4, atk: 1 }),
      m('flame-imp', '화염 임프', 'imp', 'ranged', { hp: 0.8, atk: 1.05, range: 70, shotCd: 2.5, proj: 'fire', color: '#ff9a3c' }),
    ],
    boss: {
      id: 'magma-king', name: '마그마 왕슬라임', arch: 'slime', crown: true, hp: 1.2, atk: 1.05,
      skill: { id: 'meteor', name: '메테오', kind: 'drop', obj: 'meteor', count: 1, spread: 0, radius: 18, cd: 9, tele: 1.4, mult: 3, color: '#ff7a2a',
        desc: '하늘을 갈라 용사 머리 위로 거대한 운석을 떨어뜨려요 (주변 18칸, 공격력의 300%)' },
    },
  },
  {
    n: 8, key: 'graveyard', name: '유령 묘지', level: 70,
    desc: '달빛 아래 묘비가 늘어선 묘지. 잠들지 못한 망자들이 일어나요.',
    theme: { grass: '#3c4a52', light: '#5c6e78', dark: '#2a343a', hill: '#2e3a44', far: '#45545e' },
    monsters: [
      m('skeleton', '해골 병사', 'knight', 'melee', { hp: 1.1, atk: 1.1 }),
      m('ghoul', '구울', 'imp', 'melee', { hp: 1.3, atk: 1.05, speed: 1.1 }),
      m('wraith-mage', '망령 마법사', 'ghost', 'ranged', { hp: 0.85, atk: 1.05, range: 72, shotCd: 2.6, proj: 'dark', color: '#b48cff' }),
    ],
    boss: {
      id: 'lich-warden', name: '묘지기 리치', arch: 'knight', crown: true, hp: 1.15, atk: 1.05,
      skill: { id: 'raise-dead', name: '망자 소환', kind: 'summon', count: 2, monster: 'skeleton', cd: 10, tele: 1.2, mult: 0, color: '#b48cff',
        desc: '지팡이를 들어 해골 병사 2마리를 땅속에서 불러내요' },
    },
  },
  {
    n: 9, key: 'skyruins', name: '천공 폐허', level: 85,
    desc: '구름 위에 떠 있는 옛 도시의 폐허. 번개가 쉬지 않고 내리쳐요.',
    theme: { grass: '#8a8fa8', light: '#b8bdd6', dark: '#5f6480', hill: '#6c7190', far: '#9aa0bc' },
    monsters: [
      m('gargoyle', '돌 가고일', 'bat', 'melee', { hp: 1.3, atk: 1.05 }),
      m('clockwork', '태엽 병정', 'knight', 'melee', { hp: 1.2, atk: 1.1 }),
      m('spark-spirit', '번개 정령', 'ghost', 'ranged', { hp: 0.8, atk: 1.1, range: 72, shotCd: 2.3, proj: 'spark', color: '#ffe95a' }),
    ],
    boss: {
      id: 'storm-griffin', name: '뇌운의 그리폰', arch: 'bat', crown: true, hp: 1.15, atk: 1.1,
      skill: { id: 'thunder', name: '낙뢰', kind: 'bolt', count: 3, spread: 22, radius: 6, cd: 8, tele: 1, mult: 2, color: '#fff27a',
        desc: '날개를 펼쳐 용사 주변 세 곳에 번개를 내리꽂아요 (공격력의 200%)' },
    },
  },
  {
    n: 10, key: 'abyss', name: '심연의 문', level: 100,
    desc: '세상의 끝, 심연으로 이어지는 문 앞. 가장 강한 자만 설 수 있어요.',
    theme: { grass: '#3a2448', light: '#5a3a70', dark: '#24162e', hill: '#2c1a38', far: '#4a2e5c' },
    monsters: [
      m('hellhound', '지옥견', 'beast', 'melee', { hp: 1.1, atk: 1.2, speed: 1.4 }),
      m('abyss-knight', '심연 기사', 'knight', 'melee', { hp: 1.4, atk: 1.15 }),
      m('abyss-caster', '심연 술사', 'imp', 'ranged', { hp: 0.9, atk: 1.1, range: 74, shotCd: 2.6, proj: 'abyss', color: '#7f5cff' }),
    ],
    boss: {
      id: 'abyss-lord', name: '심연의 군주', arch: 'knight', crown: true, horns: true, hp: 1.3, atk: 1.15,
      skill: { id: 'abyss-beam', name: '심연 광선', kind: 'beam', height: 12, dur: 0.7, cd: 9, tele: 1.4, mult: 3.2, color: '#9a6bff',
        desc: '심연의 힘을 모아 필드를 가로지르는 광선을 쏴요 (공격력의 320%)' },
    },
  },
];

/* ── 단계별 보상 표 (단계가 오를수록 오른다) ───────────────────────── */

/** 사냥터 장비 드롭 등급: 1단계 일반 위주 → 10단계도 영웅 이상은 4% */
const DROP_FROM = { common: 85, uncommon: 13, rare: 1.8, epic: 0.2, legendary: 0 };
const DROP_TO = { common: 45, uncommon: 35, rare: 16, epic: 3.5, legendary: 0.5 };
/** 단계 보스 보상 상자 등급 */
const BOSS_FROM = { uncommon: 50, rare: 45, epic: 5, legendary: 0 };
const BOSS_TO = { uncommon: 10, rare: 55, epic: 31, legendary: 4 };
const lerp = (a, b, u) => a + (b - a) * u;
const r2 = (v) => Math.round(v * 100) / 100;

function rewardsFor(n) {
  const u = (n - 1) / (FIELD_MAX_STAGE - 1);
  const weights = Object.fromEntries(Object.keys(DROP_FROM).map((k) => [k, r2(lerp(DROP_FROM[k], DROP_TO[k], u))]));
  const bossWeights = Object.fromEntries(Object.keys(BOSS_FROM).map((k) => [k, r2(lerp(BOSS_FROM[k], BOSS_TO[k], u))]));
  return {
    /** 100마리당 경험치 */
    xpPer100: FIELD_TUNING.xpPer100[n - 1],
    /** 보스까지 처치 수 */
    target: FIELD_TUNING.target[n - 1],
    /** 단계 보스 추천 성장 점수 */
    bossGrowth: FIELD_TUNING.bossGrowth[n - 1],
    /** 동전 한 닢 값 · 하루 동전 상한 */
    coin: Math.ceil(n / 2),
    coinCap: BATTLE.coinDailyCap + 30 * (n - 1),
    /** 한 마리 처치마다 장비가 떨어질 확률 */
    dropChance: Math.round((0.0002 + 0.000025 * (n - 1)) * 1e6) / 1e6,
    weights,
    bossWeights,
    bossXp: 300 * n,
    bossGold: 500 * n,
  };
}

/** 몬스터 기본 능력치 (단계 레벨 SL 기준, 용사 레벨과 상관없이 단계마다 고정) */
export function monsterStats(stage, mon) {
  const SL = stage.level;
  return {
    hp: Math.max(1, Math.round((16 + 8 * SL) * (mon.hp ?? 1) * FIELD_TUNING.hpMult[stage.n - 1])),
    atk: Math.round((3 + 1.4 * SL) * (mon.atk ?? 1) * 10) / 10,
    def: Math.round(SL * 0.4 * 10) / 10,
  };
}

/** 보스 능력치: 체력 = 근거리 몬스터의 30배, 공격 2.2배 */
export function bossStats(stage) {
  const SL = stage.level;
  const b = stage.boss;
  return {
    hp: Math.round((16 + 8 * SL) * 30 * (b.hp ?? 1) * FIELD_TUNING.hpMult[stage.n - 1]),
    atk: Math.round((3 + 1.4 * SL) * 2.2 * (b.atk ?? 1) * 10) / 10,
    def: Math.round(SL * 0.6 * 10) / 10,
  };
}

function buildStage(st) {
  const itemLevel = Math.max(3, st.level);
  const stage = { ...st, itemLevel, bossItemLevel: itemLevel + 5, ...rewardsFor(st.n) };
  stage.monsters = st.monsters.map((mon) => ({ ...mon, ...monsterStats(stage, mon) }));
  stage.boss = { ...st.boss, ...bossStats(stage) };
  return stage;
}
export const FIELD_STAGES = STAGES.map(buildStage);

/** 조정값 바꾸기 (시뮬레이터 · 테스트용): 표를 고치고 단계 데이터를 다시 만든다 */
export function applyFieldTuning(t) {
  for (const k of Object.keys(FIELD_TUNING)) if (t[k]) FIELD_TUNING[k] = [...t[k]];
  STAGES.forEach((st, i) => { FIELD_STAGES[i] = buildStage(st); });
}

export const fieldStage = (n) => FIELD_STAGES[Math.max(1, Math.min(FIELD_MAX_STAGE, Math.round(Number(n) || 1))) - 1];
export const monsterById = (id) => {
  for (const st of FIELD_STAGES) {
    const mon = st.monsters.find((x) => x.id === id);
    if (mon) return mon;
  }
  return null;
};

/** 저장 데이터의 사냥터 진행 (없으면 1단계) */
export function fieldProgress(s) {
  const f = (s && s.field) || {};
  const stage = fieldStage(f.stage || 1);
  const kills = Math.max(0, Math.min(stage.target, Math.floor(f.kills || 0)));
  return {
    stage,
    kills,
    target: stage.target,
    bossReady: kills >= stage.target,
    best: Math.max(stage.n, f.best || 1),
    clears: f.clears || 0,
  };
}

/** 처치 경험치 (100마리당 정수 → 한 마리 몫은 소수, 엔진이 모아서 정수로 준다) */
export const xpPerKill = (stage) => stage.xpPer100 / 100;
