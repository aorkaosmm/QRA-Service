// 월간 캘린더 패스: 30일 출석판.
// - 누구나: 매일 출석하면 무료 보상 (골드 · 보석 조각 · 10일마다 달력조각)
// - 패스(3,900원): 매일 달력조각 1개 + 그날 보상, 그리고 개근 단계(7 · 14 · 21 · 30일) 보상
// - 개근 = 1일부터 그날까지 빠진 날이 없음. 빠진 날은 결석-출석권으로 메운다 (패스 15일 보상 · 레이드 3%)
// - 한정 테마는 패스를 사면 바로 받는다. 14일 개근 한정 싸인펜 색 · 30일 개근 한정 글꼴도 한 번 받으면 계속 가진다. 이미 가진 것은 달력조각으로 바꿔 준다
import { addDays, diffDays } from './dates.js';

export const PASS = { price: 3900, priceLabel: '3,900원', days: 30, productId: 'calendar_pass_30', raidTicketChance: 0.03 };
/** 한정 꾸미기는 한 번 받으면 계속 가진다 (예전에는 30일). 저장에는 끝나지 않는 날짜로 적는다 */
export const LIMITED_FOREVER = '9999-12-31';
/** 이미 가진 한정 꾸미기를 또 받으면 대신 주는 달력조각 */
export const LIMITED_DUP_PIECES = { markerColor: 5, font: 5, theme: 10 };

/** 무료 줄: 골드 (10일 단위로 조금씩 늘어난다) · 5일마다 랜덤 보석 조각 3 · 10일마다 달력조각 1 */
export function passFree(d) {
  if (d % 10 === 0) return { pieces: 1 };
  if (d % 5 === 0) return { gemsRand: 3 };
  return { gold: d <= 10 ? 300 : d <= 20 ? 400 : 500 };
}
const PAID_CYCLE = [{ gold: 2000 }, { gemsEach: 3 }, { gold: 2000 }, { raid: 1 }, { gold: 3000 }, { gemsEach: 5 }, { chest: 'treasure' }];
/** 패스 줄: 매일 달력조각 1 + 그날 보상 (10 · 20일 룬, 15일 결석-출석권, 30일 황금 보물 상자) */
export function passPaid(d) {
  const extra = d === 15 ? { ticket: 1 } : d === 10 || d === 20 ? { rune: 1 } : d === 30 ? { chest: 'gold' } : PAID_CYCLE[(d - 1) % 7];
  return { pieces: 1, ...extra };
}
/** 패스를 사면 바로 받는 것 (개근 조건 없음) */
export const PASS_INSTANT = { label: '한정 테마 「겨울 별자리」', reward: { deco: ['theme:passwinter'] } };
/** 개근 단계 보상 (패스 전용) */
export const PASS_MILESTONES = [
  { d: 7, label: '황금 보물 상자 + 달력조각 3', reward: { chest: 'gold', pieces: 3 } },
  { d: 14, label: '한정 싸인펜 색 + 보석 조각 각 10', reward: { deco: ['markerColor:passmint'], gemsEach: 10 } },
  { d: 21, label: '레이드 입장권 3 + 룬 2', reward: { raid: 3, rune: 2 } },
  { d: 30, label: '한정 글꼴 + 달력조각 10', reward: { deco: ['font:passdohyeon'], pieces: 10 } },
];

/**
 * 광고 패스 (3,900원 · 30일): 광고를 보지 않고 광고 보상을 바로 받는다. 보상 양 · 하루 횟수는 그대로.
 * 또 사면 남은 기간 뒤에 30일이 이어진다. until = 쓸 수 있는 마지막 날
 */
export const AD_PASS = { price: 3900, priceLabel: '3,900원', days: 30, productId: 'ad_pass_30' };
export const emptyAdPass = () => ({ until: null, tokens: [] });
/** 광고 패스 남은 날 (오늘 포함, 없으면 0) */
export const adPassLeft = (s, today) => {
  const until = s && s.adPass && s.adPass.until;
  return until && until >= today ? diffDays(today, until) + 1 : 0;
};

export const emptyPass = (today) => ({ start: today, bought: false, att: {}, paid: {}, ms: {}, tickets: 0, season: 1 });

/** 오늘이 시즌 며칠째인지 (1 ~ 30) */
export function passDay(pass, today) {
  const a = new Date(`${pass.start}T00:00:00Z`).getTime();
  const b = new Date(`${today}T00:00:00Z`).getTime();
  return Math.floor((b - a) / 86400000) + 1;
}
export const passEnd = (pass) => addDays(pass.start, PASS.days - 1);

/** 1일부터 n일까지 빠진 날 없이 출석(또는 메움)했나 */
export function passStreakTo(pass, n) {
  for (let d = 1; d <= n; d++) if (!pass.att[d]) return false;
  return true;
}
/** 지금까지 이어진 개근 일수 */
export function passStreak(pass, today) {
  const now = Math.min(PASS.days, passDay(pass, today));
  let n = 0;
  for (let d = 1; d <= now; d++) { if (!pass.att[d]) break; n = d; }
  return n;
}

/** 보상 한 줄 글자 */
export function passRewardText(r) {
  const out = [];
  if (r.pieces) out.push(`달력조각 ${r.pieces}`);
  if (r.gold) out.push(`골드 ${r.gold.toLocaleString('ko-KR')}`);
  if (r.gemsEach) out.push(`보석 조각 각 ${r.gemsEach}`);
  if (r.gemsRand) out.push(`랜덤 보석 조각 ${r.gemsRand}`);
  if (r.chest) out.push(r.chest === 'gold' ? '황금 보물 상자' : '보물 상자');
  if (r.raid) out.push(`레이드 입장권 ${r.raid}`);
  if (r.rune) out.push(`룬 ${r.rune}`);
  if (r.ticket) out.push(`결석-출석권 ${r.ticket}`);
  if (r.deco) out.push(r.deco.map((k) => ({ theme: '한정 테마', font: '한정 글꼴' }[k.split(':')[0]] || '한정 싸인펜 색')).join(' · '));
  return out.join(' · ');
}
