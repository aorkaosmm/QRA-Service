import test from 'node:test';
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const { cloudOAuth } = await import('../src/renderer/widget/login.js');

/** 카카오톡 로그인 결과(native)와 서버 반응(reject)을 정해 두고, 로그인 창이 몇 번 떴는지 센다 */
function setup({ native, reject = null }) {
  const n = { native: 0, browser: 0, why: [] };
  const api = {
    oauthRedirect: 'com.calendarpg.app://auth-callback',
    nativeLogin: async () => { n.native += 1; return native; },
    oauthOpen: async () => { n.browser += 1; return { ok: true, code: 'c' }; },
  };
  const auth = {
    providerEnabled: async () => true, makeNonce: async () => ({ nonce: 'n', hashed: 'h' }),
    signInIdToken: async () => { if (reject) throw Object.assign(new Error('x'), { code: reject }); return { uid: 'native' }; },
    oauthUrl: async () => 'https://x', finishOAuth: async () => ({ uid: 'browser' }),
  };
  return { n, go: () => cloudOAuth(api, auth, 'kakao', { onFallback: (w) => n.why.push(w) }) };
}

test('카카오톡 로그인이 되면 브라우저를 열지 않는다', async () => {
  store.clear();
  const s = setup({ native: { idToken: 't' } });
  assert.equal((await s.go()).uid, 'native');
  assert.deepEqual([s.n.native, s.n.browser, s.n.why.length], [1, 0, 0]);
});
test('키 해시 · 서버 설정 문제면 이유를 알리고, 다음부터는 바로 브라우저 한 번만', async () => {
  for (const [o, why] of [[{ native: { error: 'config' } }, 'K1'], [{ native: { idToken: 't' }, reject: 'server' }, 'K2']]) {
    store.clear();
    const s = setup(o);
    assert.equal((await s.go()).uid, 'browser');
    assert.deepEqual(s.n.why, [why]);
    assert.equal((await s.go()).uid, 'browser');
    assert.deepEqual([s.n.native, s.n.browser], [1, 2], '두 번째는 카카오톡을 거치지 않는다');
  }
});
test('앱 키가 없는 빌드(unavailable)와 직접 취소는 기억하지 않는다', async () => {
  store.clear();
  const a = setup({ native: { error: 'unavailable' } });
  await a.go();
  assert.equal(a.n.why.length + store.size, 0);
  const b = setup({ native: { error: 'cancelled' } });
  await assert.rejects(b.go());
  assert.equal(b.n.browser + store.size, 0);
});
