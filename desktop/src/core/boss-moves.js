// 레이드 · 필드 보스의 공격 동작과 고유 스킬 2개.
// 전투 0초부터 몇 초에 무엇을 하는지 정해져 있어서 작업표시줄 필드 · 안드로이드 필드 · 던전 탭 기록이
// 같은 순간을 보여 준다. 전투 결과(보스 체력 · 순위) 계산에는 영향이 없고, 용사 체력만 조금 깎인다.
// 용사 체력은 최대의 30% 아래로는 내려가지 않는다 (그때는 막아 낸다).

/**
 * 스킬 모양 fx:
 *  orb 날아가는 구체 · rain 위에서 쏟아짐 · pillar 땅에서 솟음 · bolt 번개 · beam 광선 · wave 파도
 *  cloud 독구름 · shock 충격파 · pool 늪 · slam 뛰어올라 내려찍기 · dash 돌진
 * shape: 같은 fx 안에서 생김새 (spear · snow · blade · coin · star · drop · spike · flame · tentacle · hand · zigzag)
 */
const SKILLS = {
  1: [
    { name: '점액 폭탄', fx: 'orb', color: '#6fdc8c', n: 3 },
    { name: '끈적 늪', fx: 'pool', color: '#3fae5a' },
  ],
  2: [
    { name: '독 포자', fx: 'cloud', color: '#b98cff' },
    { name: '버섯 가시', fx: 'pillar', shape: 'spike', color: '#e85d75' },
  ],
  3: [
    { name: '화염구', fx: 'orb', color: '#ff7a3d', n: 1, big: true },
    { name: '용암 분출', fx: 'pillar', shape: 'flame', color: '#ff5a2a' },
  ],
  4: [
    { name: '얼음 창', fx: 'orb', shape: 'spear', color: '#bfe8ff', n: 3 },
    { name: '눈보라', fx: 'rain', shape: 'snow', color: '#eaf6ff' },
  ],
  5: [
    { name: '강철 돌진', fx: 'dash', color: '#c9d1e0' },
    { name: '검의 비', fx: 'rain', shape: 'blade', color: '#dfe6f0' },
  ],
  6: [
    { name: '낙뢰', fx: 'bolt', color: '#ffe066' },
    { name: '번개 사슬', fx: 'beam', shape: 'zigzag', color: '#fff2a0' },
  ],
  7: [
    { name: '심연의 파도', fx: 'wave', color: '#3f7fd6' },
    { name: '촉수 습격', fx: 'pillar', shape: 'tentacle', color: '#6a4fc0' },
  ],
  8: [
    { name: '황금 동전비', fx: 'rain', shape: 'coin', color: '#ffd447' },
    { name: '황제의 위엄', fx: 'shock', color: '#ffe9a8' },
  ],
  9: [
    { name: '그림자 손', fx: 'pillar', shape: 'hand', color: '#3a2458' },
    { name: '암흑 구체', fx: 'orb', color: '#9a5ae0', n: 3 },
  ],
  10: [
    { name: '무지개 광선', fx: 'beam', color: 'rainbow' },
    { name: '별똥별', fx: 'rain', shape: 'star', color: '#fff3a8' },
  ],
  field: [
    { name: '왕의 내려찍기', fx: 'slam', color: '#ffd447' },
    { name: '황금 소나기', fx: 'rain', shape: 'drop', color: '#ffd447' },
  ],
};

/** 보스 동작 시간표 (초). 안드로이드 Field.java 도 같은 값을 쓴다 */
export const BOSS_MOVE = {
  first: 3, // 첫 공격
  every: 4, // 공격 간격
  skillFirst: 7, // 첫 스킬 (그 뒤로 번갈아 가며)
  skillEvery: 12,
  attack: { dur: 0.8, hit: 0.4, pct: 0.04 },
  skill: { dur: 1.8, cast: 0.7, hit: 1.1, pct: 0.09 },
  floor: 0.3,
};

/** 보스의 스킬 2개. id = 레이드 단계(1~10) 또는 'field' */
export function bossSkills(id) {
  return SKILLS[id] || SKILLS[1];
}

/** 전투 sec 초(정수, 0부터)에 보스가 하는 일: null · { kind: 'attack' } · { kind: 'skill', idx } */
export function bossMoveAt(sec) {
  if (!Number.isInteger(sec) || sec < BOSS_MOVE.first) return null;
  const k = sec - BOSS_MOVE.skillFirst;
  if (k >= 0 && k % BOSS_MOVE.skillEvery === 0) return { kind: 'skill', idx: (k / BOSS_MOVE.skillEvery) % 2 };
  if ((sec - BOSS_MOVE.first) % BOSS_MOVE.every === 0) return { kind: 'attack' };
  return null;
}

/** from 초 이상 to 초 미만에 쓰는 스킬들 [{ sec, idx, skill }] (던전 탭 기록용) */
export function bossSkillTimes(id, from, to) {
  const skills = bossSkills(id);
  const out = [];
  for (let sec = Math.max(0, Math.ceil(from)); sec < to; sec++) {
    const m = bossMoveAt(sec);
    if (m && m.kind === 'skill') out.push({ sec, idx: m.idx, skill: skills[m.idx] });
  }
  return out;
}
