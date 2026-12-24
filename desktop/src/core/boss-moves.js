// 레이드 · 필드 보스의 공격 동작과 고유 스킬 2개.
// 전투 0초부터 몇 초에 무엇을 하는지 정해져 있어서 작업표시줄 필드 · 안드로이드 필드 · 던전 탭 기록이
// 같은 순간을 보여 준다. 전투 결과(보스 체력 · 순위) 계산에는 영향이 없고, 용사 체력만 조금 깎인다.
// 용사 체력은 최대의 30% 아래로는 내려가지 않는다 (그때는 막아 낸다).

/**
 * 보스마다 다른 공격 패턴: [첫째 스킬, 둘째 스킬, 기본 공격].
 * path 몸의 움직임 [초, dx(왼쪽 -), dy(위 +), 모양, 용사까지 다가간 비율(0~1)] · land 발이 땅에 쿵 닿는 때
 * hits 공격 하나하나 [종류, 터지는 때, a, b, 예고 시간, 생김새]
 *   a · b: 무대 왼쪽 끝(0) ~ 보스 앞(1) 사이의 자리. a 가 -1 이면 용사를 노린다(b = 반쪽 너비 칸)
 *   종류: orb 던진 구체 · fall 위에서 떨어짐 · bolt 번개 · blast 폭발 · spikes 솟는 것 · column 빛기둥 · beam 광선 · chain 번개 사슬
 *         wave 밀려가는 파도 · tide 등 뒤에서 덮치는 파도 · sweep 훑는 불기둥 · quake 땅 갈라짐 · claw 할퀴기 · slash 베기
 *         vortex 소용돌이 · cloud 안개 · pool 늪 · ring 퍼지는 고리 · cross 십자 빛 · cage 조여드는 감옥
 */
/** n번 잇따라: a0 → a1 로 자리를 옮기며 w 너비씩 */
const run = (kind, n, at, gap, a0, a1, w, tele, shape = '') => Array.from({ length: n }, (_, i) => {
  const c = n > 1 ? a0 + ((a1 - a0) * i) / (n - 1) : a0;
  return [kind, r2(at + gap * i), r2(Math.max(0, c - w / 2)), r2(Math.min(1, c + w / 2)), tele, shape];
});
/** 정해 둔 자리마다 하나씩 */
const at = (kind, spots, start, gap, w, tele, shape = '') => spots.map((c, i) => [kind, r2(start + gap * i), r2(Math.max(0, c - w / 2)), r2(Math.min(1, c + w / 2)), tele, shape]);
const me = (kind, when, half, tele, shape = '') => [kind, when, -1, half, tele, shape];
const r2 = (v) => Math.round(v * 100) / 100;

const PATTERNS = {
  // 끈적끈적 왕슬라임
  1: [
    { name: '점액 폭탄', desc: '점액 덩어리를 여기저기 세 번 던져요', color: '#6fdc8c', dur: 2.6,
      path: [[0, 0, 0, 'squash'], [0.35, 5, 6, 'stretch'], [0.6, 0, 0, 'squash'], [0.8, 5, 6, 'stretch'], [1.05, 0, 0, 'squash'], [1.25, 5, 6, 'stretch'], [1.5, 0, 0, 'idle'], [2.6, 0, 0, 'idle']],
      hits: at('orb', [0.2, 0.85, 0.5], 1.05, 0.45, 0.3, 0.7) },
    { name: '끈적 늪', desc: '기어 나와 늪을 깔고 거품을 터뜨려요', color: '#3fae5a', dur: 3,
      path: [[0, 0, 0, 'squash'], [0.8, -12, 0, 'flap'], [1.9, -12, 0, 'charge'], [2.1, -12, 0, 'stretch'], [2.4, -12, 0, 'idle'], [3, 0, 0, 'idle']],
      hits: [['pool', 0.9, 0.05, 1, 0.6, ''], ['blast', 1.9, 0.05, 0.4, 0.5, ''], ['blast', 2.15, 0.6, 1, 0.5, '']] },
    { desc: '몸통 박치기', color: '#6fdc8c', dur: 0.9, path: [[0, 0, 0, 'squash'], [0.25, 2, 0, 'stretch'], [0.45, -14, 4, 'squash'], [0.9, 0, 0, 'idle']], hits: [me('blast', 0.45, 9, 0.2)] },
  ],
  // 독버섯 여왕
  2: [
    { name: '독 포자', desc: '포자 구름이 보스 앞에서 멀리까지 번져요', color: '#b98cff', dur: 3.2,
      path: [[0, 0, 0, 'charge'], [0.8, 0, 0, 'stretch'], [1, 3, 0, 'squash'], [1.4, -3, 0, 'stretch'], [1.8, 3, 0, 'squash'], [2.2, -3, 0, 'stretch'], [2.6, 0, 0, 'idle'], [3.2, 0, 0, 'idle']],
      hits: run('cloud', 4, 0.9, 0.4, 0.88, 0.12, 0.3, 0.3) },
    { name: '버섯 가시', desc: '가시밭이 번갈아 솟아요. 빈칸이 다음 자리예요', color: '#e85d75', dur: 2.8,
      path: [[0, 0, 0, 'squash'], [0.5, 0, 5, 'stretch'], [0.9, 0, 0, 'squash'], [1.3, 0, 5, 'stretch'], [1.7, 0, 0, 'squash'], [2.1, 0, 0, 'idle'], [2.8, 0, 0, 'idle']], land: [0.9, 1.7],
      hits: [...at('spikes', [0.1, 0.5, 0.9], 0.9, 0, 0.18, 0.6, 'mushroom'), ...at('spikes', [0.3, 0.7], 1.7, 0, 0.18, 0.7, 'mushroom')] },
    { desc: '포자 재채기', color: '#c98aff', dur: 1.2, path: [[0, 0, 0, 'squash'], [0.3, 5, 0, 'stretch'], [0.5, -4, 0, 'squash'], [1.2, 0, 0, 'idle']], hits: [me('cloud', 0.5, 12, 0.2)] },
  ],
  // 화염 드래곤
  3: [
    { name: '화염구', desc: '거대한 불덩이가 터진 뒤 불길이 훑고 가요', color: '#ff7a3d', dur: 3.2,
      path: [[0, 0, 0, 'charge'], [0.9, 6, 0, 'squash'], [1.05, -4, 0, 'stretch'], [1.6, -2, 0, 'idle'], [3.2, 0, 0, 'idle']],
      hits: [['orb', 1.5, 0.25, 0.85, 1.1, 'meteor'], ['sweep', 1.9, 0, 1, 0.3, '']] },
    { name: '용암 분출', desc: '용암 기둥이 보스 앞부터 차례로 솟아요', color: '#ff5a2a', dur: 2.8,
      path: [[0, 0, 0, 'squash'], [0.4, 0, 6, 'stretch'], [0.7, 0, 0, 'squash'], [1.9, 0, 0, 'shiver'], [2.8, 0, 0, 'idle']], land: [0.7],
      hits: run('spikes', 6, 0.75, 0.2, 0.92, 0.08, 0.15, 0.45, 'flame') },
    { desc: '발톱 할퀴기', color: '#ff9f43', dur: 1, path: [[0, 0, 0, 'squash'], [0.3, 4, 0, 'stretch'], [0.45, -13, 0, 'squash'], [1, 0, 0, 'idle']], hits: [me('claw', 0.45, 11, 0.2)] },
  ],
  // 서리 여왕
  4: [
    { name: '얼음 창', desc: '얼음 창 다섯 자루가 빠르게 꽂혀요', color: '#bfe8ff', dur: 2.6,
      path: [[0, 0, 0, 'idle'], [0.5, 6, 0, 'charge'], [0.9, 3, 0, 'stretch'], [1.8, 3, 0, 'idle'], [2.6, 0, 0, 'idle']],
      hits: at('orb', [0.9, 0.3, 0.7, 0.1, 0.5], 0.95, 0.17, 0.16, 0.5, 'spear') },
    { name: '눈보라', desc: '눈송이가 흩날리다 바닥이 통째로 얼어붙어요', color: '#d8f0ff', dur: 3.4,
      path: [[0, 0, 0, 'stretch'], [0.6, -6, 0, 'idle'], [1.4, 4, 0, 'idle'], [2.1, -4, 0, 'charge'], [2.5, 0, 0, 'squash'], [3.4, 0, 0, 'idle']],
      hits: [...at('fall', [0.15, 0.6, 0.35, 0.9, 0.5, 0.05, 0.75], 0.7, 0.2, 0.1, 0.45, 'snow'), ['spikes', 2.5, 0, 1, 0.6, 'ice']] },
    { desc: '고드름 떨구기', color: '#9fe6ff', dur: 1.1, path: [[0, 0, 0, 'idle'], [0.2, 0, 2, 'stretch'], [0.6, 0, 0, 'squash'], [1.1, 0, 0, 'idle']], hits: [me('fall', 0.6, 7, 0.45, 'spear')] },
  ],
  // 강철 기사단장
  5: [
    { name: '강철 돌진', desc: '용사 앞까지 돌진해 베고, 땅을 갈라요', color: '#c9d1e0', dur: 2.8,
      path: [[0, 0, 0, 'squash'], [0.8, 4, 0, 'shiver', 0], [1, 0, 0, 'stretch', 1], [1.5, 0, 0, 'squash', 1], [1.6, 0, 0, 'squash', 1], [2.6, 0, 0, 'idle', 0], [2.8, 0, 0, 'idle', 0]], land: [1, 1.55],
      hits: [me('slash', 1, 16, 0.7), ['quake', 1.55, 0, 0.8, 0.35, '']] },
    { name: '검의 비', desc: '양 끝에서 가운데로 칼이 꽂히고 십자로 베어요', color: '#dfe6f0', dur: 3.2,
      path: [[0, 0, 0, 'stretch'], [0.5, 0, 0, 'charge'], [1.8, 0, 0, 'squash'], [2.05, -6, 0, 'stretch'], [2.5, -6, 0, 'idle'], [3.2, 0, 0, 'idle']],
      hits: [...at('fall', [0.05, 0.25, 0.42], 0.9, 0.3, 0.1, 0.5, 'blade'), ...at('fall', [0.95, 0.75, 0.58], 0.9, 0.3, 0.1, 0.5, 'blade'), ['cross', 2.1, 0.2, 0.8, 0.4, '']] },
    { desc: '가로 베기', color: '#ffd0a0', dur: 1.1, path: [[0, 0, 0, 'stretch'], [0.4, 3, 0, 'squash'], [0.55, -10, 0, 'squash'], [1.1, 0, 0, 'idle']], hits: [me('slash', 0.55, 13, 0.25)] },
  ],
  // 번개 거인
  6: [
    { name: '낙뢰', desc: '번개가 용사를 쫓아오다 크게 내리쳐요', color: '#ffe066', dur: 3.2,
      path: [[0, 0, 0, 'stretch'], [0.4, 0, 0, 'shiver'], [2, 0, 0, 'squash'], [2.2, 0, 5, 'stretch'], [2.4, 0, 0, 'squash'], [3.2, 0, 0, 'idle']], land: [2.4],
      hits: [['bolt', 0.8, 0, 0.14, 0.4, ''], ['bolt', 1.2, 0.2, 0.34, 0.4, ''], me('bolt', 1.6, 7, 0.4), me('bolt', 2.4, 22, 0.7, 'big')] },
    { name: '번개 사슬', desc: '높이가 다른 번개 줄기가 세 번 뻗어요', color: '#fff2a0', dur: 2.6,
      path: [[0, 0, 0, 'charge'], [0.7, 5, 0, 'stretch'], [0.85, -5, 0, 'squash'], [1.15, 5, 0, 'stretch'], [1.3, -5, 0, 'squash'], [1.6, 5, 0, 'stretch'], [1.75, -5, 0, 'squash'], [2.6, 0, 0, 'idle']],
      hits: [['chain', 0.85, 0.5, 1, 0.4, 'low'], ['chain', 1.3, 0.25, 1, 0.35, 'high'], ['chain', 1.75, 0, 1, 0.35, 'mid']] },
    { desc: '망치 내려치기', color: '#ffe14d', dur: 1.2, path: [[0, 0, 0, 'stretch'], [0.5, 0, 4, 'stretch'], [0.65, -9, 0, 'squash'], [1.2, 0, 0, 'idle']], land: [0.65], hits: [me('quake', 0.65, 14, 0.25)] },
  ],
  // 심연의 크라켄
  7: [
    { name: '심연의 파도', desc: '작은 파도 뒤에 큰 파도가 이어서 와요', color: '#4f8fff', dur: 3.2,
      path: [[0, 0, 0, 'squash'], [0.6, 5, 0, 'squash'], [0.8, -7, 0, 'stretch'], [1.2, 6, 0, 'squash'], [1.5, 6, 0, 'charge'], [1.7, -13, 0, 'stretch'], [2.5, -10, 0, 'idle'], [3.2, 0, 0, 'idle']],
      hits: [['wave', 0.8, 0.3, 1, 0.4, ''], ['wave', 1.7, 0, 1, 0.5, 'big']] },
    { name: '촉수 습격', desc: '촉수가 양 끝에서 가운데로 조여 와요', color: '#9a7fff', dur: 2.8,
      path: [[0, 0, 0, 'idle'], [0.5, 0, 0, 'flap'], [2, 0, 0, 'stretch'], [2.8, 0, 0, 'idle']],
      hits: [...at('spikes', [0.06, 0.24, 0.42], 0.8, 0.4, 0.12, 0.4, 'tentacle'), ...at('spikes', [0.94, 0.76, 0.58], 0.8, 0.4, 0.12, 0.4, 'tentacle')] },
    { desc: '촉수 치기', color: '#8a9aff', dur: 1.2, path: [[0, 0, 0, 'idle'], [0.35, 3, 0, 'stretch'], [0.6, -3, 0, 'squash'], [1.2, 0, 0, 'idle']], hits: [me('spikes', 0.6, 5, 0.35, 'tentacle')] },
  ],
  // 황금 슬라임 황제
  8: [
    { name: '황금 동전비', desc: '금화가 왼쪽에서 오른쪽으로 쓸고 지나가요', color: '#ffd447', dur: 3,
      path: [[0, 0, 0, 'squash'], [0.4, 0, 16, 'stretch'], [2, 0, 16, 'flap'], [2.3, 0, 0, 'squash'], [3, 0, 0, 'idle']], land: [2.3],
      hits: run('fall', 10, 0.7, 0.14, 0.03, 0.97, 0.09, 0.45, 'coin') },
    { name: '황제의 위엄', desc: '고리가 점점 크게 세 번 퍼져요', color: '#ffe9a8', dur: 3,
      path: [[0, 0, 0, 'squash'], [0.6, 0, 10, 'stretch'], [0.9, 0, 0, 'squash'], [1.15, 0, 14, 'stretch'], [1.4, 0, 0, 'squash'], [1.7, 0, 20, 'stretch'], [2, 0, 0, 'squash'], [3, 0, 0, 'idle']], land: [0.9, 1.4, 2],
      hits: [['ring', 0.9, 0.7, 1, 0.4, ''], ['ring', 1.4, 0.4, 1, 0.4, ''], ['ring', 2, 0, 1, 0.5, '']] },
    { desc: '금화 던지기', color: '#ffd447', dur: 1.2, path: [[0, 0, 0, 'squash'], [0.25, 4, 5, 'stretch'], [0.5, 0, 0, 'squash'], [1.2, 0, 0, 'idle']], hits: [me('orb', 0.65, 7, 0.45, 'coin')] },
  ],
  // 그림자 마왕
  9: [
    { name: '그림자 손', desc: '모습을 감추고 발밑에서 손이 연달아 솟아요', color: '#a04dff', dur: 3.2,
      path: [[0, 0, 0, 'squash'], [0.4, 0, 0, 'hide'], [2.3, 0, 0, 'stretch'], [2.5, 0, 0, 'squash'], [3.2, 0, 0, 'idle']],
      hits: [['spikes', 0.9, 0.05, 0.2, 0.4, 'hand'], ['spikes', 1.25, 0.8, 0.95, 0.4, 'hand'], me('spikes', 1.65, 7, 0.4, 'hand'), me('spikes', 2.3, 26, 0.5, 'hand')] },
    { name: '암흑 구체', desc: '블랙홀이 빨아들이다 한꺼번에 터져요', color: '#c06aff', dur: 3.2,
      path: [[0, 0, 0, 'stretch'], [0.5, 4, 4, 'charge'], [2, 4, 4, 'squash'], [2.2, -4, 0, 'stretch'], [2.6, 0, 0, 'idle'], [3.2, 0, 0, 'idle']],
      hits: [['vortex', 2.1, 0.1, 0.9, 1.6, '']] },
    { desc: '어둠 할퀴기', color: '#ff3a6a', dur: 1.2, path: [[0, 0, 0, 'hide', 0], [0.4, 0, 0, 'stretch', 0.8], [0.7, 0, 0, 'hide', 0.8], [0.95, 0, 0, 'idle', 0], [1.2, 0, 0, 'idle', 0]], hits: [me('claw', 0.5, 12, 0.3)] },
  ],
  // 태초의 무지개 불사조
  10: [
    { name: '무지개 광선', desc: '빛기둥이 멀리서부터 보스 쪽으로 켜져요', color: 'rainbow', dur: 3,
      path: [[0, 0, 0, 'stretch'], [0.6, 0, 8, 'flap'], [2, 0, 8, 'stretch'], [2.4, 0, 0, 'squash'], [3, 0, 0, 'idle']],
      hits: [...run('column', 7, 0.8, 0.16, 0.06, 0.94, 0.12, 0.4), ['beam', 2.1, 0, 1, 0.4, 'rainbow']] },
    { name: '별똥별', desc: '별이 불규칙하게 떨어지고 십자로 빛나요', color: '#fff3a8', dur: 3.2,
      path: [[0, 0, 0, 'squash'], [0.5, 2, 6, 'flap'], [1.2, -8, 8, 'flap'], [2.1, 2, 4, 'flap'], [2.5, 0, 0, 'squash'], [3.2, 0, 0, 'idle']],
      hits: [['fall', 0.7, 0.6, 0.72, 0.5, 'star'], ['fall', 0.85, 0.1, 0.22, 0.5, 'star'], ['fall', 1.3, 0.35, 0.47, 0.5, 'star'], ['fall', 1.35, 0.85, 0.97, 0.5, 'star'], ['fall', 1.75, 0.2, 0.32, 0.5, 'star'], ['cross', 2.3, 0.1, 0.9, 0.5, '']] },
    { desc: '무지개 깃털', color: 'rainbow', dur: 1, path: [[0, 0, 0, 'stretch'], [0.3, 4, 2, 'flap'], [0.6, 0, 0, 'squash'], [1, 0, 0, 'idle']], hits: [me('orb', 0.55, 8, 0.4, 'feather')] },
  ],
  // 필드 보스 (일 ~ 토)
  'slime-king': [
    { name: '왕의 내려찍기', desc: '화면 밖으로 뛰어올라 용사 머리 위로 떨어져요', color: '#ffd447', dur: 3.2,
      path: [[0, 0, 0, 'squash'], [0.4, 0, 0, 'squash', 0], [0.75, 0, 64, 'stretch', 0], [1.35, 0, 64, 'stretch', 1], [1.6, 0, 0, 'squash', 1], [1.95, 0, 0, 'idle', 1], [2.25, 0, 14, 'stretch', 0.5], [2.6, 0, 0, 'squash', 0], [3.2, 0, 0, 'idle', 0]], land: [1.6, 2.6],
      hits: [me('blast', 1.6, 26, 0.9), ['quake', 1.75, 0, 0.6, 0.2, '']] },
    { name: '황금 소나기', desc: '금빛 비가 세 구역에 번갈아 쏟아져요', color: '#ffd447', dur: 3,
      path: [[0, 0, 0, 'charge'], [0.6, 0, 12, 'stretch'], [0.9, 0, 0, 'squash'], [1.2, 0, 12, 'stretch'], [1.5, 0, 0, 'squash'], [1.8, 0, 12, 'stretch'], [2.1, 0, 0, 'squash'], [3, 0, 0, 'idle']], land: [0.9, 1.5, 2.1],
      hits: [...at('fall', [0.05, 0.15, 0.25], 0.9, 0.04, 0.1, 0.4, 'drop'), ...at('fall', [0.75, 0.85, 0.95], 1.5, 0.04, 0.1, 0.4, 'drop'), ...at('fall', [0.4, 0.5, 0.6], 2.1, 0.04, 0.1, 0.4, 'drop')] },
    { desc: '배치기', color: '#ffe9a8', dur: 1.2, path: [[0, 0, 0, 'squash'], [0.2, 0, 0, 'stretch'], [0.4, -7, 14, 'stretch'], [0.6, -12, 0, 'squash'], [1.2, 0, 0, 'idle']], land: [0.6], hits: [me('ring', 0.6, 12, 0.3)] },
  ],
  'gold-drake': [
    { name: '황금 브레스', desc: '긴 브레스를 뿜고 바닥에 금빛 불을 남겨요', color: '#ffd447', dur: 3.2,
      path: [[0, 0, 0, 'squash'], [0.8, 6, 0, 'charge'], [1, 3, 0, 'shiver'], [1.8, 3, 0, 'idle'], [3.2, 0, 0, 'idle']],
      hits: [['beam', 1, 0, 1, 0.8, 'big'], ['pool', 1.5, 0, 0.9, 0.3, 'fire']] },
    { name: '급강하', desc: '하늘로 사라졌다가 내리꽂혀 십자 바람을 일으켜요', color: '#ffe9a8', dur: 3.4,
      path: [[0, 0, 0, 'squash'], [0.3, 0, 4, 'flap', 0], [0.8, 0, 70, 'flap', 0], [1.5, 0, 70, 'stretch', 1], [1.75, 0, 0, 'squash', 0.9], [2.2, 0, 0, 'idle', 0.9], [3, 0, 6, 'flap', 0], [3.4, 0, 0, 'idle', 0]], land: [1.75],
      hits: [me('cross', 1.75, 30, 0.8), ['wave', 1.95, 0, 0.5, 0.2, '']] },
    { desc: '꼬리 휘두르기', color: '#ffb52e', dur: 1.1, path: [[0, 0, 0, 'stretch'], [0.3, 5, 0, 'squash'], [0.5, -8, 0, 'stretch'], [1.1, 0, 0, 'idle']], hits: [me('sweep', 0.45, 13, 0.25)] },
  ],
  'elder-treant': [
    { name: '뿌리 솟구침', desc: '뿌리가 멀리서부터 점점 굵게 다가와요', color: '#e0a04a', dur: 3,
      path: [[0, 0, 0, 'squash'], [0.6, 0, 3, 'stretch'], [0.8, 0, 0, 'squash'], [2, 0, 0, 'shiver'], [2.2, 0, 0, 'idle'], [3, 0, 0, 'idle']], land: [0.8],
      hits: [['spikes', 0.9, 0, 0.12, 0.4, 'root'], ['spikes', 1.25, 0.14, 0.32, 0.4, 'root'], ['spikes', 1.6, 0.34, 0.6, 0.4, 'root'], ['spikes', 2, 0.62, 1, 0.4, 'root']] },
    { name: '꽃가루 안개', desc: '안개로 덮은 뒤 그 안에서 꽃이 펑펑 터져요', color: '#8fd45a', dur: 3.4,
      path: [[0, 0, 0, 'flap'], [0.8, 0, 0, 'stretch'], [1.4, 3, 0, 'idle'], [2, -3, 0, 'idle'], [2.6, 0, 0, 'squash'], [3.4, 0, 0, 'idle']],
      hits: [['cloud', 0.9, 0, 1, 0.5, 'long'], ...at('blast', [0.75, 0.2, 0.5, 0.92], 1.4, 0.3, 0.16, 0.4)] },
    { desc: '열매 떨구기', color: '#ff7a6a', dur: 1.3, path: [[0, 0, 0, 'shiver'], [0.5, 0, 0, 'squash'], [1.3, 0, 0, 'idle']], hits: [me('fall', 0.6, 6, 0.4, 'rock'), me('fall', 0.85, 14, 0.4, 'rock')] },
  ],
  'sea-kraken': [
    { name: '해일', desc: '등 뒤 바다에서 거대한 해일이 덮쳐 와요', color: '#4ac8ff', dur: 3.2,
      path: [[0, 0, 0, 'stretch'], [0.6, 0, 6, 'flap'], [1.3, 0, 6, 'stretch'], [1.6, 5, 0, 'squash'], [2.4, 5, 0, 'idle'], [3.2, 0, 0, 'idle']], land: [1.6],
      hits: [['tide', 1.3, 0, 1, 1, 'big']] },
    { name: '먹물 늪', desc: '먹물 웅덩이 둘을 깔고 그 사이로 촉수를 뻗어요', color: '#8a6aff', dur: 3,
      path: [[0, 0, 0, 'squash'], [0.5, 4, 0, 'charge'], [0.8, -8, 0, 'stretch'], [1.4, -8, 0, 'flap'], [2, -4, 0, 'squash'], [3, 0, 0, 'idle']],
      hits: [['pool', 0.9, 0, 0.32, 0.4, ''], ['pool', 1.15, 0.68, 1, 0.4, ''], ['spikes', 1.9, 0.34, 0.66, 0.6, 'tentacle']] },
    { desc: '물대포', color: '#7fe0ff', dur: 1.1, path: [[0, 0, 0, 'squash'], [0.35, 0, 0, 'stretch'], [0.45, 6, 0, 'squash'], [1.1, 0, 0, 'idle']], hits: [me('beam', 0.45, 10, 0.3, 'thin')] },
  ],
  'thunder-giant': [
    { name: '망치 낙뢰', desc: '망치를 들면 좌우로 번갈아 번개가 쳐요', color: '#7fe3ff', dur: 2.8,
      path: [[0, 0, 0, 'squash'], [0.4, 0, 3, 'stretch'], [1.9, 0, 3, 'stretch'], [2.1, 0, 0, 'squash'], [2.8, 0, 0, 'idle']], land: [2.1],
      hits: at('bolt', [0.08, 0.92, 0.24, 0.76, 0.4, 0.6], 0.75, 0.2, 0.12, 0.4) },
    { name: '대지 강타', desc: '걸어 나오며 세 번 내리치고 갈라짐이 길어져요', color: '#ffe9a8', dur: 3.4,
      path: [[0, 0, 0, 'stretch', 0], [0.6, 0, 3, 'stretch', 0], [0.8, 0, 0, 'squash', 0.2], [1.2, 0, 3, 'stretch', 0.2], [1.5, 0, 0, 'squash', 0.45], [1.9, 0, 4, 'stretch', 0.45], [2.2, 0, 0, 'squash', 0.7], [2.6, 0, 0, 'idle', 0.7], [3.4, 0, 0, 'idle', 0]], land: [0.8, 1.5, 2.2],
      hits: [['quake', 0.8, 0.7, 1, 0.3, ''], ['quake', 1.5, 0.4, 1, 0.3, ''], ['quake', 2.2, 0, 0.9, 0.4, '']] },
    { desc: '망치 던지기', color: '#7fe3ff', dur: 1.2, path: [[0, 0, 0, 'stretch'], [0.3, 5, 0, 'squash'], [0.45, -5, 0, 'stretch'], [1.2, 0, 0, 'idle']], hits: [me('orb', 0.75, 9, 0.45, 'hammer')] },
  ],
  'crimson-lord': [
    { name: '진홍 구체', desc: '구체 다섯 개를 한꺼번에 던져 차례로 터뜨려요', color: '#ff4d5a', dur: 2.8,
      path: [[0, 0, 0, 'stretch'], [0.4, 3, 8, 'flap'], [1.1, 3, 8, 'squash'], [1.3, -4, 4, 'stretch'], [2.8, 0, 0, 'idle']],
      hits: run('orb', 5, 1.4, 0.13, 0.9, 0.1, 0.18, 1) },
    { name: '지옥의 손', desc: '불 감옥이 용사를 가두고 안에서 손이 솟아요', color: '#ff3a5a', dur: 3.2,
      path: [[0, 0, 0, 'squash'], [0.5, 0, 0, 'charge'], [1.4, 0, 5, 'stretch'], [2, 0, 0, 'squash'], [3.2, 0, 0, 'idle']], land: [2],
      hits: [me('cage', 1.4, 24, 1), me('spikes', 2, 20, 0.5, 'hand')] },
    { desc: '붉은 쌍발', color: '#ffb03a', dur: 1.5, path: [[0, 0, 0, 'squash'], [0.3, 0, 3, 'stretch'], [0.5, 3, 0, 'squash'], [0.75, 0, 3, 'stretch'], [1.5, 0, 0, 'idle']], hits: [me('orb', 0.55, 6, 0.4), me('column', 0.95, 7, 0.3)] },
  ],
  'sun-phoenix': [
    { name: '태양 깃털', desc: '불깃이 가운데에서 양옆으로 갈라지며 꽂혀요', color: '#ffb03a', dur: 2.8,
      path: [[0, 0, 0, 'squash'], [0.4, 0, 8, 'flap'], [1.8, 0, 8, 'flap'], [2.1, 0, 0, 'squash'], [2.8, 0, 0, 'idle']],
      hits: [...at('fall', [0.5, 0.35, 0.2, 0.05], 0.8, 0.25, 0.1, 0.5, 'feather'), ...at('fall', [0.62, 0.77, 0.92], 1.05, 0.25, 0.1, 0.5, 'feather')] },
    { name: '불꽃 돌격', desc: '용사를 스쳐 두 번 날아들며 불길을 남겨요', color: '#ff7a2a', dur: 3.2,
      path: [[0, 0, 0, 'squash', 0], [0.6, 5, 4, 'shiver', 0], [0.85, 0, 2, 'stretch', 1], [1.3, 0, 12, 'flap', 0], [1.6, 5, 8, 'shiver', 0], [1.85, 0, 0, 'stretch', 1], [2.4, 0, 10, 'flap', 0.3], [3, 0, 3, 'flap', 0], [3.2, 0, 0, 'idle', 0]], land: [1.85],
      hits: [me('sweep', 0.8, 24, 0.5), ['sweep', 1.75, 0, 1, 0.4, ''], me('blast', 1.9, 16, 0.4)] },
    { desc: '날갯짓 열풍', color: '#ffe95a', dur: 1.2, path: [[0, 0, 0, 'flap'], [0.4, 4, 3, 'stretch'], [0.55, -3, 0, 'squash'], [1.2, 0, 0, 'idle']], hits: [me('wave', 0.5, 15, 0.3)] },
  ],
};

/** 보스 동작 시간표 (초). 안드로이드 Field.java 도 같은 값을 쓴다 */
export const BOSS_MOVE = {
  first: 3, // 첫 공격
  every: 4, // 공격 간격
  skillFirst: 7, // 첫 스킬 (그 뒤로 번갈아 가며)
  skillEvery: 12,
  // 한 동작의 피해 합계 (용사에게 닿는 공격들이 나눠 가진다). 길이는 패턴마다 다르다
  attackPct: 0.04,
  skillPct: 0.09,
  floor: 0.3,
};

/** 보스의 스킬 2개. id = 레이드 단계(1~10) 또는 필드 보스 id (constants FIELD_BOSSES) */
export function bossSkills(id) {
  return bossPatterns(id).slice(0, 2);
}

/** 필드가 받는 보스 패턴 셋: [첫째 스킬, 둘째 스킬, 기본 공격] */
export function bossPatterns(id) {
  return PATTERNS[id] || PATTERNS[1];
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

const mod = (a, n) => ((a % n) + n) % n;
const arc = (u, h) => Math.round(Math.sin(u * Math.PI) * h);
const ease = (u) => u * u * (3 - 2 * u);
/** hz 번씩 a · b 번갈아 */
const flick = (t, hz, a = 'squash', b = 'idle') => (mod(Math.floor(t * hz), 2) ? a : b);
/** (-0 은 0 으로) */
const P = (dx, dy, frame) => ({ dx: dx + 0, dy: dy + 0, frame });

/**
 * 공격 하나가 덮는 자리 [x0, x1]. lo ~ hi: 무대 왼쪽 끝 ~ 보스 앞
 */
export function hitSpan(hit, lo, hi, heroX) {
  if (hit[2] < 0) return [heroX - hit[3], heroX + hit[3]];
  return [lo + (hi - lo) * hit[2], lo + (hi - lo) * hit[3]];
}

/** 용사가 맞는 공격 번호들. 하나도 안 닿으면 마지막 공격이 닿는다 (피해 합계는 늘 같다) */
export function hitsOnHero(hits, lo, hi, heroX) {
  const on = hits.map((h, i) => i).filter((i) => {
    const [x0, x1] = hitSpan(hits[i], lo, hi, heroX);
    return heroX >= x0 - 4 && heroX <= x1 + 4;
  });
  return on.length ? on : [hits.length - 1];
}

/**
 * 보스 몸의 위치 · 모양: 전투 t 초에 { dx, dy, frame } (dx: 오른쪽 +, dy: 위로 +).
 * move: 지금 하는 동작 { sec, def: 패턴, reach: 용사까지 거리 } — 없으면(null) 쉬는 동안 앞뒤로 깡충.
 * motion: '' 통통(슬라임) · 'walk' 쿵쿵 걷기 · 'glide' 미끄러지기 · 'fly' 날기.
 * 안드로이드 Field.bossMotion 이 같은 계산을 한다 (raid-from-app.json 의 bossPoses 로 맞춰 본다).
 */
export function bossMotion(t, move, hurt = false, motion = '') {
  const p = move ? pathPose(t - move.sec, move.def.path, move.reach || 0) : idleHop(t, hurt ? 'hurt' : flick(t, 2));
  if (motion === 'fly') {
    // 날개 보스: 떠서 위아래로 넘실, 쉬는 동안 날갯짓. 동작을 시작하면 내려와서 하고 다시 떠오른다
    const h = 5 + Math.round(2 * Math.sin(t * 3));
    let k = 1;
    if (move) {
      const mt = t - move.sec;
      k = Math.min(1, Math.max(0, 1 - mt / 0.2, (mt - (move.def.dur - 0.15)) / 0.15));
    }
    return P(p.dx, Math.max(p.dy, Math.round(h * k)), move || hurt ? p.frame : flick(t, 3, 'squash', 'stretch'));
  }
  // 무거운 보스는 쉬는 동안 뛰지 않고 쿵쿵 걷고, 미끄러지는 보스는 땅에 붙어 움직인다
  if (motion && !move) return P(p.dx, motion === 'walk' ? Math.min(1, p.dy) : 0, hurt ? 'hurt' : flick(t, 1));
  return p;
}

/** 패턴의 path 를 따라간다. 모양: charge 부르르 · flap 날갯짓 · shiver 떨기 · hide 모습을 감춤 */
function pathPose(mt, path, reach) {
  let i = 0;
  while (i < path.length - 1 && mt >= path[i + 1][0]) i++;
  const a = path[i];
  const b = path[Math.min(path.length - 1, i + 1)];
  const u = b === a ? 0 : ease(Math.max(0, Math.min(1, (mt - a[0]) / (b[0] - a[0]))));
  const near = (a[4] || 0) + ((b[4] || 0) - (a[4] || 0)) * u;
  let dx = Math.round(a[1] + (b[1] - a[1]) * u - near * reach);
  const dy = Math.round(a[2] + (b[2] - a[2]) * u);
  let frame = a[3];
  if (frame === 'charge') frame = flick(mt, 10);
  else if (frame === 'flap') frame = flick(mt, 7, 'squash', 'stretch');
  else if (frame === 'shiver') {
    dx += mod(Math.floor(mt * 20), 2) ? 1 : -1;
    frame = 'squash';
  }
  return P(dx, dy, frame);
}

/**
 * 쉬는 동안: 동작과 동작 사이(4초마다 동작이 시작하니 그 사이 2.0~3.8초)에 용사 쪽으로 한 번 깡충, 잠시 뒤 제자리로 깡충.
 * 동작이 시작하는 순간에는 늘 제자리라서 동작과 이어진다. 스킬은 길어서 그 뒤에는 깡충 없이 쉰다.
 */
function idleHop(t, base) {
  const u = mod(t - BOSS_MOVE.first, BOSS_MOVE.every);
  const m = bossMoveAt(Math.round(t - u));
  if (u < 2.0 || (m && m.kind === 'skill')) return P(0, 0, base);
  if (u < 2.4) { const s = (u - 2.0) / 0.4; return P(-Math.round(6 * s), arc(s, 5), 'stretch'); }
  if (u < 2.55) return P(-6, 0, 'squash');
  if (u < 3.2) return P(-6, 0, base);
  if (u < 3.6) { const s = (u - 3.2) / 0.4; return P(Math.round(6 * s) - 6, arc(s, 5), 'stretch'); }
  if (u < 3.75) return P(0, 0, 'squash');
  return P(0, 0, base);
}
