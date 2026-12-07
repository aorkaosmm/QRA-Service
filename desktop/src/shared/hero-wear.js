// 장착 모습 (직접 그린 오리지널 도트): 투구 · 갑옷 · 망토마다 용사 그림 위에 겹쳐 그리는 모양.
// 투구는 얼굴이 보이는 모자류(open: 머리카락은 갈색 그대로, 앞머리 · 뒷머리가 모자 밑으로 보인다)와 얼굴 전체를 덮는 풀 헬멧이 섞여 있고,
// 갑옷은 어깨 · 몸통 · 다리를, 망토는 등 뒤를 바꾼다.
// 모양 10종(분류마다) × 장식 단계(재질 1 이상 = 장식, 3 = 큰 장식)로 아이템마다 다르게 보이고, 색은 아이템 그림 색(item-art.js wornColors)을 쓴다.
//
// 좌표는 용사 프레임(16×16) 기준. 위로 6칸(y = -6 ~ -1), 좌우로 4칸(x = -4 ~ -1, 16 ~ 19)까지 넘칠 수 있어서
// 작업 격자는 24×22 (x 0 = 프레임 x -4, y 0 = 프레임 y -6).
//
// 글자 (용사 팔레트 칸):
//   투구: h 기본 · H 그늘 · j 밝은 면 · I 장식 · J 장식 밝은 면 · K 장식 그늘 · i 보석 · t 눈빛 · v 어두운 틈 · n N 뼈(뿔)
//   모자 밑 머리카락: m 기본 · M 그늘 · u 밝은 면 (용사 그림의 h H j 를 바꿔 둔 것 — 투구 색이 칠해지지 않는다)
//   갑옷: a 기본 · A 그늘 · q 밝은 면 · y 장식 · z 장식 밝은 면 · Z 장식 그늘 · d D p 받침 재질(가죽 · 천) · g 보석
//   망토: c 기본 · C 그늘 · k 외곽선 · E 장식 · F 장식 밝은 면 · x 빛 · n N 털
//   공통: o 외곽선 · w 흰 반짝임

export const WEAR_MX = 4;
export const WEAR_MY = 6;
export const WEAR_W = 16 + WEAR_MX * 2;
export const WEAR_H = 16 + WEAR_MY;

/** 문자열 모양 → { top, left, rows } (left = 첫 칸의 프레임 x) */
const shape = (top, left, text) => ({ top, left, rows: text.trim().split('\n').map((r) => r.trim()) });

/* ── 투구 10종 (오른쪽을 보는 옆모습) ─────────────────────────────── */
// 얼굴이 보이는 모자 7종(open: 0 가죽 모자 · 1 두건 · 2 철모 · 3 사슬 코이프 · 5 뿔 투구 · 6 서클릿 · 9 왕관)
// + 얼굴을 다 덮는 투구 3종(4 바이저 투구 · 7 그레이트 헬름 · 8 가면).
// 각 모양: base(항상) · orn(장식 단계 1 이상) · grand(3단계 · 특별 장비) · blinkEyes(눈 깜빡일 때 t → v)
// 모자 모양은 머리 전체 그림에서 바탕 머리와 다른 칸만 적은 것 ('.' = 바탕 그대로, '_' = 지움)

/** 투구 아래 목가리개 (프레임 y 10) — 갑옷을 입으면 갑옷 어깨선이 덮는다 */
const HELM_NECK = shape(10, 4, `
  .oHHHHHHo.
`);

export const HELM_WORN = [
  // 0 가죽 모자: 둥근 가죽 모자 + 바느질 줄 + 살짝 넓은 접힌 챙 — 앞머리 · 뒷머리 · 얼굴이 보인다 (장식: 챙 앞 금속 배지, 큰 장식: 뒤에 꽂은 깃털)
  {
    open: true,
    base: shape(0, 1, `
      .....ooooo.....
      ...oojjjjjoo...
      ..ojjhhHhhhho..
      .ojhhhhHhhhhHo.
      ojjjjjjjjjjjjHo
    `),
    orn: shape(4, 11, `
      IiI
    `),
    grand: shape(-3, -1, `
      .oo..
      oiio.
      oiIo.
      .oiIo
      ..ooI
    `),
  },
  // 1 두건: 뒤로 뾰족한 끝 + 얼굴을 둘러싼 두건 테 + 목 뒤로 늘어진 자락 — 앞머리 · 얼굴이 보인다 (장식: 금테, 큰 장식: 끝 · 목 보석)
  {
    open: true,
    base: shape(-3, -2, `
      oo..............
      ojo.............
      .ojooooooo......
      .ohjjjjjjjoo....
      ..ohhhhhhhhh.o..
      ..oHhhhhhhhhhh..
      ..oHhhhhhhhhhhh.
      ..oHHhhhjjjjjjjh
      ..oHHhhhj.......
      ..oHHhhhj.......
      ..oHHhhhj.......
      ..oHHhhhj.......
      ...oHhhhj.......
      ...oHHhho.......
      ....ooo.........
    `),
    orn: shape(4, 6, `
      IIIIIII
      I......
      I......
      I......
      I......
      I......
    `),
    grand: shape(-2, -1, `
      i.......
      ........
      ........
      ........
      ........
      ........
      ........
      ........
      ........
      ........
      ........
      ........
      .......i
    `),
  },
  // 2 철모: 둥근 머리 + 아주 넓은 챙 — 챙 아래로 앞머리 · 얼굴 (장식: 머리 띠, 큰 장식: 꼭대기 보석 장식)
  {
    open: true,
    base: shape(-1, -2, `
      ........ooooo.......
      ......oojjjjhoo.....
      .....ojjhhhhhhho....
      ....ojhhhhhhhhhHo...
      ....ohhhhhhhhhhHo...
      ojjjjjjjjjjjjjjhhhho
      .ooo.............oo.
    `),
    orn: shape(3, 3, `
      JIIIIIIIIIK
    `),
    grand: shape(-3, 7, `
      .o.
      oio
      .i.
    `),
  },
  // 3 사슬 코이프: 머리 · 이마 · 턱을 감싼 사슬(바둑판 무늬) + 매끈한 얼굴 구멍 테 — 눈 · 볼이 보인다 (장식: 이마 금테, 큰 장식: 이마 보석)
  {
    open: true,
    base: shape(0, 1, `
      .....ooooo....
      ...ooHjHhHoo..
      ..ojHjHhHhHho.
      .ojHjHjHhHhHho
      ohHhHhHhHhHhH.
      oHhHhHHHHHHHH.
      ohHhHH........
      oHhHhH........
      ohHhHH........
      .ohHhH........
      .oHhHhHHHHHH..
    `),
    orn: shape(5, 2, `
      JIIIIIIIIIIK
    `),
    grand: shape(5, 12, `
      i
    `),
  },
  // 4 바이저 투구: 뒤가 솟은 둥근 머리 + 앞으로 튀어나온 뾰족한 가리개 + 눈 틈 · 숨구멍
  {
    base: shape(-2, -2, `
      .........ooo........
      .......oojjjoo......
      ......ojjhhhhjoo....
      .....ojhhhhhhhhjo...
      .....oHhhhhhhhhhho..
      .....oHhhhhhvvvvvvo.
      .....oHhhhhojjjjjjjo
      .....oHhhhhohhhhhhho
      .....oHhhhhohvhvhhho
      .....oHHhhhoHHhhhho.
      .....oHHhhhooHHHHo..
      ......oHHHHHHHHHo...
    `),
    orn: shape(3, 4, `
      IIIIII
    `),
    grand: shape(-6, 0, `
      ......ooo...
      ....ooiiio..
      ...oiiiio...
      ..oiiioo....
      ..oio.......
    `),
  },
  // 5 뿔 투구: 둥근 투구 + 양옆에서 솟아 휜 굵은 뿔 + 이마 띠 — 얼굴 · 뒷머리가 보인다 (장식: 금 이마 띠, 큰 장식: 꼭대기 가시 · 띠 보석)
  {
    open: true,
    base: shape(-5, -1, `
      .o..............o.
      ono............ono
      onNo..........oNno
      .onNo........oNno.
      .onNNoooooooNNno..
      ..oNNNjjjjjNNNo...
      ...oNhhhhhhhNo....
      ...oHhhhhhhhhhho..
      ...oHhhhhhhhhhho..
      ....Hhhhhhhhhhh...
      ..oHHHHHHHHHHHHHo.
    `),
    orn: shape(5, 2, `
      JIIIIIIIIIIIK
    `),
    grand: shape(-3, 7, `
      .o....
      oio...
      .i....
      ......
      ......
      ......
      ......
      ......
      .....i
    `),
  },
  // 6 서클릿: 머리카락 위를 두른 가는 쇠 띠 + 이마에 늘어뜨린 보석 — 머리카락이 다 보인다 (장식: 작은 뾰족 장식 셋, 큰 장식: 날개 모양 보석 받침)
  {
    open: true,
    base: shape(4, 3, `
      jjjjjhhhhhH
      ........i..
    `),
    orn: shape(3, 9, `
      I.I.Io
    `),
    grand: shape(3, 10, `
      .J.
      JiJ
    `),
  },
  // 7 그레이트 헬름: 위가 평평한 통 투구 + 열십자 눈 틈 + 숨구멍
  {
    base: shape(-1, -2, `
      .....oooooooooo.....
      ....ojjjjjjjjjjo....
      ....oHhhhhhhhhhho...
      ....oHhhhhhhhIhho...
      ....oHhhhhhhhIhho...
      ....oHhhhvvvvvvvo...
      ....oHhhhhhhhIhho...
      ....oHhhhhhhhIhvo...
      ....oHhhhhhhhIhho...
      ....oHHhhhhhhIhvo...
      .....oHHHHHHHHHo....
    `),
    orn: shape(0, -2, `
      .....JJJJJJJJJJ.....
    `),
    grand: shape(-4, 3, `
      ..o..o..
      .oIooIo.
      oJIIIIIo
    `),
  },
  // 8 가면: 빛나는 눈 · 짙은 눈썹 · 송곳니가 있는 사나운 가면 + 가면 뒤를 감싼 두건
  {
    base: shape(-1, -2, `
      .......ooooo........
      .....ooHHHHHoo......
      ....oHHHHHHoooo.....
      ...oHHHHHHojjjjo....
      ...oHHHHHojhhhhjo...
      ...oHHHHHoKKhKKhjo..
      ...oHHHHHohvthvtho..
      ...oHHHHHohhhjhhho..
      ...oHHHHHohwhhwhho..
      ....oHHHHHohhhhho...
      .....oHHHHHooooo....
    `),
    orn: shape(2, 8, `
      .IIII
      I....
    `),
    grand: shape(-3, 7, `
      .o..o.
      oio.oo
      oiooio
    `),
    blinkEyes: true,
  },
  // 9 왕관: 머리 위에 얹은 왕관(뾰족한 끝 셋 · 띠) — 머리카락 · 얼굴이 다 보인다 (장식: 띠 보석, 큰 장식: 꼭대기 구슬)
  {
    open: true,
    base: shape(-2, 3, `
      .o..o..o..
      ojoojooho.
      ojjojhohho
      ojhhhhhhho
      oHHHHHHHH.
    `),
    orn: shape(2, 5, `
      i..i..i
    `),
    grand: shape(-4, 6, `
      .o.
      oio
    `),
  },
];

/* ── 갑옷 10종 (어깨 · 몸통 · 다리) ─────────────────────────────── */
// 프레임 y 10 ~ 15 (어깨는 y 10 까지 솟을 수 있다). legs = 서 있을 때 y 14 · 15, apart = 걸을 때 y 14 · 15
// 손(12, 12)은 무기 손잡이 자리라서 늘 칠해 둔다 (맨손 s 또는 장갑)

export const ARMOR_WORN = [
  // 0 누빈 옷: 두툼하게 누빈 어깨 + 가로 누빔 줄 + 허벅지를 덮는 옷자락
  {
    front: shape(10, 0, `
      ...oqqqqqqqqqo..
    `),
    body: shape(11, 0, `
      ....oaaaaaaaAo..
      ....oAAAAAAAso..
      ....oaaaaaaaAo..
    `),
    legs: shape(14, 0, `
      ....oAAAAAAAAo..
      .....offooffo...
    `),
    apart: shape(14, 0, `
      ...oAAAAAAAAAo..
      ....offo..offo..
    `),
  },
  // 1 가죽 갑옷: 박음질한 가죽 어깨 덧대기 + 비스듬한 가죽 끈 · 버클 + 가죽 장갑 · 긴 장화
  {
    front: shape(10, 0, `
      ...oAqqaaaaqqAo.
    `),
    body: shape(11, 0, `
      .....oqaaazAo...
      .....oaazzaADo..
      .....ozddzddo...
    `),
    legs: shape(14, 0, `
      .....olloollo...
      .....oDDooDDo...
    `),
    apart: shape(14, 0, `
      ....ollo..ollo..
      ....oDDo..oDDo..
    `),
  },
  // 2 사슬 갑옷: 어깨를 덮는 사슬 망토 + 고리 무늬 + 허벅지까지 오는 사슬 자락 + 가죽 띠
  {
    front: shape(10, 0, `
      ...oaAaAaAaAaAo.
    `),
    body: shape(11, 0, `
      ....oAaAaAaAAo..
      ....oaAaAaAaso..
      .....oddddzdo...
    `),
    legs: shape(14, 0, `
      ....oaAaAaAaAo..
      .....offooffo...
    `),
    apart: shape(14, 0, `
      ...oaAaAaAaAaAo.
      ....offo..offo..
    `),
  },
  // 3 비늘 갑옷: 비늘 어깨 + 겹친 비늘(밝은 윗면 · 그늘 줄) + 가죽 술 자락
  {
    front: shape(10, 0, `
      ...oqaqaqaqaqao.
    `),
    body: shape(11, 0, `
      ....oAAAAAAAAo..
      ....oaqaqaqaso..
      ....oAAAAAAAAo..
    `),
    legs: shape(14, 0, `
      ....odDdDdDdDo..
      .....offooffo...
    `),
    apart: shape(14, 0, `
      ...odDdDdDdDdDo.
      ....offo..offo..
    `),
  },
  // 4 브리간딘: 쇠 어깨 덮개 둘 + 천 깃 + 천 위에 박힌 금 징
  {
    front: shape(10, 0, `
      ...oppdoaaaoppdo
      ...oDDDo...oDDo.
    `),
    body: shape(11, 0, `
      .....oayayaAo...
      .....oyayayAso..
      .....oayayaAo...
    `),
    legs: shape(14, 0, `
      .....olloollo...
      .....offooffo...
    `),
    apart: shape(14, 0, `
      ....ollo..ollo..
      ....offo..offo..
    `),
  },
  // 5 수도사 로브: 목에 두른 두꺼운 두건 자락 + 발까지 오는 로브 + 밧줄 띠 · 늘어진 매듭 + 넓은 소매
  {
    front: shape(10, 0, `
      ..oqqqqqqqqqqo..
      ...oAAAAAAAAo...
    `),
    body: shape(11, 0, `
      ....oaaaaaaaAo..
      ....oaaaaaaAso..
      ....oyyyyyyyAAo.
    `),
    legs: shape(14, 0, `
      ....oaaaayaAAo..
      ...oaaaaayAAAAo.
    `),
    apart: shape(14, 0, `
      ...oaaaaayAAAo..
      ..oaaaaaayAAAAAo
    `),
  },
  // 6 반판금: 둥근 어깨판 둘 + 쇠 목가리개 + 가슴판 + 금테 허리 + 주름진 천 치마
  {
    front: shape(10, 0, `
      ...oqqAoAAoqqAo.
      ...oaAAo...oaAo.
    `),
    body: shape(11, 0, `
      .....oqqaaAAo...
      .....oqaaaAAso..
      .....ozzzzzzo...
    `),
    legs: shape(14, 0, `
      ....odDddDddDo..
      .....offooffo...
    `),
    apart: shape(14, 0, `
      ...odDddDddDdDo.
      ....offo..offo..
    `),
  },
  // 7 판금: 두 겹 판으로 된 큰 어깨판 둘 + 가슴 능선 + 허리 판 + 다리 판 · 쇠 장화 + 쇠 장갑
  {
    front: shape(9, 0, `
      ..oooo....oooo..
      .oqqqAoAAoqqqAo.
      .oAAAAo...oAAAo.
      .oqaAAo...oqAo..
      ..oooo..........
    `),
    body: shape(11, 0, `
      .....oqqaAAAo...
      .....oqqaAAAAo..
      ....ozzzzzzzzo..
    `),
    legs: shape(14, 0, `
      .....oqAooqAo...
      ....oAAAooAAAo..
    `),
    apart: shape(14, 0, `
      ....oqAo..oqAo..
      ...oAAAo.oAAAo..
    `),
  },
  // 8 마법사 로브: 머리 뒤로 솟은 높은 깃 + 금테 깃 + 가운데 금테 + 가슴 룬 보석 + 발까지 퍼지는 로브
  {
    back: shape(4, 0, `
      .oo.............
      oqao............
      oqaao...........
      oqaaao..........
      oqaaao..........
      .oqaao..........
    `),
    front: shape(10, 0, `
      ...ozzzzzzzzo...
    `),
    body: shape(11, 0, `
      .....oqaazaAo...
      .....oaazgaAso..
      .....oaazaaAo...
    `),
    legs: shape(14, 0, `
      ....oaaazaaAAo..
      ...oaaaazaaAAAo.
    `),
    apart: shape(14, 0, `
      ...oaaaazaaAAo..
      ..oaaaaazaaAAAAo
    `),
  },
  // 9 용비늘 갑옷: 뼈 가시가 돋은 어깨판 둘 + 짙은 비늘 + 가슴 보석 + 발톱 장화
  {
    front: shape(7, 0, `
      ..o.o.....o.o...
      .onono...onono..
      .onNoNo.onNoNo..
      .ozzzZoAozzzZo..
      .ozZZZo.ozZZZo..
      ..oooo...ooo....
    `),
    body: shape(11, 0, `
      ......oaAaAo....
      .....oAgAaAAso..
      .....oaAaAaAo...
    `),
    legs: shape(14, 0, `
      .....oaAooaAo...
      ....onNnoonNno..
    `),
    apart: shape(14, 0, `
      ....oaAo..oaAo..
      ...onNno.onNno..
    `),
  },
];

/* ── 망토 10종 (등 뒤, 몸과 무기 뒤에 그린다) ─────────────────────────────── */
// 프레임 x -3 ~ 5, y 9 ~ 16. 빈칸에만 칠한다

export const CAPE_WORN = [
  // 0 여행자 망토: 짧은 망토 + 목에 접힌 두건
  shape(9, -3, `
    .....kkk.
    ....kCCck
    ...kcccck
    ..kccccck
    ..kcCcccc
    ..kcCcccc
    ...kkkkk.
  `),
  // 1 사냥꾼 외투: 털 깃 + 가죽 덧댐 끝단
  shape(9, -3, `
    ....knnnk
    ...knNnnk
    ..kcccccc
    ..kcCcccc
    ..kcCcccc
    ..kcCcccc
    ..kEEEEEk
    ...kkkkk.
  `),
  // 2 비단 망토: 길고 윤기 나는 천 + 물결 끝단
  shape(9, -3, `
    .....kkk.
    ....kFEck
    ...kcFccc
    ..kccFccc
    ..kcCcFcc
    .kccCccFc
    .kcCcCccc
    .kk.kk.kk
  `),
  // 3 깃털 망토: 깃털 무늬 + 들쭉날쭉한 깃털 끝단
  shape(9, -3, `
    .....kkk.
    ....kcCck
    ...kcCcCc
    ..kcCcCcc
    ..kCcCcCc
    .kcCkcCkc
    .kCk.kCk.
    ..k...k..
  `),
  // 4 기사 망토: 긴 망토 + 등의 방패 문장 + 금 걸쇠
  shape(9, -3, `
    .....kEk.
    ....kcEck
    ...kcccck
    ..kcEEEcc
    ..kcEFEcc
    ..kccEccc
    ..kcCcccc
    ..kkkkkkk
  `),
  // 5 그림자 망토: 어두운 천 + 너덜너덜한 끝단 + 옅은 빛 자국
  shape(9, -3, `
    .....kkk.
    ....kcCck
    ...kcCccc
    ..kcCxccc
    ..kcCcccc
    .kcCcccxc
    .kck.kcck
    .k....kk.
  `),
  // 6 마법사 망토: 머리 뒤로 솟은 깃 + 별 무늬 + 금테 끝단
  shape(6, -3, `
    ...kk....
    ..kcck...
    ..kccck..
    ...kcccck
    ...kcxcck
    ..kccccck
    ..kcCcxcc
    ..kcCcccc
    ..kxcCccc
    ..kEEEEEk
    ...kkkkk.
  `),
  // 7 성기사 망토: 금테 + 등의 금 십자
  shape(9, -3, `
    .....kkk.
    ....kEcck
    ...kEcEcc
    ..kEcEEEc
    ..kEccEcc
    ..kEccEcc
    ..kEEEEEE
    ...kkkkkk
  `),
  // 8 왕실 망토: 흰 담비털 깃 · 끝단(검은 점) + 보석 걸쇠
  shape(9, -3, `
    ...knnnnk
    ..knnonnn
    ..kccccgc
    ..kcCcccc
    ..kcCcccc
    ..knnnonn
    ..knonnnn
    ...kkkkkk
  `),
  // 9 날개 망토: 등에서 펼쳐진 깃털 날개
  shape(7, -4, `
    .kk........
    kcck.......
    kccckk.....
    .kcccckk...
    .kCcccccck.
    ..kCccccck.
    ..kCkCcccc.
    ...kCkCkcc.
    ....k.k.kk.
  `),
];

/* ── 겹쳐 그리기 ─────────────────────────────── */

const blankTall = () => Array.from({ length: WEAR_H }, () => Array(WEAR_W).fill('.'));

/** 16×16 프레임 → 작업 격자 */
export function toTall(rows) {
  const g = blankTall();
  rows.forEach((r, y) => [...r].forEach((ch, x) => { g[y + WEAR_MY][x + WEAR_MX] = ch; }));
  return g;
}

/** 모양을 격자에 칠한다. '.' 은 그대로, '_' 은 지운다. only = 빈칸에만 칠할지, keep(지금 글자, 프레임 y) = 그 칸은 그대로 둘지 */
export function stamp(g, s, { only = false, map = null, keep = null } = {}) {
  if (!s) return g;
  s.rows.forEach((r, i) => {
    const y = s.top + i + WEAR_MY;
    if (y < 0 || y >= WEAR_H) return;
    [...r].forEach((ch, j) => {
      if (ch === '.') return;
      const x = s.left + j + WEAR_MX;
      if (x < 0 || x >= WEAR_W) return;
      if (keep && keep(g[y][x], s.top + i)) return;
      if (ch === '_') { g[y][x] = '.'; return; }
      if (only && g[y][x] !== '.') return;
      g[y][x] = map && map[ch] ? map[ch] : ch;
    });
  });
  return g;
}

/** 얼굴 칸 (피부 · 눈 · 볼): 갑옷의 높은 어깨판이 얼굴을 덮지 않게 (모자 · 맨머리일 때 턱 위 y 9 까지) */
const FACE = new Set(['s', 'S', 'e', 'r']);
const keepFace = (cur, fy) => fy <= 9 && FACE.has(cur);

/** 프레임 칸 지우기 */
function clearCells(g, test) {
  for (let y = 0; y < WEAR_H; y++) for (let x = 0; x < WEAR_W; x++) if (test(x - WEAR_MX, y - WEAR_MY, g[y][x])) g[y][x] = '.';
}

/** 모자 밑으로 보이는 머리카락 글자 (투구 색 h H j 대신 머리 색 그대로) */
const HAIR_KEEP = { h: 'm', H: 'M', j: 'u' };

/**
 * 작업 격자에 투구 · 갑옷을 입힌다 (망토는 자세를 바꾼 뒤 composeHero 가 뒤에 그린다).
 * look = { helmet: { arch, orn, grand }, armor: { arch, orn, grand } }, walking = 다리를 벌린 프레임
 */
export function dressTall(g, look, { walking = false, blink = false } = {}) {
  const A = look.armor ? ARMOR_WORN[look.armor.arch] : null;
  const Hm = look.helmet ? HELM_WORN[look.helmet.arch] : null;
  if (Hm && Hm.open) {
    // 얼굴이 보이는 모자: 머리카락은 머리 색 그대로 두고(모자 밑 앞머리 · 뒷머리), 얼굴 · 턱은 손대지 않는다
    for (let Y = 0; Y <= WEAR_MY + 10; Y++) for (let X = 0; X < WEAR_W; X++) { const k = HAIR_KEEP[g[Y][X]]; if (k) g[Y][X] = k; }
  } else if (Hm) {
    // 얼굴을 덮는 투구: 머리를 먼저 지운다 (y 0 ~ 9 전체 + 턱 줄 y 10 의 x 4 ~ 13, 등 뒤 망토 칸은 둔다)
    clearCells(g, (x, y, ch) => (y <= 9 && x >= 0 && x <= 15 && 'kcC'.indexOf(ch) < 0) || (y === 10 && x >= 4 && x <= 13));
  }
  if (A) {
    stamp(g, A.body);
    stamp(g, walking ? A.apart : A.legs);
    // 뒤 어깨 · 높은 깃: 머리(y 10 이하) 뒤로만
    if (A.back) stampBehind(g, A.back);
  }
  if (Hm) {
    const map = blink && Hm.blinkEyes ? { t: 'v' } : null;
    // 투구 아래 목 (갑옷이 있으면 갑옷 어깨선이 덮는다). 모자는 턱 · 목이 그대로
    if (!Hm.open) stamp(g, HELM_NECK);
    stamp(g, Hm.base, { map });
    if (look.helmet.orn) stamp(g, Hm.orn, { map });
    if (look.helmet.grand) stamp(g, Hm.grand, { map });
  }
  // 앞 어깨 · 깃: 투구 아래 끝 위로 (얼굴이 보이면 얼굴 앞으로는 안 올라온다)
  if (A && A.front) stamp(g, A.front, { keep: keepFace });
  return g;
}

/** 머리 뒤에 그리기: 프레임 y 10 이하는 빈칸 · 망토 칸에만, 그 아래는 그대로 덮는다 */
function stampBehind(g, s) {
  s.rows.forEach((r, i) => {
    const fy = s.top + i;
    const y = fy + WEAR_MY;
    if (y < 0 || y >= WEAR_H) return;
    [...r].forEach((ch, j) => {
      if (ch === '.') return;
      const x = s.left + j + WEAR_MX;
      if (x < 0 || x >= WEAR_W) return;
      const cur = g[y][x];
      if (fy <= 10 && cur !== '.' && 'kcC'.indexOf(cur) < 0) return;
      g[y][x] = ch;
    });
  });
}

/** 숨쉬기 (sprites.js breathe 와 같은 규칙, 위로 넘친 칸까지): 프레임 y 10 이하가 한 칸 내려온다 */
export function breatheTall(g) {
  const out = [];
  for (let Y = 0; Y < WEAR_H; Y++) {
    const y = Y - WEAR_MY;
    out.push(Y === 0 ? Array(WEAR_W).fill('.') : y <= 11 ? [...g[Y - 1]] : [...g[Y]]);
  }
  return out;
}

/** 걸음에 들썩임 (sprites.js bobUp 과 같은 규칙): 프레임 y 12 이하가 한 칸 올라가고 y 12 는 두 번 */
export function bobUpTall(g) {
  const out = [];
  for (let Y = 0; Y < WEAR_H; Y++) {
    const y = Y - WEAR_MY;
    out.push(y <= 11 ? [...g[Y + 1]] : [...g[Y]]);
  }
  return out;
}

/** 망토를 캔버스(문자 배열)의 빈칸에 칠한다. (cx, cy) = 프레임 (0, 0) 이 놓인 캔버스 칸 */
export function stampCape(canvas, s, cx, cy) {
  const H = canvas.length;
  const W = canvas[0].length;
  s.rows.forEach((r, i) => {
    [...r].forEach((ch, j) => {
      if (ch === '.') return;
      const x = cx + s.left + j;
      const y = cy + s.top + i;
      if (x < 0 || y < 0 || x >= W || y >= H) return;
      if (canvas[y][x] === '.') canvas[y][x] = ch;
    });
  });
}

