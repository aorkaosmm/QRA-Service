// 캘린더 패스 결제: 안드로이드 앱이 window.CalendaBilling(Google Play 결제)을 넣어 준다.
// 순서: 결제 완료 → 엔진에 패스 지급(결제 토큰 기록) → 소비 처리. 중간에 꺼져도 다음 실행 때 남은 결제를 찾아 지급한다.
import { PASS } from '../../core/pass.js';
import { toast } from './ui.js';

const billing = () => (typeof window !== 'undefined' && window.CalendaBilling) || null;

async function settle(ctx, purchase) {
  const res = await ctx.act('pass/buy', { token: purchase.token });
  if (!res.ok) return false;
  if (ctx.sync) await Promise.resolve(ctx.sync.flush()).catch(() => {});
  await billing().consume(purchase.token).catch(() => false);
  return true;
}

/** 이 기기에서 실제 결제를 할 수 있으면 { price }, 아니면 null (Play 에 상품이 없거나 Windows · 웹) */
export async function passProduct() {
  const b = billing();
  if (!b) return null;
  try { return await b.product(PASS.productId); } catch { return null; }
}

export async function buyPass(ctx) {
  const r = await billing().buy(PASS.productId).catch(() => ({ status: 'error' }));
  if (r.status === 'ok') return settle(ctx, r);
  if (r.status === 'pending') toast('결제 승인을 기다리고 있어요. 승인되면 패스가 저절로 열려요.', { life: 4000 });
  else if (r.status === 'owned') return restorePass(ctx);
  else if (r.status !== 'cancelled') toast('결제를 마치지 못했어요. 잠시 뒤 다시 시도해 주세요.', { kind: 'error' });
  return false;
}

let restoring = false;
/** 결제했지만 아직 지급하지 못한 패스 찾기 (앱 시작 · 다시 열 때) */
export async function restorePass(ctx) {
  const b = billing();
  if (!b || restoring) return false;
  restoring = true;
  try {
    let any = false;
    for (const p of await b.unfinished()) if (p.product === PASS.productId) any = (await settle(ctx, p)) || any;
    return any;
  } catch { return false; } finally { restoring = false; }
}
