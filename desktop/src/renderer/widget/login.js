// 로그인 화면 (사용자 디자인 CalendaRPG_login 을 그대로 옮김): 위는 움직이는 도트 장면
// (나무 방 · 햇살 드는 창 · 투구 · 12월 달력 · 색연필 칼), 아래는 어두운 판에 로고 · 한 줄 소개 ·
// 카카오 / Google / 이메일 단추와 '회원가입' · '게스트로 둘러보기'. 로그인 전에는 앱을 덮고, 로그인하면 사라진다.
import { createAuth, AuthError } from '../shared/auth.js';
import { createCloudAuth } from '../shared/cloud.js';
import { cloudConfig } from '../shared/cloud-config.js';
import { LANGS, getLang, setLang, t } from '../shared/i18n.js';
import { LOGIN_SCENE_SVG } from './login-scene.js';
import { esc } from './ui.js';

let authInstance = null;
/** 이 기기의 로그인 계정 저장소 (한 번만 만든다) */
export function getAuth() {
  if (!authInstance) {
    let storage = null;
    try { storage = window.localStorage; } catch { storage = null; }
    // 서버 설정이 있으면 서버 계정(Supabase), 없으면 이 기기 계정
    const cfg = cloudConfig();
    authInstance = cfg ? createCloudAuth({ ...cfg, storage }) : createAuth({ storage });
  }
  return authInstance;
}

/** 오류 → 안내 문구 */
export function authMessage(err) {
  if (err instanceof AuthError || (err && err.code)) return t(`err.${err.code}`);
  return String((err && err.message) || err);
}

/**
 * 소셜 계정 받아오기 (prov: 'kakao' | 'google'): 실행 환경에 api.kakaoSignIn / api.googleSignIn 이 있으면 그것으로.
 * 결과 { ok: true, profile: { sub, email, name } } | { ok: false, message }
 */
export async function socialProfile(api, prov) {
  const fn = api && api[`${prov}SignIn`];
  if (typeof fn !== 'function') return { ok: false, message: t(`err.${prov}Setup`) };
  let r;
  try {
    r = await fn();
  } catch (e) {
    return { ok: false, message: String((e && e.message) || e) };
  }
  if (r && r.ok && r.profile && r.profile.sub) return { ok: true, profile: r.profile };
  const code = r && r.error;
  if (code === 'not-configured') return { ok: false, message: t(`err.${prov}Setup`) };
  return { ok: false, message: (code !== 'cancelled' && r && r.message) || t(`err.${prov}Cancel`) };
}
export const googleProfile = (api) => socialProfile(api, 'google');

/** 서버 계정의 카카오 · Google: 돌아올 주소 (Windows 는 이 PC 127.0.0.1, 안드로이드는 앱 주소, 웹은 지금 페이지) */
function oauthRedirect(api) {
  if (api && api.oauthRedirect) return api.oauthRedirect;
  return `${window.location.origin}${window.location.pathname}`;
}

/** 카카오톡 로그인이 이 앱에서 안 되면 하루 동안은 바로 브라우저로 (로그인을 여러 번 시키지 않게) */
const NATIVE_OFF_KEY = 'calendar_rpg_native_login_off';
const nativeOff = (p) => { try { return Number(JSON.parse(localStorage.getItem(NATIVE_OFF_KEY) || '{}')[p] || 0) > Date.now(); } catch { return false; } };
const setNativeOff = (p) => { try { localStorage.setItem(NATIVE_OFF_KEY, JSON.stringify({ [p]: Date.now() + 86400e3 })); } catch { /* 무시 */ } };

/**
 * 서버 계정으로 카카오 · Google 로그인(link=true 면 지금 계정에 연동).
 * Windows · 안드로이드: 기본 브라우저로 열고 돌아온 code 로 끝낸다. 웹: 이 페이지가 넘어갔다가 돌아온다(handleRedirect)
 */
export async function cloudOAuth(api, auth, provider, { link = false, onFallback = null } = {}) {
  if (auth.providerEnabled && !(await auth.providerEnabled(provider))) throw new AuthError(`${provider}Setup`);
  // 안드로이드 카카오: 카카오톡 앱으로 로그인(SDK) → ID 토큰을 서버에 바로 넘김. 앱 키가 없거나 서버가 받지 않으면 아래 브라우저 방식
  if (api && typeof api.nativeLogin === 'function' && typeof auth.signInIdToken === 'function' && !nativeOff(provider)) {
    const n = await auth.makeNonce();
    const r = await api.nativeLogin(provider, n.hashed);
    if (r && r.error === 'cancelled') throw new AuthError(`${provider}Cancel`);
    let why = r && r.error && r.error !== 'unavailable' ? (r.error === 'config' ? 'K1' : r.error === 'no-id-token' ? 'K3' : 'K4') : '';
    if (r && r.idToken) {
      try {
        return await auth.signInIdToken(provider, { idToken: r.idToken, accessToken: r.accessToken, nonce: n.nonce }, { link });
      } catch (e) {
        // 이미 다른 계정에 연결된 카카오 등 사용자에게 알려야 할 오류는 그대로
        if (e && (e.code === 'taken' || e.code === 'offline' || e.code === 'rate')) throw e;
        why = 'K2'; // 서버가 토큰을 받지 않음 (Supabase 카카오 Client IDs 에 네이티브 앱 키가 없음 등)
      }
    }
    if (why) { setNativeOff(provider); if (onFallback) onFallback(why); }
  }
  const url = await auth.oauthUrl(provider, oauthRedirect(api), { link });
  if (api && typeof api.oauthOpen === 'function') {
    const r = await api.oauthOpen(url);
    if (r && r.error === 'superseded') throw new AuthError('superseded'); // 다른 버튼을 눌러 그만둠: 안내 없이 넘어감
    if (!r || !r.ok || !r.code) throw new AuthError(r && r.error === 'browser' ? 'browser' : `${provider}Cancel`);
    return auth.finishOAuth(r.code);
  }
  window.location.assign(url);
  return new Promise(() => {}); // 페이지가 넘어간다
}

/** 로그인 버튼 앞 아이콘 (카카오 말풍선 · Google G · 편지) */
export const LOGIN_ICONS = {
  kakao: '<svg class="pico" viewBox="0 0 24 24" aria-hidden="true"><path fill="#191600" d="M12 3.2C6.6 3.2 2.3 6.6 2.3 10.8c0 2.7 1.8 5.1 4.5 6.4l-1.1 4.1c-.1.4.3.6.6.4l4.8-3.2c.3 0 .6.1.9.1 5.4 0 9.7-3.4 9.7-7.8S17.4 3.2 12 3.2z"/></svg>',
  google: '<svg class="pico" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.2l7.9 6.2C12.4 13.7 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 7l7.4 5.7c4.3-4 6.9-9.9 6.9-17.2z"/><path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.2C.9 16.5 0 20.1 0 24s.9 7.5 2.6 10.8l7.9-6.2z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.5 2.3-6.3 0-11.6-4.2-13.5-10l-7.9 6.2C6.6 42.6 14.6 48 24 48z"/></svg>',
  email: '<svg class="pico" viewBox="0 0 24 24" aria-hidden="true"><rect x="2.5" y="5" width="19" height="14" rx="2" fill="#fff"/><path d="M3.5 6.5l8.5 6.6 8.5-6.6" fill="none" stroke="#ea4335" stroke-width="2.2" stroke-linejoin="round"/></svg>',
};

/** 웹: 카카오 · Google 에서 ?code=... 로 돌아왔으면 로그인을 마친다 */
async function handleRedirect(auth, url = null) {
  if (!auth.cloud || !auth.pendingOAuth()) return null;
  const q = new URLSearchParams(url ? String(url).split('?')[1] || '' : window.location.search);
  const code = q.get('code');
  const err = q.get('error_description') || q.get('error');
  if (!code && !err) return null;
  if (!url) { try { window.history.replaceState(null, '', window.location.pathname); } catch { /* 무시 */ } }
  if (err) return { error: String(err) };
  try {
    return { session: await auth.finishOAuth(code) };
  } catch (e) {
    return { error: authMessage(e) };
  }
}

/** 이메일 입력 칸 묶음 (로그인 화면 · 설정 연동 창 공용) */
export function emailFieldsHtml(mode) {
  return `<label class="login-field"><span>${t('login.emailLabel')}</span>
      <input type="email" id="login-email" autocomplete="email" autocapitalize="off" spellcheck="false" maxlength="120" placeholder="hero@example.com"></label>
    <label class="login-field"><span>${t('login.password')}</span>
      <input type="password" id="login-pw" autocomplete="${mode === 'signin' ? 'current-password' : 'new-password'}" maxlength="128" placeholder="••••••"></label>
    ${mode === 'signin' ? '' : `<label class="login-field"><span>${t('login.password2')}</span>
      <input type="password" id="login-pw2" autocomplete="new-password" maxlength="128" placeholder="••••••"></label>`}`;
}

/** 입력 칸 값 읽고 기본 확인 (가입 · 연동이면 비밀번호 확인까지) */
export function readEmailFields(root, mode) {
  const email = root.querySelector('#login-email').value.trim();
  const pw = root.querySelector('#login-pw').value;
  if (mode !== 'signin') {
    const pw2 = root.querySelector('#login-pw2').value;
    if (pw.length >= 6 && pw !== pw2) throw new AuthError('mismatch');
  }
  return { email, pw };
}

/**
 * 로그인돼 있으면 바로, 아니면 로그인 화면을 띄우고 로그인을 마칠 때 끝난다
 * opts.force: 로그인돼 있어도 화면을 띄움 (로그아웃 직후)
 */
export async function ensureLogin(api, { force = false } = {}) {
  const auth = getAuth();
  let notice = null;
  if (auth.cloud && !force) {
    const back = await handleRedirect(auth, api && api.launchOauth ? await api.launchOauth() : null);
    if (back && back.session) return back.session;
    if (back && back.error) notice = back.error;
    const restored = await auth.restore();
    if (restored) return restored;
  } else if (!force) {
    const now = auth.session();
    if (now) return now;
  }
  return new Promise((resolve) => showLogin(api, auth, resolve, notice));
}

function showLogin(api, auth, done, notice = null) {
  document.documentElement.lang = getLang();
  const root = document.createElement('div');
  root.id = 'login';
  root.className = 'login';
  root.innerHTML = `<div class="lg-stage">${LOGIN_SCENE_SVG}
      <div class="lg-lang" role="group" aria-label="Language"></div></div>
    <div class="lg-panel">
      <div class="lg-head"><h1 class="lg-logo">Calenda<span>RPG</span></h1><p class="lg-tag"></p></div>
      <div class="lg-body"></div>
      <div class="login-msg" role="alert"></div>
      <div class="lg-foot"></div>
    </div>`;
  document.body.appendChild(root);
  document.body.classList.add('login-open');

  let mode = 'menu'; // menu | signin | signup
  let busy = false;
  const body = root.querySelector('.lg-body');
  const msg = root.querySelector('.login-msg');
  const say = (text, kind = 'error') => {
    msg.textContent = text || '';
    msg.className = `login-msg ${text ? kind : ''}`;
  };

  let finished = false;
  let pending = null; // 진행 중인 소셜 로그인 { where, at }
  let oauthTry = 0; // 카카오 · Google 시도 번호: 다른 버튼을 누르면 이전 결과는 버린다
  function finish(session) {
    if (finished) return;
    finished = true;
    root.classList.add('leaving');
    document.body.classList.remove('login-open');
    setTimeout(() => root.remove(), 260);
    done(session);
  }

  async function run(fn) {
    if (busy) return;
    busy = true;
    root.classList.add('busy');
    say('');
    try {
      const s = await fn();
      if (s) finish(s);
    } catch (e) {
      say(authMessage(e));
    } finally {
      busy = false;
      root.classList.remove('busy');
    }
  }

  function render() {
    const lang = getLang();
    root.classList.toggle('mode-form', mode !== 'menu');
    root.querySelector('.lg-lang').innerHTML = LANGS.map((l) => `<button type="button" data-lang="${l.key}" class="${l.key === lang ? 'on' : ''}">${l.key === 'ko' ? '한' : 'EN'}</button>`).join('');
    root.querySelector('.lg-tag').textContent = t('login.tagline');
    const foot = root.querySelector('.lg-foot');
    if (mode === 'menu') {
      body.innerHTML = `
        <button type="button" class="pbtn email" data-go="signin">${LOGIN_ICONS.email}<span>${esc(t('login.emailLogin'))}</span></button>
        <button type="button" class="pbtn google" data-go="google">${LOGIN_ICONS.google}<span>${esc(t('login.google'))}</span></button>
        <button type="button" class="pbtn kakao" data-go="kakao">${LOGIN_ICONS.kakao}<span>${esc(t('login.kakao'))}</span></button>`;
      foot.innerHTML = `<span>${esc(t('login.newHere'))} <a href="#" data-go="signup">${esc(t('login.signupLink'))}</a></span>
        <a href="#" data-go="guest">${esc(t('login.browseGuest'))}</a>`;
      return;
    }
    body.innerHTML = `<form class="login-form" novalidate>
        ${emailFieldsHtml(mode)}
        <button type="submit" class="pbtn kakao submit">${esc(t(mode === 'signin' ? 'login.signin' : 'login.signup'))}</button>
      </form>`;
    foot.innerHTML = `<a href="#" data-go="menu">‹ ${esc(t('login.back'))}</a>
      <span>${esc(t(mode === 'signin' ? 'login.newHere' : 'login.haveAccount'))} <a href="#" data-go="${mode === 'signin' ? 'signup' : 'signin'}">${esc(t(mode === 'signin' ? 'login.signupLink' : 'login.signinLink'))}</a></span>`;
    const form = body.querySelector('form');
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      run(async () => {
        const { email, pw } = readEmailFields(form, mode);
        return mode === 'signin' ? auth.signInEmail(email, pw) : auth.signUpEmail(email, pw);
      });
    });
    // 이미 다른 칸에 입력 중이면 건드리지 않는다
    setTimeout(() => {
      const f = body.querySelector('#login-email');
      if (f && !(document.activeElement && document.activeElement.tagName === 'INPUT')) f.focus();
    }, 30);
  }

  root.addEventListener('click', (e) => {
    const langBtn = e.target.closest('[data-lang]');
    if (langBtn) {
      setLang(langBtn.dataset.lang);
      say('');
      render();
      return;
    }
    const go = e.target.closest('[data-go]');
    if (!go) return;
    e.preventDefault();
    if (busy || finished) return;
    if (go.dataset.go !== 'kakao' && go.dataset.go !== 'google') { oauthTry++; pending = null; } // 다른 방법을 고르면 기다리던 브라우저 로그인은 무시
    const where = go.dataset.go;
    if (where === 'guest') {
      run(async () => auth.guest());
    } else if ((where === 'google' || where === 'kakao') && auth.cloud) {
      // 브라우저 로그인은 기다리는 동안에도 버튼을 잠그지 않는다 (다시 누르면 새로 시작)
      // 창이 뜨기 전에 두 번 누른 것은 한 번으로 친다 (로그인 창이 두 번 뜨지 않게)
      if (pending && pending.where === where && Date.now() - pending.at < 4000) return;
      pending = { where, at: Date.now() };
      const my = ++oauthTry;
      say(t('login.waitBrowser'), 'info');
      const again = (why) => { if (my === oauthTry) say(`${t('login.viaBrowser')} (${why})`, 'info'); };
      cloudOAuth(api, auth, where, { onFallback: again }).then((s) => {
        // 먼저 누른 쪽이 성공해도 같은 계정 방법이면 그대로 들어간다
        if (s && (my === oauthTry || (pending && pending.where === where))) finish(s);
      }).catch((e) => {
        if (my !== oauthTry || (e && e.code === 'superseded')) return;
        say(authMessage(e));
      });
    } else if (where === 'google' || where === 'kakao') {
      run(async () => {
        const g = await socialProfile(api, where);
        if (!g.ok) throw new Error(g.message);
        return auth.signInSocial(where, g.profile);
      });
    } else {
      mode = where;
      say('');
      render();
    }
  });

  // 기다리던 쪽이 사라진 뒤 브라우저에서 돌아온 로그인도 받아 준다
  if (api) api.onLateOauth = (url) => { if (!finished) run(async () => { const b = await handleRedirect(auth, url); if (b && b.error) throw new Error(b.error); return b && b.session; }); };

  render();
  if (notice) say(notice);
}
