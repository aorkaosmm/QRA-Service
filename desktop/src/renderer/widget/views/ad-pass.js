// 일정 › 패스 › 광고 패스: 오늘 받을 수 있는 광고 보상 목록. 광고 패스가 있으면 광고 없이 바로 · 한 번에 받는다.
import { AD_PASS, adPassLeft } from '../../../core/pass.js';
import { AD_REWARD, AD_EXTRA, GEAR_SHOP, RARITIES, RARITY_ORDER, adChestFor, adBoostPct, adIdleMult } from '../../../core/constants.js';
import { watchAd, claimAllAds, adExtraState } from '../ads.js';
import { shopProduct, buyProduct, priceOf } from '../billing.js';
import { uiIcon, chestIcon } from '../../shared/sprite-canvas.js';
import { esc, confirmDialog, toast } from '../ui.js';

const fmt = (n) => Math.round(n).toLocaleString('ko-KR');
const md = (day) => `${Number(day.slice(5, 7))}/${Number(day.slice(8, 10))}`;

/** 오늘의 광고 보상 줄. left = 지금 받을 수 있는 횟수, all = 한 번에 받기에 들어가는지 */
export function adRows(ctx, now = Date.now()) {
  const s = ctx.state;
  const x = adExtraState(s, ctx.today, now);
  const used = Math.min(AD_REWARD.perDay, (s.daily && s.daily.ads) || 0);
  const gold = AD_REWARD.goldBase + AD_REWARD.goldPerStage * ((s.field && s.field.stage) || 1);
  const box = adChestFor(s.hero.level);
  const roll = GEAR_SHOP.rerolls - ((s.daily && s.daily.gearReroll) || 0);
  const next = used < 5 ? `다음: 골드 ${fmt(gold)}` : used === 5 ? `다음: 보석 조각 ${AD_REWARD.gems}` : used === 6 ? `다음: 달력조각 ${AD_REWARD.pieces} + ${box.name}` : '오늘 보상을 모두 받았어요';
  const boost = Math.round(adBoostPct(s.hero.level) * 100);
  const idle = Math.round(adIdleMult(s.hero.level) * 100);
  return [
    { type: 'ad/reward', icon: chestIcon(box.kind, 1), name: '광고 보상', of: AD_REWARD.perDay, left: AD_REWARD.perDay - used, desc: next, all: true },
    { type: 'ad/boost', icon: uiIcon('sword', 2), name: '사냥 부스터', of: AD_EXTRA.boost.perDay, left: x.boostLeft, desc: `${AD_EXTRA.boost.minutes}분 동안 사냥 경험치 · 드롭 +${boost}%${x.boostMin ? ` · ${x.boostMin}분 남음` : ''}`, all: true },
    { type: 'ad/raidTicket', icon: uiIcon('ticket', 2), name: '레이드 입장권 +1', of: AD_EXTRA.raid.perDay, left: x.raidFull ? 0 : x.raidLeft, desc: x.raidFull ? '입장권이 가득 차 있어요' : `지금 ${s.raid.tickets}장`, all: true },
    { type: 'ad/idle', icon: uiIcon('slime', 2), name: `자리 비운 동안 사냥 +${idle}%`, of: AD_EXTRA.idle.perDay, left: x.idle ? 1 : 0, desc: x.idle ? `경험치 +${fmt(x.idle.xp * adIdleMult(s.hero.level))} · 골드 +${fmt(x.idle.coins * adIdleMult(s.hero.level))}` : '4시간 넘게 비웠다가 열면 생겨요', all: true },
    { type: 'ad/chest', icon: chestIcon('gold', 1), name: '상자 하나 더', of: AD_EXTRA.chest.perDay, left: x.chest ? 1 : 0, desc: x.chest ? `「${esc(x.chest.label)}」 한 번 더 · 오늘 ${x.chestLeft}번 남음` : `레이드 · 필드 보스를 마치면 생겨요 · 오늘 ${Math.max(0, x.chestLeft)}번 남음`, all: true },
    { type: 'gearShop/reroll', icon: uiIcon('bag', 2), name: '장비 상인 물건 바꾸기', of: GEAR_SHOP.rerolls, left: roll, desc: '지금 물건이 사라져서 한 번에 받기에서는 빠져요', all: false, go: 'shop' },
    { type: 'ad/streak', icon: uiIcon('crown', 2), name: '연속 기록 지키기', of: 1, left: !x.streakCool && x.streakMissed ? 1 : 0, desc: x.streakCool ? `${x.streakCool}일 뒤에 다시 쓸 수 있어요` : x.streakMissed ? `어제 놓친 일일임무 ${x.streakMissed}개 · 7일에 한 번` : '어제 놓친 일일임무가 없어요', all: false },
  ];
}

export const adPassSignature = (ctx) => {
  const s = ctx.state;
  const d = s.daily || {};
  return [s.adPass, d.ads, d.adBoost, d.adRaid, d.adIdle, d.adChest, d.gearReroll, s.adx, s.raid.tickets, s.field.stage, s.hero.level];
};

export function adPassRender(ctx) {
  const s = ctx.state;
  const left = adPassLeft(s, ctx.today);
  const rows = adRows(ctx);
  const total = rows.filter((r) => r.all).reduce((n, r) => n + r.left, 0);
  const box = adChestFor(s.hero.level);
  const sum = Object.values(box.weights).reduce((a, b) => a + b, 0);
  const odds = RARITY_ORDER.filter((k) => box.weights[k]).map((k) => `<i class="t-${k}">${RARITIES[k].label} ${Math.round((box.weights[k] / sum) * 1000) / 10}%</i>`).join('');
  const sky = Array.from({ length: 12 }, (_, i) => `<i style="left:${(i * 41 + 7) % 100}%;top:${(i * 59 + 9) % 80}%;animation-delay:${(i % 5) * 0.4}s"></i>`).join('');
  return `
    <div class="ps-banner ap ${left ? 'on' : ''}">
      <div class="ps-sky">${sky}</div>
      <div class="ps-ban-in">
        <div class="ps-emblem">${uiIcon('pass', 4)}</div>
        <div class="ps-ban-tx">
          <div class="ps-kicker">${left ? `${md(s.adPass.until)}까지` : '30일 · 자동 결제 없음'}</div>
          <div class="ps-title">광고 패스</div>
          <div class="ps-sub">${left ? `${left}일 남음` : '광고 없이 보상을 바로'}</div>
        </div>
        <button class="ps-buy" data-act="ap-buy"><small>30일</small><b>${priceOf(AD_PASS)}</b><span>${left ? '더하기' : '패스 열기'}</span></button>
      </div>
      <button type="button" class="ps-now ap-all ${left && total ? 'go' : ''}" data-act="ap-all" ${left && !total ? 'disabled' : ''}><span class="ap-chest">${chestIcon('gold', 2)}</span><span><b>${left && !total ? '오늘 보상을 모두 받았어요' : '한 번에 모두 받기'}</b><small>${left && !total ? '내일 다시 채워져요' : `지금 받을 수 있는 보상 ${total}개`}</small></span><em>${left ? (total ? '받기' : uiIcon('check', 1)) : uiIcon('lock', 1)}</em></button>
      <div class="ap-perks"><span>${uiIcon('coin', 1)} 골드</span><span>${uiIcon('sword', 1)} 부스터</span><span>${uiIcon('ticket', 1)} 입장권</span><span>${uiIcon('piece', 1)} 달력조각</span></div>
    </div>
    <div class="section-title">${chestIcon('gold', 1)} 오늘의 광고 보상 <small class="muted">날마다 다시 채워져요</small></div>
    <div class="ad-panel adx ap-list">${rows.map((r) => `
      <div class="adx-row ${r.left > 0 ? 'can' : ''}"><div class="ico">${r.icon}</div><div class="info"><div class="nm">${r.name} <small>${r.left}/${r.of}</small></div><div class="ds">${r.desc}</div></div>
        <button class="btn small ${r.left > 0 ? 'primary' : ''}" data-act="ap-one" data-type="${r.type}" ${r.go ? `data-go="${r.go}"` : ''} ${r.left > 0 ? '' : 'disabled'}>${r.go ? '상점으로' : left ? '받기' : '광고 보기'}</button></div>`).join('')}
    </div>
    <div class="ps-odds"><div class="po-row"><b>${esc(box.name)}</b><span>7번째 광고 보상 · 장비 ${box.items}개</span><div>${odds}</div></div></div>
    <div class="ps-note small muted">보상과 하루 횟수는 광고를 볼 때와 똑같고, 광고를 보는 시간만 없어져요. 자동으로 다시 결제되지 않고, 기간이 남았을 때 또 사면 30일이 이어져요. 길드 주간 광고 상자에도 똑같이 세어요.</div>`;
}

async function buy(ctx) {
  const prod = await shopProduct(AD_PASS.productId);
  if (!prod) { toast('광고 패스는 Google Play에서 받은 안드로이드 앱에서 살 수 있어요.', { life: 3200 }); return; }
  const left = adPassLeft(ctx.state, ctx.today);
  const ok = await confirmDialog(`광고 패스 <b>${esc(prod.price)}</b> (30일)<br><small>${left ? `남은 ${left}일 뒤에 30일이 이어져요.` : '오늘부터 30일 동안 광고 없이 보상을 바로 받아요.'} 보상과 하루 횟수는 그대로예요. 자동으로 다시 결제되지 않아요. 상자 확률은 이 화면 아래에 있어요.</small>`, { ok: '결제하기' });
  if (ok) await buyProduct(ctx, AD_PASS.productId);
}

export const adPassActions = {
  'ap-buy': (_el, ctx) => buy(ctx),
  'ap-all': async (_el, ctx) => {
    if (!adPassLeft(ctx.state, ctx.today)) { await buy(ctx); return; }
    await claimAllAds(ctx);
  },
  'ap-one': async (el, ctx) => {
    if (el.dataset.go) { ctx.switchTab(el.dataset.go); return; }
    const t = el.dataset.type;
    const res = await watchAd(ctx, t);
    if (!res.ok) return;
    if (t === 'ad/boost') toast(`${uiIcon('sword', 1)} 사냥 부스터 켜짐!`);
    else if (t === 'ad/raidTicket') toast(`${uiIcon('ticket', 1)} 레이드 입장권 +1`);
    else if (t === 'ad/streak') toast(`${uiIcon('crown', 1)} 어제의 연속 기록을 지켰어요`);
  },
};
