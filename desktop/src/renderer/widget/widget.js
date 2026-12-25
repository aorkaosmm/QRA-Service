// 위젯 진입점: 상태 구독, 머리말(용사 정보), 탭 전환(아래 탭 4묶음 + 작은 탭), 보상 연출
import { gotHtml } from './dismantle-ui.js';
import { restorePass } from './billing.js';
import { RARITIES, AD_EXTRA } from '../../core/constants.js';
import { dayKey, parseKey } from '../../core/dates.js';
import { heroStats } from '../../core/progression.js';
import { dailiesForDay, isDailyDone, tasksForDay, isTaskDone } from '../../core/selectors.js';
import { fieldBossWindow } from '../../core/adventure.js';
import { resolveApi } from '../shared/api.js';
import { uiIcon, drawHero } from '../shared/sprite-canvas.js';
import { jobLook, jobTitle, jobTitleColor } from '../../shared/job-looks.js';
import { setFxOf } from '../../shared/set-fx.js';
import { setSoundEnabled, sfx } from '../shared/sfx.js';
import { esc, toast, floatText, isModalOpen, openModal } from './ui.js';
import { openChest, chestKindFor } from './chest-open.js';
import { calendarView } from './views/calendar.js';
import { todayView } from './views/today.js';
import { bagView } from './views/bag.js';
import { shopView, auctionView, forgeView, decoView } from './views/shop.js';
import { passView } from './views/pass.js';
import { passRewardText } from '../../core/pass.js';
import { settingsViews, syncStatusText } from './views/settings.js';
import { dungeonView, dungeonBack } from './views/dungeon.js';
import { fieldView } from './views/field.js';
import { partyView, guildView, friendsView, openGuilds } from './views/social.js';
import { rankingView } from './views/ranking.js';
import { rowActions } from './views/rows.js';
import { mountChat } from './chat.js';
import { jobReady, jobLabel } from './jobs-ui.js';
import { paintDeco } from './deco-look.js';
import { bindClickFx } from './click-fx.js';
import { runTutorial, tabTips } from './tutorial.js';
import { syncCalendar } from './cal-sync.js';
import { openTaskForm } from './forms.js';
import { ensureLogin, getAuth } from './login.js';
import { TEST_PERIOD, TEST_GRANT } from '../../core/engine.js';
import { createSync } from '../shared/cloud-sync.js';
import { createMarket } from '../shared/market-live.js';
import { createLive } from '../shared/social-live.js';
import { cloudConfig } from '../shared/cloud-config.js';
import { APP_NAME, navLabel, getLang, t as tr } from '../shared/i18n.js';

/** 작은 탭 = 화면 하나 */
const SUBS = {
  calendar: { label: '캘린더', icon: 'calendar', view: calendarView },
  today: { label: '오늘', icon: 'sword', view: todayView },
  deco: { label: '꾸미기', icon: 'piece', view: decoView },
  pass: { label: '패스', icon: 'pass', view: passView },
  dungeon: { label: '던전', icon: 'dungeon', view: dungeonView },
  field: { label: '사냥터', icon: 'slime', view: fieldView },
  ranking: { label: '랭킹', icon: 'trophy', view: rankingView },
  guild: { label: '길드', icon: 'crown', view: guildView },
  party: { label: '파티', icon: 'party', view: partyView },
  friends: { label: '친구', icon: 'friend', view: friendsView },
  bag: { label: '가방', icon: 'bag', view: bagView },
  forge: { label: '대장간', icon: 'flame', view: forgeView },
  shop: { label: '상점', icon: 'shop', view: shopView },
  auction: { label: '경매장', icon: 'coin', view: auctionView },
  'set-notify': { label: '알림', icon: 'chat', view: settingsViews.notify },
  'set-widget': { label: '위젯', icon: 'pin', view: settingsViews.widget },
  'set-schedule': { label: '일정', icon: 'calendar', view: settingsViews.schedule },
  'set-account': { label: '계정', icon: 'crown', view: settingsViews.account },
};
/** 아래 탭 5개 = 묶음. 묶음을 누르면 그 묶음에서 마지막으로 본 작은 탭으로 */
const GROUPS = [
  { key: 'plan', label: '일정', icon: 'calendar', subs: ['calendar', 'today', 'pass', 'deco'] },
  { key: 'adventure', label: '모험', icon: 'dungeon', subs: ['dungeon', 'field', 'ranking'] },
  { key: 'social', label: '소셜', icon: 'party', subs: ['guild', 'party', 'friends'] },
  { key: 'hero', label: '용사', icon: 'bag', subs: ['bag', 'forge', 'shop', 'auction'] },
  { key: 'settings', label: '설정', icon: 'gear', subs: ['set-widget', 'set-notify', 'set-schedule', 'set-account'] },
];
const groupOf = (sub) => GROUPS.find((g) => g.subs.includes(sub)) || GROUPS[0];
/** 탭 이름(작은 탭 또는 묶음, 예전 저장의 'settings' 포함) → 작은 탭 */
function resolveTab(key, last) {
  if (key === 'set-graphic') return 'set-widget'; // 예전 그래픽 메뉴는 위젯에 합쳤다
  if (SUBS[key]) return key;
  const g = GROUPS.find((x) => x.key === key);
  if (!g) return null;
  return last && g.subs.includes(last[g.key]) ? last[g.key] : g.subs[0];
}
/** 묶음 배지: 숫자는 더하고, 숫자가 없으면 '!' */
function groupBadge(g, badges) {
  let n = 0;
  let bang = false;
  for (const k of g.subs) {
    const b = badges[k];
    if (typeof b === 'number') n += b;
    else if (b) bang = true;
  }
  return n || (bang ? '!' : 0);
}
const badgeText = (b) => (b > 99 ? '99+' : b);

const UI_KEY = 'calendar-rpg-widget-ui';
const $ = (id) => document.getElementById(id);

function loadUi() {
  try {
    return JSON.parse(localStorage.getItem(UI_KEY)) || {};
  } catch {
    return {};
  }
}

async function main() {
  const api = await resolveApi();
  document.documentElement.lang = getLang();
  // 처음(로그인 안 됨)이면 로그인 화면부터: 이메일 가입 · 로그인, Google, 게스트
  const firstSession = await ensureLogin(api);
  const init = await api.init();
  const saved = loadUi();
  const lastSubs = Object.fromEntries(GROUPS.map((g) => [g.key, g.subs.includes((saved.subs || {})[g.key]) ? saved.subs[g.key] : g.subs[0]]));

  // 묶음 안의 작은 탭 줄 (본문 바로 위). ctx 보다 먼저 만들어 둔다 (처음 실행 때 '새 장비' 정리가 탭을 다시 그림)
  const subEl = document.createElement('nav');
  subEl.id = 'subtabs';
  subEl.className = 'subtabs';
  $('view').before(subEl);

  const ctx = {
    api,
    state: init.state,
    isWeb: init.platform === 'web',
    today: dayKey(Date.now(), init.state.settings.dayStartHour),
    ui: {
      tab: resolveTab(saved.tab, lastSubs) || 'calendar',
      subs: lastSubs,
      compact: Boolean(saved.compact),
      invSort: saved.invSort || 'rarity',
      invFilter: 'all',
      seen: new Set(saved.seen || []),
      month: null,
      selected: null,
      quickDraft: '',
    },
    tasksFor: (day) => tasksForDay(ctx.state, day),
    saveUi() {
      try {
        localStorage.setItem(UI_KEY, JSON.stringify({
          tab: ctx.ui.tab, subs: ctx.ui.subs, compact: ctx.ui.compact, invSort: ctx.ui.invSort, seen: [...ctx.ui.seen].slice(-400),
        }));
      } catch {
        // 저장소 사용 불가 → 무시
      }
    },
    isNewItem: (id) => !ctx.ui.seen.has(id),
    markItemsSeen() {
      let changed = false;
      for (const it of ctx.state.inventory) {
        if (!ctx.ui.seen.has(it.id)) { ctx.ui.seen.add(it.id); changed = true; }
      }
      if (changed) { ctx.saveUi(); renderTabs(); }
    },
    async act(type, payload) {
      const res = await api.dispatch(type, payload);
      if (!res.ok) {
        toast(esc(res.error || '실패했어요.'), { kind: 'error' });
        sfx('error');
      }
      return res;
    },
    pendingAnchor: null,
    async complete(type, payload, anchorKey) {
      ctx.pendingAnchor = anchorKey;
      const res = await ctx.act(type, payload);
      setTimeout(() => { if (ctx.pendingAnchor === anchorKey) ctx.pendingAnchor = null; }, 500);
      return res;
    },
    rerender: (force) => renderView(force),
    auth: getAuth(),
    session: firstSession,
    // 로그아웃 → 로그인 화면 → 다시 들어오면 계정 화면을 새로
    async relogin() {
      ctx.session = await ensureLogin(api, { force: true });
      startSync();
      renderTabs();
      renderView(true);
      toast(esc(tr('login.welcome', { name: ctx.session.name || tr('login.guestName') })), { kind: 'level' });
    },
    switchTab: (key) => switchTab(key),
    // 열린 창이 상태가 바뀔 때마다 다시 그리고 싶으면 여기에 함수를 둔다 (닫히면 비운다)
    liveModal: null,
    // 보상 상자가 잠깐 가렸다가 다시 열 수 있는 창이면 다시 여는 함수 (닫히면 비운다)
    resumeModal: null,
  };

  // 처음 실행: 이미 가진 장비는 '새 장비'로 표시하지 않음
  if (!saved.seen) ctx.markItemsSeen();

  const t = parseKey(ctx.today);
  ctx.ui.month = { y: t.getFullYear(), m: t.getMonth() };
  ctx.ui.selected = ctx.today;

  /* ── 머리말 ───────────────────────── */
  $('gold-icon').innerHTML = uiIcon('coin', 1);
  $('today-icon').innerHTML = uiIcon('sword', 1);
  $('btn-pin').innerHTML = uiIcon('pin', 2);
  $('btn-min').innerHTML = uiIcon('min', 2);
  $('btn-close').innerHTML = uiIcon('close', 2);
  $('btn-pin').addEventListener('click', () => api.windowCmd('toggle-pin'));
  $('btn-min').addEventListener('click', () => api.windowCmd('minimize'));
  $('btn-close').addEventListener('click', () => api.windowCmd('hide'));
  $('hero-portrait').addEventListener('click', () => switchTab('bag'));
  // 용사 묶음이 아닐 때 머리말 자리: Windows 는 창을 끌 손잡이 · 창 버튼만 남은 얇은 줄 (용사 정보는 용사 묶음에서)
  const brand = document.createElement('div');
  brand.className = 'app-brand';
  brand.innerHTML = `${uiIcon('calendar', 1)}<span>${APP_NAME}</span>`;
  $('hero-portrait').before(brand);
  if (ctx.isWeb) {
    document.querySelector('.win-btns').style.display = 'none';
    $('resize-grip').style.display = 'none';
  }
  // 크기 조절 손잡이: 끌면 창 크기를 메인 프로세스에 요청
  $('resize-grip').addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const grip = e.currentTarget;
    grip.setPointerCapture(e.pointerId);
    const start = { x: e.screenX, y: e.screenY, w: window.outerWidth, h: window.outerHeight };
    let raf = 0;
    const move = (ev) => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => api.windowCmd({ type: 'resize', width: start.w + ev.screenX - start.x, height: start.h + ev.screenY - start.y }));
    };
    const up = () => {
      grip.removeEventListener('pointermove', move);
      grip.removeEventListener('pointerup', up);
      api.windowCmd({ type: 'resize-end' });
    };
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', up);
  });

  const portrait = $('hero-portrait');
  const dpr = () => Math.max(1, window.devicePixelRatio || 1);
  let frame = 0;
  // 초상: 0.55초마다 자세(숨쉬기 · 깜빡임), 3차 직업이면 발밑 오라가 돌도록 0.1초마다 다시 그린다
  let look = null;
  function drawPortraits(next = true) {
    if (next || !look) {
      const st = heroStats(ctx.state);
      const job = st.job ? st.job.id : null;
      frame++;
      look = { gear: { ...st.gear, job }, aura: jobLook(job).aura, setFx: setFxOf(st.gear), pose: frame % 9 === 0 ? 'blink' : frame % 2 ? 'idle1' : 'idle0' };
    }
    const { gear, aura, setFx, pose } = look;
    const t = performance.now() / 1000;
    const s2 = Math.max(1, Math.round(2 * dpr()));
    if (portrait.width !== 32 * s2) { portrait.width = 32 * s2; portrait.height = 24 * s2; }
    drawHero(portrait, pose, gear, { scale: s2, aura, t, setFx });
    document.querySelectorAll('canvas[data-hero]').forEach((c) => {
      const s3 = Math.max(1, Math.round(3 * dpr()));
      if (c.width !== 32 * s3) { c.width = 32 * s3; c.height = 24 * s3; }
      drawHero(c, pose, gear, { scale: s3, aura, t, setFx });
    });
  }
  setInterval(drawPortraits, 550);
  setInterval(() => { if (look && (look.aura || look.setFx) && !document.hidden) drawPortraits(false); }, 100);

  /** 재화 숫자: 0.22초 동안 굴러 올라가고, 늘었으면 잠깐 커졌다 돌아온다 */
  function rollNumber(el, to) {
    const from = Number(el.dataset.n ?? NaN);
    el.dataset.n = to;
    cancelAnimationFrame(el.rollId);
    const show = (n) => { el.textContent = Math.round(n).toLocaleString('ko-KR'); };
    if (!Number.isFinite(from) || from === to || ctx.state.settings.reduceFx || document.hidden) { show(to); return; }
    if (to > from) { el.classList.remove('num-pop'); void el.offsetWidth; el.classList.add('num-pop'); }
    const t0 = performance.now();
    const step = (now) => {
      const u = Math.min(1, Math.max(0, (now - t0) / 220));
      show(from + (to - from) * (1 - (1 - u) ** 3));
      if (u < 1) el.rollId = requestAnimationFrame(step);
    };
    el.rollId = requestAnimationFrame(step);
  }
  function renderHeader() {
    const s = ctx.state;
    const st = heroStats(s);
    $('hero-name').textContent = s.profile.name;
    // 이름 위 작은 직업 글씨 (초보자 · 1차 · 2차 · 3차 + 직업 이름, 직업 계열 색)
    let jobTag = document.getElementById('hero-job');
    if (!jobTag) {
      jobTag = document.createElement('div');
      jobTag.id = 'hero-job';
      jobTag.className = 'hero-jobline';
      $('hero-name').parentElement.before(jobTag);
    }
    const jobId = st.job ? st.job.id : null;
    jobTag.textContent = jobTitle(jobId);
    jobTag.style.setProperty('--jc', jobTitleColor(jobId));
    look = null;
    $('hero-lv').textContent = st.level;
    $('xp-fill').style.width = `${Math.min(100, (st.xp / st.xpNext) * 100)}%`;
    $('xp-text').textContent = `${st.xp.toLocaleString('ko-KR')} / ${st.xpNext.toLocaleString('ko-KR')} EXP`;
    rollNumber($('gold'), s.hero.gold);
    // 달력조각 (누르면 일정 › 꾸미기)
    let pieces = document.getElementById('pieces-wrap');
    if (!pieces) {
      pieces = document.createElement('span');
      pieces.id = 'pieces-wrap';
      pieces.className = 'pieces';
      pieces.title = '달력조각 · 일정 › 꾸미기에서 달력 테마 · 글꼴 · 글색 · 싸인펜을 사요';
      pieces.innerHTML = `${uiIcon('piece', 1)}<b id="pieces"></b>`;
      pieces.addEventListener('click', () => switchTab('deco'));
      $('gold-wrap').after(pieces);
    }
    rollNumber($('pieces'), s.deco.pieces);
    const dailies = dailiesForDay(s, ctx.today);
    const tasks = tasksForDay(s, ctx.today);
    const done = dailies.filter((d) => isDailyDone(d, ctx.today)).length + tasks.filter((x) => isTaskDone(x, ctx.today)).length;
    $('today-prog').textContent = `${done}/${dailies.length + tasks.length}`;
    $('btn-pin').classList.toggle('on', s.settings.widgetAlwaysOnTop);
    // Windows는 위젯 테마, 웹 · 안드로이드는 '기기 설정'(보는 사람의 화면 테마)이 기본이고 다크 · 라이트를 고를 수 있다
    if (!ctx.isWeb) document.documentElement.dataset.theme = s.settings.theme;
    else if (s.settings.appTheme === 'dark' || s.settings.appTheme === 'light') document.documentElement.dataset.theme = s.settings.appTheme;
    else delete document.documentElement.dataset.theme;
    document.documentElement.style.setProperty('--opacity', String(s.settings.widgetOpacity));
    setSoundEnabled(s.settings.sound);
    renderHp();
  }

  // 작업표시줄 용사의 체력 (전투 창이 보내 줌). 보고 전에는 최대 체력으로 표시
  let hpInfo = null;
  function renderHp() {
    const max = heroStats(ctx.state).maxHp;
    const hp = hpInfo ? Math.min(hpInfo.hp, max) : max;
    $('hp-fill').style.width = `${Math.max(0, Math.min(100, (hp / max) * 100))}%`;
    $('hp-text').textContent = hpInfo && hpInfo.inn ? `여관에서 회복 중 ${hp} / ${max}` : hpInfo && hpInfo.fainted ? '쓰러졌다! 여관으로…' : `${hp} / ${max} HP`;
    $('hp-fill').parentElement.classList.toggle('faint', Boolean(hpInfo && (hpInfo.fainted || hpInfo.inn)));
  }
  if (api.onHp) api.onHp((v) => { hpInfo = v; renderHp(); });
  if (api.getHp) api.getHp().then((v) => { if (v) { hpInfo = v; renderHp(); } }).catch(() => {});

  /* ── 탭: 아래 탭 4묶음 + 묶음 안의 작은 탭 ─────────── */
  function renderTabs() {
    const unseen = ctx.state.inventory.filter((it) => !ctx.ui.seen.has(it.id)).length;
    const dailies = dailiesForDay(ctx.state, ctx.today);
    const left = dailies.filter((d) => !isDailyDone(d, ctx.today)).length;
    // 필드 보스 출현 중인데 아직 입장하지 않았으면 던전 탭에 '!'
    const w = fieldBossWindow(Date.now());
    const fb = ctx.state.fieldBoss;
    const bossCall = w.phase === 'open' && !(fb.enteredAt && fb.day === w.day);
    const ld = ctx.live && ctx.live.data;
    const badges = {
      bag: unseen || (jobReady(ctx.state) ? '!' : 0), today: left, dungeon: bossCall ? '!' : 0, auction: ctx.state.auction.mailbox.length,
      party: ld ? ld.invites.length : 0, friends: ld ? ld.requestsIn.length : 0,
    };
    const cur = groupOf(ctx.ui.tab);
    $('tabs').innerHTML = GROUPS.map((g, i) => {
      const b = groupBadge(g, badges);
      return `
      <button data-tab="${g.key}" class="${g === cur ? 'active' : ''}" title="${navLabel(g.key, g.label)} (Ctrl+${i + 1})">
        ${uiIcon(g.icon, 2)}<span>${navLabel(g.key, g.label)}</span>
        ${b ? `<span class="badge">${badgeText(b)}</span>` : ''}
      </button>`;
    }).join('');
    subEl.dataset.group = cur.key;
    // 맨 위 용사 정보(초상 · 레벨 · 경험치 · 체력 · 골드)는 용사 묶음에서만 보인다 (widget.css · app.css)
    $('app').dataset.group = cur.key;
    subEl.style.setProperty('--n', String(cur.subs.length));
    subEl.innerHTML = cur.subs.map((k) => {
      const t = SUBS[k];
      const b = badges[k];
      return `<button data-tab="${k}" class="${k === ctx.ui.tab ? 'active' : ''}">${uiIcon(t.icon, 1)}<span>${navLabel(k, t.label)}</span>${b ? `<span class="badge-dot">${badgeText(b)}</span>` : ''}</button>`;
    }).join('');
  }

  function switchTab(key) {
    const sub = resolveTab(key, ctx.ui.subs);
    if (!sub) return;
    ctx.ui.tab = sub;
    ctx.ui.subs[groupOf(sub).key] = sub;
    ctx.saveUi();
    renderTabs();
    renderView(true, { resetScroll: true });
  }

  for (const nav of [$('tabs'), subEl]) {
    nav.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-tab]');
      if (b) { switchTab(b.dataset.tab); maybeTip(); }
    });
  }

  /* ── 본문 ─────────────────────────── */
  const viewEl = $('view');
  let lastSig = null;
  let lastTab = null;

  function currentView() {
    return SUBS[ctx.ui.tab].view;
  }

  function renderView(force = false, { resetScroll = false } = {}) {
    const view = currentView();
    const sig = view.signature ? `${ctx.ui.tab}|${view.signature(ctx)}` : null;
    if (!force && sig && sig === lastSig && lastTab === ctx.ui.tab) {
      if (view.live) view.live(viewEl, ctx);
      return;
    }
    const scroll = resetScroll ? 0 : viewEl.scrollTop;
    const active = document.activeElement;
    const focusId = active && viewEl.contains(active) ? active.id : null;
    const caret = focusId && typeof active.selectionStart === 'number' ? [active.selectionStart, active.selectionEnd] : null;
    // 같은 탭을 다시 그릴 때는 입력 중인 글자를 지키기 (전투 보고로 골드가 바뀌어도 입력이 사라지지 않게)
    const drafts = {};
    if (!resetScroll && lastTab === ctx.ui.tab) {
      viewEl.querySelectorAll('input[id], textarea[id]').forEach((el) => { drafts[el.id] = el.value; });
    }
    // 달력 · 오늘 화면에는 산 꾸미기(테마 · 글꼴 · 글색 · 싸인펜)를 입힌다
    paintDeco(viewEl, view.deco ? ctx.state.deco.use : null);
    viewEl.innerHTML = view.render(ctx);
    if (view.bind) view.bind(viewEl, ctx);
    for (const [id, value] of Object.entries(drafts)) {
      const el = document.getElementById(id);
      if (el && viewEl.contains(el) && el.type !== 'range') el.value = value;
    }
    viewEl.scrollTop = scroll;
    if (focusId) {
      const f = document.getElementById(focusId);
      if (f && viewEl.contains(f)) {
        f.focus();
        if (caret) { try { f.setSelectionRange(caret[0], caret[1]); } catch { /* 숫자 입력 등 */ } }
      }
    }
    lastSig = sig;
    lastTab = ctx.ui.tab;
    drawPortraits();
    if (view.afterRender) view.afterRender(viewEl, ctx);
  }

  const sharedActions = {
    ...rowActions,
    tab: (el) => switchTab(el.dataset.tab),
  };

  viewEl.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]');
    if (!el || !viewEl.contains(el) || el.disabled) return;
    const fn = (currentView().actions || {})[el.dataset.act] || sharedActions[el.dataset.act];
    if (fn) fn(el, ctx, e);
  });

  viewEl.addEventListener('wheel', (e) => {
    const view = currentView();
    if (view.onWheel) view.onWheel(e, ctx);
  }, { passive: false });

  // Ctrl+1~5: 아래 탭 묶음 · Ctrl+Tab: 묶음 안의 다음 작은 탭 (Shift는 이전)
  document.addEventListener('keydown', (e) => {
    if (!e.ctrlKey || e.altKey) return;
    if (/^[1-5]$/.test(e.key)) {
      e.preventDefault();
      switchTab(GROUPS[Number(e.key) - 1].key);
    } else if (e.key === 'Tab') {
      e.preventDefault();
      const g = groupOf(ctx.ui.tab);
      const i = g.subs.indexOf(ctx.ui.tab);
      switchTab(g.subs[(i + (e.shiftKey ? -1 : 1) + g.subs.length) % g.subs.length]);
    }
  });

  /* ── 보상 연출 ───────────────────── */
  const lootQueue = [];
  let lootShowing = false;
  let lootResume = null;

  function pumpLoot() {
    if (lootShowing || !lootQueue.length) return;
    if (isModalOpen()) {
      // 다시 열 수 있는 창(달력의 날짜 목록)이면 상자를 바로 보여 주고, 상자를 다 닫은 뒤 그 창으로 돌아간다
      if (!ctx.resumeModal) {
        setTimeout(pumpLoot, 400);
        return;
      }
      lootResume = ctx.resumeModal;
    }
    const { item, items, title, kind, sub = '', gold = 0, gems = null } = lootQueue.shift();
    lootShowing = true;
    // 상자 개봉 연출 (소리는 상자가 열릴 때)
    openChest(ctx, {
      kind,
      title,
      sub,
      items: items || [item],
      gold,
      gems,
      onClose: () => {
        lootShowing = false;
        if (!lootQueue.length && lootResume) {
          const resume = lootResume;
          lootResume = null;
          setTimeout(resume, 60);
          return;
        }
        setTimeout(pumpLoot, 150);
      },
    });
  }

  // 보상 글자를 띄울 줄: 열린 창(날짜 목록 등) 안의 줄을 먼저 찾는다 (뒤 화면에도 같은 줄이 있다)
  function anchorEl() {
    if (!ctx.pendingAnchor) return null;
    const sel = `[data-key="${ctx.pendingAnchor}"]`;
    return document.querySelector(`#modal-root ${sel}`) || document.querySelector(sel);
  }

  function pulse(id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.remove('pulse');
    void el.offsetWidth;
    el.classList.add('pulse');
  }

  function handleEvents(events) {
    for (const ev of events) {
      switch (ev.type) {
        case 'reward': {
          const anchor = ev.source === 'daily' || ev.source === 'task' ? anchorEl() : null;
          const chk = anchor ? anchor.querySelector('.chk') : $('xp-fill');
          if (ev.xp) floatText(chk, `+${ev.xp.toLocaleString('ko-KR')} EXP`, { cls: 'xp-text' });
          if (ev.gold) floatText(chk, `+${ev.gold} G`, { cls: 'gold-text', dx: 54, delay: 120 });
          if (ev.xp || ev.gold) {
            sfx('check');
            $('gold-wrap').classList.remove('pulse');
            void $('gold-wrap').offsetWidth;
            $('gold-wrap').classList.add('pulse');
          }
          if (ev.focus) toast(`${uiIcon('sword', 1)} 오늘의 집중 ${ev.focus.n}/${ev.focus.of} · 경험치 +${ev.focus.xp.toLocaleString('ko-KR')}`, { life: 1800 });
          if (ev.streak >= 3) toast(`${uiIcon('flame', 1)} ${ev.streak}일 연속 달성! 보너스 경험치`, { life: 1800 });
          if (ev.source === 'perfect') toast(`${uiIcon('crown', 1)} 퍼펙트 데이! 오늘의 일일임무를 모두 끝냈어요${ev.pieces ? ` · ${uiIcon('piece', 1)} 달력조각 +${ev.pieces}` : ''}`, { kind: 'level', life: 3600 });
          if (ev.pieces) pulse('pieces-wrap');
          if (ev.item) {
            const title = ev.source === 'ad' || ev.source === 'pass' ? ev.title : ev.source === 'shop' || ev.source === 'reward' ? `${ev.title} 개봉!` : ev.source === 'fieldBoss' || ev.source === 'raid' ? `${ev.title} 보상!` : ev.source === 'fieldStage' ? `${ev.title}!` : `「${ev.title}」 완료 보상!`;
            lootQueue.push({ item: ev.item, title, kind: chestKindFor(ev.source, ev.key) });
          }
          if (ev.soldOverflow) toast(`가방이 가득 차서 자동 판매 (+${ev.soldOverflow}G)`);
          break;
        }
        case 'revert': {
          const anchor = anchorEl();
          floatText(anchor ? anchor.querySelector('.chk') : null, `-${ev.xp.toLocaleString('ko-KR')} EXP`, { cls: '' });
          sfx('uncheck');
          break;
        }
        case 'adExtraChest':
          lootQueue.push({ items: ev.items || [], title: `${ev.label} 한 번 더!`, sub: '광고 보상', kind: ev.kind === 'raid' ? 'raid' : 'gold', gold: ev.gold, gems: ev.gems });
          pumpLoot();
          break;
        case 'adChest': {
          const runeLine = ev.runes && ev.runes.length ? ` · 룬 ${ev.runes.join(', ')}` : '';
          lootQueue.push({ items: ev.items, title: `${ev.name}!`, sub: ev.sub || `오늘 광고를 모두 봤어요${runeLine}`, kind: ev.kind, gold: ev.gold, gems: ev.gems });
          if (ev.soldOverflow) toast(`가방이 가득 차서 자동 판매 (+${ev.soldOverflow}G)`);
          pumpLoot();
          break;
        }
        case 'levelUp':
          sfx('levelup');
          toast(`${uiIcon('star', 1)} 레벨 업! <b>Lv.${ev.level}</b>${ev.gold ? ` · 보너스 ${ev.gold}G` : ''}`, { kind: 'level', life: 3200 });
          $('hero-lv').parentElement.classList.remove('pulse');
          void $('hero-lv').offsetWidth;
          $('hero-lv').parentElement.classList.add('pulse');
          if (ev.item) lootQueue.push({ item: ev.item, title: `레벨 ${ev.level} 달성 보상 상자!`, kind: chestKindFor('levelup') });
          break;
        case 'pieces':
          sfx('coin');
          pulse('pieces-wrap');
          toast(`${uiIcon('piece', 1)} 달력조각 +${ev.n}${ev.left ? ` · 오늘 ${ev.left}번 더 바꿀 수 있어요` : ' · 오늘 교환은 여기까지'}`, { life: 2400 });
          break;
        case 'passCheckin': {
          sfx('check');
          const ms = ev.ms && ev.ms.length ? ` · ${ev.ms.join('·')}일 개근 보상!` : '';
          toast(`${uiIcon('stamp', 1)} ${ev.day}일째 출석! ${esc(passRewardText(ev.free))}${ev.paid ? ` · 패스 ${esc(passRewardText(ev.paid))}` : ''}${ms}`, { kind: ev.ms && ev.ms.length ? 'level' : '', life: 3200 });
          break;
        }
        case 'adPassBought':
          sfx('buy');
          toast(`${uiIcon('pass', 1)} 광고 패스를 열었어요! ${ev.left}일 동안 광고 없이 바로 받아요`, { kind: 'level', life: 3600 });
          break;
        case 'adAll': {
          const got = [ev.gold && `골드 +${ev.gold.toLocaleString('ko-KR')}`, ev.xp && `경험치 +${ev.xp.toLocaleString('ko-KR')}`, ev.gems && `보석 조각 +${ev.gems}`, ev.pieces && `달력조각 +${ev.pieces}`, ev.tickets && `레이드 입장권 +${ev.tickets}`, ev.boostMin && `사냥 부스터 +${ev.boostMin}분`, ev.chests && `상자 ${ev.chests}개`].filter(Boolean);
          toast(`${uiIcon('pass', 1)} <span>광고 보상 ${ev.n}개를 한 번에 받았어요!<br><small>${got.join(' · ')}</small></span>`, { kind: 'level', life: 5200 });
          if (ev.pieces) pulse('pieces-wrap');
          break;
        }
        case 'passBought':
          sfx('buy');
          toast(`${uiIcon('pass', 1)} 캘린더 패스를 열었어요!${ev.days ? ` 지난 출석 ${ev.days}일 보상을 받았어요` : ''}`, { kind: 'level', life: 3600 });
          break;
        case 'passFill':
          sfx('check');
          toast(`${uiIcon('ticket', 1)} ${ev.day}일째를 메웠어요${ev.ms && ev.ms.length ? ` · ${ev.ms.join('·')}일 개근 보상!` : ''}`, { life: 2600 });
          break;
        case 'passTicket':
          toast(`${uiIcon('ticket', 1)} 레이드에서 결석-출석권을 얻었어요!`, { kind: 'level', life: 3000 });
          break;
        case 'decoBought':
          sfx('buy');
          toast(`${uiIcon('piece', 1)} ${esc(ev.label)} 「${esc(ev.name)}」을(를) 샀어요! 달력에 바로 적용했어요`, { kind: 'level', life: 3000 });
          break;
        case 'sold':
          sfx('coin');
          toast(`${uiIcon('coin', 1)} ${ev.count}개 판매 · +${ev.gold}G`);
          break;
        case 'dismantled':
          sfx('coin');
          toast(`장비 ${ev.count}개 분해 · ${gotHtml(ev)}`, { life: 3200 });
          break;
        case 'equip':
          if (ev.item) toast(`<span class="t-${ev.item.rarity}">${esc(ev.item.name)}</span> 장착!`, { life: 1600 });
          break;
        case 'auctionSold':
          sfx('coin');
          toast(`${uiIcon('coin', 1)} 경매장: <b>${esc(ev.name)}</b> 판매! 정산함에 +${ev.net.toLocaleString('ko-KR')}G`, { life: 3600 });
          break;
        case 'auctionExpired':
          toast(`경매장: ${esc(ev.name)} 기간이 끝나 정산함으로 돌아왔어요`, { life: 3000 });
          break;
        case 'fieldStage':
          // 사냥터 단계 보스 처치 → 다음 단계 (보상 상자는 reward 로 따로 열린다)
          sfx('levelup');
          toast(ev.final
            ? `${uiIcon('crown', 1)} 마지막 사냥터의 보스 「${esc(ev.boss)}」를 쓰러뜨렸어요!`
            : `${uiIcon('crown', 1)} 「${esc(ev.boss)}」 처치! 사냥터 <b>${ev.to}단계 「${esc(ev.name)}」</b> 개방`, { kind: 'level', life: 4200 });
          break;
        case 'fieldLoot':
          // 사냥 중 몬스터가 떨어뜨린 장비 (상자 연출 없이 알림만)
          for (const it of ev.items || []) toast(`${uiIcon('bag', 1)} 사냥터에서 <span class="t-${it.rarity}">${esc(it.name)}</span> 획득`, { life: 2600 });
          if (ev.sold) toast(`가방이 가득 차서 자동 판매 (+${ev.sold}G)`);
          break;
        case 'fieldIdle': {
          // 앱을 안 보던 동안 계산된 속도(1분 피해 ÷ 몬스터 체력)로 사냥한 몫
          const m = Math.round(ev.sec / 60);
          const t = m >= 60 ? `${Math.floor(m / 60)}시간${m % 60 ? ` ${m % 60}분` : ''}` : `${m}분`;
          toast(`${uiIcon('slime', 1)} 안 보는 ${t} 동안 <b>${ev.kills.toLocaleString('ko-KR')}마리</b> 사냥 · +${ev.coins.toLocaleString('ko-KR')}G${m >= AD_EXTRA.idle.minMin ? '<br>용사 › 상점에서 광고로 한 번 더 받을 수 있어요' : ''}`, { life: m >= AD_EXTRA.idle.minMin ? 5200 : 3600 });
          break;
        }
        case 'dayChanged':
          ctx.today = ev.day;
          toast('새로운 하루가 시작됐어요. 오늘의 임무를 확인하세요!', { life: 3000 });
          break;
        default:
          break;
      }
    }
    pumpLoot();
  }

  /* ── 구독 ─────────────────────────── */
  function onState(next) {
    ctx.state = next;
    ctx.today = dayKey(Date.now(), next.settings.dayStartHour);
    renderHeader();
    renderTabs();
    renderView(false);
    // 열려 있는 창 중 데이터를 따라가는 것(달력의 날짜 목록)도 다시 그린다
    if (ctx.liveModal) ctx.liveModal();
  }

  api.onState(onState);
  api.onEvents(handleEvents);

  /* ── 서버 저장 동기화 (서버 계정일 때만) ── */
  function chooseConflict({ local, remote }) {
    const card = (key, s) => `<button type="button" class="sync-pick" data-pick="${key}">
        <b>${esc(tr(key === 'local' ? 'sync.local' : 'sync.remote'))}</b>
        <span>${esc(tr('sync.stat', s || { level: 1, gold: 0, quests: 0, items: 0 }))}</span>
        ${s && s.at ? `<small>${esc(new Date(s.at).toLocaleString(getLang() === 'en' ? 'en-US' : 'ko-KR'))}</small>` : ''}
        <em>${esc(tr('sync.keep'))}</em></button>`;
    return new Promise((resolve) => {
      openModal(`<h3>${esc(tr('sync.title'))}</h3><p class="desc">${esc(tr('sync.desc'))}</p>
        <div class="sync-picks">${card('local', local)}${card('remote', remote)}</div>`, (el, close) => {
        el.querySelectorAll('[data-pick]').forEach((b) => b.addEventListener('click', () => { close(); resolve(b.dataset.pick); }));
      }, { dismissible: false });
    });
  }
  /** 새 계정(서버에 저장 없음)에 처음 연결: 이 기기 기록을 가져갈지 · 새로 시작할지. 관리자 모드는 계정을 따라가지 않는다 */
  async function onNewAccount({ local, fresh }) {
    let pick = 'fresh';
    if (!fresh) {
      pick = await new Promise((resolve) => {
        const card = (key, title, body) => `<button type="button" class="sync-pick" data-pick="${key}"><b>${esc(title)}</b><span>${esc(body)}</span><em>${esc(tr(key === 'import' ? 'sync.importKeep' : 'sync.freshKeep'))}</em></button>`;
        openModal(`<h3>${esc(tr('sync.newTitle'))}</h3><p class="desc">${esc(tr('sync.newDesc'))}</p>
          <div class="sync-picks">${card('import', tr('sync.import'), tr('sync.stat', local))}${card('fresh', tr('sync.fresh'), tr('sync.freshBody'))}</div>`, (el, close) => {
          el.querySelectorAll('[data-pick]').forEach((b) => b.addEventListener('click', () => { close(); resolve(b.dataset.pick); }));
        }, { dismissible: false });
      });
    }
    if (pick === 'fresh') {
      if (!fresh || ctx.state.admin) await ctx.act('data/reset', { keepAdmin: false });
    } else if (ctx.state.admin) {
      await ctx.act('admin/lock', {});
    }
    await askNickname();
  }
  /** 처음 로그인한 새 계정: 닉네임 정하기 (닫을 수 없음, 2~12자) */
  function askNickname() {
    return new Promise((resolve) => {
      openModal(`<h3>${esc(tr('nick.title'))}</h3><p class="desc">${esc(tr('nick.desc'))}</p>
        <form class="nick-form"><input type="text" id="nick-input" maxlength="12" autocomplete="off" value="${esc(ctx.state.profile.name || '')}" placeholder="${esc(tr('nick.ph'))}">
        <p class="nick-err"></p><button type="submit" class="btn primary">${esc(tr('nick.ok'))}</button></form>`, (el, close) => {
        const input = el.querySelector('#nick-input');
        const err = el.querySelector('.nick-err');
        setTimeout(() => { input.focus(); input.select(); }, 40);
        el.querySelector('form').addEventListener('submit', async (e) => {
          e.preventDefault();
          const name = input.value.trim();
          if (name.length < 2) { err.textContent = tr('nick.short'); return; }
          // 이름은 서버 전체에서 하나뿐: 서버가 먼저 이름을 잡아 준 뒤에 기기 저장에 쓴다
          const auth = getAuth();
          const se = auth.session && auth.session();
          if (auth.cloud && se && se.uid) {
            const btn = el.querySelector('button[type=submit]');
            btn.disabled = true;
            let res = null;
            try { res = await auth.rest('/rest/v1/rpc/claim_hero_name', { method: 'POST', body: { p_name: name } }); } catch { res = null; }
            btn.disabled = false;
            if (!res || !res.ok) {
              err.textContent = !res ? tr('nick.offline') : res.reason === 'taken' ? tr('nick.taken') : res.reason === 'reserved' ? tr('nick.reserved') : tr('nick.short');
              return;
            }
          }
          const r = await ctx.act('hero/rename', { name });
          if (!r || !r.ok) { err.textContent = (r && r.error) || tr('nick.short'); return; }
          close();
          resolve(name);
        });
      }, { dismissible: false });
    });
  }
  function startSync() {
    if (ctx.sync) { ctx.sync.dispose(); ctx.sync = null; }
    ctx.market = null;
    ctx.ui.mk = null;
    if (ctx.live) { ctx.live.stop(); ctx.live = null; }
    ctx.ui.gd = null;
    const auth = getAuth();
    if (!auth.cloud || !ctx.session) return;
    ctx.market = createMarket({ cloud: auth, ctx });
    ctx.live = createLive({ cloud: auth, ctx, config: cloudConfig() });
    // 서버 소식(초대 · 길드원 · 랭킹)이 오면 그 화면만 다시 그린다
    ctx.live.onChange(() => {
      if (['guild', 'party', 'friends', 'ranking', 'dungeon'].includes(ctx.ui.tab)) ctx.rerender(true);
      renderTabs();
    });
    let storage = null;
    try { storage = window.localStorage; } catch { storage = null; }
    ctx.sync = createSync({
      cloud: auth, api, storage, chooseConflict, onNewAccount,
      getState: () => ctx.state,
      onStatus: () => {
        const box = document.querySelector('[data-live=sync]');
        if (box) box.textContent = syncStatusText(ctx);
      },
    });
    ctx.sync.start(ctx.session.uid).catch(() => {}).then(() => syncHeroName()).then(() => testGrant()).then(() => launchNotice()).then(() => { restorePass(ctx); return syncCalendar(ctx); })
      .then(() => { if (ctx.live) ctx.live.start(); maybeTutorial(); return ctx.market && ctx.market.reconcile(); }).catch(() => {});
  }
  /** 서버에 정해진 용사 이름(겹치지 않게 정리된 이름)을 기기 저장에 맞춘다 */
  async function syncHeroName() {
    const auth = getAuth();
    const se = auth.session && auth.session();
    if (!auth.cloud || !se || !se.uid) return;
    try {
      const rows = await auth.rest(`/rest/v1/profiles?select=hero_name&id=eq.${encodeURIComponent(se.uid)}`);
      const nm = rows && rows[0] && rows[0].hero_name;
      if (nm && nm !== '용사' && nm !== ctx.state.profile.name) await ctx.act('hero/rename', { name: nm });
    } catch { /* 오프라인: 다음 접속 때 */ }
  }
  /** 처음 입장 튜토리얼 (한 번만: 계정 저장의 profile.tutorialDone). 설정 › 계정에서 다시 보기 */
  function startTutorial() {
    if (ctx.tutorialOn) return Promise.resolve('busy');
    ctx.tutorialOn = true;
    return runTutorial(ctx, {
      switchTab,
      platform: !ctx.isWeb ? 'win' : ctx.api.nativeField ? 'android' : 'web',
      onAddTask: () => openTaskForm(ctx, { date: ctx.today, type: 'event' }),
    }).finally(() => { ctx.tutorialOn = false; });
  }
  ctx.startTutorial = startTutorial;
  bindClickFx(() => ctx.state.deco && ctx.state.deco.use.click, () => ctx.state.settings.reduceFx);
  window.addEventListener('calenda-resume', () => { syncCalendar(ctx); });
  /** 탭을 처음 눌렀을 때 짧은 설명 (튜토리얼을 끝낸 뒤, 한 탭에 한 번) */
  function maybeTip() {
    const key = ctx.ui.tab;
    const pr = ctx.state.profile;
    if (ctx.tutorialOn || !pr.tutorialDone || (pr.tips || []).includes(key)) return;
    const platform = !ctx.isWeb ? 'win' : ctx.api.nativeField ? 'android' : 'web';
    if (!tabTips(platform)[key] || document.querySelector('#modal-root .modal-backdrop')) return;
    ctx.tutorialOn = true;
    runTutorial(ctx, { switchTab, platform, tip: key }).finally(() => { ctx.tutorialOn = false; });
  }
  function maybeTutorial() {
    if (!ctx.state.profile.tutorialDone) startTutorial();
  }
  /** 정식 출시로 게임 진행이 초기화됐다는 안내 (한 번만) */
  async function launchNotice() {
    if (!ctx.state.meta.launchNotice) return;
    await new Promise((done) => openModal(`<div class="test-grant"><div class="tg-badge">OPEN</div><h3>정식 서비스를 시작해요!</h3>
      <p>테스트에 함께해 주셔서 고마워요. 모두 같은 출발선에서 시작하도록 게임 진행을 처음으로 되돌렸어요.</p>
      <ul class="tg-list"><li>그대로: 일정 · 할 일 · 일일임무 · 설정 · 이름 · 길드 · 친구</li><li>처음으로: 레벨 · 장비 · 재화 · 직업 · 사냥터 · 달력 꾸미기</li></ul>
      <button type="button" class="btn primary block" data-a="ok">모험 시작하기</button></div>`, (el, close) => {
      el.querySelector('[data-a=ok]').addEventListener('click', () => close());
    }, { onClose: () => done() }));
    await ctx.act('launch/seen', {});
  }
  /** 테스트 기간: 로그인할 때마다 안내 팝업 + 모든 재화 · 만렙 지급 (확인을 누르면 끝) */
  async function testGrant() {
    if (!TEST_PERIOD) return;
    const r = await ctx.act('test/grant', {});
    if (!r || !r.ok) return;
    await new Promise((done) => openModal(`<div class="test-grant"><div class="tg-badge">TEST</div><h3>현재 TEST 기간입니다.</h3>
      <p>재화를 지급합니다.</p>
      <ul class="tg-list"><li>골드 · 보석 조각 · 달력조각 무제한</li><li>레벨 ${TEST_GRANT.level} (만렙)</li><li>레이드 입장권 ${TEST_GRANT.raidTickets}장</li></ul>
      <p class="muted small">전직 · 대장간 · 달력 꾸미기 · 경매장 · 던전 무엇이든 마음껏 해 보세요. 전직은 직업 창의 '직업 초기화'로 몇 번이든 다시 고를 수 있어요.</p>
      <button type="button" class="btn primary block" data-a="ok">확인</button></div>`, (el, close) => {
      el.querySelector('[data-a=ok]').addEventListener('click', () => close());
    }, { onClose: () => done() }));
  }
  startSync();
  const flushSync = () => { if (ctx.sync) ctx.sync.flush(); };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushSync(); });
  window.addEventListener('beforeunload', flushSync);
  // 결제만 되고 지급이 안 된 패스 (승인 대기 결제 포함): 앱을 다시 열 때마다 확인
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && ctx.session) restorePass(ctx); });
  // 채팅(아래 한 줄 + 채팅 창), 안드로이드 뒤로 가기: 던전 전투 화면이면 허브로
  ctx.chat = mountChat(ctx, api, { openGuilds });
  window.__calendarRpgBack = () => (ctx.ui.tab === 'dungeon' && dungeonBack(ctx));
  // 안드로이드 뒤로 가기: 일정 › 캘린더가 아니면 그리로 (옮겼으면 true)
  window.__calendarRpgHome = () => {
    if (ctx.ui.tab === 'calendar') return false;
    switchTab('calendar');
    return true;
  };

  // 날짜가 바뀌었는지 1분마다 확인 (화면 갱신). 필드 보스 '!' 표시, 경매장 판매 판정도 같이
  setInterval(() => {
    renderTabs();
    if (ctx.market && ctx.state.auction.listings.length) ctx.market.reconcile().catch(() => {});
    const now = dayKey(Date.now(), ctx.state.settings.dayStartHour);
    if (now !== ctx.today) {
      ctx.today = now;
      renderHeader();
      renderTabs();
      renderView(true);
      if (ctx.liveModal) ctx.liveModal();
    }
  }, 60 * 1000);

  await document.fonts.ready.catch(() => {});
  renderHeader();
  renderTabs();
  renderView(true);
  drawPortraits();
  window.__calendarRpgReady = true;
  void RARITIES;
}

main().catch((err) => {
  console.error(err);
  document.body.innerHTML = `<pre style="color:#ff8080;padding:12px;white-space:pre-wrap">CalendaRPG 위젯 오류\n${String(err && err.stack || err)}</pre>`;
});
