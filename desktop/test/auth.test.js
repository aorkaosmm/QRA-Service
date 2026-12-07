import test from 'node:test';
import assert from 'node:assert/strict';
import { createAuth, AUTH_KEY, AuthError } from '../src/renderer/shared/auth.js';
import { iconArt, coverArt, paddedIconArt } from '../src/shared/app-art.js';

function memStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), raw: m };
}
const code = async (p, c) => assert.rejects(p, (e) => e instanceof AuthError && e.code === c);

test('이메일 가입 → 로그아웃 → 로그인 (대소문자 무시), 비밀번호는 평문 저장 안 함', async () => {
  const st = memStorage();
  const a = createAuth({ storage: st });
  assert.equal(a.session(), null);
  const s = await a.signUpEmail('Hero@Test.dev', 'secret77');
  assert.equal(s.email, 'hero@test.dev');
  assert.equal(s.guest, false);
  assert.ok(!st.raw.get(AUTH_KEY).includes('secret77'));
  a.signOut();
  assert.equal(a.session(), null);
  await code(a.signInEmail('hero@test.dev', 'nope123'), 'wrong');
  await code(a.signInEmail('other@test.dev', 'secret77'), 'notFound');
  const back = await a.signInEmail('HERO@test.dev', 'secret77');
  assert.equal(back.uid, s.uid);
  // 새 인스턴스(앱 다시 켬)에서도 로그인 유지
  assert.equal(createAuth({ storage: st }).session().uid, s.uid);
});

test('가입 입력 확인: 이메일 형식 · 비밀번호 길이 · 중복 가입', async () => {
  const a = createAuth({ storage: memStorage() });
  await code(a.signUpEmail('not-an-email', 'secret77'), 'email');
  await code(a.signUpEmail('a@b.co', '123'), 'password');
  await a.signUpEmail('a@b.co', 'secret77');
  a.signOut();
  await code(a.signUpEmail('A@B.co', 'secret88'), 'exists');
});

test('게스트 → 이메일 · Google 연동하면 같은 계정, 다른 계정이 쓰는 건 막음', async () => {
  const a = createAuth({ storage: memStorage() });
  await a.signUpEmail('taken@x.io', 'secret77');
  a.signOut();
  const g = a.guest();
  assert.equal(g.guest, true);
  await code(a.linkEmail('taken@x.io', 'secret77'), 'taken');
  const linked = await a.linkEmail('me@x.io', 'secret99');
  assert.equal(linked.uid, g.uid);
  assert.equal(linked.guest, false);
  const both = a.linkGoogle({ sub: 'g-1', email: 'me@gmail.com', name: 'Me' });
  assert.equal(both.uid, g.uid);
  assert.equal(both.google.email, 'me@gmail.com');
  a.signOut();
  assert.equal(a.signInGoogle({ sub: 'g-1' }).uid, g.uid);
  a.signOut();
  assert.equal((await a.signInEmail('me@x.io', 'secret99')).uid, g.uid);
});

test('연동 안 한 게스트가 로그아웃하면 계정 목록에서 빠진다', () => {
  const st = memStorage();
  const a = createAuth({ storage: st });
  a.guest();
  a.signOut();
  assert.equal(JSON.parse(st.raw.get(AUTH_KEY)).users.length, 0);
  assert.equal(a.hasAccounts(), false);
});

test('Google 로그인: 처음이면 새 계정, 다시 오면 같은 계정', () => {
  const a = createAuth({ storage: memStorage() });
  const s1 = a.signInGoogle({ sub: 'abc', email: 'h@gmail.com', name: 'H' });
  assert.equal(s1.provider, 'google');
  a.signOut();
  assert.equal(a.signInGoogle({ sub: 'abc' }).uid, s1.uid);
});

test('아이콘 · 로그인 배경 그림: 크기와 투명하지 않은 픽셀', () => {
  const opaque = (img) => { let n = 0; for (let i = 3; i < img.data.length; i += 4) if (img.data[i]) n++; return n; };
  const icon = iconArt();
  assert.equal(icon.w, 32);
  assert.equal(opaque(icon), 32 * 32); // 배경까지 꽉 찬 아이콘
  const pad = paddedIconArt(48);
  assert.equal(opaque(pad), 48 * 48);
  const cover = coverArt(60, 104);
  assert.equal(cover.w, 60);
  assert.equal(cover.h, 104);
  assert.equal(opaque(cover), 60 * 104);
  assert.deepEqual(cover.scene, { x: 14, y: 22, size: 32 });
});
