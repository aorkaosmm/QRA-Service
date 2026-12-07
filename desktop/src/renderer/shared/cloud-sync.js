// 저장 데이터 서버 동기화 (로컬 우선): 게임은 기기에서 돌고, 바뀌면 곧바로(2초 모아서) 서버에 올린다.
// 바뀐 게 없으면 1분마다 서버를 확인해 다른 기기에서 올린 저장을 받는다.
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
 * onNewAccount({ local, fresh }) → 서버에 저장이 없는 새 계정에 처음 올리기 전에 (이 기기 기록을 가져올지 등)
 */
export function createSync({ cloud, api, getState, storage, chooseConflict, onNewAccount = null, debounceMs = 2000, pollMs = 60000, now = () => Date.now(), onStatus: report = () => {} }) {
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

  /** 1분마다: 안 올린 변경이 있으면 올리고, 없으면 서버가 앞섰는지 보고 받는다 */
  async function poll() {
    if (!uid || stopped || pushing || applying) return;
    const meta = loadMeta();
    if (meta.dirty) { await push(); return; }
    try {
      const rows = await cloud.rest(`/rest/v1/saves?select=version&user_id=eq.${encodeURIComponent(uid)}`);
      const v = Array.isArray(rows) && rows[0] ? Number(rows[0].version) : null;
      if (v === null) { await push(true); return; } // 서버에 아직 없음 (처음 올리기가 실패했던 경우)
      if (v === Number(meta.version)) { onStatus({ kind: 'same', version: v }); return; }
      const remote = await fetchRemote();
      if (!remote || stopped || pushing) return;
      if (loadMeta().dirty) await push(); // 확인하는 사이 바뀜: 올리면서 충돌 처리
      else await applyRemote(remote);
    } catch (e) {
      onStatus({ kind: 'offline', error: e });
    }
  }
  let pollTimer = null;
  const startPoll = () => {
    clearInterval(pollTimer);
    if (pollMs > 0) pollTimer = setInterval(() => { poll().catch(() => {}); }, pollMs);
  };

  /** 바뀌면 늦어도 debounceMs 안에 올린다 (계속 바뀌어도 밀리지 않게: 처음 바뀐 때부터 잰다) */
  function schedule() {
    if (timer) return;
    timer = setTimeout(async () => {
      timer = null;
      await push();
      if (uid && !stopped && loadMeta().dirty) schedule(); // 올리는 동안 또 바뀜
    }, debounceMs);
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
      startPoll();
      const meta = loadMeta();
      let remote;
      try {
        remote = await fetchRemote();
      } catch (e) {
        onStatus({ kind: 'offline', error: e });
        return 'offline';
      }
      if (!remote) {
        // 새 계정: 이 기기 기록을 가져갈지 먼저 정한다 (이 기기에서 이 계정으로 맞춘 적이 없을 때만)
        if (meta.version === undefined && onNewAccount) {
          const local = getState();
          applying = true;
          try { await onNewAccount({ local: saveSummary(local, now()), fresh: isFreshState(local) }); } finally { applying = false; }
        }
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
    flush: (force = false) => { clearTimeout(timer); timer = null; return push(force); },
    /** 지금 서버와 맞추기 (1분마다 저절로 부름) */
    poll,
    /** 설정 화면용: { kind, at(마지막으로 맞춘 시각), dirty } */
    status: () => ({ ...last, dirty: Boolean(uid && loadMeta().dirty) }),
    stop() {
      stopped = true;
      clearTimeout(timer);
      timer = null;
      clearInterval(pollTimer);
      uid = null;
    },
    dispose() {
      this.stop();
      if (typeof offState === 'function') offState();
    },
  };
}
