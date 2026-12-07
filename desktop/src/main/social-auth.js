// 소셜 로그인 (Windows 앱): Google · 카카오. 기본 브라우저로 로그인 → 이 PC(127.0.0.1)로 돌아오는 방식.
// 클라이언트 ID 가 있어야 동작한다. 설정 위치(먼저 찾은 것):
//   1) 환경 변수 CALENDARRPG_GOOGLE_CLIENT_ID (+ 선택 CALENDARRPG_GOOGLE_CLIENT_SECRET)
//   2) 사용자 데이터 폴더의 google-oauth.json  { "clientId": "...", "clientSecret": "..." }
//   3) 앱 리소스 폴더의 google-oauth.json (설치 파일에 같이 넣을 때)
// Google Cloud 콘솔에서 'OAuth 클라이언트 ID → 데스크톱 앱'으로 만든 값을 넣으면 된다.
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const TIMEOUT_MS = 3 * 60 * 1000;

const b64url = (buf) => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export function loadGoogleConfig({ userData, resources } = {}) {
  const env = process.env.CALENDARRPG_GOOGLE_CLIENT_ID;
  if (env) return { clientId: env, clientSecret: process.env.CALENDARRPG_GOOGLE_CLIENT_SECRET || '' };
  for (const dir of [userData, resources]) {
    if (!dir) continue;
    try {
      const j = JSON.parse(fs.readFileSync(path.join(dir, 'google-oauth.json'), 'utf8'));
      if (j && typeof j.clientId === 'string' && j.clientId) return { clientId: j.clientId, clientSecret: j.clientSecret || '' };
    } catch {
      // 없음
    }
  }
  return null;
}

/** id_token 의 내용(JWT 가운데 부분). Google 토큰 주소에서 TLS 로 직접 받은 값이라 서명 확인은 생략 */
export function decodeIdToken(idToken) {
  const part = String(idToken || '').split('.')[1];
  if (!part) return null;
  try {
    return JSON.parse(Buffer.from(part.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
  } catch {
    return null;
  }
}

const page = (title, text) => `<!doctype html><meta charset="utf-8"><title>CalendaRPG</title>
<body style="font-family:sans-serif;background:#2c2540;color:#f4f0ff;display:grid;place-items:center;height:100vh;margin:0">
<div style="text-align:center"><h1 style="color:#ffd447">${title}</h1><p>${text}</p></div></body>`;

/**
 * 결과: { ok: true, profile: { sub, email, name } } | { ok: false, error: 'not-configured' | 'cancelled' | 'failed', message? }
 */
export async function googleSignIn({ config, openExternal }) {
  if (!config || !config.clientId) return { ok: false, error: 'not-configured' };
  const verifier = b64url(crypto.randomBytes(32));
  const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
  const state = b64url(crypto.randomBytes(16));

  return new Promise((resolve) => {
    let finished = false;
    const server = http.createServer();
    const end = (result) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      setTimeout(() => server.close(), 200);
      resolve(result);
    };
    const timer = setTimeout(() => end({ ok: false, error: 'cancelled' }), TIMEOUT_MS);

    server.on('request', async (req, res) => {
      const url = new URL(req.url, 'http://127.0.0.1');
      if (url.pathname !== '/') { res.writeHead(404).end(); return; }
      const redirectUri = `http://127.0.0.1:${server.address().port}/`;
      const err = url.searchParams.get('error');
      if (err || url.searchParams.get('state') !== state || !url.searchParams.get('code')) {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(page('로그인 취소', '앱으로 돌아가 주세요. / You can close this tab.'));
        end({ ok: false, error: 'cancelled' });
        return;
      }
      try {
        const body = new URLSearchParams({
          code: url.searchParams.get('code'),
          client_id: config.clientId,
          code_verifier: verifier,
          redirect_uri: redirectUri,
          grant_type: 'authorization_code',
        });
        if (config.clientSecret) body.set('client_secret', config.clientSecret);
        const r = await fetch(TOKEN_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body });
        const j = await r.json();
        const claims = decodeIdToken(j.id_token);
        if (!r.ok || !claims || !claims.sub) throw new Error(j.error_description || j.error || `HTTP ${r.status}`);
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(page('로그인 완료!', 'CalendaRPG 로 돌아가 주세요. / Return to CalendaRPG.'));
        end({ ok: true, profile: { sub: String(claims.sub), email: claims.email || '', name: claims.name || claims.given_name || '' } });
      } catch (e) {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(page('로그인 실패', '앱에서 다시 시도해 주세요.'));
        end({ ok: false, error: 'failed', message: String((e && e.message) || e) });
      }
    });

    server.listen(0, '127.0.0.1', () => {
      const redirectUri = `http://127.0.0.1:${server.address().port}/`;
      const q = new URLSearchParams({
        client_id: config.clientId,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope: 'openid email profile',
        code_challenge: challenge,
        code_challenge_method: 'S256',
        state,
        prompt: 'select_account',
      });
      Promise.resolve(openExternal(`${AUTH_URL}?${q}`)).catch(() => end({ ok: false, error: 'failed', message: 'browser' }));
    });
    server.on('error', (e) => end({ ok: false, error: 'failed', message: String(e.message || e) }));
  });
}

/* ───────────── 카카오 로그인 (Windows 앱) ─────────────
 * 기본 브라우저로 카카오 로그인 → http://127.0.0.1:<포트>/ 로 돌아온다.
 * 카카오 개발자 콘솔에서 'REST API 키'를 만들고, Redirect URI 에 http://127.0.0.1:17171/ 를 등록한다.
 * 설정 위치: 환경 변수 CALENDARRPG_KAKAO_REST_KEY (+ 선택 CALENDARRPG_KAKAO_CLIENT_SECRET, CALENDARRPG_KAKAO_PORT)
 *           또는 사용자 데이터 폴더 · 앱 리소스 폴더의 kakao-oauth.json { "restKey": "...", "clientSecret": "...", "port": 17171 }
 */
const KAKAO_AUTH = 'https://kauth.kakao.com/oauth/authorize';
const KAKAO_TOKEN = 'https://kauth.kakao.com/oauth/token';
const KAKAO_ME = 'https://kapi.kakao.com/v2/user/me';

export function loadKakaoConfig({ userData, resources } = {}) {
  const env = process.env.CALENDARRPG_KAKAO_REST_KEY;
  if (env) {
    return { restKey: env, clientSecret: process.env.CALENDARRPG_KAKAO_CLIENT_SECRET || '', port: Number(process.env.CALENDARRPG_KAKAO_PORT) || 17171 };
  }
  for (const dir of [userData, resources]) {
    if (!dir) continue;
    try {
      const j = JSON.parse(fs.readFileSync(path.join(dir, 'kakao-oauth.json'), 'utf8'));
      if (j && typeof j.restKey === 'string' && j.restKey) return { restKey: j.restKey, clientSecret: j.clientSecret || '', port: Number(j.port) || 17171 };
    } catch {
      // 없음
    }
  }
  return null;
}

/** 결과: { ok: true, profile: { sub, email, name } } | { ok: false, error } */
export async function kakaoSignIn({ config, openExternal }) {
  if (!config || !config.restKey) return { ok: false, error: 'not-configured' };
  const state = b64url(crypto.randomBytes(16));
  const redirectUri = `http://127.0.0.1:${config.port}/`;
  return new Promise((resolve) => {
    let finished = false;
    const server = http.createServer();
    const end = (result) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      setTimeout(() => server.close(), 200);
      resolve(result);
    };
    const timer = setTimeout(() => end({ ok: false, error: 'cancelled' }), TIMEOUT_MS);
    server.on('request', async (req, res) => {
      const url = new URL(req.url, 'http://127.0.0.1');
      if (url.pathname !== '/') { res.writeHead(404).end(); return; }
      const html = (title, text) => res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(page(title, text));
      if (url.searchParams.get('error') || url.searchParams.get('state') !== state || !url.searchParams.get('code')) {
        html('로그인 취소', '앱으로 돌아가 주세요. / You can close this tab.');
        end({ ok: false, error: 'cancelled' });
        return;
      }
      try {
        const body = new URLSearchParams({ grant_type: 'authorization_code', client_id: config.restKey, redirect_uri: redirectUri, code: url.searchParams.get('code') });
        if (config.clientSecret) body.set('client_secret', config.clientSecret);
        const r = await fetch(KAKAO_TOKEN, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=utf-8' }, body });
        const tok = await r.json();
        if (!r.ok || !tok.access_token) throw new Error(tok.error_description || tok.error || `HTTP ${r.status}`);
        const me = await (await fetch(KAKAO_ME, { headers: { Authorization: `Bearer ${tok.access_token}` } })).json();
        if (!me || me.id === undefined) throw new Error('profile');
        const acc = me.kakao_account || {};
        html('로그인 완료!', 'CalendaRPG 로 돌아가 주세요. / Return to CalendaRPG.');
        end({ ok: true, profile: { sub: String(me.id), email: acc.email || '', name: (acc.profile && acc.profile.nickname) || (me.properties && me.properties.nickname) || '' } });
      } catch (e) {
        html('로그인 실패', '앱에서 다시 시도해 주세요.');
        end({ ok: false, error: 'failed', message: String((e && e.message) || e) });
      }
    });
    server.on('error', (e) => end({ ok: false, error: 'failed', message: String(e.message || e) }));
    server.listen(config.port, '127.0.0.1', () => {
      const q = new URLSearchParams({ client_id: config.restKey, redirect_uri: redirectUri, response_type: 'code', state });
      Promise.resolve(openExternal(`${KAKAO_AUTH}?${q}`)).catch(() => end({ ok: false, error: 'failed', message: 'browser' }));
    });
  });
}

/* ── 서버 계정(Supabase) 카카오 · Google: 기본 브라우저로 로그인 → 127.0.0.1:17171/auth-callback?code=... 로 돌아옴 ── */
export const CLOUD_CALLBACK_PORT = 17171;
export const CLOUD_CALLBACK = `http://127.0.0.1:${CLOUD_CALLBACK_PORT}/auth-callback`;
/** 열어도 되는 로그인 주소: https 이고 Supabase · 카카오 · Google 로그인 주소만 */
export function cloudAuthUrlAllowed(u) {
  let url;
  try { url = new URL(String(u)); } catch { return false; }
  if (url.protocol !== 'https:') return false;
  const h = url.hostname;
  return h.endsWith('.supabase.co') || h === 'kauth.kakao.com' || h === 'accounts.google.com';
}
/** 지금 기다리는 서버 로그인 (새로 누르면 이전 것은 바로 그만둔다) */
let activeCloud = null;
/** 로그인 페이지를 열고 돌아온 code 를 기다린다 → { ok, code } | { ok: false, error }
 *  이미 기다리는 중이면 그 시도는 { ok: false, error: 'superseded' } 로 끝내고 새로 연다 */
export async function cloudOAuth({ url, openExternal, port = CLOUD_CALLBACK_PORT, timeoutMs = TIMEOUT_MS }) {
  if (!cloudAuthUrlAllowed(url)) return { ok: false, error: 'failed', message: 'url' };
  if (activeCloud) await activeCloud.cancel();
  return new Promise((resolve) => {
    let finished = false;
    const server = http.createServer();
    const closed = new Promise((res) => server.on('close', res));
    const me = {};
    const end = (result, closeNow = false) => {
      if (finished) return closed;
      finished = true;
      clearTimeout(timer);
      if (activeCloud === me) activeCloud = null;
      if (server.listening) setTimeout(() => server.close(), closeNow ? 0 : 200);
      else server.close(() => {});
      resolve(result);
      return closed;
    };
    me.cancel = () => end({ ok: false, error: 'superseded' }, true);
    activeCloud = me;
    const timer = setTimeout(() => end({ ok: false, error: 'cancelled' }), timeoutMs);
    server.on('request', (req, res) => {
      const q = new URL(req.url, 'http://127.0.0.1');
      if (q.pathname !== '/auth-callback') { res.writeHead(404).end(); return; }
      const html = (title, text) => res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(page(title, text));
      const code = q.searchParams.get('code');
      if (!code) {
        html('로그인 취소', '앱으로 돌아가 주세요. / You can close this tab.');
        end({ ok: false, error: 'cancelled', message: q.searchParams.get('error_description') || '' });
        return;
      }
      html('로그인 완료!', 'CalendaRPG 로 돌아가 주세요. / Return to CalendaRPG.');
      end({ ok: true, code });
    });
    server.on('error', (e) => end({ ok: false, error: 'failed', message: String(e.message || e) }));
    server.listen(port, '127.0.0.1', () => {
      if (finished) return;
      Promise.resolve(openExternal(url)).catch(() => end({ ok: false, error: 'browser' }));
    });
  });
}
