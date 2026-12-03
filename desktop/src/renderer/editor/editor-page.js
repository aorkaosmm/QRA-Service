// Windows: 따로 뜨는 관리자 편집기 창. 위젯 · 작업표시줄 필드와 같은 게임 엔진(메인 프로세스)에 붙는다.
import { resolveApi } from '../shared/api.js';
import { mountEditor } from './editor.js';

async function main() {
  const api = await resolveApi();
  const { state } = await api.init();
  document.documentElement.dataset.theme = state.settings.theme;
  mountEditor(document.getElementById('editor-root'), {
    api,
    state,
    standalone: true,
    onClose: () => window.close(),
  });
  window.__calendarRpgEditorReady = true;
}

main();
