// 일정 링크(하이퍼링크): 사용자가 넣은 주소를 http(s) 주소로 다듬고, 화면에 보일 짧은 이름을 만든다.
// 엔진(저장할 때 검사)과 화면(누르면 사이트 열기)이 같이 쓴다. 웹 주소가 아닌 것(javascript: · file: 등)은 받지 않는다.

/** 링크 주소 최대 길이 */
export const URL_MAX = 500;

const SCHEME_RE = /^[a-z][a-z0-9+.-]*:/i;
// 'localhost:3000' 처럼 스킴 없이 포트가 붙은 주소는 스킴으로 오해하지 않게
const HOST_PORT_RE = /^[a-z0-9.-]+:\d+(\/|$)/i;

/**
 * 링크 다듬기: 앞뒤 공백 제거, 스킴이 없으면 https:// 를 붙인다 ('naver.com' → 'https://naver.com/').
 * @returns {string|null} 빈 값은 '', 웹 주소(http · https)가 아니면 null
 */
export function normalizeUrl(v) {
  let t = String(v ?? '').trim();
  if (!t) return '';
  if (/\s/.test(t)) return null;
  if (!SCHEME_RE.test(t) || HOST_PORT_RE.test(t)) t = `https://${t.replace(/^\/+/, '')}`;
  let u;
  try {
    u = new URL(t);
  } catch {
    return null;
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  const host = u.hostname;
  // 점이 있는 도메인 · IP 주소 · localhost 만 (예: 'hello' 한 단어는 주소가 아니다)
  if (!host || (!host.includes('.') && host !== 'localhost' && !host.startsWith('['))) return null;
  if (u.username || u.password) return null;
  const out = u.href;
  return out.length > URL_MAX ? null : out;
}

/** 열어도 되는 웹 주소인지 (http · https 로 시작하고 다듬어도 같은 주소) */
export function isWebUrl(v) {
  if (typeof v !== 'string' || !/^https?:\/\//i.test(v)) return false;
  return normalizeUrl(v) !== null;
}

/** 화면에 보일 짧은 이름: 'https://www.naver.com/abc' → 'naver.com' */
export function linkLabel(url) {
  try {
    const u = new URL(url);
    return u.hostname.replace(/^www\./, '') || url;
  } catch {
    return String(url || '');
  }
}
