// 서버(Supabase) 계정 · 저장 동기화: 가짜 서버(fetch)로 클라이언트 규칙을 확인한다
import test from 'node:test';
import assert from 'node:assert/strict';
import { createCloudAuth, mapAuthError, userView } from '../src/renderer/shared/cloud.js';
import { createSync, isFreshState } from '../src/renderer/shared/cloud-sync.js';

const mem = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
};

/** 아주 작은 가짜 Supabase: 익명 가입 · 사용자 · 저장(버전) · push_save */
function fakeServer() {
  const users = new Map();
  const saves = new Map();
  let n = 0;
  const reply = (status, body) => ({ ok: status < 400, status, text: async () => JSON.stringify(body) });
  const who = (opts) => {
    const tok = ((opts.headers && opts.headers.Authorization) || '').replace('Bearer ', '');
    return users.get(tok) || null;
  };
  const fetchImpl = async (url, opts = {}) => {
    const u = new URL(url);
    const body = opts.body ? JSON.parse(opts.body) : null;
    if (u.pathname === '/auth/v1/signup') {
      const id = `u${++n}`;
      const user = { id, is_anonymous: !body.email, email: body.email || '', identities: body.email ? [{ provider: 'email' }] : [], created_at: new Date().toISOString() };
      users.set(`tok-${id}`, user);
      return reply(200, { access_token: `tok-${id}`, refresh_token: `r-${id}`, expires_in: 3600, user });
    }
    if (u.pathname === '/auth/v1/settings') return reply(200, { external: { anonymous_users: true, email: true, kakao: false, google: true } });
    if (u.pathname === '/auth/v1/user') {
      const me = who(opts);
      return me ? reply(200, me) : reply(401, { error_code: 'bad_jwt' });
    }
    if (u.pathname === '/rest/v1/saves') {
      const me = who(opts);
      const id = u.searchParams.get('user_id').replace('eq.', '');
      const row = saves.get(id);
      if (!(me && me.id === id && row)) return reply(200, []);
      return reply(200, [u.searchParams.get('select') === 'version' ? { version: row.version } : row]);
    }
    if (u.pathname === '/rest/v1/rpc/push_save') {
      const me = who(opts);
      const row = saves.get(me.id);
      if (!row) {
        saves.set(me.id, { version: 1, data: body.p_data, updated_at: new Date().toISOString(), device_id: body.p_device });
        return reply(200, { ok: true, version: 1 });
      }
      if (row.version !== body.p_base_version) return reply(200, { ok: false, conflict: true, version: row.version });
      Object.assign(row, { version: row.version + 1, data: body.p_data, device_id: body.p_device });
      return reply(200, { ok: true, version: row.version });
    }
    return reply(404, {});
  };
  return { fetchImpl, saves };
}

const st = (level, quests) => ({ profile: { name: '용사' }, hero: { level, gold: 0 }, stats: { questsDone: quests }, inventory: [] });
const fakeApi = (box) => ({ onState: () => () => {}, dispatch: async (_t, p) => { box.s = p.state; return { ok: true }; } });

test('서버 오류 코드 → 화면 안내 코드', () => {
  assert.equal(mapAuthError(422, { error_code: 'email_provider_disabled' }), 'serverSetup');
  assert.equal(mapAuthError(400, { error_code: 'invalid_credentials' }), 'wrong');
  assert.equal(mapAuthError(422, { error_code: 'user_already_exists' }), 'exists');
  assert.equal(mapAuthError(429, {}), 'rate');
  assert.equal(userView({ id: 'a', is_anonymous: true, identities: [] }).guest, true);
  assert.equal(userView({ id: 'a', email: 'x@y.z', identities: [{ provider: 'email' }] }).email, 'x@y.z');
});

test('게스트 가입 → 세션이 기기에 남아 다시 켜도 그대로', async () => {
  const srv = fakeServer();
  const storage = mem();
  const a = createCloudAuth({ url: 'https://x.supabase.co', anonKey: 'k', storage, fetchImpl: srv.fetchImpl });
  const s = await a.guest();
  assert.equal(s.guest, true);
  const again = createCloudAuth({ url: 'https://x.supabase.co', anonKey: 'k', storage, fetchImpl: srv.fetchImpl });
  assert.equal((await again.restore()).uid, s.uid);
});

test('저장 동기화: 처음 올림 → 새 기기는 받음 → 충돌에서 이 기기 선택하면 덮어씀(멈추지 않음)', async () => {
  const srv = fakeServer();
  const auth = createCloudAuth({ url: 'https://x.supabase.co', anonKey: 'k', storage: mem(), fetchImpl: srv.fetchImpl });
  const me = await auth.guest();
  const d1 = { s: st(5, 3) };
  const s1 = createSync({ cloud: auth, api: fakeApi(d1), getState: () => d1.s, storage: mem(), chooseConflict: async () => 'local' });
  assert.equal(await s1.start(me.uid), 'uploaded');
  const d2 = { s: st(1, 0) };
  assert.equal(isFreshState(d2.s), true);
  const s2 = createSync({ cloud: auth, api: fakeApi(d2), getState: () => d2.s, storage: mem(), chooseConflict: async () => 'remote' });
  assert.equal(await s2.start(me.uid), 'pulled');
  assert.equal(d2.s.hero.level, 5);
  d2.s = st(7, 9);
  await s2.flush(true);
  d1.s = st(6, 4);
  const r = await Promise.race([s1.flush(true), new Promise((res) => setTimeout(() => res('timeout'), 2000))]);
  assert.notEqual(r, 'timeout', '충돌 처리 중 멈춤');
  const row = srv.saves.get(me.uid);
  assert.equal(row.version, 3);
  assert.equal(row.data.hero.level, 6);
  s1.dispose();
  s2.dispose();
});

test('소셜 로그인: 서버에서 켠 것만 진행', async () => {
  const srv = fakeServer();
  const a = createCloudAuth({ url: 'https://x.supabase.co', anonKey: 'k', storage: mem(), fetchImpl: srv.fetchImpl });
  assert.equal(await a.providerEnabled('kakao'), false);
  assert.equal(await a.providerEnabled('google'), true);
  const url = await a.oauthUrl('kakao', 'http://127.0.0.1:17171/auth-callback');
  const q = new URL(url).searchParams;
  assert.equal(q.get('provider'), 'kakao');
  assert.equal(q.get('code_challenge_method'), 's256');
  assert.equal(q.get('scopes'), 'profile_nickname profile_image');
  assert.ok(a.pendingOAuth().verifier);
});

test('Windows 서버 로그인: 허용된 로그인 주소만 열고, 돌아온 code 를 받는다', async () => {
  const { cloudOAuth, cloudAuthUrlAllowed } = await import('../src/main/social-auth.js');
  assert.equal(cloudAuthUrlAllowed('https://abc.supabase.co/auth/v1/authorize?x=1'), true);
  assert.equal(cloudAuthUrlAllowed('https://kauth.kakao.com/oauth/authorize'), true);
  assert.equal(cloudAuthUrlAllowed('http://abc.supabase.co/'), false);
  assert.equal(cloudAuthUrlAllowed('https://evil.example.com/'), false);
  assert.equal(cloudAuthUrlAllowed('file:///c:/x'), false);
  const port = 17000 + Math.floor(Math.random() * 500);
  const r = await cloudOAuth({
    url: 'https://abc.supabase.co/auth/v1/authorize',
    port,
    openExternal: async () => { await fetch(`http://127.0.0.1:${port}/auth-callback?code=abc123`); },
  });
  assert.deepEqual(r, { ok: true, code: 'abc123' });
  const bad = await cloudOAuth({ url: 'https://evil.example.com/', openExternal: async () => {} });
  assert.equal(bad.ok, false);
});

test('Windows 서버 로그인: 기다리는 중에 다시 누르면 이전 시도는 끝나고 새로 연다 (버튼이 잠기지 않음)', async () => {
  const { cloudOAuth } = await import('../src/main/social-auth.js');
  const port = 17600 + Math.floor(Math.random() * 300);
  const first = cloudOAuth({ url: 'https://abc.supabase.co/auth/v1/authorize?p=kakao', port, openExternal: async () => {} });
  await new Promise((r) => setTimeout(r, 50));
  const second = cloudOAuth({
    url: 'https://abc.supabase.co/auth/v1/authorize?p=google',
    port,
    openExternal: async () => { await fetch(`http://127.0.0.1:${port}/auth-callback?code=g1`); },
  });
  assert.deepEqual(await first, { ok: false, error: 'superseded' });
  assert.deepEqual(await second, { ok: true, code: 'g1' });
});

test('새 계정: 처음 올리기 전에 이 기기 기록을 가져올지 묻고, 1분마다 다른 기기 저장을 받는다', async () => {
  const srv = fakeServer();
  const auth = createCloudAuth({ url: 'https://x.supabase.co', anonKey: 'k', storage: mem(), fetchImpl: srv.fetchImpl });
  const me = await auth.guest();
  const d1 = { s: st(9, 5) };
  const asked = [];
  const s1 = createSync({
    cloud: auth, api: fakeApi(d1), getState: () => d1.s, storage: mem(), chooseConflict: async () => 'local', pollMs: 0,
    onNewAccount: async (x) => { asked.push(x); d1.s = st(1, 0); }, // 새로 시작을 고름
  });
  assert.equal(await s1.start(me.uid), 'uploaded');
  assert.equal(asked.length, 1);
  assert.equal(asked[0].fresh, false);
  assert.equal(asked[0].local.level, 9);
  assert.equal(srv.saves.get(me.uid).data.hero.level, 1);
  // 다른 기기가 올림 → 이 기기는 바뀐 게 없으니 확인(poll) 때 받는다
  const d2 = { s: st(1, 0) };
  const s2 = createSync({ cloud: auth, api: fakeApi(d2), getState: () => d2.s, storage: mem(), chooseConflict: async () => 'remote', pollMs: 0 });
  await s2.start(me.uid);
  d2.s = st(4, 2);
  await s2.flush(true);
  await s1.poll();
  assert.equal(d1.s.hero.level, 4);
  assert.equal(s1.status().kind, 'pulled');
  await s1.poll();
  assert.equal(s1.status().kind, 'same');
  s1.dispose();
  s2.dispose();
});

test('안드로이드 카카오 SDK: ID 토큰 + nonce(원래 값)로 서버 로그인, 게스트면 연동', async () => {
  const { createHash } = await import('node:crypto');
  const calls = [];
  const user = { id: 'k1', is_anonymous: false, identities: [{ provider: 'kakao', identity_data: { name: '카카오용사' } }], app_metadata: { provider: 'kakao' } };
  const fetchImpl = async (url, opts = {}) => {
    const u = new URL(url);
    calls.push({ path: u.pathname + u.search, body: opts.body ? JSON.parse(opts.body) : null, auth: opts.headers && opts.headers.Authorization });
    const ok = (b) => ({ ok: true, status: 200, text: async () => JSON.stringify(b) });
    if (u.pathname === '/auth/v1/signup') return ok({ access_token: 'g', refresh_token: 'rg', expires_in: 3600, user: { id: 'g1', is_anonymous: true, identities: [] } });
    if (u.pathname === '/auth/v1/token') return ok({ access_token: 't', refresh_token: 'r', expires_in: 3600, user });
    if (u.pathname === '/auth/v1/user') return ok(user);
    return { ok: false, status: 404, text: async () => '{}' };
  };
  const a = createCloudAuth({ url: 'https://x.supabase.co', anonKey: 'k', storage: mem(), fetchImpl });
  const n = await a.makeNonce();
  assert.equal(n.hashed, createHash('sha256').update(n.nonce).digest('hex')); // 카카오에는 해시, 서버에는 원래 값
  const s = await a.signInIdToken('kakao', { idToken: 'id.tok', accessToken: 'at', nonce: n.nonce });
  const tok = calls.find((c) => c.path === '/auth/v1/token?grant_type=id_token');
  assert.deepEqual(tok.body, { provider: 'kakao', id_token: 'id.tok', access_token: 'at', nonce: n.nonce });
  assert.equal(s.provider, 'kakao');
  // 게스트 → 카카오 연동: 지금 토큰을 붙여 link_identity
  await a.signOut();
  await a.guest();
  calls.length = 0;
  await a.signInIdToken('kakao', { idToken: 'id2' }, { link: true });
  const link = calls.find((c) => c.path.startsWith('/auth/v1/token'));
  assert.equal(link.body.link_identity, true);
  assert.equal(link.auth, 'Bearer g');
});
