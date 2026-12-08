// CalendaRPG 서버(Supabase) 계정 — 라이브러리 없이 Supabase REST(Auth · PostgREST)를 직접 부른다
// (Windows 렌더러는 번들 없이 ES 모듈로 돌기 때문). 로그인 화면이 쓰는 함수 이름은 기기 계정(auth.js)과 같다.
//   이메일 가입 · 로그인, 게스트(익명 로그인), 카카오 · Google(OAuth + PKCE), 연동(게스트 → 이메일 · 소셜), 로그아웃, 계정 삭제
// 세션(토큰)은 이 기기에 저장하고, 만료 전에 새로 받는다. 서버에 못 닿아도(오프라인) 마지막 세션으로 계속 플레이한다.
import { AuthError, normEmail, validEmail, validPassword } from './auth.js';

export const CLOUD_SESSION_KEY = 'calendar_rpg_cloud_session';
const PKCE_KEY = 'calendar_rpg_cloud_pkce';
export const SOCIAL_PROVIDERS = ['kakao', 'google'];

const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** Supabase Auth 오류 → 화면용 코드 (i18n err.*) */
export function mapAuthError(status, body) {
  const code = (body && (body.error_code || body.code || body.error)) || '';
  const msg = String((body && (body.msg || body.message || body.error_description)) || '').toLowerCase();
  if (code === 'user_already_exists' || code === 'email_exists' || msg.includes('already registered')) return 'exists';
  if (code === 'invalid_credentials' || code === 'invalid_grant' || msg.includes('invalid login')) return 'wrong';
  if (code === 'weak_password' || msg.includes('password should')) return 'password';
  if (code === 'email_address_invalid' || msg.includes('invalid format') || msg.includes('unable to validate email')) return 'email';
  if (code === 'email_not_confirmed') return 'confirm';
  if (code === 'identity_already_exists' || code === 'email_conflict_identity_not_deletable') return 'taken';
  if (code === 'over_request_rate_limit' || code === 'over_email_send_rate_limit' || status === 429) return 'rate';
  if (code === 'anonymous_provider_disabled' || code === 'provider_disabled' || code === 'email_provider_disabled' || code === 'signup_disabled' || code === 'manual_linking_disabled') return 'serverSetup';
  if (status === 401 || status === 403 || code === 'session_not_found' || code === 'refresh_token_not_found' || code === 'bad_jwt') return 'expired';
  return 'server';
}

/** 서버 사용자 → 화면에 보여 줄 모양 (auth.js 의 view 와 같은 모양) */
export function userView(user) {
  if (!user) return null;
  const ids = Array.isArray(user.identities) ? user.identities : [];
  const social = (prov) => {
    const id = ids.find((x) => x.provider === prov);
    if (!id) return null;
    const d = id.identity_data || {};
    return { email: d.email || '', name: d.name || d.full_name || d.nickname || d.user_name || '' };
  };
  const meta = user.user_metadata || {};
  const kakao = social('kakao');
  const google = social('google');
  const hasEmail = Boolean(user.email) && (ids.some((x) => x.provider === 'email') || !ids.length);
  const guest = Boolean(user.is_anonymous) && !hasEmail && !kakao && !google;
  const last = (user.app_metadata && user.app_metadata.provider) || '';
  return {
    uid: user.id,
    guest,
    cloud: true,
    name: meta.name || meta.full_name || (kakao && kakao.name) || (google && google.name) || (user.email ? user.email.split('@')[0] : ''),
    email: hasEmail ? user.email : null,
    pendingEmail: user.new_email || null,
    kakao,
    google,
    provider: guest ? 'guest' : (['email', 'kakao', 'google'].includes(last) ? last : (hasEmail ? 'email' : kakao ? 'kakao' : google ? 'google' : 'guest')),
    createdAt: user.created_at ? Date.parse(user.created_at) : null,
  };
}

/**
 * config: { url, anonKey }  storage: localStorage 모양  fetchImpl: fetch
 */
export function createCloudAuth({ url, anonKey, storage, fetchImpl = (...a) => fetch(...a), crypto = globalThis.crypto, now = () => Date.now() }) {
  const base = String(url).replace(/\/+$/, '');
  let sess = null; // { access_token, refresh_token, expires_at(초), user }
  try { sess = JSON.parse((storage && storage.getItem(CLOUD_SESSION_KEY)) || 'null'); } catch { sess = null; }
  const listeners = new Set();

  function saveSess(s) {
    sess = s;
    try {
      if (s) storage && storage.setItem(CLOUD_SESSION_KEY, JSON.stringify(s));
      else storage && storage.removeItem(CLOUD_SESSION_KEY);
    } catch { /* 저장소 사용 불가 */ }
    listeners.forEach((fn) => { try { fn(userView(s && s.user)); } catch { /* 무시 */ } });
  }
  function fromToken(t) {
    if (!t || !t.access_token) return null;
    return {
      access_token: t.access_token,
      refresh_token: t.refresh_token,
      expires_at: t.expires_at || Math.floor(now() / 1000) + (t.expires_in || 3600),
      user: t.user || (sess && sess.user) || null,
    };
  }

  async function call(path, { method = 'GET', body, token, headers = {} } = {}) {
    let res;
    try {
      res = await fetchImpl(`${base}${path}`, {
        method,
        headers: {
          apikey: anonKey,
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...headers,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw new AuthError('offline');
    }
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = text; }
    if (!res.ok) {
      const e = new AuthError(mapAuthError(res.status, data));
      e.status = res.status;
      e.body = data;
      throw e;
    }
    return data;
  }

  /** 만료 1분 전이면 새 토큰 받기. 실패하면(오프라인) 지금 토큰 그대로 */
  async function fresh() {
    if (!sess) throw new AuthError('noSession');
    if (sess.expires_at - 60 > now() / 1000) return sess.access_token;
    try {
      const t = await call('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: sess.refresh_token } });
      saveSess(fromToken(t));
    } catch (e) {
      if (e.code === 'expired' || e.code === 'wrong') { saveSess(null); throw new AuthError('expired'); }
      throw e;
    }
    return sess.access_token;
  }

  async function pkce() {
    const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)));
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
    return { verifier, challenge: b64url(digest) };
  }

  async function reloadUser() {
    const token = await fresh();
    const user = await call('/auth/v1/user', { token });
    saveSess({ ...sess, user });
    return userView(user);
  }

  const api = {
    cloud: true,
    url: base,
    anonKey,
    session: () => userView(sess && sess.user),
    accessToken: () => fresh(),
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    hasAccounts: () => Boolean(sess && sess.user && !sess.user.is_anonymous),

    /** 앱을 켤 때: 토큰이 낡았으면 새로 받고 사용자 정보(연동 목록)를 갱신. 오프라인이면 저장된 대로 */
    async restore() {
      if (!sess) return null;
      try {
        return await reloadUser();
      } catch (e) {
        if (e.code === 'offline' || e.code === 'server') return api.session();
        saveSess(null);
        return null;
      }
    },

    async signUpEmail(email, password) {
      if (!validEmail(email)) throw new AuthError('email');
      if (!validPassword(password)) throw new AuthError('password');
      const t = await call('/auth/v1/signup', { method: 'POST', body: { email: normEmail(email), password } });
      // 메일 확인을 켜 둔 서버면 세션 없이 사용자만 온다 → 메일을 확인해 달라고 안내
      if (!t || !t.access_token) throw new AuthError('confirmSent');
      saveSess(fromToken(t));
      return api.session();
    },
    async signInEmail(email, password) {
      if (!validEmail(email)) throw new AuthError('email');
      const t = await call('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: normEmail(email), password: String(password || '') } });
      saveSess(fromToken(t));
      return api.session();
    },
    /** 게스트 = 서버의 익명 사용자 (나중에 이메일 · 소셜을 붙이면 같은 계정 그대로) */
    async guest() {
      const t = await call('/auth/v1/signup', { method: 'POST', body: { data: {} } });
      saveSess(fromToken(t));
      return api.session();
    },

    /**
     * 카카오 · Google 로그인(또는 지금 계정에 연동) 주소 만들기. 브라우저로 이 주소를 열면
     * 로그인 후 redirectTo?code=... 로 돌아오고, 그 code 를 finishOAuth 에 넘긴다
     */
    async oauthUrl(provider, redirectTo, { link = false } = {}) {
      if (!SOCIAL_PROVIDERS.includes(provider)) throw new AuthError('noSession');
      const { verifier, challenge } = await pkce();
      try { storage && storage.setItem(PKCE_KEY, JSON.stringify({ verifier, provider, link, at: now() })); } catch { /* 무시 */ }
      const q = new URLSearchParams({ provider, redirect_to: redirectTo, code_challenge: challenge, code_challenge_method: 's256' });
      // 카카오는 이메일 동의가 비즈 앱에서만 되므로 닉네임 · 프로필만 요청
      if (provider === 'kakao') q.set('scopes', 'profile_nickname profile_image');
      if (!link) return `${base}/auth/v1/authorize?${q}`;
      q.set('skip_http_redirect', 'true');
      const r = await call(`/auth/v1/user/identities/authorize?${q}`, { token: await fresh() });
      if (!r || !r.url) throw new AuthError('server');
      return r.url;
    },
    /** 서버에서 이 소셜 로그인을 켰는지 (Authentication → Providers). 못 물어보면 켜진 것으로 */
    async providerEnabled(provider) {
      try {
        const st = await call('/auth/v1/settings');
        return Boolean(st && st.external && st.external[provider]);
      } catch (e) {
        if (e.code === 'offline') throw e;
        return true;
      }
    },
    pendingOAuth() {
      try { return JSON.parse((storage && storage.getItem(PKCE_KEY)) || 'null'); } catch { return null; }
    },
    async finishOAuth(code) {
      const p = api.pendingOAuth();
      if (!p || !p.verifier) throw new AuthError('expired');
      try { storage && storage.removeItem(PKCE_KEY); } catch { /* 무시 */ }
      const t = await call('/auth/v1/token?grant_type=pkce', { method: 'POST', body: { auth_code: String(code), code_verifier: p.verifier } });
      saveSess(fromToken(t));
      return reloadUser().catch(() => api.session());
    },

    /**
     * 앱이 직접 받은 소셜 ID 토큰으로 로그인(link=true 면 지금 계정에 연동). 안드로이드 카카오 SDK 로그인용.
     * nonce 는 원래 값(앱이 카카오에는 SHA-256 을 넘겼음)
     */
    async signInIdToken(provider, { idToken, accessToken, nonce } = {}, { link = false } = {}) {
      if (!SOCIAL_PROVIDERS.includes(provider) || !idToken) throw new AuthError('noSession');
      const body = { provider, id_token: String(idToken) };
      if (accessToken) body.access_token = String(accessToken);
      if (nonce) body.nonce = String(nonce);
      if (link) body.link_identity = true;
      const t = await call('/auth/v1/token?grant_type=id_token', { method: 'POST', body, ...(link ? { token: await fresh() } : {}) });
      saveSess(fromToken(t));
      return reloadUser().catch(() => api.session());
    },
    /** ID 토큰 로그인에 쓸 일회용 값: { nonce(원래 값), hashed(SHA-256 hex) } */
    async makeNonce() {
      const nonce = b64url(crypto.getRandomValues(new Uint8Array(24)));
      const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(nonce)));
      return { nonce, hashed: Array.from(d, (b) => b.toString(16).padStart(2, '0')).join('') };
    },

    /** 지금 계정(게스트 포함)에 이메일 · 비밀번호 붙이기. 메일 확인이 켜진 서버면 확인 메일이 간다 */
    async linkEmail(email, password) {
      if (!validEmail(email)) throw new AuthError('email');
      if (!validPassword(password)) throw new AuthError('password');
      const user = await call('/auth/v1/user', { method: 'PUT', token: await fresh(), body: { email: normEmail(email), password } });
      saveSess({ ...sess, user });
      const v = api.session();
      if (!v.email && v.pendingEmail) throw new AuthError('confirmSent');
      return v;
    },

    async signOut() {
      const token = sess && sess.access_token;
      saveSess(null);
      if (token) await call('/auth/v1/logout?scope=local', { method: 'POST', token }).catch(() => {});
    },
    /** 계정 · 서버 저장 데이터 지우기 (되돌릴 수 없음) */
    async deleteAccount() {
      await call('/rest/v1/rpc/delete_my_account', { method: 'POST', token: await fresh(), body: {} });
      saveSess(null);
    },

    /** 서버 REST (저장 데이터 동기화용). path 예: '/rest/v1/saves?select=...' */
    async rest(path, opts = {}) {
      return call(path, { ...opts, token: await fresh() });
    },
  };
  return api;
}
