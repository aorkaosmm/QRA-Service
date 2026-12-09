// 상점 · 경매장 · 대장간 · 꾸미기: 아래 탭 묶음의 작은 탭 하나씩 (용사 › 대장간 · 상점 · 경매장, 일정 › 꾸미기)
import { SHOP, MY_REWARD_TIERS, RARITIES, RARITY_ORDER, AD_REWARD, AD_CHESTS, adChestFor, GEMS, AD_EXTRA, adBoostPct, adIdleMult } from '../../../core/constants.js';
import { fieldRate } from '../../../core/engine.js';
import { fieldStage, xpPerKill } from '../../../core/field-stages.js';
import { watchAd, adExtraState } from '../ads.js';
import { uiIcon, shopIcon, chestIcon, gemIcon } from '../../shared/sprite-canvas.js';
import { esc, timeAgo, confirmDialog, toast } from '../ui.js';
import { sfx } from '../../shared/sfx.js';
import { auctionRender, auctionSignature, auctionBind, auctionActions } from './auction.js';
import { forgeRender, forgeSignature, forgeActions, forgeBind } from './forge.js';
import { decoRender, decoSignature, decoActions } from './deco.js';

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
    <div class="section-title">${chestIcon('gold', 1)} 광고 보상</div>
    ${adPanel}${extraPanel}
    <div class="section-title">${uiIcon('star', 1)} 나만의 보상</div>
    <div class="empty" style="text-align:left">단계마다 보상을 하나씩 정해 두세요. 셋 중 <b>하루에 한 번</b>만 쓸 수 있어요.${usedToday ? ' · 오늘은 이미 사용했어요.' : ''}</div>
    ${rewards}
    <div class="section-title">최근 기록</div>
    ${log ? `<ul class="log">${log}</ul>` : '<div class="empty">아직 기록이 없어요.</div>'}`;
}

const shopActions = {
  buy: async (el, ctx) => {
    const res = await ctx.act('shop/buy', { key: el.dataset.key });
    if (res.ok) {
      sfx('buy');
      if (el.dataset.key === 'potion') toast(`${uiIcon('heart', 1)} 체력 물약 사용! 작업표시줄 용사가 회복했어요.`);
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
    return JSON.stringify([state.hero.gold, state.hero.level, state.field && state.field.stage, state.daily && state.daily.ads, state.rewards, state.adx, state.raid && state.raid.tickets, [state.daily && state.daily.adBoost, state.daily && state.daily.adIdle, state.daily && state.daily.adRaid, state.daily && state.daily.adChest], Math.ceil(((state.adx && state.adx.boostUntil) || 0) / 60000) > Date.now() / 60000, state.daily && state.daily.myReward, state.log.slice(0, 15).map((l) => l.id)]);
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
