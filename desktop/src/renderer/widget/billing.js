// 인앱 결제 (캘린더 패스 · 광고 패스): 안드로이드 앱이 window.CalendaBilling(Google Play 결제)을 넣어 준다.
// 순서: 결제 완료 → 엔진에 지급(결제 토큰 기록) → 소비 처리. 중간에 꺼져도 다음 실행 때 남은 결제를 찾아 지급한다.
import { PASS, AD_PASS } from '../../core/pass.js';
import { toast } from './ui.js';

const billing = () => (typeof window !== 'undefined' && window.CalendaBilling) || null;
/** 상품 → 지급하는 엔진 동작 */
const GRANT = { [PASS.productId]: 'pass/buy', [AD_PASS.productId]: 'adPass/buy' };

async function settle(ctx, product, token) {
  const res = await ctx.act(GRANT[product], { token });
  if (!res.ok) return false;
  if (ctx.sync) await Promise.resolve(ctx.sync.flush()).catch(() => {});
  await billing().consume(token).catch(() => false);
  return true;
}

/** 이 기기에서 실제 결제를 할 수 있으면 { price }, 아니면 null (Play 에 상품이 없거나 Windows · 웹) */
export async function shopProduct(id = PASS.productId) {
  const b = billing();
  if (!b) return null;
  try { return await b.product(id); } catch { return null; }
}

/** 화면에 적는 가격: Play 가 알려 준 그 나라 가격, 아직 모르면 기본 (한국 가격) */
const prices = new Map();
export const priceOf = (def) => prices.get(def.productId) || def.priceLabel;
let asked = false;
export function loadPrices(ctx) {
  if (asked || !billing()) return;
  asked = true;
  Promise.all([PASS, AD_PASS].map(async (d) => {
    const p = await shopProduct(d.productId);
    if (p && p.price) prices.set(d.productId, p.price);
    return Boolean(p && p.price);
  })).then((ok) => { if (ok.some(Boolean)) ctx.rerender(true); if (!ok.every(Boolean)) asked = false; }).catch(() => { asked = false; });
}

export async function buyProduct(ctx, id = PASS.productId) {
  let r = { status: 'error' };
  try { r = await billing().buy(id); } catch { /* 아래에서 안내 */ }
  if (r.status === 'ok') return settle(ctx, id, r.token);
  if (r.status === 'pending') toast('결제 승인을 기다리고 있어요. 승인되면 저절로 열려요.', { life: 4000 });
  else if (r.status === 'owned') return restorePass(ctx);
  else if (r.status !== 'cancelled') toast('결제를 마치지 못했어요. 잠시 뒤 다시 시도해 주세요.', { kind: 'error' });
  return false;
}

let restoring = false;
/** 결제했지만 아직 지급하지 못한 것 찾기 (앱 시작 · 다시 열 때) */
export async function restorePass(ctx) {
  const b = billing();
  if (!b || restoring) return false;
  restoring = true;
  try {
    let any = false;
    for (const p of await b.unfinished()) if (GRANT[p.product]) any = (await settle(ctx, p.product, p.token)) || any;
    return any;
  } catch { return false; } finally { restoring = false; }
}
