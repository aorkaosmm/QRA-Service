// 직업 전투 방식과 스킬.
// - 기본 공격: 전사(검)는 근접 + 밀쳐내기, 나머지는 사거리 공격(밀쳐내기 없음). 사거리 전사 < 마법사 < 거너 < 궁수
// - 직업마다(1차 · 2차 · 3차) 자동 시전 스킬 1개 + 패시브 1개. 전직하면 앞 단계 스킬도 그대로 쓴다 (3차 = 자동 3개 · 패시브 3개)
// - 자동 시전 스킬은 정해진 초마다 저절로 나가는 액티브 스킬. 필드(사냥터 · 던전 · 보스전)와 보스전 계산이 같은 값을 쓴다.

import { JOBS } from './jobs.js';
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
export const AUTO_FIRST = [2, 4, 6];

/** 필드에서 스킬을 쓰는 거리 (이 안에 적이 있으면 시전) */
export const FX_REACH = {
  slash: 26, whirl: 22, beam: 64, pillar: 90, rain: 80, orb: 90, nova: 30, quake: 46, chain: 80, bomb: 80, summon: 70, aura: 22, cloud: 80, trap: 80,
};

const A = (name, fx, shape, color, color2, n = 1, pace = 'normal') => ({ name, fx, shape, color, color2, n, pace });
const P = (name, mods) => ({ name, mods });

/** 직업별 자동 시전 스킬 */
const AUTO = {
  // 전사
  warrior: A('검기 베기', 'slash', 'crescent', '#ffe2b0', '#ffffff'),
  knight: A('방패 충격파', 'aura', 'shield', '#9fd8ff', '#ffffff', 1, 'heavy'),
  guardian: A('수호의 성벽', 'aura', 'shield', '#7fc8ff', '#e8f6ff', 2, 'heavy'),
  royalguard: A('근위 검무', 'slash', 'cross', '#ffe08a', '#ffffff', 3),
  dragonknight: A('용창 돌격', 'beam', 'lance', '#ff7a3d', '#ffe066', 1, 'heavy'),
  crusader: A('빛의 망치', 'pillar', 'holy', '#ffe9a8', '#ffffff', 2),
  berserker: A('광란의 회전', 'whirl', 'blood', '#ff4d4d', '#ffd0d0', 2, 'fast'),
  warlord: A('패왕 진각', 'quake', 'rock', '#ff8c42', '#ffe066', 1, 'heavy'),
  bloodrage: A('핏빛 난무', 'whirl', 'blood', '#d7263d', '#ff9aa8', 3, 'fast'),
  barbarian: A('거인의 발구르기', 'quake', 'rock', '#c9893f', '#ffd9b0', 2, 'heavy'),
  deathbringer: A('사신의 낫', 'slash', 'reaper', '#9a5ae0', '#e1ccff', 2),
  swordmaster: A('질풍 검격', 'beam', 'wave', '#bfe8ff', '#ffffff'),
  swordsaint: A('만검 낙하', 'rain', 'blade', '#eaf6ff', '#ffffff', 7),
  bladedancer: A('칼날 폭풍', 'whirl', 'blade', '#ff9ad5', '#ffe0f2', 3, 'fast'),
  samurai: A('일도양단', 'beam', 'cut', '#ffffff', '#bfe8ff', 1, 'heavy'),
  spellsword: A('마력 검탄', 'orb', 'arcane', '#b46cff', '#f0e0ff'),
  paladin: A('성스러운 일격', 'pillar', 'holy', '#fff3a8', '#ffffff'),
  templar: A('성역 결계', 'aura', 'holy', '#ffe08a', '#fffbe0', 2, 'heavy'),
  inquisitor: A('정화의 불꽃', 'pillar', 'flame', '#ffb347', '#fff3a8', 3),
  holyknight: A('백은 검무', 'slash', 'holy', '#fff8d0', '#ffffff', 2),
  saint: A('은총의 파동', 'nova', 'holy', '#fffbe0', '#ffe08a', 1, 'heavy'),
  // 궁수
  archer: A('화살 세례', 'rain', 'arrow', '#d8ffe6', '#ffffff', 5),
  ranger: A('바람 가르기', 'beam', 'wind', '#9ff5c8', '#ffffff'),
  windwalker: A('폭풍 화살비', 'rain', 'arrow', '#b8f5d2', '#ffffff', 10, 'fast'),
  beastmaster: A('늑대 소환', 'summon', 'wolf', '#cfd6e0', '#ffffff'),
  pathfinder: A('폭렬 화살', 'bomb', 'arrow', '#ffd447', '#fff3a8'),
  sylvanguard: A('가시 덩굴 결계', 'aura', 'vine', '#4cd98a', '#b8f5d2', 2, 'heavy'),
  sniper: A('관통 저격', 'beam', 'snipe', '#ffffff', '#fff3a8', 1, 'heavy'),
  hawkeye: A('사냥매 풀기', 'summon', 'hawk', '#e0c08a', '#fff3d0'),
  shadowsniper: A('그림자 탄환', 'beam', 'shadow', '#7a5ae0', '#e1ccff', 1, 'heavy'),
  deadeye: A('조준 표식', 'pillar', 'mark', '#ff4d6d', '#ffd0d8', 1, 'heavy'),
  stormarrow: A('뇌전 연쇄', 'chain', 'bolt', '#ffe066', '#ffffff', 4),
  elementalarcher: A('정령 구체', 'orb', 'spirit', '#7fe3ff', '#e0fbff'),
  flamearrow: A('화염 낙하 사격', 'rain', 'fire', '#ff7a3d', '#ffe066', 8),
  frostarrow: A('서리 폭발', 'orb', 'ice', '#bfe8ff', '#ffffff'),
  lightarrow: A('광휘 낙하', 'rain', 'light', '#fff3a8', '#ffffff', 8),
  spiritweaver: A('정령 수호자', 'summon', 'spirit', '#7fe3ff', '#ffffff', 1, 'heavy'),
  trapper: A('가시 덫', 'trap', 'spike', '#c9a26b', '#ffe9a8', 2),
  hunter: A('사냥 그물', 'trap', 'net', '#d8c48a', '#ffffff'),
  venomstalker: A('맹독 안개', 'cloud', 'poison', '#9be15d', '#e0ffb0'),
  bountyhunter: A('현상금 표식', 'pillar', 'mark', '#ffd447', '#fff3a8', 2),
  mastertrapper: A('폭약 덫', 'trap', 'bomb', '#ff9f43', '#ffe066', 3),
  // 거너
  gunner: A('연발 사격', 'beam', 'burst', '#ffd447', '#ffffff', 3, 'fast'),
  gunslinger: A('쌍권총 난사', 'beam', 'burst', '#ffe9a8', '#ffffff', 5, 'fast'),
  desperado: A('무법자의 탄막', 'beam', 'burst', '#ff9f43', '#ffe066', 8, 'fast'),
  trickster: A('도탄 사격', 'chain', 'ricochet', '#ffd447', '#ffffff', 5),
  duelist: A('심장 조준', 'beam', 'snipe', '#ffffff', '#ffe9a8', 1, 'heavy'),
  peacemaker: A('신호탄', 'bomb', 'flare', '#fff3a8', '#ffffff'),
  cannonshooter: A('포탄 발사', 'bomb', 'shell', '#c9d1e0', '#ffe066', 1, 'heavy'),
  artillery: A('포격 지원', 'rain', 'shell', '#ff9f43', '#ffe066', 5, 'heavy'),
  destroyer: A('파쇄 포탄', 'bomb', 'shell', '#ff5a2a', '#ffe066', 2, 'heavy'),
  rocketeer: A('유도 로켓', 'bomb', 'rocket', '#ffb35c', '#ffffff', 4),
  siegebreaker: A('성문 파쇄', 'quake', 'blast', '#c2621a', '#ffd9b0', 1, 'heavy'),
  mechanic: A('소형 포탑', 'summon', 'turret', '#9fb4c8', '#ffe066'),
  engineer: A('자동 포대', 'summon', 'turret', '#7fc8ff', '#ffffff', 1, 'heavy'),
  mechapilot: A('강철 거인 호출', 'summon', 'mech', '#c9d1e0', '#ff9f43', 1, 'heavy'),
  dronemaster: A('정찰 드론', 'summon', 'drone', '#7fe3ff', '#ffffff', 3),
  cyborg: A('눈부신 레이저', 'beam', 'laser', '#ff4d6d', '#ffffff'),
  blaster: A('불꽃 폭풍', 'beam', 'flame', '#ff7a3d', '#ffe066', 1, 'fast'),
  pyro: A('불바다', 'cloud', 'fire', '#ff5a2a', '#ffe066'),
  demolisher: A('시한 폭탄', 'trap', 'bomb', '#ffb35c', '#ffffff', 4),
  plasmagunner: A('플라즈마 광선', 'beam', 'plasma', '#c07bff', '#ffffff', 1, 'heavy'),
  grenadier: A('파편 수류탄', 'bomb', 'grenade', '#6fdc8c', '#ffe066', 3),
  // 마법사
  mage: A('마력 폭발', 'orb', 'arcane', '#c9a0ff', '#ffffff'),
  pyromancer: A('불기둥', 'pillar', 'flame', '#ff7a3d', '#ffe066', 2),
  inferno: A('화염 고리', 'nova', 'fire', '#ff5a2a', '#ffe066', 1, 'heavy'),
  phoenixcaller: A('불새의 날갯짓', 'summon', 'phoenix', '#ff9f43', '#fff3a8', 1, 'heavy'),
  meteormaster: A('유성 낙하', 'rain', 'meteor', '#ff7a3d', '#ffe066', 3, 'heavy'),
  lavalord: A('용암 웅덩이', 'cloud', 'lava', '#ff5a2a', '#ffb35c'),
  cryomancer: A('서리 고리', 'nova', 'frost', '#bfe8ff', '#ffffff'),
  blizzardmage: A('얼음 송곳비', 'rain', 'shard', '#eaf6ff', '#ffffff', 10),
  icelord: A('서리 성채', 'aura', 'ice', '#9fd8ff', '#ffffff', 2, 'heavy'),
  frostwitch: A('서리 구슬', 'orb', 'ice', '#bfe8ff', '#b46cff', 2),
  glacier: A('빙하 솟구침', 'pillar', 'ice', '#9fd8ff', '#ffffff', 3, 'heavy'),
  electromancer: A('전류 사슬', 'chain', 'bolt', '#ffe066', '#ffffff', 3),
  thunderlord: A('천둥 낙뢰', 'pillar', 'bolt', '#fff2a0', '#ffffff', 3),
  tempest: A('폭풍의 눈', 'whirl', 'storm', '#9fd8ff', '#ffffff', 2),
  sparkwizard: A('불꽃 튀는 사슬', 'chain', 'bolt', '#ffd447', '#ffffff', 6, 'fast'),
  skywarden: A('번개 창', 'pillar', 'bolt', '#bfe8ff', '#ffffff', 1, 'heavy'),
  necromancer: A('망자 깨우기', 'summon', 'skull', '#e8e0d0', '#9be15d'),
  lich: A('죽음의 파동', 'nova', 'dark', '#9a5ae0', '#e1ccff', 1, 'heavy'),
  bonelord: A('뼈 가시', 'pillar', 'bone', '#e8e0d0', '#ffffff', 3),
  soulreaper: A('영혼 베기', 'slash', 'reaper', '#7fe3ff', '#e0fbff', 2),
  hexcaster: A('저주의 안개', 'cloud', 'curse', '#b46cff', '#e1ccff'),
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

/** 스킬 모양 설명 (스킬 설명 글) */
const FX_PHRASE = {
  slash: { crescent: '앞으로 빛나는 검기를 날려', cross: '앞으로 십자 검기를 날려', holy: '앞으로 성스러운 검기를 날려', reaper: '거대한 낫을 휘둘러 앞의 적에게' },
  whirl: { blade: '칼날을 두르고 회전하며 주위 적에게', blood: '피의 회전베기로 주위 적에게', storm: '회오리를 일으켜 주위 적에게' },
  beam: {
    lance: '불꽃 창으로 앞을 꿰뚫어', wave: '검기 파동을 앞으로 날려', cut: '눈 깜짝할 새 앞을 일직선으로 베어', wind: '바람 화살로 앞을 꿰뚫어',
    snipe: '멀리까지 꿰뚫는 한 발로', shadow: '그림자 탄환으로 앞을 꿰뚫어', burst: '총알을 연달아 쏴', laser: '레이저 광선으로 앞을 태워',
    flame: '화염을 앞으로 뿜어', plasma: '플라즈마 광선으로 앞을 관통해',
  },
  pillar: { holy: '하늘에서 빛기둥을 내리꽂아', flame: '땅에서 불기둥을 솟구쳐', mark: '적에게 표식을 새기고 터뜨려', bolt: '벼락을 떨어뜨려', ice: '얼음 기둥을 솟구쳐', bone: '뼈 가시를 솟구쳐' },
  rain: { arrow: '하늘에서 화살을 쏟아', blade: '빛의 검을 떨어뜨려', fire: '불화살을 쏟아', light: '빛의 화살을 쏟아', shell: '포탄을 떨어뜨려', shard: '얼음 송곳을 쏟아', meteor: '유성을 떨어뜨려' },
  orb: { arcane: '마력 구체를 쏴 터뜨려', spirit: '정령 구체를 쏴 터뜨려', ice: '얼음 구슬을 쏴 터뜨려', dark: '어둠 구체를 쏴 터뜨려' },
  nova: { holy: '빛의 파동을 퍼뜨려 주위 적에게', fire: '화염 고리를 퍼뜨려 주위 적에게', frost: '서리 고리를 퍼뜨려 주위 적에게', dark: '죽음의 파동을 퍼뜨려 주위 적에게' },
  quake: { rock: '땅을 내리쳐 충격파로 주위 적에게', blast: '충격탄을 터뜨려 주위 적에게' },
  chain: { bolt: '번개가 적을 잇달아 타고 흘러', ricochet: '튕기는 탄환이 적을 잇달아 맞혀' },
  bomb: { shell: '포탄을 쏘아 올려 터뜨려', rocket: '로켓을 쏘아 터뜨려', grenade: '수류탄을 던져 터뜨려', flare: '신호탄을 쏘아 올려 터뜨려', arrow: '폭렬 화살을 쏘아 터뜨려' },
  summon: {
    wolf: '늑대를 불러 3번 물어뜯어', hawk: '사냥매를 풀어 3번 낚아채', spirit: '정령을 불러 3번 공격해', turret: '포탑을 세워 3번 쏴',
    mech: '강철 거인을 불러 3번 내려쳐', drone: '드론을 띄워 3번 쏴', phoenix: '불사조를 불러 3번 불태워', skull: '해골 병사를 일으켜 3번 베어',
  },
  aura: { shield: '방패 결계를 펼쳐 주위 적에게 2번', holy: '성역을 펼쳐 주위 적에게 2번', ice: '서리 결계를 펼쳐 주위 적에게 2번', vine: '가시 덩굴을 둘러 주위 적에게 2번' },
  cloud: { poison: '독안개를 퍼뜨려 4번에 걸쳐', fire: '불바다를 만들어 4번에 걸쳐', lava: '용암 웅덩이를 만들어 4번에 걸쳐', curse: '저주 안개를 퍼뜨려 4번에 걸쳐' },
  trap: { spike: '가시 덫을 깔아', net: '그물 덫을 던져', bomb: '폭약 덫을 깔아' },
};
/** 몇 개(n)가 뜻이 있는 모양 */
const COUNT_WORD = {
  slash: '번', pillar: '개', rain: '발', orb: '개', chain: '마리', bomb: '발', trap: '개', whirl: '바퀴', aura: '', summon: '대', beam: '발', nova: '', quake: '', cloud: '',
};
export const FX_LABELS = {
  slash: '검기', whirl: '회전베기', beam: '관통', pillar: '기둥', rain: '낙하', orb: '구체', nova: '파동', quake: '충격파', chain: '연쇄', bomb: '폭발', summon: '소환', aura: '결계', cloud: '장판', trap: '덫',
};

const round1 = (v) => Math.round(v * 10) / 10;

/** 직업 하나의 자동 시전 스킬 (기본값, 패시브 반영 전) */
export function autoSkillOf(jobId) {
  const j = JOBS[jobId];
  const a = AUTO[jobId];
  if (!j || !a) return null;
  const t = TIER_AUTO[j.tier];
  const pace = PACE[a.pace] || PACE.normal;
  return {
    job: jobId, tier: j.tier, name: a.name, fx: a.fx, shape: a.shape, color: a.color, color2: a.color2, n: a.n, pace: a.pace,
    cd: Math.round(t.cd * pace.cd),
    mult: round1(t.mult * pace.mult),
    reach: FX_REACH[a.fx] || 60,
  };
}

/** 직업 하나의 패시브 */
export function passiveOf(jobId) {
  const p = PASSIVE[jobId];
  return p ? { job: jobId, tier: JOBS[jobId].tier, name: p.name, mods: { ...p.mods } } : null;
}

/** 스킬 설명 한 줄 */
export function autoDesc(a) {
  const phrase = (FX_PHRASE[a.fx] && FX_PHRASE[a.fx][a.shape]) || '적에게';
  const unit = COUNT_WORD[a.fx];
  const count = a.n > 1 && unit ? ` (${a.n}${unit})` : '';
  return `${a.cd}초마다 ${phrase} 공격력의 ${Math.round(a.mult * 100)}% 피해${count}`;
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

export { MOD_DEFS };
