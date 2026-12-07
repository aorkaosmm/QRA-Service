import test from 'node:test';
import assert from 'node:assert/strict';
import { createAuth, AUTH_KEY, AuthError } from '../src/renderer/shared/auth.js';
import fs from 'node:fs';
import { decodePNG } from '../scripts/png.mjs';
import { loadIconSource, pixelArt, iconAt } from '../scripts/brand.mjs';
import { LOGIN_SCENE_SVG } from '../src/renderer/widget/login-scene.js';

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

test('카카오 로그인 · 연동 (Google 과 같은 규칙)', async () => {
  const a = createAuth({ storage: memStorage() });
  const k = a.signInSocial('kakao', { sub: 1234, name: '용사' });
  assert.equal(k.provider, 'kakao');
  assert.equal(k.kakao.name, '용사');
  assert.equal(k.guest, false);
  a.signOut();
  assert.equal(a.signInSocial('kakao', { sub: '1234' }).uid, k.uid);
  a.signOut();
  const g = a.guest();
  assert.throws(() => a.linkSocial('kakao', { sub: '1234' }), (e) => e.code === 'taken');
  assert.equal(a.linkSocial('kakao', { sub: '999', email: 'k@kakao.com' }).uid, g.uid);
  assert.throws(() => a.signInSocial('naver', { sub: 'x' }), (e) => e.code === 'noSession');
});

test('앱 아이콘 원본(64×64 도트) · 로그인 장면', () => {
  const src = loadIconSource();
  assert.equal(src.w, 1024);
  assert.equal(src.h, 1024);
  const art = pixelArt(src);
  assert.equal(art.w, 64);
  // 64 배수 크기는 도트 그대로 확대 (16칸마다 같은 색)
  const big = iconAt(256, { src, art });
  assert.deepEqual([...big.data.subarray(0, 4)], [...big.data.subarray(12, 16)]);
  // 만든 아이콘 파일이 원본에서 나왔는지 (256 아이콘의 가운데 점 = 원본 가운데 칸)
  const built = decodePNG(fs.readFileSync(new URL('../build/icon.png', import.meta.url)));
  assert.equal(built.w, 256);
  const mid = (img) => { const i = ((img.h >> 1) * img.w + (img.w >> 1)) * 4; return [...img.data.subarray(i, i + 3)]; };
  assert.deepEqual(mid(built), mid(art));
  assert.ok(LOGIN_SCENE_SVG.startsWith('<svg class="login-scene-svg"'));
  assert.ok(LOGIN_SCENE_SVG.includes('lg-curl0') && LOGIN_SCENE_SVG.includes('lg-beam'));
  assert.ok(!/<script/i.test(LOGIN_SCENE_SVG));
});
