// 보상형 광고 공통: 네이티브 광고(AdMob)가 붙으면 window.CalendaAds.show() 로 끝까지 본 뒤에만 엔진 동작을 보낸다.
// show() 는 'ok' | 'closed' | 'nofill' | 'error' | 'busy'. 광고가 없는 곳(Windows · 웹)은 테스트 기간에만 바로 보상.
import { TEST_PERIOD } from '../../core/engine.js';
import { AD_EXTRA, RAID } from '../../core/constants.js';
import { addDays, diffDays } from '../../core/dates.js';
import { adPassLeft } from '../../core/pass.js';
import { isDailyScheduled, isDailyDone } from '../../core/selectors.js';
import { toast, confirmDialog } from './ui.js';
import { sfx } from '../shared/sfx.js';

/** 광고를 못 봤을 때 안내. code 는 애드몹 오류 번호 (0 내부 · 1 잘못된 요청 · 2 인터넷 · 3 보여 줄 광고 없음) */
export function adFailText(status, code) {
  if (status === 'closed') return '광고를 끝까지 봐야 보상을 받아요.';
  if (code === 2) return '인터넷 연결을 확인하고 다시 눌러 주세요. (광고 코드 2)';
  const tail = Number.isInteger(code) && code >= 0 ? ` (광고 코드 ${code})` : '';
  if (status === 'nofill') return `지금은 보여 줄 광고가 없어요. 잠시 뒤 다시 눌러 주세요.${tail}`;
  return `광고를 불러오지 못했어요. 잠시 뒤 다시 눌러 주세요.${tail}`;
}

/** 광고 패스를 쓰는 중인가 (광고 없이 바로 받는다) */
export const adFree = (ctx) => adPassLeft(ctx.state, ctx.today) > 0;

/** 길드에 있으면 길드 주간 광고 합계에 n번 더한다 (실패해도 보상과는 상관없음) */
async function countForGuild(ctx, n = 1) {
  if (!ctx.live || typeof ctx.live.guildAdAdd !== 'function') return;
  for (let i = 0; i < n; i++) { try { await ctx.live.guildAdAdd(); } catch { return; } }
}

/** 광고 패스: 받을 수 있는 광고 보상을 한 번에 */
export async function claimAllAds(ctx) {
  const res = await ctx.act('ad/all', {});
  if (res.ok) {
    sfx('buy');
    const ev = (res.events || []).find((e) => e.type === 'adAll');
    countForGuild(ctx, ev ? ev.n : 1);
  }
  return res;
}

export async function watchAd(ctx, type, payload = {}) {
  const ads = typeof window !== 'undefined' ? window.CalendaAds : null;
  if (adFree(ctx)) { /* 광고 패스: 광고 없이 바로 */ } else if (ads && typeof ads.show === 'function') {
    let r = 'error';
    try { r = await ads.show(); } catch { r = 'error'; }
    if (r !== 'ok') {
      if (r !== 'busy') toast(adFailText(r, ads.last && ads.last.code));
      return { ok: false };
    }
  } else if (!TEST_PERIOD) {
    toast('광고는 앱 출시와 함께 열려요.');
    return { ok: false };
  }
  const res = await ctx.act(type, payload);
  if (res.ok) {
    sfx('buy');
    countForGuild(ctx);
  }
  return res;
}

/** 광고 보고 상자 하나 더: 레이드 · 필드 보스 보상 뒤에 묻는다 (오늘 남았을 때만) */
export async function offerExtraChest(ctx) {
  const s = ctx.state;
  const o = s.adx && s.adx.chest;
  const left = AD_EXTRA.chest.perDay - ((s.daily && s.daily.adChest) || 0);
  if (!o || o.day !== ctx.today || left <= 0) return;
  const yes = await confirmDialog(`${adFree(ctx) ? '' : '광고를 보고 '}「${o.label}」을(를) 한 번 더 열까요? (오늘 ${left}번 남음)`, { ok: adFree(ctx) ? '바로 받기' : '광고 보고 받기' });
  if (yes) await watchAd(ctx, 'ad/chest');
}

/** 상점 · 사냥터 화면에 보여 줄 광고 상태 */
export function adExtraState(s, today, now = Date.now()) {
  const d = s.daily || {};
  const adx = s.adx || {};
  const y = addDays(today, -1);
  const missed = (s.dailies || []).filter((x) => isDailyScheduled(x, y) && !isDailyDone(x, y) && !(x.history && x.history[y] && x.history[y].saved)).length;
  const coolLeft = adx.streakSavedOn ? Math.max(0, AD_EXTRA.streak.everyDays - diffDays(adx.streakSavedOn, today)) : 0;
  return {
    boostLeft: AD_EXTRA.boost.perDay - (d.adBoost || 0),
    boostMin: Math.max(0, Math.ceil(((adx.boostUntil || 0) - now) / 60000)),
    idle: adx.idle && adx.idle.day === today && !(d.adIdle >= AD_EXTRA.idle.perDay) ? adx.idle : null,
    raidLeft: Math.max(0, AD_EXTRA.raid.perDay - (d.adRaid || 0)),
    raidFull: (s.raid && s.raid.tickets) >= RAID.ticketMax,
    chest: adx.chest && adx.chest.day === today && (d.adChest || 0) < AD_EXTRA.chest.perDay ? adx.chest : null,
    chestLeft: AD_EXTRA.chest.perDay - (d.adChest || 0),
    streakMissed: missed,
    streakCool: coolLeft,
  };
}
