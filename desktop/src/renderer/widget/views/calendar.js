// 캘린더 (일정 › 캘린더): 월간 달력(여러 날 일정은 이어진 막대) + 선택한 날의 목록
// 날짜 칸을 누르면: 일정이 없는 날 → 바로 일정 추가 창, 일정이 있는 날 → 그날 일정 목록 창(◀ ▶ · 좌우로 밀어 다른 날)
// 일정 막대를 누르면 그 일정을 바로 연다
import { WEEKDAYS_KO } from '../../../core/constants.js';
import {
  monthSummary, dailiesForDay, isDailyDone, isTaskDone, weekSegments, taskColor, taskDuration,
} from '../../../core/selectors.js';
import { addDays, formatKo, parseKey } from '../../../core/dates.js';
import { holidayName as holName } from '../../../core/holidays.js';
import { uiIcon, catIcon } from '../../shared/sprite-canvas.js';
import { esc, openModal } from '../ui.js';
import { clickFx } from '../click-fx.js';
import { taskRow, dailyRow, rowActions } from './rows.js';
import { openTaskForm, openDailyForm } from '../forms.js';
import { markText, paintDeco } from '../deco-look.js';

const MAX_LANES = 3;

/** 막대 위 글자색: 밝은 색 위에는 진한 글자 */
function textOn(hex) {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.62 ? '#1a1423' : '#ffffff';
}

const md = (key) => {
  const d = parseKey(key);
  return `${d.getMonth() + 1}/${d.getDate()}`;
};

export const calendarView = {
  // 달력 꾸미기(테마 · 글꼴 · 글색 · 싸인펜)를 이 화면에 입힌다 (widget.js 의 renderView)
  deco: true,
  signature(ctx) {
    const { state, ui } = ctx;
    return JSON.stringify([ctx.today, ui.month, ui.selected, ui.compact, state.tasks, state.groups,
      state.dailies.map((d) => [d.id, d.title, d.days, d.time, d.category, d.history]), state.perfectDays, state.deco.use]);
  },

  render(ctx) {
    const { state, ui, today } = ctx;
    const { y, m } = ui.month;
    const cells = monthSummary(state, y, m);
    const sel = ui.selected;
    const compact = ui.compact;
    const weeks = [];
    for (let w = 0; w < 6; w++) weeks.push(cells.slice(w * 7, w * 7 + 7));

    const grid = weeks.map((week) => {
      const days = week.map((c) => c.day);
      const segs = weekSegments(state, days);
      const hidden = new Array(7).fill(0);
      for (const s of segs) if (s.lane >= MAX_LANES) for (let c = s.c1; c <= s.c2; c++) hidden[c]++;

      const dayCells = week.map((c, i) => {
        const d = parseKey(c.day);
        const wd = d.getDay();
        const cls = [
          'cal-day',
          c.inMonth ? '' : 'out',
          c.day === today ? 'today' : '',
          c.day === sel ? 'sel' : '',
          wd === 0 ? 'sun' : wd === 6 ? 'sat' : '',
          c.holiday ? 'hol' : '',
        ].join(' ');
        const ratio = c.dailyTotal ? c.dailyDone / c.dailyTotal : 0;
        const prog = c.day <= today && c.dailyTotal && c.dailyDone ? `<div class="prog"><i style="width:${Math.round(ratio * 100)}%"></i></div>` : '';
        return `<div class="${cls}" style="grid-column:${i + 1}" data-act="select-day" data-day="${c.day}" title="${c.holiday ? esc(c.holiday) : ''}">
          <div class="cal-dhead"><span class="num">${d.getDate()}</span>${c.holiday && !compact ? `<span class="hol-name">${esc(c.holiday)}</span>` : ''}</div>
          ${prog}${c.perfect ? `<span class="crown">${uiIcon('crown', 1)}</span>` : ''}
        </div>`;
      }).join('');

      const bars = segs.filter((s) => s.lane < MAX_LANES).map((s) => {
        const color = taskColor(state, s.task);
        const multi = taskDuration(s.task) > 0;
        const cls = [
          'cal-bar',
          multi ? 'multi' : 'single',
          s.done ? 'done' : '',
          s.contLeft ? 'cont-l' : '',
          s.contRight ? 'cont-r' : '',
        ].join(' ');
        const label = multi ? `${s.task.title} (${md(s.start)}~${md(s.end)})` : s.task.title;
        return `<div class="${cls}" style="grid-column:${s.c1 + 1} / ${s.c2 + 2};grid-row:${s.lane + 2};--c:${color};--on:${textOn(color)}" data-act="bar" data-id="${esc(s.task.id)}" title="${esc(label)}">${compact ? '' : markText(esc(s.task.title))}</div>`;
      }).join('');

      const more = hidden.map((n, i) => (n
        ? `<div class="cal-more" style="grid-column:${i + 1};grid-row:${MAX_LANES + 2}" data-act="day-list" data-day="${days[i]}" title="이날 일정 모두 보기">+${n}</div>`
        : '')).join('');

      return `<div class="cal-wk">${dayCells}${bars}${more}</div>`;
    }).join('');

    return `
      <div class="cal-head">
        <button class="icon-btn" data-act="month" data-d="-1" title="이전 달">◀</button>
        <div class="title" data-act="month-today" title="이번 달로">${y}년 ${m + 1}월</div>
        <button class="icon-btn" data-act="month" data-d="1" title="다음 달">▶</button>
        <button class="btn small ghost" data-act="toggle-compact" title="칸 보기 전환">${compact ? '자세히' : '간단히'}</button>
        <button class="btn small" data-act="go-today">오늘</button>
      </div>
      <div class="cal-week">${WEEKDAYS_KO.map((w) => `<div>${w}</div>`).join('')}</div>
      <div class="cal-grid ${compact ? 'cal-compact' : ''}">${grid}</div>
      ${dayList(ctx, sel)}`;
  },

  actions: {
    // 날짜 칸(빈 곳 · 날짜 숫자): 빈 날이면 바로 추가 창, 일정이 있으면 그날 목록 창
    'select-day': (el, ctx, e) => {
      clickFx(ctx.state.deco && ctx.state.deco.use.click, e && Number.isFinite(e.clientX) && e.clientX ? { x: e.clientX, y: e.clientY } : el);
      openDay(ctx, el.dataset.day);
    },
    // +N 더보기: 그날 목록 창
    'day-list': (el, ctx) => {
      selectDay(ctx, el.dataset.day);
      openDaySheet(ctx, el.dataset.day);
    },
    // 일정 막대: 누른 자리의 날짜를 고르고 그 일정을 바로 연다 (수정 창)
    bar: (el, ctx, e) => {
      if (e && e.clientX) clickFx(ctx.state.deco && ctx.state.deco.use.click, { x: e.clientX, y: e.clientY });
      const day = dayUnder(el, e);
      if (day) selectDay(ctx, day);
      const task = ctx.state.tasks.find((t) => t.id === el.dataset.id);
      if (task) openTaskForm(ctx, { task });
      else if (day) openDay(ctx, day);
    },
    month: (el, ctx) => {
      const { y, m } = ctx.ui.month;
      const d = new Date(y, m + Number(el.dataset.d), 1);
      ctx.ui.month = { y: d.getFullYear(), m: d.getMonth() };
      ctx.rerender(true);
    },
    'month-today': (_el, ctx) => {
      const t = parseKey(ctx.today);
      ctx.ui.month = { y: t.getFullYear(), m: t.getMonth() };
      ctx.rerender(true);
    },
    'go-today': (_el, ctx) => {
      const t = parseKey(ctx.today);
      ctx.ui.month = { y: t.getFullYear(), m: t.getMonth() };
      ctx.ui.selected = ctx.today;
      ctx.rerender(true);
    },
    'toggle-compact': (_el, ctx) => {
      ctx.ui.compact = !ctx.ui.compact;
      ctx.saveUi();
      ctx.rerender(true);
    },
    'add-on-day': (el, ctx) => openTaskForm(ctx, { date: el.dataset.day, type: 'event' }),
  },

  onWheel(e, ctx) {
    const grid = e.target.closest('.cal-grid');
    if (!grid) return false;
    e.preventDefault();
    const { y, m } = ctx.ui.month;
    const d = new Date(y, m + (e.deltaY > 0 ? 1 : -1), 1);
    ctx.ui.month = { y: d.getFullYear(), m: d.getMonth() };
    ctx.rerender(true);
    return true;
  },
};

function selectDay(ctx, day) {
  ctx.ui.selected = day;
  const d = parseKey(day);
  if (d.getMonth() !== ctx.ui.month.m || d.getFullYear() !== ctx.ui.month.y) ctx.ui.month = { y: d.getFullYear(), m: d.getMonth() };
  ctx.rerender(true);
}

/** 막대 위에서 누른 자리의 날짜 (막대는 여러 날에 걸칠 수 있다) */
function dayUnder(bar, e) {
  const wk = bar.closest('.cal-wk');
  if (!wk) return null;
  const rect = wk.getBoundingClientRect();
  const col = Math.min(6, Math.max(0, Math.floor(((e ? e.clientX : rect.left) - rect.left) / (rect.width / 7))));
  const cell = wk.querySelectorAll('.cal-day')[col];
  return cell ? cell.dataset.day : null;
}

/** 날짜를 눌렀을 때: 고르고, 일정이 없으면 바로 추가 창 · 있으면 그날 목록 창 */
function openDay(ctx, day) {
  selectDay(ctx, day);
  if (ctx.tasksFor(day).length) openDaySheet(ctx, day);
  else openTaskForm(ctx, { date: day, type: 'event' });
}

/** 목록 창 머리: 날짜 · 오늘 · 공휴일 · 일정 수 */
function sheetHead(ctx, day) {
  const tasks = ctx.tasksFor(day);
  const done = tasks.filter((t) => isTaskDone(t, day)).length;
  const hol = holName(day);
  const count = tasks.length ? `일정 ${tasks.length}개${done ? ` · 완료 ${done}` : ''}` : '일정 없음';
  return `<b class="ds-date">${formatKo(day)}</b>${day === ctx.today ? '<span class="ds-today">오늘</span>' : ''}
    <small>${hol ? `<span class="hol">${esc(hol)}</span> · ` : ''}${count}</small>`;
}

/**
 * 그날 일정 목록 창. 고른 날부터 보여 주고 ◀ ▶ · 좌우로 밀기 · ← → 키로 다른 날로 넘긴다 (뒤의 달력도 같은 날을 고른다).
 * 줄을 누르면 수정 창, [일정 추가]는 이 날짜로 추가 창. 그 창을 닫으면 이 목록으로 돌아온다.
 */
function openDaySheet(ctx, startDay) {
  let day = startDay;
  let modal = null;
  let close = () => {};
  // 수정 · 추가 창을 닫은 뒤 이 목록으로 돌아오기 (그 창의 저장 처리가 끝난 다음에)
  const back = () => setTimeout(() => {
    selectDay(ctx, day);
    openDaySheet(ctx, day);
  }, 0);
  // 사냥터 보고 등으로 상태가 자주 바뀌어도 이 날의 내용이 그대로면 다시 그리지 않는다 (누르는 중인 줄이 바뀌지 않게)
  let lastSig = null;
  const sigOf = () => {
    const { state } = ctx;
    return JSON.stringify([day, ctx.today, state.tasks, state.groups, state.perfectDays[day], state.deco.use,
      state.dailies.map((d) => [d.id, d.title, d.days, d.time, d.category, d.difficulty, d.history])]);
  };
  const paint = (dir = 0) => {
    if (!modal || !modal.isConnected) return;
    const sig = sigOf();
    if (!dir && sig === lastSig) return;
    lastSig = sig;
    paintDeco(modal, ctx.state.deco.use);
    modal.querySelector('.ds-title').innerHTML = sheetHead(ctx, day);
    const body = modal.querySelector('.ds-body');
    const top = dir ? 0 : body.scrollTop;
    body.innerHTML = dayContent(ctx, day, { sheet: true });
    body.scrollTop = top;
    if (dir) {
      body.classList.remove('ds-in-l', 'ds-in-r');
      void body.offsetWidth;
      body.classList.add(dir > 0 ? 'ds-in-r' : 'ds-in-l');
    }
  };
  const go = (n) => {
    day = addDays(day, n);
    selectDay(ctx, day);
    paint(n);
  };
  const refresh = () => paint();
  // 목록 창에서 끝낸 일정의 보상 상자가 이 창을 잠깐 가린 뒤 같은 날로 다시 연다
  const resume = () => {
    selectDay(ctx, day);
    openDaySheet(ctx, day);
  };
  const onKey = (e) => {
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
  };

  openModal(`
    <div class="day-sheet">
      <div class="ds-head">
        <button class="icon-btn ds-nav" data-ds="prev" title="전날 (←)" aria-label="전날">◀</button>
        <div class="ds-title" aria-live="polite"></div>
        <button class="icon-btn ds-nav" data-ds="next" title="다음 날 (→)" aria-label="다음 날">▶</button>
      </div>
      <div class="ds-body"></div>
      <div class="modal-actions">
        <button class="btn ghost" data-ds="close">닫기</button>
        <span class="spacer"></span>
        <button class="btn primary" data-ds="add">${uiIcon('plus', 1)} 일정 추가</button>
      </div>
    </div>`, (el, c) => {
    modal = el;
    close = c;
    paint();
    el.addEventListener('click', (e) => {
      const nav = e.target.closest('[data-ds]');
      if (nav) {
        const a = nav.dataset.ds;
        if (a === 'prev') go(-1);
        else if (a === 'next') go(1);
        else if (a === 'add') openTaskForm(ctx, { date: day, type: 'event', onClose: back });
        else if (a === 'close') close();
        return;
      }
      const act = e.target.closest('[data-act]');
      if (!act || act.disabled) return;
      const k = act.dataset.act;
      if (k === 'edit-task') {
        const task = ctx.state.tasks.find((t) => t.id === act.dataset.id);
        if (task) openTaskForm(ctx, { task, onClose: back });
      } else if (k === 'edit-daily') {
        const daily = ctx.state.dailies.find((d) => d.id === act.dataset.id);
        if (daily) openDailyForm(ctx, { daily, onClose: back });
      } else if (k === 'tab') {
        close();
        ctx.switchTab(act.dataset.tab);
      } else if (rowActions[k]) rowActions[k](act, ctx, e);
    });
    // 좌우로 밀어 다른 날 (위아래 스크롤과 헷갈리지 않게 가로로 충분히 밀었을 때만)
    let sx = null;
    let sy = 0;
    el.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1) { sx = null; return; }
      sx = e.touches[0].clientX;
      sy = e.touches[0].clientY;
    }, { passive: true });
    el.addEventListener('touchend', (e) => {
      if (sx == null) return;
      const t = e.changedTouches[0];
      const dx = t.clientX - sx;
      const dy = t.clientY - sy;
      sx = null;
      if (Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(dy) * 1.6) go(dx < 0 ? 1 : -1);
    }, { passive: true });
    document.addEventListener('keydown', onKey);
  }, {
    onClose: () => {
      document.removeEventListener('keydown', onKey);
      if (ctx.liveModal === refresh) ctx.liveModal = null;
      if (ctx.resumeModal === resume) ctx.resumeModal = null;
    },
  });
  ctx.liveModal = refresh;
  ctx.resumeModal = resume;
}

function dayList(ctx, day) {
  const hol = holName(day);
  return `
    <div class="day-head">
      <span class="date">${formatKo(day)}</span>
      ${hol ? `<span class="hol">${esc(hol)}</span>` : ''}
      <span class="spacer"></span>
      <button class="btn small primary" data-act="add-on-day" data-day="${day}">${uiIcon('plus', 1)} 일정 추가</button>
    </div>
    ${dayContent(ctx, day)}`;
}

/** 그날의 일정 줄 + 일일임무 (달력 아래 목록과 날짜 목록 창이 같이 쓴다) */
function dayContent(ctx, day, { sheet = false } = {}) {
  const { state, today } = ctx;
  const tasks = ctx.tasksFor(day);
  const dailies = dailiesForDay(state, day);
  const done = dailies.filter((d) => isDailyDone(d, day)).length;
  const isPast = day < today;
  const isToday = day === today;
  let dailyPart = '';
  if (dailies.length) {
    if (isToday) {
      dailyPart = `<div class="section-title">${uiIcon('sword', 1)} 오늘의 일일임무 <span class="count">${done}/${dailies.length}</span></div>`
        + dailies.slice(0, 4).map((d) => dailyRow(ctx, d, day)).join('')
        + (dailies.length > 4 ? `<button class="btn small ghost block" data-act="tab" data-tab="today">일일임무 ${dailies.length - 4}개 더 보기 →</button>` : '');
    } else if (isPast) {
      const perfect = state.perfectDays[day];
      dailyPart = `<div class="section-title">${uiIcon('sword', 1)} 일일임무 기록 <span class="count">${done}/${dailies.length}</span>${perfect ? ` ${uiIcon('crown', 1)}` : ''}</div>
        <div class="quest" style="--c:var(--ok)"><div class="q-body"><div class="bar ok"><i style="width:${Math.round((done / dailies.length) * 100)}%"></i><span>${done} / ${dailies.length} 완료${perfect ? ' · 퍼펙트 데이!' : ''}</span></div></div></div>`;
    } else {
      dailyPart = `<div class="section-title">${uiIcon('sword', 1)} 예정된 일일임무 <span class="count">${dailies.length}개</span></div>`;
    }
  }
  const empty = sheet
    ? `<div class="empty">${catIcon('life', 2)}<br>이날은 일정이 없어요.<br><span style="font-size:10px">아래 [일정 추가]로 퀘스트를 걸어 두세요.</span></div>`
    : `<div class="empty">${catIcon('life', 2)}<br>등록된 일정이 없어요.<br><span style="font-size:10px">빈 날짜를 누르면 바로 일정을 추가할 수 있어요.</span></div>`;
  return `${tasks.length ? tasks.map((t) => taskRow(ctx, t, day)).join('') : empty}
    ${dailyPart}`;
}
