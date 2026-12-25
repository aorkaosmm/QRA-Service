// 구글 캘린더 등 휴대폰 캘린더 불러오기 화면. 안드로이드 앱이 window.CalendaCal(읽기 전용)을 넣어 준다.
// 켬 · 고른 캘린더는 이 기기에만 적는다 (캘린더 번호가 기기마다 다르다). 불러온 일정은 앱 일정으로 저장된다.
import { CAL_IMPORT, importRows } from '../../core/cal-import.js';
import { addDays } from '../../core/dates.js';
import { openModal, confirmDialog, toast, esc } from './ui.js';

const KEY = 'calendar_rpg_calimport';
const native = () => (typeof window !== 'undefined' && window.CalendaCal) || null;
export const calAvailable = () => Boolean(native());

export function calPrefs() {
  let p = null;
  try { p = JSON.parse(localStorage.getItem(KEY)); } catch { p = null; }
  return { on: Boolean(p && p.on), ids: p && Array.isArray(p.ids) ? p.ids.map(String) : [], dev: (p && p.dev) || '' };
}
function savePrefs(p) {
  const dev = p.dev || `dev_${Math.random().toString(36).slice(2, 10)}`;
  try { localStorage.setItem(KEY, JSON.stringify({ ...p, dev })); } catch { /* 저장 못 하면 다음에 다시 고른다 */ }
  return { ...p, dev };
}
/** 공휴일 · 생일 달력은 처음에 빼 둔다 (하루에도 여러 개씩 들어와 달력이 복잡해진다) */
const isExtra = (c) => /#(holiday|contacts)|holiday@|birthday/i.test(`${c.owner || ''}`) || /공휴일|휴일|생일|holiday|birthday/i.test(c.name || '');

let lastSync = 0;
/** 고른 캘린더와 앱 일정을 맞춘다. quiet = 앱을 열 때 조용히 (5분에 한 번) */
export async function syncCalendar(ctx, { quiet = true } = {}) {
  const cal = native();
  const p = calPrefs();
  if (!cal || !p.on) return null;
  if (quiet && Date.now() - lastSync < 5 * 60 * 1000) return null;
  try {
    if (!(await cal.status()).granted) return null;
    const from = addDays(ctx.today, -CAL_IMPORT.daysBack);
    const to = addDays(ctx.today, CAL_IMPORT.daysAhead);
    const rows = p.ids.length ? await cal.events(new Date(`${from}T00:00:00`).getTime(), new Date(`${to}T23:59:59`).getTime(), p.ids) : [];
    lastSync = Date.now();
    const events = importRows(rows).filter((e) => e.date >= from && e.date <= to);
    // 너무 많으면 가까운 날부터. 그 뒤 날짜는 건드리지 않는다 (없어진 것으로 잘못 지우지 않게)
    const cut = events.length > CAL_IMPORT.max ? events.slice(0, CAL_IMPORT.max) : events;
    const last = cut.length < events.length ? addDays(cut[cut.length - 1].date, -1) : to;
    const res = await ctx.act('cal/sync', { dev: p.dev, events: cut, from, to: last < from ? from : last });
    if (!res || !res.ok) return null;
    const ev = (res.events || []).find((e) => e.type === 'calSync');
    return ev || { added: 0, removed: 0 };
  } catch {
    if (!quiet) toast('캘린더를 읽지 못했어요. 잠시 뒤 다시 눌러 주세요.', { kind: 'error' });
    return null;
  }
}

export async function openCalImport(ctx) {
  const cal = native();
  if (!cal) return;
  let granted = false;
  try { granted = (await cal.status()).granted; } catch { granted = false; }
  if (!granted) {
    const go = await confirmDialog(`휴대폰에 있는 <b>구글 캘린더</b> 일정을 불러올까요?<br><small>제목 · 날짜 · 시각만 읽고, 원래 캘린더는 고치지 않아요. 불러온 일정은 앱 일정과 똑같이 저장돼서 서버 계정에도 맞춰져요. 언제든 끌 수 있어요.</small>`, { ok: '계속' });
    if (!go) return;
    try { granted = (await cal.ask()).granted; } catch { granted = false; }
    if (!granted) { toast('캘린더 권한이 꺼져 있어요. 휴대폰 설정 › 앱 › CalendaRPG › 권한에서 켤 수 있어요.', { kind: 'error', life: 4200 }); return; }
  }
  let list = [];
  try { list = await cal.calendars(); } catch { list = []; }
  if (!list.length) { toast('휴대폰에 캘린더가 없어요. 휴대폰 설정에서 구글 계정의 캘린더 동기화를 켜 주세요.', { kind: 'error', life: 4200 }); return; }
  const p = calPrefs();
  const picked = (c) => (p.on ? p.ids.includes(String(c.id)) : c.visible && !isExtra(c));
  openModal(`<h3>불러올 캘린더</h3>
    <div class="cal-pick">${list.map((c, i) => `<label class="cal-row"><input type="checkbox" id="cal-pick-${i}" value="${esc(c.id)}" ${picked(c) ? 'checked' : ''}><span><b>${esc(c.name || '이름 없는 캘린더')}</b><small>${esc(c.account || '')}</small></span></label>`).join('')}</div>
    <p class="muted small">지난 ${CAL_IMPORT.daysBack}일부터 앞으로 ${CAL_IMPORT.daysAhead}일까지 불러오고, 앱을 열 때마다 새로 맞춰요.</p>
    <div class="modal-actions">${p.on ? '<button type="button" class="btn danger" data-a="off">끄기</button>' : ''}<button type="button" class="btn primary" data-a="go">불러오기</button></div>`, (el, close) => {
    el.querySelector('[data-a=go]').addEventListener('click', async () => {
      const ids = [...el.querySelectorAll('.cal-row input:checked')].map((x) => x.value);
      if (!ids.length) { toast('캘린더를 하나 이상 골라 주세요.'); return; }
      close();
      savePrefs({ ...p, on: true, ids });
      const r = await syncCalendar(ctx, { quiet: false });
      if (r) toast(`캘린더 일정 ${r.added}개를 불러왔어요`, { life: 2600 });
      ctx.rerender(true);
    });
    const off = el.querySelector('[data-a=off]');
    if (off) off.addEventListener('click', async () => {
      close();
      savePrefs({ ...p, on: false, ids: [] });
      const r = await ctx.act('cal/clear', {});
      if (r && r.ok) toast('캘린더 불러오기를 껐어요. 완료한 일정은 남겨 뒀어요.');
      ctx.rerender(true);
    });
  });
}
