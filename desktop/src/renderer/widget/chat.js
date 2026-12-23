// 채팅: 전체 · 파티 · 길드 (라이브 서버, 실시간) + 시스템(내 게임 알림, 이 기기에만).
// 서버 채팅은 social-live.js 가 받아 오고(WebSocket, 끊기면 몇 초마다), 여기는 보여 주고 보낸다.
import { createRng } from '../../core/rng.js';
import { fieldBossWindow } from '../../core/adventure.js';
import { fieldBossOn, RARITIES } from '../../core/constants.js';
import { uiIcon } from '../shared/sprite-canvas.js';
import { esc, openModal } from './ui.js';

export const CHANNELS = [
  { key: 'world', label: '전체', color: '#ece9f5' },
  { key: 'party', label: '파티', color: '#6fdc8c' },
  { key: 'guild', label: '길드', color: '#7fe3ff' },
  { key: 'system', label: '시스템', color: '#ffd447' },
];
const CH = Object.fromEntries(CHANNELS.map((c) => [c.key, c]));
const STORE_KEY = 'calendar-rpg-chat-v2';
/** 신고 사유 (서버 chat_report 와 같은 값) */
export const REPORT_REASONS = [
  ['abuse', '욕설 · 괴롭힘'], ['sexual', '음란 · 성적인 내용'], ['hate', '혐오 · 차별'],
  ['spam', '도배 · 광고'], ['scam', '사기 · 개인정보 요구'], ['other', '기타'],
];
const MAX = 60;

function load() {
  try {
    const v = JSON.parse(localStorage.getItem(STORE_KEY));
    // 이 기기에는 시스템 알림만 남긴다 (서버 채팅은 열 때 서버에서)
    if (v && Array.isArray(v.msgs)) return v.msgs.filter((m) => m.ch === 'system');
  } catch {
    // 저장소 없음
  }
  return [];
}

const timeOf = (ts) => {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

/**
 * 채팅 붙이기. ctx = 위젯 컨텍스트, opts.openGuilds = 길드 창 열기
 */
export function mountChat(ctx, api, { openGuilds } = {}) {
  let msgs = load();
  let seq = Date.now();
  const unread = { world: 0, party: 0, guild: 0, system: 0 };
  let sheet = null; // { channel, el, renderList }
  let lastChannel = 'world';
  const rng = createRng(`chat|${Date.now()}`);

  const save = (() => {
    let t = null;
    return () => {
      clearTimeout(t);
      t = setTimeout(() => {
        try { localStorage.setItem(STORE_KEY, JSON.stringify({ msgs: msgs.filter((m) => m.ch === 'system') })); } catch { /* 무시 */ }
      }, 400);
    };
  })();

  /* ── 서버 채팅 ─────────────────── */
  let bound = null;
  const loaded = new Set();
  const myUid = () => (ctx.session && ctx.session.uid) || '';
  /** 서버 줄 → 메시지 (같은 것은 한 번만) */
  function fromServer(r, { quiet = false } = {}) {
    if (!r || !CH[r.channel] || msgs.some((m) => m.sid === r.id)) return null;
    const me = r.user_id === myUid();
    return push(r.channel, me ? 'me' : { id: r.user_id, name: r.name, job: r.job }, r.text, { sid: r.id, at: Date.parse(r.created_at) || Date.now(), quiet: quiet || me });
  }
  /** 로그인 · 계정이 바뀌면 새 서버 연결에 붙는다 */
  function bindLive() {
    const live = ctx.live || null;
    if (live === bound) return live;
    msgs = msgs.filter((m) => m.ch === 'system');
    loaded.clear();
    bound = live;
    if (live) live.onChat((rows) => { if (bound === live) for (const r of rows) fromServer(r); });
    return live;
  }
  async function loadHistory(ch) {
    const live = bindLive();
    if (!live || ch === 'system' || loaded.has(ch)) return;
    loaded.add(ch);
    try {
      const rows = await live.chatHistory(ch);
      for (const r of rows) fromServer(r, { quiet: true });
      msgs.sort((a, b) => a.at - b.at);
      if (sheet && sheet.channel === ch) sheet.renderList();
    } catch {
      loaded.delete(ch);
    }
  }

  /* ── 메시지 넣기 ─────────────────── */
  function push(ch, from, text, { sid = null, at = Date.now(), quiet = false } = {}) {
    const m = { id: seq++, sid, ch, from: from === 'me' ? 'me' : from ? { id: from.id, name: from.name, job: from.job || null } : null, text: String(text).slice(0, 200), at };
    msgs.push(m);
    const per = msgs.filter((x) => x.ch === ch);
    if (per.length > MAX) {
      const drop = new Set(per.slice(0, per.length - MAX).map((x) => x.id));
      msgs = msgs.filter((x) => !drop.has(x.id));
    }
    if (!quiet && (!sheet || sheet.channel !== ch)) unread[ch] += 1;
    if (ch === 'system') save();
    renderDock(m);
    if (sheet && sheet.channel === ch) sheet.renderList();
    if (sheet) sheet.renderTabs();
    return m;
  }


  /* ── 아래 한 줄(도크) ─────────────────── */
  const dock = document.createElement('button');
  dock.id = 'chat-dock';
  dock.type = 'button';
  dock.title = '채팅 (전체 · 파티 · 길드 · 시스템)';
  const strip = document.getElementById('battle-strip');
  if (strip) strip.appendChild(dock);
  else document.getElementById('view').after(dock);
  dock.addEventListener('click', (e) => {
    e.stopPropagation();
    openSheet(lastChannel);
  });

  function lineHtml(m) {
    const c = CH[m.ch];
    const who = m.from === 'me' ? esc(ctx.state.profile.name) : m.from ? esc(m.from.name) : '';
    return `<span class="ch" style="color:${c.color}">[${c.label}]</span>${who ? `<b>${who}</b>: ` : ' '}${esc(m.text)}`;
  }

  function renderDock(m = msgs[msgs.length - 1]) {
    const total = Object.values(unread).reduce((a, b) => a + b, 0);
    dock.innerHTML = `${uiIcon('chat', 1)}<span class="txt">${m ? lineHtml(m) : '<span class="muted">채팅</span>'}</span>${total ? `<span class="badge">${total > 99 ? '99+' : total}</span>` : ''}`;
  }

  /* ── 채팅 창 ─────────────────── */
  function openSheet(channel) {
    lastChannel = channel;
    openModal(`
      <div class="chat-sheet">
        <div class="chat-head"><b>${uiIcon('chat', 1)} 채팅</b><span class="muted small chat-where"></span><button class="icon-btn chat-x" data-a="close" title="닫기">${uiIcon('close', 2)}</button></div>
        <div class="chat-tabs"></div>
        <ul class="chat-list"></ul>
        <div class="chat-empty muted small" hidden></div>
        <div class="chat-acts" hidden></div>
        <form class="chat-input"><input id="chat-text" maxlength="200" autocomplete="off" placeholder="메시지 입력"><button class="btn primary small" type="submit">전송</button></form>
      </div>`, (el, close) => {
      const list = el.querySelector('.chat-list');
      const tabs = el.querySelector('.chat-tabs');
      const empty = el.querySelector('.chat-empty');
      const form = el.querySelector('.chat-input');
      const input = el.querySelector('#chat-text');
      const where = el.querySelector('.chat-where');
      const acts = el.querySelector('.chat-acts');
      // 다른 용사 메시지를 누르면: 신고하기 · 차단하기 (Google Play 사용자 제작 콘텐츠 정책)
      let pick = null; // { sid, uid, name, text, mode: 'menu'|'report', reason }
      const drawActs = () => {
        acts.hidden = !pick;
        form.hidden = Boolean(pick) || (sheet && sheet.channel === 'system');
        if (!pick) { acts.innerHTML = ''; return; }
        const head = `<div class="ca-msg"><b>${esc(pick.name)}</b> <span>${esc(pick.text.slice(0, 60))}${pick.text.length > 60 ? '…' : ''}</span></div>`;
        acts.innerHTML = pick.mode === 'report'
          ? `${head}<div class="ca-label">신고 사유</div>
            <div class="ca-reasons">${REPORT_REASONS.map(([k, l]) => `<button type="button" data-r="${k}" class="${pick.reason === k ? 'on' : ''}">${l}</button>`).join('')}</div>
            <label class="ca-also"><input type="checkbox" data-also checked> 이 용사도 차단하기</label>
            <div class="ca-btns"><button type="button" class="btn small ghost" data-c="cancel">취소</button><button type="button" class="btn small danger" data-c="send" ${pick.reason ? '' : 'disabled'}>신고 보내기</button></div>`
          : `${head}<div class="ca-btns">
              <button type="button" class="btn small ghost" data-c="cancel">닫기</button>
              <button type="button" class="btn small" data-c="block">${uiIcon('close', 1)} 차단하기</button>
              <button type="button" class="btn small danger" data-c="report">신고하기</button></div>`;
      };
      const hideFrom = (uid) => {
        msgs = msgs.filter((m) => !(m.from && m.from !== 'me' && m.from.id === uid));
        sheet.renderList();
        renderDock();
      };
      list.addEventListener('click', (e) => {
        const li = e.target.closest('li[data-sid]');
        if (!li) return;
        const m = msgs.find((x) => String(x.sid) === li.dataset.sid);
        if (!m || !m.from || m.from === 'me') return;
        pick = { sid: m.sid, uid: m.from.id, name: m.from.name, text: m.text, mode: 'menu', reason: '' };
        drawActs();
      });
      acts.addEventListener('click', async (e) => {
        if (!pick) return;
        const r = e.target.closest('[data-r]');
        if (r) { pick.reason = r.dataset.r; drawActs(); return; }
        const c = e.target.closest('[data-c]');
        if (!c) return;
        const live = bindLive();
        const cmd = c.dataset.c;
        if (cmd === 'cancel') { pick = null; drawActs(); return; }
        if (cmd === 'report') { pick.mode = 'report'; drawActs(); return; }
        if (!live) return;
        const cur = pick;
        c.disabled = true;
        try {
          if (cmd === 'send') {
            const also = acts.querySelector('[data-also]');
            await live.chatReport(cur.sid, cur.reason);
            if (also && also.checked) { await live.block(cur.uid); hideFrom(cur.uid); }
            pick = null;
            drawActs();
            push('system', null, `신고를 보냈어요. 확인 후 조치할게요.${also && also.checked ? ` ${cur.name}님은 차단했어요.` : ''}`, { quiet: true });
          }
          if (cmd === 'block') {
            await live.block(cur.uid);
            pick = null;
            drawActs();
            hideFrom(cur.uid);
            push('system', null, `${cur.name}님을 차단했어요. 설정 › 계정 › 차단 목록에서 풀 수 있어요.`, { quiet: true });
          }
        } catch (err) {
          c.disabled = false;
          acts.querySelector('.ca-msg').insertAdjacentHTML('afterend', `<div class="ca-err">${esc(err.message || '처리하지 못했어요.')}</div>`);
        }
      });
      sheet = {
        channel,
        el,
        renderTabs() {
          tabs.innerHTML = CHANNELS.map((c) => `<button type="button" data-ch="${c.key}" class="${sheet.channel === c.key ? 'on' : ''}">${c.label}${unread[c.key] && sheet.channel !== c.key ? `<i>${unread[c.key] > 9 ? '9+' : unread[c.key]}</i>` : ''}</button>`).join('');
        },
        renderList() {
          const ch = sheet.channel;
          unread[ch] = 0;
          const s = ctx.state;
          const live = bindLive();
          loadHistory(ch);
          where.textContent = ch === 'world' ? '모든 용사' : ch === 'party' ? '파티' : ch === 'guild' ? (s.social.guildName || '길드') : '알림';
          const mine = msgs.filter((m) => m.ch === ch);
          list.innerHTML = mine.map((m) => {
            const me = m.from === 'me';
            const name = me ? ctx.state.profile.name : m.from ? m.from.name : '';
            const other = m.from && !me && m.sid;
            return `<li class="${me ? 'me' : ''} ${m.from ? '' : 'sys'} ${other ? 'other' : ''}"${other ? ` data-sid="${m.sid}" title="눌러서 신고 · 차단"` : ''}>${name ? `<b class="who">${esc(name)}</b>` : ''}<span class="txt">${esc(m.text)}</span><time>${timeOf(m.at)}</time></li>`;
          }).join('');
          let hint = '';
          if (ch !== 'system') {
            if (!live) hint = '채팅은 서버 계정에서 할 수 있어요. 로그인해 주세요.';
            else if (ch === 'guild' && !s.social.guild) hint = '길드에 가입하면 길드 채팅을 할 수 있어요. <button class="btn small" data-a="guilds">길드 찾기</button>';
            else if (ch === 'party' && !s.social.party.length) hint = '파티를 맺으면 파티 채팅을 할 수 있어요. <button class="btn small" data-a="party">파티 초대</button>';
            else if (!mine.length) hint = ch === 'world' ? '모든 용사가 보는 채팅이에요. 먼저 인사해 보세요!' : '아직 대화가 없어요.';
          }
          const blocked = ch === 'system' || !live || (ch === 'guild' && !s.social.guild) || (ch === 'party' && !s.social.party.length);
          empty.hidden = !hint;
          empty.innerHTML = hint;
          const canSend = !blocked;
          form.hidden = ch === 'system' || Boolean(pick);
          input.disabled = !canSend;
          list.scrollTop = list.scrollHeight;
          renderDock();
        },
      };
      sheet.renderTabs();
      sheet.renderList();
      tabs.addEventListener('click', (e) => {
        const b = e.target.closest('[data-ch]');
        if (!b) return;
        sheet.channel = b.dataset.ch;
        lastChannel = sheet.channel;
        pick = null;
        drawActs();
        sheet.renderTabs();
        sheet.renderList();
      });
      el.addEventListener('click', (e) => {
        if (e.target.closest('[data-a=close]')) close();
        // 소셜 화면으로 가려면 채팅 창을 먼저 닫는다 (창은 한 번에 하나)
        if (e.target.closest('[data-a=guilds]') && openGuilds) { close(); openGuilds(ctx); }
        if (e.target.closest('[data-a=party]') && ctx.switchTab) { close(); ctx.switchTab('party'); }
      });
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const text = input.value.trim();
        const live = bindLive();
        if (!text || input.disabled || !live) return;
        const ch = sheet.channel;
        input.value = '';
        try {
          const id = await live.chatSend(ch, text);
          // 실시간으로 다시 오기 전에 바로 보이게 (같은 번호는 한 번만)
          if (!msgs.some((m) => m.sid === id)) push(ch, 'me', text, { sid: id, quiet: true });
        } catch (err) {
          input.value = text;
          push('system', null, err.message || '보내지 못했어요.', { quiet: true });
          if (sheet) { sheet.renderTabs(); }
        }
      });
      setTimeout(() => input.focus(), 40);
    });
    // 창이 닫히면 정리
    const watch = setInterval(() => {
      if (!document.querySelector('.chat-sheet')) {
        clearInterval(watch);
        sheet = null;
        renderDock();
      }
    }, 300);
  }

  /* ── 게임 일이 시스템 채팅으로 ─────────────────── */
  api.onEvents((events) => {
    for (const ev of events) {
      switch (ev.type) {
        case 'reward':
          if (ev.item && (ev.item.rarity === 'legendary' || ev.item.rarity === 'epic')) push('system', null, `${RARITIES[ev.item.rarity].label} 장비 「${ev.item.name}」을(를) 얻었어요!`);
          break;
        case 'levelUp':
          push('system', null, `레벨 ${ev.level} 달성!`);
          break;
        case 'fieldStage':
          push('system', null, ev.final ? `사냥터 마지막 보스 「${ev.boss}」 처치!` : `사냥터 ${ev.from}단계 보스 「${ev.boss}」 처치! ${ev.to}단계 「${ev.name}」로`);
          break;
        case 'fieldLoot':
          for (const it of ev.items || []) {
            if (it.rarity === 'legendary' || it.rarity === 'epic') push('system', null, `사냥터에서 ${RARITIES[it.rarity].label} 장비 「${it.name}」을(를) 주웠어요!`);
          }
          break;
        case 'jobAdvance':
          push('system', null, `${ev.tier}차 전직! ${ev.name}이(가) 되었어요 (필살기 「${ev.skill.name}」)`);
          break;
        case 'auctionSold':
          push('system', null, `경매장: ${ev.name} 판매 (${ev.buyer}님 구매, +${ev.net}G 정산함)`);
          break;
        case 'raidResult':
          if (ev.win) {
            push('system', null, `레이드 ${ev.tier}단계 「${ev.boss}」 토벌 성공!`);
            const legend = ev.chest.items.find((it) => it.rarity === 'legendary');
            if (legend) push('system', null, `레이드 보물상자에서 전설 장비 「${legend.name}」 획득!`);
          }
          break;
        case 'fieldBossResult':
          push('system', null, `필드 보스 딜 ${ev.rank}위! (${ev.reward.label} 보상)`);
          break;
        case 'dungeonResult':
          if (ev.count) push('system', null, `${ev.name}에서 보석 조각 ${ev.count}개를 모았어요`);
          break;
        case 'party':
          if (ev.action === 'join') {
            push('party', null, `${ev.name}님이 파티에 들어왔어요`);
          } else if (ev.action === 'leave') push('party', null, `${ev.name}님이 파티를 떠났어요`);
          else if (ev.action === 'disband') push('party', null, '파티를 해산했어요');
          break;
        case 'friend':
          if (ev.action === 'add') push('system', null, `${ev.name}님과 친구가 됐어요`);
          break;
        case 'shared': {
          // 공유한 모임 채팅에 알림 (친구는 채팅방이 없어 알림 탭으로)
          const s = ctx.state;
          const where = ev.circle === 'guild' && s.social.guild ? 'guild' : ev.circle === 'party' && s.social.party.length ? 'party' : 'system';
          const label = ev.circle === 'guild' ? '길드' : ev.circle === 'party' ? '파티' : '친구';
          push(where, null, `「${ev.title}」 일정을 ${label} 공용 스케쥴에 공유했어요`);
          break;
        }
        case 'guild':
          if (ev.action === 'join') {
            push('guild', null, `${ev.name} 길드에 가입했어요`);
          } else push('guild', null, `${ev.name} 길드를 떠났어요`);
          break;
        default:
          break;
      }
    }
  });

  /* ── 시스템 예고 ─────────────────── */
  if (!msgs.length) push('system', null, '채팅에 오신 걸 환영해요! [전체] 탭에서 다른 용사들과 이야기해요.');
  // 서버 채팅은 창을 열지 않아도 받는다 (아래 한 줄 · 안 읽은 수)
  setInterval(() => bindLive(), 3000);
  renderDock();
  let announced = '';
  const loop = () => {
    // 필드 보스 예고 (시스템)
    const now = Date.now();
    const w = fieldBossWindow(now);
    const mins = (w.openAt - now) / 60000;
    const tag = mins > 0 && mins <= 5 ? `soon|${w.day}` : w.phase === 'open' ? `open|${w.day}` : '';
    if (tag && tag !== announced) {
      announced = tag;
      push('system', null, tag.startsWith('soon') ? `곧 필드 보스 「${fieldBossOn(now).name}」 등장! (오후 9시)` : `「${fieldBossOn(now).name}」 출현! 모험 › 던전에서 입장하세요 (5분)`);
    }
    setTimeout(loop, 7000 + rng.next() * 9000);
  };
  setTimeout(loop, 2500);

  return { open: openSheet, push };
}
