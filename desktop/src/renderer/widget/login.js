// 로그인 화면: 앱 아이콘 장면(용사가 달력을 색연필로 칠하는 뒷모습)을 크게 키운 방 그림 위에
// 이메일 가입 · 로그인, Google, 게스트 버튼. 로그인 전에는 앱 화면을 덮고, 로그인하면 사라진다.
import { coverArt } from '../../shared/app-art.js';
import { createAuth, AuthError } from '../shared/auth.js';
import { APP_NAME, LANGS, getLang, setLang, t } from '../shared/i18n.js';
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
 * Google 계정 받아오기: 실행 환경(api.googleSignIn)이 있으면 그것으로.
 * 결과 { ok: true, profile: { sub, email, name } } | { ok: false, message }
 */
export async function googleProfile(api) {
  if (!api || typeof api.googleSignIn !== 'function') return { ok: false, message: t('err.googleSetup') };
  let r;
  try {
    r = await api.googleSignIn();
  } catch (e) {
    return { ok: false, message: String((e && e.message) || e) };
  }
  if (r && r.ok && r.profile && r.profile.sub) return { ok: true, profile: r.profile };
  const code = r && r.error;
  if (code === 'not-configured') return { ok: false, message: t('err.googleSetup') };
  if (code === 'cancelled') return { ok: false, message: t('err.googleCancel') };
  return { ok: false, message: (r && r.message) || t('err.googleCancel') };
}

/** 그림을 캔버스에 그린다 (도트 1칸 = 캔버스 1픽셀, 화면에서는 CSS 로 크게) */
export function paintCover(canvas, w = 60, h = 104) {
  const art = coverArt(w, h);
  canvas.width = art.w;
  canvas.height = art.h;
  const g = canvas.getContext('2d');
  const img = g.createImageData(art.w, art.h);
  img.data.set(art.data);
  g.putImageData(img, 0, 0);
  return art;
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
  root.innerHTML = `<canvas class="login-art" aria-hidden="true"></canvas><div class="login-shade"></div>
    <div class="login-top"><div class="login-lang" role="group" aria-label="Language"></div></div>
    <div class="login-card">
      <h1 class="login-logo">${APP_NAME}</h1>
      <div class="login-tag"></div>
      <div class="login-body"></div>
      <div class="login-msg" role="alert"></div>
    </div>`;
  document.body.appendChild(root);
  paintCover(root.querySelector('.login-art'));
  document.body.classList.add('login-open');

  let mode = 'menu'; // menu | signin | signup
  let busy = false;
  const body = root.querySelector('.login-body');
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
    root.querySelector('.login-lang').innerHTML = LANGS.map((l) => `<button type="button" data-lang="${l.key}" class="${l.key === lang ? 'on' : ''}">${l.label}</button>`).join('');
    root.querySelector('.login-tag').textContent = t('login.tagline');
    if (mode === 'menu') {
      body.innerHTML = `
        <button type="button" class="login-btn email" data-go="signin"><span class="lb-ico">@</span>${esc(t('login.email'))}</button>
        <button type="button" class="login-btn google" data-go="google"><span class="lb-ico g">G</span>${esc(t('login.google'))}</button>
        <div class="login-or"><span>${esc(t('login.or'))}</span></div>
        <button type="button" class="login-btn guest" data-go="guest">${esc(t('login.guest'))}</button>
        <p class="login-note">${esc(t('login.guestNote'))}</p>`;
    } else {
      body.innerHTML = `<form class="login-form" novalidate>
          <div class="login-form-head"><button type="button" class="login-back" data-go="menu">‹ ${esc(t('login.back'))}</button>
            <b>${esc(t(mode === 'signin' ? 'login.signin' : 'login.signup'))}</b></div>
          ${emailFieldsHtml(mode)}
          <button type="submit" class="login-btn primary">${esc(t(mode === 'signin' ? 'login.signin' : 'login.signup'))}</button>
          <button type="button" class="login-switch" data-go="${mode === 'signin' ? 'signup' : 'signin'}">${esc(t(mode === 'signin' ? 'login.toSignup' : 'login.toSignin'))}</button>
          <p class="login-note">${esc(t('login.local'))}</p>
        </form>`;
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
    if (!go || busy) return;
    const where = go.dataset.go;
    if (where === 'guest') {
      run(async () => auth.guest());
    } else if (where === 'google') {
      run(async () => {
        const g = await googleProfile(api);
        if (!g.ok) throw new Error(g.message);
        return auth.signInGoogle(g.profile);
      });
    } else {
      mode = where;
      say('');
      render();
    }
  });

  render();
}
