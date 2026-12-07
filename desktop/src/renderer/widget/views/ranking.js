// 랭킹 (모험 › 랭킹): 라이브 서버 전투력 랭킹 (모든 용사). 1~3위는 금·은·동 시상대 위에 캐릭터가 서고, 아래는 순위 목록, 맨 아래 줄은 내 순위.
import { SLOT_ORDER } from '../../../core/constants.js';
import { combatPower, heroStats, powerBand } from '../../../core/progression.js';
import { uiIcon, heroImg } from '../../shared/sprite-canvas.js';
import { esc, jobLine } from '../ui.js';

const fmt = (n) => Math.round(n).toLocaleString('ko-KR');
const LIMIT = 50;

function meEntry(s) {
  const st = heroStats(s);
  const gear = {};
  for (const slot of SLOT_ORDER) gear[slot] = st.gear[slot] ? st.gear[slot].rarity : null;
  gear.weaponType = st.gear.weapon ? st.gear.weapon.weaponType || 'sword' : null;
  // wear = 진짜 장비 (내 초상은 장착 모습 그대로)
  return { name: s.profile.name, cp: combatPower(s), level: st.level, gear, wear: st.gear, guild: s.social.guild, job: st.job ? st.job.id : null };
}

/** 초상 (2차 망토 · 3차 오라 · 장착 모습) */
const face = (p, scale) => heroImg({ ...(p.wear || p.gear), job: p.job }, scale);

/** 서버 순위 (1분마다 새로) */
function rk(ctx) {
  if (!ctx.ui.rk) ctx.ui.rk = { top: [], me: null, at: 0, loading: false, rev: 0, error: '' };
  const r = ctx.ui.rk;
  if (ctx.live && !r.loading && Date.now() - r.at > 60000) {
    r.loading = true;
    ctx.live.ranking(LIMIT).then((x) => { r.top = x.top; r.me = x.me; r.error = ''; })
      .catch(() => { r.error = '서버에서 순위를 받지 못했어요.'; })
      .finally(() => { r.loading = false; r.at = Date.now(); r.rev += 1; if (ctx.ui.tab === 'ranking') ctx.rerender(true); });
  }
  return r;
}
const emptySpot = (place) => `<div class="podium-spot p${place} empty"><div class="hero"></div><div class="nm muted">-</div><div class="block"><span>${place}</span></div></div>`;

function spot(p, place) {
  return `
    <div class="podium-spot p${place} ${p.isMe ? 'me' : ''}">
      ${place === 1 ? `<div class="crown">${uiIcon('crown', 2)}</div>` : `<div class="medal m${place}"></div>`}
      <div class="hero">${face(p, place === 1 ? 3 : 2)}</div>
      ${jobLine(p.job)}
      <div class="nm">${esc(p.name)}${p.isMe ? ' (나)' : ''}</div>
      <div class="cp">${uiIcon('sword', 1)} ${fmt(p.cp)}</div>
      <div class="block"><span>${place}</span></div>
    </div>`;
}

export const rankingView = {
  signature(ctx) {
    const me = meEntry(ctx.state);
    return JSON.stringify([me, ctx.today, ctx.ui.rk ? ctx.ui.rk.rev : 0, Boolean(ctx.live)]);
  },

  render(ctx) {
    const s = ctx.state;
    const me = meEntry(s);
    if (!ctx.live) {
      return `<div class="section-title">${uiIcon('trophy', 1)} 전투력 랭킹</div>
        <div class="soc-card soon"><b>랭킹은 서버 계정에서 열려요</b><p class="muted small">로그인하면 모든 용사와 전투력을 겨뤄요.</p></div>`;
    }
    const r = rk(ctx);
    const uid = ctx.session && ctx.session.uid;
    const list = r.top.map((p, i) => ({ ...p, rank: i + 1, isMe: p.id === uid, ...(p.id === uid ? { wear: me.wear, gear: me.gear } : {}) }));
    const [first, second, third] = list;
    const rows = list.slice(3).map((p) => `
      <li class="${p.isMe ? 'me' : ''}">
        <span class="r">${p.rank}</span>
        <span class="face">${face(p, 1)}</span>
        <span class="n">${jobLine(p.job)}${esc(p.name)}${p.isMe ? ' (나)' : ''}</span>
        <span class="lv">Lv.${p.level}</span>
        <span class="cp">${fmt(p.cp)}</span>
      </li>`).join('');
    const myRank = r.me ? r.me.rank : null;
    const total = r.me ? r.me.total : list.length;
    const top = myRank && total ? (myRank / total) * 100 : 0;
    return `
      <div class="rank-head">
        <div class="section-title" style="margin:0">${uiIcon('trophy', 1)} 전투력 랭킹</div>
        <span class="muted small">${r.at ? `모든 용사 ${fmt(total)}명` : '불러오는 중…'}</span>
      </div>
      ${r.error ? `<div class="muted small">${esc(r.error)}</div>` : ''}
      <div class="podium">
        <div class="rays"></div>
        ${second ? spot(second, 2) : emptySpot(2)}
        ${first ? spot(first, 1) : emptySpot(1)}
        ${third ? spot(third, 3) : emptySpot(3)}
      </div>
      <ol class="rank-list">${rows}</ol>
      ${myRank && myRank > LIMIT ? `<div class="rank-gap muted small">… ${fmt(myRank - LIMIT - 1)}명 …</div>` : ''}
      <div class="my-rank">
        <span class="r">${myRank || '-'}</span>
        <span class="face">${face(me, 1)}</span>
        <span class="n">내 순위 <b>${myRank ? `${fmt(myRank)}위` : '-'}</b><small>${myRank ? `상위 ${top < 1 ? top.toFixed(2) : top.toFixed(1)}% · ` : ''}${powerBand(me.cp)}단계</small></span>
        <span class="cp">${fmt(me.cp)}</span>
      </div>
      <p class="muted small rank-note">실서버 랭킹: 모든 용사의 전투력 순위예요 (1분마다 새로). 레벨을 올리고 좋은 장비를 끼면 전투력이 올라요.</p>`;
  },
};
