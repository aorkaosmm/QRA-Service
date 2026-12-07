// 로그인 화면 (사용자 디자인 CalendaRPG_login 을 그대로 옮김): 위는 움직이는 도트 장면
// (나무 방 · 햇살 드는 창 · 투구 · 12월 달력 · 색연필 칼), 아래는 어두운 판에 로고 · 한 줄 소개 ·
// 카카오 / Google / 이메일 단추와 '회원가입' · '게스트로 둘러보기'. 로그인 전에는 앱을 덮고, 로그인하면 사라진다.
import { createAuth, AuthError } from '../shared/auth.js';
import { LANGS, getLang, setLang, t } from '../shared/i18n.js';
import { LOGIN_SCENE_SVG } from './login-scene.js';
import { esc } from './ui.js';

let authInstance = null;
/** 이 기기의 로그인 계정 저장소 (한 번만 만든다) */
export function getAuth() {
  if (!authInstance) {
    let storage = null;
    try { storage = window.localStorage; } catch { storage = null; }
    authInstance = createAuth({ storage });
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
export function ensureLogin(api, { force = false } = {}) {
  const auth = getAuth();
  const now = auth.session();
  if (now && !force) return Promise.resolve(now);
  return new Promise((resolve) => showLogin(api, auth, resolve));
}

function showLogin(api, auth, done) {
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

  function finish(session) {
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
        <button type="button" class="pbtn kakao" data-go="kakao">${esc(t('login.kakao'))}</button>
        <button type="button" class="pbtn google" data-go="google">${esc(t('login.google'))}</button>
        <button type="button" class="pbtn email" data-go="signin">${esc(t('login.emailLogin'))}</button>`;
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
    if (busy) return;
    const where = go.dataset.go;
    if (where === 'guest') {
      run(async () => auth.guest());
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

  render();
}
