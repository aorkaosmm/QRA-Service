// 일정 › 꾸미기: 달력조각 교환(하루 한도) · 미리보기 · 달력 꾸미기 상점(테마 · 글꼴 · 글색 · 싸인펜 강도 · 싸인펜 색)
import { GEM_ORDER, WEEKDAYS_KO } from '../../../core/constants.js';
import {
  DECO_CATS, DECO_ITEMS, DECO_EXCHANGE, PERFECT_DAY_PIECES, DECO_TOTAL_PRICE, decoItem, decoOwns, exchangeLeft,
} from '../../../core/deco.js';
import { uiIcon, gemIcon, catIcon } from '../../shared/sprite-canvas.js';
import { esc, confirmDialog, toast } from '../ui.js';
import { sfx } from '../../shared/sfx.js';
import { decoLook, styleOf, markText } from '../deco-look.js';
import { clickFx } from '../click-fx.js';

const fmt = (n) => Math.round(n).toLocaleString('ko-KR');
const catOf = (key) => DECO_CATS.find((c) => c.key === key);

/** 화면 상태: 고른 분류 · 미리보기 중인 꾸미기 */
function dv(ctx) {
  if (!ctx.ui.deco) ctx.ui.deco = { cat: 'theme', try: null };
  return ctx.ui.deco;
}

/** 다른 화면에서 꾸미기 하나를 입혀 보게 한다 (꾸미기 화면이 열릴 때 미리보기) */
export function previewDeco(ctx, cat, id) {
  const v = dv(ctx);
  v.cat = cat;
  v.try = ctx.state.deco.use[cat] === id ? null : { cat, id };
}

function wallet(ctx) {
  const d = ctx.state.deco;
  const got = d.owned.reduce((n, k) => {
    const [c, i] = k.split(':');
    const it = decoItem(c, i);
    return n + (it ? it.price : 0);
  }, 0);
  const pct = Math.round((got / DECO_TOTAL_PRICE) * 100);
  return `
    <div class="progress-card deco-wallet">
      <div class="dw-row">
        ${uiIcon('piece', 3)}
        <div class="dw-num"><div class="lbl">달력조각</div><div class="num">${fmt(d.pieces)}</div></div>
        <div class="dw-hint">골드 · 보석 조각을 하루에 조금씩 바꿔<br>달력을 꾸며요. 아주 천천히 모여요</div>
      </div>
      <div class="bar gold" title="모은 꾸미기 (조각 값 기준)"><i style="width:${pct}%"></i><span>모은 꾸미기 ${fmt(got)} / ${fmt(DECO_TOTAL_PRICE)} 조각어치 (${pct}%)</span></div>
    </div>`;
}

function exchange(ctx) {
  const s = ctx.state;
  const g = DECO_EXCHANGE.gold;
  const m = DECO_EXCHANGE.gems;
  const gl = exchangeLeft(s, ctx.today, 'gold');
  const ml = exchangeLeft(s, ctx.today, 'gems');
  const gemOk = GEM_ORDER.every((k) => (s.gems[k] || 0) >= m.each);
  const have = GEM_ORDER.map((k) => `<span class="${(s.gems[k] || 0) >= m.each ? 'ok' : 'no'}">${gemIcon(k, 1)}${fmt(s.gems[k] || 0)}</span>`).join('');
  return `
    <div class="section-title">${uiIcon('piece', 1)} 달력조각 교환 <span class="count">골드 · 보석 중 하루 1번</span></div>
    <div class="shop-item deco-ex">
      <div class="ico">${uiIcon('coin', 3)}</div>
      <div class="info">
        <div class="nm">${fmt(g.gold)}G → ${uiIcon('piece', 1)} 1개</div>
        <div class="ds">오늘 남은 교환 <b class="${gl ? '' : 'no'}">${gl}</b>번 · 보유 ${fmt(s.hero.gold)}G</div>
      </div>
      <button class="btn gold small" data-act="deco-ex" data-via="gold" ${gl && s.hero.gold >= g.gold ? '' : 'disabled'}>교환</button>
    </div>
    <div class="shop-item deco-ex">
      <div class="ico gems6">${GEM_ORDER.map((k) => gemIcon(k, 1)).join('')}</div>
      <div class="info">
        <div class="nm">6색 보석 조각 ${m.each}개씩 → ${uiIcon('piece', 1)} 1개</div>
        <div class="ds">오늘 남은 교환 <b class="${ml ? '' : 'no'}">${ml}</b>번</div>
        <div class="ds fg-cost">${have}</div>
      </div>
      <button class="btn gold small" data-act="deco-ex" data-via="gems" ${ml && gemOk ? '' : 'disabled'}>교환</button>
    </div>
    <div class="deco-note">${uiIcon('crown', 1)}퍼펙트 데이(그날 일일임무를 모두 완료)마다 달력조각 ${PERFECT_DAY_PIECES}개를 받아요. 광고 보상 7번을 모두 보면 1개를 더 받아요. 교환은 골드와 보석 중 하루에 한 번만 할 수 있고, 날마다 다시 차요.</div>`;
}

/** 미리보기: 실제 달력 · 일정 줄과 같은 모양(같은 클래스)에 꾸미기를 입힌 작은 달력 */
function preview(ctx) {
  const s = ctx.state;
  const v = dv(ctx);
  const trying = v.try && decoItem(v.try.cat, v.try.id) ? v.try : null;
  const use = { ...s.deco.use, ...(trying ? { [trying.cat]: trying.id } : {}) };
  const look = decoLook(use);
  const day = (n, i, cls = '') => `<div class="cal-day ${cls} ${i === 0 ? 'sun' : i === 6 ? 'sat' : ''}" style="grid-column:${i + 1}"><div class="cal-dhead"><span class="num">${n}</span></div></div>`;
  const cells = [13, 14, 15, 16, 17, 18, 19].map((n, i) => day(n, i, n === 16 ? 'today sel' : '')).join('');
  const bar = (c1, c2, lane, color, title, multi = false) => `<div class="cal-bar ${multi ? 'multi' : 'single'}" style="grid-column:${c1} / ${c2};grid-row:${lane};--c:${color};--on:#1a1423">${markText(title)}</div>`;
  const quest = (color, cat, title, meta, done = false) => `
    <div class="quest ${done ? 'done' : ''}" style="--c:${color}">
      <span class="chk">${uiIcon('check', 2)}</span>
      <div class="q-body"><div class="q-title">${markText(title)}</div><div class="q-meta">${catIcon(cat, 1)}${meta}</div></div>
    </div>`;
  const it = trying ? decoItem(trying.cat, trying.id) : null;
  return `
    <div class="section-title">${uiIcon('calendar', 1)} 미리보기</div>
    <div class="deco-prev ${look.cls.join(' ')}" style="${styleOf(look.vars)}" aria-hidden="true">
      <div class="cal-head"><div class="title">12월</div></div>
      <div class="cal-week">${WEEKDAYS_KO.map((w) => `<div>${w}</div>`).join('')}</div>
      <div class="cal-grid"><div class="cal-wk">${cells}${bar(2, 4, 2, '#f2c94c', '여행 준비', true)}${bar(4, 5, 3, '#56ccf2', '영어 시험')}${bar(6, 7, 2, '#ff6b9a', '생일')}</div></div>
      <div class="day-head"><span class="date">12월 16일 (수)</span></div>
      ${quest('#56ccf2', 'study', '영어 단어 30개 외우기', '<span>공부</span><span>19:00</span>')}
      ${quest('#ff9f5a', 'meal', '친구랑 점심 약속', '<span>식사</span><span>12:30</span>', true)}
    </div>
    <div class="deco-trying">${it
      ? `${uiIcon('star', 1)} 미리보기 중: ${catOf(trying.cat).label} 「${esc(it.name)}」 <span class="spacer"></span><button class="btn small ghost" data-act="deco-untry">되돌리기</button>`
      : '아래 꾸미기를 누르면 여기서 먼저 볼 수 있어요'}</div>`;
}

/** 상품 견본 */
function swatch(ctx, cat, it) {
  const use = ctx.state.deco.use;
  if (cat === 'theme') {
    const look = decoLook({ theme: it.id });
    return `<div class="dc-sw sw-theme ${look.cls.join(' ')}" style="${styleOf(look.vars)}"><i></i><i></i><i class="on"></i><b>16</b><u></u></div>`;
  }
  if (cat === 'font') {
    return `<div class="dc-sw sw-font" style="${it.family ? `font-family:'${it.family}', var(--font);font-size:${Math.round(13 * it.scale)}px` : ''}">가나다 Aa 12</div>`;
  }
  if (cat === 'click') {
    return `<div class="dc-sw sw-click"><b>16</b><small>${it.id === 'none' ? '효과 없음' : '눌러 보기'}</small></div>`;
  }
  if (cat === 'text') {
    const look = decoLook({ text: it.id });
    return `<div class="dc-sw sw-line ${look.cls.join(' ')}" style="${styleOf(look.vars)}"><span class="q-title">${markText('오늘의 일정')}</span></div>`;
  }
  // 싸인펜 강도는 지금 펜 색으로, 펜 색은 지금 강도로 (강도가 없으면 「보통」)
  const look = decoLook(cat === 'marker'
    ? { marker: it.id, markerColor: use.markerColor }
    : { marker: use.marker === 'none' ? 'mid' : use.marker, markerColor: it.id });
  return `<div class="dc-sw sw-line ${look.cls.join(' ')}" style="${styleOf(look.vars)}"><span class="q-title">${markText('싸인펜 쓱쓱')}</span></div>`;
}

function card(ctx, cat, it) {
  const s = ctx.state;
  const v = dv(ctx);
  const owned = decoOwns(s, cat, it.id);
  const using = s.deco.use[cat] === it.id;
  const trying = v.try && v.try.cat === cat && v.try.id === it.id;
  const btn = it.limited && !owned
    ? `<button class="btn small pass-tag" data-act="go-pass">${uiIcon('crown', 1)} 패스 한정</button>`
    : using
    ? `<span class="dc-on">${uiIcon('check', 1)} 사용 중</span>`
    : owned
      ? `<button class="btn small primary" data-act="deco-use" data-cat="${cat}" data-id="${it.id}">쓰기</button>`
      : `<button class="btn small gold" data-act="deco-buy" data-cat="${cat}" data-id="${it.id}" ${s.deco.pieces >= it.price ? '' : 'disabled'}>${uiIcon('piece', 1)} ${fmt(it.price)}</button>`;
  return `
    <div class="deco-card ${using ? 'on' : ''} ${owned ? 'owned' : ''} ${trying ? 'try' : ''}" data-act="deco-try" data-cat="${cat}" data-id="${it.id}" title="눌러서 미리보기">
      ${swatch(ctx, cat, it)}
      <div class="dc-nm">${esc(it.name)}</div>
      ${it.desc ? `<div class="dc-ds">${esc(it.desc)}</div>` : ''}
      <div class="dc-act">${btn}</div>
    </div>`;
}

function shopList(ctx) {
  const v = dv(ctx);
  const s = ctx.state;
  const count = (key) => DECO_ITEMS[key].filter((it) => decoOwns(s, key, it.id)).length;
  return `
    <div class="section-title">${uiIcon('shop', 1)} 달력 꾸미기 상점</div>
    <div class="seg deco-cats">${DECO_CATS.map((c) => `<button data-act="deco-cat" data-v="${c.key}" class="${v.cat === c.key ? 'on' : ''}">${c.short}<small>${count(c.key)}/${DECO_ITEMS[c.key].length}</small></button>`).join('')}</div>
    <div class="deco-grid">${DECO_ITEMS[v.cat].map((it) => card(ctx, v.cat, it)).join('')}</div>`;
}

export function decoRender(ctx) {
  return wallet(ctx) + exchange(ctx) + preview(ctx) + shopList(ctx);
}

export function decoSignature(ctx) {
  const s = ctx.state;
  return JSON.stringify([ctx.today, s.deco, s.hero.gold, s.gems, s.daily, ctx.ui.deco]);
}

export const decoActions = {
  'go-pass': (_el, ctx) => ctx.switchTab ? ctx.switchTab('pass') : null,
  'deco-ex': async (el, ctx) => {
    await ctx.act('deco/exchange', { via: el.dataset.via });
  },
  'deco-cat': (el, ctx) => {
    dv(ctx).cat = el.dataset.v;
    ctx.rerender(true);
  },
  'deco-try': (el, ctx) => {
    const v = dv(ctx);
    const { cat, id } = el.dataset;
    if (cat === 'click') clickFx(id, el.querySelector('.dc-sw') || el);
    v.try = ctx.state.deco.use[cat] === id || (v.try && v.try.cat === cat && v.try.id === id) ? null : { cat, id };
    ctx.rerender(true);
  },
  'deco-untry': (_el, ctx) => {
    dv(ctx).try = null;
    ctx.rerender(true);
  },
  'deco-buy': async (el, ctx) => {
    const { cat, id } = el.dataset;
    const it = decoItem(cat, id);
    if (!it) return;
    const ok = await confirmDialog(`${catOf(cat).label} 「${esc(it.name)}」을(를) 달력조각 <b>${fmt(it.price)}개</b>로 살까요?<br><small>산 꾸미기는 바로 달력 · 오늘 화면에 입혀져요.</small>`, { ok: '사기' });
    if (!ok) return;
    const res = await ctx.act('deco/buy', { cat, id });
    if (res.ok) {
      dv(ctx).try = null;
      ctx.rerender(true);
    }
  },
  'deco-use': async (el, ctx) => {
    const { cat, id } = el.dataset;
    const res = await ctx.act('deco/use', { cat, id });
    if (res.ok) {
      dv(ctx).try = null;
      sfx('check');
      toast(`${catOf(cat).label} 「${esc(decoItem(cat, id).name)}」을(를) 달력에 입혔어요.`, { life: 1800 });
      ctx.rerender(true);
    }
  },
};
