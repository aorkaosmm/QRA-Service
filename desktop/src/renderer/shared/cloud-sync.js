// 저장 데이터 서버 동기화 (로컬 우선): 게임은 기기에서 돌고, 바뀐 저장을 몇 초 모았다가 서버에 올린다.
// 서버 저장에는 버전이 있다. 내가 마지막으로 맞춘 버전(base)과 서버 버전이 같을 때만 덮어쓰고,
// 다른 기기가 먼저 올렸으면(버전이 앞섬) — 이 기기에 안 올린 변경이 없으면 서버 것을 받고,
// 있으면 어느 쪽을 남길지 물어본다.
export const SYNC_KEY = 'calendar_rpg_cloud_sync';
const DEVICE_KEY = 'calendar_rpg_device_id';

/** 저장 요약 (충돌 창에 보여 줄 것) */
export function saveSummary(state, at = null) {
  if (!state || typeof state !== 'object') return null;
  const hero = state.hero || {};
  const st = state.stats || {};
  return {
    name: (state.profile && state.profile.name) || '',
    level: Number(hero.level || 1),
    gold: Number(hero.gold || 0),
    quests: Number(st.questsDone || 0),
    items: Array.isArray(state.inventory) ? state.inventory.length : 0,
    at,
  };
}

/** 처음 상태(레벨 1 · 완료한 임무 0)면 서버 것을 받아도 잃을 게 없다 */
export function isFreshState(state) {
  const s = saveSummary(state);
  return !s || (s.level <= 1 && s.quests === 0);
}

const hashOf = (str) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return `${str.length}:${(h >>> 0).toString(36)}`;
};

/**
 * cloud: createCloudAuth 결과, api: 게임 백엔드(dispatch · onState), getState: 지금 상태
 * chooseConflict({ local, remote }) → Promise<'local' | 'remote'>
 */
export function createSync({ cloud, api, getState, storage, chooseConflict, debounceMs = 8000, now = () => Date.now(), onStatus: report = () => {} }) {
  let uid = null;
  let last = { kind: 'idle', at: null };
  const onStatus = (st) => {
    if (st.kind !== 'pushing') last = { ...st, at: ['pushed', 'pulled', 'same'].includes(st.kind) ? now() : last.at };
    try { report(st); } catch { /* 무시 */ }
  };
  let timer = null;
  let pushing = null;
  let applying = false;
  let stopped = false;
  const deviceId = (() => {
    try {
      let d = storage.getItem(DEVICE_KEY);
      if (!d) { d = `d_${now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`; storage.setItem(DEVICE_KEY, d); }
      return d;
    } catch { return 'd_unknown'; }
  })();

  const loadMeta = () => {
    try { return (JSON.parse(storage.getItem(SYNC_KEY) || '{}') || {})[uid] || {}; } catch { return {}; }
  };
  const saveMeta = (m) => {
    try {
      const all = JSON.parse(storage.getItem(SYNC_KEY) || '{}') || {};
      all[uid] = { ...all[uid], ...m };
      storage.setItem(SYNC_KEY, JSON.stringify(all));
    } catch { /* 무시 */ }
  };

  async function fetchRemote() {
    const rows = await cloud.rest(`/rest/v1/saves?select=version,data,updated_at,device_id&user_id=eq.${encodeURIComponent(uid)}`);
    return Array.isArray(rows) && rows[0] ? rows[0] : null;
  }

  async function applyRemote(remote) {
    applying = true;
    try {
      const r = await api.dispatch('data/replace', { state: remote.data });
      if (!r || !r.ok) throw new Error((r && r.error) || 'replace failed');
    } finally {
      applying = false;
    }
    const str = JSON.stringify(getState());
    saveMeta({ version: remote.version, dirty: false, hash: hashOf(str) });
    onStatus({ kind: 'pulled', version: remote.version });
  }

  async function resolve(remote, depth = 0) {
    const local = getState();
    const choice = await chooseConflict({
      local: saveSummary(local, now()),
      remote: saveSummary(remote.data, remote.updated_at ? Date.parse(remote.updated_at) : null),
    });
    if (choice === 'remote') return applyRemote(remote);
    // 이 기기 것을 남김: 서버 버전 위에 덮어쓴다 (올리는 중 안에서 부르므로 잠금 없이 바로)
    saveMeta({ version: remote.version, dirty: true });
    return upload(true, depth + 1);
  }

  async function push(force = false) {
    if (!uid || stopped) return null;
    if (pushing) return pushing;
    pushing = upload(force, 0);
    try {
      return await pushing;
    } catch (e) {
      onStatus({ kind: 'error', error: e });
      return null;
    } finally {
      pushing = null;
    }
  }

  /** 실제로 올리기 (잠금은 push 가 건다). 충돌이 거듭되면 3번까지만 */
  async function upload(force, depth) {
    {
      if (depth > 3) throw new Error('conflict loop');
      const state = getState();
      const str = JSON.stringify(state);
      const meta = loadMeta();
      const hash = hashOf(str);
      if (!force && meta.hash === hash && !meta.dirty) return { ok: true, skipped: true };
      onStatus({ kind: 'pushing' });
      const r = await cloud.rest('/rest/v1/rpc/push_save', {
        method: 'POST',
        body: { p_data: state, p_base_version: Number(meta.version || 0), p_device: deviceId, p_client_updated_at: new Date(now()).toISOString() },
      });
      if (r && r.ok) {
        saveMeta({ version: r.version, dirty: false, hash });
        onStatus({ kind: 'pushed', version: r.version });
        return r;
      }
      if (r && r.conflict) {
        const remote = await fetchRemote();
        if (remote) return (await resolve(remote, depth)) || r;
        return r;
      }
      throw new Error('push failed');
    }
  }

  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(() => { push(); }, debounceMs);
  }

  const offState = api.onState(() => {
    if (!uid || applying || stopped) return;
    // 서버와 맞춘 그대로면(받아 온 직후 등) 올릴 것 없음
    let hash = null;
    try { hash = hashOf(JSON.stringify(getState())); } catch { hash = null; }
    if (hash && hash === loadMeta().hash) return;
    saveMeta({ dirty: true });
    schedule();
  });

  return {
    deviceId,
    /** 로그인 직후 · 앱을 켤 때: 서버와 맞추기 */
    async start(userId) {
      uid = userId;
      stopped = false;
      const meta = loadMeta();
      let remote;
      try {
        remote = await fetchRemote();
      } catch (e) {
        onStatus({ kind: 'offline', error: e });
        return 'offline';
      }
      if (!remote) {
        await push(true); // 서버에 처음: 이 기기 저장을 올린다
        return 'uploaded';
      }
      const local = getState();
      const localChanged = meta.version === undefined ? !isFreshState(local) : Boolean(meta.dirty);
      if (meta.version === remote.version) {
        if (localChanged) await push();
        else onStatus({ kind: 'same', version: remote.version });
        return 'same';
      }
      // 서버가 앞섬 (다른 기기에서 플레이)
      if (!localChanged) {
        await applyRemote(remote);
        return 'pulled';
      }
      await resolve(remote);
      return 'conflict';
    },
    /** 바로 올리기 (앱을 닫거나 뒤로 보낼 때) */
    flush: (force = false) => { clearTimeout(timer); return push(force); },
    /** 설정 화면용: { kind, at(마지막으로 맞춘 시각), dirty } */
    status: () => ({ ...last, dirty: Boolean(uid && loadMeta().dirty) }),
    stop() {
      stopped = true;
      clearTimeout(timer);
      uid = null;
    },
    dispose() {
      this.stop();
      if (typeof offState === 'function') offState();
    },
  };
}
