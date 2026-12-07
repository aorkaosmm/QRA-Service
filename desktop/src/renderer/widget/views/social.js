// 소셜 (길드 · 파티 · 친구): 모임마다 공용 스케쥴.
// 공용 스케쥴 = 내가 직접 쓴 일정 + 내 일정에서 공유한 일정 + 다른 사람이 올린 일정. 일정에 링크가 있으면 누르면 사이트가 열린다.
// 계정 서버 연결 전이라 다른 사람은 가상 플레이어(world.js)이고, 내가 올린 일정은 저장 데이터(social.shared)에 있다.
import { RAID, WEEKDAYS_KO } from '../../../core/constants.js';
import { combatPower, heroStats } from '../../../core/progression.js';
import { addDays, parseKey } from '../../../core/dates.js';
import { tasksForDay, isTaskDone } from '../../../core/selectors.js';
import {
  playersById, onlinePlayers, guildMembers, guildById, GUILDS, isOnline, searchPlayers,
} from '../../../core/world.js';
import {
  circleLabel, FRIEND_MAX, BOARD_DAYS, circleBoard, boardItem, mySharedFor, sharedCirclesOf,
} from '../../../core/social.js';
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
  const groups = circleBoard(ctx.state, circle, ctx.today);
  const mine = mySharedFor(ctx.state, circle).length;
  const body = groups.length
    ? groups.map((g) => `<div class="sh-day ${g.day === ctx.today ? 'today' : ''}">${dayLabel(ctx, g.day)}</div>${g.items.map((it) => boardRow(ctx, circle, it)).join('')}`).join('')
    : `<div class="sh-empty muted">${emptyHint || '아직 올라온 일정이 없어요. 첫 일정을 올려 보세요!'}</div>`;
  return `
    <div class="sh-board" data-circle="${circle}">
      <div class="section-title">${uiIcon('calendar', 1)} ${circleLabel(circle)} 공용 스케쥴 <span class="muted">오늘부터 ${BOARD_DAYS / 7}주 · 내가 올린 일정 ${mine}개</span></div>
      <div class="sh-btns">
        <button type="button" class="btn primary small" data-act="sh-new" data-circle="${circle}">${uiIcon('plus', 1)} 일정 쓰기</button>
        <button type="button" class="btn small" data-act="sh-pick" data-circle="${circle}">${uiIcon('calendar', 1)} 내 일정 공유</button>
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
    <div class="field"><label>날짜</label><input type="date" id="sh-date" value="${esc(e.date)}"></div>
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
        endDate: val('sh-date') || ctx.today,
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
function openBoardItem(ctx, circle, key) {
  const it = boardItem(ctx.state, circle, ctx.today, key);
  if (!it) return;
  const e = it.entry;
  if (it.mine && !it.linked) {
    openSharedForm(ctx, { circle, entry: e });
    return;
  }
  const when = `${dayLabel(ctx, it.day)} · ${whenText(e)}${REPEAT_LABEL[e.repeat] ? ` · ↻ ${REPEAT_LABEL[e.repeat]}` : ''}`;
  const g = it.by ? guildById(it.by.guild) : null;
  const who = it.mine
    ? `<div class="sh-who">${myFace(ctx.state, 2)}<div><b>${esc(ctx.state.profile.name)}</b> <span class="muted">(나)</span><div class="muted small">내 일정에서 공유한 일정이에요. 원래 일정을 고치면 여기도 같이 바뀌어요.</div></div></div>`
    : `<div class="sh-who">${face(it.by, 2)}<div>${jobLine(it.by.job)}<b>${esc(it.by.name)}</b><div class="muted small">Lv.${it.by.level} · 전투력 ${fmt(it.by.cp)}${g ? ` · <span style="color:${g.color}">${esc(g.name)}</span>` : ''}</div></div></div>`;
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

/* ── 플레이어 줄 (길드원 · 친구 · 찾기) ─────────────────────────────── */

function playerRow(ctx, p, { actions = '', online = null } = {}) {
  const g = guildById(p.guild);
  const dot = online === null ? '' : `<i class="on-dot ${online ? 'on' : ''}" title="${online ? '접속 중' : '접속 안 함'}"></i>`;
  return `<div class="pl-row">${face(p, 1)}<div class="pl-info">${jobLine(p.job)}<b>${dot}${esc(p.name)}</b><span class="muted">Lv.${p.level} · 전투력 ${fmt(p.cp)}${g ? ` · ${esc(g.name)}` : ''}</span></div>${actions}</div>`;
}

/** 파티 초대 · 친구 추가 단추 (이미면 표시만) */
function memberActions(ctx, p, { invite = true, friend = true } = {}) {
  const s = ctx.state;
  const inParty = s.social.party.includes(p.id);
  const isFriend = s.social.friends.includes(p.id);
  const full = s.social.party.length >= RAID.partyMax - 1;
  const out = [];
  if (friend) out.push(isFriend ? '<span class="muted small">친구</span>' : `<button class="btn small" data-act="friend-add" data-id="${p.id}" ${s.social.friends.length >= FRIEND_MAX ? 'disabled' : ''}>${uiIcon('friend', 1)} 친구</button>`);
  if (invite) out.push(inParty ? '<span class="muted small">파티원</span>' : `<button class="btn small primary" data-act="party-add" data-id="${p.id}" ${full ? 'disabled' : ''}>초대</button>`);
  return `<span class="pl-acts">${out.join('')}</span>`;
}

/** 파티 초대 창: 친구 · 길드원 · 지금 접속 중 (내 전투력 근처) */
function openInvite(ctx) {
  const draw = (el) => {
    const s = ctx.state;
    const cp = combatPower(s);
    const inParty = new Set(s.social.party);
    const full = s.social.party.length >= RAID.partyMax - 1;
    const friends = playersById(s.social.friends, ctx.today);
    const guildList = s.social.guild ? guildMembers(s.social.guild, ctx.today).filter((p) => !s.social.friends.includes(p.id)).slice(0, 8) : [];
    const online = onlinePlayers(cp, ctx.today, new Date().getHours(), { count: 10, exclude: [...guildList, ...friends].map((p) => p.id) });
    const row = (p) => playerRow(ctx, p, {
      actions: inParty.has(p.id) ? '<span class="muted small">파티원</span>' : `<button class="btn small primary" data-inv="${p.id}" ${full ? 'disabled' : ''}>초대</button>`,
    });
    el.querySelector('.pl-list').innerHTML = `
      ${friends.length ? `<div class="section-title">${uiIcon('friend', 1)} 친구</div>${friends.map(row).join('')}` : ''}
      ${guildList.length ? `<div class="section-title">${uiIcon('crown', 1)} 길드원</div>${guildList.map(row).join('')}` : ''}
      <div class="section-title">${uiIcon('party', 1)} 지금 접속 중 (내 전투력 근처)</div>${online.map(row).join('')}`;
    el.querySelector('.pl-count').textContent = `${s.social.party.length + 1}/${RAID.partyMax}`;
  };
  openModal(`<h3>${uiIcon('party', 1)} 파티 초대 <span class="pl-count muted"></span></h3>
    <p class="muted small" style="margin:0 0 6px">지금은 계정 서버 연결 전이라 가상 플레이어와 파티를 맺어요. 파티원은 필드 보스 · 레이드에 함께 들어가요.</p>
    <div class="pl-list"></div>
    <div class="modal-actions"><span class="spacer"></span><button class="btn primary" data-a="ok">완료</button></div>`, (el, close) => {
    draw(el);
    el.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-inv]');
      if (b) {
        const res = await ctx.act('party/invite', { id: b.dataset.inv });
        if (res.ok) { sfx('check'); draw(el); }
      }
      if (e.target.closest('[data-a=ok]')) close();
    });
  });
}

/** 친구 추가 창: 이름으로 찾기 + 지금 접속 중 */
function openFriendAdd(ctx) {
  let query = '';
  const draw = (el) => {
    const s = ctx.state;
    const mine = new Set(s.social.friends);
    const list = query
      ? searchPlayers(query, ctx.today, { limit: 15 })
      : onlinePlayers(combatPower(s), ctx.today, new Date().getHours(), { count: 12 });
    const row = (p) => playerRow(ctx, p, {
      actions: mine.has(p.id) ? '<span class="muted small">친구 ✓</span>' : `<button class="btn small primary" data-add="${p.id}" ${s.social.friends.length >= FRIEND_MAX ? 'disabled' : ''}>친구 추가</button>`,
    });
    el.querySelector('.pl-list').innerHTML = `<div class="section-title">${query ? `「${esc(query)}」 찾기 ${list.length}명` : `${uiIcon('party', 1)} 지금 접속 중`}</div>${list.length ? list.map(row).join('') : '<div class="muted small" style="padding:6px 2px">찾는 이름이 없어요.</div>'}`;
    el.querySelector('.pl-count').textContent = `${s.social.friends.length}/${FRIEND_MAX}`;
  };
  openModal(`<h3>${uiIcon('friend', 1)} 친구 추가 <span class="pl-count muted"></span></h3>
    <div class="field"><input type="search" id="fr-q" maxlength="20" placeholder="이름으로 찾기 (예: 토끼, 기사)" autocomplete="off" autofocus></div>
    <div class="pl-list"></div>
    <div class="modal-actions"><span class="spacer"></span><button class="btn primary" data-a="ok">완료</button></div>`, (el, close) => {
    draw(el);
    const q = el.querySelector('#fr-q');
    q.addEventListener('input', () => { query = q.value.trim(); draw(el); });
    el.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-add]');
      if (b) {
        const res = await ctx.act('friend/add', { id: b.dataset.add });
        if (res.ok) { sfx('check'); draw(el); }
      }
      if (e.target.closest('[data-a=ok]')) close();
    });
  });
}

/* ── 화면 ─────────────────────────────── */

const sig = (ctx, extra) => JSON.stringify([ctx.state.social, ctx.today, new Date().getHours(), ctx.state.tasks.length, combatPower(ctx.state), extra]);

/** 소셜 화면 공용 동작 */
const actions = {
  'sh-new': (el, ctx) => openSharedForm(ctx, { circle: el.dataset.circle }),
  'sh-pick': (el, ctx) => openSharePicker(ctx, el.dataset.circle),
  'sh-open': (el, ctx) => openBoardItem(ctx, el.dataset.circle, el.dataset.key),
  'party-invite': (el, ctx) => openInvite(ctx),
  'party-kick': (el, ctx) => ctx.act('party/kick', { id: el.dataset.id }),
  'party-disband': async (el, ctx) => {
    if (await confirmDialog('파티를 해산할까요?', { ok: '해산', danger: true })) ctx.act('party/disband', {});
  },
  'party-add': async (el, ctx) => {
    const res = await ctx.act('party/invite', { id: el.dataset.id });
    if (res.ok) { sfx('check'); toast(`${uiIcon('party', 1)} 파티에 초대했어요`); }
  },
  'friend-add': async (el, ctx) => {
    const res = await ctx.act('friend/add', { id: el.dataset.id });
    if (res.ok) { sfx('check'); toast(`${uiIcon('friend', 1)} 친구가 됐어요!`); }
  },
  'friend-open': (el, ctx) => openFriendAdd(ctx),
  'friend-remove': async (el, ctx) => {
    const p = playersById([el.dataset.id], ctx.today)[0];
    if (await confirmDialog(`${esc(p ? p.name : '')}님을 친구에서 삭제할까요?`, { ok: '삭제', danger: true })) ctx.act('friend/remove', { id: el.dataset.id });
  },
  'guild-join': async (el, ctx) => {
    if (ctx.state.social.guild && !(await confirmDialog('지금 길드를 떠나 새 길드에 가입할까요?<br><span class="muted">지금 길드 공용 스케쥴에 올린 일정은 그 길드에 남아요.</span>', { ok: '가입' }))) return;
    const res = await ctx.act('guild/join', { id: el.dataset.id });
    if (res.ok) { sfx('check'); toast(`${esc(guildById(el.dataset.id).name)} 길드에 가입했어요!`); }
  },
  'guild-leave': async (el, ctx) => {
    if (await confirmDialog('길드를 탈퇴할까요?', { ok: '탈퇴', danger: true })) ctx.act('guild/leave', {});
  },
  'guild-chat': (el, ctx) => { if (ctx.chat) ctx.chat.open('guild'); },
  'party-chat': (el, ctx) => { if (ctx.chat) ctx.chat.open('party'); },
};

export const partyView = {
  signature: (ctx) => sig(ctx, 'party'),
  render(ctx) {
    const s = ctx.state;
    const party = playersById(s.social.party, ctx.today);
    const cp = combatPower(s);
    const slots = [`<div class="pm me">${myFace(s, 2)}${jobLine(heroStats(s).job ? heroStats(s).job.id : null)}<div class="nm">${esc(s.profile.name)}</div><div class="cp">${fmt(cp)}</div></div>`];
    for (const p of party) {
      slots.push(`<div class="pm">${face(p, 2)}${jobLine(p.job)}<div class="nm">${esc(p.name)}</div><div class="cp">${fmt(p.cp)}</div>
        <button class="pm-x" data-act="party-kick" data-id="${p.id}" title="내보내기">×</button></div>`);
    }
    for (let i = party.length; i < RAID.partyMax - 1; i++) slots.push(`<button class="pm empty" data-act="party-invite">${uiIcon('plus', 2)}<span>초대</span></button>`);
    return `
      <div class="section-title">${uiIcon('party', 1)} 파티 <span class="muted">${party.length + 1}/${RAID.partyMax} · 합계 전투력 ${fmt(cp + party.reduce((a, p) => a + p.cp, 0))}</span>
        ${party.length ? '<button class="btn ghost small push" data-act="party-disband">해산</button>' : ''}</div>
      <div class="party-row">${slots.join('')}</div>
      <div class="soc-hint muted small">파티원은 필드 보스 · 레이드에 함께 들어가요.
        <button class="btn ghost small" data-act="party-chat">${uiIcon('chat', 1)} 파티 채팅</button></div>
      ${boardHtml(ctx, 'party', { emptyHint: party.length ? '' : '파티원을 초대하면 파티원이 올린 일정도 여기에 보여요. 내 일정은 지금도 올릴 수 있어요.' })}`;
  },
  actions,
};

export const guildView = {
  signature: (ctx) => sig(ctx, 'guild'),
  render(ctx) {
    const s = ctx.state;
    const g = guildById(s.social.guild);
    const others = GUILDS.filter((x) => x.id !== s.social.guild).map((x) => {
      const n = guildMembers(x.id, ctx.today).length;
      return `<div class="pl-row gd"><span class="gd-dot" style="background:${x.color}"></span><div class="pl-info"><b>${esc(x.name)}</b><span class="muted">${esc(x.motto)} · ${n}명</span></div>
        <button class="btn small ${g ? '' : 'primary'}" data-act="guild-join" data-id="${x.id}">${g ? '옮기기' : '가입'}</button></div>`;
    }).join('');
    if (!g) {
      return `
        <div class="section-title">${uiIcon('crown', 1)} 길드</div>
        <div class="soc-card"><b>아직 길드가 없어요</b><p class="muted small">길드에 가입하면 길드 채팅 · 길드 공용 스케쥴(모임 일정 · 링크 공유)을 쓸 수 있어요.</p></div>
        <div class="section-title">${uiIcon('crown', 1)} 길드 찾기</div>
        ${others}`;
    }
    const members = guildMembers(g.id, ctx.today);
    const hour = new Date().getHours();
    const top = members.slice(0, 10).map((p) => playerRow(ctx, p, { online: isOnline(p.id, ctx.today, hour), actions: memberActions(ctx, p) })).join('');
    return `
      <div class="soc-card guild" style="--gc:${g.color}">
        <div class="gd-top"><span class="gd-dot" style="background:${g.color}"></span><b class="gd-name">${esc(g.name)}</b><span class="muted small">${members.length + 1}명</span>
          <button class="btn ghost small push" data-act="guild-chat">${uiIcon('chat', 1)} 길드 채팅</button></div>
        <div class="muted small">${esc(g.motto)}</div>
      </div>
      ${boardHtml(ctx, 'guild')}
      <div class="section-title">${uiIcon('crown', 1)} 길드원 <span class="muted">전투력 순 · 상위 10명</span></div>
      ${top}
      <div class="section-title">${uiIcon('crown', 1)} 다른 길드</div>
      ${others}
      <button class="btn ghost small block" style="margin-top:6px" data-act="guild-leave">길드 탈퇴</button>`;
  },
  actions,
};

export const friendsView = {
  signature: (ctx) => sig(ctx, 'friends'),
  render(ctx) {
    const s = ctx.state;
    const friends = playersById(s.social.friends, ctx.today);
    const hour = new Date().getHours();
    const rows = friends.map((p) => playerRow(ctx, p, {
      online: isOnline(p.id, ctx.today, hour),
      actions: `<span class="pl-acts">${memberActions(ctx, p, { friend: false }).replace(/^<span class="pl-acts">|<\/span>$/g, '')}<button class="btn small ghost" data-act="friend-remove" data-id="${p.id}" title="친구 삭제">×</button></span>`,
    })).join('');
    return `
      <div class="section-title">${uiIcon('friend', 1)} 친구 <span class="muted">${friends.length}/${FRIEND_MAX}</span>
        <button class="btn primary small push" data-act="friend-open">${uiIcon('plus', 1)} 친구 추가</button></div>
      ${friends.length ? '' : '<div class="soc-card"><b>아직 친구가 없어요</b><p class="muted small">친구를 추가하면 친구 공용 스케쥴에서 서로의 일정을 볼 수 있어요. 길드원 · 필드에서 만난 사람을 친구로 추가해 보세요.</p></div>'}
      ${boardHtml(ctx, 'friends', { emptyHint: friends.length ? '' : '친구가 올린 일정이 여기에 보여요. 내 일정은 지금도 올릴 수 있어요.' })}
      ${friends.length ? `<div class="section-title">${uiIcon('friend', 1)} 친구 목록</div>${rows}` : ''}`;
  },
  actions,
};

/** 채팅 · 다른 화면에서 '길드 찾기' → 소셜 › 길드 */
export function openGuilds(ctx) {
  ctx.switchTab('guild');
}
