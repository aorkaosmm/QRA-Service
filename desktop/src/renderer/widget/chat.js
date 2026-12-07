// 채팅: 필드(지금 필드의 무작위 대화) · 파티 · 길드 · 시스템.
// 계정 서버 연결 전이라 가상 플레이어가 말하고 대답한다. 서버가 생기면 send/receive 자리만 서버로 바꾼다.
import { createRng, hashString } from '../../core/rng.js';
import { guildById } from '../../core/world.js';
import { fieldBossWindow } from '../../core/adventure.js';
import { FIELD_BOSS, RARITIES } from '../../core/constants.js';
import { uiIcon } from '../shared/sprite-canvas.js';
import { esc, openModal } from './ui.js';

export const CHANNELS = [
  { key: 'field', label: '필드', color: '#ece9f5' },
  { key: 'party', label: '파티', color: '#6fdc8c' },
  { key: 'guild', label: '길드', color: '#7fe3ff' },
  { key: 'system', label: '시스템', color: '#ffd447' },
];
const CH = Object.fromEntries(CHANNELS.map((c) => [c.key, c]));
const STORE_KEY = 'calendar-rpg-chat-v1';
const MAX = 60;

function load() {
  try {
    const v = JSON.parse(localStorage.getItem(STORE_KEY));
    // 예전 가상 플레이어(봇) 말은 버린다: 내 말 · 시스템 알림만
    if (v && Array.isArray(v.msgs)) return v.msgs.filter((m) => m.from === 'me' || !m.from);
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
  const unread = { field: 0, party: 0, guild: 0, system: 0 };
  let sheet = null; // { channel, el, renderList }
  let lastChannel = 'system';
  const rng = createRng(`chat|${Date.now()}`);

  const save = (() => {
    let t = null;
    return () => {
      clearTimeout(t);
      t = setTimeout(() => {
        try { localStorage.setItem(STORE_KEY, JSON.stringify({ msgs })); } catch { /* 무시 */ }
      }, 400);
    };
  })();

  /* ── 누가 말할 수 있나 ─────────────────── */
  const day = () => ctx.today;
  const fieldName = () => {
    const d = ctx.ui.dg;
    if (d && (d.mode === 'fieldBoss' || d.mode === 'practice')) return '필드 보스 맵';
    const n = (hashString(day()) % 5) + 1;
    return `초록 들판 ${n}채널`;
  };

  /* ── 메시지 넣기 ─────────────────── */
  function push(ch, from, text) {
    const m = { id: seq++, ch, from: from === 'me' ? 'me' : from ? { id: from.id, name: from.name, guild: from.guild || null } : null, text: String(text).slice(0, 80), at: Date.now() };
    msgs.push(m);
    const per = msgs.filter((x) => x.ch === ch);
    if (per.length > MAX) {
      const drop = new Set(per.slice(0, per.length - MAX).map((x) => x.id));
      msgs = msgs.filter((x) => !drop.has(x.id));
    }
    if (!sheet || sheet.channel !== ch) unread[ch] += 1;
    save();
    renderDock(m);
    if (sheet && sheet.channel === ch) sheet.renderList();
    if (sheet) sheet.renderTabs();
    return m;
  }


  /* ── 아래 한 줄(도크) ─────────────────── */
  const dock = document.createElement('button');
  dock.id = 'chat-dock';
  dock.type = 'button';
  dock.title = '채팅 (필드 · 파티 · 길드 · 시스템)';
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
        <form class="chat-input"><input id="chat-text" maxlength="60" autocomplete="off" placeholder="메시지 입력 (60자)"><button class="btn primary small" type="submit">전송</button></form>
      </div>`, (el, close) => {
      const list = el.querySelector('.chat-list');
      const tabs = el.querySelector('.chat-tabs');
      const empty = el.querySelector('.chat-empty');
      const form = el.querySelector('.chat-input');
      const input = el.querySelector('#chat-text');
      const where = el.querySelector('.chat-where');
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
          const g = guildById(s.social.guild);
          where.textContent = ch === 'field' ? fieldName() : ch === 'party' ? '파티' : ch === 'guild' ? (g ? g.name : '길드') : '알림';
          const mine = msgs.filter((m) => m.ch === ch);
          list.innerHTML = mine.map((m) => {
            const me = m.from === 'me';
            const name = me ? ctx.state.profile.name : m.from ? m.from.name : '';
            const gg = m.from && m.from !== 'me' ? guildById(m.from.guild) : null;
            return `<li class="${me ? 'me' : ''} ${m.from ? '' : 'sys'}">${name ? `<b class="who">${esc(name)}${gg && ch !== 'guild' ? `<small style="color:${gg.color}"> ${esc(gg.name)}</small>` : ''}</b>` : ''}<span class="txt">${esc(m.text)}</span><time>${timeOf(m.at)}</time></li>`;
          }).join('');
          let hint = '';
          // 다른 용사와의 채팅(필드 · 파티 · 길드)은 서버 연결 뒤에 열린다
          if (ch !== 'system') hint = '다른 용사들과의 채팅은 곧 열려요. 지금은 시스템 알림만 볼 수 있어요.';
          empty.hidden = !hint;
          empty.innerHTML = hint;
          const canSend = ch !== 'system' && !hint;
          form.hidden = ch === 'system';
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
        sheet.renderTabs();
        sheet.renderList();
      });
      el.addEventListener('click', (e) => {
        if (e.target.closest('[data-a=close]')) close();
        // 소셜 화면으로 가려면 채팅 창을 먼저 닫는다 (창은 한 번에 하나)
        if (e.target.closest('[data-a=guilds]') && openGuilds) { close(); openGuilds(ctx); }
        if (e.target.closest('[data-a=party]') && ctx.switchTab) { close(); ctx.switchTab('party'); }
      });
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const text = input.value.trim();
        if (!text || input.disabled) return;
        input.value = '';
        const ch = sheet.channel;
        push(ch, 'me', text);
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
          if (ev.count) push('system', null, `${ev.name}에서 보석 ${ev.count}개를 모았어요`);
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

  /* ── 가상 플레이어 대화 ─────────────────── */
  if (!msgs.length) push('system', null, '채팅에 오신 걸 환영해요! 다른 용사들과의 채팅은 곧 열려요.');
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
      push('system', null, tag.startsWith('soon') ? `곧 ${FIELD_BOSS.name}이(가) 나타나요! (오후 9시)` : `${FIELD_BOSS.name} 출현! 모험 › 던전에서 입장하세요 (5분)`);
    }
    setTimeout(loop, 7000 + rng.next() * 9000);
  };
  setTimeout(loop, 2500);

  return { open: openSheet, push };
}
