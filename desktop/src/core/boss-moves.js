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
  'slime-king': [
    { name: '왕의 내려찍기', fx: 'slam', color: '#ffd447' },
    { name: '황금 소나기', fx: 'rain', shape: 'drop', color: '#ffd447' },
  ],
  'gold-drake': [
    { name: '황금 브레스', fx: 'beam', color: '#ffd447' },
    { name: '급강하', fx: 'slam', color: '#ffe9a8' },
  ],
  'elder-treant': [
    { name: '뿌리 솟구침', fx: 'pillar', shape: 'spike', color: '#8a6238' },
    { name: '꽃가루 안개', fx: 'cloud', color: '#8fd45a' },
  ],
  'sea-kraken': [
    { name: '해일', fx: 'wave', color: '#4aa8e8' },
    { name: '먹물 늪', fx: 'pool', color: '#4a3a7a' },
  ],
  'thunder-giant': [
    { name: '망치 낙뢰', fx: 'bolt', color: '#7fe3ff' },
    { name: '대지 강타', fx: 'shock', color: '#ffe9a8' },
  ],
  'crimson-lord': [
    { name: '진홍 구체', fx: 'orb', color: '#ff4d5a', n: 3 },
    { name: '지옥의 손', fx: 'pillar', shape: 'hand', color: '#7a1a2a' },
  ],
  'sun-phoenix': [
    { name: '태양 깃털', fx: 'rain', shape: 'spear', color: '#ffb03a' },
    { name: '불꽃 돌격', fx: 'dash', color: '#ff7a2a' },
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

/** 보스의 스킬 2개. id = 레이드 단계(1~10) 또는 필드 보스 id (constants FIELD_BOSSES) */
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

/* ───────────── 보스 몸의 움직임 (작업표시줄 필드 · 안드로이드 필드가 같은 식) ───────────── */

/** 보스 그림은 오른쪽을 본다. 용사가 왼쪽에 있으면 뒤집어서 용사 쪽을 본다: -1 왼쪽 · 1 오른쪽 */
export const bossFace = (heroX, bossX) => (heroX > bossX ? 1 : -1);

/** 몸이 땅에 쿵 닿는 순간(동작 시작부터 초) · 화면 흔들림 세기 (먼지도 인다) */
export const BOSS_LAND = {
  slam: { at: 1.0, shake: 5 },
  dash: { at: 1.0, shake: 5 },
  shock: { at: 0.9, shake: 5 },
  pillar: { at: 0.85, shake: 3 },
  rain: { at: 1.35, shake: 3 },
  bolt: { at: 1.5, shake: 2 },
};

const mod = (a, n) => ((a % n) + n) % n;
const arc = (u, h) => Math.round(Math.sin(u * Math.PI) * h);
const ease = (u) => u * u * (3 - 2 * u);
/** hz 번씩 a · b 번갈아 */
const flick = (t, hz, a = 'squash', b = 'idle') => (mod(Math.floor(t * hz), 2) ? a : b);
/** (-0 은 0 으로) */
const P = (dx, dy, frame) => ({ dx: dx + 0, dy: dy + 0, frame });

/**
 * 보스 몸의 위치 · 모양: 전투 t 초에 { dx, dy, frame } (dx: 오른쪽 +, dy: 위로 +).
 * move: 지금 하는 동작 { kind: 'attack' | 'skill', sec, fx, reach } — 없으면(null) 쉬는 동안 앞뒤로 깡충.
 * 오른쪽 끝(+6)은 넘지 않고, 공격 · 돌진 · 파도만 용사 바로 앞까지 나온다. 동작은 제자리(dx 0)에서 시작해 제자리로 끝난다.
 * motion: '' 통통(슬라임) · 'walk' 쿵쿵 걷기 · 'glide' 미끄러지기 · 'fly' 날기.
 * 안드로이드 Field.bossMotion 이 같은 계산을 한다 (raid-from-app.json 의 bossPoses 로 맞춰 본다).
 */
export function bossMotion(t, move, hurt = false, motion = '') {
  const p = hopMotion(t, move, hurt);
  // 슬라임보다 두 배 가까이 큰 보스: 화면 위로 잘리지 않게 낮게 뛴다
  if (motion) p.dy = Math.round(p.dy * 0.4);
  if (motion === 'fly') {
    // 날개 보스: 떠서 위아래로 넘실, 쉬는 동안 날갯짓. 동작을 시작하면 내려와서 같은 동작을 하고 다시 떠오른다
    const h = 5 + Math.round(2 * Math.sin(t * 3));
    let k = 1;
    if (move) {
      const mt = t - move.sec;
      const dur = move.kind === 'attack' ? BOSS_MOVE.attack.dur : BOSS_MOVE.skill.dur;
      k = Math.min(1, Math.max(0, 1 - mt / 0.2, (mt - (dur - 0.15)) / 0.15));
    }
    return P(p.dx, Math.max(p.dy, Math.round(h * k)), move || hurt ? p.frame : flick(t, 3, 'squash', 'stretch'));
  }
  if (motion === 'walk' || motion === 'glide') {
    // 무거운 보스는 뛰지 않고 쿵쿵 걷고, 미끄러지는 보스는 땅에 붙어 움직인다
    if (!move) return P(p.dx, motion === 'walk' ? Math.min(1, p.dy) : 0, hurt ? 'hurt' : flick(t, 1));
    // 들이받는 대신 팔(무기)을 치켜들었다 내려친다
    if (move.kind === 'attack') return P(p.dx, p.dy, p.frame === 'squash' ? 'stretch' : p.frame === 'stretch' ? 'squash' : p.frame);
  }
  return p;
}

/** 슬라임(통통 뛰는) 보스의 움직임. 다른 보스도 이 움직임을 바탕으로 한다 */
function hopMotion(t, move, hurt) {
  const base = hurt ? 'hurt' : flick(t, 2);
  if (!move) return idleHop(t, base);
  const mt = t - move.sec;
  if (move.kind === 'attack') {
    // 움츠렸다 앞으로 들이받고 돌아온다
    if (mt < 0.25) return P(2, 0, 'squash');
    if (mt < 0.45) return P(Math.round(-14 * ((mt - 0.25) / 0.2)), 0, 'stretch');
    return P(Math.round(-14 * Math.max(0, 1 - (mt - 0.45) / 0.35)), 0, 'idle');
  }
  switch (move.fx) {
    case 'slam': // 뛰어올라 용사 쪽으로 내려찍기
      if (mt < 0.5) return P(0, 0, 'squash');
      if (mt < 1.0) { const u = (mt - 0.5) / 0.5; return P(-Math.round(u * 10), arc(u, 24), 'stretch'); }
      if (mt < 1.2) return P(-10, 0, 'squash');
      return P(-Math.round(10 * Math.max(0, 1 - (mt - 1.2) / 0.6)), 0, 'idle');
    case 'dash': { // 용사 바로 앞까지 돌진
      const r = move.reach || 0;
      if (mt < 0.7) return P(0, 0, 'squash');
      if (mt < 0.95) return P(-Math.round(r * ((mt - 0.7) / 0.25)), 0, 'stretch');
      if (mt < 1.15) return P(-Math.round(r), 0, 'squash');
      return P(-Math.round(r * Math.max(0, 1 - (mt - 1.15) / 0.55)), 0, 'idle');
    }
    case 'orb': // 뒤로 깡충 물러나 몸을 젖혔다가 앞으로 던지고, 천천히 제자리로
      if (mt < 0.35) { const s = mt / 0.35; return P(Math.round(6 * s), arc(s, 8), 'stretch'); }
      if (mt < 0.7) return P(6, 0, 'squash');
      if (mt < 0.85) return P(Math.round(6 - 8 * ((mt - 0.7) / 0.15)), 0, 'stretch');
      if (mt < 1.3) return P(-2, 0, base);
      return P(Math.round(-2 * (1 - Math.min(1, (mt - 1.3) / 0.4))), 0, base);
    case 'rain': // 웅크렸다 하늘로 떠올라 쏟아지게 하고, 내려앉는다
      if (mt < 0.2) return P(0, 0, 'squash');
      if (mt < 0.5) return P(0, Math.round(20 * ease((mt - 0.2) / 0.3)), 'stretch');
      if (mt < 1.15) return P(0, 20 + Math.round(2 * Math.sin(((mt - 0.5) / 0.65) * 2 * Math.PI)), 'idle');
      if (mt < 1.35) { const s = (mt - 1.15) / 0.2; return P(0, Math.round(20 * (1 - s * s)), 'stretch'); }
      if (mt < 1.5) return P(0, 0, 'squash');
      return P(0, 0, base);
    case 'pillar': // 제자리에서 두 번 콩콩, 크게 뛰어 쿵 — 그 순간 기둥이 솟는다
      if (mt < 0.2) return P(0, arc(mt / 0.2, 4), 'stretch');
      if (mt < 0.27) return P(0, 0, 'squash');
      if (mt < 0.47) return P(0, arc((mt - 0.27) / 0.2, 4), 'stretch');
      if (mt < 0.54) return P(0, 0, 'squash');
      if (mt < 0.85) return P(0, arc((mt - 0.54) / 0.31, 12), 'stretch');
      if (mt < 1.05) return P(0, 0, 'squash');
      return P(0, 0, base);
    case 'bolt': // 공중으로 떠올라 부르르 떨며 기를 모으고, 번개가 칠 때 몸을 쭉 — 내려앉는다
      if (mt < 0.2) return P(0, 0, 'squash');
      if (mt < 0.7) return P(0, Math.round(10 * ease((mt - 0.2) / 0.5)), 'stretch');
      if (mt < 0.95) return P(mod(Math.floor(mt * 20), 2) ? 1 : -1, 10, 'idle');
      if (mt < 1.3) return P(0, 12, 'stretch');
      if (mt < 1.5) { const s = (mt - 1.3) / 0.2; return P(0, Math.round(12 * (1 - s * s)), 'idle'); }
      if (mt < 1.65) return P(0, 0, 'squash');
      return P(0, 0, base);
    case 'beam': // 뒤로 미끄러져 기를 모으고, 쏘는 동안 반동으로 밀리며 떨다가 돌아온다
      if (mt < 0.3) return P(Math.round(4 * ease(mt / 0.3)), 0, 'idle');
      if (mt < 0.8) return P(4, 0, flick(mt, 10));
      if (mt < 0.9) return P(4 + Math.round(2 * ((mt - 0.8) / 0.1)), 0, 'squash');
      if (mt < 1.4) return P(mod(Math.floor(mt * 20), 2) ? 5 : 6, 0, 'stretch');
      return P(Math.round(6 * (1 - ease(Math.min(1, (mt - 1.4) / 0.4)))), 0, base);
    case 'wave': // 뒤로 웅크렸다가 파도를 밀며 앞으로 쭉, 잠시 뒤 돌아온다
      if (mt < 0.6) return P(Math.round(4 * ease(mt / 0.6)), 0, 'squash');
      if (mt < 0.85) return P(Math.round(4 - 16 * ((mt - 0.6) / 0.25)), 0, 'stretch');
      if (mt < 1.4) return P(-12, 0, base);
      return P(Math.round(-12 * (1 - ease(Math.min(1, (mt - 1.4) / 0.4)))), 0, base);
    case 'cloud': // 부풀었다 줄었다 하며 포자를 뿜고, 좌우로 뒤뚱뒤뚱
      if (mt < 0.6) return P(0, 0, flick(mt, 7, 'stretch', 'squash'));
      if (mt < 1.6) return P(Math.round(3 * Math.sin((mt - 0.6) * 3 * Math.PI)), 0, flick(mt, 6));
      return P(0, 0, base);
    case 'shock': // 웅크렸다 높이 뛰어올라 쿵 — 착지와 함께 충격파
      if (mt < 0.35) return P(0, 0, 'squash');
      if (mt < 0.9) return P(0, arc((mt - 0.35) / 0.55, 18), 'stretch');
      if (mt < 1.1) return P(0, 0, 'squash');
      return P(0, 0, base);
    case 'pool': // 꿀렁꿀렁 앞으로 기어 나와 늪을 쏟고, 천천히 물러난다
      if (mt < 0.7) return P(-Math.round(10 * ease(mt / 0.7)), 0, flick(mt, 8));
      if (mt < 0.85) return P(-10, 0, 'squash');
      if (mt < 1.4) return P(-10, 0, base);
      return P(-Math.round(10 * (1 - ease(Math.min(1, (mt - 1.4) / 0.4)))), 0, base);
    default: // 기를 모은다
      return P(0, 0, mt < BOSS_MOVE.skill.cast ? flick(mt, 10) : base);
  }
}

/**
 * 쉬는 동안: 동작과 동작 사이(4초마다 동작이 시작하니 그 사이 2.0~3.8초)에 용사 쪽으로 한 번 깡충, 잠시 뒤 제자리로 깡충.
 * 동작이 시작하는 순간에는 늘 제자리라서 동작과 이어진다.
 */
function idleHop(t, base) {
  const u = mod(t - BOSS_MOVE.first, BOSS_MOVE.every);
  if (u < 2.0) return P(0, 0, base);
  if (u < 2.4) { const s = (u - 2.0) / 0.4; return P(-Math.round(6 * s), arc(s, 5), 'stretch'); }
  if (u < 2.55) return P(-6, 0, 'squash');
  if (u < 3.2) return P(-6, 0, base);
  if (u < 3.6) { const s = (u - 3.2) / 0.4; return P(Math.round(6 * s) - 6, arc(s, 5), 'stretch'); }
  if (u < 3.75) return P(0, 0, 'squash');
  return P(0, 0, base);
}
