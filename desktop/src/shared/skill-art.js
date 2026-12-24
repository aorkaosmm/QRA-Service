// 스킬 그림: 소환수(늑대 · 매 · 여우 정령 · 근위병 · 포탑 · 테슬라 코일 · 강철 거인 · 드론 · 불사조 · 해골 병사 · 눈사람)와
// 던지는 · 떨어지는 물건(망치 · 검 · 낫 · 덫 · 지뢰 · 폭탄 · 수류탄 · 폭격기 · 종 · 약병 · 개구리).
// 오른쪽을 본다(왼쪽은 좌우 뒤집기). 그릴 때는 그림 아래 가운데를 발밑으로 맞춘다.
// Windows 필드(skillfx.js 의 g.sprite)와 안드로이드 네이티브 필드(sprites.json → FieldRenderer)가 같은 그림을 쓴다.
import { INK, HERO_FRAMES } from './sprites.js';

/** 그림마다 줄 길이 · 줄 수를 맞춘다 (오른쪽 · 위를 빈칸으로) */
function art(pal, frames, ax = null) {
  const all = Object.values(frames);
  const w = Math.max(...all.flatMap((rows) => rows.map((r) => r.length)));
  const h = Math.max(...all.map((rows) => rows.length));
  const out = {};
  for (const [k, rows] of Object.entries(frames)) {
    const padded = rows.map((r) => r.padEnd(w, '.'));
    while (padded.length < h) padded.unshift('.'.repeat(w));
    out[k] = padded;
  }
  // ax = 발밑 가운데 (몸 가운데. 창 · 주먹처럼 한쪽으로 튀어나온 그림은 몸 쪽으로)
  return { w, h, ax: ax ?? w / 2, pal: { o: INK, ...pal }, frames: out };
}

/** 겹쳐 그리기: base 위에 layer 를 (dx, dy)에 ('.'은 비움) */
function stamp(base, layer, dx, dy) {
  const rows = base.map((r) => r.split(''));
  layer.forEach((row, y) => {
    [...row].forEach((ch, x) => {
      if (ch === '.') return;
      const cy = dy + y;
      const cx = dx + x;
      if (cy < 0 || cy >= rows.length || cx < 0) return;
      while (rows[cy].length <= cx) rows[cy].push('.');
      rows[cy][cx] = ch;
    });
  });
  return rows.map((r) => r.join(''));
}

/** 근위병: 용사와 같은 몸 + 은빛 투구 · 붉은 겉옷 · 창 */
const SPEAR_UP = ['.w.', 'owo', '.p.', '.p.', '.p.', '.p.', '.p.', '.p.', '.p.', '.p.', '.p.', '.p.', '.p.', '.p.', '.p.'];
const PLUME = ['..oo.', '.oaao', '.oaao'];
function guardFrame(body, spear, sx, sy) {
  const base = ['', '', ...body].map((r) => r.padEnd(23, '.'));
  return stamp(stamp(base, PLUME, 5, 0), spear, sx, sy + 2);
}

export const SKILL_ART = {
  /* ── 소환수 ── */
  wolf: art({ b: '#a4aab8', B: '#646a7a', l: '#e2e6ee', e: '#ffe066', w: '#ffffff', m: '#ff6d8a' }, {
    run0: [
      '..............o.o...',
      '.............obobo..',
      '.oo.........obbbbo..',
      'obbo.......obbbebbo.',
      '.obbooooooobbbbbbbBo',
      '..obbbbbbbbbbbbbooo.',
      '..obbbbbbbbbbbbo....',
      '...obllllllllbbo....',
      '...obooooooobo......',
      '..obo.........obo...',
      '..oo...........oo...',
    ],
    run1: [
      '..............o.o...',
      '.............obobo..',
      '..oo........obbbbo..',
      '.obbo......obbbebbo.',
      '.obbooooooobbbbbbbBo',
      '..obbbbbbbbbbbbbooo.',
      '..obbbbbbbbbbbbo....',
      '...obllllllllbbo....',
      '...ooboooooobooo....',
      '....obo....obo......',
      '....oo.....oo.......',
    ],
    leap: [
      '..............o.o...',
      '.............obobo..',
      'oo..........obbbbo..',
      'obbo.......obbbebbo.',
      '.obbooooooobbbbbbbBo',
      '..obbbbbbbbbbbbbooo.',
      '..obbbbbbbbbbbbo....',
      '...obllllllllbbo....',
      '..oboooooooooobo....',
      '.oo.............oo..',
      '....................',
    ],
    bite: [
      '..............o.o...',
      '.............obobo..',
      '.oo.........obbbbo..',
      'obbo.......obbbebbo.',
      '.obbooooooobbbbbbbwo',
      '..obbbbbbbbbbbbbomo.',
      '..obbbbbbbbbbbbbbbwo',
      '...obllllllllbbooo..',
      '...obooooooobo......',
      '..obo.........obo...',
      '..oo...........oo...',
    ],
  }),
  hawk: art({ b: '#9a6a44', B: '#5e3e26', l: '#f0dcb4', e: '#ffffff', y: '#ffc23a' }, {
    up: [
      '...ooo..............',
      '..oBBBo.............',
      '...oBBbo............',
      '....oBbbo......oo...',
      '.....obbbo....obbo..',
      'oo....obbbooooobeboo',
      'obooooobbbbbbbbbbbyo',
      '.oBBbbbbbbbbllllboo.',
      '..oBBoooooooooooo...',
      '...oo....y.y........',
      '....................',
      '....................',
    ],
    down: [
      '....................',
      '....................',
      '....................',
      '...............oo...',
      '..............obbo..',
      'oo....ooooooooobeboo',
      'obooooobbbbbbbbbbbyo',
      '.oBBbbbbBBbbllllboo.',
      '..oBBooBBBooooooo...',
      '...oo.oBBo..y.y.....',
      '.....oBBo...........',
      '.....ooo............',
    ],
    dive: [
      '.oo.......',
      '.oBo......',
      '..oBoo....',
      '...obbo...',
      '....obbo..',
      '....obblo.',
      '.....obbeo',
      '......obyo',
      '.......oo.',
    ],
  }),
  fox: art({ b: '#fff6e6', B: '#ffb36b', l: '#ffffff', e: '#6a2a8a', a: '#ff9fd0' }, {
    f0: [
      '..ooo........o..o.',
      '.oBBBo......oaooao',
      'oBbbbBo.....obbbbo',
      'obbbbbbo...obbebbo',
      '.obbbbbbooobbbbbBo',
      '..obbbbbbbbbbbboo.',
      '...obbbbbbbllllo..',
      '....obbbbbbbbbo...',
      '....obo.....obo...',
      '....oo......oo....',
    ],
    f1: [
      '.............o..o.',
      '..ooo.......oaooao',
      '.oBBBo......obbbbo',
      'oBbbbbo....obbebbo',
      '.obbbbbbooobbbbbBo',
      '..obbbbbbbbbbbboo.',
      '...obbbbbbbllllo..',
      '....obbbbbbbbbo...',
      '.....obo...obo....',
      '.....oo....oo.....',
    ],
  }),
  guard: (() => {
    const pal = {
      s: '#ffd6ae', S: '#eba882', e: INK, r: '#ff9c9c',
      h: '#c9ced8', H: '#8a909e', j: '#eef2f8',
      a: '#c8323a', A: '#8a1f28', q: '#ef5a5a',
      b: '#ffd447', c: '#2f4a9a', C: '#1d2f6a', k: INK,
      l: '#3a3f55', L: '#262a3a', f: '#5b3b29',
      p: '#9a6a3a', w: '#eef3fa',
    };
    return art(pal, {
      walk0: guardFrame(HERO_FRAMES.walk0, SPEAR_UP, 12, 0),
      walk1: guardFrame(HERO_FRAMES.walk1, SPEAR_UP, 12, 1),
      thrust: guardFrame(HERO_FRAMES.idle0, ['........ow.', 'ppppppppoww', '........ow.'], 9, 11),
    }, 8);
  })(),
  turret: art({ m: '#9aa3b2', M: '#5d6470', l: '#d4dae4', r: '#ff4d6d', b: '#3a3f4a', y: '#ffd447' }, {
    idle: [
      '....oooo.....',
      '...ommmmoooooo',
      '...omlmmbbbbbo',
      '...ommrmoooooo',
      '....oMMo......',
      '...oMooMo.....',
      '..oMo..oMo....',
      '..oo....oo....',
    ],
    fire: [
      '....oooo.....',
      '...ommmmooooo.',
      '...omlmmbbbbyo',
      '...ommrmooooo.',
      '....oMMo......',
      '...oMooMo.....',
      '..oMo..oMo....',
      '..oo....oo....',
    ],
  }, 5),
  coil: art({ m: '#9aa3b2', M: '#5d6470', c: '#d08a4a', C: '#8a5226', g: '#7fe3ff', w: '#ffffff' }, {
    c0: [
      '..ooo..',
      '.ogwgo.',
      '.owwwo.',
      '.ogwgo.',
      '..ooo..',
      '..oco..',
      '.ocCco.',
      '..oco..',
      '.ocCco.',
      '..oco..',
      '.ocCco.',
      '..oco..',
      '.ommmo.',
      'ommmmmo',
      'oMMMMMo',
      'ooooooo',
    ],
    c1: [
      '..ooo..',
      '.owgwo.',
      '.ogggo.',
      '.owgwo.',
      '..ooo..',
      '..oco..',
      '.oCcCo.',
      '..oco..',
      '.oCcCo.',
      '..oco..',
      '.oCcCo.',
      '..oco..',
      '.ommmo.',
      'ommmmmo',
      'oMMMMMo',
      'ooooooo',
    ],
  }),
  mech: art({ m: '#93a7bc', M: '#596c82', l: '#d4e0ee', r: '#ff4d6d', y: '#ffd447', g: '#3a4252' }, {
    idle: [
      '.....oooooo.......',
      '....ommmmmmo......',
      '....omlrrrmo......',
      '....ommmmmmo......',
      '..oooommmmoooo....',
      '.ommmmmmmmmmmmo...',
      'oMmlmmmymmmlmmMo..',
      'oMmmmmmmmmmmmmMo..',
      'oMoommmmmmmmooMo..',
      'oMo.ommmmmmo.oMo..',
      'oyo.oMMMMMMo.oyo..',
      'ooo.oggggggo.ooo..',
      '....omo..omo......',
      '...omMo..omMo.....',
      '...omMo..omMo.....',
      '..ommMo..ommMo....',
      '..ooooo..ooooo....',
    ],
    walk: [
      '.....oooooo.......',
      '....ommmmmmo......',
      '....omlrrrmo......',
      '....ommmmmmo......',
      '..oooommmmoooo....',
      '.ommmmmmmmmmmmo...',
      'oMmlmmmymmmlmmMo..',
      'oMmmmmmmmmmmmmMo..',
      'oMoommmmmmmmooMo..',
      'oMo.ommmmmmo.oMo..',
      'oyo.oMMMMMMo.oyo..',
      'ooo.oggggggo.ooo..',
      '...omo....omo.....',
      '..omMo....omMo....',
      '.ommMo....omMo....',
      '.ooooo...ommMo....',
      '.........ooooo....',
    ],
    punch: [
      '......oooooo......',
      '.....ommmmmmo.....',
      '.....omlrrrmo.....',
      '.....ommmmmmo.....',
      '...oooommmmooooooo',
      '..ommmmmmmmmmmmMMyo',
      '.oMmlmmmymmmlmmMMyo',
      '.oMmmmmmmmmmmmoooo.',
      '.oMoommmmmmmmo.....',
      '.oMo.ommmmmmo......',
      '.oyo.oMMMMMMo......',
      '.ooo.oggggggo......',
      '.....omo..omo......',
      '....omMo..omMo.....',
      '....omMo..omMo.....',
      '...ommMo..ommMo....',
      '...ooooo..ooooo....',
    ],
  }, 8),
  drone: art({ m: '#9aa3b2', M: '#5d6470', l: '#d4dae4', r: '#ff4d6d', w: '#e8f0ff' }, {
    d0: [
      'wwwww...wwwww',
      '..o.......o..',
      '..oooooooooo.',
      '...ommlmmmo..',
      '...omMrMmmo..',
      '....ooooooo..',
      '.....o...o...',
    ],
    d1: [
      '..www...www..',
      '..o.......o..',
      '..oooooooooo.',
      '...ommlmmmo..',
      '...omMrMmmo..',
      '....ooooooo..',
      '.....o...o...',
    ],
  }),
  phoenix: art({ r: '#ff5a2a', R: '#c2301a', y: '#ffd447', w: '#fff3c4', p: '#ff9f43' }, {
    up: [
      '....oo..........',
      '...oyyo.........',
      '...oyrroo.......',
      '....orrryo......',
      '.....orrryo..oo.',
      'oo....orrrooowyo',
      'oyoooorrrrrrrryyo',
      '.oprrrrrrrrrrooo.',
      '..oppppooRRo.....',
      '.oyyooo..oo......',
      '.ooo.............',
    ],
    down: [
      '.................',
      '.................',
      '.................',
      '.............oo..',
      '.............owyo',
      'oo....oooooooryyo',
      'oyoooorrrrrrrrooo',
      '.oprrrrrrrrrro...',
      '..oppprrrRRRo....',
      '.oyyooorrryyo....',
      '.ooo...ooyyo.....',
      '........ooo......',
    ],
  }),
  skel: art({ w: '#ece6d8', W: '#b8b0a0', e: '#ff4d6d', s: '#c4ccd8', S: '#7a8494', p: '#7a5232' }, {
    walk0: [
      '...ooooo.....',
      '..owwwwwo....',
      '..owewewo....',
      '..owwwwwo....',
      '...owoWo..o..',
      '....owo..oso.',
      '..ooWwWoo.os.',
      '.owoWwWowo.so',
      '.oo.owo.oop..',
      '....oWo......',
      '...owoWo.....',
      '...ow.ow.....',
      '..ow...wo....',
      '..oo...oo....',
    ],
    walk1: [
      '...ooooo.....',
      '..owwwwwo....',
      '..owewewo....',
      '..owwwwwo....',
      '...owoWo..o..',
      '....owo..oso.',
      '..ooWwWoo.os.',
      '.owoWwWowo.so',
      '.oo.owo.oop..',
      '....oWo......',
      '....owo......',
      '....owo......',
      '...owWo......',
      '...ooo.......',
    ],
    slash: [
      '...ooooo.......',
      '..owwwwwo......',
      '..owewewo......',
      '..owwwwwo......',
      '...owoWo.......',
      '....owo........',
      '..ooWwWooooooo.',
      '.owoWwWowpssssso',
      '.oo.owo.oooooo.',
      '....oWo........',
      '...owoWo.......',
      '...ow.ow.......',
      '..ow...wo......',
      '..oo...oo......',
    ],
  }, 5),
  snowman: art({ w: '#ffffff', W: '#c8dcec', n: '#ff8a3d', e: INK, h: '#3a3f55', H: '#5a6078', r: '#d8402a', b: '#7a5232' }, {
    idle: [
      '....ooooo....',
      '....ohhho....',
      '....ohHho....',
      '...ooooooo...',
      '...owwwwwo...',
      '...owewewo...',
      '...owwwnnn...',
      '...orrrrro...',
      '.b.owrwwwo.b.',
      '..bowwwwwob..',
      '..owwwwwwwo..',
      '.owwwwwwwwwo.',
      '.owwwwwwwwWo.',
      '.oWwwwwwwWWo.',
      '..oWWWWWWWo..',
      '...ooooooo...',
    ],
  }),
  frog: art({ g: '#5ed65e', G: '#2e9a3e', l: '#c8f5a0', e: '#ffffff', p: '#ff6d8a' }, {
    f0: [
      '..oo..oo..',
      '.oeoooeo..',
      '.ogggggggo',
      'ogllllllgo',
      'oGgggggggo',
      '.oGooooGo.',
      '.oo....oo.',
    ],
    f1: [
      '..oo..oo..',
      '.oeoooeo..',
      '.ogggggggo',
      'ogllpplllgo',
      'oGgggggggo',
      'oGo....oGo',
      'oo......oo',
    ],
  }),

  /* ── 던지는 · 떨어지는 물건 ── */
  hammer: art({ m: '#c9ced8', M: '#7a8494', l: '#ffffff', p: '#9a6a3a', y: '#ffd447' }, {
    h0: [
      '.ooooooo.',
      'olmmmmmMo',
      'olmmmmmMo',
      '.ooyoyoo.',
      '...opo...',
      '...opo...',
      '...opo...',
      '...oyo...',
      '....o....',
    ],
    h1: [
      '.oo......',
      'olmo.....',
      'olmo.....',
      'olmooooooo',
      'olmyppppyo',
      'olmooooooo',
      'olmo.....',
      'oMMo.....',
      '.oo......',
    ],
  }),
  sword: art({ m: '#dfe6f0', M: '#9aa6b8', l: '#ffffff', g: '#ffd447', p: '#7a4a9a' }, {
    s: [
      '..o..',
      '.opo.',
      '.opo.',
      'ogggo',
      '.olo.',
      '.olM.',
      '.olM.',
      '.olM.',
      '.olM.',
      '.olM.',
      '.olM.',
      '..o..',
    ],
  }),
  scythe: art({ m: '#e8ecf4', M: '#9aa6b8', p: '#4a3a5a', P: '#2a1f35', g: '#b07bff' }, {
    up: [
      'oooooooo.....',
      'ommmmmmmoo...',
      '.oMMMMMmmmo..',
      '..oooooMmmo..',
      '......ooMmo..',
      '........opoo.',
      '........opo..',
      '.......opo...',
      '.......opo...',
      '......opo....',
      '......opo....',
      '.....opo.....',
      '.....oPo.....',
      '.....ogo.....',
      '......o......',
    ],
    down: [
      '.......o.....',
      '......ogo....',
      '......oPo....',
      '......opo....',
      '.....opo.....',
      '.....opo.....',
      '....opo......',
      '..oopo.......',
      '.ommoo.......',
      'ommMo........',
      'ommMMoo......',
      'oMmmmMMooooo.',
      '.ooMmmmmmmmmo',
      '...ooooooooo.',
    ],
  }),
  trap: art({ m: '#b4bcc8', M: '#6d7584', w: '#ffffff', r: '#8a5a3a' }, {
    open: [
      'o.o.o...o.o.o',
      'omoMo...oMomo',
      'ommmmmmmmmmmo',
      '.ooooorooooo.',
    ],
    shut: [
      '...o.o.o.o...',
      '..oMwMwMwMo..',
      '..omomomomo..',
      '.ooomrrrmooo.',
    ],
  }),
  mine: art({ m: '#6d7584', M: '#3a3f4a', r: '#ff4d6d', R: '#7a2030' }, {
    m0: ['...o...', '..oRo..', '.ommmo.', 'oMMMMMo'],
    m1: ['...o...', '..oro..', '.ommmo.', 'oMMMMMo'],
  }),
  bomb: art({ m: '#4a4f5a', M: '#2a2e36', l: '#8a929e', f: '#c9a26b', y: '#ffe066', r: '#ff4d6d', g: '#9be15d' }, {
    b0: ['....y.', '...of.', '.ooooo', 'omlmmo', 'ommgmo', 'oMmmMo', '.oooo.'],
    b1: ['...r..', '...of.', '.ooooo', 'omlmmo', 'omgmmo', 'oMmmMo', '.oooo.'],
  }),
  grenade: art({ g: '#5a7a3a', G: '#3a5226', l: '#8ab05a', m: '#9aa3b2' }, {
    g: ['.oo.', 'omoo', 'oggo', 'olgo', 'oGgo', 'oGGo', '.oo.'],
  }),
  abomb: art({ m: '#5d6470', M: '#3a3f4a', l: '#9aa3b2', r: '#ff4d6d' }, {
    a: ['o.o.o', 'ooooo', '.omo.', 'omlmo', 'omlmo', 'omrmo', '.omo.', '..o..'],
  }),
  plane: art({ m: '#7a8a6a', M: '#52603f', l: '#b4c49a', w: '#cfe8ff', r: '#ff4d6d', y: '#ffd447' }, {
    p: [
      '.oo...............',
      '.oMo......ooo.....',
      '.oMMoooooolllo....',
      'oMmmmmmmmmmwwmooo.',
      'oMMmmmmmmmmmmmmmyo',
      '.ooooMmmmrmmmoooo.',
      '.....ooMMMMoo.....',
      '.......oooo.......',
    ],
  }),
  bell: art({ y: '#ffd447', Y: '#c28a14', l: '#fff4b8', p: '#7a5232' }, {
    b0: [
      '.......ooo.',
      '......opo..',
      '....oooo...',
      '...olyyyo..',
      '..olyyyyo..',
      '..olyyyyyo.',
      '.olyyyyyyo.',
      'oYYYYYYYYo.',
      '.oooooYoo..',
      '......oo...',
    ],
    b1: [
      '....ooo....',
      '.....p.....',
      '...ooooo...',
      '..olyyyyo..',
      '..olyyyyo..',
      '.olyyyyyyo.',
      '.olyyyyyyo.',
      'oYYYYYYYYYo',
      '.ooooYoooo.',
      '.....o.....',
    ],
    b2: [
      '.ooo.......',
      '..opo......',
      '...oooo....',
      '..olyyyo...',
      '..olyyyyo..',
      '.olyyyyyo..',
      '.olyyyyyyo.',
      '.oYYYYYYYYo',
      '..ooYoooooo',
      '...oo......',
    ],
  }),
  vial: art({ g: '#9be15d', G: '#5aa03a', w: '#ffffff', c: '#c9a26b' }, {
    v: ['.c.', 'oco', 'owo', 'ogo', 'oGo', '.o.'],
  }),

  /* ── 전설 무기 고유 스킬: 나무 · 기둥 · 탈것 (장비 레벨에 따라 크기가 달라진다) ── */
  lgtree: art({ g: '#4fae5a', G: '#2f7d45', l: '#8ade7a', b: '#8a5a34', B: '#5e3a22' }, {
    a: [
      '......oooooo......',
      '....oolllgggoo....',
      '...ollllggggggo...',
      '..olllgggggggGGo..',
      '.ollggggglggggGGo.',
      '.olgggggllgggggGo.',
      'ollggGggggggGgggGo',
      'olggGGgggglggggGGo',
      'oggggggggllgggGGGo',
      '.oggGgggggggggGGo.',
      '.oGGggggGGgggGGGo.',
      '..oGGgGGGGGGGGGo..',
      '...ooGGooooGGoo...',
      '.....oobbBBoo.....',
      '.......obBo.......',
      '.......obBo.......',
      '.......obBo.......',
      '.......obBo.......',
      '......obbBo.......',
      '......obBBo.......',
      '.....obbBBBo......',
      '....oobbBoBBo.....',
    ],
  }, 9),
  lgpillar: art({ s: '#aab2c2', S: '#737c92', l: '#dfe5ef', r: '#7fe3ff' }, {
    a: [
      '.oooooooo.', 'ollllssSSo', '.osssSSSo.', '.olsssSSo.', '.olsrsSSo.', '.olrrrSSo.', '.olsrsSSo.', '.olsssSSo.', '.olssoSSo.', '.olsosSSo.',
      '.olsssSSo.', '.olsrsSSo.', '.olrrrSSo.', '.olsrsSSo.', '.olsssSSo.', '.oslssSSo.', '.olsssSSo.', '.olsssSSo.', '.ollssSSo.', 'ollsssSSSo', 'olllssSSSo', 'oooooooooo',
    ],
  }),
  lghorse: art({ b: '#b9824e', B: '#875a34', m: '#4a2c20', w: '#ffffff', y: '#ffd447', r: '#d8434a' }, {
    a: [
      '.................oo.oo.....', '...............oommobo.....', '..............ommmbbbbo....', '..............ommbbowbbo...', '.............ommmbbbbbbbo..', '.............ommbbbyyyboo..',
      '.oo.........ommmbbbooooo...', 'ommo.ooooooooombbbbo.......', 'ommmobbbbrrrrrbbbbBo.......', 'ommobbbbbryyyrbbbbBo.......', '.omobbbbbrrrrrbbbBBo.......', '.omobbbbbbbbbbbbbBBo.......',
      '..oobBBBbbbbbbBBBBo........', '...obBooBBBBBBoobBo........', '..obBo.oooooo...obBo.......', '.obBo............obBo......', 'omoo..............oomo.....', '.oo.................oo.....',
    ],
    b: [
      '.................oo.oo.....', '...............oommobo.....', '..............ommmbbbbo....', '..............ommbbowbbo...', '.............ommmbbbbbbbo..', '.............ommbbbyyyboo..',
      'oo..........ommmbbbooooo...', 'ommo.ooooooooombbbbo.......', '.ommobbbbrrrrrbbbbBo.......', '..mobbbbbryyyrbbbbBo.......', '...obbbbbrrrrrbbbBBo.......', '...obbbbbbbbbbbbbBBo.......',
      '...obBBBbbbbbbBBBBo........', '....obBoBBBBBBobBo.........', '.....obBooooooobBo.........', '......obo.....obo..........', '......omo....omo...........', '.......oo.....oo...........',
    ],
  }, 11),
  lgdeer: art({ b: '#c89a6a', B: '#96683f', w: '#fff4dc', y: '#ffe9a0', e: '#2a1a14' }, {
    a: [
      '..............y..y.y..y....', '..............yy.y.y.yy....', '...............yyy.yyy.....', '................yyoyy......', '...............oobbboo.....', '..............obbbebbbo....', '..............obbbbbwwo....',
      '.oo..........obbbooooo.....', 'owwo.oooooooobbbbo.........', '.obobbwbbbwbbbbbbo.........', '..obbbbbwbbbbbbbBo.........', '..obwbbbbbbwbbbbBo.........', '..obbBBbbbbbbBBBo..........', '...obBoBwwwwBobBo..........',
      '..obBo.ooooo...obBo........', '.obBo...........obBo.......', '.oeo.............oeo.......', '..oo..............oo.......',
    ],
    b: [
      '..............y..y.y..y....', '..............yy.y.y.yy....', '...............yyy.yyy.....', '................yyoyy......', '...............oobbboo.....', '..............obbbebbbo....', '..............obbbbbwwo....',
      'oo...........obbbooooo.....', 'owwo.oooooooobbbbo.........', '.oobbbwbbbwbbbbbbo.........', '..obbbbbwbbbbbbbBo.........', '..obwbbbbbbwbbbbBo.........', '..obbBBbbbbbbBBBo..........', '...obBoBwwwwBobBo..........',
      '....obBooooooobBo..........', '.....obo.....obo...........', '.....oeo....oeo............', '......oo....oo.............',
    ],
  }, 10),
  lghawk: art({ b: '#a9713f', B: '#734726', w: '#fff2d8', y: '#ffc23a' }, {
    a: [
      '....oooo...................', '...obbbbooo................', '....obbbbbboo..............', '.....obbwbbbboo...oooo.....', '......obbwwbbbbo.owwwwo....', '.oo....obbbwbbbboowwowyo...', 'obboooooobbbbbbbbbwwwwyyo..',
      'oBbbbbbbbbbbbbbbbbwwwoooo..', '.oBBBbbbbbbbbbbbbwwwo......', '..ooooBBBbbbbbwwwwoo.......', '......oooBBBwwwooo.........', '.........oyoyoo............',
    ],
    b: [
      '..................oooo.....', '.................owwwwo....', '.oo..............owwowyo...', 'obboooooooooobbbbbwwwwyyo..', 'oBbbbbbbbbbbbbbbbbwwwoooo..', '.oBBBbbbbbbbbbbbbwwwo......', '..ooooBBbbbbbbwwwwoo.......', '.....obbbbwbbbwwoo.........',
      '....obbbwwbbboyoy..........', '...obbbwbbbbo..............', '..obbbbbooo................', '..oooooo...................',
    ],
  }, 12),
  lgtank: art({ g: '#7f9c5a', G: '#566e3c', l: '#b8d088', k: '#3a3f4a', s: '#8a93a5', y: '#ffd447', r: '#ff5a4a' }, {
    a: [
      '..........oooooo...............', '.........olllggGo..............', '........olgggggGGoooooooooooo..', '........olgyyggGGollllllllllgo.', '........olggggGGGoGGGGGGGGGGGo.', '.......oogggGGGGGoooooooooooo..', '..ooooooooooooooooooooo........', '.olllllllllllllllgggggGoo......',
      'olgggggggggggggggggggGGrro.....', 'oGGGGGGGGGGGGGGGGGGGGGGGGo.....', 'okokokokokokokokokokokokoo.....', 'kossokossokossokossokossok.....', 'oosskosskosskosskosskossko.....', 'kossokossokossokossokossok.....', '.okokokokokokokokokokokoko.....',
    ],
    b: [
      '..........oooooo...............', '.........olllggGo..............', '........olgggggGGoooooooooooo..', '........olgyyggGGollllllllllgo.', '........olggggGGGoGGGGGGGGGGGo.', '.......oogggGGGGGoooooooooooo..', '..ooooooooooooooooooooo........', '.olllllllllllllllgggggGoo......',
      'olgggggggggggggggggggGGrro.....', 'oGGGGGGGGGGGGGGGGGGGGGGGGo.....', 'kokokokokokokokokokokokoko.....', 'oossoossoossoossoossoossoo.....', 'kosskosskosskosskosskossko.....', 'oossoossoossoossoossoossoo.....', '.kokokokokokokokokokokokok.....',
    ],
  }, 12),
  lgjet: art({ s: '#c4ccda', S: '#7d879b', r: '#ff5a4a', f: '#ffb02a', w: '#fff6c8' }, {
    a: ['.oo.oo.', 'orroRRo'.replace(/R/g, 'r'), 'ossoSSo', 'ossoSSo', 'ossoSSo', 'ossoSSo', 'oSSoSSo', '.oo.oo.', '.ww.ww.', '.fw.wf.', '.ff.ff.', '..f..f.', '.....f.'],
    b: ['.oo.oo.', 'orrorro', 'ossoSSo', 'ossoSSo', 'ossoSSo', 'ossoSSo', 'oSSoSSo', '.oo.oo.', '.ww.ww.', '.wf.fw.', '.f...f.', '.f...f.', '.......'],
  }),
  lgrocket: art({ w: '#f4f6fa', s: '#8a93a5', S: '#aab2c2', r: '#ff5a4a', R: '#b8302a', f: '#ff9f2a', y: '#fff0a0' }, {
    a: ['oo..................', 'orroo...............', '.orrrooooooooooo....', '..owwwwwwwwwwwrroo..', 'ffowwwswwwswwwrrrroo', 'yfowwwswwwswwwrrrrro', 'ffoSSSSSSSSSSSRRRoo.', '..oSSoooooooooooo...', '.orrro..............', 'orroo...............', 'ooo.................'],
    b: ['oo..................', 'orroo...............', '.orrrooooooooooo....', '..owwwwwwwwwwwrroo..', 'ffowwwswwwswwwrrrroo', 'ffowwwswwwswwwrrrrro', 'ffoSSSSSSSSSSSRRRoo.', '..oSSoooooooooooo...', '.orrro..............', 'orroo...............', 'ooo.................'],
  }),
  lgwings: art({ w: '#ffffff', y: '#ffe9a8' }, {
    a: ['.ooo.................ooo.', 'owwwoo.............oowwwo', 'owwwwwoo.........oowwwwwo', '.owwwwwwoo.....oowwwwwwo.', '.owyywwwwwo...owwwwwyywo.', '..owwwwwwwwo.owwwwwwwwo..', '..oyywwwwwwyoywwwwwwyyo..', '...owwwwwwyyoyywwwwwwo...', '....oyywwyyo.oyywwyyo....', '.....oowyyo...oyywoo.....', '.......ooo.....ooo.......'],
    b: ['.........................', '.........................', '....ooo...........ooo....', '..oowwwoo.......oowwwoo..', '.owwwwwwwoo...oowwwwwwwo.', 'owwwwwwwwwwo.owwwwwwwwwwo', 'owyywwwwwwwyoywwwwwwwyywo', '.oowwyywwwyyoyywwwyywwoo.', '...oowwwyyyo.oyyywwwoo...', '.....oooooo...oooooo.....', '.........................'],
  }),
  lgbike: art({ r: '#e0434a', R: '#9a2430', k: '#30343e', s: '#c4ccda', y: '#fff0a0' }, {
    a: [
      '................ooo.......', '...............osso.......', '..oooo........oso.........', '.okkkkooo..ooorroo........', '..ookkkkkoorrrrrryyo......', '....oorrrrrrrrrrroo.......', '..ooooRRrRssRrrooooo......', '.okkkkoRRossoRokkkkko.....', 'okksskkosssssookssskko....', 'okskkskoossssokskkksko....', 'okskkskkkkkkkokskkksko....', 'okksskko.....okkssskko....', '.okkkko.......okkkkko.....', '..oooo.........ooooo......',
    ],
    b: [
      '................ooo.......', '...............osso.......', '..oooo........oso.........', '.okkkkooo..ooorroo........', '..ookkkkkoorrrrrryyo......', '....oorrrrrrrrrrroo.......', '..ooooRRrRssRrrooooo......', '.okkkkoRRossoRokkkkko.....', 'okskkskosssssokskkksko....', 'okkssskoossssokkssskko....', 'okkssskkkkkkkokkssskko....', 'okskksko.....okskkksko....', '.okkkko.......okkkkko.....', '..oooo.........ooooo......',
    ],
  }, 10),
  lgcart: art({ b: '#a9713f', B: '#734726', s: '#aab2c2', S: '#5f687c', y: '#ffd447', g: '#7fe3ff' }, {
    a: ['...oyo..ogo..oyo....', 'oooyyyoogggooyyyooo.', 'osssssssssssssssssso', '.obbbbbbbbbbbbbbbbo.', '.obBBbbBBbbBBbbBBbo.', '..obbbbbbbbbbbbbbo..', '..osssssssssssssso..', '...oBBBBBBBBBBBBo...', '...oosSooooooosSoo..', '...osSSso...osSSso..', '....osso.....osso...', '.....oo.......oo....'],
  }),
  lgheli: art({ g: '#6f86a8', G: '#475a78', w: '#d8f4ff', s: '#c4ccda', r: '#ff5a4a' }, {
    a: ['sssssssssssssssssssssss....', '...........oso.............', '.r......oooooooooo.........', '.oo...oogggggggwwwoo.......', 'oGGooooggggggggwwwwwo......', 'oGGGGGGGGgggrggwwwwwwo.....', '.ooooooGGGGGgggggwwwgo.....', '.......oGGGGGGGGGGGGo......', '........oooooooooooo.......', '.........o......o..........', '.......ooooooooooooo.......'],
    b: ['......sssssssssss..........', '...........oso.............', '.......oooooooooo..........', 'roo...oogggggggwwwoo.......', 'oGGooooggggggggwwwwwo......', 'oGGGGGGGGgggrggwwwwwwo.....', '.ooooooGGGGGgggggwwwgo.....', '.......oGGGGGGGGGGGGo......', '........oooooooooooo.......', '.........o......o..........', '.......ooooooooooooo.......'],
  }, 13),
  lgbroom: art({ b: '#b07a48', B: '#7a4e2c', y: '#ffd98a', Y: '#d09a40', r: '#e0434a' }, {
    a: ['.oooo....................', 'oyyyyoo..................', 'oYyyyyyroooooooooooooooo.', 'oyyYyyyrobbbbbbbbbbbbbbbo', 'oYyyyyyroBBBBBBBBBBBBBBo.', 'oyyyyoo.oooooooooooooo...', '.oooo....................'],
  }, 15),
  lgcarpet: art({ r: '#c8385a', R: '#8a2244', y: '#ffd447', b: '#4a7fd8' }, {
    a: ['..............ooooo......', '.oooo.......oorrrrroo....', 'yorrrooo..oorryyrrrrroooy', 'y.oorrrroorrybbyrrryrrroy', '...oorrrrrrrryyrrrybyrro.', '.....oorrrrrrrrrrrryrro..', '.......oRRRRRRRRRRRRoo...', '........oooooooooooo.....'],
    b: ['....ooooo................', '..oorrrrroo........oooo..', 'yorrryyrrrroo....oorrrroy', 'yorrybbyrrrrroooorrrrrooy', '..orryyrrryrrrrrrrrroo...', '...orrrrrybyrrrrrroo.....', '....oRRRRRyRRRRRoo.......', '.....oooooooooooo........'],
  }),
  lgdragon: art({ g: '#6fb8e8', G: '#3f78b8', l: '#c8f0ff', w: '#ffffff', y: '#ffe08a', r: '#ff5a6a' }, {
    a: [
      '....oo...............yy.yy....', '...oGGoo..............oooy....', '...oGgGGoo..........oogggooo..', '....oGgggGoo.......ogggwoggglo', '....oGGggggGo.....olgggggggllo', '.....oGgggggGo...olggggooorro.', 'oo....oGGgggGoooolgggGo..ooo..', 'oGo....oGGgggggggggGGo........',
      'oGGooooolggggggggggGo.........', '.oGGGggggggggggggGGo..........', '..ooGGGGllllllGGGoo...........', '....oooollllllooo.............', '......oGooooooGo..............', '......ooo....ooo..............',
    ],
    b: [
      '.....................yy.yy....', '......................oooy....', '....................oogggooo..', '...................ogggwoggglo', '..................olgggggggllo', '.................olggggooorro.', 'oo....ooooooooooolgggGo..ooo..', 'oGo...oGgggggggggggGGo........',
      'oGGoooogggggggggggGGo.........', '.oGGGgGgggggGggggGGo..........', '..ooGGGggggGolGGGoo...........', '....oGGgggGollooo.............', '...oGGggGGoooooGo.............', '..oGGGooo....oooo.............', '..oooo........................',
    ],
  }, 13),
};

/** 그림 이름 → { w, h, pal, frames } (없으면 null) */
export const skillArt = (name) => SKILL_ART[name] || null;
