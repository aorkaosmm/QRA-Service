// 서버(Supabase) 연결 설정. 비어 있으면 서버 없이 '이 기기 계정'으로 동작한다.
// url · anonKey 는 공개 값(앱에 넣어도 되는 키)이다. 비밀 키(service_role · 소셜 Secret)는 절대 넣지 않는다.
// 테스트에서는 window.__CALENDARPG_CLOUD__ = { url, anonKey } 로 덮어쓸 수 있다.
export const CLOUD_CONFIG = {
  url: 'https://uotxiqtdyxnaeohjlrge.supabase.co',
  anonKey: 'sb_publishable_Z2bgKc7DJJ_cWvqkL89Tzg_e-K39agF',
};

export function cloudConfig() {
  let o = null;
  try { o = typeof window !== 'undefined' ? window.__CALENDARPG_CLOUD__ : null; } catch { o = null; }
  if (o && o.off) return null; // 점검 실행 · 테스트: 서버 끔
  const c = o && o.url ? o : CLOUD_CONFIG;
  return c && c.url && c.anonKey ? { url: c.url, anonKey: c.anonKey } : null;
}
