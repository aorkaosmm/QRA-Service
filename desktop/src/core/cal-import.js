// 휴대폰 캘린더(구글 캘린더 등) 일정 불러오기: 기기에서 읽은 줄을 앱 일정 모양으로 바꾼다. 읽기만 하고 원래 캘린더는 고치지 않는다.
// 제목 · 날짜 · 시각만 가져온다 (설명 · 장소 · 참석자는 읽지 않는다).
import { addDays } from './dates.js';

export const CAL_IMPORT = { daysBack: 7, daysAhead: 180, max: 400, skipMax: 500 };

const pad = (n) => String(n).padStart(2, '0');
const localDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const utcDay = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const localTime = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

/**
 * rows: [{ title, begin(ms), end(ms), allDay }] → [{ k, title, date, endDate, time, endTime }]
 * k 는 기기가 달라도 같은 일정이면 같은 값 (날짜 | 시각 | 제목) → 휴대폰 두 대에서 불러와도 겹치지 않는다.
 */
export function importRows(rows) {
  const out = new Map();
  for (const r of Array.isArray(rows) ? rows : []) {
    const begin = Number(r && r.begin);
    if (!Number.isFinite(begin) || begin <= 0) continue;
    const end = Math.max(begin, Number(r.end) || begin);
    const title = (String(r.title || '').replace(/\s+/g, ' ').trim() || '(제목 없음)').slice(0, 60);
    const b = new Date(begin);
    const e = new Date(end);
    let ev;
    if (r.allDay) {
      // 종일 일정은 UTC 자정 기준이고, 끝은 다음 날 0시로 온다
      const date = utcDay(b);
      const last = end > begin ? addDays(utcDay(e), -1) : date;
      ev = { title, date, endDate: last < date ? date : last, time: null, endTime: null };
    } else {
      const date = localDay(b);
      const last = end > begin && e.getHours() === 0 && e.getMinutes() === 0 ? addDays(localDay(e), -1) : localDay(e);
      ev = { title, date, endDate: last < date ? date : last, time: localTime(b), endTime: end > begin ? localTime(e) : null };
    }
    ev.k = `${ev.date}|${ev.time || ''}|${title}`;
    if (!out.has(ev.k)) out.set(ev.k, ev);
  }
  return [...out.values()].sort((x, y) => (x.k < y.k ? -1 : 1));
}
