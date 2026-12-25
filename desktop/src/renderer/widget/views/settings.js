// 설정 묶음: 작은 탭 4개 — 위젯(화면 포함) · 알림 · 일정 · 계정 (Windows · 안드로이드 · 웹이 같은 구성, 그 기기에서 동작하는 줄만)
import { calAvailable, calPrefs, openCalImport } from '../cal-sync.js';
import { CATEGORIES, CATEGORY_ORDER, WEEKDAYS_KO, DEFAULT_GROUP_ID } from '../../../core/constants.js';
import { catIcon, uiIcon } from '../../shared/sprite-canvas.js';
import { esc, confirmDialog, toast, openModal } from '../ui.js';
import { getAuth, socialProfile, authMessage, emailFieldsHtml, readEmailFields, cloudOAuth } from '../login.js';
import { LANGS, getLang, setLang, t as tr } from '../../shared/i18n.js';
import { openDailyForm, groupDot } from '../forms.js';
import { PRIVACY_URL, TERMS_URL } from '../../shared/legal.js';

const toggle = (key, on) => `<label class="toggle"><input type="checkbox" data-setting="${key}" ${on ? 'checked' : ''}><span></span></label>`;
const daysText = (days) => (days.length === 7 ? '매일' : days.join() === '1,2,3,4,5' ? '평일' : days.join() === '0,6' ? '주말' : days.map((d) => WEEKDAYS_KO[d]).join('·'));
/** 'win' = Windows 위젯, 'android' = 안드로이드 앱(네이티브 필드), 'web' = 브라우저 */
const platformOf = (ctx) => (!ctx.isWeb ? 'win' : ctx.api.nativeField ? 'android' : 'web');
const title = (icon, text, extra = '') => `<div class="section-title">${icon ? `${uiIcon(icon, 1)} ` : ''}${text}${extra}</div>`;
const row = (label, desc, control) => `<div class="row-setting"><div>${label}${desc ? `<div class="desc">${desc}</div>` : ''}</div>${control}</div>`;
const seg = (key, cur, opts) => `<div class="seg">${opts.map(([k, l]) => `<button data-act="set" data-key="${key}" data-v="${k}" class="${cur === k ? 'on' : ''}">${l}</button>`).join('')}</div>`;
const note = (text) => `<div class="set-note">${text}</div>`;

/** 그래픽: 테마 · 배경 불투명도 · 필드화면(작업표시줄 전투) */
function graphicHtml(ctx) {
  const s = ctx.state.settings;
  const p = platformOf(ctx);
  const theme = p === 'win'
    ? row('테마', '', seg('theme', s.theme, [['dark', '다크'], ['light', '라이트']]))
    : row('테마', '기기 설정을 따르거나 직접 골라요', seg('appTheme', s.appTheme || 'system', [['system', '기기 설정'], ['dark', '다크'], ['light', '라이트']]));
  const opacity = p === 'android' ? ''
    : row('배경 불투명도', p === 'win' ? '위젯 배경 · 작업표시줄 장소 배경' : '필드화면 장소 배경', `<input type="range" min="50" max="100" value="${Math.round(s.widgetOpacity * 100)}" data-setting-range="widgetOpacity" style="width:130px">`);
  const calm = row('흔들림 · 번쩍임 줄이기', '화면이 흔들리거나 번쩍이는 전투 연출을 약하게', toggle('reduceFx', s.reduceFx));
  if (p === 'win') {
    return `${title('star', '화면')}${theme}${opacity}${calm}
      ${title('dungeon', '작업표시줄 필드')}
      ${row('전투 표시', '작업표시줄 위 필드 · 단축키 Ctrl+Alt+B', toggle('battleEnabled', s.battleEnabled))}
      ${row('클릭 상호작용', '슬라임 클릭 공격 · 용사 클릭 시 위젯 열기', toggle('battleInteractive', s.battleInteractive))}`;
  }
  if (p === 'android') {
    return `${title('star', '화면')}${theme}${calm}`;
  }
  return `${title('star', '화면')}${theme}${opacity}${calm}
    ${title('dungeon', '필드화면')}
    ${row('클릭 상호작용', '슬라임을 눌러 공격', toggle('battleInteractive', s.battleInteractive))}`;
}

/** 알림: 일정 알림 · 알림 시점 · 효과음 */
function notifyHtml(ctx) {
  const s = ctx.state.settings;
  const p = platformOf(ctx);
  const where = p === 'win' ? 'Windows 알림으로' : p === 'android' ? '휴대폰 알림으로' : '알림으로';
  return `${title('chat', '일정 알림')}
    ${row('일정 알림', `시간을 정한 일정 · 일일임무를 ${where}`, toggle('notifications', s.notifications))}
    ${row('알림 시점', '', `<select data-setting-select="notifyLeadMinutes">${[0, 5, 10, 15, 30].map((m) => `<option value="${m}" ${s.notifyLeadMinutes === m ? 'selected' : ''}>${m ? `${m}분 전` : '정각'}</option>`).join('')}</select>`)}
    ${row('필드 보스 알림', '매일 오후 8시 55분', toggle('notifyBoss', s.notifyBoss))}
    ${row('광고 보상 알림', '오늘 받을 광고 보상이 남았을 때 오후 8시 30분', toggle('notifyAds', s.notifyAds))}
    ${title('heart', '소리')}
    ${row('효과음', '임무 체크 · 보상 · 전투 소리', toggle('sound', s.sound))}`;
}

/** 위젯: 화면(테마 · 배경 · 필드) + Windows 위젯 창 · 안드로이드 홈 화면 (예전 그래픽 메뉴를 합침) */
function widgetHtml(ctx) {
  return `${graphicHtml(ctx)}${deviceHtml(ctx)}`;
}
function deviceHtml(ctx) {
  const s = ctx.state.settings;
  const p = platformOf(ctx);
  if (p === 'win') {
    return `${title('pin', '위젯 창')}
      ${row('항상 위에 표시', '다른 창보다 위에 둡니다', toggle('widgetAlwaysOnTop', s.widgetAlwaysOnTop))}
      ${row('Windows 시작 시 실행', '설치판에서만 동작', toggle('launchAtLogin', s.launchAtLogin))}
      ${title('', '단축키')}
      <div class="key-list">
        <div><kbd>Ctrl+Alt+Q</kbd><span>위젯 열기 · 숨기기</span></div>
        <div><kbd>Ctrl+Alt+B</kbd><span>작업표시줄 전투 표시 · 숨기기</span></div>
        <div><kbd>Ctrl+1~5</kbd><span>탭 묶음 (일정 · 모험 · 소셜 · 용사 · 설정)</span></div>
        <div><kbd>Ctrl+Tab</kbd><span>묶음 안의 다음 작은 탭 (Shift는 이전)</span></div>
      </div>`;
  }
  const list = platformSection(ctx);
  if (list) {
    return `${list}
      ${note('필드화면 · 라이브 배경화면 · 화면 위 용사 · 홈 위젯(용사)은 모두 하나뿐인 같은 필드예요. 하나를 켜면 같은 용사 · 같은 슬라임이 그곳에서도 이어져요.')}`;
  }
  return note('홈 화면 위젯 · 라이브 배경화면 · 화면 위 용사는 안드로이드 앱, 작업표시줄 위젯은 Windows 앱에서 쓸 수 있어요.');
}

/** 일정: 하루 시작 시각 · 일일임무 관리 · 일정 그룹 */
function scheduleHtml(ctx) {
  const { state } = ctx;
  const s = state.settings;
  const dailies = [...state.dailies].sort((a, b) => CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category));
  const dailyList = dailies.map((d) => `
    <div class="quest" style="--c:${CATEGORIES[d.category].color}">
      ${catIcon(d.category, 2)}
      <div class="q-body" data-act="edit-daily" data-id="${d.id}">
        <div class="q-title">${esc(d.title)}</div>
        <div class="q-meta"><span>${CATEGORIES[d.category].label}</span><span>${daysText(d.days)}</span>${d.time ? `<span>${d.time}</span>` : ''}</div>
      </div>
      <button class="icon-btn" data-act="edit-daily" data-id="${d.id}" title="수정">${uiIcon('edit', 2)}</button>
    </div>`).join('');
  return `${title('calendar', '하루')}
    ${row('하루 시작 시각', '밤늦게 끝낸 임무를 전날로 칠 때', `<select data-setting-select="dayStartHour">${[0, 1, 2, 3, 4, 5, 6].map((h) => `<option value="${h}" ${s.dayStartHour === h ? 'selected' : ''}>${h === 0 ? '자정 (0시)' : `새벽 ${h}시`}</option>`).join('')}</select>`)}

    ${title('calendar', '구글 캘린더 불러오기')}
    ${calAvailable()
    ? row(calPrefs().on ? '불러오는 중' : '휴대폰 캘린더 일정을 앱으로', calPrefs().on ? `캘린더 ${calPrefs().ids.length}개 · 앱을 열 때마다 맞춰요` : '제목 · 날짜 · 시각만 읽어요. 원래 캘린더는 그대로예요', `<button class="btn small ${calPrefs().on ? '' : 'primary'}" data-act="cal-import">${calPrefs().on ? '바꾸기' : '불러오기'}</button>`)
    : note('안드로이드 앱에서 켜면 여기에도 같은 일정이 보여요.')}

    ${title('sword', '일일임무 관리', ` <span class="count">${dailies.length}개</span>`)}
    ${dailyList || '<div class="empty">일일임무가 없어요.</div>'}
    <button class="btn block ghost" data-act="new-daily">${uiIcon('plus', 1)} 일일임무 추가</button>

    ${title('calendar', '일정 그룹', ` <span class="count">${(state.groups || []).length}개</span>`)}
    ${(state.groups || []).map((g) => `
      <div class="row-setting">
        <div style="display:flex;align-items:center;gap:6px">${groupDot(g)} ${esc(g.name)}${g.id === DEFAULT_GROUP_ID ? '<span class="desc">· 임무 분류 색 사용</span>' : ''}</div>
        ${g.id === DEFAULT_GROUP_ID ? '' : `<button class="icon-btn" data-act="group-del" data-id="${g.id}" title="그룹 삭제">${uiIcon('trash', 2)}</button>`}
      </div>`).join('')}
    <div class="form-inline">
      <input type="text" id="group-name-input" maxlength="12" placeholder="새 그룹 이름 (예: 동호회)">
      <button class="btn primary" data-act="group-add">추가</button>
    </div>`;
}

/** 계정: 프로필 · 모험 기록 · 데이터 · 관리자 */
function accountHtml(ctx) {
  const { state, isWeb } = ctx;
  const p = platformOf(ctx);
  const where = p === 'win' ? '이 PC' : p === 'android' ? '이 휴대폰' : '이 브라우저';
  const dataNote = p === 'win'
    ? `게임은 ${where}에서 돌고, 바뀐 기록은 서버 계정에 저절로 맞춰져요. 내보낸 JSON은 백업이나 다른 PC로 옮길 때 씁니다.`
    : `게임은 ${where}에서 돌고, 바뀐 기록은 서버 계정에 저절로 맞춰져요. Windows 앱에서 내보낸 JSON을 가져올 수 있어요.`;
  return `${loginLinkHtml(ctx)}
    ${title('trophy', '모험 기록')}
    <div class="stat-grid" data-live="stats">${statsHtml(state)}</div>

    ${title('', '데이터')}
    <div class="seg" style="gap:6px">
      ${isWeb ? '' : '<button class="btn small" data-act="export">내보내기</button>'}
      <button class="btn small" data-act="import">가져오기</button>
      ${isWeb ? '' : '<button class="btn small" data-act="open-folder">저장 폴더</button>'}
      <button class="btn small danger" data-act="reset">초기화</button>
    </div>
    ${note(dataNote)}

    ${title('star', '튜토리얼')}
    <div class="seg" style="gap:6px"><button class="btn small" data-act="tutorial">튜토리얼 다시 보기</button></div>

    ${blocksHtml(ctx)}

    ${title('', '약관 · 개인정보')}
    <div class="seg" style="gap:6px">
      <button class="btn small" data-act="open-url" data-url="${esc(PRIVACY_URL)}">개인정보처리방침</button>
      <button class="btn small" data-act="open-url" data-url="${esc(TERMS_URL)}">이용약관 · 운영정책</button>
    </div>

    <div class="set-foot">글꼴: Galmuri (SIL Open Font License 1.1)</div>`;
}

/** 차단 목록: 채팅에서 차단한 용사 (풀기) */
function blocksHtml(ctx) {
  const live = ctx.live;
  if (!live) return '';
  const list = live.data.blocked || [];
  return `${title('close', '차단 목록', ` <span class="count">${list.length}</span>`)}
    ${list.length
    ? list.map((b) => `<div class="blk-row"><span>${esc(b.name)}</span><button class="btn small ghost" data-act="unblock" data-id="${esc(b.id)}" data-name="${esc(b.name)}">차단 풀기</button></div>`).join('')
    : note('채팅에서 다른 용사의 메시지를 누르면 신고하거나 차단할 수 있어요. 차단한 용사의 채팅 · 초대 · 친구 요청 · 공용 일정은 보이지 않아요.')}`;
}

/** 카카오 · Google 연동: 실행 환경에서 계정을 받아 지금 계정에 붙인다 */
async function linkSocial(ctx, prov) {
  const auth = getAuth();
  if (auth.cloud) {
    try {
      ctx.session = await cloudOAuth(ctx.api, auth, prov, { link: true });
      toast(esc(tr('acct.linkedDone', { what: tr(prov === 'kakao' ? 'acct.kakaoRow' : 'acct.googleRow') })), { kind: 'level' });
      ctx.rerender(true);
    } catch (err) {
      if (err && err.code === 'superseded') return; // 다시 눌러 새로 시작함
      toast(esc(authMessage(err)), { kind: 'error', life: 4200 });
    }
    return;
  }
  const g = await socialProfile(ctx.api, prov);
  if (!g.ok) {
    toast(esc(g.message), { kind: 'error', life: 4200 });
    return;
  }
  try {
    ctx.session = getAuth().linkSocial(prov, g.profile);
    toast(esc(tr('acct.linkedDone', { what: tr(prov === 'kakao' ? 'acct.kakaoRow' : 'acct.googleRow') })), { kind: 'level' });
    ctx.rerender(true);
  } catch (err) {
    toast(esc(authMessage(err)), { kind: 'error' });
  }
}

/** 서버 저장 상태 한 줄 (설정 · 계정) */
export function syncStatusText(ctx) {
  const sy = ctx.sync && ctx.sync.status ? ctx.sync.status() : null;
  if (!sy) return '';
  if (sy.kind === 'offline' || sy.kind === 'error') return tr('sync.offline');
  if (sy.dirty) return tr('sync.pending');
  const time = sy.at ? new Date(sy.at).toLocaleTimeString(getLang() === 'en' ? 'en-US' : 'ko-KR', { hour: '2-digit', minute: '2-digit' }) : '—';
  return tr('sync.ok', { time });
}

/** 로그인 연동: 지금 계정 · 이메일 / Google 연동 · 로그아웃 · 언어 */
function loginLinkHtml(ctx) {
  const se = getAuth().session() || ctx.session || { guest: true };
  const who = se.guest ? tr('acct.guest') : esc(se.email || (se.google && se.google.email) || se.name || '');
  const prov = se.guest ? 'guest' : se.provider;
  const linkRow = (label, value, act) => `<div class="row-setting link-row" data-link="${act}"><div>${label}
      <div class="desc">${value ? `<span class="ok-dot"></span>${tr('acct.linked')} · ${esc(value)}` : tr('acct.notLinked')}</div></div>
      ${value ? `<span class="link-state">${tr('acct.linked')}</span>` : `<button class="btn small primary" data-act="${act}">${tr('acct.link')}</button>`}</div>`;
  const lang = getLang();
  const auth = getAuth();
  const syncText = syncStatusText(ctx);
  const cloudRows = auth.cloud ? `${row(tr('sync.row'), `<span data-live="sync">${esc(syncText)}</span>`, '')}
    ${se.pendingEmail ? note(esc(tr('acct.pendingEmail', { email: se.pendingEmail }))) : ''}` : '';
  const deleteRow = auth.cloud ? row(tr('acct.delete'), tr('acct.deleteDesc'), `<button class="btn small danger" data-act="delete-account">${tr('acct.delete')}</button>`) : '';
  return `${title('lock', tr('acct.title'))}
    <div class="acct-card ${prov}">
      <span class="acct-badge">${prov === 'google' ? 'G' : prov === 'kakao' ? 'K' : prov === 'email' ? '@' : '?'}</span>
      <div><div class="desc">${tr('acct.current')}</div><b data-live="acct-who">${who}</b></div>
      <button class="btn small ghost push" data-act="logout">${tr('acct.logout')}</button>
    </div>
    ${se.guest ? note(tr('acct.guestWarn')) : ''}
    ${linkRow(tr('acct.emailRow'), se.email, 'link-email')}
    ${linkRow(tr('acct.kakaoRow'), se.kakao ? (se.kakao.email || se.kakao.name || 'Kakao') : null, 'link-kakao')}
    ${linkRow(tr('acct.googleRow'), se.google ? (se.google.email || se.google.name || 'Google') : null, 'link-google')}
    ${cloudRows}
    ${row(tr('acct.language'), tr('acct.languageDesc'), `<div class="seg">${LANGS.map((l) => `<button data-act="lang" data-v="${l.key}" class="${l.key === lang ? 'on' : ''}">${l.label}</button>`).join('')}</div>`)}
    ${note(tr(auth.cloud ? 'acct.cloudOn' : 'acct.deviceNote'))}
    ${deleteRow}`;
}

const SECTIONS = { graphic: graphicHtml, notify: notifyHtml, widget: widgetHtml, schedule: scheduleHtml, account: accountHtml };

/** 설정 작은 탭 하나 (그리기만 다르고 동작 · 입력 연결은 같다) */
function settingsSection(key) {
  return {
    signature(ctx) {
      const { state } = ctx;
      return JSON.stringify([key, ctx.live ? ctx.live.data.rev || 0 : -1, state.settings, state.profile.name, state.groups, state.dailies.map((d) => [d.id, d.title, d.days, d.time, d.category, d.difficulty]), Boolean(state.admin && state.admin.on)]);
    },
    render: (ctx) => `<div class="set-page set-${key}">${SECTIONS[key](ctx)}</div>`,
    live(root, ctx) {
      const box = root.querySelector('[data-live=stats]');
      if (box) box.innerHTML = statsHtml(ctx.state);
    },
    bind: (root, ctx) => bindSettings(root, ctx),
    actions,
  };
}

function bindSettings(root, ctx) {
  root.querySelectorAll('[data-setting]').forEach((input) => {
    input.addEventListener('change', () => ctx.act('settings/update', { patch: { [input.dataset.setting]: input.checked } }));
  });
  root.querySelectorAll('[data-setting-select]').forEach((sel) => {
    sel.addEventListener('change', () => ctx.act('settings/update', { patch: { [sel.dataset.settingSelect]: Number(sel.value) } }));
  });
  const range = root.querySelector('[data-setting-range]');
  if (range) {
    range.addEventListener('input', () => document.documentElement.style.setProperty('--opacity', String(range.value / 100)));
    range.addEventListener('change', () => ctx.act('settings/update', { patch: { widgetOpacity: range.value / 100 } }));
  }
  const group = root.querySelector('#group-name-input');
  if (group) group.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) actions['group-add'](null, ctx); });
}

const actions = {
  set: (el, ctx) => ctx.act('settings/update', { patch: { [el.dataset.key]: el.dataset.v } }),
  'new-daily': (_el, ctx) => openDailyForm(ctx),
  platform: async (el, ctx) => {
    if (!ctx.api.runPlatformAction) return;
    const res = await ctx.api.runPlatformAction(el.dataset.id);
    if (res && res.message) toast(esc(res.message), { life: 3200 });
    ctx.rerender(true); // 켜기/끄기 같은 버튼 글자 갱신
  },
  'group-add': async (_el, ctx) => {
    const input = document.getElementById('group-name-input');
    const res = await ctx.act('group/add', { name: input ? input.value : '' });
    if (res.ok) {
      const fresh = document.getElementById('group-name-input');
      if (fresh) fresh.value = '';
      toast('일정 그룹을 추가했어요.');
    }
  },
  'group-del': async (el, ctx) => {
    const g = (ctx.state.groups || []).find((x) => x.id === el.dataset.id);
    if (!g) return;
    if (await confirmDialog(`그룹 「${esc(g.name)}」을(를) 지울까요?<br><span style="color:var(--muted)">이 그룹의 일정은 '기본' 그룹으로 옮겨져요.</span>`, { ok: '삭제', danger: true })) {
      await ctx.act('group/delete', { id: g.id });
    }
  },
  export: async (_el, ctx) => {
    const res = await ctx.api.exportData();
    if (res && res.ok) toast(res.path ? `내보냄: ${esc(res.path)}` : '내보내기 완료', { life: 3500 });
  },
  import: async (_el, ctx) => {
    if (!(await confirmDialog('가져온 데이터로 <b>지금 데이터를 덮어씁니다.</b> 계속할까요?', { ok: '가져오기', danger: true }))) return;
    const res = await ctx.api.importData();
    if (res && res.ok) toast('데이터를 가져왔어요.');
    else if (res && res.error) toast(esc(res.error), { kind: 'error' });
  },
  'open-folder': (_el, ctx) => ctx.api.openDataFolder(),
  'link-email': (_el, ctx) => {
    openModal(`<h3>${uiIcon('lock', 1)} ${tr('acct.emailRow')} ${tr('acct.link')}</h3>
      <form class="login-form in-modal" novalidate>${emailFieldsHtml('link')}
        <div class="login-msg" role="alert"></div>
        <div class="modal-actions"><span class="spacer"></span>
          <button type="button" class="btn ghost" data-r="cancel">${tr('common.cancel')}</button>
          <button type="submit" class="btn primary">${tr('acct.link')}</button></div></form>`, (el, close) => {
      const form = el.querySelector('form');
      el.querySelector('[data-r="cancel"]').addEventListener('click', () => close());
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const msg = form.querySelector('.login-msg');
        try {
          const { email, pw } = readEmailFields(form, 'link');
          ctx.session = await getAuth().linkEmail(email, pw);
          close();
          toast(esc(tr('acct.linkedDone', { what: tr('acct.emailRow') })), { kind: 'level' });
          ctx.rerender(true);
        } catch (err) {
          msg.textContent = authMessage(err);
          msg.className = 'login-msg error';
        }
      });
      setTimeout(() => { if (!(document.activeElement && document.activeElement.tagName === 'INPUT')) el.querySelector('#login-email').focus(); }, 30);
    });
  },
  'link-kakao': (_el, ctx) => linkSocial(ctx, 'kakao'),
  'link-google': (_el, ctx) => linkSocial(ctx, 'google'),
  logout: async (_el, ctx) => {
    const se = getAuth().session();
    if (se && se.guest) {
      if (!(await confirmDialog(esc(tr('acct.logoutGuestAsk')), { ok: tr('acct.logout'), danger: true }))) return;
    } else if (!(await confirmDialog(esc(tr('acct.logoutAsk')), { ok: tr('acct.logout') }))) return;
    if (ctx.sync) { await ctx.sync.flush(); ctx.sync.stop(); }
    await getAuth().signOut();
    await ctx.relogin();
  },
  'cal-import': (_el, ctx) => openCalImport(ctx),
  tutorial: (_el, ctx) => { if (ctx.startTutorial) ctx.startTutorial(); },
  unblock: async (el, ctx) => {
    if (!ctx.live) return;
    try {
      await ctx.live.unblock(el.dataset.id);
      toast(`${esc(el.dataset.name)}님 차단을 풀었어요`);
      ctx.rerender(true);
    } catch (e) {
      toast(esc(e.message || '처리하지 못했어요.'));
    }
  },
  'delete-account': async (_el, ctx) => {
    if (!(await confirmDialog(esc(tr('acct.deleteAsk')), { ok: tr('acct.delete'), danger: true }))) return;
    try {
      if (ctx.sync) ctx.sync.stop();
      await getAuth().deleteAccount();
    } catch (err) {
      toast(esc(authMessage(err)), { kind: 'error' });
      return;
    }
    await ctx.act('data/reset', {});
    toast(esc(tr('acct.deleted')));
    await ctx.relogin();
  },
  lang: (el) => {
    setLang(el.dataset.v);
    // 메뉴 · 로그인 문구를 새 언어로 (화면을 처음부터 다시 그린다)
    window.location.reload();
  },
  reset: async (_el, ctx) => {
    if (!(await confirmDialog('레벨·장비·골드·일정이 모두 <b>처음 상태</b>로 돌아갑니다.<br>정말 초기화할까요?', { ok: '초기화', danger: true }))) return;
    await ctx.act('data/reset', {});
    toast('새 모험을 시작합니다!');
  },
};

export const settingsViews = {
  notify: settingsSection('notify'),
  widget: settingsSection('widget'),
  schedule: settingsSection('schedule'),
  account: settingsSection('account'),
};

/** 실행 환경(예: 안드로이드 앱)이 추가하는 설정 줄 */
function platformSection(ctx) {
  const list = (ctx.api.platformSettings && ctx.api.platformSettings()) || [];
  if (!list.length) return '';
  const title = ctx.api.platformTitle || '이 기기';
  return `<div class="section-title">${uiIcon('pin', 1)} ${esc(title)}</div>${list.map((x) => `
    <div class="row-setting"><div>${esc(x.label)}<div class="desc">${esc(x.desc || '')}</div></div>
      <button class="btn small" data-act="platform" data-id="${esc(x.id)}">${esc(x.button || '열기')}</button></div>`).join('')}`;
}

function statsHtml(state) {
  const st = state.stats;
  const rows = [
    ['완료한 임무', st.questsDone], ['처치한 슬라임', st.slimesDefeated], ['킹 슬라임 토벌', st.kingsDefeated],
    ['획득한 장비', st.itemsFound], ['전설 장비', st.legendaryFound], ['누적 골드', st.goldEarned],
    ['퍼펙트 데이', Object.keys(state.perfectDays).length], ['모은 달력조각', st.piecesEarned], ['기절', st.faints],
  ];
  return rows.map(([k, v]) => `<div><span>${k}</span><b>${Number(v || 0).toLocaleString('ko-KR')}</b></div>`).join('');
}
