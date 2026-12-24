// 사냥터(필드) 10단계.
// 단계마다 몬스터 3종(근거리 2 · 원거리 1)과 고유 스킬 2개 + 몬스터 소환을 번갈아 쓰는 보스 1마리가 있다.
// combo 스킬의 hits: [종류, 터지는 때(초), a, b, 예고(초), 생김새] — 그림은 레이드 보스와 같은 bossfx.js. a = -1 이면 용사 자리 ±b, 아니면 보스 앞 a~b 도트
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
  hpMult: [3.7, 3.06, 4.9, 10.7, 29.5, 33, 34.9, 37.7, 38.5, 42],
  target: [210000, 336000, 504000, 1386000, 1800000, 1700000, 1610000, 1628000, 1760000, 2000000],
  xpPer100: [0.72, 1.04, 1.08, 1.1, 1.12, 1.16, 2.48, 3.48, 3.98, 4.47],
  /** 한 마리 처치마다 장비가 떨어질 확률 */
  dropChance: [0.0003, 0.000305, 0.00031, 0.000315, 0.00032, 0.000325, 0.00035, 0.000375, 0.0004, 0.000425],
  /** 단계 보스 추천 성장 점수(progression.js growthScore): 장착 장비를 강화 · 돌파 · 각성 · 홈 · 보석 · 룬워드로 키워야 단계 보스가 나온다 */
  /** 단계 보스 체력 = 근거리 몬스터 체력의 몇 배 */
  bossHp: [50, 50, 53.5, 70, 50, 50, 50, 50, 50, 50],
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
  combo: '연속 범위 공격',
};

// m(id, 이름, 체형, 역할, { 체력 · 공격 배율, 이동 빠르기, 원거리: 사거리 · 발사 간격 · 투사체 · 색 })
const m = (id, name, arch, role, o = {}) => ({
  id, name, arch, role, hp: o.hp ?? 1, atk: o.atk ?? 1, speed: o.speed ?? 1,
  ...(role === 'ranged' ? { range: o.range ?? 64, shotCd: o.shotCd ?? 2.8, proj: o.proj, projColor: o.color } : {}),
});

// 단계마다 체력 배율 평균은 그대로 두고 셋으로 나눈다: 원거리(약함, 스킬 한 번) · 보통 · 단단한 근거리(스킬을 맞고도 버팀)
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
      m('leaf-slime', '풀잎 슬라임', 'slime', 'melee', { hp: 0.91, atk: 1 }),
      m('little-mush', '꼬마 버섯', 'mush', 'melee', { hp: 1.52, atk: 0.85, speed: 0.9 }),
      m('seed-flower', '씨앗 뱉는 꽃', 'plant', 'ranged', { hp: 0.61, atk: 0.9, range: 60, shotCd: 2.8, proj: 'seed', color: '#b8f07a' }),
    ],
    boss: {
      id: 'mush-chief', name: '왕버섯 대장', arch: 'mush', crown: true, hp: 1, atk: 1,
      // 순서대로 번갈아: 고유 스킬 1 → 고유 스킬 2(빛나는 연속 범위 공격) → 이 사냥터의 몬스터 소환
      skills: [
        { id: 'spore-burst', name: '포자 폭발', kind: 'nova', cd: 6, tele: 1.1, mult: 2.2, radius: 30, color: '#c6f27a',
        desc: '몸을 부풀렸다가 주변 30칸에 독 포자를 터뜨려요 (공격력의 220%)' },
        { id: 'mush-march', name: '버섯 행진', kind: 'combo', cd: 6, tele: 0.6, mult: 1.5, color: '#ff9aa8', hop: true,
          hits: [['spikes', 0.5, 8, 24, 0.4, 'mushroom'], ['spikes', 0.8, 28, 44, 0.4, 'mushroom'], ['spikes', 1.1, 48, 64, 0.4, 'mushroom'], ['spikes', 1.5, -1, 12, 0.5, 'mushroom']],
          desc: '쿵 뛰면 버섯이 줄지어 솟다가 마지막엔 용사 발밑에서 솟아요 (한 번에 공격력의 150%)' },
        { id: 'spore-call', name: '포자 싹틔우기', kind: 'summon', count: 2, monsters: ['leaf-slime', 'little-mush'], fx: ['cloud', ''], cd: 6, tele: 1.1, mult: 0, color: '#c6f27a',
          desc: '포자를 뿌려 풀잎 슬라임과 꼬마 버섯을 깨워요' },
      ],
    },
  },
  {
    n: 2, key: 'forest', name: '안개 숲', level: 10,
    desc: '아침 안개가 걷히지 않는 숲. 늑대 울음과 고블린 발소리가 들려요.',
    theme: { grass: '#3f7f4a', light: '#62b06a', dark: '#2f5f3a', hill: '#2c5a3c', far: '#4a7a5a' },
    monsters: [
      m('gray-wolf', '회색 늑대', 'beast', 'melee', { hp: 0.89, atk: 1.15, speed: 1.3 }),
      m('forest-goblin', '숲 고블린', 'imp', 'melee', { hp: 1.48, atk: 1 }),
      m('sting-wasp', '독침 말벌', 'bat', 'ranged', { hp: 0.59, atk: 0.9, range: 56, shotCd: 2.4, proj: 'sting', color: '#ffe066' }),
    ],
    boss: {
      id: 'alpha-wolf', name: '우두머리 늑대', arch: 'beast', crown: true, hp: 1, atk: 1.05,
      // 순서대로 번갈아: 고유 스킬 1 → 고유 스킬 2(빛나는 연속 범위 공격) → 이 사냥터의 몬스터 소환
      skills: [
        { id: 'gale-charge', name: '질풍 돌진', kind: 'charge', cd: 6, tele: 0.9, mult: 2, speed: 170, color: '#e6ecf5',
        desc: '몸을 낮췄다가 용사를 향해 바람처럼 돌진해요 (부딪히면 공격력의 200%)' },
        { id: 'moon-claw', name: '달빛 할퀴기', kind: 'combo', cd: 6, tele: 0.6, mult: 1.4, color: '#bfe0ff', hop: true,
          hits: [['claw', 0.45, -1, 14, 0.4, ''], ['claw', 0.95, -1, 16, 0.4, ''], ['slash', 1.5, -1, 22, 0.45, '']],
          desc: '뛰어올라 두 번 할퀴고 초승달처럼 크게 베어요 (한 번에 공격력의 140%)' },
        { id: 'pack-howl', name: '무리 부르기', kind: 'summon', count: 2, monsters: ['gray-wolf', 'gray-wolf'], fx: ['ring', ''], cd: 6, tele: 1.1, mult: 0, color: '#e6ecf5',
          desc: '길게 울어 회색 늑대 2마리를 불러요' },
      ],
    },
  },
  {
    n: 3, key: 'canyon', name: '바위 협곡', level: 20,
    desc: '붉은 바위가 겹겹이 솟은 협곡. 단단한 게와 코볼트 무리가 살아요.',
    theme: { grass: '#9a7a52', light: '#c9a56e', dark: '#6e5538', hill: '#7a5a3e', far: '#a08060' },
    monsters: [
      m('rock-crab', '바위 게', 'crab', 'melee', { hp: 1.7, atk: 0.9, speed: 0.8 }),
      m('kobold', '코볼트 전사', 'knight', 'melee', { hp: 1.02, atk: 1.1 }),
      m('kobold-slinger', '코볼트 투석꾼', 'imp', 'ranged', { hp: 0.68, atk: 0.95, range: 66, shotCd: 2.6, proj: 'rock', color: '#c9b79c' }),
    ],
    boss: {
      id: 'rock-golem', name: '바위 골렘', arch: 'golem', crown: false, horns: true, hp: 1.1, atk: 1,
      // 순서대로 번갈아: 고유 스킬 1 → 고유 스킬 2(빛나는 연속 범위 공격) → 이 사냥터의 몬스터 소환
      skills: [
        { id: 'rockfall', name: '낙석', kind: 'drop', obj: 'rock', count: 3, spread: 26, radius: 8, cd: 6, tele: 1.1, mult: 1.8, color: '#d8c3a0',
        desc: '땅을 내리쳐 용사 주변에 바위 3개를 떨어뜨려요 (맞으면 공격력의 180%)' },
        { id: 'earth-split', name: '대지 가르기', kind: 'combo', cd: 6, tele: 0.6, mult: 1.7, color: '#ffb35c', hop: true,
          hits: [['quake', 0.6, 8, 62, 0.5, ''], ['quake', 1.1, 56, 120, 0.45, ''], ['blast', 1.6, -1, 15, 0.5, '']],
          desc: '쿵 내려앉아 땅을 두 번 가르고 용사 자리를 터뜨려요 (한 번에 공격력의 170%)' },
        { id: 'rock-call', name: '바위 깨우기', kind: 'summon', count: 2, monsters: ['rock-crab', 'kobold'], fx: ['fall', 'rock'], cd: 6, tele: 1.1, mult: 0, color: '#d8c3a0',
          desc: '바위를 굴려 바위 게와 코볼트 전사를 깨워요' },
      ],
    },
  },
  {
    n: 4, key: 'swamp', name: '독안개 늪', level: 30,
    desc: '발이 푹푹 빠지는 늪지대. 독 포자가 안개처럼 떠다녀요.',
    theme: { grass: '#4d6b3a', light: '#7a9a4e', dark: '#34492a', hill: '#3a4f34', far: '#5b6e4a' },
    monsters: [
      m('bog-slime', '늪 슬라임', 'slime', 'melee', { hp: 1.58, atk: 1 }),
      m('marsh-lizard', '늪 도마뱀', 'beast', 'melee', { hp: 0.95, atk: 1.15, speed: 1.1 }),
      m('spore-flower', '독포자 꽃', 'plant', 'ranged', { hp: 0.63, atk: 0.95, range: 64, shotCd: 2.6, proj: 'poison', color: '#a6e05a' }),
    ],
    boss: {
      id: 'maneater-queen', name: '식인꽃 여왕', arch: 'plant', crown: true, hp: 1.05, atk: 1,
      // 순서대로 번갈아: 고유 스킬 1 → 고유 스킬 2(빛나는 연속 범위 공격) → 이 사냥터의 몬스터 소환
      skills: [
        { id: 'venom-pool', name: '독 웅덩이', kind: 'pool', count: 3, spread: 24, radius: 9, dur: 3.5, tick: 0.5, cd: 6, tele: 1, mult: 0.55, color: '#8fe05a',
        desc: '독액 세 덩이를 뱉어 3.5초 동안 남는 독 웅덩이를 만들어요 (0.5초마다 공격력의 55%)' },
        { id: 'vine-lash', name: '덩굴 채찍', kind: 'combo', cd: 6, tele: 0.6, mult: 1.4, color: '#ff8fc0',
          hits: [['spikes', 0.5, 8, 40, 0.4, 'root'], ['spikes', 0.95, -1, 14, 0.4, 'root'], ['cloud', 1.5, 14, 84, 0.5, 'long']],
          desc: '덩굴이 솟아 휘감고 꽃가루 안개를 퍼뜨려요 (한 번에 공격력의 140%)' },
        { id: 'seedling', name: '씨앗 심기', kind: 'summon', count: 2, monsters: ['bog-slime', 'spore-flower'], fx: ['pool', ''], cd: 6, tele: 1.1, mult: 0, color: '#8fe05a',
          desc: '씨앗을 뱉어 늪 슬라임과 독포자 꽃을 피워요' },
      ],
    },
  },
  {
    n: 5, key: 'desert', name: '모래 사막', level: 40,
    desc: '뜨거운 모래바람이 부는 사막. 전갈과 미라 주술사가 길을 막아요.',
    theme: { grass: '#d9b46a', light: '#f0d58e', dark: '#a8853f', hill: '#c49a52', far: '#e3c27e' },
    monsters: [
      m('desert-scorpion', '사막 전갈', 'crab', 'melee', { hp: 1.58, atk: 1.1 }),
      m('sand-lizard', '모래 도마뱀', 'beast', 'melee', { hp: 0.95, atk: 1.15, speed: 1.35 }),
      m('mummy-caster', '미라 주술사', 'imp', 'ranged', { hp: 0.63, atk: 1, range: 70, shotCd: 2.8, proj: 'curse', color: '#d9a6ff' }),
    ],
    boss: {
      id: 'scorpion-king', name: '거대 왕전갈', arch: 'crab', crown: true, hp: 1.1, atk: 1.05,
      // 순서대로 번갈아: 고유 스킬 1 → 고유 스킬 2(빛나는 연속 범위 공격) → 이 사냥터의 몬스터 소환
      skills: [
        { id: 'sandstorm', name: '모래 폭풍', kind: 'tornado', speed: 42, width: 10, dur: 4, tick: 0.4, cd: 6, tele: 0.9, mult: 0.7, color: '#f0cf86',
        desc: '꼬리를 휘둘러 모래 회오리를 보내요. 4초 동안 지나가며 0.4초마다 공격력의 70%' },
        { id: 'sting-rain', name: '독침 세례', kind: 'combo', cd: 6, tele: 0.6, mult: 1.5, color: '#c9a0ff',
          hits: [['fall', 0.5, 16, 32, 0.45, 'spear'], ['fall', 0.75, 44, 60, 0.45, 'spear'], ['fall', 1.0, 72, 88, 0.45, 'spear'], ['fall', 1.4, -1, 9, 0.45, 'spear'], ['pool', 1.6, -1, 16, 0.4, '']],
          desc: '꼬리 침을 비처럼 쏟고 용사 발밑에 독을 남겨요 (한 번에 공격력의 150%)' },
        { id: 'burrow', name: '모래 굴 파기', kind: 'summon', count: 2, monsters: ['desert-scorpion', 'mummy-caster'], fx: ['blast', ''], cd: 6, tele: 1.1, mult: 0, color: '#f0cf86',
          desc: '모래 속에서 사막 전갈과 미라 주술사를 불러내요' },
      ],
    },
  },
  {
    n: 6, key: 'tundra', name: '얼음 설원', level: 50,
    desc: '끝없이 하얀 설원. 숨을 쉬면 입김마저 얼어붙어요.',
    theme: { grass: '#dfeefa', light: '#ffffff', dark: '#a9c6de', hill: '#c3d9ec', far: '#e9f3fb' },
    monsters: [
      m('frost-wolf', '서리 늑대', 'beast', 'melee', { hp: 1.04, atk: 1.15, speed: 1.3 }),
      m('snow-golem', '눈덩이 골렘', 'golem', 'melee', { hp: 1.73, atk: 0.9, speed: 0.75 }),
      m('frost-wisp', '서리 정령', 'ghost', 'ranged', { hp: 0.69, atk: 1, range: 68, shotCd: 2.5, proj: 'ice', color: '#bfefff' }),
    ],
    boss: {
      id: 'frost-giant', name: '서리 거인', arch: 'golem', horns: true, hp: 1.15, atk: 1.05,
      // 순서대로 번갈아: 고유 스킬 1 → 고유 스킬 2(빛나는 연속 범위 공격) → 이 사냥터의 몬스터 소환
      skills: [
        { id: 'ice-spikes', name: '얼음 가시', kind: 'spikes', count: 6, step: 11, interval: 0.12, radius: 5, cd: 6, tele: 0.9, mult: 1.7, color: '#9fe6ff',
        desc: '땅을 얼려 용사 쪽으로 얼음 가시 6개를 줄지어 솟게 해요 (공격력의 170%)' },
        { id: 'avalanche', name: '눈사태', kind: 'combo', cd: 6, tele: 0.6, mult: 1.6, color: '#ffffff', hop: true,
          hits: [['fall', 0.5, 24, 40, 0.45, 'snow'], ['fall', 0.75, 60, 76, 0.45, 'snow'], ['wave', 1.3, 8, 130, 0.7, 'big']],
          desc: '눈덩이를 떨어뜨린 뒤 눈사태로 밀어붙여요 (한 번에 공격력의 160%)' },
        { id: 'snow-call', name: '눈덩이 뭉치기', kind: 'summon', count: 3, monsters: ['snow-golem', 'frost-wisp', 'frost-wolf'], fx: ['spikes', 'ice'], cd: 6, tele: 1.1, mult: 0, color: '#9fe6ff',
          desc: '얼음을 깨고 눈덩이 골렘 · 서리 정령 · 서리 늑대가 나와요' },
      ],
    },
  },
  {
    n: 7, key: 'volcano', name: '화산 지대', level: 60,
    desc: '용암이 흐르는 검은 대지. 하늘에서 불똥이 비처럼 내려요.',
    theme: { grass: '#5a3a36', light: '#8a4f3a', dark: '#3a2426', hill: '#4a2c2a', far: '#6e3f32' },
    monsters: [
      m('lava-slime', '용암 슬라임', 'slime', 'melee', { hp: 1.02, atk: 1.1 }),
      m('fire-beetle', '화염 딱정벌레', 'crab', 'melee', { hp: 1.7, atk: 1 }),
      m('flame-imp', '화염 임프', 'imp', 'ranged', { hp: 0.68, atk: 1.05, range: 70, shotCd: 2.5, proj: 'fire', color: '#ff9a3c' }),
    ],
    boss: {
      id: 'magma-king', name: '마그마 왕슬라임', arch: 'slime', crown: true, hp: 1.2, atk: 1.05,
      // 순서대로 번갈아: 고유 스킬 1 → 고유 스킬 2(빛나는 연속 범위 공격) → 이 사냥터의 몬스터 소환
      skills: [
        { id: 'meteor', name: '메테오', kind: 'drop', obj: 'meteor', count: 1, spread: 0, radius: 18, cd: 6, tele: 1.4, mult: 3, color: '#ff7a2a',
        desc: '하늘을 갈라 용사 머리 위로 거대한 운석을 떨어뜨려요 (주변 18칸, 공격력의 300%)' },
        { id: 'lava-tide', name: '용암 파도', kind: 'combo', cd: 6, tele: 0.6, mult: 1.7, color: '#ffb02a', hop: true,
          hits: [['sweep', 0.6, 8, 110, 0.55, ''], ['spikes', 1.3, -1, 20, 0.5, 'flame'], ['pool', 1.6, -1, 22, 0.4, 'fire']],
          desc: '불길이 훑고 지나간 뒤 발밑에서 용암이 솟아요 (한 번에 공격력의 170%)' },
        { id: 'split', name: '용암 분열', kind: 'summon', count: 3, monsters: ['lava-slime', 'fire-beetle', 'flame-imp'], fx: ['spikes', 'flame'], cd: 6, tele: 1.1, mult: 0, color: '#ff7a2a',
          desc: '몸을 나눠 용암 슬라임 · 화염 딱정벌레 · 화염 임프를 만들어요' },
      ],
    },
  },
  {
    n: 8, key: 'graveyard', name: '유령 묘지', level: 70,
    desc: '달빛 아래 묘비가 늘어선 묘지. 잠들지 못한 망자들이 일어나요.',
    theme: { grass: '#3c4a52', light: '#5c6e78', dark: '#2a343a', hill: '#2e3a44', far: '#45545e' },
    monsters: [
      m('skeleton', '해골 병사', 'knight', 'melee', { hp: 0.97, atk: 1.1 }),
      m('ghoul', '구울', 'imp', 'melee', { hp: 1.62, atk: 1.05, speed: 1.1 }),
      m('wraith-mage', '망령 마법사', 'ghost', 'ranged', { hp: 0.65, atk: 1.05, range: 72, shotCd: 2.6, proj: 'dark', color: '#b48cff' }),
    ],
    boss: {
      id: 'lich-warden', name: '묘지기 리치', arch: 'knight', crown: true, hp: 1.15, atk: 1.05,
      // 순서대로 번갈아: 고유 스킬 1 → 고유 스킬 2(빛나는 연속 범위 공격) → 이 사냥터의 몬스터 소환
      skills: [
        { id: 'death-orb', name: '죽음의 낫', kind: 'combo', cd: 6, tele: 0.7, mult: 1.7, color: '#b48cff',
          hits: [['claw', 0.4, -1, 16, 0.35, ''], ['slash', 0.9, -1, 22, 0.4, ''], ['blast', 1.5, -1, 18, 0.5, '']],
          desc: '보랏빛 낫으로 두 번 베고 영혼을 터뜨려요 (한 번에 공격력의 170%)' },
        { id: 'soul-cage', name: '영혼 감옥', kind: 'combo', cd: 6, tele: 0.6, mult: 1.8, color: '#7affc8',
          hits: [['orb', 0.7, 20, 36, 0.6, ''], ['orb', 0.95, 50, 66, 0.6, ''], ['cage', 1.6, -1, 22, 0.6, ''], ['spikes', 2.0, -1, 18, 0.4, 'hand']],
          desc: '영혼 구슬을 던지고, 용사를 가둔 뒤 손이 솟아요 (한 번에 공격력의 180%)' },
        { id: 'raise-dead', name: '망자 소환', kind: 'summon', count: 3, monsters: ['skeleton', 'skeleton', 'ghoul'], fx: ['spikes', 'hand'], cd: 6, tele: 1.1, mult: 0, color: '#b48cff',
          desc: '지팡이를 들어 해골 병사 2마리와 구울을 땅속에서 불러내요' },
      ],
    },
  },
  {
    n: 9, key: 'skyruins', name: '천공 폐허', level: 85,
    desc: '구름 위에 떠 있는 옛 도시의 폐허. 번개가 쉬지 않고 내리쳐요.',
    theme: { grass: '#8a8fa8', light: '#b8bdd6', dark: '#5f6480', hill: '#6c7190', far: '#9aa0bc' },
    monsters: [
      m('gargoyle', '돌 가고일', 'bat', 'melee', { hp: 1.65, atk: 1.05 }),
      m('clockwork', '태엽 병정', 'knight', 'melee', { hp: 0.99, atk: 1.1 }),
      m('spark-spirit', '번개 정령', 'ghost', 'ranged', { hp: 0.66, atk: 1.1, range: 72, shotCd: 2.3, proj: 'spark', color: '#ffe95a' }),
    ],
    boss: {
      id: 'storm-griffin', name: '뇌운의 그리폰', arch: 'bat', crown: true, hp: 1.15, atk: 1.1,
      // 순서대로 번갈아: 고유 스킬 1 → 고유 스킬 2(빛나는 연속 범위 공격) → 이 사냥터의 몬스터 소환
      skills: [
        { id: 'thunder', name: '낙뢰', kind: 'bolt', count: 3, spread: 22, radius: 6, cd: 6, tele: 1, mult: 2, color: '#fff27a',
        desc: '날개를 펼쳐 용사 주변 세 곳에 번개를 내리꽂아요 (공격력의 200%)' },
        { id: 'storm-wing', name: '폭풍 날개', kind: 'combo', cd: 6, tele: 0.6, mult: 1.7, color: '#8fe0ff',
          hits: [['slash', 0.5, -1, 20, 0.45, ''], ['chain', 1.0, 6, 130, 0.5, ''], ['cross', 1.6, -1, 26, 0.5, '']],
          desc: '날개로 베고 번개 사슬을 뻗은 뒤 십자 바람을 일으켜요 (한 번에 공격력의 170%)' },
        { id: 'storm-call', name: '폭풍 부르기', kind: 'summon', count: 3, monsters: ['gargoyle', 'spark-spirit', 'clockwork'], fx: ['bolt', ''], cd: 6, tele: 1.1, mult: 0, color: '#fff27a',
          desc: '번개를 내리쳐 돌 가고일 · 번개 정령 · 태엽 병정을 깨워요' },
      ],
    },
  },
  {
    n: 10, key: 'abyss', name: '심연의 문', level: 100,
    desc: '세상의 끝, 심연으로 이어지는 문 앞. 가장 강한 자만 설 수 있어요.',
    theme: { grass: '#3a2448', light: '#5a3a70', dark: '#24162e', hill: '#2c1a38', far: '#4a2e5c' },
    monsters: [
      m('hellhound', '지옥견', 'beast', 'melee', { hp: 1.02, atk: 1.2, speed: 1.4 }),
      m('abyss-knight', '심연 기사', 'knight', 'melee', { hp: 1.7, atk: 1.15 }),
      m('abyss-caster', '심연 술사', 'imp', 'ranged', { hp: 0.68, atk: 1.1, range: 74, shotCd: 2.6, proj: 'abyss', color: '#7f5cff' }),
    ],
    boss: {
      id: 'abyss-lord', name: '심연의 군주', arch: 'knight', crown: true, horns: true, hp: 1.3, atk: 1.15,
      // 순서대로 번갈아: 고유 스킬 1 → 고유 스킬 2(빛나는 연속 범위 공격) → 이 사냥터의 몬스터 소환
      skills: [
        { id: 'abyss-beam', name: '심연 광선', kind: 'beam', height: 12, dur: 0.7, cd: 6, tele: 1.4, mult: 3.2, color: '#9a6bff',
        desc: '심연의 힘을 모아 필드를 가로지르는 광선을 쏴요 (공격력의 320%)' },
        { id: 'abyss-rift', name: '심연의 균열', kind: 'combo', cd: 6, tele: 0.6, mult: 2, color: '#ff5ad8',
          hits: [['vortex', 1.3, 14, 96, 1.1, ''], ['column', 1.7, 70, 86, 0.4, ''], ['column', 1.95, 40, 56, 0.4, ''], ['column', 2.25, -1, 12, 0.45, '']],
          desc: '블랙홀이 터진 뒤 빛기둥이 용사 쪽으로 다가와요 (한 번에 공격력의 200%)' },
        { id: 'gate-open', name: '심연의 문 열기', kind: 'summon', count: 3, monsters: ['hellhound', 'abyss-knight', 'abyss-caster'], fx: ['ring', ''], cd: 6, tele: 1.1, mult: 0, color: '#9a6bff',
          desc: '문을 열어 지옥견 · 심연 기사 · 심연 술사를 불러요' },
      ],
    },
  },
];

/* ── 단계별 보상 표 (단계가 오를수록 오른다) ───────────────────────── */

/** 사냥터 장비 드롭 등급: 1단계 일반 위주 → 10단계도 영웅 이상은 4% */
const DROP_FROM = { common: 84.95, uncommon: 13, rare: 1.8, epic: 0.2, legendary: 0.05 };
const DROP_TO = { common: 45, uncommon: 35, rare: 16, epic: 3.5, legendary: 0.5 };
/** 단계 보스 보상 상자 등급 */
const BOSS_FROM = { uncommon: 49.95, rare: 45, epic: 5, legendary: 0.05 };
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
    dropChance: FIELD_TUNING.dropChance[n - 1],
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

/** 보스 능력치: 체력 = 근거리 몬스터의 bossHp 배, 공격 2.2배 */
export function bossStats(stage) {
  const SL = stage.level;
  const b = stage.boss;
  return {
    hp: Math.round((16 + 8 * SL) * FIELD_TUNING.bossHp[stage.n - 1] * (b.hp ?? 1) * FIELD_TUNING.hpMult[stage.n - 1]),
    atk: Math.round((3 + 1.4 * SL) * 2.2 * (b.atk ?? 1) * 10) / 10,
    def: Math.round(SL * 0.6 * 10) / 10,
  };
}

function buildStage(st) {
  const itemLevel = Math.max(3, st.level);
  const stage = { ...st, itemLevel, bossItemLevel: itemLevel + 5, ...rewardsFor(st.n) };
  stage.monsters = st.monsters.map((mon) => ({ ...mon, ...monsterStats(stage, mon) }));
  stage.boss = { ...st.boss, skill: st.boss.skills[0], ...bossStats(stage) };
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
