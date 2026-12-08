// 라이브 서버 소셜 클라이언트: 서버 줄 → 화면 값 · 엔진 저장(social/sync), 오류 문장, 실시간 채팅(가짜 WebSocket)
import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialState, applyAction, partyMembers } from '../src/core/engine.js';
import { createLive, liveErrorText, myCard, cardOf } from '../src/renderer/shared/social-live.js';

const ME = '11111111-1111-4111-8111-111111111111';
const BOB = '22222222-2222-4222-8222-222222222222';
const GUILD = '33333333-3333-4333-8333-333333333333';
const PARTY = '44444444-4444-4444-8444-444444444444';
const NOW = Date.parse('2026-12-08T10:00:00Z');
const row = (id, name, extra = {}) => ({ id, name, level: 10, cp: 1000, job: null, job_path: [], gear: { weapon: 'rare' }, guild_id: null, party_id: null, seen_at: new Date(NOW).toISOString(), ...extra });

function setup(server = {}) {
  let state = createInitialState(NOW, { seed: 'live' });
  const calls = [];
  const ctx = {
    session: { uid: ME },
    get state() { return state; },
    async act(type, payload) {
      const r = applyAction(state, { type, payload }, { now: NOW });
      state = r.state;
      return { ok: true, events: r.events };
    },
  };
  const cloud = {
    async accessToken() { return 'tok'; },
    async rest(path, opts = {}) {
      calls.push([opts.method || 'GET', path, opts.body]);
      if (path.startsWith('/rest/v1/rpc/')) {
        const fn = path.slice(13);
        if (server.rpc && server.rpc[fn]) return server.rpc[fn](opts.body);
        return null;
      }
      const table = path.split('?')[0].slice(9);
      const f = server[table];
      return typeof f === 'function' ? f(path) : f || [];
    },
  };
  return { ctx, cloud, calls, get state() { return state; } };
}

test('카드: 내 모습(등급 · 무기 · 장비 바탕) · 서버 줄 → 카드', () => {
  const s = createInitialState(NOW, { seed: 'card' });
  const c = myCard(s);
  assert.equal(c.name, s.profile.name);
  assert.ok(c.cp > 0);
  assert.ok('looks' in c.gear);
  const k = cardOf(row(BOB, '밥', { guild_id: GUILD, job_path: ['warrior'] }));
  assert.equal(k.guild, GUILD);
  assert.deepEqual(k.jobPath, ['warrior']);
});

test('새로 받기: 길드 · 파티 · 친구 · 초대 → 엔진 저장(social/sync) · 파티원 카드는 레이드에 쓰인다', async () => {
  const t = setup({
    players: (p) => {
      if (p.includes(`id=eq.${ME}`)) return [row(ME, '나', { guild_id: GUILD, party_id: PARTY })];
      if (p.includes('guild_id=eq.')) return [row(ME, '나', { guild_id: GUILD }), row(BOB, '밥', { guild_id: GUILD, party_id: PARTY, cp: 5000 })];
      if (p.includes('party_id=eq.')) return [row(ME, '나', { party_id: PARTY }), row(BOB, '밥', { party_id: PARTY, cp: 5000, job_path: ['warrior'] })];
      return [];
    },
    guilds: [{ id: GUILD, name: '달빛', color: '#ff0000', notice: '', leader: ME }],
    parties: [{ id: PARTY, leader: ME }],
    party_invites: [],
    friendships: [{ a: ME, b: BOB, status: 'accepted', created_at: new Date(NOW).toISOString() }],
    shared_events: [{ owner: BOB, circle: 'guild', data: { id: 'sh_x', circle: 'guild', title: '레이드', date: '2026-12-08', endDate: '2026-12-08' } }],
  });
  const live = createLive({ cloud: t.cloud, ctx: t.ctx, now: () => NOW });
  const d = await live.refresh();
  assert.equal(d.ready, true);
  assert.equal(d.guild.name, '달빛');
  assert.equal(d.partyMembers.length, 2);
  assert.equal(d.friends[0].name, '밥');
  assert.equal(d.shared.length, 1);
  const s = t.state;
  assert.equal(s.social.guild, GUILD);
  assert.equal(s.social.guildName, '달빛');
  assert.deepEqual(s.social.party, [BOB]);
  assert.deepEqual(s.social.friends, [BOB]);
  const pm = partyMembers(s, s.social.party, '2026-12-08');
  assert.equal(pm[0].cp, 5000);
  assert.deepEqual(pm[0].jobPath, ['warrior']);
  // 카드 · 공용 일정은 서버로
  assert.ok(t.calls.some(([m, p]) => m === 'POST' && p.endsWith('/player_upsert')));
  assert.ok(t.calls.some(([m, p]) => m === 'POST' && p.endsWith('/shared_replace')));
  // 같은 내용이면 다시 보내지 않는다
  const n = t.calls.filter(([, p]) => p.endsWith('/player_upsert')).length;
  await live.refresh();
  assert.equal(t.calls.filter(([, p]) => p.endsWith('/player_upsert')).length, n);
});

test('저장을 다시 읽어도 서버 파티 · 친구 · 길드는 남고, 이상한 카드는 버린다', () => {
  let s = createInitialState(NOW, { seed: 'mig' });
  s = applyAction(s, { type: 'social/sync', payload: { guild: GUILD, guildName: '달빛', party: [BOB, 'bot_1'], friends: [BOB], cards: { [BOB]: { name: '밥', cp: 7, jobPath: ['nope'], gear: { weapon: 'zzz', helmet: 'rare' } } } } }, { now: NOW }).state;
  assert.deepEqual(s.social.party, [BOB]);
  assert.equal(s.social.cards[BOB].gear.weapon, undefined);
  assert.equal(s.social.cards[BOB].gear.helmet, 'rare');
  assert.deepEqual(s.social.cards[BOB].jobPath, []);
});

test('서버 오류 → 한국어 안내', () => {
  assert.match(liveErrorText({ message: 'x', body: { message: 'guild full' } }), /30명/);
  assert.match(liveErrorText(new Error('offline')), /인터넷/);
  assert.match(liveErrorText({ message: 'too fast' }), /천천히/);
});

test('실시간 채팅: 접속 → 채널 참가(토큰) → 새 메시지를 한 번씩 받는다', async () => {
  const sockets = [];
  class FakeWS {
    constructor(url) { this.url = url; this.readyState = 1; this.sent = []; sockets.push(this); setTimeout(() => this.onopen && this.onopen(), 0); }
    send(m) { this.sent.push(JSON.parse(m)); }
    close() { this.readyState = 3; }
  }
  const t = setup({ players: [row(ME, '나')], party_invites: [], friendships: [], shared_events: [] });
  const live = createLive({ cloud: t.cloud, ctx: t.ctx, config: { url: 'https://x.supabase.co', anonKey: 'pk' }, WebSocketImpl: FakeWS, now: () => NOW });
  const got = [];
  live.onChat((rows) => got.push(...rows));
  live.start();
  await new Promise((r) => setTimeout(r, 10));
  const ws = sockets[0];
  assert.match(ws.url, /^wss:\/\/x\.supabase\.co\/realtime\/v1\/websocket\?apikey=pk/);
  const join = ws.sent.find((m) => m.event === 'phx_join');
  assert.equal(join.payload.access_token, 'tok');
  assert.equal(join.payload.config.postgres_changes[0].table, 'chat_messages');
  assert.equal(join.ref, '1');
  assert.equal(live.realtime, false, '참가 응답 전에는 연결 전 (새로 받기가 대신)');
  const topic = 'realtime:crpg-chat';
  ws.onmessage({ data: JSON.stringify({ topic, event: 'phx_reply', ref: '1', payload: { status: 'ok' } }) });
  assert.equal(live.realtime, true);
  const rec = { id: 5, channel: 'world', user_id: BOB, name: '밥', text: '안녕', created_at: new Date(NOW).toISOString() };
  ws.onmessage({ data: JSON.stringify({ topic, event: 'postgres_changes', payload: { data: { record: rec } } }) });
  ws.onmessage({ data: JSON.stringify({ topic, event: 'postgres_changes', payload: { data: { record: rec } } }) });
  ws.onclose(); // 닫힌 뒤에도 오류 없이
  assert.equal(got.length, 1);
  assert.equal(got[0].text, '안녕');
  live.stop();
  ws.onclose();
});

test('관리자 모드는 기본으로 닫혀 있다', async () => {
  const eng = await import('../src/core/engine.js');
  eng.setAdminEnabled(false);
  const s = createInitialState(NOW, { seed: 'adm' });
  assert.throws(() => applyAction(s, { type: 'admin/unlock', payload: { key: 'anything' } }, { now: NOW }));
});

test('튜토리얼: 처음엔 안 봤음 → 끝내면 저장에 남고, 다시 보기로 되돌릴 수 있다', () => {
  let s = createInitialState(NOW, { seed: 'tut' });
  assert.ok(!s.profile.tutorialDone);
  s = applyAction(s, { type: 'tutorial/done', payload: {} }, { now: NOW }).state;
  assert.equal(s.profile.tutorialDone, true);
  s = applyAction(s, { type: 'tutorial/done', payload: { done: false } }, { now: NOW }).state;
  assert.equal(s.profile.tutorialDone, false);
});

test('신고 · 차단: 차단한 용사의 채팅 · 초대 · 친구 요청 · 공용 일정은 숨기고, 신고는 서버로', async () => {
  const CAT = '55555555-5555-4555-8555-555555555555';
  let blocks = [{ id: BOB, name: '밥', job: null, created_at: new Date(NOW).toISOString() }];
  const t = setup({
    players: (p) => (p.includes(`id=eq.${ME}`) ? [row(ME, '나')] : [row(BOB, '밥'), row(CAT, '캣')]),
    party_invites: [{ id: 'i1', party_id: PARTY, from_id: BOB, to_id: ME, created_at: new Date(NOW).toISOString() }],
    friendships: [{ a: BOB, b: ME, status: 'pending', created_at: new Date(NOW).toISOString() }, { a: CAT, b: ME, status: 'pending', created_at: new Date(NOW).toISOString() }],
    shared_events: [{ owner: BOB, circle: 'friends', data: { id: 's1', title: 'x', date: '2026-12-08' } }],
    chat_messages: [{ id: 2, channel: 'world', user_id: BOB, name: '밥', text: '나쁜 말', created_at: new Date(NOW).toISOString() },
      { id: 1, channel: 'world', user_id: CAT, name: '캣', text: '안녕', created_at: new Date(NOW).toISOString() }],
    rpc: {
      my_blocks: () => blocks,
      chat_report: (b) => (b.p_reason === 'abuse' ? 1 : null),
      block_user: (b) => { blocks.push({ id: b.p_target, name: '캣' }); return true; },
      unblock_user: (b) => { blocks = blocks.filter((x) => x.id !== b.p_target); return true; },
    },
  });
  const live = createLive({ cloud: t.cloud, ctx: t.ctx, now: () => NOW });
  const d = await live.refresh();
  assert.deepEqual(d.blocked.map((b) => b.name), ['밥']);
  assert.equal(d.invites.length, 0);
  assert.deepEqual(d.requestsIn.map((c) => c.name), ['캣']);
  assert.equal(d.shared.length, 0);
  assert.ok(live.isBlocked(BOB));
  const hist = await live.chatHistory('world');
  assert.deepEqual(hist.map((r) => r.name), ['캣']);
  assert.equal(await live.chatReport(1, 'abuse'), 1);
  const rep = t.calls.find(([, p]) => p.endsWith('/chat_report'));
  assert.deepEqual(rep[2], { p_message: 1, p_reason: 'abuse', p_memo: null });
  await live.block(CAT);
  assert.ok(live.isBlocked(CAT));
  await live.unblock(BOB);
  assert.ok(!live.isBlocked(BOB));
  assert.equal(liveErrorText(new Error('blocked')), '차단한 용사(또는 나를 차단한 용사)와는 할 수 없어요.');
});
