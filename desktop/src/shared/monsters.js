// 사냥터 몬스터 도트 그림: 체형(arch) 10가지 × 동작 그림 + 몬스터마다 색(팔레트).
// 그림은 오른쪽을 본다 (왼쪽으로 갈 때는 좌우 뒤집기). 모두 아래 맞춤.
// 팔레트 글자: o 외곽선 · b/B 몸 · l 밝은 면 · e 눈 · w 흰 부분 · m 입 · a/A 장식(갓 · 집게 · 무기 · 날개) · s/S 다리 · 옷 · 줄기 · g/G 줄기 · 잎 (슬라임은 g/G/l/w/e/o)
// Windows 필드(battle.js)와 안드로이드 네이티브 필드(sprites.json → FieldRenderer)가 같은 그림을 쓴다.
import { SLIME_FRAMES, SLIME_COLORS, MONSTER_COLORS, INK } from './sprites.js';
import { resample, padRows } from './pixel.js';

/** 위쪽 빈 줄 지우기 */
function trimTop(rows) {
  let i = 0;
  while (i < rows.length - 1 && !/[^.]/.test(rows[i])) i++;
  return rows.slice(i);
}

/** 통통 뛰는 체형: 납작(squash) · 늘어남(stretch) 그림을 바탕 그림에서 만든다 (슬라임과 같은 방법) */
function hopFrames(frames, w, h) {
  const base = trimTop(frames.idle);
  const bw = base[0].length;
  const bh = base.length;
  const out = {};
  for (const [k, v] of Object.entries(frames)) out[k] = padRows(v, w, h);
  out.squash = padRows(resample(base, Math.min(w, bw + 2), Math.max(4, bh - 3)), w, h);
  out.stretch = padRows(resample(base, Math.max(6, bw - 3), Math.min(h, bh + 1)), w, h);
  // 따로 그린 공격 그림이 없으면 몸을 움츠린 그림 (힘 모으기)
  if (!out.atk) out.atk = out.squash;
  return out;
}

const RAW = {
  mush: {
    idle: [
      '.....oooooo.....',
      '...ooaaaaaaoo...',
      '..oaalaaaaaaao..',
      '.oaallaawwaaaao.',
      '.oaalaaawwaaaao.',
      'oaaaaaaaaaaawwao',
      'oawwaaaaaaaawwao',
      'oAAAAAAAAAAAAAAo',
      '.ooogggggggggoo.',
      '...ogggegggego..',
      '...ogggggggggo..',
      '...oGgggmmgggo..',
      '...oGGgggggGGo..',
      '....oooooooooo..',
    ],
  },
  plant: {
    idle: [
      '.....oo.oo......',
      '....oaaoaao.....',
      '...oaaaaaaaoo...',
      '..oaaollllaaao..',
      '..oaollllllmmo..',
      '.oaaolelllmmmo..',
      '..oaollllllmmo..',
      '..oaaollllaaao..',
      '...oaaaaaaaoo...',
      '....ooosoo......',
      '..oo..oso..oo...',
      '.ogGo.oso.oGgo..',
      '..oGGoosooGGo...',
      '...oooooooooo...',
    ],
    atk: [
      '......oo.oo.....',
      '.....oaaoaao....',
      '....oaaaaaaaoo..',
      '...oaaolllllaao.',
      '...oaolllllmmmo.',
      '..oaaolellmmwmo.',
      '...oaollllmmmmo.',
      '...oaaolllllaao.',
      '....oaaaaaaaoo..',
      '.....oosoo......',
      '..oo..oso..oo...',
      '.ogGo.oso.oGgo..',
      '..oGGoosooGGo...',
      '...oooooooooo...',
    ],
  },
  beast: {
    idle: [
      '.............oo...',
      '............obbo..',
      '...........obbbbo.',
      '.o.........obebbbo',
      '.oBo.ooooooobbbbbo',
      '..oBobbbbbbbbbbbmo',
      '...obbbbbbbbbbbbo.',
      '...oBbbbbbbbbbbwo.',
      '...oBBBBBBBBBBBo..',
      '...osooso..osooso.',
      '...osooso..osooso.',
      '...oooooo..oooooo.',
    ],
    move: [
      '.............oo...',
      '............obbo..',
      '...........obbbbo.',
      '.o.........obebbbo',
      '.oBo.ooooooobbbbbo',
      '..oBobbbbbbbbbbbmo',
      '...obbbbbbbbbbbbo.',
      '...oBbbbbbbbbbbwo.',
      '...oBBBBBBBBBBBo..',
      '..oso.oso.oso.oso.',
      '.oso...oso.oso.oso',
      '.ooo...ooo.ooo.ooo',
    ],
  },
  imp: {
    idle: [
      '....oooo......',
      '...obbbbo.....',
      '..obbbbbbo....',
      '.oobbbbewo....',
      '.oBobbbbbo....',
      '..oobbmmo.....',
      '...ossssoo.a..',
      '..osssssbbba..',
      '..oSsssso.oa..',
      '...oSSSo...a..',
      '...oboobo.....',
      '...obo.obo....',
      '...ooo.ooo....',
    ],
    move: [
      '....oooo......',
      '...obbbbo.....',
      '..obbbbbbo....',
      '.oobbbbewo....',
      '.oBobbbbbo....',
      '..oobbmmo.....',
      '...ossssoo.a..',
      '..osssssbbba..',
      '..oSsssso.oa..',
      '...oSSSo...a..',
      '..obo.obo.....',
      '.obo...obo....',
      '.ooo...ooo....',
    ],
    atk: [
      '....oooo...aa.',
      '...obbbbo.oaa.',
      '..obbbbbbobo..',
      '.oobbbbewbo...',
      '.oBobbbbbo....',
      '..oobbmmo.....',
      '...ossssoo....',
      '..osssssso....',
      '..oSsssso.....',
      '...oSSSo......',
      '...oboobo.....',
      '...obo.obo....',
      '...ooo.ooo....',
    ],
  },
  crab: {
    idle: [
      '..oo..........oo..',
      '.oaao........oaao.',
      '.oaAo..oooo..oAao.',
      '..oao.obbbbo.oao..',
      '...oaobwebwboao...',
      '....obbbbbbbbo....',
      '...obllbbbbbbbo...',
      '...oBbbbbbbbbBo...',
      '....oBBBBBBBBo....',
      '...os.os..so.so...',
      '..os..os..so..so..',
      '..o...o....o...o..',
    ],
    move: [
      '..oo..........oo..',
      '.oaao........oaao.',
      '.oaAo..oooo..oAao.',
      '..oao.obbbbo.oao..',
      '...oaobwebwboao...',
      '....obbbbbbbbo....',
      '...obllbbbbbbbo...',
      '...oBbbbbbbbbBo...',
      '....oBBBBBBBBo....',
      '....os.os.so.so...',
      '...os.os...so.so..',
      '...o..o.....o..o..',
    ],
  },
  golem: {
    idle: [
      '.....oooooo.....',
      '....obbbbbbo....',
      '...obllbbbbbo...',
      '...obbbbeebbo...',
      '...oBbbbbbbBo...',
      '.oooooBBBBooooo.',
      'obbboobbbbbobbbo',
      'oblbobllbbbbobbo',
      'obbbobbbbabbobBo',
      'oBBBobbbaaabobBo',
      '.ooooBbbbbbBoooo',
      '....oBBooBBo....',
      '....obbo.obbo...',
      '....oooo.oooo...',
    ],
    move: [
      '.....oooooo.....',
      '....obbbbbbo....',
      '...obllbbbbbo...',
      '...obbbbeebbo...',
      '...oBbbbbbbBo...',
      '.oooooBBBBooooo.',
      'obbboobbbbbobbbo',
      'oblbobllbbbbobbo',
      'obbbobbbbabbobBo',
      'oBBBobbbaaabobBo',
      '.ooooBbbbbbBoooo',
      '...oBBo..oBBo...',
      '...obbo...obbo..',
      '...oooo...oooo..',
    ],
  },
  ghost: {
    idle: [
      '....oooooo....',
      '...obbbbbbo...',
      '..obllbbbbbo..',
      '..oblbbebebo..',
      '.obbbbbbbbbbo.',
      '.obbbbbmmbbbo.',
      'oabbbbbbbbbbao',
      'oaBbbbbbbbbBao',
      '.oBbbbbbbbbBo.',
      '.oBBbbbbbbBBo.',
      '..oBBbbbbBBo..',
      '..oBobBBobBo..',
      '...o.oo..oo...',
    ],
    move: [
      '....oooooo....',
      '...obbbbbbo...',
      '..obllbbbbbo..',
      '..oblbbebebo..',
      '.obbbbbbbbbbo.',
      '.obbbbbmmbbbo.',
      'oabbbbbbbbbbao',
      'oaBbbbbbbbbBao',
      '.oBbbbbbbbbBo.',
      '.oBBbbbbbbBBo.',
      '..oBBbbbbBBo..',
      '..obBobBBobo..',
      '...oo..oo.o...',
    ],
    atk: [
      'oa..oooooo..ao',
      'oao.obbbbbo.ao',
      '.oaobllbbboao.',
      '..oblbbwbwbo..',
      '.obbbbbbbbbbo.',
      '.obbbbbmmbbbo.',
      '.obbbbbmmbbbo.',
      '.oBbbbbbbbbBo.',
      '.oBbbbbbbbbBo.',
      '.oBBbbbbbbBBo.',
      '..oBBbbbbBBo..',
      '..oBobBBobBo..',
      '...o.oo..oo...',
    ],
  },
  bat: {
    idle: [
      'oo............oo',
      'oaoo........ooao',
      'oaaaoo.oo.ooaaao',
      '.oaaaaobbo.aaaao',
      '.oaAaaobbboaaAo.',
      '..oaAobwebboAo..',
      '..oaobbbbbbboo..',
      '...oobbmmbboo...',
      '.....oBbbBo.....',
      '......oBBo......',
      '.......oo.......',
    ],
    move: [
      '................',
      '................',
      '.......oo.......',
      '......obbo......',
      '.oooooobbboooo..',
      'oaaaaobwebbaaaao',
      'oaAaaobbbbbaaAao',
      '.oaAoobbmmboAao.',
      '..oaooBbbBoooao.',
      '...oo..oBBo..o..',
      '........oo......',
    ],
    atk: [
      'oo............oo',
      'oaoo........ooao',
      'oaaaoo.oo.ooaaao',
      '.oaaaaobbo.aaaao',
      '.oaAaaobbboaaAo.',
      '..oaAobwebboAo..',
      '..oaobbbbbbboo..',
      '...oobbmmbboo...',
      '.....oBbbBoo....',
      '......oBBoao....',
      '.......ooaao....',
    ],
  },
  knight: {
    idle: [
      '....ooooo.....',
      '...obbbbbo....',
      '..obllbbbbo...',
      '..obboooobo...',
      '..obboeeeo....',
      '..oBbbbbbo....',
      '...oosssoo.a..',
      '..obbsssbboa..',
      '..oblsssbbao..',
      '..oBbSSSbBoa..',
      '...oSSSSSo.a..',
      '...oBboBbo....',
      '...obo.obo....',
      '..oBBo.oBBo...',
      '..oooo.oooo...',
    ],
    move: [
      '....ooooo.....',
      '...obbbbbo....',
      '..obllbbbbo...',
      '..obboooobo...',
      '..obboeeeo....',
      '..oBbbbbbo....',
      '...oosssoo.a..',
      '..obbsssbboa..',
      '..oblsssbbao..',
      '..oBbSSSbBoa..',
      '...oSSSSSo.a..',
      '..oBbo.oBbo...',
      '.obo....obo...',
      '.oBBo...oBBo..',
      '.oooo...oooo..',
    ],
    atk: [
      '....ooooo..oo.',
      '...obbbbbooao.',
      '..obllbbbboao.',
      '..obboooooao..',
      '..obboeeeoa...',
      '..oBbbbbbbo...',
      '...oosssoo....',
      '..obbsssbo....',
      '..oblsssbo....',
      '..oBbSSSbo....',
      '...oSSSSSo....',
      '...oBboBbo....',
      '...obo.obo....',
      '..oBBo.oBBo...',
      '..oooo.oooo...',
    ],
  },
};

/**
 * 체형: move = hop(통통 뛰기) · walk(걷기) · fly(날기), frames = 그림 묶음 (같은 크기)
 * 걷기/날기 체형은 idle · move 두 그림을 번갈아, 원거리 몬스터는 쏠 때 atk 그림
 */
export const MONSTER_ARCHS = {
  slime: { move: 'hop', frames: { idle: SLIME_FRAMES.idle, squash: SLIME_FRAMES.squash, stretch: SLIME_FRAMES.stretch, hurt: SLIME_FRAMES.hurt, move: SLIME_FRAMES.stretch, atk: SLIME_FRAMES.squash } },
  mush: { move: 'hop', frames: hopFrames(RAW.mush, 18, 14) },
  plant: { move: 'hop', frames: hopFrames(RAW.plant, 18, 14) },
  beast: { move: 'walk', frames: RAW.beast },
  imp: { move: 'walk', frames: RAW.imp },
  crab: { move: 'walk', frames: RAW.crab },
  golem: { move: 'walk', frames: RAW.golem },
  ghost: { move: 'fly', frames: RAW.ghost },
  bat: { move: 'fly', frames: RAW.bat },
  knight: { move: 'walk', frames: RAW.knight },
};
for (const a of Object.values(MONSTER_ARCHS)) {
  a.w = a.frames.idle[0].length;
  a.h = a.frames.idle.length;
  if (!a.frames.move) a.frames.move = a.frames.idle;
  if (!a.frames.atk) a.frames.atk = a.frames.move;
}

/** 몬스터 · 보스 색 (field-stages.js 의 id) */
export const MONSTER_PALETTES = {
  // 1 초록 들판
  'leaf-slime': { ...SLIME_COLORS.green },
  'little-mush': { o: INK, a: '#e8584f', A: '#a83636', l: '#ff9a8a', w: '#fff4e6', g: '#f3e2c4', G: '#cbb08a', e: INK, m: '#7a2a2a' },
  'seed-flower': { o: INK, a: '#ffb52e', l: '#fff1b8', e: INK, m: '#7a2a3a', w: '#ffffff', s: '#3f8f48', g: '#62d46f', G: '#2f8f48' },
  'mush-chief': { o: INK, a: '#c03a8a', A: '#7a2060', l: '#ff8ad0', w: '#fff4e6', g: '#f3e2c4', G: '#cbb08a', e: INK, m: '#5a1a3a' },
  // 2 안개 숲
  'gray-wolf': { o: INK, b: '#9aa3b5', B: '#646d82', l: '#c9d0dc', e: '#ffd447', m: INK, s: '#646d82', w: '#ffffff' },
  'forest-goblin': { o: INK, b: '#7fbf4f', B: '#4f8a2f', e: '#ffd447', w: '#ffffff', m: '#3a1a1a', s: '#8a5a32', S: '#5e3c20', a: '#b07a3a' },
  'sting-wasp': { o: INK, a: '#d8eefa', A: '#9cc0d8', b: '#ffd447', B: '#c28a14', e: INK, w: '#ffffff', m: '#3a1a1a' },
  'alpha-wolf': { o: INK, b: '#5a6378', B: '#3a4152', l: '#8a93a8', e: '#ff4d6d', m: INK, s: '#3a4152', w: '#ffffff' },
  // 3 바위 협곡
  'rock-crab': { o: INK, a: '#b8a58a', A: '#7a6a55', b: '#9a8a74', B: '#6a5c4a', l: '#d6c8b0', w: '#ffffff', e: INK, s: '#6a5c4a' },
  kobold: { o: INK, b: '#b8734a', B: '#7f4a2e', l: '#e09a6a', e: '#ffd447', s: '#5a4a3a', S: '#3a2e24', a: '#c9d0dc' },
  'kobold-slinger': { o: INK, b: '#d08a4a', B: '#9a5a2a', e: '#ffd447', w: '#ffffff', m: '#3a1a1a', s: '#6a5a4a', S: '#4a3e32', a: '#c9b79c' },
  'rock-golem': { o: INK, b: '#9a8f80', B: '#6a6055', l: '#c9bfb0', e: '#ffb52e', a: '#7fbf4f' },
  // 4 독안개 늪
  'bog-slime': { g: '#8fb84a', G: '#5a7a2a', l: '#c6e08a', w: '#ffffff', e: '#3a1a3a', o: INK },
  'marsh-lizard': { o: INK, b: '#5f9a5a', B: '#3a6a3a', l: '#8ac080', e: '#ffd447', m: INK, s: '#3a6a3a', w: '#e6f0d0' },
  'spore-flower': { o: INK, a: '#b05ad8', l: '#e9c8ff', e: INK, m: '#4a1a3a', w: '#ffffff', s: '#4a6a2a', g: '#6a9a3a', G: '#3a5a1a' },
  'maneater-queen': { o: INK, a: '#e0405a', l: '#ffd0d8', e: INK, m: '#3a0a1a', w: '#ffffff', s: '#3a6a2a', g: '#5a8a3a', G: '#2a4a1a' },
  // 5 모래 사막
  'desert-scorpion': { o: INK, a: '#d89a4a', A: '#9a6428', b: '#c4843a', B: '#8a5a24', l: '#f0c07a', w: '#ffffff', e: INK, s: '#8a5a24' },
  'sand-lizard': { o: INK, b: '#d8b46a', B: '#a8843f', l: '#f0d58e', e: '#3a1a1a', m: INK, s: '#a8843f', w: '#ffffff' },
  'mummy-caster': { o: INK, b: '#e8dcc0', B: '#b8a888', e: '#7fe3ff', w: '#ffffff', m: '#3a2a1a', s: '#d8ccb0', S: '#a89878', a: '#d9a6ff' },
  'scorpion-king': { o: INK, a: '#5a3a6a', A: '#3a2448', b: '#4a3a5a', B: '#2e2238', l: '#8a6aa8', w: '#ffffff', e: '#ff4d6d', s: '#2e2238' },
  // 6 얼음 설원
  'frost-wolf': { o: INK, b: '#dfeefa', B: '#9fc0dc', l: '#ffffff', e: '#3a8adf', m: INK, s: '#9fc0dc', w: '#ffffff' },
  'snow-golem': { o: INK, b: '#f0f6fc', B: '#b8cde0', l: '#ffffff', e: '#3a4a6a', a: '#ff8a3a' },
  'frost-wisp': { o: INK, b: '#bfefff', B: '#7fc8e8', l: '#ffffff', e: '#2a4a8a', w: '#ffffff', m: '#2a4a8a', a: '#e0faff' },
  'frost-giant': { o: INK, b: '#8fc8e8', B: '#5a8ab0', l: '#d8f4ff', e: '#ffffff', a: '#bfefff' },
  // 7 화산 지대
  'lava-slime': { g: '#ff8a3a', G: '#c2481a', l: '#ffd08a', w: '#fff6d0', e: INK, o: INK },
  'fire-beetle': { o: INK, a: '#ff5a3a', A: '#a82a1a', b: '#3a2a2a', B: '#241818', l: '#ff8a5a', w: '#ffd08a', e: '#ffd447', s: '#241818' },
  'flame-imp': { o: INK, b: '#e0402a', B: '#9a2418', e: '#ffd447', w: '#ffffff', m: '#3a0a0a', s: '#4a2a2a', S: '#2e1a1a', a: '#ff9a3c' },
  'magma-king': { g: '#ff6a2a', G: '#a8300f', l: '#ffc46a', w: '#fff0c0', e: '#3a0a0a', o: INK },
  // 8 유령 묘지
  skeleton: { o: INK, b: '#e8e4d8', B: '#a8a294', l: '#ffffff', e: '#ff4d6d', s: '#6a6460', S: '#4a4440', a: '#c9d0dc' },
  ghoul: { o: INK, b: '#8a9a7a', B: '#5a6a4a', e: '#ff4d6d', w: '#e8e4d8', m: '#2a1a1a', s: '#4a4a5a', S: '#2e2e3a', a: '#a8a294' },
  'wraith-mage': { o: INK, b: '#6a5a8a', B: '#3e3258', l: '#9a8abf', e: '#d0ff7a', w: '#ffffff', m: '#1a1030', a: '#b48cff' },
  'lich-warden': { o: INK, b: '#4a3a6a', B: '#2e2244', l: '#7a6aa8', e: '#7fffb0', s: '#2a2a3a', S: '#1a1a26', a: '#b48cff' },
  // 9 천공 폐허
  gargoyle: { o: INK, a: '#8a8f9a', A: '#5a5f6a', b: '#a8adb8', B: '#6e737e', e: '#ff4d6d', w: '#ffffff', m: '#2a2a3a' },
  clockwork: { o: INK, b: '#d8b04a', B: '#9a7a2a', l: '#ffe08a', e: '#7fe3ff', s: '#6a5a3a', S: '#4a3e28', a: '#c9d0dc' },
  'spark-spirit': { o: INK, b: '#ffe95a', B: '#d8b02a', l: '#fffbd0', e: '#3a2a8a', w: '#ffffff', m: '#3a2a8a', a: '#ffffff' },
  'storm-griffin': { o: INK, a: '#5a6ab0', A: '#3a4580', b: '#e8e0c8', B: '#b0a890', e: '#ffe95a', w: '#ffffff', m: '#2a2a3a' },
  // 10 심연의 문
  hellhound: { o: INK, b: '#5a1e2a', B: '#3a1018', l: '#8a3a48', e: '#ff7a2a', m: '#ff4d2a', s: '#3a1018', w: '#ffd08a' },
  'abyss-knight': { o: INK, b: '#2e2448', B: '#1a1430', l: '#5a4a8a', e: '#ff4d6d', s: '#4a2a5a', S: '#2e1a3a', a: '#9a6bff' },
  'abyss-caster': { o: INK, b: '#5a3a8a', B: '#3a2460', e: '#ff7af0', w: '#ffffff', m: '#1a0a2a', s: '#2a1a3a', S: '#1a1026', a: '#7f5cff' },
  'abyss-lord': { o: INK, b: '#1e1430', B: '#120c1e', l: '#4a3a7a', e: '#ff3a5a', s: '#5a1a3a', S: '#3a1026', a: '#9a6bff' },
};
// 슬라임 색 이름(던전 몬스터 · 보물 슬라임)도 같은 표에서 찾는다
for (const [k, v] of Object.entries({ ...SLIME_COLORS, ...MONSTER_COLORS })) if (!MONSTER_PALETTES[k]) MONSTER_PALETTES[k] = v;
