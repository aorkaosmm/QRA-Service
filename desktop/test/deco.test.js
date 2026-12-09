import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { setAdminEnabled, createInitialState, applyAction, migrate, ADMIN_LIMITS } from '../src/core/engine.js';
setAdminEnabled(true);
import { dailiesForDay } from '../src/core/selectors.js';
import { GEM_ORDER, AD_REWARD } from '../src/core/constants.js';
import { widgetDeco, argbHex, decoLook } from '../src/renderer/widget/deco-look.js';
import {
  DECO_CATS, DECO_ITEMS, DECO_THEMES, DECO_FONTS, DECO_TEXTS, DECO_MARKERS, DECO_MARKER_COLORS, DECO_DEFAULT_USE,
  DECO_EXCHANGE, DECO_EXCHANGE_PER_DAY, PERFECT_DAY_PIECES, DECO_TOTAL_PRICE, decoOwns, exchangeLeft, decoItem,
} from '../src/core/deco.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const NOW = new Date(2026, 11, 4, 14, 0, 0).getTime();
const DAY = 24 * 3600 * 1000;
// 방치 사냥(시간으로 정산)은 field-stages 테스트에서 따로 본다: 여기서는 끈다 (정산 시각을 먼 미래로)
const noIdle = (s) => { s.field.at = 9e14; return s; };
const fresh = () => noIdle(createInitialState(NOW, { seed: 'deco-seed' }));
const act = (s, type, payload = {}, now = NOW) => applyAction(s, { type, payload }, { now });
const HEX = /^#[0-9a-f]{6}$/;
const rich = () => {
  const s = fresh();
  s.hero.gold = 100000;
  for (const g of GEM_ORDER) s.gems[g] = 100;
  return s;
};

test('꾸미기 상품표: 분류마다 첫 항목은 무료 기본, 나머지는 조각으로 산다', () => {
  assert.deepEqual(DECO_CATS.map((c) => c.key), ['theme', 'font', 'text', 'marker', 'markerColor', 'click']);
  for (const { key } of DECO_CATS) {
    const list = DECO_ITEMS[key];
    assert.ok(list.length >= 5, key);
    assert.equal(list[0].price, 0, `${key}: 기본은 무료`);
    assert.equal(DECO_DEFAULT_USE[key], list[0].id);
    assert.equal(new Set(list.map((x) => x.id)).size, list.length, `${key}: id 중복`);
    assert.equal(new Set(list.map((x) => x.name)).size, list.length, `${key}: 이름 중복`);
    for (const it of list.slice(1)) assert.ok(it.limited ? it.price === 0 : Number.isInteger(it.price) && it.price > 0, `${key}.${it.id} 가격`);
  }
  // 테마: 바탕 · 무늬 · 색 13가지가 모두 있다
  for (const t of DECO_THEMES.slice(1)) {
    assert.match(t.bg, HEX, t.id);
    assert.ok(Array.isArray(t.pattern) && t.pattern.length, t.id);
    assert.equal(typeof t.light, 'boolean', t.id);
    for (const k of ['panel', 'panel2', 'line', 'soft', 'text', 'muted', 'faint', 'accent', 'accentInk', 'sun', 'sat', 'select', 'ink']) assert.match(t.c[k], HEX, `${t.id}.${k}`);
  }
  assert.ok(DECO_THEMES.some((t) => t.light === true) && DECO_THEMES.some((t) => t.light === false), '밝은 · 어두운 테마 모두');
  // 글색: 어두운 바탕용 · 밝은 바탕용
  for (const t of DECO_TEXTS.slice(1)) {
    assert.match(t.dark, HEX, t.id);
    assert.match(t.light, HEX, t.id);
  }
  // 싸인펜 강도: 갈수록 넓고 진하다
  for (let i = 1; i < DECO_MARKERS.length; i++) {
    assert.ok(DECO_MARKERS[i].h > DECO_MARKERS[i - 1].h && DECO_MARKERS[i].a > DECO_MARKERS[i - 1].a, DECO_MARKERS[i].id);
    assert.ok(DECO_MARKERS[i].price > DECO_MARKERS[i - 1].price);
  }
  assert.equal(new Set(DECO_MARKER_COLORS.map((m) => m.c)).size, DECO_MARKER_COLORS.length);
  for (const m of DECO_MARKER_COLORS) assert.match(m.c, HEX, m.id);
});

test('글꼴: 파일 · @font-face · 무료 글꼴 저작권(OFL) 안내가 모두 있다', () => {
  const fonts = path.join(here, '..', 'assets', 'fonts');
  const css = fs.readFileSync(path.join(here, '..', 'src', 'renderer', 'widget', 'widget.css'), 'utf8')
    + fs.readFileSync(path.join(here, '..', 'src', 'renderer', 'shared', 'base.css'), 'utf8');
  for (const f of DECO_FONTS.slice(1)) {
    const file = path.join(fonts, f.file);
    assert.ok(fs.existsSync(file), f.file);
    assert.equal(fs.readFileSync(file).subarray(0, 4).toString('latin1'), 'wOF2', `${f.file}: woff2`);
    assert.ok(css.includes(`font-family: '${f.family}'`) && css.includes(`assets/fonts/${f.file}'`), `${f.family} @font-face`);
    assert.ok(f.scale >= 1 && f.scale <= 1.8, f.id);
  }
  const ofl = fs.readFileSync(path.join(fonts, 'Deco-Fonts-OFL.txt'), 'utf8');
  for (const name of ['Dongle', 'Gaegu', 'Gamja Flower', 'Hi Melody', 'Nanum Pen', 'Poor Story', 'Single Day']) assert.ok(ofl.includes(name), name);
  assert.ok(ofl.includes('SIL OPEN FONT LICENSE Version 1.1'));
});

test('교환: 골드 · 6색 보석 → 달력조각, 둘 합쳐 하루 1번, 날이 바뀌면 다시 찬다', () => {
  let s = rich();
  // 골드: 2,500G 에 1개. 여러 개를 달라고 해도 남은 만큼(1개)만
  let r = act(s, 'deco/exchange', { via: 'gold', n: 9 });
  s = r.state;
  assert.equal(s.deco.pieces, 1);
  assert.equal(s.hero.gold, 100000 - DECO_EXCHANGE.gold.gold);
  assert.deepEqual(r.events, [{ type: 'pieces', n: 1, via: 'gold', left: 0 }]);
  assert.equal(s.stats.piecesEarned, 1);
  assert.equal(s.log[0].kind, 'deco');
  assert.equal(exchangeLeft(s, s.daily.day, 'gold'), 0);
  // 골드로 바꾼 날은 보석 교환도 막힌다 (합쳐 하루 1번)
  assert.equal(exchangeLeft(s, s.daily.day, 'gems'), 0);
  assert.throws(() => act(s, 'deco/exchange', { via: 'gold' }), /하루 1번/);
  assert.throws(() => act(s, 'deco/exchange', { via: 'gems' }), /하루 1번/);
  // 다음 날: 보석으로 바꿀 수 있다
  assert.equal(exchangeLeft(s, '2026-12-05', 'gems'), 1);
  s = act(s, 'deco/exchange', { via: 'gems' }, NOW + DAY).state;
  for (const g of GEM_ORDER) assert.equal(s.gems[g], 100 - DECO_EXCHANGE.gems.each);
  assert.equal(s.deco.pieces, 2);
  assert.equal(exchangeLeft(s, s.daily.day, 'gold'), 0);
  // 모자라면 아무것도 바뀌지 않는다
  const poor = fresh();
  assert.throws(() => act(poor, 'deco/exchange', { via: 'gold' }), /골드가 부족해요/);
  poor.hero.gold = 99999;
  poor.gems.amethyst = 4;
  for (const g of GEM_ORDER.slice(0, 5)) poor.gems[g] = 50;
  assert.throws(() => act(poor, 'deco/exchange', { via: 'gems' }), /자수정 조각이\(가\) 1개 더 필요해요/);
  assert.throws(() => act(poor, 'deco/exchange', { via: 'diamond' }), /교환 방법/);
});

test('꾸미기 한 벌(분류마다 1개, 평균 가격)은 광고 + 퍼펙트 데이로 30일, 교환까지 하면 약 3주', () => {
  const avgSet = DECO_CATS.reduce((n, { key }) => {
    const paid = DECO_ITEMS[key].filter((it) => it.price > 0);
    return n + paid.reduce((m, it) => m + it.price, 0) / paid.length;
  }, 0);
  const base = AD_REWARD.pieces + PERFECT_DAY_PIECES;
  const withEx = base + DECO_EXCHANGE_PER_DAY;
  assert.equal(base, 2);
  assert.equal(withEx, 3);
  assert.ok(Math.abs(avgSet / base - 30) <= 1, `한 벌 ${avgSet}개 / 하루 ${base}개`);
  assert.ok(avgSet / withEx >= 19 && avgSet / withEx <= 21);
  // 전부 모으기는 반년 넘게
  assert.ok(DECO_TOTAL_PRICE / withEx > 170, `${DECO_TOTAL_PRICE}개 / 하루 ${withEx}개`);
  assert.equal(Math.max(...DECO_THEMES.map((t) => t.price)), 35);
});

test('사기 · 쓰기: 조각을 내고 바로 쓰고, 산 것끼리 바꿔 쓸 수 있다', () => {
  let s = fresh();
  assert.throws(() => act(s, 'deco/buy', { cat: 'theme', id: 'kraft' }), /달력조각이 부족해요. \(12개 더 필요\)/);
  s.deco.pieces = 300;
  let r = act(s, 'deco/buy', { cat: 'theme', id: 'kraft' });
  s = r.state;
  assert.equal(s.deco.pieces, 288);
  assert.deepEqual(s.deco.owned, ['theme:kraft']);
  assert.equal(s.deco.use.theme, 'kraft');
  assert.deepEqual(r.events, [{ type: 'decoBought', cat: 'theme', id: 'kraft', name: '크래프트지', label: '달력 테마' }]);
  assert.throws(() => act(s, 'deco/buy', { cat: 'theme', id: 'kraft' }), /이미 가지고 있어요/);
  assert.throws(() => act(s, 'deco/buy', { cat: 'theme', id: 'basic' }), /이미 가지고 있어요/);
  assert.throws(() => act(s, 'deco/buy', { cat: 'theme', id: 'nope' }), /없는 꾸미기/);
  assert.throws(() => act(s, 'deco/buy', { cat: 'cape', id: 'kraft' }), /없는 꾸미기/);
  // 기본으로 되돌렸다가 다시 쓰기 (조각은 그대로)
  s = act(s, 'deco/use', { cat: 'theme', id: 'basic' }).state;
  assert.equal(s.deco.use.theme, 'basic');
  s = act(s, 'deco/use', { cat: 'theme', id: 'kraft' }).state;
  assert.equal(s.deco.use.theme, 'kraft');
  assert.equal(s.deco.pieces, 288);
  assert.throws(() => act(s, 'deco/use', { cat: 'font', id: 'nanumpen' }), /아직 사지 않은 꾸미기/);
  // 다섯 분류를 하나씩
  for (const [cat, id] of [['font', 'nanumpen'], ['text', 'blue'], ['marker', 'mid'], ['markerColor', 'pink'], ['click', 'heart']]) s = act(s, 'deco/buy', { cat, id }).state;
  assert.deepEqual(s.deco.use, { theme: 'kraft', font: 'nanumpen', text: 'blue', marker: 'mid', markerColor: 'pink', click: 'heart' });
  assert.equal(s.deco.pieces, 288 - 16 - 4 - 8 - 4 - 5);
  assert.ok(decoOwns(s, 'markerColor', 'yellow') && decoOwns(s, 'markerColor', 'pink') && !decoOwns(s, 'markerColor', 'neon'));
});

test('퍼펙트 데이마다 달력조각 1개 (하루 한 번)', () => {
  let s = fresh();
  const todays = dailiesForDay(s, '2026-12-04');
  let got = [];
  for (const d of todays) {
    const r = act(s, 'daily/toggle', { id: d.id });
    s = r.state;
    got = got.concat(r.events.filter((e) => e.type === 'reward' && e.source === 'perfect'));
  }
  assert.equal(got.length, 1);
  assert.equal(got[0].pieces, PERFECT_DAY_PIECES);
  assert.equal(s.deco.pieces, PERFECT_DAY_PIECES);
  assert.match(s.log.find((l) => l.kind === 'perfect').text, /달력조각 \+1/);
  s = act(s, 'daily/toggle', { id: todays[0].id }).state;
  s = act(s, 'daily/toggle', { id: todays[0].id }).state;
  assert.equal(s.deco.pieces, PERFECT_DAY_PIECES);
  // 다른 보상에는 조각이 없다
  const f = fresh();
  const r = act(f, 'daily/toggle', { id: dailiesForDay(f, '2026-12-04')[0].id });
  assert.equal(r.events.find((e) => e.type === 'reward').pieces, undefined);
});

test('저장 데이터: 예전 저장은 기본 꾸미기, 모르는 항목 · 못 가진 것을 쓰는 상태는 정리', () => {
  const old = JSON.parse(JSON.stringify(fresh()));
  delete old.deco;
  const a = migrate(old, NOW);
  assert.deepEqual(a.deco, { pieces: 0, owned: [], use: DECO_DEFAULT_USE, limited: {} });
  const bad = JSON.parse(JSON.stringify(fresh()));
  bad.deco = {
    pieces: '12.7',
    owned: ['theme:kraft', 'theme:kraft', 'theme:basic', 'font:nope', 'bogus', 7, 'marker:mid'],
    use: { theme: 'kraft', font: 'nanumpen', text: 'zz', marker: 'mid', markerColor: 'neon' },
  };
  const b = migrate(bad, NOW);
  assert.deepEqual(b.deco, {
    pieces: 12,
    owned: ['theme:kraft', 'marker:mid'],
    use: { theme: 'kraft', font: 'galmuri', text: 'basic', marker: 'mid', markerColor: 'yellow', click: 'none' },
    limited: {},
  });
  assert.equal(migrate({ ...bad, deco: { pieces: -3 } }, NOW).deco.pieces, 0);
  assert.equal(migrate({ ...bad, deco: { pieces: 1e12 } }, NOW).deco.pieces, ADMIN_LIMITS.pieces);
  // 저장했다 다시 읽어도 그대로
  let s = rich();
  s.deco.pieces = 300;
  s = act(s, 'deco/buy', { cat: 'font', id: 'dongle' }).state;
  s = act(s, 'deco/exchange', { via: 'gold' }).state;
  const back = migrate(JSON.parse(JSON.stringify(s)), NOW);
  assert.deepEqual(back.deco, s.deco);
  assert.equal(exchangeLeft(back, back.daily.day, 'gold'), 0);
});

test('관리자: 달력조각 수 · 꾸미기 모두 갖기 · 비우기 · 오늘 교환 되돌리기', () => {
  let s = rich();
  assert.throws(() => act(s, 'admin/deco', { pieces: 5 }), /관리자 모드에서만/);
  s = act(s, 'admin/unlock', { key: '848715' }).state;
  s = act(s, 'admin/deco', { pieces: 777 }).state;
  assert.equal(s.deco.pieces, 777);
  assert.equal(act(s, 'admin/deco', { pieces: -1 }).state.deco.pieces, 0);
  s = act(s, 'admin/deco', { owned: 'all' }).state;
  const paid = DECO_CATS.reduce((n, { key }) => n + DECO_ITEMS[key].filter((it, i) => i > 0 && !it.limited).length, 0);
  assert.equal(s.deco.owned.length, paid);
  for (const { key } of DECO_CATS) for (const it of DECO_ITEMS[key].filter((x) => !x.limited)) assert.ok(decoOwns(s, key, it.id));
  s = act(s, 'deco/use', { cat: 'theme', id: 'royal' }).state;
  s = act(s, 'admin/deco', { owned: 'none' }).state;
  assert.deepEqual(s.deco.owned, []);
  assert.equal(s.deco.use.theme, 'basic');
  s = act(s, 'deco/exchange', { via: 'gold' }).state;
  assert.equal(exchangeLeft(s, s.daily.day, 'gold'), 0);
  s = act(s, 'admin/deco', { resetExchange: true }).state;
  assert.equal(exchangeLeft(s, s.daily.day, 'gold'), 1);
});

test('홈 화면 위젯 꾸미기: 기본은 그대로, 글색 · 무지개 · 싸인펜(강할수록 진하게)을 넘긴다', () => {
  assert.deepEqual(widgetDeco(null), {});
  assert.deepEqual(widgetDeco({ ...DECO_DEFAULT_USE }), {});
  assert.equal(argbHex('#ffe14d', 1), '#ffffe14d');
  assert.equal(argbHex('#ffe14d', 0), '#00ffe14d');
  const blue = widgetDeco({ text: 'blue', marker: 'mid', markerColor: 'sky' });
  assert.equal(blue.tx, decoItem('text', 'blue').dark);
  assert.equal(blue.grad, undefined);
  assert.match(blue.mk, /^#[0-9a-f]{8}$/);
  assert.equal(blue.mk.slice(3), decoItem('markerColor', 'sky').c.slice(1));
  const alpha = (u) => parseInt(widgetDeco({ marker: u }).mk.slice(1, 3), 16);
  const strong = DECO_MARKERS.filter((m) => m.h > 0).map((m) => alpha(m.id));
  for (let i = 1; i < strong.length; i++) assert.ok(strong[i] > strong[i - 1], '싸인펜이 강할수록 위젯 띠도 진하다');
  const rb = widgetDeco({ text: 'rainbow' });
  assert.deepEqual(rb.grad, decoItem('text', 'rainbow').grad.dark);
  // 앱 화면 꾸미기와 같은 상품표를 쓴다 (모르는 이름은 기본)
  assert.deepEqual(widgetDeco({ text: 'nope', marker: 'nope' }), {});
  assert.deepEqual(decoLook({ text: 'nope' }).cls, ['deco']);
});
