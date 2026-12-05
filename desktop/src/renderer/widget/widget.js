// 위젯 진입점: 상태 구독, 머리말(용사 정보), 탭 전환, 보상 연출
import { RARITIES } from '../../core/constants.js';
import { dayKey, parseKey } from '../../core/dates.js';
import { heroStats } from '../../core/progression.js';
import { dailiesForDay, isDailyDone, tasksForDay, isTaskDone } from '../../core/selectors.js';
import { fieldBossWindow } from '../../core/adventure.js';
import { resolveApi } from '../shared/api.js';
import { uiIcon, drawHero } from '../shared/sprite-canvas.js';
import { jobLook, jobTitle, jobTitleColor } from '../../shared/job-looks.js';
import { setSoundEnabled, sfx } from '../shared/sfx.js';
import { esc, toast, floatText, isModalOpen } from './ui.js';
import { openChest, chestKindFor } from './chest-open.js';
import { calendarView } from './views/calendar.js';
import { todayView } from './views/today.js';
import { bagView } from './views/bag.js';
import { shopView } from './views/shop.js';
import { settingsView } from './views/settings.js';
import { dungeonView, dungeonBack, openGuilds } from './views/dungeon.js';
import { rankingView } from './views/ranking.js';
import { rowActions } from './views/rows.js';
import { mountChat } from './chat.js';
import { jobReady, jobLabel } from './jobs-ui.js';
import { openEditor, closeEditorOverlay } from '../editor/editor.js';
import { paintDeco } from './deco-look.js';

const TABS = [
  { key: 'calendar', label: '캘린더', icon: 'calendar', view: calendarView },
  { key: 'today', label: '오늘', icon: 'sword', view: todayView },
  { key: 'dungeon', label: '던전', icon: 'dungeon', view: dungeonView },
  { key: 'ranking', label: '랭킹', icon: 'trophy', view: rankingView },
  { key: 'bag', label: '가방', icon: 'bag', view: bagView },
  { key: 'shop', label: '상점', icon: 'shop', view: shopView },
  { key: 'settings', label: '설정', icon: 'gear', view: settingsView },
];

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
  const init = await api.init();
  const saved = loadUi();

  const ctx = {
    api,
    state: init.state,
    isWeb: init.platform === 'web',
    today: dayKey(Date.now(), init.state.settings.dayStartHour),
    ui: {
      tab: TABS.some((t) => t.key === saved.tab) ? saved.tab : 'calendar',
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
          tab: ctx.ui.tab, compact: ctx.ui.compact, invSort: ctx.ui.invSort, seen: [...ctx.ui.seen].slice(-400),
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
      look = { gear: { ...st.gear, job }, aura: jobLook(job).aura, pose: frame % 9 === 0 ? 'blink' : frame % 2 ? 'idle1' : 'idle0' };
    }
    const { gear, aura, pose } = look;
    const t = performance.now() / 1000;
    const s2 = Math.max(1, Math.round(2 * dpr()));
    if (portrait.width !== 32 * s2) { portrait.width = 32 * s2; portrait.height = 24 * s2; }
    drawHero(portrait, pose, gear, { scale: s2, aura, t });
    document.querySelectorAll('canvas[data-hero]').forEach((c) => {
      const s3 = Math.max(1, Math.round(3 * dpr()));
      if (c.width !== 32 * s3) { c.width = 32 * s3; c.height = 24 * s3; }
      drawHero(c, pose, gear, { scale: s3, aura, t });
    });
  }
  setInterval(drawPortraits, 550);
  setInterval(() => { if (look && look.aura && !document.hidden) drawPortraits(false); }, 100);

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
    // 관리자 모드: ADMIN 표시 (누르면 편집기)
    let adminTag = document.getElementById('hero-admin');
    if (!adminTag) {
      adminTag = document.createElement('button');
      adminTag.id = 'hero-admin';
      adminTag.type = 'button';
      adminTag.className = 'admin-badge';
      adminTag.textContent = 'ADMIN';
      adminTag.title = '관리자 편집기 열기';
      adminTag.addEventListener('click', (e) => {
        e.stopPropagation();
        openEditor(ctx);
      });
      $('hero-lv').parentElement.after(adminTag);
    }
    adminTag.hidden = !(s.admin && s.admin.on);
    $('hero-lv').textContent = st.level;
    $('xp-fill').style.width = `${Math.min(100, (st.xp / st.xpNext) * 100)}%`;
    $('xp-text').textContent = `${st.xp} / ${st.xpNext} EXP`;
    $('gold').textContent = s.hero.gold.toLocaleString('ko-KR');
    // 달력조각 (누르면 상점 › 꾸미기)
    let pieces = document.getElementById('pieces-wrap');
    if (!pieces) {
      pieces = document.createElement('span');
      pieces.id = 'pieces-wrap';
      pieces.className = 'pieces';
      pieces.title = '달력조각 · 상점 › 꾸미기에서 달력 테마 · 글꼴 · 글색 · 싸인펜을 사요';
      pieces.innerHTML = `${uiIcon('piece', 1)}<b id="pieces"></b>`;
      pieces.addEventListener('click', () => {
        ctx.ui.shopMode = 'deco';
        switchTab('shop');
      });
      $('gold-wrap').after(pieces);
    }
    $('pieces').textContent = s.deco.pieces.toLocaleString('ko-KR');
    const dailies = dailiesForDay(s, ctx.today);
    const tasks = tasksForDay(s, ctx.today);
    const done = dailies.filter((d) => isDailyDone(d, ctx.today)).length + tasks.filter((x) => isTaskDone(x, ctx.today)).length;
    $('today-prog').textContent = `${done}/${dailies.length + tasks.length}`;
    $('btn-pin').classList.toggle('on', s.settings.widgetAlwaysOnTop);
    // 웹(모바일 시안)에서는 보는 사람의 화면 테마를 따른다
    if (!ctx.isWeb) document.documentElement.dataset.theme = s.settings.theme;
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

  /* ── 탭 ───────────────────────────── */
  function renderTabs() {
    const unseen = ctx.state.inventory.filter((it) => !ctx.ui.seen.has(it.id)).length;
    const dailies = dailiesForDay(ctx.state, ctx.today);
    const left = dailies.filter((d) => !isDailyDone(d, ctx.today)).length;
    // 필드 보스 출현 중인데 아직 입장하지 않았으면 던전 탭에 '!'
    const w = fieldBossWindow(Date.now());
    const fb = ctx.state.fieldBoss;
    const bossCall = w.phase === 'open' && !(fb.enteredAt && fb.day === w.day);
    const badges = { bag: unseen || (jobReady(ctx.state) ? '!' : 0), today: left, dungeon: bossCall ? '!' : 0, shop: ctx.state.auction.mailbox.length };
    $('tabs').innerHTML = TABS.map((tab) => `
      <button data-tab="${tab.key}" class="${ctx.ui.tab === tab.key ? 'active' : ''}" title="${tab.label} (Ctrl+${TABS.indexOf(tab) + 1})">
        ${uiIcon(tab.icon, 2)}<span>${tab.label}</span>
        ${badges[tab.key] ? `<span class="badge">${badges[tab.key] > 99 ? '99+' : badges[tab.key]}</span>` : ''}
      </button>`).join('');
  }

  function switchTab(key) {
    if (!TABS.some((t) => t.key === key)) return;
    ctx.ui.tab = key;
    ctx.saveUi();
    renderTabs();
    renderView(true, { resetScroll: true });
  }

  $('tabs').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-tab]');
    if (b) switchTab(b.dataset.tab);
  });

  /* ── 본문 ─────────────────────────── */
  const viewEl = $('view');
  let lastSig = null;
  let lastTab = null;

  function currentView() {
    return TABS.find((t) => t.key === ctx.ui.tab).view;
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

  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey && !e.altKey && /^[1-7]$/.test(e.key)) {
      e.preventDefault();
      switchTab(TABS[Number(e.key) - 1].key);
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
    const { item, title, kind } = lootQueue.shift();
    lootShowing = true;
    // 상자 개봉 연출 (소리는 상자가 열릴 때)
    openChest(ctx, {
      kind,
      title,
      items: [item],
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
          if (ev.xp) floatText(chk, `+${ev.xp} EXP`, { cls: 'xp-text' });
          if (ev.gold) floatText(chk, `+${ev.gold} G`, { cls: 'gold-text', dx: 54, delay: 120 });
          if (ev.xp || ev.gold) {
            sfx('check');
            $('gold-wrap').classList.remove('pulse');
            void $('gold-wrap').offsetWidth;
            $('gold-wrap').classList.add('pulse');
          }
          if (ev.streak >= 3) toast(`${uiIcon('flame', 1)} ${ev.streak}일 연속 달성! 보너스 경험치`, { life: 1800 });
          if (ev.source === 'perfect') toast(`${uiIcon('crown', 1)} 퍼펙트 데이! 오늘의 일일임무를 모두 끝냈어요${ev.pieces ? ` · ${uiIcon('piece', 1)} 달력조각 +${ev.pieces}` : ''}`, { kind: 'level', life: 3600 });
          if (ev.pieces) pulse('pieces-wrap');
          if (ev.item) {
            const title = ev.source === 'perfect' ? '퍼펙트 데이 보너스 상자!' : ev.source === 'shop' ? `${ev.title} 개봉!` : ev.source === 'fieldBoss' || ev.source === 'raid' ? `${ev.title} 보상!` : ev.source === 'fieldStage' ? `${ev.title}!` : `「${ev.title}」 완료 보상!`;
            lootQueue.push({ item: ev.item, title, kind: chestKindFor(ev.source, ev.key) });
          }
          if (ev.soldOverflow) toast(`가방이 가득 차서 자동 판매 (+${ev.soldOverflow}G)`);
          break;
        }
        case 'revert': {
          const anchor = anchorEl();
          floatText(anchor ? anchor.querySelector('.chk') : null, `-${ev.xp} EXP`, { cls: '' });
          sfx('uncheck');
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
        case 'decoBought':
          sfx('buy');
          toast(`${uiIcon('piece', 1)} ${esc(ev.label)} 「${esc(ev.name)}」을(를) 샀어요! 달력에 바로 적용했어요`, { kind: 'level', life: 3000 });
          break;
        case 'sold':
          sfx('coin');
          toast(`${uiIcon('coin', 1)} ${ev.count}개 판매 · +${ev.gold}G`);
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
  // 채팅(아래 한 줄 + 채팅 창), 안드로이드 뒤로 가기: 던전 전투 화면이면 허브로
  ctx.chat = mountChat(ctx, api, { openGuilds });
  window.__calendarRpgBack = () => closeEditorOverlay() || (ctx.ui.tab === 'dungeon' && dungeonBack(ctx));

  // 날짜가 바뀌었는지 1분마다 확인 (화면 갱신). 필드 보스 '!' 표시, 경매장 판매 판정도 같이
  setInterval(() => {
    renderTabs();
    const nowMs = Date.now();
    if (ctx.state.auction.listings.some((l) => (l.sellAt && nowMs >= l.sellAt) || nowMs >= l.expiresAt)) ctx.act('system/tick', {});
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
  document.body.innerHTML = `<pre style="color:#ff8080;padding:12px;white-space:pre-wrap">Calendar RPG 위젯 오류\n${String(err && err.stack || err)}</pre>`;
});
