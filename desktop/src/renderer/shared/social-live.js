// 라이브 서버 소셜: 용사 카드(랭킹 · 찾기) · 길드 · 파티 · 친구 · 공용 스케쥴 · 채팅(실시간).
// 서버(Supabase)가 기준이고, 화면은 여기 모아 둔 값(live.data)을 그린다. 레이드 · 필드 보스에 필요한
// 파티원 카드는 엔진 저장에도 넣는다(social/sync).
import { combatPower, heroStats } from '../../core/progression.js';
import { SLOT_ORDER } from '../../core/constants.js';

const SERVER_TEXT = {
  'name taken': '이미 있는 길드 이름이에요.',
  'bad name': '길드 이름은 2~16자로 지어 주세요.',
  'guild full': '길드 인원이 가득 찼어요 (30명).',
  'not yet': '길드가 아직 이 단계 광고 수에 닿지 않았어요.',
  'watch more': '이번 주에 광고를 3번 이상 봐야 길드 상자를 받을 수 있어요.',
  'already claimed': '이번 주 이 상자는 이미 받았어요.',
  'bad tier': '없는 상자예요.',
  'party full': '파티가 가득 찼어요 (4명).',
  'already member': '이미 파티원이에요.',
  'no invite': '초대가 사라졌어요.',
  'party gone': '파티가 해산됐어요.',
  'not leader': '파티장 · 길드장만 할 수 있어요.',
  'too many friends': '친구는 30명까지예요.',
  'no request': '친구 요청이 사라졌어요.',
  'too fast': '조금 천천히 보내 주세요.',
  'no guild': '길드에 가입하면 쓸 수 있어요.',
  'no party': '파티를 맺으면 쓸 수 있어요.',
  'no player': '아직 서버에 없는 용사예요.',
  self: '나 자신이에요.',
  'too many blocks': '차단은 500명까지예요.',
  'too many reports': '오늘은 신고를 더 할 수 없어요. 내일 다시 해 주세요.',
  'own message': '내 메시지는 신고할 수 없어요.',
  'no message': '메시지가 사라졌어요.',
  blocked: '차단한 용사(또는 나를 차단한 용사)와는 할 수 없어요.',
};

/** 서버 오류 → 한국어 한 줄 */
export function liveErrorText(e) {
  if (e === 'offline' || (e && e.message === 'offline')) return '서버에 연결하지 못했어요. 인터넷을 확인해 주세요.';
  const raw = `${(e && e.message) || ''} ${JSON.stringify((e && e.body) || '')}`;
  for (const [k, v] of Object.entries(SERVER_TEXT)) if (raw.includes(k)) return v;
  if (/PGRST20[25]|42P01|42883|schema cache|does not exist/.test(raw) || (e && e.status === 404)) return '서버가 아직 준비 중이에요. 곧 열려요!';
  return '서버에서 처리하지 못했어요. 잠시 뒤 다시 해 주세요.';
}

/** 내 카드: 다른 용사에게 보이는 모습 (등급 · 무기 종류 · 장비 바탕) */
export function myCard(state) {
  const st = heroStats(state);
  const gear = {};
  const looks = {};
  for (const slot of SLOT_ORDER) {
    const it = st.gear[slot];
    gear[slot] = it ? it.rarity : null;
    if (it && it.base) looks[slot] = String(it.base);
  }
  gear.weaponType = st.gear.weapon ? st.gear.weapon.weaponType || 'sword' : null;
  gear.looks = looks;
  return {
    name: state.profile.name || '용사', level: st.level, cp: Math.round(combatPower(state)),
    job: st.job ? st.job.id : null, path: (state.job && state.job.path) || [], gear,
  };
}

/** 서버 줄(players) → 화면 · 엔진이 쓰는 카드 */
export function cardOf(row) {
  if (!row) return null;
  return {
    id: row.id, name: row.name, level: row.level, cp: Number(row.cp) || 0, job: row.job || null,
    jobPath: row.job_path || [], gear: row.gear || {}, guild: row.guild_id || null, party: row.party_id || null,
    seenAt: row.seen_at ? Date.parse(row.seen_at) : 0,
  };
}
const COLS = 'id,name,level,cp,job,job_path,gear,guild_id,party_id,seen_at';
const inList = (ids) => `(${ids.map((x) => `"${x}"`).join(',')})`;
/** 10분 안에 움직였으면 접속 중 */
export const isOnlineCard = (c, now = Date.now()) => Boolean(c && c.seenAt && now - c.seenAt < 10 * 60 * 1000);

/**
 * @param {{ cloud: object, ctx: object, config?: { url: string, anonKey: string }, WebSocketImpl?: any, now?: () => number }} deps
 */
export function createLive({ cloud, ctx, config = null, WebSocketImpl = typeof WebSocket !== 'undefined' ? WebSocket : null, now = () => Date.now() }) {
  const rest = (path, opts) => cloud.rest(path, opts);
  const rpc = (fn, body = {}) => rest(`/rest/v1/rpc/${fn}`, { method: 'POST', body });
  const uid = () => (ctx.session && ctx.session.uid) || null;
  const listeners = new Set();
  const chatListeners = new Set();
  const data = {
    ready: false, error: '', me: null, guild: null, guildMembers: [], party: null, partyMembers: [],
    invites: [], friends: [], requestsIn: [], requestsOut: [], shared: [], rank: null, blocked: [],
  };
  /** 내가 차단한 용사 (채팅 · 초대 · 친구 요청 · 공용 일정에서 숨김, 서버도 같은 규칙) */
  let blockedIds = new Set();
  const notBlocked = (id) => !blockedIds.has(id);
  let cardSig = '';
  let seenAt = 0;
  let sharedSig = null;
  let syncSig = '';
  let refreshing = null;
  let timers = [];
  let rt = null;
  let disposed = false;

  const emit = () => { data.rev = (data.rev || 0) + 1; for (const fn of listeners) { try { fn(data); } catch { /* 화면 오류는 무시 */ } } };

  async function pushCard(force = false) {
    if (!uid()) return;
    const c = myCard(ctx.state);
    const sig = JSON.stringify(c);
    if (!force && sig === cardSig) {
      if (now() - seenAt > 60000) { seenAt = now(); await rpc('player_seen').catch(() => {}); }
      return;
    }
    await rpc('player_upsert', { p_name: c.name, p_level: c.level, p_cp: c.cp, p_job: c.job, p_path: c.path, p_gear: c.gear });
    cardSig = sig;
    seenAt = now();
  }

  /** 내가 올린 공용 일정 → 서버 (바뀌었을 때만) */
  async function pushShared(force = false) {
    if (!uid()) return;
    const items = (ctx.state.social.shared || []).map((e) => ({ ...e }));
    const sig = JSON.stringify([items, ctx.state.social.guild]);
    if (!force && sig === sharedSig) return;
    await rpc('shared_replace', { p_items: items });
    sharedSig = sig;
  }

  async function players(ids) {
    if (!ids.length) return [];
    const rows = await rest(`/rest/v1/players?select=${COLS}&id=in.${encodeURIComponent(inList(ids))}`);
    return (rows || []).map(cardOf);
  }

  async function refreshNow() {
    const me = uid();
    if (!me) return data;
    await pushCard();
    const [meRow] = (await rest(`/rest/v1/players?select=${COLS}&id=eq.${me}`)) || [];
    data.me = cardOf(meRow);
    const gid = data.me && data.me.guild;
    const pid = data.me && data.me.party;
    const [guildRows, guildMembers, partyRows, partyMembers, invRows, frRows, sharedRows] = await Promise.all([
      gid ? rest(`/rest/v1/guilds?select=id,name,color,notice,leader,created_at&id=eq.${gid}`) : [],
      gid ? rest(`/rest/v1/players?select=${COLS}&guild_id=eq.${gid}&order=cp.desc&limit=40`) : [],
      pid ? rest(`/rest/v1/parties?select=id,leader&id=eq.${pid}`) : [],
      pid ? rest(`/rest/v1/players?select=${COLS}&party_id=eq.${pid}&order=cp.desc`) : [],
      rest(`/rest/v1/party_invites?select=id,party_id,from_id,to_id,created_at&order=created_at.desc&limit=30`),
      rest(`/rest/v1/friendships?select=a,b,status,created_at&limit=100`),
      rest(`/rest/v1/shared_events?select=owner,circle,data,updated_at&owner=neq.${me}&limit=600`),
    ]);
    data.guild = (guildRows && guildRows[0]) || null;
    data.guildMembers = (guildMembers || []).map(cardOf);
    data.party = (partyRows && partyRows[0]) || null;
    data.partyMembers = (partyMembers || []).map(cardOf);
    // 초대 · 친구: 이름 · 모습을 한 번에
    const invites = (invRows || []).filter((i) => i.to_id === me && now() - Date.parse(i.created_at) < 30 * 60 * 1000);
    // 차단 목록 (서버에 아직 없으면 빈 목록)
    const blocks = await rpc('my_blocks').catch(() => null);
    if (Array.isArray(blocks)) {
      data.blocked = blocks.map((b) => ({ id: b.id, name: b.name, job: b.job || null, at: b.created_at }));
      blockedIds = new Set(data.blocked.map((b) => b.id));
    }
    const fr = frRows || [];
    const other = (f) => (f.a === me ? f.b : f.a);
    const want = [...new Set([...invites.map((i) => i.from_id), ...fr.map(other), ...(sharedRows || []).map((r) => r.owner)])];
    const known = new Map([...data.guildMembers, ...data.partyMembers].map((c) => [c.id, c]));
    const fetched = await players(want.filter((id) => !known.has(id)));
    for (const c of fetched) known.set(c.id, c);
    data.invites = invites.filter((i) => notBlocked(i.from_id)).map((i) => ({ ...i, from: known.get(i.from_id) || null }));
    data.friends = fr.filter((f) => f.status === 'accepted').map((f) => known.get(other(f))).filter(Boolean);
    data.requestsIn = fr.filter((f) => f.status === 'pending' && f.b === me && notBlocked(f.a)).map((f) => known.get(f.a)).filter(Boolean);
    data.requestsOut = fr.filter((f) => f.status === 'pending' && f.a === me).map((f) => known.get(f.b)).filter(Boolean);
    data.shared = (sharedRows || []).filter((r) => notBlocked(r.owner)).map((r) => ({ ...r, by: known.get(r.owner) || null })).filter((r) => r.by);
    data.guildAd = gid ? await rpc('guild_ad_status').catch(() => null) : null;
    data.ready = true;
    data.error = '';
    // 엔진 저장: 파티원 · 친구 카드 (레이드 · 필드 보스가 쓴다)
    const party = data.partyMembers.filter((c) => c.id !== me);
    const cards = {};
    for (const c of [...party, ...data.friends]) cards[c.id] = c;
    const sync = { guild: gid || null, guildName: data.guild ? data.guild.name : '', party: party.map((c) => c.id), friends: data.friends.map((c) => c.id), cards };
    const sig = JSON.stringify(sync);
    if (sig !== syncSig) {
      syncSig = sig;
      await ctx.act('social/sync', sync);
    }
    await pushShared();
    emit();
    return data;
  }

  function refresh() {
    if (refreshing) return refreshing;
    refreshing = refreshNow()
      .catch((e) => { data.error = liveErrorText(e); emit(); return data; })
      .finally(() => { refreshing = null; });
    return refreshing;
  }

  /** 서버 동작 하나 → 끝나면 새로 받기 */
  async function run(fn, body) {
    try {
      const r = await rpc(fn, body);
      await refresh();
      return r;
    } catch (e) {
      throw new Error(liveErrorText(e));
    }
  }

  /* ── 채팅 (실시간 WebSocket, 안 되면 몇 초마다 새로 받기) ─────────────── */
  const chat = { last: 0 };

  function startRealtime() {
    if (!config || !WebSocketImpl || rt) return;
    let ws = null;
    let ref = 0;
    let beat = null;
    let backoff = 2000;
    let alive = true;
    const send = (topic, event, payload) => {
      if (!ws || ws.readyState !== 1) return;
      if (event === 'phx_join') ref = 0; // 참가 요청은 늘 ref 1 (응답을 알아보려고)
      ws.send(JSON.stringify({ topic, event, payload, ref: String(++ref), join_ref: topic === 'phoenix' ? undefined : '1' }));
    };
    const open = () => {
      if (!alive || disposed) return;
      const url = `${config.url.replace(/^http/, 'ws')}/realtime/v1/websocket?apikey=${encodeURIComponent(config.anonKey)}&vsn=1.0.0`;
      try { ws = new WebSocketImpl(url); } catch { schedule(); return; }
      ws.onopen = async () => {
        backoff = 2000;
        let token = null;
        try { token = await cloud.accessToken(); } catch { token = null; }
        send('realtime:crpg-chat', 'phx_join', {
          config: { broadcast: { self: false }, presence: { key: '' }, postgres_changes: [{ event: 'INSERT', schema: 'public', table: 'chat_messages' }] },
          access_token: token,
        });
        clearInterval(beat);
        beat = setInterval(async () => {
          send('phoenix', 'heartbeat', {});
          // 토큰이 바뀌면 알려 준다 (RLS 가 내 길드 · 파티 채팅만 보내도록)
          try { const t = await cloud.accessToken(); if (t && t !== token) { token = t; send('realtime:crpg-chat', 'access_token', { access_token: t }); } } catch { /* 다음에 */ }
        }, 25000);
      };
      ws.onmessage = (ev) => {
        let m = null;
        try { m = JSON.parse(ev.data); } catch { return; }
        if (!m || m.topic !== 'realtime:crpg-chat') return;
        // 채널 참가가 확인돼야 '연결됨' (그전까지 · 오류면 몇 초마다 새로 받기가 대신한다)
        if (m.event === 'phx_reply' && m.ref === '1' && rt) rt.connected = Boolean(m.payload && m.payload.status === 'ok');
        else if ((m.event === 'phx_error' || m.event === 'phx_close' || (m.event === 'system' && m.payload && m.payload.status === 'error')) && rt) rt.connected = false;
        else if (m.event === 'postgres_changes' && m.payload && m.payload.data && m.payload.data.record) deliver([m.payload.data.record]);
      };
      const mine = ws;
      ws.onclose = () => {
        if (ws !== mine) return; // 예전 연결
        if (rt) rt.connected = false;
        clearInterval(beat);
        schedule();
      };
      ws.onerror = () => { try { ws.close(); } catch { /* 이미 닫힘 */ } };
    };
    const schedule = () => {
      if (!alive || disposed) return;
      setTimeout(open, backoff);
      backoff = Math.min(30000, backoff * 2);
    };
    rt = { connected: false, close() { alive = false; clearInterval(beat); try { if (ws) ws.close(); } catch { /* 무시 */ } } };
    open();
  }

  function deliver(rows) {
    const all = rows.filter((r) => r && r.id > chat.last).sort((a, b) => a.id - b.id);
    if (!all.length) return;
    chat.last = Math.max(chat.last, ...all.map((r) => r.id));
    const fresh = all.filter((r) => notBlocked(r.user_id));
    if (!fresh.length) return;
    for (const fn of chatListeners) { try { fn(fresh); } catch { /* 무시 */ } }
  }

  /** 실시간이 안 될 때: 새 채팅 받아 오기 */
  async function pollChat() {
    if (!uid() || (rt && rt.connected)) return;
    const rows = await rest(`/rest/v1/chat_messages?select=id,channel,scope,user_id,name,job,text,created_at&id=gt.${chat.last}&order=id.asc&limit=100`).catch(() => null);
    if (rows) deliver(rows);
  }

  return {
    data,
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    onChat(fn) { chatListeners.add(fn); return () => chatListeners.delete(fn); },
    refresh,
    pushCard,
    pushShared,
    get realtime() { return Boolean(rt && rt.connected); },

    start() {
      disposed = false;
      refresh();
      startRealtime();
      // 30초마다 초대 · 친구 요청 · 모임원 새로, 5초마다 (실시간이 끊겼을 때만) 채팅
      timers.push(setInterval(() => { if (typeof document === 'undefined' || !document.hidden) refresh(); }, 30000));
      timers.push(setInterval(() => pollChat(), 5000));
      // 내가 올린 공용 일정이 바뀌면 곧바로 서버로 (바뀐 게 없으면 보내지 않음)
      timers.push(setInterval(() => { if (data.ready) pushShared().catch(() => {}); }, 5000));
    },
    stop() {
      disposed = true;
      for (const t of timers) clearInterval(t);
      timers = [];
      if (rt) rt.close();
      rt = null;
    },

    /* 채팅 */
    async chatHistory(channel) {
      const rows = await rest(`/rest/v1/chat_messages?select=id,channel,scope,user_id,name,job,text,created_at&channel=eq.${channel}&order=id.desc&limit=50`);
      const list = (rows || []).reverse();
      if (list.length) chat.last = Math.max(chat.last, list[list.length - 1].id);
      return list.filter((r) => notBlocked(r.user_id));
    },
    async chatSend(channel, text) {
      try {
        await pushCard();
        return await rpc('chat_send', { p_channel: channel, p_text: text });
      } catch (e) {
        throw new Error(liveErrorText(e));
      }
    },

    /* 랭킹 · 찾기 */
    async ranking(limit = 50) {
      await pushCard().catch(() => {});
      const [rows, rank] = await Promise.all([
        rest(`/rest/v1/players?select=${COLS}&order=cp.desc&limit=${limit}`),
        rpc('my_rank'),
      ]);
      data.rank = rank;
      return { top: (rows || []).map(cardOf), me: rank };
    },
    async search(q) {
      const term = String(q || '').trim().replace(/[%*,()"]/g, '');
      if (!term) return [];
      const rows = await rest(`/rest/v1/players?select=${COLS}&name=ilike.*${encodeURIComponent(term)}*&order=seen_at.desc&limit=15`);
      return (rows || []).map(cardOf).filter((c) => c.id !== uid());
    },
    async online(limit = 20) {
      const since = new Date(now() - 10 * 60 * 1000).toISOString();
      const rows = await rest(`/rest/v1/players?select=${COLS}&seen_at=gt.${encodeURIComponent(since)}&order=seen_at.desc&limit=${limit + 1}`);
      return (rows || []).map(cardOf).filter((c) => c.id !== uid()).slice(0, limit);
    },
    async guilds(q = '') {
      const term = String(q || '').trim().replace(/[%*,()"]/g, '');
      const rows = await rest(`/rest/v1/guilds?select=id,name,color,notice,leader,created_at${term ? `&name=ilike.*${encodeURIComponent(term)}*` : ''}&order=created_at.desc&limit=30`);
      const list = rows || [];
      const ids = list.map((g) => g.id);
      const counts = {};
      if (ids.length) {
        const members = await rest(`/rest/v1/players?select=guild_id&guild_id=in.${encodeURIComponent(inList(ids))}`);
        for (const m of members || []) counts[m.guild_id] = (counts[m.guild_id] || 0) + 1;
      }
      return list.map((g) => ({ ...g, members: counts[g.id] || 0 }));
    },

    /* 길드 · 파티 · 친구 */
    guildCreate: (name, color) => run('guild_create', { p_name: name, p_color: color }),
    guildJoin: (id) => run('guild_join', { p_id: id }),
    guildLeave: () => run('guild_leave'),
    guildNotice: (text) => run('guild_notice', { p_text: text }),
    /* 길드 주간 광고 상자 */
    async guildAd() {
      if (!data.me || !data.me.guild) return null;
      const r = await rpc('guild_ad_status').catch(() => null);
      data.guildAd = r || null;
      return data.guildAd;
    },
    async guildAdAdd() {
      if (!data.me || !data.me.guild) return null;
      const r = await rpc('guild_ad_add').catch(() => null);
      if (r) { data.guildAd = r; emit(); }
      return r;
    },
    async guildAdClaim(tier) {
      try {
        const r = await rpc('guild_ad_claim', { p_tier: tier });
        await this.guildAd();
        emit();
        return r;
      } catch (e) {
        throw new Error(liveErrorText(e));
      }
    },
    partyInvite: (id) => run('party_invite', { p_to: id }),
    partyAccept: (inviteId) => run('party_accept', { p_invite: inviteId }),
    partyDecline: (inviteId) => run('party_decline', { p_invite: inviteId }),
    partyLeave: () => run('party_leave'),
    partyKick: (id) => run('party_kick', { p_user: id }),
    friendRequest: (id) => run('friend_request', { p_to: id }),
    friendAccept: (id) => run('friend_accept', { p_from: id }),
    friendRemove: (id) => run('friend_remove', { p_other: id }),

    /* 신고 · 차단 (Google Play 사용자 제작 콘텐츠 정책) */
    isBlocked: (id) => blockedIds.has(id),
    async block(id) {
      const r = await run('block_user', { p_target: id });
      blockedIds.add(id);
      return r;
    },
    async unblock(id) {
      const r = await run('unblock_user', { p_target: id });
      blockedIds.delete(id);
      data.blocked = data.blocked.filter((b) => b.id !== id);
      return r;
    },
    /** @returns {Promise<number>} 이 메시지를 신고한 사람 수 (3명이면 모두에게 숨김) */
    async chatReport(messageId, reason, memo = '') {
      try {
        return await rpc('chat_report', { p_message: messageId, p_reason: reason, p_memo: memo || null });
      } catch (e) {
        throw new Error(liveErrorText(e));
      }
    },
  };
}
