// 상점 · 경매장 · 대장간 · 꾸미기: 아래 탭 묶음의 작은 탭 하나씩 (용사 › 대장간 · 상점 · 경매장, 일정 › 꾸미기)
import { GEAR_SHOP, SHOP, MY_REWARD_TIERS, RARITIES, RARITY_ORDER, AD_REWARD, AD_CHESTS, adChestFor, GEMS, AD_EXTRA, adBoostPct, adIdleMult } from '../../../core/constants.js';
import { fieldRate, gearShopSlot } from '../../../core/engine.js';
import { fieldStage, xpPerKill } from '../../../core/field-stages.js';
import { watchAd, adExtraState } from '../ads.js';
import { uiIcon, shopIcon, chestIcon, gemIcon, itemIcon } from '../../shared/sprite-canvas.js';
import { esc, timeAgo, confirmDialog, toast } from '../ui.js';
import { sfx } from '../../shared/sfx.js';
import { openItemDetail } from '../forms.js';
import { statLine, slotLabel, auctionRender, auctionSignature, auctionBind, auctionActions } from './auction.js';
import { forgeRender, forgeSignature, forgeActions, forgeBind } from './forge.js';
import { decoRender, decoSignature, decoActions } from './deco.js';

const fmt = (n) => Math.round(n).toLocaleString('ko-KR');
/** 다음 입고까지 남은 시간 */
function restockText(now = Date.now()) {
  const m = Math.max(1, Math.ceil((gearShopSlot(now).end - now) / 60000));
  return m >= 60 ? `${Math.floor(m / 60)}시간 ${m % 60}분` : `${m}분`;
}
/** 떠돌이 장비 상인: 무작위 장비 10개 */
function gearShopBody(ctx) {
  const { state } = ctx;
  const gold = state.hero.gold;
  const left = GEAR_SHOP.rerolls - ((state.daily && state.daily.gearReroll) || 0);
  const rows = state.gearShop.items.map((g, i) => {
    const it = g.item;
    return `<li class="au-row gs-row${g.sold ? ' sold' : ''}" data-act="gs-view" data-i="${i}">${itemIcon(it, 2)}
      <div class="au-info"><b class="t-${it.rarity}">${esc(it.name)}</b><small>${RARITIES[it.rarity].label} · ${slotLabel(it)} · Lv ${it.level}</small><small>${statLine(it)}</small></div>
      <button class="btn small gold" data-act="gs-buy" data-i="${i}" ${g.sold || gold < g.price ? 'disabled' : ''}>${g.sold ? '팔림' : `${uiIcon('coin', 1)} ${fmt(g.price)}`}</button></li>`;
  }).join('');
  const odds = RARITY_ORDER.map((k) => `${RARITIES[k].label} ${GEAR_SHOP.weights[k]}%`).join(' · ');
  return `
    <div class="gs-head"><span class="muted small">새 물건까지 <b>${restockText()}</b></span>
      <button class="btn small primary" data-act="gs-reroll" ${left > 0 ? '' : 'disabled'}>광고 보고 바꾸기 ${left}/${GEAR_SHOP.rerolls}</button></div>
    <ul class="au-list">${rows}</ul>
    <div class="muted small gs-odds">매일 낮 12시 · 밤 12시에 새 물건이 와요. 등급 확률: ${odds}</div>`;
}
async function buyGear(ctx, i) {
  const g = ctx.state.gearShop.items[i];
  if (!g) return false;
  const res = await ctx.act('gearShop/buy', { i, id: g.item.id });
  if (res.ok) { sfx('buy'); toast(`${uiIcon('bag', 1)} 「${esc(g.item.name)}」을(를) 샀어요. 가방에 넣어 뒀어요.`); }
  return res.ok;
}

function shopBody(ctx) {
  const { state } = ctx;
  const gold = state.hero.gold;
  const products = Object.values(SHOP).map((p) => `
    <div class="shop-item">
      <div class="ico">${shopIcon(p.key, 3)}</div>
      <div class="info"><div class="nm">${esc(p.label)}</div><div class="ds">${esc(p.desc)}</div></div>
      <button class="btn gold small" data-act="buy" data-key="${p.key}" ${gold < p.price ? 'disabled' : ''}>${uiIcon('coin', 1)} ${p.price}</button>
    </div>`).join('');

  const ads = (state.daily && state.daily.ads) || 0;
  const stage = (state.field && state.field.stage) || 1;
  const adGold = AD_REWARD.goldBase + AD_REWARD.goldPerStage * stage;
  const box = adChestFor(state.hero.level);
  const steps = Array.from({ length: AD_REWARD.perDay }, (_, i) => {
    const what = i < 5 ? `${uiIcon('coin', 1)}<b>${adGold.toLocaleString('ko-KR')}</b>` : i === 5 ? `${gemIcon('ruby', 1)}<b>보석 ${AD_REWARD.gems}</b>` : `${uiIcon('piece', 1)}<b>조각 ${AD_REWARD.pieces}</b>`;
    return `<div class="ad-step${i < ads ? ' done' : i === ads ? ' next' : ''}"><small>${i + 1}</small>${what}</div>`;
  }).join('');
  const boxRows = AD_CHESTS.map((b) => {
    const sum = Object.values(b.weights).reduce((a, x) => a + x, 0);
    const top = RARITY_ORDER.filter((k) => b.weights[k]).map((k) => `${RARITIES[k].label} ${Math.round((b.weights[k] / sum) * 1000) / 10}%`).join(' · ');
    const lvTo = AD_CHESTS[b.tier] ? `~${AD_CHESTS[b.tier].minLv - 1}` : '+';
    return `<div class="ad-box${b.tier === box.tier ? ' on' : ''}">${chestIcon(b.kind, 2)}<div class="info">
      <div class="nm">${b.tier === box.tier ? '▶ ' : ''}${esc(b.name)} <small>Lv${b.minLv}${lvTo}</small></div>
      <div class="ds">장비 ${b.items}개 (${top}) · ${uiIcon('coin', 1)} ${b.gold.toLocaleString('ko-KR')} · 보석 조각 ${b.gems} · 룬 ${b.runes}개${b.runeChance < 1 ? ` (${Math.round(b.runeChance * 100)}%)` : ''}</div>
    </div></div>`;
  }).join('');
  const adDone = ads >= AD_REWARD.perDay;
  const adPanel = `
    <div class="ad-panel">
      <div class="ad-head"><b>광고 보상</b> <span>오늘 ${ads}/${AD_REWARD.perDay}</span></div>
      <div class="ad-track">${steps}<div class="ad-step chest${adDone ? ' done' : ''}"><small>모두</small>${chestIcon(box.kind, 1)}<b>상자</b></div></div>
      ${boxRows}
      <button class="btn primary" data-act="ad-watch" ${adDone ? 'disabled' : ''} style="width:100%;margin-top:8px">${adDone ? '오늘 광고 보상을 모두 받았어요' : `광고 보고 ${ads + 1}번째 보상 받기`}</button>
    </div>`;
  const x = adExtraState(state, ctx.today, Date.now());
  const xpMin = fieldRate(state).kpm * xpPerKill(fieldStage(stage));
  const bPct = adBoostPct(state.hero.level);
  const iMult = adIdleMult(state.hero.level);
  const early = state.hero.level < AD_EXTRA.earlyLv ? ` <small class="muted">(Lv${AD_EXTRA.earlyLv}부터 두 배)</small>` : '';
  const boostXp = Math.round(xpMin * AD_EXTRA.boost.minutes * bPct);
  const row = (icon, name, desc, btn, type, can) => `
      <div class="adx-row"><div class="ico">${icon}</div><div class="info"><div class="nm">${name}</div><div class="ds">${desc}</div></div>
      <button class="btn small ${can ? 'primary' : ''}" data-act="adx" data-type="${type}" ${can ? '' : 'disabled'}>${btn}</button></div>`;
  const idleH = x.idle ? Math.floor(x.idle.min / 60) : 0;
  const extraPanel = `
    <div class="ad-panel adx">
      <div class="ad-head"><b>광고로 더 받기</b> <span>원할 때만</span></div>
      ${row(uiIcon('sword', 2), `사냥 부스터 <small>${x.boostLeft}/${AD_EXTRA.boost.perDay}</small>`,
        `${AD_EXTRA.boost.minutes}분 동안 사냥 경험치 · 장비 · 룬 드롭 +${Math.round(bPct * 100)}%${early}. 지금 속도로 한 번에 경험치 약 +${boostXp.toLocaleString('ko-KR')}${x.boostMin ? ` · <b>${x.boostMin}분 남음</b>` : ''}`,
        x.boostMin ? '시간 늘리기' : '켜기', 'ad/boost', x.boostLeft > 0)}
      ${row(uiIcon('slime', 2), `자리 비운 동안 사냥 +${Math.round(iMult * 100)}%`,
        x.idle ? `${idleH}시간 동안 얻은 경험치 · 골드의 ${Math.round(iMult * 100)}%를 더: 경험치 +${Math.round(x.idle.xp * iMult).toLocaleString('ko-KR')} · 골드 +${Math.round(x.idle.coins * iMult).toLocaleString('ko-KR')}${early}` : `${AD_EXTRA.idle.minMin / 60}시간 넘게 앱을 안 열었다가 열면 생겨요 (하루 ${AD_EXTRA.idle.perDay}번)`,
        '더 받기', 'ad/idle', Boolean(x.idle))}
      ${row(uiIcon('ticket', 2), '레이드 입장권 +1',
        x.raidFull ? '입장권이 가득 차 있어요' : `하루 ${AD_EXTRA.raid.perDay}번 · 지금 ${state.raid.tickets}장`,
        '받기', 'ad/raidTicket', x.raidLeft > 0 && !x.raidFull)}
      ${row(chestIcon('gold', 1), `상자 하나 더 <small>${x.chestLeft}/${AD_EXTRA.chest.perDay}</small>`,
        x.chest ? `「${esc(x.chest.label)}」을(를) 한 번 더 열어요` : '레이드 · 필드 보스를 마치면 그 보상 상자를 한 번 더 열 수 있어요',
        '열기', 'ad/chest', Boolean(x.chest))}
      ${row(uiIcon('crown', 2), '연속 기록 지키기',
        x.streakCool ? `${x.streakCool}일 뒤에 다시 쓸 수 있어요 (${AD_EXTRA.streak.everyDays}일에 한 번)` : x.streakMissed ? `어제 놓친 일일임무 ${x.streakMissed}개의 연속 기록을 이어요 (보상은 없음)` : '어제 놓친 일일임무가 없어요',
        '지키기', 'ad/streak', !x.streakCool && x.streakMissed > 0)}
    </div>`;
  const usedToday = state.daily && state.daily.myReward;
  const rewards = MY_REWARD_TIERS.map((t) => {
    const r = state.rewards.find((x) => x.tier === t.key);
    const sum = Object.values(t.weights).reduce((a, b) => a + b, 0);
    const odds = RARITY_ORDER.filter((k) => t.weights[k]).map((k) => `${RARITIES[k].label} ${Math.round((t.weights[k] / sum) * 1000) / 10}%`).join(' · ');
    const can = r && !usedToday && gold >= t.cost;
    return `
    <div class="shop-item my-reward" data-tier="${t.key}">
      <div class="ico">${uiIcon('star', 3)}</div>
      <div class="info">
        <div class="nm">${esc(t.label)} · ${r ? esc(r.title) : '<span style="color:var(--muted)">아직 정하지 않음</span>'}</div>
        <div class="ds">쓰면 ${Math.round(t.chance * 100)}% 확률로 ${esc(t.chest)} (${odds})</div>
        <div class="form-inline" style="margin-top:4px">
          <input type="text" id="reward-title-${t.key}" maxlength="60" value="${r ? esc(r.title) : ''}" placeholder="${t.key === 'good' ? '예: 좋아하는 간식' : t.key === 'great' ? '예: 게임 1시간' : '예: 갖고 싶던 물건 사기'}">
          <button class="btn small" data-act="reward-set" data-tier="${t.key}">저장</button>
        </div>
      </div>
      <button class="btn gold small" data-act="reward-buy" data-id="${r ? r.id : ''}" ${can ? '' : 'disabled'}>${uiIcon('coin', 1)} ${t.cost.toLocaleString('ko-KR')}</button>
    </div>`;
  }).join('');

  const log = state.log.slice(0, 15).map((l) => `<li><time>${timeAgo(l.at)}</time><span class="${l.rarity ? `t-${l.rarity}` : ''}">${esc(l.text)}</span></li>`).join('');

  return `
    <div class="progress-card" style="flex-direction:row;align-items:center">
      ${uiIcon('coin', 3)}
      <div style="flex:1"><div style="color:var(--muted);font-size:11px">보유 골드</div><div class="price" style="font-size:16px">${gold.toLocaleString('ko-KR')} G</div></div>
      <div style="color:var(--muted);font-family:var(--font-small);font-size:10px;text-align:right">임무 완료·슬라임 동전으로<br>골드를 모아요</div>
    </div>
    <div class="section-title">${uiIcon('shop', 1)} 상점</div>
    ${products}
    <div class="section-title">${uiIcon('sword', 1)} 떠돌이 장비 상인</div>
    ${gearShopBody(ctx)}
    <div class="section-title">${chestIcon('gold', 1)} 광고 보상</div>
    ${adPanel}${extraPanel}
    <div class="section-title">${uiIcon('star', 1)} 나만의 보상</div>
    <div class="empty" style="text-align:left">단계마다 보상을 하나씩 정해 두세요. 셋 중 <b>하루에 한 번</b>만 쓸 수 있어요.${usedToday ? ' · 오늘은 이미 사용했어요.' : ''}</div>
    ${rewards}
    <div class="section-title">최근 기록</div>
    ${log ? `<ul class="log">${log}</ul>` : '<div class="empty">아직 기록이 없어요.</div>'}`;
}

const shopActions = {
  'gs-view': async (el, ctx) => {
    const i = Number(el.dataset.i);
    const g = ctx.state.gearShop.items[i];
    if (g && !g.sold) openItemDetail(ctx, g.item, { buy: { price: g.price, can: ctx.state.hero.gold >= g.price, run: () => buyGear(ctx, i) } });
  },
  'gs-buy': async (el, ctx) => { await buyGear(ctx, Number(el.dataset.i)); },
  'gs-reroll': async (_el, ctx) => {
    const best = ctx.state.gearShop.items.find((g) => !g.sold && RARITIES[g.item.rarity].rank >= 3);
    if (best && !(await confirmDialog(`아직 안 산 ${RARITIES[best.item.rarity].label} 장비 「${esc(best.item.name)}」이(가) 있어요. 바꾸면 사라져요.`, { ok: '바꾸기', danger: true }))) return;
    const res = await watchAd(ctx, 'gearShop/reroll');
    if (res.ok) toast('상인이 새 물건 10개를 꺼냈어요!');
  },
  buy: async (el, ctx) => {
    const res = await ctx.act('shop/buy', { key: el.dataset.key });
    if (res.ok) {
      sfx('buy');
      if (el.dataset.key === 'potion') toast(`${uiIcon('heart', 1)} 체력 물약 사용! 용사가 회복했어요.`);
    }
  },
  'reward-buy': async (el, ctx) => {
    const r = ctx.state.rewards.find((x) => x.id === el.dataset.id);
    if (!r) return;
    const res = await ctx.act('reward/buy', { id: r.id });
    if (res.ok) {
      sfx('buy');
      const got = (res.events || []).some((e) => e.type === 'customReward' && e.chest);
      toast(`${uiIcon('star', 1)} 「${esc(r.title)}」 보상 사용! 즐기세요${got ? ' · 보물 상자 획득!' : ''}`, { life: 3000 });
    }
  },
  /** 광고 보기: 네이티브 광고(AdMob)가 붙으면 window.CalendaAds.show() 로 끝까지 본 뒤에만 보상 */
  'ad-watch': async (_el, ctx) => { await watchAd(ctx, 'ad/reward'); },
  /** 따로 보는 광고 (사냥 부스터 · 비운 동안 보상 · 입장권 · 상자 하나 더 · 연속 기록) */
  adx: async (el, ctx) => {
    const res = await watchAd(ctx, el.dataset.type);
    if (!res.ok) return;
    const t = el.dataset.type;
    if (t === 'ad/boost') toast(`${uiIcon('sword', 1)} 사냥 부스터 켜짐!`, { life: 2400 });
    else if (t === 'ad/raidTicket') toast(`${uiIcon('ticket', 1)} 레이드 입장권 +1`);
    else if (t === 'ad/streak') toast(`${uiIcon('crown', 1)} 어제의 연속 기록을 지켰어요`);
  },
  'reward-set': async (el, ctx) => {
    const tier = el.dataset.tier;
    const input = document.getElementById(`reward-title-${tier}`);
    if (!input) return;
    const res = await ctx.act('reward/set', { tier, title: input.value });
    if (res.ok) toast('나만의 보상을 저장했어요.');
  },
};

/** 네 화면이 서로의 버튼을 그려도 동작하도록 동작은 모두 함께 둔다 */
const allActions = { ...shopActions, ...auctionActions, ...forgeActions, ...decoActions };

export const shopView = {
  signature(ctx) {
    const { state } = ctx;
    return JSON.stringify([state.gearShop.items.map((g) => [g.item.id, g.sold]), state.daily && state.daily.gearReroll, restockText(), state.hero.gold, state.hero.level, state.field && state.field.stage, state.daily && state.daily.ads, state.rewards, state.adx, state.raid && state.raid.tickets, [state.daily && state.daily.adBoost, state.daily && state.daily.adIdle, state.daily && state.daily.adRaid, state.daily && state.daily.adChest], Math.ceil(((state.adx && state.adx.boostUntil) || 0) / 60000) > Date.now() / 60000, state.daily && state.daily.myReward, state.log.slice(0, 15).map((l) => l.id)]);
  },
  render: (ctx) => shopBody(ctx),
  bind(root, ctx) {
    root.querySelectorAll('.my-reward input').forEach((t) => t.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.isComposing) return;
      const btn = t.parentElement.querySelector('[data-act="reward-set"]');
      if (btn) shopActions['reward-set'](btn, ctx);
    }));
  },
  actions: allActions,
};

export const auctionView = {
  signature: (ctx) => auctionSignature(ctx),
  render: (ctx) => auctionRender(ctx),
  bind: (root, ctx) => auctionBind(root, ctx),
  actions: allActions,
};

export const forgeView = {
  signature: (ctx) => forgeSignature(ctx),
  render: (ctx) => forgeRender(ctx),
  bind: (root, ctx) => forgeBind(root, ctx),
  actions: allActions,
};

export const decoView = {
  signature: (ctx) => decoSignature(ctx),
  render: (ctx) => decoRender(ctx),
  actions: allActions,
};
