// 달력 꾸미기: 게임 재화(골드 · 보석)를 「달력조각」으로 아주 천천히 바꾸고(하루 한도),
// 조각으로 달력 테마 · 글꼴 · 글색 · 싸인펜 강도 · 싸인펜 색을 사서 달력 · 오늘 화면을 꾸민다.
// 엔진(engine.js 의 deco/*), 패널 상점(꾸미기), 달력 · 오늘 화면, 안드로이드 임무 위젯이 같은 표를 쓴다.
import { GEM_ORDER } from './constants.js';

export const PIECE_LABEL = '달력조각';

/**
 * 교환: 날마다 다시 채워지는 하루 한도가 있어서 조각은 아주 천천히 모인다.
 * gold: 골드 → 조각 1개, gems: 6색 보석을 each 개씩 → 조각 1개
 */
export const DECO_EXCHANGE = {
  gold: { key: 'gold', label: '골드', gold: 2500, perDay: 1 },
  gems: { key: 'gems', label: '6색 보석 조각', each: 5, perDay: 1 },
};
/** 골드 · 보석 교환을 합친 하루 한도 (둘 중 하나만) */
export const DECO_EXCHANGE_PER_DAY = 1;
/** 퍼펙트 데이(그날 일일임무 모두 완료)마다 받는 조각 */
export const PERFECT_DAY_PIECES = 1;

/** 꾸미기 분류 (use 의 칸 이름 = key) */
export const DECO_CATS = [
  { key: 'theme', label: '달력 테마', short: '테마' },
  { key: 'font', label: '글꼴', short: '글꼴' },
  { key: 'text', label: '글색', short: '글색' },
  { key: 'marker', label: '싸인펜 강도', short: '싸인펜' },
  { key: 'markerColor', label: '싸인펜 색', short: '펜 색' },
  { key: 'click', label: '달력 터치 효과', short: '터치' },
];

/**
 * 달력 테마. light = 밝은 종이(글자 · 싸인펜이 밝은 바탕용 색), bg = 바탕색, pattern = 바탕 무늬(CSS 배경 층),
 * 나머지는 달력 · 오늘 화면 안에서 바꾸는 색 (패널 · 칸 · 선 · 글자 · 강조 · 일요일 · 토요일 · 고른 날)
 */
export const DECO_THEMES = [
  { id: 'basic', name: '기본', price: 0, desc: '앱 테마(다크 · 라이트)를 그대로 따라요' },
  {
    id: 'kraft', name: '크래프트지', price: 12, light: true, desc: '누런 종이 결이 보이는 다이어리',
    bg: '#d8b98a',
    pattern: [
      'repeating-linear-gradient(32deg, rgba(110,72,30,.07) 0 1px, transparent 1px 7px)',
      'repeating-linear-gradient(-58deg, rgba(255,240,210,.10) 0 1px, transparent 1px 11px)',
    ],
    c: { panel: '#ead3ac', panel2: '#e0c395', line: '#a47e4f', soft: '#c9a574', text: '#3b2814', muted: '#6e5233', faint: '#94754e', accent: '#9a4f1c', accentInk: '#fff4e2', sun: '#b3372b', sat: '#2d5f9a', select: '#f4e0bd', ink: '#3b2814' },
  },
  {
    id: 'grid', name: '모눈종이', price: 12, light: true, desc: '파란 모눈이 깔린 공책',
    bg: '#f8f8f2',
    pattern: [
      'linear-gradient(90deg, rgba(47,111,208,.11) 1px, transparent 1px) 0 0 / 10px 10px',
      'linear-gradient(rgba(47,111,208,.11) 1px, transparent 1px) 0 0 / 10px 10px',
      'linear-gradient(90deg, rgba(47,111,208,.2) 1px, transparent 1px) 0 0 / 50px 50px',
      'linear-gradient(rgba(47,111,208,.2) 1px, transparent 1px) 0 0 / 50px 50px',
    ],
    c: { panel: '#ffffff', panel2: '#eef3fa', line: '#b3c6de', soft: '#d9e4f1', text: '#1f2a3a', muted: '#5b6b80', faint: '#93a1b4', accent: '#2f6fd0', accentInk: '#ffffff', sun: '#d8424f', sat: '#2f6fd0', select: '#e2ecfb', ink: '#1f2a3a' },
  },
  {
    id: 'sakura', name: '벚꽃', price: 17, light: true, desc: '분홍 꽃잎이 흩날리는 봄',
    bg: '#fde9ef',
    pattern: [
      'radial-gradient(ellipse 4px 3px at 30% 30%, rgba(240,140,170,.55) 98%, transparent) 0 0 / 46px 46px',
      'radial-gradient(ellipse 3px 4px at 70% 75%, rgba(250,170,195,.5) 98%, transparent) 0 0 / 46px 46px',
      'radial-gradient(ellipse 3px 2px at 80% 20%, rgba(236,120,155,.45) 98%, transparent) 13px 21px / 62px 62px',
    ],
    c: { panel: '#fff6f8', panel2: '#fbe1e8', line: '#e2a2b6', soft: '#f3cbd6', text: '#4a2a35', muted: '#8a5a69', faint: '#b98d9b', accent: '#de5f88', accentInk: '#ffffff', sun: '#d93a5f', sat: '#4f7fd6', select: '#ffd9e4', ink: '#4a2a35' },
  },
  {
    id: 'snow', name: '눈꽃', price: 17, light: true, desc: '하얀 눈송이가 내리는 겨울',
    bg: '#eaf3fd',
    pattern: [
      'radial-gradient(circle at 50% 50%, rgba(255,255,255,.95) 1.6px, transparent 2.2px) 0 0 / 28px 28px',
      'radial-gradient(circle at 50% 50%, rgba(150,190,235,.45) 1.2px, transparent 1.8px) 14px 9px / 36px 36px',
      'radial-gradient(circle at 50% 50%, rgba(255,255,255,.8) 2.4px, transparent 3px) 7px 19px / 53px 53px',
    ],
    c: { panel: '#ffffff', panel2: '#e1edfa', line: '#a6c3e6', soft: '#d2e2f4', text: '#1d3350', muted: '#57749a', faint: '#93abc8', accent: '#3489dc', accentInk: '#ffffff', sun: '#e0465a', sat: '#2f7de1', select: '#d8e8fd', ink: '#1d3350' },
  },
  {
    id: 'ocean', name: '바다', price: 17, light: false, desc: '물결이 일렁이는 깊은 바다',
    bg: '#0c2a46',
    pattern: [
      'radial-gradient(ellipse 14px 5px at 50% 100%, transparent 70%, rgba(120,200,255,.13) 72% 86%, transparent 88%) 0 0 / 28px 12px',
      'radial-gradient(ellipse 14px 5px at 50% 100%, transparent 70%, rgba(120,200,255,.08) 72% 86%, transparent 88%) 14px 6px / 28px 12px',
    ],
    c: { panel: '#123a5e', panel2: '#194771', line: '#2f6a9c', soft: '#1e4f7b', text: '#e6f4ff', muted: '#9cc3e0', faint: '#6c93b3', accent: '#5fd4ff', accentInk: '#06233a', sun: '#ff8392', sat: '#8fc7ff', select: '#1f5a8a', ink: '#061829' },
  },
  {
    id: 'forest', name: '숲', price: 17, light: false, desc: '나뭇잎이 쌓인 고요한 숲',
    bg: '#13251a',
    pattern: [
      'radial-gradient(ellipse 5px 2.5px at 50% 50%, rgba(120,190,110,.22) 98%, transparent) 0 0 / 30px 26px',
      'radial-gradient(ellipse 2.5px 5px at 50% 50%, rgba(160,210,120,.16) 98%, transparent) 15px 13px / 30px 26px',
    ],
    c: { panel: '#1b3323', panel2: '#23412d', line: '#3d6b47', soft: '#2a4a33', text: '#e8f5e4', muted: '#a9c9a5', faint: '#74937a', accent: '#8fdc6a', accentInk: '#10240f', sun: '#ff8a7a', sat: '#8ec5ff', select: '#2c5a38', ink: '#0a140d' },
  },
  {
    id: 'sunset', name: '노을', price: 22, light: false, desc: '보랏빛에서 주홍으로 물드는 저녁',
    bg: '#40204f',
    pattern: [
      'linear-gradient(180deg, rgba(34,20,66,.9) 0%, rgba(120,44,92,.55) 55%, rgba(196,92,58,.6) 100%)',
    ],
    c: { panel: '#3d2451', panel2: '#4a2b5e', line: '#8a4f7a', soft: '#5a3466', text: '#fff1e6', muted: '#e5bcc4', faint: '#ad8799', accent: '#ffb35c', accentInk: '#3a1500', sun: '#ff8a8a', sat: '#a6c4ff', select: '#5c3068', ink: '#1a0e22' },
  },
  {
    id: 'night', name: '밤하늘', price: 22, light: false, desc: '별이 반짝이는 남색 밤',
    bg: '#0e0f2e',
    pattern: [
      'radial-gradient(circle at 50% 50%, rgba(255,255,255,.95) 0.8px, transparent 1.4px) 0 0 / 23px 23px',
      'radial-gradient(circle at 50% 50%, rgba(255,236,170,.9) 1.1px, transparent 1.8px) 11px 7px / 41px 41px',
      'radial-gradient(circle at 50% 50%, rgba(170,190,255,.8) 0.7px, transparent 1.3px) 5px 17px / 31px 31px',
    ],
    c: { panel: '#181944', panel2: '#212357', line: '#3a3c80', soft: '#292b61', text: '#eef0ff', muted: '#a9acdb', faint: '#7175aa', accent: '#ffd86b', accentInk: '#241a00', sun: '#ff8fa3', sat: '#9ab8ff', select: '#2e3175', ink: '#07081c' },
  },
  {
    id: 'retro', name: '레트로 게임', price: 28, light: false, desc: '초록 주사선이 흐르는 옛날 모니터',
    bg: '#0a120a',
    pattern: [
      'repeating-linear-gradient(180deg, rgba(125,255,107,.06) 0 1px, transparent 1px 3px)',
      'radial-gradient(ellipse at 50% 40%, rgba(125,255,107,.08), transparent 70%)',
    ],
    c: { panel: '#0f1f0f', panel2: '#162e16', line: '#2f6b2f', soft: '#1f421f', text: '#b8ffb0', muted: '#6fcf6a', faint: '#4a8f47', accent: '#7dff6b', accentInk: '#052005', sun: '#ff6b6b', sat: '#6bd3ff', select: '#1d4a1d', ink: '#031003' },
  },
  {
    id: 'royal', name: '황금 궁전', price: 35, light: false, desc: '금빛 격자무늬가 새겨진 왕실 달력',
    bg: '#1c0e1f',
    pattern: [
      'repeating-linear-gradient(45deg, rgba(212,165,58,.16) 0 1px, transparent 1px 14px)',
      'repeating-linear-gradient(-45deg, rgba(212,165,58,.16) 0 1px, transparent 1px 14px)',
    ],
    c: { panel: '#2a152f', panel2: '#351c3c', line: '#8a6a2a', soft: '#4a2f45', text: '#fbefd5', muted: '#d6bf8f', faint: '#9e8866', accent: '#ffcf4a', accentInk: '#2a1a00', sun: '#ff8a80', sat: '#9ec0ff', select: '#4a2a50', ink: '#0d050e' },
  },
  {
    id: 'passwinter', name: '겨울 별자리', price: 0, limited: true, light: false, desc: '캘린더 패스 30일 개근 한정 · 오로라와 별자리가 흐르는 겨울밤',
    bg: '#0b1630',
    pattern: [
      'radial-gradient(circle at 50% 50%, rgba(255,255,255,.95) 0.9px, transparent 1.5px) 0 0 / 29px 29px',
      'radial-gradient(circle at 50% 50%, rgba(140,255,220,.85) 1.1px, transparent 1.9px) 13px 9px / 47px 47px',
      'linear-gradient(170deg, rgba(94,242,198,.10), transparent 40%, rgba(150,120,255,.12) 80%)',
    ],
    c: { panel: '#13234a', panel2: '#1a2e5c', line: '#2f5b8a', soft: '#20386b', text: '#eaf6ff', muted: '#9fc3e0', faint: '#6a8fb3', accent: '#5ef2c6', accentInk: '#06261d', sun: '#ff9db3', sat: '#9ec9ff', select: '#21406f', ink: '#050b1a' },
  },
];

/**
 * 글꼴 (모두 SIL OFL 1.1 무료 글꼴, desktop/assets/fonts). family = CSS 글꼴 이름, scale = 일정 글자 크기 배율
 * (손글씨는 같은 크기에서 작아 보여서 키운다), bar = 달력 막대 글자 배율 (없으면 scale), file = 글꼴 파일
 */
export const DECO_FONTS = [
  { id: 'galmuri', name: '갈무리 (기본)', price: 0, desc: '게임 기본 도트 글꼴', family: null, scale: 1 },
  { id: 'condensed', name: '갈무리 좁은꼴', price: 7, desc: '폭이 좁아 긴 일정도 한눈에', family: 'Galmuri11 Condensed', file: 'Galmuri11-Condensed.woff2', scale: 1 },
  { id: 'mono', name: '갈무리 모노', price: 8, desc: '글자 폭이 모두 같은 도트 글꼴', family: 'GalmuriMono11', file: 'GalmuriMono11.woff2', scale: 1 },
  { id: 'big', name: '갈무리 큰 도트', price: 9, desc: '크고 또렷한 14px 도트', family: 'Galmuri14', file: 'Galmuri14.woff2', scale: 1.17, bar: 1 },
  { id: 'singleday', name: '싱글데이', price: 11, desc: '하트가 콕콕 박힌 귀여운 글씨', family: 'Single Day', file: 'SingleDay.woff2', scale: 1.08 },
  { id: 'dongle', name: '동글', price: 11, desc: '동글동글 말랑한 글씨', family: 'Dongle', file: 'Dongle.woff2', scale: 1.6 },
  { id: 'gaegu', name: '개구', price: 13, desc: '장난스러운 손글씨', family: 'Gaegu', file: 'Gaegu.woff2', scale: 1.17 },
  { id: 'poorstory', name: '푸어스토리', price: 13, desc: '삐뚤빼뚤 일기장 글씨', family: 'Poor Story', file: 'PoorStory.woff2', scale: 1.08 },
  { id: 'nanumpen', name: '나눔손글씨 펜', price: 16, desc: '볼펜으로 슥슥 쓴 손글씨', family: 'Nanum Pen Script', file: 'NanumPenScript.woff2', scale: 1.42 },
  { id: 'gamja', name: '감자꽃', price: 18, desc: '포근한 연필 손글씨', family: 'Gamja Flower', file: 'GamjaFlower.woff2', scale: 1.1 },
  { id: 'himelody', name: '하이멜로디', price: 19, desc: '또박또박 다정한 손글씨', family: 'Hi Melody', file: 'HiMelody.woff2', scale: 1.17 },
  { id: 'passdohyeon', name: '도현', price: 0, limited: true, desc: '캘린더 패스 30일 개근 한정 · 굵고 반듯한 제목 글씨', family: 'Do Hyeon', file: 'DoHyeon-Regular.woff2', scale: 1.1 },
];

/** 글색: dark = 어두운 바탕용, light = 밝은 바탕용. grad = 무지개처럼 글자에 흐르는 색 (왼→오) */
export const DECO_TEXTS = [
  { id: 'basic', name: '기본', price: 0, desc: '테마의 글자색' },
  { id: 'blue', name: '파랑', price: 4, dark: '#8fbaff', light: '#1f56c4' },
  { id: 'red', name: '빨강', price: 4, dark: '#ff8f8f', light: '#c4282f' },
  { id: 'green', name: '초록', price: 4, dark: '#8fe39a', light: '#1d8237' },
  { id: 'purple', name: '보라', price: 5, dark: '#c9a2ff', light: '#6a35c4' },
  { id: 'orange', name: '주황', price: 5, dark: '#ffb870', light: '#bd560c' },
  { id: 'pink', name: '분홍', price: 5, dark: '#ff9fd0', light: '#c2307a' },
  { id: 'teal', name: '청록', price: 6, dark: '#6fe3d6', light: '#0e7a73' },
  { id: 'brown', name: '갈색', price: 6, dark: '#e3bd92', light: '#7a4a1f' },
  { id: 'gold', name: '금색', price: 7, dark: '#ffd76b', light: '#94650a', glow: true },
  {
    id: 'rainbow', name: '무지개', price: 12,
    dark: '#ffd76b', light: '#c2307a',
    grad: { dark: ['#ff8f8f', '#ffb870', '#ffe46b', '#8fe39a', '#8fbaff', '#c9a2ff'], light: ['#d42a2a', '#cc6a00', '#a88400', '#1d8237', '#1f56c4', '#6a35c4'] },
  },
];

/**
 * 싸인펜 강도: 글자 아래에서부터 칠하는 높이(h, %)와 진하기(a). 어두운 바탕에서는 진하기를 darkMul 배로 줄인다.
 * twice = 두 번 꾹꾹 덧칠 (아래쪽이 한 겹 더 진함)
 */
export const DECO_MARKERS = [
  { id: 'none', name: '없음', price: 0, h: 0, a: 0, desc: '싸인펜을 칠하지 않아요' },
  { id: 'soft', name: '살짝', price: 5, h: 40, a: 0.45, desc: '글자 아래만 살짝' },
  { id: 'mid', name: '보통', price: 8, h: 60, a: 0.55, desc: '글자 반쯤 쓱' },
  { id: 'bold', name: '진하게', price: 10, h: 84, a: 0.7, desc: '글자를 거의 다 덮게 진하게' },
  { id: 'heavy', name: '꾹꾹', price: 14, h: 100, a: 0.78, twice: true, desc: '두 번 꾹꾹 덧칠' },
];
export const MARKER_DARK_MUL = 0.7;

/** 싸인펜 색 */
export const DECO_MARKER_COLORS = [
  { id: 'yellow', name: '노랑', price: 0, c: '#ffe14d' },
  { id: 'pink', name: '분홍', price: 4, c: '#ff7eb6' },
  { id: 'sky', name: '하늘', price: 4, c: '#6cc8ff' },
  { id: 'lime', name: '연두', price: 4, c: '#a6f04a' },
  { id: 'orange', name: '주황', price: 5, c: '#ffa94d' },
  { id: 'violet', name: '보라', price: 5, c: '#b98aff' },
  { id: 'gray', name: '연필 회색', price: 5, c: '#b0b4bf' },
  { id: 'mint', name: '민트', price: 6, c: '#5ee6c2' },
  { id: 'coral', name: '산호', price: 6, c: '#ff8a7a' },
  { id: 'neon', name: '형광 초록', price: 9, c: '#c6ff1a' },
  { id: 'passmint', name: '오로라 민트', price: 0, limited: true, c: '#5ef2c6' },
];


/** 달력 터치 효과: 날짜를 누르면 그 자리에서 터지는 도트 효과 (renderer/widget/click-fx.js) */
export const DECO_CLICKS = [
  { id: 'none', name: '없음', price: 0, desc: '효과 없이 조용히' },
  { id: 'sparkle', name: '반짝 별', price: 4, desc: '노란 별이 톡톡 튀어요' },
  { id: 'heart', name: '하트 뿅', price: 5, desc: '하트가 뿅뿅 떠올라요' },
  { id: 'petal', name: '벚꽃 잎', price: 6, desc: '분홍 꽃잎이 살랑 떨어져요' },
  { id: 'stamp', name: '도장 쾅', price: 6, desc: '빨간 도장이 쾅 찍혀요' },
  { id: 'coin', name: '동전 짤랑', price: 7, desc: '금화가 짤랑 튀어 올라요' },
  { id: 'snow', name: '눈송이', price: 7, desc: '하얀 눈이 사르르 흩날려요' },
  { id: 'slime', name: '슬라임 통통', price: 8, desc: '슬라임이 통통 튀어나와요' },
  { id: 'firework', name: '불꽃놀이', price: 9, desc: '알록달록 폭죽이 펑' },
  { id: 'rainbow', name: '무지개 물결', price: 10, desc: '무지개 고리가 퍼져 나가요' },
];

export const DECO_ITEMS = {
  theme: DECO_THEMES,
  font: DECO_FONTS,
  text: DECO_TEXTS,
  marker: DECO_MARKERS,
  markerColor: DECO_MARKER_COLORS,
  click: DECO_CLICKS,
};

/** 처음 쓰는 꾸미기 (각 분류의 첫 항목 = 무료 기본) */
export const DECO_DEFAULT_USE = Object.fromEntries(DECO_CATS.map((c) => [c.key, DECO_ITEMS[c.key][0].id]));

export function decoItem(cat, id) {
  const list = DECO_ITEMS[cat];
  return (list && list.find((x) => x.id === id)) || null;
}

/** 가지고 있는지 (값이 0인 기본 항목은 처음부터 가짐) */
export function decoOwns(state, cat, id) {
  const it = decoItem(cat, id);
  if (!it) return false;
  // 패스 한정 꾸미기: 받은 날부터 쓸 수 있는 기간 동안만 (기간이 지나면 엔진이 정리한다)
  if (it.limited) return Boolean(state.deco && state.deco.limited && state.deco.limited[`${cat}:${id}`]);
  return it.price === 0 || Boolean(state.deco && state.deco.owned.includes(`${cat}:${id}`));
}

/** 오늘 이미 바꾼 횟수 (날이 바뀌면 0) */
export function exchangedToday(state, today, via) {
  const d = state.daily;
  if (!d || d.day !== today) return 0;
  return (d.deco && d.deco[via]) || 0;
}

/** 오늘 더 바꿀 수 있는 횟수 */
export function exchangeLeft(state, today, via) {
  const ex = DECO_EXCHANGE[via];
  if (!ex) return 0;
  const all = Object.keys(DECO_EXCHANGE).reduce((n, k) => n + exchangedToday(state, today, k), 0);
  return Math.max(0, Math.min(ex.perDay - exchangedToday(state, today, via), DECO_EXCHANGE_PER_DAY - all));
}

/** 조각 1개 교환 비용 (payCost 형식) */
export function exchangeCost(via) {
  if (via === 'gold') return { gold: DECO_EXCHANGE.gold.gold, gems: {} };
  if (via === 'gems') return { gold: 0, gems: Object.fromEntries(GEM_ORDER.map((g) => [g, DECO_EXCHANGE.gems.each])) };
  return null;
}

/** 꾸미기 상품 전체 가격 (모두 모으려면 필요한 조각) */
export const DECO_TOTAL_PRICE = Object.values(DECO_ITEMS).flat().reduce((n, it) => n + it.price, 0);
