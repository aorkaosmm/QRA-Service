// 소셜 (길드 · 파티 · 친구): 모임마다 공용 스케쥴.
// 공용 스케쥴 = 내가 직접 쓴 일정 + 내 일정에서 공유한 일정 + 다른 사람이 올린 일정. 일정에 링크가 있으면 누르면 사이트가 열린다.
// 라이브 서버(social-live.js)가 기준: 길드 · 파티 · 친구 · 다른 용사의 공용 일정은 서버에서, 내가 올린 일정은 저장(social.shared)에서 서버로.
import { RAID, WEEKDAYS_KO, GUILD_AD_TIERS, GUILD_AD_MIN_MINE } from '../../../core/constants.js';
import { combatPower, heroStats } from '../../../core/progression.js';
import { addDays, parseKey } from '../../../core/dates.js';
import { tasksForDay, isTaskDone } from '../../../core/selectors.js';
import { isOnlineCard } from '../../shared/social-live.js';
import {
  circleLabel, FRIEND_MAX, BOARD_DAYS, circleBoard, boardItem, mySharedFor, sharedCirclesOf,
  circleEntries, circleMonth, circleColor,
} from '../../../core/social.js';
import { taskColor } from '../../../core/selectors.js';
import { holidayName } from '../../../core/holidays.js';
import { linkLabel } from '../../../core/links.js';
import { uiIcon, heroImg } from '../../shared/sprite-canvas.js';
import { esc, toast, openModal, confirmDialog, jobLine, openLink } from '../ui.js';
import { openTaskForm, linkField, bindLinkTry } from '../forms.js';
import { sfx } from '../../shared/sfx.js';

const fmt = (n) => Math.round(n).toLocaleString('ko-KR');
const md = (key) => { const d = parseKey(key); return `${d.getMonth() + 1}/${d.getDate()}`; };
const dayLabel = (ctx, day) => {
  const wd = WEEKDAYS_KO[parseKey(day).getDay()];
  if (day === ctx.today) return `<b>오늘</b> ${md(day)} (${wd})`;
  if (day === addDays(ctx.today, 1)) return `<b>내일</b> ${md(day)} (${wd})`;
  return `<b>${md(day)}</b> (${wd})`;
};
const REPEAT_LABEL = { weekly: '매주', monthly: '매월', yearly: '매년' };
const whenText = (e) => (e.time ? (e.endTime ? `${e.time}~${e.endTime}` : e.time) : '종일');
/** 지금 시각 'HH:MM' (오늘 이미 지난 일정은 흐리게) */
const nowHm = () => { const d = new Date(); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

/** 다른 플레이어 초상 (2차 망토 · 3차 오라) */
const face = (p, scale) => heroImg({ ...p.gear, job: p.job }, scale);
const myFace = (s, scale) => {
  const st = heroStats(s);
  return heroImg({ ...st.gear, job: st.job ? st.job.id : null }, scale);
};

/* ── 공용 스케쥴 ─────────────────────────────── */

/** 서버에서 받은 모임원 일정 */
const boardOpts = (ctx) => ({ others: ctx.live ? ctx.live.data.shared : null });

/* ── 모임 공유 달력 (길드): 내 달력처럼 한 달을 보고, 날짜를 눌러 쓰고, 막대를 눌러 고친다 ── */
const GCAL_LANES = 3;
function onColor(hex) {
  const n = parseInt(String(hex).slice(1), 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255 > 0.62 ? '#1a1423' : '#ffffff';
}
function gcalMonth(ctx) {
  if (!ctx.ui.gcal) { const t = parseKey(ctx.today); ctx.ui.gcal = { y: t.getFullYear(), m: t.getMonth() }; }
  return ctx.ui.gcal;
}
function barColor(ctx, it) {
  if (!it.mine) return circleColor(it.owner);
  const task = it.linked && ctx.state.tasks.find((t) => t.id === it.entry.taskId);
  return task ? taskColor(ctx.state, task) : '#ffd166';
}
export function circleCalHtml(ctx, circle) {
  const { y, m } = gcalMonth(ctx);
  const weeks = circleMonth(ctx.state, circle, y, m, boardOpts(ctx));
  const grid = weeks.map(({ days, segs }) => {
    const hidden = new Array(7).fill(0);
    for (const sg of segs) if (sg.lane >= GCAL_LANES) for (let c = sg.c1; c <= sg.c2; c++) hidden[c]++;
    const cells = days.map((day, i) => {
      const d = parseKey(day);
      const wd = d.getDay();
      const hol = holidayName(day);
      const cls = ['cal-day', d.getMonth() !== m ? 'out' : '', day === ctx.today ? 'today' : '', wd === 0 ? 'sun' : wd === 6 ? 'sat' : '', hol ? 'hol' : ''].join(' ');
      return `<div class="${cls}" style="grid-column:${i + 1}" data-act="gcal-day" data-circle="${circle}" data-day="${day}" title="${hol ? esc(hol) : ''}"><div class="cal-dhead"><span class="num">${d.getDate()}</span></div></div>`;
    }).join('');
    const bars = segs.filter((sg) => sg.lane < GCAL_LANES).map((sg) => {
      const it = sg.item;
      const color = barColor(ctx, it);
      const multi = sg.end > sg.start;
      const cls = ['cal-bar', multi ? 'multi' : 'single', it.mine ? 'gc-mine' : 'gc-other', sg.contLeft ? 'cont-l' : '', sg.contRight ? 'cont-r' : ''].join(' ');
      const who = it.mine ? '나' : (it.by && it.by.name) || '';
      return `<div class="${cls}" style="grid-column:${sg.c1 + 1} / ${sg.c2 + 2};grid-row:${sg.lane + 2};--c:${color};--on:${onColor(color)}" data-act="gcal-bar" data-circle="${circle}" data-key="${esc(it.key)}" data-start="${sg.start}" title="${esc(`${it.entry.title} · ${who}`)}">${esc(it.entry.title)}</div>`;
    }).join('');
    const more = hidden.map((n, i) => (n ? `<div class="cal-more" style="grid-column:${i + 1};grid-row:${GCAL_LANES + 2}" data-act="gcal-day" data-circle="${circle}" data-day="${days[i]}">+${n}</div>` : '')).join('');
    return `<div class="cal-wk">${cells}${bars}${more}</div>`;
  }).join('');
  return `
    <div class="gcal" data-circle="${circle}">
      <div class="section-title">${uiIcon('calendar', 1)} ${circleLabel(circle)} 공유 달력</div>
      <div class="cal-head">
        <button class="icon-btn" data-act="gcal-month" data-d="-1" title="이전 달">◀</button>
        <div class="title" data-act="gcal-month" data-d="0" title="이번 달로">${y}년 ${m + 1}월</div>
        <button class="icon-btn" data-act="gcal-month" data-d="1" title="다음 달">▶</button>
      </div>
      <div class="cal-week">${WEEKDAYS_KO.map((w) => `<div>${w}</div>`).join('')}</div>
      <div class="cal-grid gcal-grid">${grid}</div>
      <div class="sh-btns">
        <button type="button" class="btn primary small" data-act="sh-new" data-circle="${circle}">${uiIcon('plus', 1)} 일정 쓰기</button>
        <button type="button" class="btn small" data-act="sh-pick" data-circle="${circle}">${uiIcon('calendar', 1)} 내 일정 붙이기</button>
      </div>
      <p class="muted small gcal-hint">날짜를 누르면 그날 일정 쓰기 · 막대를 누르면 고치기(내 것) / 내 일정에 담기(길드원 것)</p>
    </div>`;
}


/** 공유 달력에서 누른 날의 모임 일정 */
function circleDayItems(ctx, circle, day) {
  return circleMonth(ctx.state, circle, parseKey(day).getFullYear(), parseKey(day).getMonth(), boardOpts(ctx))
    .flatMap((w) => w.segs)
    .filter((sg) => sg.start <= day && sg.end >= day)
    .filter((sg, i, arr) => arr.findIndex((x) => x.item.key === sg.item.key) === i)
    .map((sg) => ({ ...sg.item, day: sg.start }));
}

/** 공유 달력 날짜: 비었으면 바로 쓰기, 있으면 그날 목록 */
function openCircleDay(ctx, circle, day) {
  const items = circleDayItems(ctx, circle, day);
  if (!items.length) { openSharedForm(ctx, { circle, date: day }); return; }
  openModal(`
    <h3>${uiIcon('calendar', 1)} ${dayLabel(ctx, day)} · ${circleLabel(circle)} 일정</h3>
    <div class="sh-list">${items.map((it) => boardRow(ctx, circle, it)).join('')}</div>
    <div class="modal-actions">
      <button class="btn small" data-a="pick">${uiIcon('calendar', 1)} 내 일정 붙이기</button>
      <span class="spacer"></span>
      <button class="btn primary" data-a="new">${uiIcon('plus', 1)} 이 날 일정 쓰기</button>
    </div>`, (el, close) => {
    el.addEventListener('click', (ev) => {
      const row = ev.target.closest('[data-act=sh-open]');
      if (row) { ev.stopPropagation(); close(); openBoardItem(ctx, circle, row.dataset.key, items.find((x) => x.key === row.dataset.key)); return; }
      const a = ev.target.closest('[data-a]');
      if (!a) return;
      close();
      if (a.dataset.a === 'new') openSharedForm(ctx, { circle, date: day });
      if (a.dataset.a === 'pick') openSharePicker(ctx, circle);
    });
  });
}

/** 링크 단추 (줄 오른쪽, 누르면 사이트) */
const linkBtn = (url) => `<button type="button" class="sh-link" data-act="open-url" data-url="${esc(url)}" title="${esc(url)}">${uiIcon('link', 2)}<small>${esc(linkLabel(url))}</small></button>`;

function boardRow(ctx, circle, it) {
  const e = it.entry;
  const who = it.mine
    ? `<i class="sh-me">${it.linked ? '내 일정에서 공유' : '나'}</i>`
    : `<span class="sh-by">${face(it.by, 1)}<span>${esc(it.by.name)}</span></span>`;
  const rep = REPEAT_LABEL[e.repeat];
  const span = e.endDate && e.endDate > e.date ? `${md(e.date)}~${md(e.endDate)}` : '';
  const past = it.day === ctx.today && e.time && !span && (e.endTime || e.time) < nowHm();
  return `<div class="sh-row ${it.mine ? 'mine' : ''} ${past ? 'past' : ''}">
      <button type="button" class="sh-main" data-act="sh-open" data-circle="${circle}" data-key="${esc(it.key)}">
        <span class="when">${whenText(e)}</span>
        <span class="body"><span class="ttl">${esc(e.title)}</span>
          <span class="meta">${who}${span ? `<span>${span}</span>` : ''}${rep ? `<span>↻ ${rep}</span>` : ''}${e.memo ? `<span class="memo">${esc(e.memo)}</span>` : ''}</span></span>
      </button>
      ${e.url ? linkBtn(e.url) : ''}
    </div>`;
}

/** 모임의 공용 스케쥴 (오늘부터 2주): 일정 쓰기 · 내 일정 공유 + 날짜별 목록 */
function boardHtml(ctx, circle, { emptyHint = '' } = {}) {
  const groups = circleBoard(ctx.state, circle, ctx.today, boardOpts(ctx));
  const mine = mySharedFor(ctx.state, circle).length;
  const body = groups.length
    ? groups.map((g) => `<div class="sh-day ${g.day === ctx.today ? 'today' : ''}">${dayLabel(ctx, g.day)}</div>${g.items.map((it) => boardRow(ctx, circle, it)).join('')}`).join('')
    : `<div class="sh-empty muted">${emptyHint || '아직 올라온 일정이 없어요. 첫 일정을 올려 보세요!'}</div>`;
  return `
    <div class="sh-board" data-circle="${circle}">
      <div class="section-title">${uiIcon('calendar', 1)} ${circleLabel(circle)} 공용 스케쥴 <span class="muted">오늘부터 ${BOARD_DAYS / 7}주 · 내가 올린 일정 ${mine}개</span></div>
      <div class="sh-btns">
        <button type="button" class="btn primary small" data-act="sh-new" data-circle="${circle}">${uiIcon('plus', 1)} 일정 쓰기</button>
        <button type="button" class="btn small" data-act="sh-pick" data-circle="${circle}">${uiIcon('calendar', 1)} 내 일정 붙이기</button>
      </div>
      <div class="sh-list">${body}</div>
    </div>`;
}

/** 공용 일정 쓰기 · 고치기 (직접 쓴 것) */
export function openSharedForm(ctx, { circle, entry = null, date = null }) {
  const e = entry || { title: '', date: date || ctx.today, time: '', endTime: '', repeat: 'none', url: '', memo: '' };
  const edit = Boolean(entry);
  const reps = [['none', '없음'], ['weekly', '매주'], ['monthly', '매월']];
  openModal(`
    <h3>${uiIcon('calendar', 1)} ${circleLabel(circle)} 공용 스케쥴 · ${edit ? '일정 고치기' : '새 일정'}</h3>
    <div class="field"><label>제목</label><input type="text" id="sh-title" maxlength="60" value="${esc(e.title)}" placeholder="예: 레이드 같이 가요, 스터디 모임" autofocus></div>
    <div class="field-row">
      <div class="field"><label>시작 날짜</label><input type="date" id="sh-date" value="${esc(e.date)}"></div>
      <div class="field"><label>끝 날짜 (여러 날이면)</label><input type="date" id="sh-enddate" value="${esc(e.endDate && e.endDate !== e.date ? e.endDate : '')}"></div>
    </div>
    <div class="field-row">
      <div class="field"><label>시작 시간 (선택)</label><input type="time" id="sh-time" value="${esc(e.time || '')}"></div>
      <div class="field"><label>끝 시간 (선택)</label><input type="time" id="sh-end" value="${esc(e.endTime || '')}"></div>
    </div>
    <div class="field"><label>반복</label><div class="seg" data-name="repeat">${reps.map(([v, l]) => `<button type="button" data-v="${v}" class="${(e.repeat || 'none') === v ? 'on' : ''}">${l}</button>`).join('')}</div></div>
    ${linkField('url', e.url)}
    <div class="field"><label>메모 (선택)</label><textarea id="sh-memo" maxlength="500" placeholder="모임 장소, 준비물 등">${esc(e.memo || '')}</textarea></div>
    <div class="modal-actions">
      ${edit ? `<button class="btn danger small" data-a="delete">${uiIcon('trash', 1)} 내리기</button>` : ''}
      <span class="spacer"></span>
      <button class="btn ghost" data-a="cancel">취소</button>
      <button class="btn primary" data-a="save">${edit ? '저장' : '올리기'}</button>
    </div>`, (el, close) => {
    const seg = el.querySelector('[data-name=repeat]');
    seg.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-v]');
      if (b) seg.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
    });
    const val = (id) => el.querySelector(`#${id}`).value;
    const save = async () => {
      const fields = {
        title: val('sh-title'),
        date: val('sh-date') || ctx.today,
        endDate: (val('sh-enddate') && val('sh-enddate') > (val('sh-date') || ctx.today)) ? val('sh-enddate') : (val('sh-date') || ctx.today),
        time: val('sh-time') || null,
        endTime: val('sh-end') || null,
        repeat: (seg.querySelector('.on') || {}).dataset?.v || 'none',
        url: el.querySelector('[name=url]').value,
        memo: val('sh-memo'),
      };
      const res = edit
        ? await ctx.act('shared/update', { id: entry.id, patch: fields })
        : await ctx.act('shared/add', { circle, ...fields });
      if (res.ok) {
        close();
        sfx('check');
        toast(`${uiIcon('calendar', 1)} ${circleLabel(circle)} 공용 스케쥴에 ${edit ? '저장했어요' : '올렸어요'}`);
      }
    };
    el.querySelector('#sh-title').addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && !ev.isComposing) save(); });
    el.querySelector('[data-a=save]').addEventListener('click', save);
    el.querySelector('[data-a=cancel]').addEventListener('click', () => close());
    bindLinkTry(el, ctx, 'url');
    const del = el.querySelector('[data-a=delete]');
    if (del) {
      del.addEventListener('click', async () => {
        if (await confirmDialog(`「${esc(entry.title)}」을(를) 공용 스케쥴에서 내릴까요?`, { ok: '내리기', danger: true })) {
          const res = await ctx.act('shared/delete', { id: entry.id });
          if (res.ok) toast('공용 스케쥴에서 내렸어요');
        }
      });
    }
  });
}

/** 공용 스케쥴 한 줄을 눌렀을 때: 내 것은 고치기, 내 일정에서 공유한 것은 원래 일정 · 공유 취소, 다른 사람 것은 자세히 + 내 일정에 담기 */
function openBoardItem(ctx, circle, key, found = null) {
  const it = found || boardItem(ctx.state, circle, ctx.today, key, boardOpts(ctx));
  if (!it) return;
  const e = it.entry;
  if (it.mine && !it.linked) {
    openSharedForm(ctx, { circle, entry: e });
    return;
  }
  const when = `${dayLabel(ctx, it.day)} · ${whenText(e)}${REPEAT_LABEL[e.repeat] ? ` · ↻ ${REPEAT_LABEL[e.repeat]}` : ''}`;
  const who = it.mine
    ? `<div class="sh-who">${myFace(ctx.state, 2)}<div><b>${esc(ctx.state.profile.name)}</b> <span class="muted">(나)</span><div class="muted small">내 일정에서 공유한 일정이에요. 원래 일정을 고치면 여기도 같이 바뀌어요.</div></div></div>`
    : `<div class="sh-who">${face(it.by, 2)}<div>${jobLine(it.by.job)}<b>${esc(it.by.name)}</b><div class="muted small">Lv.${it.by.level} · 전투력 ${fmt(it.by.cp)}</div></div></div>`;
  openModal(`
    <h3>${uiIcon('calendar', 1)} ${esc(e.title)}</h3>
    <div class="sh-detail">
      <div class="when">${when}</div>
      ${who}
      ${e.memo ? `<p class="memo">${esc(e.memo)}</p>` : ''}
      ${e.url ? `<button type="button" class="btn block sh-open-link" data-a="link">${uiIcon('link', 2)} ${esc(linkLabel(e.url))} 열기</button><div class="muted small url">${esc(e.url)}</div>` : ''}
    </div>
    <div class="modal-actions">
      ${it.mine ? `<button class="btn danger small" data-a="unshare">공유 취소</button>` : ''}
      <span class="spacer"></span>
      ${it.mine ? '<button class="btn" data-a="task">원래 일정 고치기</button>' : '<button class="btn" data-a="copy">내 일정에 담기</button>'}
      <button class="btn primary" data-a="ok" autofocus>닫기</button>
    </div>`, (el, close) => {
    el.addEventListener('click', async (ev) => {
      const a = ev.target.closest('[data-a]');
      if (!a) return;
      const kind = a.dataset.a;
      if (kind === 'ok') close();
      if (kind === 'link') openLink(ctx.api, e.url);
      if (kind === 'copy') {
        const res = await ctx.act('task/add', {
          type: 'event', title: e.title, date: it.day, endDate: it.day, time: e.time || null, endTime: e.endTime || null,
          url: e.url || '', memo: [e.memo, `${it.by.name}님의 ${circleLabel(circle)} 공용 일정`].filter(Boolean).join('\n'),
        });
        if (res.ok) {
          close();
          sfx('check');
          toast(`${uiIcon('calendar', 1)} 「${esc(e.title)}」을(를) 내 일정(${md(it.day)})에 담았어요`);
        }
      }
      if (kind === 'task') {
        const task = ctx.state.tasks.find((t) => t.id === e.taskId);
        if (task) openTaskForm(ctx, { task });
      }
      if (kind === 'unshare') {
        const res = await ctx.act('shared/delete', { id: e.id });
        if (res.ok) {
          close();
          toast(`${circleLabel(circle)} 공용 스케쥴에서 공유를 취소했어요 (내 일정은 그대로예요)`);
        }
      }
    });
  });
}

/** 내 일정 중 앞으로 30일 안의 것 (공유할 일정 고르기) */
function upcomingTasks(ctx) {
  const seen = new Map();
  for (let i = 0; i < 30; i++) {
    const day = addDays(ctx.today, i);
    for (const t of tasksForDay(ctx.state, day)) if (!seen.has(t.id)) seen.set(t.id, day);
  }
  return [...seen.entries()].map(([id, day]) => ({ task: ctx.state.tasks.find((t) => t.id === id), day })).filter((x) => x.task);
}

/** 내 일정을 이 모임의 공용 스케쥴에 공유 */
function openSharePicker(ctx, circle) {
  const draw = (el) => {
    const list = upcomingTasks(ctx);
    el.querySelector('.pick-list').innerHTML = list.length ? list.map(({ task: t, day }) => {
      const shared = sharedCirclesOf(ctx.state, t.id).includes(circle);
      const done = isTaskDone(t, day);
      return `<div class="pl-row pick ${done ? 'done' : ''}">
          <div class="pl-info"><b>${esc(t.title)}</b><span class="muted">${md(day)} (${WEEKDAYS_KO[parseKey(day).getDay()]}) · ${whenText(t)}${REPEAT_LABEL[t.repeat] ? ` · ↻ ${REPEAT_LABEL[t.repeat]}` : ''}${t.url ? ` · ${uiIcon('link', 1)} ${esc(linkLabel(t.url))}` : ''}</span></div>
          ${shared ? '<span class="muted small">공유됨 ✓</span>' : `<button class="btn small primary" data-share="${esc(t.id)}">공유</button>`}
        </div>`;
    }).join('') : '<div class="muted small" style="padding:8px 2px">앞으로 30일 동안 내 일정이 없어요. 새 일정을 만들어 바로 공유해 보세요.</div>';
  };
  openModal(`
    <h3>${uiIcon('calendar', 1)} 내 일정을 ${circleLabel(circle)} 공용 스케쥴에 공유</h3>
    <p class="muted small" style="margin:0 0 6px">공유한 일정은 원래 일정을 고치면 같이 바뀌고, 지우면 같이 내려가요.</p>
    <div class="pick-list pl-list"></div>
    <div class="modal-actions">
      <button class="btn small" data-a="new">${uiIcon('plus', 1)} 새 일정 만들고 공유</button>
      <span class="spacer"></span>
      <button class="btn primary" data-a="ok">완료</button>
    </div>`, (el, close) => {
    draw(el);
    el.addEventListener('click', async (ev) => {
      const b = ev.target.closest('[data-share]');
      if (b) {
        const res = await ctx.act('shared/share', { taskId: b.dataset.share, circle });
        if (res.ok) { sfx('check'); draw(el); }
        return;
      }
      if (ev.target.closest('[data-a=new]')) openTaskForm(ctx, { share: [circle] });
      if (ev.target.closest('[data-a=ok]')) close();
    });
  });
}

/* ── 플레이어 줄 (길드원 · 파티원 · 친구 · 찾기) ─────────────────────────────── */

function playerRow(ctx, p, { actions = '', tag = '' } = {}) {
  const on = isOnlineCard(p);
  const me = ctx.session && p.id === ctx.session.uid;
  return `<div class="pl-row">${face(p, 1)}<div class="pl-info">${jobLine(p.job)}<b><i class="on-dot ${on || me ? 'on' : ''}" title="${on || me ? '접속 중' : '접속 안 함'}"></i>${esc(p.name)}${me ? ' <span class="muted">(나)</span>' : ''}${tag}</b><span class="muted">Lv.${p.level} · 전투력 ${fmt(p.cp)}</span></div>${actions ? `<span class="pl-acts">${actions}</span>` : ''}</div>`;
}

const live = (ctx) => ctx.live || null;
const L = (ctx) => (ctx.live ? ctx.live.data : null);
const myId = (ctx) => (ctx.session && ctx.session.uid) || '';

/** 서버 동작: 실패하면 안내만 */
async function liveDo(ctx, fn, ok) {
  try {
    await fn();
    if (ok) { sfx('check'); toast(ok); }
    return true;
  } catch (e) {
    toast(esc(e.message || '서버에서 처리하지 못했어요.'), { kind: 'error', life: 4200 });
    return false;
  }
}

/** 서버 계정이 아니거나 아직 못 받았을 때 */
function gate(ctx, what) {
  if (!live(ctx)) return `<div class="soc-card soon"><b>${what}은(는) 서버 계정에서 열려요</b><p class="muted small">로그인하면 다른 용사들과 함께할 수 있어요.</p></div>`;
  const d = L(ctx);
  if (!d.ready) return `<div class="soc-card soon"><b>${d.error ? esc(d.error) : '서버에서 불러오는 중…'}</b>${d.error ? '<p><button class="btn small" data-act="live-refresh">다시 시도</button></p>' : ''}</div>`;
  return '';
}

/** 용사 고르기 창: 이름 찾기 + 지금 접속 중 (+ 친구 · 길드원) → 단추 하나 (파티 초대 · 친구 요청) */
function openPicker(ctx, { title, button, onPick, withFriends = false }) {
  let q = '';
  let list = [];
  let seq = 0;
  const load = async (el) => {
    const my = ++seq;
    const box = el.querySelector('.pl-list');
    box.innerHTML = '<div class="muted small" style="padding:6px 2px">불러오는 중…</div>';
    try {
      list = q ? await ctx.live.search(q) : await ctx.live.online(20);
    } catch {
      list = [];
    }
    if (my !== seq) return;
    const d = L(ctx);
    const extra = !q && withFriends ? [...d.friends, ...d.guildMembers.filter((c) => c.id !== myId(ctx))] : [];
    const seen = new Set();
    const rows = [...extra, ...list].filter((c) => (seen.has(c.id) ? false : seen.add(c.id)));
    box.innerHTML = `<div class="section-title">${q ? `「${esc(q)}」 찾기 ${rows.length}명` : `${uiIcon('party', 1)} 친구 · 길드원 · 지금 접속 중`}</div>${rows.length
      ? rows.map((c) => playerRow(ctx, c, { actions: `<button class="btn small primary" data-pick="${esc(c.id)}">${button}</button>` })).join('')
      : `<div class="muted small" style="padding:6px 2px">${q ? '찾는 이름이 없어요.' : '지금 접속한 용사가 없어요. 이름으로 찾아 보세요.'}</div>`}`;
  };
  openModal(`<h3>${title}</h3>
    <div class="field"><input type="search" id="pk-q" maxlength="20" placeholder="닉네임으로 찾기" autocomplete="off" autofocus></div>
    <div class="pl-list"></div>
    <div class="modal-actions"><span class="spacer"></span><button class="btn primary" data-a="ok">닫기</button></div>`, (el, close) => {
    load(el);
    const input = el.querySelector('#pk-q');
    let t = null;
    input.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { q = input.value.trim(); load(el); }, 300); });
    el.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-pick]');
      if (b) {
        b.disabled = true;
        const done = await onPick(b.dataset.pick);
        b.textContent = done ? '완료 ✓' : button;
        b.disabled = Boolean(done);
      }
      if (e.target.closest('[data-a=ok]')) close();
    });
  });
}

const GUILD_COLORS = ['#ffd447', '#ff6b81', '#4ade80', '#6bb8ff', '#b18cff', '#ff9f43'];

function openGuildCreate(ctx) {
  let color = GUILD_COLORS[0];
  openModal(`<h3>${uiIcon('crown', 1)} 길드 만들기</h3>
    <div class="field"><label>길드 이름 (2~16자)</label><input type="text" id="gd-name" maxlength="16" placeholder="예: 달빛기사단" autofocus></div>
    <div class="field"><label>길드 색</label><div class="seg" id="gd-color">${GUILD_COLORS.map((c, i) => `<button type="button" data-c="${c}" class="${i ? '' : 'on'}"><i class="gd-chip" style="background:${c}"></i></button>`).join('')}</div></div>
    <div class="modal-actions"><span class="spacer"></span><button class="btn ghost" data-a="cancel">취소</button><button class="btn primary" data-a="ok">만들기</button></div>`, (el, close) => {
    el.querySelector('#gd-color').addEventListener('click', (e) => {
      const b = e.target.closest('[data-c]');
      if (!b) return;
      color = b.dataset.c;
      el.querySelectorAll('#gd-color button').forEach((x) => x.classList.toggle('on', x === b));
    });
    el.querySelector('[data-a=cancel]').addEventListener('click', () => close());
    el.querySelector('[data-a=ok]').addEventListener('click', async () => {
      const name = el.querySelector('#gd-name').value.trim();
      if (name.length < 2) { toast('길드 이름은 2자 이상이에요.', { kind: 'error' }); return; }
      if (await liveDo(ctx, () => ctx.live.guildCreate(name, color), `${uiIcon('crown', 1)} 「${esc(name)}」 길드를 만들었어요!`)) close();
    });
  });
}

/* ── 화면 ─────────────────────────────── */

const sig = (ctx, extra) => JSON.stringify([ctx.state.social.shared, ctx.ui.gcal || null, ctx.today, new Date().getHours(), ctx.state.tasks.length, combatPower(ctx.state),
  ctx.live ? ctx.live.data.rev || 0 : -1, (ctx.ui.gd || {}).q || '', (ctx.ui.gd || {}).rev || 0, extra]);

/** 길드 주간 광고 상자: 길드원 광고 합계 막대 + 단계 3개 + 이번 주 많이 본 길드원 */
function guildAdHtml(ctx, d) {
  const ga = d.guildAd;
  if (!ga) return '';
  const top = GUILD_AD_TIERS[GUILD_AD_TIERS.length - 1].need;
  const total = Number(ga.total) || 0;
  const mine = Number(ga.mine) || 0;
  const claimed = Array.isArray(ga.claimed) ? ga.claimed.map(Number) : [];
  const adx = ctx.state.adx || {};
  const got = adx.guildWeek === ga.week ? adx.guildGot || [] : [];
  const pct = Math.min(100, (total / top) * 100);
  const marks = GUILD_AD_TIERS.map((t) => `<i class="gad-mark ${total >= t.need ? 'on' : ''}" style="left:${(t.need / top) * 100}%"><b>${t.need}</b></i>`).join('');
  const cards = GUILD_AD_TIERS.map((t) => {
    let btn;
    if (got.includes(t.tier)) btn = `<span class="gad-done">${uiIcon('check', 1)} 받음</span>`;
    else if (claimed.includes(t.tier)) btn = `<button class="btn small primary" data-act="guild-ad-claim" data-tier="${t.tier}" data-week="${esc(ga.week)}" data-recover="1">받기</button>`;
    else if (total < t.need) btn = `<span class="muted small">${fmt(t.need - total)}번 남음</span>`;
    else if (mine < GUILD_AD_MIN_MINE) btn = `<span class="muted small">나도 ${GUILD_AD_MIN_MINE - mine}번 더</span>`;
    else btn = `<button class="btn small primary" data-act="guild-ad-claim" data-tier="${t.tier}" data-week="${esc(ga.week)}">받기</button>`;
    const ready = total >= t.need && !got.includes(t.tier);
    return `<div class="gad-box t${t.tier} ${ready ? 'ready' : ''}">
      <div class="gad-name">${esc(t.name)}</div>
      <div class="muted small">${t.need}번 · 장비 ${t.items} · ${fmt(t.gold)}G · 조각 ${t.pieces}</div>
      ${btn}
    </div>`;
  }).join('');
  const names = new Map(d.guildMembers.map((c) => [c.id, c.name]));
  const me = myId(ctx);
  const ranks = (ga.top || []).slice(0, 5).map((r, i) => `<li class="${r.id === me ? 'me' : ''}"><span>${i + 1}. ${esc(names.get(r.id) || '용사')}</span><b>${fmt(r.n)}</b></li>`).join('');
  return `
    <div class="section-title">${uiIcon('chest', 1) || uiIcon('star', 1)} 길드 주간 광고 상자 <span class="muted">매주 월요일 새로</span></div>
    <div class="gad">
      <div class="gad-sum"><b>${fmt(total)}</b><span class="muted small">이번 주 길드원 광고 · 나 ${fmt(mine)}번</span></div>
      <div class="gad-bar"><i class="gad-fill" style="width:${pct}%"></i>${marks}</div>
      <div class="gad-boxes">${cards}</div>
      ${ranks ? `<ol class="gad-top">${ranks}</ol>` : ''}
      <div class="muted small">상점에서 광고를 볼 때마다 길드 합계에 1번씩 더해져요 (하루 15번까지). 받으려면 이번 주에 나도 ${GUILD_AD_MIN_MINE}번 이상 봐야 해요.</div>
    </div>`;
}

/** 소셜 화면 공용 동작 */
const actions = {
  'guild-ad-claim': async (el, ctx) => {
    const tier = Number(el.dataset.tier);
    el.disabled = true;
    try {
      let week = el.dataset.week;
      if (!el.dataset.recover) {
        const r = await ctx.live.guildAdClaim(tier);
        week = (r && r.week) || week;
      }
      const res = await ctx.act('guild/adChest', { tier, week });
      if (res && res.ok) sfx('buy');
    } catch (e) {
      toast(esc(e.message || '서버에서 처리하지 못했어요.'), { kind: 'error', life: 4200 });
    } finally {
      el.disabled = false;
    }
  },
  'sh-new': (el, ctx) => openSharedForm(ctx, { circle: el.dataset.circle }),
  'sh-pick': (el, ctx) => openSharePicker(ctx, el.dataset.circle),
  'sh-open': (el, ctx) => openBoardItem(ctx, el.dataset.circle, el.dataset.key),
  'gcal-month': (el, ctx) => {
    const cur = gcalMonth(ctx);
    const t = parseKey(ctx.today);
    const d = Number(el.dataset.d) ? new Date(cur.y, cur.m + Number(el.dataset.d), 1) : t;
    ctx.ui.gcal = { y: d.getFullYear(), m: d.getMonth() };
    ctx.rerender(true);
  },
  'gcal-day': (el, ctx) => openCircleDay(ctx, el.dataset.circle, el.dataset.day),
  'gcal-bar': (el, ctx) => {
    const it = circleEntries(ctx.state, el.dataset.circle, boardOpts(ctx)).find((x) => x.key === el.dataset.key)
      || circleDayItems(ctx, el.dataset.circle, el.dataset.start).find((x) => x.key === el.dataset.key);
    if (it) openBoardItem(ctx, el.dataset.circle, it.key, { ...it, day: el.dataset.start });
  },
  'live-refresh': (el, ctx) => { if (ctx.live) ctx.live.refresh(); },
  // 파티
  'party-invite': (el, ctx) => openPicker(ctx, {
    title: `${uiIcon('party', 1)} 파티 초대`, button: '초대', withFriends: true,
    onPick: (id) => liveDo(ctx, () => ctx.live.partyInvite(id), `${uiIcon('party', 1)} 초대를 보냈어요. 상대가 수락하면 파티원이 돼요.`),
  }),
  'party-add': (el, ctx) => liveDo(ctx, () => ctx.live.partyInvite(el.dataset.id), `${uiIcon('party', 1)} 초대를 보냈어요`),
  'party-accept': (el, ctx) => liveDo(ctx, () => ctx.live.partyAccept(el.dataset.id), `${uiIcon('party', 1)} 파티에 들어갔어요!`),
  'party-decline': (el, ctx) => liveDo(ctx, () => ctx.live.partyDecline(el.dataset.id)),
  'party-kick': async (el, ctx) => {
    if (await confirmDialog('이 용사를 파티에서 내보낼까요?', { ok: '내보내기', danger: true })) liveDo(ctx, () => ctx.live.partyKick(el.dataset.id));
  },
  'party-leave': async (el, ctx) => {
    if (await confirmDialog('파티에서 나갈까요?', { ok: '나가기', danger: true })) liveDo(ctx, () => ctx.live.partyLeave(), '파티에서 나왔어요');
  },
  // 친구
  'friend-open': (el, ctx) => openPicker(ctx, {
    title: `${uiIcon('friend', 1)} 친구 추가`, button: '친구 요청',
    onPick: (id) => liveDo(ctx, () => ctx.live.friendRequest(id), `${uiIcon('friend', 1)} 친구 요청을 보냈어요`),
  }),
  'friend-accept': (el, ctx) => liveDo(ctx, () => ctx.live.friendAccept(el.dataset.id), `${uiIcon('friend', 1)} 친구가 됐어요!`),
  'friend-remove': async (el, ctx) => {
    const msg = el.dataset.kind === 'decline' ? '친구 요청을 거절할까요?' : el.dataset.kind === 'cancel' ? '보낸 친구 요청을 취소할까요?' : '친구에서 삭제할까요?';
    if (await confirmDialog(msg, { ok: '확인', danger: true })) liveDo(ctx, () => ctx.live.friendRemove(el.dataset.id));
  },
  // 길드
  'guild-create': (el, ctx) => openGuildCreate(ctx),
  'guild-join': async (el, ctx) => {
    if (ctx.state.social.guild && !(await confirmDialog('지금 길드를 떠나 새 길드에 가입할까요?', { ok: '가입' }))) return;
    liveDo(ctx, () => ctx.live.guildJoin(el.dataset.id), `${uiIcon('crown', 1)} 길드에 가입했어요!`);
  },
  'guild-leave': async (el, ctx) => {
    if (await confirmDialog('길드를 탈퇴할까요?<br><span class="muted">길드장이 나가면 다른 길드원이 길드장이 돼요.</span>', { ok: '탈퇴', danger: true })) liveDo(ctx, () => ctx.live.guildLeave(), '길드를 탈퇴했어요');
  },
  'guild-notice': (el, ctx) => {
    const d = L(ctx);
    openModal(`<h3>${uiIcon('crown', 1)} 길드 공지</h3>
      <div class="field"><textarea id="gd-notice" maxlength="200" placeholder="길드원에게 알릴 말">${esc((d.guild && d.guild.notice) || '')}</textarea></div>
      <div class="modal-actions"><span class="spacer"></span><button class="btn ghost" data-a="cancel">취소</button><button class="btn primary" data-a="ok">저장</button></div>`, (m, close) => {
      m.querySelector('[data-a=cancel]').addEventListener('click', () => close());
      m.querySelector('[data-a=ok]').addEventListener('click', async () => {
        if (await liveDo(ctx, () => ctx.live.guildNotice(m.querySelector('#gd-notice').value), '공지를 저장했어요')) close();
      });
    });
  },
  'guild-search': (el, ctx) => {
    const input = document.getElementById('gd-q');
    ctx.ui.gd = { ...(ctx.ui.gd || {}), q: input ? input.value.trim() : '', list: null };
    ctx.rerender(true);
  },
  'guild-chat': (el, ctx) => { if (ctx.chat) ctx.chat.open('guild'); },
  'party-chat': (el, ctx) => { if (ctx.chat) ctx.chat.open('party'); },
};

/** 받은 파티 초대 */
function invitesHtml(ctx) {
  const d = L(ctx);
  if (!d.invites.length) return '';
  return `<div class="soc-card invite">${d.invites.map((i) => `
    <div class="pl-row">${i.from ? face(i.from, 1) : ''}<div class="pl-info"><b>${esc(i.from ? i.from.name : '용사')}님의 파티 초대</b><span class="muted">수락하면 지금 파티를 떠나 그 파티로 가요</span></div>
      <span class="pl-acts"><button class="btn small primary" data-act="party-accept" data-id="${esc(i.id)}">수락</button><button class="btn small ghost" data-act="party-decline" data-id="${esc(i.id)}">거절</button></span></div>`).join('')}</div>`;
}

export const partyView = {
  signature: (ctx) => sig(ctx, 'party'),
  render(ctx) {
    const s = ctx.state;
    const g = gate(ctx, '파티');
    const cp = combatPower(s);
    if (g) {
      return `<div class="section-title">${uiIcon('party', 1)} 파티</div>${g}
        ${boardHtml(ctx, 'party', { emptyHint: '내 일정을 파티 공용 스케쥴에 미리 올려 둘 수 있어요.' })}`;
    }
    const d = L(ctx);
    const me = myId(ctx);
    const leader = d.party ? d.party.leader : me;
    const others = d.partyMembers.filter((c) => c.id !== me);
    const total = cp + others.reduce((a, c) => a + c.cp, 0);
    const slots = [`<div class="pm me">${myFace(s, 2)}${jobLine(heroStats(s).job ? heroStats(s).job.id : null)}<div class="nm">${leader === me && others.length ? `${uiIcon('crown', 1)} ` : ''}${esc(s.profile.name)}</div><div class="cp">${fmt(cp)}</div></div>`];
    for (const c of others) {
      slots.push(`<div class="pm">${face(c, 2)}${jobLine(c.job)}<div class="nm">${c.id === leader ? `${uiIcon('crown', 1)} ` : ''}<i class="on-dot ${isOnlineCard(c) ? 'on' : ''}"></i>${esc(c.name)}</div><div class="cp">${fmt(c.cp)}</div>
        ${leader === me ? `<button class="pm-x" data-act="party-kick" data-id="${esc(c.id)}" title="내보내기">×</button>` : ''}</div>`);
    }
    for (let i = others.length; i < RAID.partyMax - 1; i++) slots.push(`<button type="button" class="pm empty" data-act="party-invite"><span>${uiIcon('plus', 1)} 초대</span></button>`);
    return `
      ${invitesHtml(ctx)}
      <div class="section-title">${uiIcon('party', 1)} 파티 <span class="muted">${others.length + 1}/${RAID.partyMax} · 합계 전투력 ${fmt(total)}</span></div>
      <div class="party-row">${slots.join('')}</div>
      <div class="sh-btns">
        <button class="btn small primary" data-act="party-invite">${uiIcon('plus', 1)} 초대</button>
        ${others.length ? `<button class="btn small" data-act="party-chat">${uiIcon('chat', 1)} 파티 채팅</button><button class="btn small ghost" data-act="party-leave">나가기</button>` : ''}
      </div>
      <p class="muted small">파티원은 필드 보스 · 레이드에 함께 들어가 같이 싸워요. 초대는 상대가 수락하면 들어와요.</p>
      ${boardHtml(ctx, 'party', { emptyHint: '파티원과 함께 볼 일정을 올려 보세요.' })}`;
  },
  actions,
};

/** 길드 목록 (가입 전) */
function guildListHtml(ctx) {
  const st = ctx.ui.gd || (ctx.ui.gd = { q: '', list: null, rev: 0 });
  if (!st.list && !st.loading) {
    st.loading = true;
    ctx.live.guilds(st.q).then((list) => { st.list = list; }).catch(() => { st.list = []; })
      .finally(() => { st.loading = false; st.rev = (st.rev || 0) + 1; ctx.rerender(true); });
  }
  const rows = (st.list || []).map((g) => `
    <div class="pl-row"><i class="gd-chip big" style="background:${esc(g.color)}"></i><div class="pl-info"><b>${esc(g.name)}</b><span class="muted">${g.members}/30명${g.notice ? ` · ${esc(g.notice.slice(0, 40))}` : ''}</span></div>
      <span class="pl-acts"><button class="btn small primary" data-act="guild-join" data-id="${esc(g.id)}" ${g.members >= 30 ? 'disabled' : ''}>가입</button></span></div>`).join('');
  return `
    <div class="soc-card"><b>아직 길드가 없어요</b><p class="muted small">길드에 가입하면 길드 채팅 · 길드 공용 스케쥴을 함께 써요. 직접 만들 수도 있어요.</p>
      <button class="btn primary small" data-act="guild-create">${uiIcon('plus', 1)} 길드 만들기</button></div>
    <div class="section-title">${uiIcon('crown', 1)} 길드 찾기</div>
    <div class="form-inline" style="margin-top:0"><input type="search" id="gd-q" maxlength="16" placeholder="길드 이름" value="${esc(st.q)}"><button class="btn" data-act="guild-search">찾기</button></div>
    <div class="pl-list">${st.list ? rows || '<div class="muted small" style="padding:6px 2px">아직 길드가 없어요. 첫 길드를 만들어 보세요!</div>' : '<div class="muted small" style="padding:6px 2px">불러오는 중…</div>'}</div>`;
}

export const guildView = {
  signature: (ctx) => sig(ctx, ['guild', (ctx.state.adx || {}).guildWeek || '', ((ctx.state.adx || {}).guildGot || []).length]),
  render(ctx) {
    const g = gate(ctx, '길드');
    if (g) return `<div class="section-title">${uiIcon('crown', 1)} 길드</div>${g}`;
    const d = L(ctx);
    if (!d.guild) return `<div class="section-title">${uiIcon('crown', 1)} 길드</div>${guildListHtml(ctx)}`;
    const me = myId(ctx);
    const isLeader = d.guild.leader === me;
    const online = d.guildMembers.filter((c) => isOnlineCard(c) || c.id === me).length;
    const members = d.guildMembers.map((c) => playerRow(ctx, c, {
      tag: c.id === d.guild.leader ? ` <span class="gd-lead">${uiIcon('crown', 1)} 길드장</span>` : '',
      actions: c.id === me || (d.partyMembers.some((x) => x.id === c.id)) ? '' : `<button class="btn small" data-act="party-add" data-id="${esc(c.id)}">파티 초대</button>`,
    })).join('');
    return `
      <div class="gd-head" style="--gc:${esc(d.guild.color)}">
        <i class="gd-chip big" style="background:${esc(d.guild.color)}"></i>
        <div><b>${esc(d.guild.name)}</b><span class="muted small">${d.guildMembers.length}/30명 · 접속 ${online}명</span></div>
      </div>
      <div class="gd-notice ${d.guild.notice ? '' : 'muted'}">${d.guild.notice ? esc(d.guild.notice) : '공지가 없어요.'}${isLeader ? ' <button class="btn small ghost" data-act="guild-notice">공지 쓰기</button>' : ''}</div>
      ${guildAdHtml(ctx, d)}
      <div class="sh-btns">
        <button class="btn small primary" data-act="guild-chat">${uiIcon('chat', 1)} 길드 채팅</button>
        <button class="btn small ghost" data-act="guild-leave">탈퇴</button>
      </div>
      ${circleCalHtml(ctx, 'guild')}
      ${boardHtml(ctx, 'guild', { emptyHint: '길드원과 함께할 일정을 올려 보세요.' })}
      <div class="section-title">${uiIcon('party', 1)} 길드원</div>
      <div class="pl-list">${members}</div>`;
  },
  actions,
};

export const friendsView = {
  signature: (ctx) => sig(ctx, 'friends'),
  render(ctx) {
    const g = gate(ctx, '친구');
    if (g) {
      return `<div class="section-title">${uiIcon('friend', 1)} 친구</div>${g}
        ${boardHtml(ctx, 'friends', { emptyHint: '내 일정을 친구 공용 스케쥴에 미리 올려 둘 수 있어요.' })}`;
    }
    const d = L(ctx);
    const inParty = new Set(d.partyMembers.map((c) => c.id));
    const reqIn = d.requestsIn.map((c) => playerRow(ctx, c, {
      actions: `<button class="btn small primary" data-act="friend-accept" data-id="${esc(c.id)}">수락</button><button class="btn small ghost" data-act="friend-remove" data-kind="decline" data-id="${esc(c.id)}">거절</button>`,
    })).join('');
    const reqOut = d.requestsOut.map((c) => playerRow(ctx, c, {
      actions: `<span class="muted small">요청 보냄</span><button class="btn small ghost" data-act="friend-remove" data-kind="cancel" data-id="${esc(c.id)}">취소</button>`,
    })).join('');
    const list = [...d.friends].sort((a, b) => Number(isOnlineCard(b)) - Number(isOnlineCard(a)) || b.cp - a.cp).map((c) => playerRow(ctx, c, {
      actions: `${inParty.has(c.id) ? '<span class="muted small">파티원</span>' : `<button class="btn small" data-act="party-add" data-id="${esc(c.id)}">파티 초대</button>`}<button class="btn small ghost" data-act="friend-remove" data-id="${esc(c.id)}" title="친구 삭제">×</button>`,
    })).join('');
    return `
      ${reqIn ? `<div class="section-title">${uiIcon('friend', 1)} 받은 친구 요청</div><div class="pl-list">${reqIn}</div>` : ''}
      <div class="section-title">${uiIcon('friend', 1)} 친구 <span class="muted">${d.friends.length}/${FRIEND_MAX}</span></div>
      <div class="sh-btns"><button class="btn small primary" data-act="friend-open">${uiIcon('plus', 1)} 친구 추가</button></div>
      <div class="pl-list">${list || '<div class="muted small" style="padding:6px 2px">아직 친구가 없어요. 닉네임으로 찾아 친구 요청을 보내 보세요.</div>'}</div>
      ${reqOut ? `<div class="section-title">보낸 요청</div><div class="pl-list">${reqOut}</div>` : ''}
      ${boardHtml(ctx, 'friends', { emptyHint: '친구와 함께 볼 일정을 올려 보세요.' })}`;
  },
  actions,
};

/** 채팅 · 다른 화면에서 '길드 찾기' → 소셜 › 길드 */
export function openGuilds(ctx) {
  ctx.switchTab('guild');
}
