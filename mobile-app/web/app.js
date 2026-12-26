// CalendaRPG 안드로이드 앱 진입점.
// 데스크톱과 같은 게임 엔진·화면을 쓰고, 저장은 안드로이드 기본 저장소(SharedPreferences)에 한다.
// 홈 화면 위젯은 'widget_snapshot'을 읽고, 위젯에서 체크한 것은 'widget_pending'에 쌓였다가
// 앱을 열 때 엔진으로 처리된다(보상도 이때 지급).
// 필드화면은 하나뿐: 앱 아래 띠 · 라이브 배경화면 · 화면 위 용사 · 용사 위젯이 모두 네이티브의 같은 필드를 그린다
// (field-sync.js 가 용사 정보 · 활동 · 보상을 넘기고 사냥 기록을 받아 온다).
import { Capacitor, registerPlugin } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import { App } from '@capacitor/app';
import { LocalNotifications } from '@capacitor/local-notifications';
import { createWebBackend } from '../../desktop/src/renderer/shared/web-backend.js';
import { heroStats } from '../../desktop/src/core/progression.js';
import { dayKey, addDays, parseKey, formatKo, timeToMinutes } from '../../desktop/src/core/dates.js';
import {
  dailiesForDay, isDailyDone, tasksForDay, isTaskDone, taskColor, timedItemsForDay,
} from '../../desktop/src/core/selectors.js';
import { WEEKDAYS_KO, fieldBossOn } from '../../desktop/src/core/constants.js';
import { toast } from '../../desktop/src/renderer/widget/ui.js';
import { widgetDeco } from '../../desktop/src/renderer/widget/deco-look.js';
import { startFieldSync, gearForField } from './field-sync.js';
import { watchNames, searchKo } from './item-names-en.js';
import { calendarShot, shotSignature } from './calendar-shot.js';

const SAVE_KEY = 'calendar_rpg_save';
const SNAPSHOT_KEY = 'widget_snapshot';
const PENDING_KEY = 'widget_pending';
const native = Capacitor.isNativePlatform();
const WidgetBridge = registerPlugin('WidgetBridge');
const AdsNative = registerPlugin('CalendaAds');
const BillingNative = registerPlugin('CalendaBilling');
const CalendarNative = registerPlugin('CalendaCalendar');

/* ── 언어 ─────────────────── */
/* global __EN */
document.documentElement.lang = __EN ? 'en' : 'ko';
if (__EN) {
  const set = (id, attr, v) => { const e = document.querySelector(id); if (e) { if (attr) e.setAttribute(attr, v); else e.textContent = v; } };
  set('#hero-portrait', 'title', 'Open bag');
  set('#hero-name', '', 'Hero');
  set('.bar.xp', 'title', 'EXP');
  set('.bar.hp', 'title', 'Hero HP');
  const today = document.getElementById('today-icon');
  if (today && today.nextSibling) today.nextSibling.data = 'Today ';
  window.CalendaSearchKo = searchKo;
  watchNames(document.body);
}
// 네이티브(필드 · 위젯)도 같은 언어로 (Lang.java)
if (Capacitor.isNativePlatform()) Preferences.set({ key: 'calendar_rpg_lang', value: __EN ? 'en' : 'ko' }).catch(() => {});

const local = {
  get(k) { try { return window.localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { window.localStorage.setItem(k, v); } catch { /* 무시 */ } },
};

/* ── 홈 화면 위젯용 요약 ─────────────────── */

function buildSnapshot(state, hp) {
  const today = dayKey(Date.now(), state.settings.dayStartHour);
  const items = [];
  for (const t of tasksForDay(state, today)) {
    items.push({ k: 'task', id: t.id, day: today, title: t.title, time: t.time || '', done: isTaskDone(t, today), color: taskColor(state, t) });
  }
  for (const d of dailiesForDay(state, today)) {
    items.push({ k: 'daily', id: d.id, day: today, title: d.title, time: d.time || '', done: isDailyDone(d, today), color: '' });
  }
  const done = items.filter((i) => i.done).length;
  const ordered = [...items.filter((i) => !i.done), ...items.filter((i) => i.done)].slice(0, 6);
  const st = heroStats(state);
  const start = addDays(today, -parseKey(today).getDay());
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(start, i);
    return { day: d, d: parseKey(d).getDate(), wd: WEEKDAYS_KO[i], today: d === today, dots: tasksForDay(state, d).slice(0, 3).map((t) => taskColor(state, t)) };
  });
  // 달력 위젯: 이번 달 6주 칸 (날마다 일정 4개까지 + 나머지 개수)
  const t0 = parseKey(today);
  const first = `${t0.getFullYear()}-${String(t0.getMonth() + 1).padStart(2, '0')}-01`;
  const gridStart = addDays(first, -parseKey(first).getDay());
  const month = {
    label: `${t0.getFullYear()}년 ${t0.getMonth() + 1}월`,
    days: Array.from({ length: 42 }, (_, i) => {
      const k = addDays(gridStart, i);
      const dt = parseKey(k);
      const list = tasksForDay(state, k);
      return {
        d: dt.getDate(), cur: dt.getMonth() === t0.getMonth(), today: k === today,
        ev: list.slice(0, 4).map((x) => ({ t: x.title, c: taskColor(state, x) || '', done: isTaskDone(x, k) })),
        more: Math.max(0, list.length - 4),
      };
    }),
  };
  // 필드 설정과 같은 장비 모습 (예전 버전에서 올라와 필드 설정이 아직 없을 때 필드가 이걸로 용사를 그린다)
  const gear = gearForField(st);
  return {
    v: 1,
    updatedAt: Date.now(),
    today,
    dateLabel: formatKo(today),
    done,
    total: items.length,
    items: ordered,
    week,
    month,
    hero: {
      name: state.profile.name, level: st.level, xp: st.xp, xpNext: st.xpNext,
      hp: hp ? Math.min(hp.hp, st.maxHp) : st.maxHp, maxHp: st.maxHp, gold: state.hero.gold,
      slimes: state.stats.slimesDefeated,
      // 홈 화면 용사 위젯: 오늘 본 광고 보상 수 (7번 다 보면 표시 안 함)
      ads: state.daily && state.daily.day === today ? state.daily.ads || 0 : 0,
    },
    gear,
    deco: widgetDeco(state.deco && state.deco.use),
  };
}

let syncTimer = null;
let lastSnapshot = '';
function syncWidgets(state, hp, { now = false } = {}) {
  if (!native) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(async () => {
    const snap = JSON.stringify(buildSnapshot(state, hp));
    // 체력 숫자만 바뀐 경우는 너무 자주 쓰지 않도록 내용 비교
    if (snap.replace(/"updatedAt":\d+,/, '') === lastSnapshot.replace(/"updatedAt":\d+,/, '')) return;
    lastSnapshot = snap;
    await Preferences.set({ key: SNAPSHOT_KEY, value: snap });
    try { await WidgetBridge.refresh(); } catch { /* 위젯 없음 */ }
  }, now ? 0 : 600);
}

/* ── 달력 위젯: 앱 달력 그대로 그림으로 ───── */

let shotTimer = null;
let shotSig = '';
let shotBusy = false;
function syncCalendarShot(state, { now = false } = {}) {
  if (!native || !state) return;
  clearTimeout(shotTimer);
  shotTimer = setTimeout(async () => {
    if (shotBusy) { syncCalendarShot(state); return; }
    shotBusy = true;
    try {
      const size = await WidgetBridge.calendarWidgetSize();
      if (!size || !size.count) return; // 달력 위젯이 없으면 그리지 않는다
      const today = dayKey(Date.now(), state.settings.dayStartHour);
      let compact = false;
      try { compact = Boolean((JSON.parse(local.get('calendar-rpg-widget-ui')) || {}).compact); } catch { /* 기본 */ }
      const o = { state, today, compact, wDp: size.w, hDp: size.h, px: size.density || window.devicePixelRatio || 2 };
      const sig = shotSignature(o);
      if (sig === shotSig) return;
      const png = await calendarShot(o);
      await WidgetBridge.calendarShot({ png, day: today, dayStartHour: state.settings.dayStartHour || 0 });
      shotSig = sig;
    } catch (e) {
      console.warn('calendar shot', e);
    } finally {
      shotBusy = false;
    }
  }, now ? 300 : 1500);
}

/* ── 위젯에서 체크한 것 처리 ─────────────── */

async function applyWidgetPending(api, getState) {
  if (!native) return 0;
  const { value } = await Preferences.get({ key: PENDING_KEY });
  if (!value) return 0;
  let list = [];
  try { list = JSON.parse(value) || []; } catch { list = []; }
  await Preferences.remove({ key: PENDING_KEY });
  let applied = 0;
  for (const p of list) {
    const state = getState();
    const isDone = p.k === 'daily'
      ? (() => { const d = state.dailies.find((x) => x.id === p.id); return d ? isDailyDone(d, p.day) : null; })()
      : (() => { const t = state.tasks.find((x) => x.id === p.id); return t ? isTaskDone(t, p.day) : null; })();
    if (isDone === null || isDone === Boolean(p.done)) continue;
    const res = await api.dispatch(p.k === 'daily' ? 'daily/toggle' : 'task/toggle', p.k === 'daily' ? { id: p.id, day: p.day } : { id: p.id, occurrence: p.day });
    if (res.ok) applied++;
  }
  return applied;
}

/* ── 일정 알림 (기기 알림) ───────────────── */

let notifyTimer = null;
let notifyAllowed = null;
function scheduleNotifications(state) {
  if (!native) return;
  clearTimeout(notifyTimer);
  notifyTimer = setTimeout(async () => {
    try {
      if (notifyAllowed === null) {
        const perm = await LocalNotifications.checkPermissions();
        notifyAllowed = perm.display === 'granted' || (perm.display !== 'denied' && (await LocalNotifications.requestPermissions()).display === 'granted');
      }
      const pending = await LocalNotifications.getPending();
      if (pending.notifications.length) await LocalNotifications.cancel({ notifications: pending.notifications.map((n) => ({ id: n.id })) });
      const st = state.settings;
      if (!notifyAllowed || !(st.notifications || st.notifyBoss || st.notifyAds)) return;
      const lead = state.settings.notifyLeadMinutes || 0;
      const now = Date.now();
      const out = [];
      const today = dayKey(now, state.settings.dayStartHour);
      for (let i = 0; i < 7 && out.length < 60; i++) {
        const day = addDays(today, i);
        for (const item of st.notifications ? timedItemsForDay(state, day) : []) {
          const at = parseKey(day);
          const m = timeToMinutes(item.time) - lead;
          at.setHours(0, m, 0, 0);
          if (at.getTime() <= now + 30 * 1000) continue;
          out.push({
            id: out.length + 1,
            title: item.kind === 'daily' ? '⚔ 일일임무 시간이에요' : '📅 일정 알림',
            body: `${item.time} ${item.title}${lead ? ` (${lead}분 전)` : ''}`,
            schedule: { at, allowWhileIdle: true },
            smallIcon: 'ic_stat_quest',
          });
        }
        // 필드 보스 5분 전 (매일 오후 8시 55분)
        const fb = parseKey(day);
        fb.setHours(20, 55, 0, 0);
        if (st.notifyBoss && fb.getTime() > now + 30 * 1000 && out.length < 60) {
          out.push({
            id: out.length + 1,
            title: '⚔ 필드 보스 5분 전',
            body: `오후 9시에 「${fieldBossOn(fb).name}」 등장! 모험 › 던전에서 입장하세요 (5분 · 20명)`,
            schedule: { at: fb, allowWhileIdle: true },
            smallIcon: 'ic_stat_quest',
          });
        }
        // 광고 보상 (매일 오후 8시 30분: 밤 9시 뒤에는 광고성 알림을 보내지 않는다, 그날 남았을 때만 · 상태가 바뀔 때마다 다시 잡으니 다 보면 오늘 것은 빠진다)
        const adsDone = i === 0 && state.daily && state.daily.day === today ? state.daily.ads || 0 : 0;
        const adLeft = 7 - adsDone;
        const ad = parseKey(day);
        ad.setHours(20, 30, 0, 0);
        if (st.notifyAds && adLeft > 0 && ad.getTime() > now + 30 * 1000 && out.length < 60) {
          out.push({
            id: out.length + 1,
            title: '🎁 오늘의 광고 보상',
            body: `광고 보상이 ${adLeft}번 남았어요. 7번 모두 보면 광고 보상 상자와 달력조각!`,
            schedule: { at: ad, allowWhileIdle: true },
            smallIcon: 'ic_stat_quest',
          });
        }
      }
      if (out.length) await LocalNotifications.schedule({ notifications: out });
    } catch (err) {
      console.warn('[notify]', err && err.message);
    }
  }, 1500);
}

/* ── 시작 ─────────────────────────────────── */

(async () => {
  let saved = null;
  if (native) {
    try { saved = (await Preferences.get({ key: SAVE_KEY })).value; } catch { saved = null; }
  }
  if (!saved) saved = local.get(SAVE_KEY);
  const storage = {
    get: () => saved,
    set: (_k, v) => {
      saved = v;
      local.set(SAVE_KEY, v);
      if (native) Preferences.set({ key: SAVE_KEY, value: v }).catch(() => {});
    },
  };
  const api = createWebBackend({ storage });
  // 안드로이드 앱: 필드는 네이티브가 움직이고, 웹 화면은 필드화면 자리를 투명하게 비워 둔다
  api.nativeField = native;
  if (native) document.documentElement.classList.add('native-field');
  window.calendarRpg = api;
  // 화면 위 용사(다른 앱 위에 표시) 상태
  let overlay = { permission: false, running: false, wanted: false };
  let overlayPendingEnable = false;
  const refreshOverlay = async () => {
    try { overlay = await WidgetBridge.overlayStatus(); } catch { /* 웹 */ }
    return overlay;
  };
  if (native) {
    // 보상형 광고 (ads.js) · 패스 결제 (billing.js)
    window.CalendaAds = { last: null, show: async () => { const r = await AdsNative.show(); window.CalendaAds.last = r; return r.status; } };
    AdsNative.prepare().catch(() => {});
    window.CalendaBilling = {
      product: async (id) => { const r = await BillingNative.product({ id }); return r.price ? r : null; },
      buy: (id) => BillingNative.buy({ id }),
      unfinished: async () => (await BillingNative.unfinished()).purchases || [],
      consume: async (token) => (await BillingNative.consume({ token })).ok,
    };
    // 휴대폰 캘린더 불러오기 (cal-sync.js, 읽기 전용)
    window.CalendaCal = {
      status: () => CalendarNative.status(),
      ask: () => CalendarNative.ask(),
      calendars: async () => (await CalendarNative.calendars()).calendars || [],
      events: async (from, to, ids) => (await CalendarNative.events({ from, to, ids })).events || [],
    };
    // 일정 링크 → 브라우저 앱 (열 앱이 없으면 false)
    api.openUrl = async (url) => {
      const r = await WidgetBridge.openUrl({ url });
      return !(r && r.opened === false);
    };
    // 서버 계정 카카오 · Google: 브라우저 앱에서 로그인 → com.calendarpg.app://auth-callback?code=... 로 앱이 다시 열림
    api.oauthRedirect = 'com.calendarpg.app://auth-callback';
    let oauthWait = null;
    App.addListener('appUrlOpen', (ev) => {
      if (!ev || !String(ev.url || '').startsWith(api.oauthRedirect)) return;
      if (!oauthWait) { if (api.onLateOauth) api.onLateOauth(String(ev.url)); return; }
      const q = new URL(ev.url.replace(api.oauthRedirect, 'https://x/cb')).searchParams;
      const done = oauthWait;
      oauthWait = null;
      done(q.get('code') ? { ok: true, code: q.get('code') } : { ok: false, error: 'cancelled' });
    });
    // 브라우저에서 로그인하는 동안 앱이 꺼졌으면, 돌아온 주소로 앱이 새로 켜진다 → 그 code 로 마저 로그인
    api.launchOauth = async () => {
      try {
        const r = await App.getLaunchUrl();
        const u = String((r && r.url) || '');
        return u.startsWith(api.oauthRedirect) ? u : null;
      } catch { return null; }
    };
    // 카카오 SDK 로그인 (앱 키를 넣어 빌드한 경우만). 없으면 nativeLogin 이 { error: 'unavailable' } → 브라우저 로그인
    let kakaoNative = null;
    api.nativeLogin = async (provider, hashedNonce) => {
      if (provider !== 'kakao') return { error: 'unavailable' };
      try {
        if (kakaoNative === null) kakaoNative = Boolean((await WidgetBridge.kakaoAvailable()).available);
        if (!kakaoNative) return { error: 'unavailable' };
        return (await WidgetBridge.kakaoLogin({ nonce: hashedNonce })) || { error: 'unavailable' };
      } catch {
        return { error: 'unavailable' };
      }
    };
    api.oauthOpen = async (url) => {
      if (oauthWait) { const f = oauthWait; oauthWait = null; f({ ok: false, error: 'superseded' }); }
      let mine = null;
      const result = new Promise((resolve) => { mine = resolve; oauthWait = resolve; });
      const r = await WidgetBridge.openUrl({ url });
      if (r && r.opened === false) { if (oauthWait === mine) oauthWait = null; return { ok: false, error: 'browser' }; }
      // 로그인하지 않고 앱으로 돌아오면(10분) 취소
      setTimeout(() => { if (oauthWait === mine) { oauthWait = null; mine({ ok: false, error: 'cancelled' }); } }, 600000);
      return result;
    };
    api.platformTitle = '안드로이드 홈 화면';
    api.platformSettings = () => [
      { id: 'overlay', label: '화면 위 용사', desc: '다른 앱을 쓰는 중에도 화면 아래에서 같은 필드가 이어져요 (앱 · 배경화면이 보일 땐 숨어요)', button: overlay.running ? '끄기' : '켜기' },
      { id: 'pin-hero', label: '위젯 · 용사', desc: '필드에서 지금 용사가 움직이는 모습 그대로 + 지금 하는 일 · 레벨 · 체력', button: '추가' },
      { id: 'pin-quests', label: '위젯 · 오늘의 임무', desc: '홈 화면에서 바로 체크 (보상은 앱을 열 때 받아요)', button: '추가' },
      { id: 'wallpaper', label: '라이브 배경화면', desc: '앱 아래 필드화면과 같은 필드가 홈 화면 배경에서 그대로 이어져요', button: '설정' },
    ];
    api.runPlatformAction = async (id) => {
      try {
        if (id === 'overlay') {
          await refreshOverlay();
          if (overlay.running) {
            overlay = { ...overlay, ...(await WidgetBridge.setOverlay({ enabled: false })), wanted: false };
            return { message: '화면 위 용사를 숨겼어요' };
          }
          if (!overlay.permission) {
            overlayPendingEnable = true;
            await WidgetBridge.requestOverlayPermission();
            return { message: "'다른 앱 위에 표시'를 허용하고 돌아오면 용사가 나와요" };
          }
          overlay = { ...overlay, ...(await WidgetBridge.setOverlay({ enabled: true })), wanted: true };
          return { message: '용사가 화면 아래로 나왔어요! 알림의 [숨기기]로 끌 수 있어요' };
        }
        if (id === 'wallpaper') {
          const r = await WidgetBridge.openWallpaperPicker();
          return { message: r.opened ? '[배경화면 설정]을 누르면 적용돼요' : '이 기기는 라이브 배경화면을 지원하지 않아요' };
        }
        const r = await WidgetBridge.pinWidget({ kind: id === 'pin-hero' ? 'hero' : 'quests' });
        return { message: r.requested ? '홈 화면에 추가할지 물어보는 창이 떠요' : '홈 화면을 길게 눌러 [위젯] → CalendaRPG 에서 추가해 주세요' };
      } catch {
        return { message: '지금은 실행할 수 없어요' };
      }
    };
  }

  let state = (await api.init()).state;
  // 첫 실행: 새로 만든 모험(임무 ID·보상 시드)을 바로 저장해 둔다.
  // 저장 전에 앱이 꺼지면 다음 실행 때 ID가 달라져 위젯 체크가 엇갈릴 수 있다.
  if (!saved) storage.set(SAVE_KEY, JSON.stringify(state));
  let hp = null;
  api.onState((s) => { state = s; syncWidgets(s, hp); syncCalendarShot(s); scheduleNotifications(s); });
  // 웹(브라우저)에서만: 달력 위젯 그림 확인용
  if (!native) {
    window.__calendarRpgShot = (wDp, hDp, px = 2) => calendarShot({ state, today: dayKey(Date.now(), state.settings.dayStartHour), wDp, hDp, px });
    window.__calendarRpgAct = (type, payload) => api.dispatch(type, payload);
  }
  // 안드로이드 위젯은 체력을 필드에서 바로 읽으므로 체력만 바뀌었을 때는 위젯을 다시 그리지 않는다
  if (api.onHp) api.onHp((v) => { hp = v; if (!native) syncWidgets(state, hp); });

  // 무결성 점검 (안드로이드): 서명 · 디버거 · 에뮬레이터 · 루팅을 읽어 둔다.
  // 지금은 신호만 모아 둔다 (정상 유저를 막지 않는다). 서버 · 랭킹 쪽에서 쓸 수 있게 window 로 노출.
  if (native) {
    try {
      const sec = await WidgetBridge.securityCheck();
      window.CalendaIntegrity = sec;
      if (sec && sec.tampered) console.warn('[integrity] 조작 가능성 신호', sec);
    } catch { /* 플러그인 없는 구버전 */ }
  }

  await import('../../desktop/src/renderer/widget/widget.js');
  let field = null;
  if (native) {
    field = startFieldSync({ api, bridge: WidgetBridge, getState: () => state, strip: document.getElementById('battle-strip') });
  } else {
    await import('../../desktop/src/renderer/battle/battle.js');
  }

  const handlePending = async () => {
    const n = await applyWidgetPending(api, () => state);
    syncWidgets(state, hp, { now: true });
    syncCalendarShot(state, { now: true });
    return n;
  };
  // 화면 위 용사: 허용하고 돌아왔거나, 켜 두었는데 꺼져 있으면(재부팅 등) 다시 켠다
  const restoreOverlay = async () => {
    if (!native) return;
    await refreshOverlay();
    if (overlay.permission && !overlay.running && (overlay.wanted || overlayPendingEnable)) {
      const fromPermission = overlayPendingEnable;
      overlayPendingEnable = false;
      overlay = { ...overlay, ...(await WidgetBridge.setOverlay({ enabled: true })), wanted: true };
      if (fromPermission) toast('용사가 화면 아래로 나왔어요! 알림의 [숨기기]로 끌 수 있어요', { life: 3500 });
    } else if (overlayPendingEnable && !overlay.permission) {
      overlayPendingEnable = false;
      toast("'다른 앱 위에 표시'가 꺼져 있어서 용사를 띄우지 못했어요", { kind: 'error', life: 3500 });
    }
  };
  await handlePending();
  await restoreOverlay();
  scheduleNotifications(state);

  if (native) {
    // 다시 열 때: 시스템 바 여백이 늦게 다시 들어와도 필드화면 자리를 몇 초 동안 계속 맞춘다
    App.addListener('resume', () => { handlePending(); window.dispatchEvent(new Event('calenda-resume')); restoreOverlay(); if (field) { field.settle(); field.take(); } });
    App.addListener('pause', () => { if (field) field.take(); syncWidgets(state, hp, { now: true }); });
    // 뒤로 가기: 창 닫기 → 관리자 편집기 · 던전 전투 화면 → 일정 › 캘린더 → 앱 내리기
    App.addListener('backButton', () => {
      const modal = document.querySelector('#modal-root .modal-backdrop');
      if (modal) {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
        return;
      }
      // 던전 전투 화면 → 던전 허브
      if (window.__calendarRpgBack && window.__calendarRpgBack()) return;
      if (window.__calendarRpgHome && window.__calendarRpgHome()) return;
      App.minimizeApp();
    });
  }
})().catch((err) => {
  console.error('[app]', err);
  document.body.insertAdjacentHTML('beforeend', `<pre style="position:fixed;inset:auto 0 0;z-index:99;margin:0;padding:12px;background:#4a1a26;color:#fff;white-space:pre-wrap">시작 오류: ${String(err && err.message || err)}</pre>`);
});
