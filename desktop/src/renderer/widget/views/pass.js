// 일정 › 패스: 월간 캘린더 패스 출석판 (도트 그림)
// 맨 위 시즌 배너(가격 · 구매) → 개근 단계 레일(7 · 14 · 21 · 30) → 오늘 출석 카드 → 30일 출석판 → 결석-출석권 · 한정 꾸미기
import { shopProduct, buyProduct, priceOf, loadPrices } from '../billing.js';
import { adPassRender, adPassSignature, adPassActions } from './ad-pass.js';
import { TEST_PERIOD } from '../../../core/engine.js';
import { GEM_ORDER, RARITIES, RARITY_ORDER, GOLD_CHEST_WEIGHTS, MY_REWARD_TIERS, PITY } from '../../../core/constants.js';
import { RUNES, runeOdds, stageRuneMax } from '../../../core/sockets.js';
import { adPassLeft, PASS, PASS_INSTANT, PASS_MILESTONES, passFree, passPaid, passDay, passEnd, passStreak, passRewardText } from '../../../core/pass.js';
import { decoItem } from '../../../core/deco.js';
import { uiIcon, gemIcon, chestIcon } from '../../shared/sprite-canvas.js';
import { esc, confirmDialog, toast } from '../ui.js';
import { decoLook, styleOf } from '../deco-look.js';
import { previewDeco } from './deco.js';

const md = (day) => `${Number(day.slice(5, 7))}/${Number(day.slice(8, 10))}`;

/** 보상 하나의 대표 아이콘 (도트) */
function rewardIcon(r, scale = 2) {
  if (r.deco) return decoBadge(r.deco[r.deco.length - 1], scale);
  if (r.chest) return chestIcon(r.chest === 'gold' ? 'gold' : 'wood', scale === 1 ? 1 : 2);
  if (r.ticket) return uiIcon('ticket', scale);
  if (r.rune) return `<span class="ps-rune s${scale}">ᚱ</span>`;
  if (r.raid) return uiIcon('dungeon', scale);
  if (r.gemsEach || r.gemsRand) return gemIcon(GEM_ORDER[(r.gemsEach || r.gemsRand) % GEM_ORDER.length], scale);
  if (r.gold) return uiIcon('coin', scale);
  if (r.pieces) return uiIcon('piece', scale);
  return '';
}
/** 보상 수량 한 마디 */
function rewardQty(r) {
  if (r.deco) return '한정';
  if (r.chest) return r.chest === 'gold' ? '황금' : '상자';
  if (r.ticket) return `×${r.ticket}`;
  if (r.rune) return `×${r.rune}`;
  if (r.raid) return `×${r.raid}`;
  if (r.gemsEach) return `각${r.gemsEach}`;
  if (r.gemsRand) return `×${r.gemsRand}`;
  if (r.gold) return r.gold >= 1000 ? `${r.gold / 1000}k` : `${r.gold}`;
  if (r.pieces) return `×${r.pieces}`;
  return '';
}
/** 한정 꾸미기 견본 (작은 도트 액자) */
function decoBadge(key, scale = 2) {
  const [cat, id] = key.split(':');
  const it = decoItem(cat, id);
  const sz = scale * 10;
  if (cat === 'theme') {
    const look = decoLook({ theme: id });
    return `<span class="ps-deco th ${look.cls.join(' ')}" style="${styleOf(look.vars)};width:${sz}px;height:${sz}px"></span>`;
  }
  if (cat === 'font') return `<span class="ps-deco ft" style="font-family:'${it.family}', var(--font);width:${sz}px;height:${sz}px;font-size:${Math.round(sz * 0.62)}px">가</span>`;
  return `<span class="ps-deco mk" style="--mk:${it.color || it.hex || '#5ef2c6'};width:${sz}px;height:${sz}px"></span>`;
}
/** 패스 줄의 그날 보상: 달력조각 1은 매일 같아서, 그날 특별한 것을 보여 준다 */
const paidExtra = (d) => { const { pieces, ...rest } = passPaid(d); return Object.keys(rest).length ? rest : { pieces }; };

function banner(ctx, ps, day) {
  const s = ctx.state;
  const bought = ps.bought;
  const sky = Array.from({ length: 14 }, (_, i) => `<i style="left:${(i * 37 + 11) % 100}%;top:${(i * 53 + 7) % 70}%;animation-delay:${(i % 5) * 0.4}s"></i>`).join('');
  return `
    <div class="ps-banner ${bought ? 'owned' : ''}">
      <div class="ps-sky">${sky}</div>
      <div class="ps-ban-in">
        <div class="ps-emblem">${uiIcon('calpass', 4)}</div>
        <div class="ps-ban-tx">
          <div class="ps-kicker">시즌 ${ps.season} · ${md(ps.start)} ~ ${md(passEnd(ps))}</div>
          <div class="ps-title">캘린더 패스</div>
          <div class="ps-sub">${Math.max(0, PASS.days - day)}일 남음 · 개근 ${passStreak(ps, ctx.today)}일</div>
        </div>
        ${bought
    ? `<div class="ps-owned">${uiIcon('crown', 2)}<b>패스 사용 중</b></div>`
    : `<button class="ps-buy" data-act="pass-buy"><small>30일</small><b>${priceOf(PASS)}</b><span>패스 열기</span></button>`}
      </div>
      ${bought ? '' : `<button type="button" class="ps-now" data-act="pass-theme">${decoBadge(PASS_INSTANT.reward.deco[0], 4)}<span><b>사면 바로 받아요</b><small>${esc(PASS_INSTANT.label)} · 계속 소장</small></span><em>미리보기</em></button><div class="ps-pitch">${uiIcon('piece', 1)} 매일 달력조각 +1 · 골드 · 보석 · 레이드 입장권 · 개근 한정 글꼴<br><small>지금 사도 지난 출석의 패스 보상을 모두 받아요.${TEST_PERIOD ? ' (테스트 기간: 무료)' : ''}</small></div>`}
    </div>`;
}

function rail(ps, day) {
  const now = Math.min(PASS.days, day);
  const streak = (() => { let n = 0; for (let d = 1; d <= now; d++) { if (!ps.att[d]) break; n = d; } return n; })();
  const pct = (streak / PASS.days) * 100;
  return `
    <div class="ps-rail">
      <div class="ps-rail-bar"><i style="width:${pct}%"></i>${Array.from({ length: PASS.days - 1 }, (_, i) => `<u style="left:${((i + 1) / PASS.days) * 100}%"></u>`).join('')}</div>
      ${PASS_MILESTONES.map((m) => {
    const got = ps.ms[m.d];
    const broken = !got && m.d <= now && streak < m.d;
    const st = got ? 'got' : broken ? 'broken' : ps.bought ? 'next' : 'lock';
    return `<div class="ps-ms ${st}" style="left:${(m.d / PASS.days) * 100}%" title="${esc(m.label)}">
          <div class="ps-ms-box">${rewardIcon(m.reward, 2)}${got ? `<em>${uiIcon('check', 1)}</em>` : !ps.bought ? `<em>${uiIcon('lock', 1)}</em>` : ''}</div>
          <div class="ps-ms-d">${m.d}일</div>
        </div>`;
  }).join('')}
    </div>
    <div class="ps-ms-list">${PASS_MILESTONES.map((m) => `<span class="${ps.ms[m.d] ? 'got' : ''}"><b>${m.d}일 개근</b> ${esc(m.label)}</span>`).join('')}</div>`;
}

function todayCard(ps, day) {
  const done = ps.att[day];
  const free = passFree(day);
  const paid = passPaid(day);
  return `
    <div class="ps-today ${done ? 'done' : ''}">
      <div class="ps-today-d"><small>오늘</small><b>${day}</b><small>일째</small></div>
      <div class="ps-today-rw">
        <div class="ps-line free">${rewardIcon(free, 2)}<span><small>무료</small>${esc(passRewardText(free))}</span></div>
        <div class="ps-line paid ${ps.bought ? '' : 'locked'}">${rewardIcon(paidExtra(day), 2)}<span><small>패스</small>${esc(passRewardText(paid))}</span>${ps.bought ? '' : uiIcon('lock', 1)}</div>
      </div>
      ${done
    ? `<div class="ps-stamp big">${uiIcon('stamp', 4)}<b>출석</b></div>`
    : `<button class="ps-check" data-act="pass-checkin">${uiIcon('stamp', 2)}<b>출석 체크</b></button>`}
    </div>`;
}

function board(ps, day) {
  const cells = [];
  for (let d = 1; d <= PASS.days; d++) {
    const a = ps.att[d];
    const past = d < day;
    const st = a === 'a' ? 'att' : a === 'f' ? 'fill' : d === day ? 'today' : past ? 'miss' : 'future';
    const ms = PASS_MILESTONES.find((m) => m.d === d);
    const free = passFree(d);
    const extra = paidExtra(d);
    const canFill = st === 'miss' && ps.tickets > 0;
    cells.push(`
      <div class="ps-cell ${st} ${ms ? 'ms' : ''} ${ps.bought ? '' : 'nopass'}" ${canFill ? `data-act="pass-fill" data-day="${d}" title="결석-출석권으로 메우기"` : ''}>
        <div class="ps-cn">${d}</div>
        <div class="ps-free">${rewardIcon(free, 2)}<small>${rewardQty(free)}</small></div>
        <div class="ps-paid">${rewardIcon(extra, 1)}<small>${rewardQty(extra)}</small></div>
        ${st === 'att' ? `<div class="ps-stamp">${uiIcon('stamp', 2)}</div>` : ''}
        ${st === 'fill' ? `<div class="ps-stamp fill">${uiIcon('ticket', 2)}</div>` : ''}
        ${st === 'miss' ? `<div class="ps-x">${canFill ? '메우기' : '결석'}</div>` : ''}
        ${ms ? `<div class="ps-flag">${uiIcon('crown', 1)}</div>` : ''}
      </div>`);
  }
  return `
    <div class="section-title">${uiIcon('calendar', 1)} 30일 출석판 <small class="muted">위: 무료 · 아래 금색: 패스</small></div>
    <div class="ps-board">${cells.join('')}</div>`;
}

/** 패스 상자 · 룬의 확률 (사기 전에 보여 준다). 엔진이 실제로 쓰는 표를 그대로 읽는다 */
const PASS_CHESTS = [['보물 상자', MY_REWARD_TIERS[1].weights], ['황금 보물 상자', GOLD_CHEST_WEIGHTS]];
const pct = (n) => `${Math.round(n * 100) / 100}%`;
const chestOdds = (w) => { const sum = Object.values(w).reduce((a, b) => a + b, 0); return RARITY_ORDER.filter((k) => w[k]).map((k) => [k, (w[k] / sum) * 100]); };
function oddsHtml(ctx) {
  const best = (ctx.state.field && ctx.state.field.best) || 1;
  const runes = runeOdds(stageRuneMax(best), stageRuneMax(best) - 6);
  return `<div class="ps-odds"><div class="section-title">${uiIcon('calpass', 1)} 패스 보상 확률</div>
    ${PASS_CHESTS.map(([name, w]) => `<div class="po-row"><b>${name}</b><span>장비 1개</span><div>${chestOdds(w).map(([k, v]) => `<i class="t-${k}">${RARITIES[k].label} ${pct(v)}</i>`).join('')}</div></div>`).join('')}
    <div class="po-row"><b>룬</b><span>사냥터 ${best}단계 기준</span><div>${runes.map(([id, v]) => `<i>${esc(RUNES[id].name)} ${pct(v)}</i>`).join('')}</div></div>
    <div class="small muted">모든 상자를 합쳐 영웅 이상이 ${PITY.epic - 1}번 연속 안 나오면 다음은 반드시 영웅 이상, 전설이 ${PITY.legendary - 1}번 연속 안 나오면 다음은 반드시 전설이에요. 나머지 패스 보상은 정해진 수량 그대로 받아요.</div></div>`;
}
const oddsLine = () => PASS_CHESTS.map(([name, w]) => `${name}: ${chestOdds(w).map(([k, v]) => `${RARITIES[k].label} ${pct(v)}`).join(' · ')}`).join('<br>');

function footer(ctx, ps) {
  const lim = Object.entries(ctx.state.deco.limited || {});
  return `
    <div class="ps-foot">
      <div class="ps-tk">${uiIcon('ticket', 3)}<div><b>결석-출석권 ${ps.tickets}장</b><small>빠진 날을 눌러 메우면 개근이 이어져요. 패스 15일째 보상 · 레이드 클리어 때 ${Math.round(PASS.raidTicketChance * 100)}% 확률</small></div></div>
      ${lim.length ? `<div class="ps-lim">${lim.map(([k]) => { const [c, i] = k.split(':'); const it = decoItem(c, i); return `<span>${decoBadge(k, 2)}<b>${esc(it ? it.name : k)}</b><small>소장</small></span>`; }).join('')}</div>` : ''}
      <div class="ps-note small muted">한정 테마 · 글꼴 · 싸인펜 색은 한 번 받으면 계속 가져요. 이미 가진 것은 달력조각으로 받아요. 시즌이 끝나면 출석판이 새로 시작되고, 결석-출석권은 남아요.</div>
    </div>`;
}

/** 맨 위 단추 2개: 캘린더 패스 · 광고 패스 */
function passTabs(ctx, cur) {
  const s = ctx.state;
  const left = adPassLeft(s, ctx.today);
  const tab = (k, name, sub, on) => `<button type="button" class="pt-btn ${k} ${cur === k ? 'on' : ''}" data-act="pass-tab" data-v="${k}" aria-pressed="${cur === k}"><i class="pt-star s1"></i><i class="pt-star s2"></i><i class="pt-star s3"></i><em>${uiIcon(k === 'cal' ? 'calpass' : 'pass', 3)}</em><b>${name}</b><small class="${on ? 'own' : ''}">${sub}</small></button>`;
  return `<div class="pass-tabs">${tab('cal', '캘린더 패스', s.pass.bought ? '사용 중' : '매일 출석 보상', s.pass.bought)}${tab('ad', '광고 패스', left ? `${left}일 남음` : '광고 없이 바로', left)}</div>`;
}
const passTab = (ctx) => (ctx.ui.passTab === 'ad' ? 'ad' : 'cal');

export const passView = {
  signature: (ctx) => JSON.stringify([passTab(ctx), adPassSignature(ctx), ctx.today, ctx.state.pass, ctx.state.deco.limited, ctx.state.field.best]),
  render(ctx) {
    loadPrices(ctx);
    if (passTab(ctx) === 'ad') return `<div class="pass-view">${passTabs(ctx, 'ad')}${adPassRender(ctx)}</div>`;
    const ps = ctx.state.pass;
    const day = Math.min(PASS.days, Math.max(1, passDay(ps, ctx.today)));
    return `<div class="pass-view">${passTabs(ctx, 'cal')}${banner(ctx, ps, day)}${rail(ps, day)}${todayCard(ps, day)}${board(ps, day)}${oddsHtml(ctx)}${footer(ctx, ps)}</div>`;
  },
  actions: {
    ...adPassActions,
    'pass-tab': (el, ctx) => { ctx.ui.passTab = el.dataset.v; ctx.rerender(true); },
    // 꾸미기 화면에서 한정 테마를 입혀 본다 (사기 전 미리보기)
    'pass-theme': (_el, ctx) => { previewDeco(ctx, 'theme', PASS_INSTANT.reward.deco[0].split(':')[1]); ctx.switchTab('deco'); },
    'pass-checkin': async (_el, ctx) => { await ctx.act('pass/checkin', {}); },
    'pass-buy': async (_el, ctx) => {
      const left = PASS.days - passDay(ctx.state.pass, ctx.today) + 1;
      const prod = await shopProduct();
      if (prod) {
        const go = await confirmDialog(`캘린더 패스 <b>${esc(prod.price)}</b><br><small>이번 시즌이 끝날 때까지 <b>${left}일</b> 동안 써요. ${esc(PASS_INSTANT.label)}은 바로 받고 계속 가져요. 지금까지 출석한 날의 패스 보상도 한꺼번에 받아요. 자동으로 다시 결제되지 않아요.<br><br><b>상자 확률</b><br>${oddsLine()}<br>룬 확률은 패스 화면 아래에 있어요.</small>`, { ok: '결제하기' });
        if (go) await buyProduct(ctx);
        return;
      }
      if (!TEST_PERIOD) { toast('결제는 앱 출시와 함께 열려요.'); return; }
      const yes = await confirmDialog(`캘린더 패스 <b>${priceOf(PASS)}</b> (30일)<br><small>테스트 기간에는 결제 없이 바로 열려요. 지난 출석의 패스 보상도 한꺼번에 받아요.</small>`, { ok: '패스 열기' });
      if (yes) await ctx.act('pass/buy', {});
    },
    'pass-fill': async (el, ctx) => {
      const d = Number(el.dataset.day);
      const yes = await confirmDialog(`결석-출석권 1장으로 <b>${d}일째</b>를 메울까요?<br><small>그날 보상은 없고 개근만 이어져요.</small>`, { ok: '메우기' });
      if (yes) await ctx.act('pass/fill', { day: d });
    },
  },
};
