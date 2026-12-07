// 로그인 계정 (이메일 가입 · 카카오 · Google · 게스트) — 이 기기 안에 저장한다.
// 서버가 생기면 같은 함수 이름으로 바꿔 끼우면 된다 (화면은 이 모듈만 쓴다).
// 비밀번호는 저장하지 않고 PBKDF2-SHA256(무작위 소금, 12만 번) 결과만 저장한다.

export const AUTH_KEY = 'calendar_rpg_auth';
const ITER = 120000;

export class AuthError extends Error {
  constructor(code) {
    super(code);
    this.code = code; // email | password | mismatch | exists | notFound | wrong | taken | crypto | noSession
  }
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const SOCIAL = ['kakao', 'google'];
const hasLogin = (u) => Boolean(u.email || SOCIAL.some((p) => u[p]));
const socialView = (x) => (x ? { email: x.email || '', name: x.name || '' } : null);

export const normEmail = (e) => String(e || '').trim().toLowerCase();
export const validEmail = (e) => EMAIL_RE.test(normEmail(e)) && normEmail(e).length <= 120;
export const validPassword = (p) => typeof p === 'string' && p.length >= 6 && p.length <= 128;

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

/**
 * storage: { getItem, setItem } (localStorage 모양), crypto: WebCrypto (getRandomValues + subtle)
 */
export function createAuth({ storage, crypto = globalThis.crypto, now = () => Date.now() } = {}) {
  function load() {
    try {
      const raw = storage && storage.getItem(AUTH_KEY);
      const d = raw ? JSON.parse(raw) : null;
      if (d && Array.isArray(d.users)) return d;
    } catch {
      // 깨진 값 → 새로
    }
    return { v: 1, users: [], current: null };
  }
  function save(d) {
    try { storage && storage.setItem(AUTH_KEY, JSON.stringify(d)); } catch { /* 저장소 사용 불가 */ }
  }
  const newUid = () => `u_${now().toString(36)}_${hex(crypto.getRandomValues(new Uint8Array(6)))}`;

  async function hashPw(password, saltHex) {
    if (!crypto || !crypto.subtle) throw new AuthError('crypto');
    const enc = new TextEncoder();
    const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
    const salt = new Uint8Array(saltHex.match(/../g).map((h) => parseInt(h, 16)));
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITER }, key, 256);
    return hex(bits);
  }
  async function makeSecret(email, password) {
    if (!validEmail(email)) throw new AuthError('email');
    if (!validPassword(password)) throw new AuthError('password');
    if (!crypto || !crypto.subtle) throw new AuthError('crypto');
    const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
    return { address: normEmail(email), salt, hash: await hashPw(password, salt), iter: ITER, at: now() };
  }

  /** 화면에 보여 줄 모양 (비밀번호 값은 빼고) */
  function view(u) {
    if (!u) return null;
    return {
      uid: u.uid,
      guest: !hasLogin(u),
      name: u.name || (u.email && u.email.address.split('@')[0]) || (u.kakao && u.kakao.name) || (u.google && u.google.name) || '',
      email: u.email ? u.email.address : null,
      kakao: socialView(u.kakao),
      google: socialView(u.google),
      provider: u.lastProvider || (u.email ? 'email' : SOCIAL.find((p) => u[p]) || 'guest'),
      createdAt: u.createdAt,
    };
  }
  function enter(d, u, provider) {
    u.lastProvider = provider;
    u.lastLoginAt = now();
    d.current = u.uid;
    save(d);
    return view(u);
  }
  const byEmail = (d, email) => d.users.find((u) => u.email && u.email.address === normEmail(email));
  const bySocial = (d, prov, sub) => d.users.find((u) => u[prov] && u[prov].sub === sub);
  const checkProv = (prov) => { if (!SOCIAL.includes(prov)) throw new AuthError('noSession'); };
  function currentUser(d) {
    const u = d.users.find((x) => x.uid === d.current);
    if (!u) throw new AuthError('noSession');
    return u;
  }

  return {
    session() {
      const d = load();
      return view(d.users.find((u) => u.uid === d.current));
    },
    hasAccounts: () => load().users.some(hasLogin),
    async signUpEmail(email, password) {
      const d = load();
      if (validEmail(email) && byEmail(d, email)) throw new AuthError('exists');
      const secret = await makeSecret(email, password);
      const u = { uid: newUid(), createdAt: now(), email: secret };
      d.users.push(u);
      return enter(d, u, 'email');
    },
    async signInEmail(email, password) {
      if (!validEmail(email)) throw new AuthError('email');
      const d = load();
      const u = byEmail(d, email);
      if (!u) throw new AuthError('notFound');
      if ((await hashPw(String(password || ''), u.email.salt)) !== u.email.hash) throw new AuthError('wrong');
      return enter(d, u, 'email');
    },
    /** 소셜(카카오 · Google) 프로필 { sub, email, name } 로 로그인 (없으면 새 계정) */
    signInSocial(prov, profile) {
      checkProv(prov);
      if (!profile || !profile.sub) throw new AuthError('noSession');
      const d = load();
      let u = bySocial(d, prov, String(profile.sub));
      if (!u) {
        u = { uid: newUid(), createdAt: now(), [prov]: { sub: String(profile.sub), email: profile.email || '', name: profile.name || '' } };
        d.users.push(u);
      }
      return enter(d, u, prov);
    },
    signInGoogle(profile) { return this.signInSocial('google', profile); },
    guest() {
      const d = load();
      const u = { uid: newUid(), createdAt: now() };
      d.users.push(u);
      return enter(d, u, 'guest');
    },
    /** 지금 계정(게스트 포함)에 이메일 로그인 붙이기 */
    async linkEmail(email, password) {
      const d = load();
      const u = currentUser(d);
      const other = validEmail(email) && byEmail(d, email);
      if (other && other.uid !== u.uid) throw new AuthError('taken');
      u.email = await makeSecret(email, password);
      return enter(d, u, 'email');
    },
    /** 지금 계정(게스트 포함)에 카카오 · Google 로그인 붙이기 */
    linkSocial(prov, profile) {
      checkProv(prov);
      if (!profile || !profile.sub) throw new AuthError('noSession');
      const d = load();
      const u = currentUser(d);
      const other = bySocial(d, prov, String(profile.sub));
      if (other && other.uid !== u.uid) throw new AuthError('taken');
      u[prov] = { sub: String(profile.sub), email: profile.email || '', name: profile.name || '' };
      return enter(d, u, prov);
    },
    linkGoogle(profile) { return this.linkSocial('google', profile); },
    signOut() {
      const d = load();
      // 연동 안 된 게스트는 다시 들어올 방법이 없으니 목록에서도 지운다 (모험 기록은 기기에 남는다)
      const u = d.users.find((x) => x.uid === d.current);
      if (u && !hasLogin(u)) d.users = d.users.filter((x) => x !== u);
      d.current = null;
      save(d);
    },
  };
}
