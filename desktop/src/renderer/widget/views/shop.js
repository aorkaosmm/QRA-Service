// 상점 · 경매장 · 대장간 · 꾸미기: 아래 탭 묶음의 작은 탭 하나씩 (용사 › 대장간 · 상점 · 경매장, 일정 › 꾸미기)
import { SHOP, MY_REWARD_TIERS, RARITIES, RARITY_ORDER } from '../../../core/constants.js';
import { uiIcon, shopIcon } from '../../shared/sprite-canvas.js';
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
    return JSON.stringify([state.hero.gold, state.rewards, state.daily && state.daily.myReward, state.log.slice(0, 15).map((l) => l.id)]);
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
