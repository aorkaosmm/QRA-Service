// 렌더러에 노출하는 안전한 API (contextIsolation + sandbox).
const { contextBridge, ipcRenderer } = require('electron');

const subscribe = (channel) => (cb) => {
  const handler = (_event, payload) => cb(payload);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
};

// 점검 실행(--smoke-test)은 서버 없이 이 기기 계정으로 (cloud-config.js 가 본다)
if (process.argv.includes('--calendarpg-offline')) contextBridge.exposeInMainWorld('__CALENDARPG_CLOUD__', { off: true });

contextBridge.exposeInMainWorld('calendarRpg', {
  init: () => ipcRenderer.invoke('rpg:init'),
  // 서버 계정 카카오 · Google: 로그인 주소를 기본 브라우저로 열고 돌아온 code 를 받는다
  oauthOpen: (url) => ipcRenderer.invoke('rpg:oauth-open', url),
  oauthRedirect: 'http://127.0.0.1:17171/auth-callback',
  dispatch: (type, payload) => ipcRenderer.invoke('rpg:dispatch', { type, payload }),
  onState: subscribe('rpg:state'),
  onEvents: subscribe('rpg:events'),
  onLayout: subscribe('rpg:layout'),
  onHp: subscribe('rpg:hp'),
  reportHp: (hp) => ipcRenderer.send('rpg:hp', hp),
  getHp: () => ipcRenderer.invoke('rpg:get-hp'),
  battleReport: (report) => ipcRenderer.send('rpg:battle-report', report),
  // 위젯 던전 탭의 전투(터치 · 필살기 피해, 연습 전투) → 작업표시줄 필드
  reportFight: (fight) => ipcRenderer.send('rpg:fight', fight),
  onFight: subscribe('rpg:fight'),
  setIgnoreMouse: (ignore) => ipcRenderer.send('rpg:set-ignore-mouse', Boolean(ignore)),
  windowCmd: (cmd) => ipcRenderer.send('rpg:window', cmd),
  openWidget: () => ipcRenderer.send('rpg:open-widget'),
  // 관리자 편집기 창 (관리자 모드일 때만 열린다)
  openEditor: () => ipcRenderer.invoke('rpg:open-editor'),
  exportData: () => ipcRenderer.invoke('rpg:export'),
  importData: () => ipcRenderer.invoke('rpg:import'),
  openDataFolder: () => ipcRenderer.send('rpg:open-data-folder'),
  // 일정 링크 → 기본 브라우저 (열면 true)
  openUrl: (url) => ipcRenderer.invoke('rpg:open-url', String(url)),
  // 소셜 로그인 (기본 브라우저) → { ok, profile } | { ok:false, error }
  googleSignIn: () => ipcRenderer.invoke('rpg:google-sign-in'),
  kakaoSignIn: () => ipcRenderer.invoke('rpg:kakao-sign-in'),
});
