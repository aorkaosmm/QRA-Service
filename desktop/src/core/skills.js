// 직업 전투 방식과 스킬.
// - 기본 공격: 전사(검)는 근접 + 밀쳐내기, 나머지는 사거리 공격(밀쳐내기 없음). 사거리 전사 < 마법사 < 거너 < 궁수
// - 직업마다(1차 · 2차 · 3차) 자동 시전 스킬 1개 + 패시브 1개. 전직하면 앞 단계 스킬도 그대로 쓴다 (3차 = 자동 3개 · 패시브 3개)
// - 자동 시전 스킬은 정해진 초마다 저절로 나가는 액티브 스킬. 필드(사냥터 · 던전 · 보스전)와 보스전 계산이 같은 값을 쓴다.

import { JOBS } from './jobs.js';
import { isLegendKey, legendAutoByKey, legendDesc, legendSkillOf } from './legend-skills.js';
import { MOD_DEFS, modText, sumMods } from './mods.js';

/** 무기별 기본 공격. range = 도트(필드 1칸) 단위 사거리, cd = 공격 간격(초), mult = 한 번에 공격력의 몇 배 */
export const ATTACKS = {
  sword: { weapon: 'sword', kind: 'melee', label: '근접', range: 14, cd: 0.75, mult: 1, proj: null, speed: 0, knock: true },
  staff: { weapon: 'staff', kind: 'ranged', label: '중거리 마법', range: 38, cd: 0.95, mult: 1.25, proj: 'magic', speed: 120, knock: false },
  gun: { weapon: 'gun', kind: 'ranged', label: '원거리 사격', range: 52, cd: 0.6, mult: 0.8, proj: 'bullet', speed: 280, knock: false },
  bow: { weapon: 'bow', kind: 'ranged', label: '장거리 사격', range: 66, cd: 0.85, mult: 1.13, proj: 'arrow', speed: 170, knock: false },
};
/** 무기 종류 → 기본 공격 (무기가 없으면 맨손 근접) */
export function attackOf(weaponType) {
  return ATTACKS[weaponType] || ATTACKS.sword;
}
/** 기본 공격 투사체 색 (직업이 없을 때) */
export const PROJ_COLORS = { magic: '#c9a0ff', bullet: '#ffe9a8', arrow: '#e8dcc8' };

/** 자동 시전 스킬 차수별 기본값 (재사용 대기시간 초, 기본 공격 한 대의 몇 배) */
export const TIER_AUTO = { 1: { cd: 7, mult: 1.8 }, 2: { cd: 10, mult: 2.6 }, 3: { cd: 14, mult: 3.8 } };
const PACE = { fast: { cd: 0.8, mult: 0.8 }, normal: { cd: 1, mult: 1 }, heavy: { cd: 1.25, mult: 1.25 } };
/** 보스전 계산: 자동 시전 한 번 = 초당 피해 × 0.75 × 배율 (기본 공격 한 대 ≈ 초당 피해의 0.75) */
export const AUTO_HIT = 0.75;
/** 보스전에서 자동 시전 스킬 첫 사용 (전투에 들어선 뒤 몇 초) */
export const AUTO_FIRST = [2, 4, 6, 8];

/**
 * 스킬 메커니즘: 직업마다 하나씩, 84개가 모두 다르게 움직인다 (같은 동작에 색 · 개수만 바꾼 스킬 없음).
 * 필드 런타임(skillfx.js · 안드로이드 SkillFx.java)이 mech 이름으로 동작을 고른다.
 *   label = 종류(짧게), reach = 이 거리 안에 적이 있으면 시전, desc = 설명 ({p} = 공격력의 몇 %)
 */
export const MECHS = {
  // 전사
  dash: { label: '돌진', reach: 44, desc: '가장 가까운 적을 꿰뚫고 돌진해 지나간 길의 모든 적에게 {p} 피해' },
  rush: { label: '방패 돌격', reach: 40, desc: '방패를 앞세워 달려가 적을 밀어붙인 뒤 들이받아 {p} 피해 + 1.2초 기절' },
  wall: { label: '방벽', reach: 36, desc: '앞에 돌 성벽을 세워 4초 동안 적을 막고, 성벽에 닿는 적을 가시로 찔러 (합계 약 {p})' },
  guards: { label: '소환 · 행진', reach: 50, desc: '근위병 둘을 불러 앞으로 행진하며 창으로 찔러 밀쳐냄 (합계 약 {p})' },
  dive: { label: '강하', reach: 60, desc: '하늘 높이 뛰어올라 적에게 창을 내리꽂아 {p} 피해, 3초 동안 땅이 불탐' },
  hammer: { label: '부메랑', reach: 56, desc: '회전하는 망치를 던져 갈 때와 돌아올 때 닿는 적마다 {p*0.5}씩 피해' },
  spin: { label: '회전 돌진', reach: 34, desc: '회전베기로 적 사이를 휘젓고 나아가며 1.2초 동안 {p} 피해' },
  gather: { label: '끌어모으기', reach: 40, desc: '뛰어올라 땅을 굴러 주위 적을 끌어모은 뒤 충격파로 {p} 피해 + 1초 기절' },
  blinks: { label: '순간이동 연참', reach: 50, desc: '적 최대 5마리 사이를 순간이동하며 하나씩 베어 {p*0.45}씩 피해, 벨 때마다 체력 회복' },
  roar: { label: '포효', reach: 30, desc: '포효로 주위 적을 밀쳐내고 {p} 피해 + 2초 동안 겁에 질려 도망' },
  execute: { label: '처형', reach: 50, desc: '체력이 가장 낮은 적에게 거대한 낫을 내리쳐 {p} 피해, 체력이 35% 아래면 즉시 처치 (보스 제외)' },
  wave: { label: '관통 검기', reach: 60, desc: '초승달 검기를 날려 일직선의 모든 적을 꿰뚫어 {p} 피해' },
  swords: { label: '낙하검', reach: 60, desc: '적마다 머리 위에 빛의 검을 띄웠다가 한꺼번에 내리꽂아 {p*0.6}씩 피해' },
  orbit: { label: '회전 칼날', reach: 26, desc: '칼날 3개가 4초 동안 몸 주위를 돌며 닿는 적을 베어 (합계 약 {p})' },
  iai: { label: '발도', reach: 50, desc: '자세를 잡았다가 적 무리 뒤로 번쩍 지나가고, 잠시 뒤 지나간 모든 적이 한꺼번에 베여 {p} 피해' },
  teleport: { label: '순간이동', reach: 56, desc: '마검을 던져 꽂힌 자리로 순간이동하고 마력 폭발로 주위 적에게 {p} 피해' },
  pillar: { label: '빛기둥 · 회복', reach: 70, desc: '적에게 하늘의 빛기둥을 내려 {p} 피해, 내 최대 체력 6% 회복' },
  dome: { label: '밀어내기 결계', reach: 24, desc: '3초 동안 나를 감싸는 성역이 안의 적을 밖으로 밀어내며 {p} 피해' },
  chains: { label: '속박', reach: 44, desc: '주위 모든 적을 빛의 사슬로 2초 묶고 {p*0.4}씩 피해 + 성화 화상' },
  vault: { label: '도약', reach: 46, desc: '빛의 날개로 적 무리를 뛰어넘으며 깃털 폭탄 3개를 떨어뜨려 {p} 피해' },
  bell: { label: '종소리 파동', reach: 30, desc: '머리 위 황금 종이 3번 울려 파동마다 {p*0.334} 피해, 마지막 종소리는 1초 기절' },
  // 궁수
  rain: { label: '화살비', reach: 76, desc: '하늘로 쏜 화살 8발이 적 주위에 쏟아져 발마다 {p*0.22} 피해' },
  flip: { label: '후퇴 사격', reach: 50, desc: '공중제비로 뒤로 물러나며 공중에서 화살 3발을 부채꼴로 쏴 발마다 {p*0.45} 피해' },
  tornado: { label: '회오리', reach: 60, desc: '화살이 회오리바람으로 변해 앞으로 나아가며 적을 휘말아 끌고 가 {p} 피해' },
  wolves: { label: '소환 · 추격', reach: 60, desc: '늑대 2마리가 4초 동안 적에게 달려들어 물어뜯고 출혈 (합계 약 {p})' },
  split: { label: '분열', reach: 70, desc: '첫 적을 맞힌 화살이 4갈래로 갈라져 뒤쪽 적까지 맞혀 {p} 피해' },
  vines: { label: '속박 장판', reach: 40, desc: '앞으로 가시 덩굴이 뻗어 나가 닿은 적을 2초 묶고 {p} 피해, 덩굴 위 적은 계속 찔림' },
  pierce: { label: '관통 저격', reach: 80, desc: '조준선을 겨눈 뒤 일직선을 꿰뚫는 화살로 {p} 피해 (하나 꿰뚫을 때마다 25% 강해짐)' },
  hawk: { label: '소환 · 급강하', reach: 70, desc: '사냥매가 하늘을 돌다 3번 내리꽂혀 발톱으로 {p} 피해' },
  clones: { label: '분신', reach: 66, desc: '그림자 분신 둘이 나타나 그림자 화살을 3발씩 쏴 (합계 약 {p})' },
  headshot: { label: '헤드샷', reach: 80, desc: '가장 강한 적을 조준해 반드시 치명타가 나는 한 발로 {p} 피해 + 1초 기절' },
  zigzag: { label: '번개 궤적', reach: 70, desc: '번개 화살이 위아래로 꺾이며 날아가 닿는 적마다 {p} 피해 + 감전' },
  triple: { label: '삼원소', reach: 66, desc: '불 · 얼음 · 번개 화살을 차례로 쏴 화상 · 둔화 · 기절을 걸고 발마다 {p*0.35} 피해' },
  wildfire: { label: '번지는 불', reach: 66, desc: '불화살에 맞은 적이 불타고, 불길이 옆의 적에게 번져 나가며 {p} 피해' },
  bloom: { label: '서리꽃', reach: 70, desc: '적을 꿰뚫는 얼음 화살이 지나간 적마다 서리꽃을 피워 터뜨리고 얼려 {p} 피해' },
  prism: { label: '굴절', reach: 70, desc: '빛의 화살이 첫 적에게서 3갈래 광선으로 굴절해 다른 적까지 {p} 피해' },
  fox: { label: '소환 · 호위', reach: 66, desc: '여우 정령이 4.5초 동안 내 주위를 돌며 유도 정령탄을 쏴 (합계 약 {p})' },
  trap: { label: '덫', reach: 60, desc: '곰 덫 2개를 던져 두어 밟은 적에게 {p*0.55} 피해 + 2.5초 묶기' },
  net: { label: '그물', reach: 60, desc: '그물을 던져 넓게 덮어 {p} 피해 + 3초 동안 70% 둔화 · 받는 피해 25% 증가' },
  cloud: { label: '독구름', reach: 60, desc: '천천히 적을 쫓아가는 독안개를 만들어 독이 최대 5번 겹쳐 쌓임 (합계 약 {p})' },
  bounty: { label: '현상금', reach: 66, desc: '적 3마리에게 현상금 표식을 달아 {p*0.4}씩 피해, 표식이 붙은 적이 죽으면 폭발하고 동전을 더 떨어뜨림' },
  mines: { label: '지뢰', reach: 60, desc: '지뢰 5개를 흩뿌려 밟으면 터지고 옆 지뢰까지 연쇄 폭발 (발마다 {p*0.35})' },
  // 거너
  burst: { label: '연사', reach: 52, desc: '가까운 적에게 총알 5발을 빠르게 쏴 발마다 {p*0.22} 피해' },
  twirl: { label: '회전 난사', reach: 46, desc: '제자리에서 돌며 쌍권총을 좌우로 번갈아 8발 쏴 발마다 {p*0.16} 피해' },
  buckshot: { label: '산탄', reach: 26, desc: '가까이 붙은 적에게 산탄 7발을 퍼부어 멀리 날려 보내며 발마다 {p*0.2} 피해' },
  ricochet: { label: '도탄', reach: 60, desc: '총알이 적 사이를 최대 6번 튕겨 다니며 {p*0.3}씩 피해' },
  counter: { label: '반격 자세', reach: 40, desc: '3초 동안 반격 자세: 가까이 다가오는 적을 저절로 쏴 날려 보냄 (발마다 {p*0.25})' },
  flare: { label: '조명', reach: 66, desc: '조명탄을 띄워 4초 동안 빛 안의 적이 받는 피해 30% 증가 · 30% 둔화 (합계 약 {p})' },
  bounce: { label: '튕기는 포탄', reach: 60, desc: '땅에 3번 튕기는 포탄이 튈 때마다 터져 {p*0.334}씩 피해' },
  cluster: { label: '집속탄', reach: 76, desc: '높이 쏜 포탄이 공중에서 작은 폭탄 6개로 나뉘어 쏟아져 발마다 {p*0.22} 피해' },
  roll: { label: '굴러가는 포탄', reach: 50, desc: '거대한 쇠공이 굴러가며 적을 밀고 가다가 끝에서 터져 {p} 피해' },
  missiles: { label: '유도 미사일', reach: 70, desc: '하늘로 솟은 미사일 4발이 각자 적을 쫓아가 터져 발마다 {p*0.3} 피해' },
  airraid: { label: '공중 폭격', reach: 80, desc: '폭격기가 지나가며 앞쪽으로 폭탄 6발을 줄지어 떨어뜨려 발마다 {p*0.25} 피해' },
  turret: { label: '소환 · 포탑', reach: 60, desc: '포탑을 세워 5초 동안 총알을 쏴 (합계 약 {p})' },
  tesla: { label: '소환 · 감전', reach: 56, desc: '테슬라 코일을 세워 4초 동안 가까운 적 3마리에게 전기를 튀겨 감전 (합계 약 {p})' },
  mech: { label: '소환 · 강하', reach: 50, desc: '강철 거인이 하늘에서 떨어져 내려찍고 3초 동안 걸어 다니며 주먹질 (합계 약 {p})' },
  drones: { label: '소환 · 공중', reach: 70, desc: '드론 3대가 적 머리 위에 떠서 3초 동안 레이저를 내리쏴 (합계 약 {p})' },
  sweep: { label: '쓸어내는 레이저', reach: 64, desc: '눈에서 쏜 레이저가 가까운 땅부터 먼 땅까지 훑으며 {p} 피해 + 화상' },
  flamer: { label: '화염 방사', reach: 30, desc: '1.5초 동안 앞으로 불길을 뿜어 {p} 피해 + 화상' },
  overheat: { label: '강화', reach: 50, desc: '과열된 총구가 열기를 뿜어 {p*0.4} 피해, 4초 동안 기본 공격이 터지는 화염탄' },
  sticky: { label: '점착 폭탄', reach: 56, desc: '적에게 폭탄을 붙여 2초 뒤 크게 터뜨려 {p} 피해 (적이 움직여도 붙어 다님)' },
  rail: { label: '레일건', reach: 80, desc: '힘을 모아 화면 끝까지 꿰뚫는 광선을 쏘고, 잠시 뒤 광선 자리가 폭발 (합계 {p})' },
  frag: { label: '파편', reach: 56, desc: '한 번 튕긴 수류탄이 터지며 사방으로 파편이 튀어 {p} 피해' },
  // 마법사
  orb: { label: '마력 구체', reach: 56, desc: '느리게 나아가는 마력 구체가 가까운 적을 지지고 끝에서 터져 {p} 피해' },
  fireball: { label: '폭발', reach: 60, desc: '불덩이를 날려 처음 닿은 적 주위를 폭발시켜 {p} 피해 + 화상' },
  firering: { label: '불 감옥', reach: 56, desc: '적 무리를 불의 고리로 가둬 3초 동안 못 나오게 하고 태움 (합계 약 {p})' },
  phoenix: { label: '소환 · 비행', reach: 70, desc: '불사조가 뒤에서 날아와 앞을 가로지르며 지나간 적을 태워 {p} 피해 + 화상' },
  meteor: { label: '운석', reach: 76, desc: '그림자가 드리운 자리에 운석이 떨어져 {p} 피해, 주위 적을 날려 보냄' },
  geyser: { label: '용암 간헐천', reach: 60, desc: '적 발밑에 용암 웅덩이를 만들어 3번 솟구치게 해 띄우고 태움 (합계 약 {p})' },
  nova: { label: '서리 파동', reach: 30, desc: '서리 고리를 퍼뜨려 주위 적에게 {p} 피해 + 3초 동안 60% 둔화' },
  blizzard: { label: '눈보라', reach: 70, desc: '적 위에 눈구름을 띄워 3초 동안 얼음 조각을 쏟아 둔화 (합계 약 {p})' },
  zero: { label: '빙결', reach: 40, desc: '주위 모든 적을 2초 동안 얼렸다가 산산조각 내 {p} 피해' },
  snowman: { label: '미끼', reach: 56, desc: '눈사람 미끼를 세워 3초 동안 적을 끌어들이고, 터질 때 {p} 피해 + 얼림' },
  spikes: { label: '솟구침', reach: 56, desc: '얼음 가시가 앞으로 차례로 솟구쳐 적을 띄우고 {p} 피해 + 둔화' },
  chain: { label: '연쇄 번개', reach: 70, desc: '번개가 적 5마리를 잇달아 타고 흘러 {p} 피해 + 감전' },
  storm: { label: '뇌운', reach: 70, desc: '먹구름이 적을 따라다니며 3초 동안 벼락을 떨어뜨림 (합계 약 {p})' },
  vortex: { label: '소용돌이', reach: 60, desc: '폭풍의 눈이 2.4초 동안 주위 적을 빨아들이다 터져 {p} 피해' },
  sparks: { label: '튀는 불꽃', reach: 44, desc: '불꽃 6개가 2초 동안 땅을 마구 튀어 다니며 닿는 적을 감전 (합계 약 {p})' },
  lift: { label: '부양', reach: 46, desc: '주위 적을 1.4초 동안 공중에 띄웠다가 벼락과 함께 내리꽂아 {p} 피해 + 기절' },
  skeletons: { label: '소환 · 언데드', reach: 56, desc: '해골 병사 3명이 땅에서 일어나 3.5초 동안 적을 벰 (합계 약 {p})' },
  drain: { label: '흡수', reach: 50, desc: '가까운 적 둘과 생명 줄을 이어 2.2초 동안 {p} 피해를 빨아들이며 체력 회복' },
  bones: { label: '뼈 회오리', reach: 56, desc: '뼛조각 회오리가 적 하나를 감싸 따라다니며 주위까지 {p} 피해' },
  link: { label: '영혼 결속', reach: 50, desc: '적 4마리의 영혼을 사슬로 묶어 {p*0.3}씩 피해, 3.5초 동안 묶인 적끼리 받는 피해의 절반을 나눠 받음' },
  hex: { label: '변이', reach: 50, desc: '적 3마리를 3초 동안 개구리로 바꿔 공격을 못 하게 하고 {p*0.4}씩 피해 (보스는 잠깐 기절)' },
};

const A = (name, mech, color, color2, pace = 'normal') => ({ name, mech, color, color2, pace });
const P = (name, mods) => ({ name, mods });

/** 직업별 자동 시전 스킬 (mech = 메커니즘, 직업마다 다름) */
const AUTO = {
  // 전사
  warrior: A('돌진 베기', 'dash', '#ffe2b0', '#ffffff'),
  knight: A('방패 돌파', 'rush', '#9fd8ff', '#ffffff', 'heavy'),
  guardian: A('수호의 성벽', 'wall', '#b8a68a', '#e8f6ff', 'heavy'),
  royalguard: A('근위대 호출', 'guards', '#ffe08a', '#7fc8ff'),
  dragonknight: A('용창 강하', 'dive', '#ff7a3d', '#ffe066', 'heavy'),
  crusader: A('심판의 망치', 'hammer', '#ffe9a8', '#ffffff'),
  berserker: A('광란의 회전베기', 'spin', '#ff4d4d', '#ffd0d0'),
  warlord: A('패왕의 발구르기', 'gather', '#ff8c42', '#ffe066', 'heavy'),
  bloodrage: A('혈풍 연참', 'blinks', '#d7263d', '#ff9aa8'),
  barbarian: A('전쟁의 포효', 'roar', '#c9893f', '#ffd9b0'),
  deathbringer: A('사신의 처형', 'execute', '#9a5ae0', '#e1ccff', 'heavy'),
  swordmaster: A('질풍 검기', 'wave', '#bfe8ff', '#ffffff'),
  swordsaint: A('빛의 검 강림', 'swords', '#eaf6ff', '#9fd8ff'),
  bladedancer: A('칼날 원무', 'orbit', '#ff9ad5', '#ffe0f2'),
  samurai: A('일도 섬광', 'iai', '#ffffff', '#bfe8ff', 'heavy'),
  spellsword: A('마검 순간이동', 'teleport', '#b46cff', '#f0e0ff'),
  paladin: A('천상의 빛기둥', 'pillar', '#fff3a8', '#ffffff'),
  templar: A('성역 결계', 'dome', '#ffe08a', '#fffbe0'),
  inquisitor: A('심판의 사슬', 'chains', '#ffb347', '#fff3a8'),
  holyknight: A('광휘의 도약', 'vault', '#fff8d0', '#ffe08a'),
  saint: A('축복의 종', 'bell', '#ffd447', '#fffbe0'),
  // 궁수
  archer: A('화살비', 'rain', '#d8ffe6', '#ffffff'),
  ranger: A('후퇴 사격', 'flip', '#9ff5c8', '#ffffff'),
  windwalker: A('회오리 화살', 'tornado', '#b8f5d2', '#ffffff'),
  beastmaster: A('늑대 무리', 'wolves', '#cfd6e0', '#ff6d6d'),
  pathfinder: A('분열 화살', 'split', '#ffd447', '#fff3a8'),
  sylvanguard: A('가시 덩굴', 'vines', '#4cd98a', '#b8f5d2'),
  sniper: A('관통 저격', 'pierce', '#ffffff', '#ff4d6d', 'heavy'),
  hawkeye: A('사냥매', 'hawk', '#e0c08a', '#fff3d0'),
  shadowsniper: A('그림자 분신', 'clones', '#7a5ae0', '#e1ccff'),
  deadeye: A('헤드샷', 'headshot', '#ff4d6d', '#ffd0d8', 'heavy'),
  stormarrow: A('지그재그 번개 화살', 'zigzag', '#ffe066', '#ffffff'),
  elementalarcher: A('삼원소 화살', 'triple', '#7fe3ff', '#ff7a3d'),
  flamearrow: A('들불 화살', 'wildfire', '#ff7a3d', '#ffe066'),
  frostarrow: A('서리꽃 화살', 'bloom', '#bfe8ff', '#ffffff'),
  lightarrow: A('빛의 굴절', 'prism', '#fff3a8', '#ffffff'),
  spiritweaver: A('여우 정령', 'fox', '#7fe3ff', '#e0fbff'),
  trapper: A('곰 덫', 'trap', '#c9a26b', '#ffe9a8'),
  hunter: A('사냥 그물', 'net', '#d8c48a', '#ffffff'),
  venomstalker: A('맹독 안개', 'cloud', '#9be15d', '#e0ffb0'),
  bountyhunter: A('현상금 표식', 'bounty', '#ffd447', '#fff3a8'),
  mastertrapper: A('지뢰밭', 'mines', '#ff9f43', '#ff4d6d'),
  // 거너
  gunner: A('속사', 'burst', '#ffd447', '#ffffff', 'fast'),
  gunslinger: A('쌍권총 회전 난사', 'twirl', '#ffe9a8', '#ffffff', 'fast'),
  desperado: A('산탄 난사', 'buckshot', '#ff9f43', '#ffe066'),
  trickster: A('도탄 사격', 'ricochet', '#ffd447', '#ffffff'),
  duelist: A('반격 태세', 'counter', '#ffffff', '#ffe9a8'),
  peacemaker: A('조명탄', 'flare', '#fff3a8', '#ff7a3d'),
  cannonshooter: A('튀는 포탄', 'bounce', '#c9d1e0', '#ffe066'),
  artillery: A('집속탄', 'cluster', '#ff9f43', '#ffe066'),
  destroyer: A('구르는 쇠공', 'roll', '#ff5a2a', '#ffe066', 'heavy'),
  rocketeer: A('유도 미사일', 'missiles', '#ffb35c', '#ffffff'),
  siegebreaker: A('공중 폭격', 'airraid', '#c2621a', '#ffd9b0', 'heavy'),
  mechanic: A('소형 포탑', 'turret', '#9fb4c8', '#ffe066'),
  engineer: A('테슬라 코일', 'tesla', '#7fc8ff', '#ffffff'),
  mechapilot: A('강철 거인 강하', 'mech', '#c9d1e0', '#ff9f43', 'heavy'),
  dronemaster: A('레이저 드론', 'drones', '#7fe3ff', '#ff4d6d'),
  cyborg: A('소각 레이저', 'sweep', '#ff4d6d', '#ffffff'),
  blaster: A('화염 분사', 'flamer', '#ff7a3d', '#ffe066'),
  pyro: A('과열 화염탄', 'overheat', '#ff5a2a', '#ffe066'),
  demolisher: A('점착 폭탄', 'sticky', '#ffb35c', '#ff4d6d'),
  plasmagunner: A('레일건', 'rail', '#c07bff', '#ffffff', 'heavy'),
  grenadier: A('파편 수류탄', 'frag', '#6fdc8c', '#ffe066'),
  // 마법사
  mage: A('마력 구체', 'orb', '#c9a0ff', '#ffffff'),
  pyromancer: A('폭염구', 'fireball', '#ff7a3d', '#ffe066'),
  inferno: A('불의 고리', 'firering', '#ff5a2a', '#ffe066'),
  phoenixcaller: A('불사조 강림', 'phoenix', '#ff9f43', '#fff3a8', 'heavy'),
  meteormaster: A('유성 낙하', 'meteor', '#ff7a3d', '#ffe066', 'heavy'),
  lavalord: A('용암 간헐천', 'geyser', '#ff5a2a', '#ffb35c'),
  cryomancer: A('서리 고리', 'nova', '#bfe8ff', '#ffffff'),
  blizzardmage: A('눈보라 구름', 'blizzard', '#eaf6ff', '#9fd8ff'),
  icelord: A('절대영도', 'zero', '#9fd8ff', '#ffffff', 'heavy'),
  frostwitch: A('눈사람 미끼', 'snowman', '#bfe8ff', '#b46cff'),
  glacier: A('빙하 가시', 'spikes', '#9fd8ff', '#ffffff'),
  electromancer: A('전류 사슬', 'chain', '#ffe066', '#ffffff'),
  thunderlord: A('뇌운', 'storm', '#fff2a0', '#9fb4c8'),
  tempest: A('폭풍의 눈', 'vortex', '#9fd8ff', '#ffffff'),
  sparkwizard: A('튀는 불꽃', 'sparks', '#ffd447', '#ffffff', 'fast'),
  skywarden: A('천공 부양', 'lift', '#bfe8ff', '#ffffff'),
  necromancer: A('해골 병사 깨우기', 'skeletons', '#e8e0d0', '#9be15d'),
  lich: A('영혼 흡수', 'drain', '#9be15d', '#b46cff'),
  bonelord: A('뼈 폭풍', 'bones', '#e8e0d0', '#ffffff'),
  soulreaper: A('영혼 결속', 'link', '#7fe3ff', '#e0fbff'),
  hexcaster: A('변이의 저주', 'hex', '#b46cff', '#9be15d'),
};

/** 직업별 패시브 스킬 */
const PASSIVE = {
  warrior: P('전투 숙련', { atkPct: 6, hpPct: 4 }),
  knight: P('굳건한 방패', { defPct: 10, hpPct: 6 }),
  guardian: P('불굴', { defPct: 14, hpPct: 10, regen: 1 }),
  royalguard: P('왕의 방패', { defPct: 10, atkPct: 8, dodge: 4 }),
  dragonknight: P('용의 피', { atkPct: 14, hpPct: 8 }),
  crusader: P('신념의 갑주', { hpPct: 14, regen: 1.5, defPct: 6 }),
  berserker: P('피의 갈증', { atkPct: 10, leech: 2 }),
  warlord: P('정복자', { atkPct: 16, boss: 8 }),
  bloodrage: P('광혈', { critDmg: 25, leech: 3, crit: 3 }),
  barbarian: P('야만의 체력', { hpPct: 18, atkPct: 8 }),
  deathbringer: P('죽음의 손길', { critDmg: 30, atkPct: 10 }),
  swordmaster: P('검의 길', { crit: 5, critDmg: 15 }),
  swordsaint: P('무아지경', { crit: 8, critDmg: 25 }),
  bladedancer: P('무희의 발놀림', { aspd: 15, dodge: 6 }),
  samurai: P('거합의 극의', { critDmg: 35, crit: 4 }),
  spellsword: P('마력 칼날', { skillDmg: 18, atkPct: 8 }),
  paladin: P('빛의 가호', { hpPct: 8, regen: 1, defPct: 5 }),
  templar: P('신전의 맹세', { defPct: 14, hpPct: 10 }),
  inquisitor: P('이단 심판', { atkPct: 12, boss: 12 }),
  holyknight: P('백은의 축복', { atkPct: 10, defPct: 10, hpPct: 6 }),
  saint: P('성자의 은총', { regen: 2.5, hpPct: 14, luckPct: 8 }),

  archer: P('명사수의 눈', { crit: 4, range: 10 }),
  ranger: P('숲의 발걸음', { aspd: 10, move: 10, dodge: 4 }),
  windwalker: P('순풍', { aspd: 18, crit: 4 }),
  beastmaster: P('야수와의 유대', { hpPct: 12, atkPct: 8, regen: 1 }),
  pathfinder: P('길잡이의 직감', { drop: 8, luckPct: 10, atkPct: 6 }),
  sylvanguard: P('숲의 수호', { defPct: 12, hpPct: 10, regen: 1 }),
  sniper: P('급소 조준', { crit: 6, critDmg: 15 }),
  hawkeye: P('매의 눈', { crit: 10, range: 15 }),
  shadowsniper: P('암영', { critDmg: 30, dodge: 6 }),
  deadeye: P('백발백중', { crit: 12, critDmg: 20 }),
  stormarrow: P('폭풍의 시위', { aspd: 14, skillDmg: 14 }),
  elementalarcher: P('정령 친화', { skillDmg: 12, luckPct: 8 }),
  flamearrow: P('작열', { atkPct: 14, critDmg: 15 }),
  frostarrow: P('얼음 심장', { defPct: 12, hpPct: 10, critDmg: 10 }),
  lightarrow: P('빛의 축복', { regen: 1.5, luckPct: 12, drop: 5 }),
  spiritweaver: P('영혼의 실', { skillDmg: 20, cdr: 10 }),
  trapper: P('사냥꾼의 준비', { atkPct: 8, drop: 6 }),
  hunter: P('대물 사냥', { boss: 15, atkPct: 10 }),
  venomstalker: P('독의 달인', { skillDmg: 16, crit: 5 }),
  bountyhunter: P('현상금 사냥꾼', { gold: 15, drop: 8, atkPct: 6 }),
  mastertrapper: P('함정 장인', { skillDmg: 18, defPct: 8 }),

  gunner: P('사격 훈련', { aspd: 8, atkPct: 5 }),
  gunslinger: P('빠른 손', { aspd: 14, crit: 4 }),
  desperado: P('무법자', { atkPct: 14, critDmg: 15 }),
  trickster: P('곡예', { dodge: 8, aspd: 12, crit: 4 }),
  duelist: P('결투 신청', { boss: 15, critDmg: 15 }),
  peacemaker: P('보안관 배지', { defPct: 10, hpPct: 8, gold: 8 }),
  cannonshooter: P('중화기', { atkPct: 10, boss: 6 }),
  artillery: P('탄도 계산', { skillDmg: 16, range: 12 }),
  destroyer: P('강철 몸', { hpPct: 16, defPct: 10 }),
  rocketeer: P('추진력', { critDmg: 25, aspd: 8 }),
  siegebreaker: P('성벽 파괴자', { boss: 18, defPct: 8 }),
  mechanic: P('정비 기술', { cdr: 8, defPct: 6 }),
  engineer: P('설계도', { defPct: 12, cdr: 10 }),
  mechapilot: P('강화 장갑', { hpPct: 18, defPct: 8 }),
  dronemaster: P('편대 지휘', { skillDmg: 16, crit: 5 }),
  cyborg: P('기계 심장', { aspd: 16, atkPct: 8 }),
  blaster: P('점화', { atkPct: 8, skillDmg: 8 }),
  pyro: P('불꽃 심장', { atkPct: 14, critDmg: 15 }),
  demolisher: P('폭파 전문가', { hpPct: 12, skillDmg: 14 }),
  plasmagunner: P('고에너지', { skillDmg: 20, cdr: 8 }),
  grenadier: P('투척 숙련', { aspd: 10, atkPct: 10, range: 8 }),

  mage: P('마력 순환', { skillDmg: 8, luckPct: 6 }),
  pyromancer: P('불의 친화', { atkPct: 10, skillDmg: 8 }),
  inferno: P('지옥의 열기', { skillDmg: 22, atkPct: 8 }),
  phoenixcaller: P('불사조의 깃', { hpPct: 16, regen: 2 }),
  meteormaster: P('천체 마법', { skillDmg: 18, critDmg: 15 }),
  lavalord: P('용암 갑옷', { defPct: 14, hpPct: 8 }),
  cryomancer: P('냉정', { defPct: 8, skillDmg: 8 }),
  blizzardmage: P('한파', { skillDmg: 20, cdr: 8 }),
  icelord: P('얼음 군주', { defPct: 16, hpPct: 10 }),
  frostwitch: P('서리 마녀', { crit: 8, critDmg: 18 }),
  glacier: P('빙하의 몸', { hpPct: 18, defPct: 8 }),
  electromancer: P('전류', { crit: 5, aspd: 6 }),
  thunderlord: P('뇌신', { atkPct: 14, critDmg: 15 }),
  tempest: P('폭풍의 화신', { skillDmg: 20, aspd: 8 }),
  sparkwizard: P('과충전', { crit: 10, cdr: 6 }),
  skywarden: P('하늘의 가호', { defPct: 10, hpPct: 10, luckPct: 8 }),
  necromancer: P('죽음의 계약', { hpPct: 8, leech: 2 }),
  lich: P('불멸의 성물함', { skillDmg: 20, hpPct: 8 }),
  bonelord: P('뼈 갑옷', { defPct: 16, hpPct: 8 }),
  soulreaper: P('영혼 흡수', { leech: 4, critDmg: 18 }),
  hexcaster: P('저주술', { boss: 12, skillDmg: 12 }),
};

/** 메커니즘 종류 이름 (도움말 · 직업 화면) */
export const MECH_LABELS = Object.fromEntries(Object.entries(MECHS).map(([k, m]) => [k, m.label]));

const round1 = (v) => Math.round(v * 10) / 10;

/** 직업 하나의 자동 시전 스킬 (기본값, 패시브 반영 전). 'lg:…' 는 전설 무기 고유 스킬 */
export function autoSkillOf(jobId) {
  if (isLegendKey(jobId)) return legendAutoByKey(jobId);
  const j = JOBS[jobId];
  const a = AUTO[jobId];
  if (!j || !a) return null;
  const t = TIER_AUTO[j.tier];
  const pace = PACE[a.pace] || PACE.normal;
  const m = MECHS[a.mech];
  return {
    job: jobId, tier: j.tier, name: a.name, mech: a.mech, label: m.label, color: a.color, color2: a.color2, pace: a.pace,
    cd: Math.round(t.cd * pace.cd),
    mult: round1(t.mult * pace.mult),
    reach: m.reach,
  };
}

/** 직업 하나의 패시브 */
export function passiveOf(jobId) {
  const p = PASSIVE[jobId];
  return p ? { job: jobId, tier: JOBS[jobId].tier, name: p.name, mods: { ...p.mods } } : null;
}

/** 스킬 설명 한 줄 */
export function autoDesc(a) {
  if (a.legend) return legendDesc(a);
  const m = MECHS[a.mech];
  const text = m ? m.desc : '적에게 {p} 피해';
  // {p} = 공격력의 몇 %, {p*0.4} = 그 40% (한 발 · 한 번에 들어가는 몫)
  return `${a.cd}초마다 ${text.replace(/\{p(?:\*([\d.]+))?\}/g, (_, f) => `공격력의 ${Math.round(a.mult * (f ? Number(f) : 1) * 100)}%`)}`;
}

export function passiveDesc(p) {
  return Object.entries(p.mods).map(([k, v]) => modText(k, v)).join(' · ');
}

/** 전직 경로의 스킬 묶음: 자동 시전(차수 순) · 패시브 · 패시브 합 */
export function jobKit(path) {
  const ids = (path || []).filter((id) => JOBS[id]);
  const autos = ids.map(autoSkillOf).filter(Boolean);
  const passives = ids.map(passiveOf).filter(Boolean);
  return { autos, passives, passive: sumMods(...passives.map((p) => p.mods)) };
}

/** 패시브 · 장비 옵션을 반영한 자동 시전 스킬 (재사용 대기시간 감소, 스킬 피해) */
export function tunedAutos(autos, { cdr = 0, skillDmg = 0 } = {}) {
  return autos.map((a) => ({
    ...a,
    cd: Math.max(2, Math.round(a.cd * (1 - Math.min(0.5, cdr)) * 10) / 10),
    mult: Math.round(a.mult * (1 + skillDmg) * 100) / 100,
  }));
}

/**
 * 보스전 계산용 전투 묶음 (입장할 때 저장 · 다른 플레이어와 같은 모양)
 *  dmg = 기본 공격 피해 배율 (공격 속도 · 치명타), autos = 자동 시전 [재사용 대기(초) · 배율(연속 시전 기대값 포함)]
 * stats = heroStats() 결과 (autos 는 패시브 · 장비 옵션을 반영한 값)
 */
export function fightKit(stats) {
  // 보스전 기본 피해에는 이미 '10% 확률 1.8배' 치명타가 들어 있으므로(평균 1.08배), 내 치명타 기대값과의 비율만 곱한다
  const crit = Math.max(0, Math.min(1, stats.critChance ?? 0.1));
  const dmg = ((1 + (stats.aspd || 0)) * (1 + crit * ((stats.critMult || 1.8) - 1))) / 1.08;
  return {
    dmg: Math.round(dmg * 1000) / 1000,
    autos: (stats.autos || []).map((a) => ({ cd: a.cd, mult: Math.round(a.mult * (1 + (stats.multicast || 0)) * 100) / 100, job: a.job })),
  };
}

/** 가상 플레이어: 직업 경로만으로 (장비 옵션은 전투력에 들어 있다고 본다) */
export function botKit(path) {
  const k = jobKit(path);
  const p = k.passive;
  const autos = tunedAutos(k.autos, { cdr: (p.cdr || 0) / 100, skillDmg: (p.skillDmg || 0) / 100 });
  return fightKit({
    autos, aspd: (p.aspd || 0) / 100, multicast: (p.multicast || 0) / 100,
    critChance: 0.15 + (p.crit || 0) / 100, critMult: 1.8 + (p.critDmg || 0) / 100,
  });
}

/**
 * 보스전 자동 시전 시각표 (정수 초). from = 내가 싸우기 시작한 초, until = 끝(미포함)
 * @returns {{ sec: number, idx: number }[]}
 */
export function autoCastTimes(kit, from, until) {
  const out = [];
  if (!kit || !kit.autos) return out;
  kit.autos.forEach((a, idx) => {
    const cd = Math.max(2, Math.round(a.cd));
    for (let s = from + AUTO_FIRST[idx % AUTO_FIRST.length]; s < until; s += cd) out.push({ sec: s, idx });
  });
  return out.sort((x, y) => x.sec - y.sec || x.idx - y.idx);
}

/** 원거리 기본 공격 빛깔: 장비 원소 피해 옵션(화염 · 냉기 · 번개) 중 가장 큰 것의 색, 없으면 null */
export function elemGlow(stats) {
  const e = (stats && stats.elem) || {};
  let best = null;
  for (const k of ['fire', 'cold', 'lightning']) if ((e[k] || 0) > 0 && (!best || e[k] > e[best])) best = k;
  return best ? MOD_DEFS[best].elem : null;
}

/** 모든 직업의 스킬 표 (도움말 · 아티팩트 · 엑셀) */
export function allJobSkills() {
  return Object.keys(JOBS).map((id) => ({ job: JOBS[id], auto: autoSkillOf(id), passive: passiveOf(id) }));
}

export { MOD_DEFS, legendSkillOf };
