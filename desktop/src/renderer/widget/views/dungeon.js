// 던전 (모험 › 던전): 필드 보스(매일 21시) · 요일 던전(하루 1시간) · 레이드(입장권), 파티 · 길드 · 보석 지갑
import {
  GEMS, GEM_ORDER, FIELD_BOSS, FIELD_BOSS_REWARDS, RAID, DAY_DUNGEON, DAY_DUNGEONS, SLOT_ORDER, WEEKDAYS_KO, RARITIES, RARITY_ORDER,
} from '../../../core/constants.js';
import {
  FIELD_KILL_TARGET, FIELD_MAX_STAGE, ONE_SHOT_SEC, ELITE_WORTH, fieldStage, fieldProgress,
} from '../../../core/field-stages.js';
import { combatPower, powerBand, bandProgress, heroStats } from '../../../core/progression.js';
import {
  fieldBossWindow, fieldBossRoom, memberFight, fightCasts, dpsOf, TAP_MULT, SKILL_MULT, raidBoss, simulateRaid,
  simulateFieldBoss, dayDungeonFor, gemRate, dungeonDrops,
} from '../../../core/adventure.js';
import { autoSkillOf, botKit } from '../../../core/skills.js';
import { bossSkills, bossSkillTimes } from '../../../core/boss-moves.js';
import { playersById, onlinePlayers, guildMembers, guildById, GUILDS } from '../../../core/world.js';
import { fieldBossRoomFor } from '../../../core/engine.js';
import { uiIcon, gemIcon, heroImg, chestIcon, mobIcon } from '../../shared/sprite-canvas.js';
import { openChest } from '../chest-open.js';
import { esc, toast, openModal, confirmDialog, jobLine } from '../ui.js';
import { sfx } from '../../shared/sfx.js';

const fmt = (n) => Math.round(n).toLocaleString('ko-KR');
const pad = (n) => String(n).padStart(2, '0');
const clock = (sec) => `${Math.floor(Math.max(0, sec) / 60)}:${pad(Math.floor(Math.max(0, sec) % 60))}`;
function long(sec) {
  const m = Math.ceil(Math.max(0, sec) / 60);
  const h = Math.floor(m / 60);
  return h ? `${h}시간 ${m % 60}분` : `${m}분`;
}

function myGear(state) {
  const g = heroStats(state).gear;
  const out = {};
  for (const slot of SLOT_ORDER) out[slot] = g[slot] ? g[slot].rarity : null;
  out.weaponType = g.weapon ? g.weapon.weaponType || 'sword' : null;
  out.job = myJob(state);
  return out;
}

/** 내 직업 id (초보자는 null) */
function myJob(state) {
  const j = heroStats(state).job;
  return j ? j.id : null;
}

/** 다른 플레이어 초상 (2차 망토 · 3차 오라) */
const face = (p, scale) => heroImg({ ...p.gear, job: p.job }, scale);

const gemList = (gems) => GEM_ORDER.filter((k) => gems[k]).map((k) => `<span class="gem-chip">${gemIcon(k, 1)}${GEMS[k].label} +${gems[k]}</span>`).join('');

/**
 * 던전 탭에는 전투 그림을 띄우지 않는다. 이동 · 전투 모습은 필드(Windows 는 작업표시줄 위, 안드로이드는
 * 아래 필드화면 · 배경화면 · 위젯)에서 보이고, 여기는 결과 값(체력 · 피해 · 처치 수 · 보석)과 시간별 기록만.
 */
const fieldWhere = (ctx) => (ctx.api && (ctx.api.nativeField || ctx.api.isWeb) ? '아래 필드화면' : '작업표시줄 위 필드');
const gemSummary = (list) => {
  const n = {};
  for (const x of list) n[x.gem] = (n[x.gem] || 0) + 1;
  return GEM_ORDER.filter((k) => n[k]).map((k) => `<span class="gem-chip">${gemIcon(k, 1)}${GEMS[k].label} +${n[k]}</span>`).join('');
};
/** 시간별 기록 줄: [{ t(표시 시각, 없으면 '지금'), cls, html }] → 최근 것이 위 */
const logRows = (rows, max = 14) => rows.slice(0, max).map((r) => `<li class="${r.cls || ''}"><span class="t">${r.t == null ? '지금' : clock(r.t)}</span><span class="x">${r.html}</span></li>`).join('');

/** 필드화면 대신 쓰는 공격 패드: 누르면 공격, 내 공격 피해 숫자만 가볍게 띄운다 */
function padScene(pad, onTap) {
  const down = (e) => {
    e.preventDefault();
    onTap();
  };
  if (pad && onTap) pad.addEventListener('pointerdown', down);
  return {
    start() {},
    stop() { if (pad && onTap) pad.removeEventListener('pointerdown', down); },
    hit(d, { input = false, big = false } = {}) {
      if (!pad || !input) return;
      const pop = document.createElement('span');
      pop.className = `pop${big ? ' big' : ''}`;
      pop.textContent = fmt(d);
      // 가운데 글자를 가리지 않게 양옆에서
      pop.style.left = `${Math.random() < 0.5 ? 10 + Math.random() * 18 : 72 + Math.random() * 18}%`;
      pad.appendChild(pop);
      pad.classList.remove('hit');
      void pad.offsetWidth;
      pad.classList.add('hit');
      setTimeout(() => pop.remove(), 750);
    },
    defeat() {
      if (!pad) return;
      pad.classList.add('down');
      const b = pad.querySelector('b');
      if (b) b.textContent = '보스 토벌!';
    },
  };
}

/** 연습 전투를 그만두면 필드의 용사도 돌아온다 */
function endPractice(ctx, key) {
  const f = window.__calendarRpgFight;
  if (f && f.key === key) f.ended = true;
  if (ctx.api && ctx.api.reportFight) ctx.api.reportFight({ key, extra: 0, ended: true });
}

/** 현재 실행 중인 전투(타이머). 다시 그릴 때 정리한다 */
let live = null;
let hubTimer = null;
/** 같은 전투를 두 번 정산하지 않도록 */
const settling = new Set();
function settleOnce(key, fn) {
  if (settling.has(key)) return;
  settling.add(key);
  fn().finally(() => setTimeout(() => settling.delete(key), 5000));
}
function stopLive() {
  if (live) live.stop();
  live = null;
  clearInterval(hubTimer);
  hubTimer = null;
}

function ui(ctx) {
  if (!ctx.ui.dg) ctx.ui.dg = { mode: null, tier: null, practiceStart: 0, inputs: {} };
  return ctx.ui.dg;
}

function inputFor(ctx, key) {
  const d = ui(ctx);
  // extraBySec: 몇 초에 터치 · 필살기로 얼마나 깎았는지 (기록의 '보스 체력 50%' 시각), skillLog: 필살기 기록
  if (!d.inputs[key]) d.inputs = { [key]: { taps: 0, skills: 0, lastSkill: 0, tapTimes: [], extraBySec: {}, skillLog: [] } };
  return d.inputs[key];
}

/* ── 허브 ─────────────────────────────── */

function fieldBossStatus(ctx, now = Date.now()) {
  const s = ctx.state;
  const w = fieldBossWindow(now);
  const fb = s.fieldBoss;
  const entered = fb.enteredAt && fb.day === w.day;
  if (fb.enteredAt && !fb.result) return { key: 'fighting', text: `전투 중 · ${clock((w.closeAt - now) / 1000)} 남음 (자동으로 싸우는 중)`, btn: '전투 보기', act: 'fb-view', hot: true };
  if (entered && fb.result) return { key: 'done', text: `오늘 결과: <b>${fb.result.rank}위</b> · ${fb.result.reward.label} 보상 받음`, btn: '결과', act: 'fb-result' };
  if (w.phase === 'before') return { key: 'before', text: `오늘 오후 9시 오픈 · ${long((w.openAt - now) / 1000)} 남음`, btn: '입장', act: 'fb-enter', disabled: true };
  if (w.phase === 'open') return { key: 'open', text: `<b class="hot">지금 출현!</b> ${clock((w.closeAt - now) / 1000)} 남음`, btn: '입장', act: 'fb-enter', hot: true };
  return { key: 'closed', text: '오늘은 끝났어요 · 내일 오후 9시', btn: '입장', act: 'fb-enter', disabled: true };
}

function dayStatus(ctx, now = Date.now()) {
  const d = ctx.state.dungeon;
  const elapsed = d.activeSince ? Math.max(0, (now - d.activeSince) / 1000) : 0;
  const left = Math.max(0, DAY_DUNGEON.dailySec - d.usedSec - elapsed);
  return { active: Boolean(d.activeSince), left, used: DAY_DUNGEON.dailySec - left };
}

function raidPreview(ctx, tier) {
  const s = ctx.state;
  const boss = raidBoss(tier);
  const st = heroStats(s);
  const members = [
    { id: 'me', name: '나', cp: combatPower(s), isMe: true, bossBonus: st.bossBonus || 0, kit: st.kit },
    ...playersById(s.social.party, ctx.today).map((p) => ({ ...p, kit: botKit(p.jobPath) })),
  ];
  const idle = simulateRaid(boss, members, { seed: 'preview' });
  if (idle.win) return { cls: 'ok', text: `예상: 자동 공격만으로 약 ${idle.sec}초에 토벌` };
  const max = simulateRaid(boss, members, { seed: 'preview', taps: RAID.tapsPerSecMax * RAID.durationSec, skills: 5 });
  if (max.win) return { cls: 'warn', text: '예상: 화면을 열심히 눌러야 토벌 가능' };
  return { cls: 'bad', text: '예상: 실패 — 파티원을 모으거나 전투력을 올리세요' };
}

/* ── 사냥터 (단계 · 몬스터 · 필드 보스 · 보상표) ─────────────── */

/** 받침 있는 말 뒤에는 '이', 없으면 '가' */
function josaIGa(word) {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  if (code < 0 || code > 11171) return '이(가)';
  return code % 28 ? '이' : '가';
}
/** 남은 시간 (며칠 몇 시간) */
function span(sec) {
  const m = Math.ceil(Math.max(0, sec) / 60);
  const d = Math.floor(m / 1440);
  const h = Math.floor((m % 1440) / 60);
  if (d) return `${d}일 ${h}시간`;
  if (h) return `${h}시간 ${m % 60}분`;
  return `${m}분`;
}
/** 확률 글자: 10% 이상은 정수, 그 아래는 소수 한두 자리 */
const pctTxt = (v) => String(Number(v >= 10 ? v.toFixed(0) : v >= 1 ? v.toFixed(1) : v.toFixed(2)));
const rarityLine = (w) => RARITY_ORDER.filter((k) => w[k]).map((k) => `<i class="t-${k}">${RARITIES[k].label} ${pctTxt(w[k])}%</i>`).join('');

/** 지금 단계 처치 수 · 보스 상태 (허브 타이머가 1초마다 이것만 바꾼다) */
function fieldStatus(ctx) {
  const fp = fieldProgress(ctx.state);
  const st = fp.stage;
  const ratio = fp.kills / FIELD_KILL_TARGET;
  if (fp.bossReady) {
    const nm = st.boss.name;
    const after = st.n < FIELD_MAX_STAGE ? `쓰러뜨리면 ${st.n + 1}단계로 넘어가요` : '쓰러뜨리면 보상 상자를 받고 다시 도전해요';
    return { ratio, ready: true, html: `<b class="hot">필드 보스 등장!</b> ${fieldWhere(ctx)}에 「${esc(nm)}」${josaIGa(nm)} 나타나요 · ${after}` };
  }
  const left = FIELD_KILL_TARGET - fp.kills;
  return { ratio, ready: false, html: `<b>${fmt(fp.kills)}</b> / ${fmt(FIELD_KILL_TARGET)}마리 · 남은 ${fmt(left)}마리 (1방컷 기준 약 ${span(left * ONE_SHOT_SEC)})` };
}

function fieldCard(ctx) {
  const s = ctx.state;
  const d = ui(ctx);
  const fp = fieldProgress(s);
  const cur = fp.stage.n;
  const st = d.fsView ? fieldStage(d.fsView) : fp.stage;
  const isCur = st.n === cur;
  const boss = st.boss;
  const sk = boss.skill;
  const status = fieldStatus(ctx);
  const chips = Array.from({ length: FIELD_MAX_STAGE }, (_, i) => i + 1).map((n) => {
    const cls = [n < cur ? 'done' : '', n === cur ? 'cur' : '', n === st.n ? 'on' : '', n > fp.best ? 'lock' : ''].filter(Boolean).join(' ');
    return `<button class="fs-chip ${cls}" data-act="fs-view" data-n="${n}" title="${n}단계 ${esc(fieldStage(n).name)}">${n}</button>`;
  }).join('');
  const mons = st.monsters.map((m) => `
      <div class="fs-mon">
        <div class="pic">${mobIcon(m.id, m.arch, 2)}</div>
        <div class="nm">${esc(m.name)}</div>
        <span class="fs-role ${m.role === 'ranged' ? 'ranged' : 'melee'}">${m.role === 'ranged' ? `원거리 · 사거리 ${m.range}` : '근거리'}</span>
        <div class="st"><span>체력 ${fmt(m.hp)}</span><span>공격 ${fmt(m.atk)}</span><span>방어 ${fmt(m.def)}</span></div>
      </div>`).join('');
  const where = isCur
    ? `<div class="fs-prog">
        <div class="time-bar fs-bar"><i data-field-bar style="width:${(status.ratio * 100).toFixed(2)}%"></i></div>
        <div class="dg-status" data-field-status>${status.html}</div>
      </div>`
    : `<div class="dg-status muted">${st.n < cur ? '지나온 단계예요. 처치 수는 지금 단계에서만 세요.' : `${st.n - 1}단계 보스를 쓰러뜨리면 열려요.`}
        <button class="btn ghost small" data-act="fs-view" data-n="${cur}">지금 단계 보기</button></div>`;
  return `
    <div class="dg-card field-stage ${isCur && status.ready ? 'fs-hot' : ''}" style="--fs-tint:${st.theme.grass}">
      <div class="dg-head"><span class="dg-name">${st.n}단계 「${esc(st.name)}」</span>
        <span class="dg-tag">몬스터 Lv.${st.level}${isCur ? ' · 지금 사냥 중' : ' · 미리보기'}</span></div>
      <div class="fs-track">${chips}</div>
      <div class="dg-desc">${esc(st.desc)} 1방컷 기준 1주일(${fmt(FIELD_KILL_TARGET)}마리)을 잡으면 필드 보스가 나타나요.</div>
      ${where}
      <div class="fs-mons">${mons}</div>
      <div class="fs-boss">
        <div class="pic">${mobIcon(boss.id, boss.arch, 2, { crown: boss.crown, horns: boss.horns })}</div>
        <div class="info">
          <div class="nm">필드 보스 「${esc(boss.name)}」</div>
          <div class="st"><span>체력 ${fmt(boss.hp)}</span><span>공격 ${fmt(boss.atk)}</span><span>방어 ${fmt(boss.def)}</span></div>
          <div class="sk"><i class="fs-dot" style="background:${sk.color}"></i><b>${esc(sk.name)}</b> <span class="muted">${sk.cd}초마다</span> ${esc(sk.desc)}</div>
        </div>
      </div>
      <div class="fs-rew">
        <div><span>경험치</span><b>100마리당 ${fmt(st.xpPer100)} EXP</b><small>왕 몬스터는 ${ELITE_WORTH}마리 몫</small></div>
        <div><span>동전</span><b>한 닢 ${st.coin}G</b><small>하루 ${fmt(st.coinCap)}G까지</small></div>
        <div><span>장비 드롭</span><b>마리당 ${pctTxt(st.dropChance * 100)}%</b><small>장비 Lv.${st.itemLevel} 안팎</small></div>
        <div><span>등급 확률</span><b class="fs-rar">${rarityLine(st.weights)}</b></div>
        <div class="wide"><span>보스 보상</span><b>${fmt(st.bossXp)} EXP · ${fmt(st.bossGold)}G · Lv.${st.bossItemLevel} 장비 상자</b><small class="fs-rar">${rarityLine(st.bossWeights)}</small></div>
      </div>
      <div class="dg-btns"><span class="muted small">보스 처치 ${fmt(fp.clears)}회 · 최고 ${fp.best}단계</span></div>
    </div>`;
}

function hub(ctx) {
  const s = ctx.state;
  const d = ui(ctx);
  const cp = combatPower(s);
  const prog = bandProgress(cp);
  const band = prog.band;
  if (!d.tier || d.tier > band) d.tier = band;
  const party = playersById(s.social.party, ctx.today);
  const guild = guildById(s.social.guild);
  const fb = fieldBossStatus(ctx);
  const day = dayStatus(ctx);
  const dg = dayDungeonFor(s.dungeon.day);
  const rate = gemRate(band);
  const boss = raidBoss(d.tier);
  const preview = raidPreview(ctx, d.tier);
  const partyCp = cp + party.reduce((a, p) => a + p.cp, 0);

  const slots = [];
  slots.push(`<div class="pm me">${heroImg({ ...heroStats(s).gear, job: myJob(s) }, 2)}${jobLine(myJob(s))}<div class="nm">${esc(s.profile.name)}</div><div class="cp">${fmt(cp)}</div></div>`);
  for (const p of party) {
    slots.push(`<div class="pm">${face(p, 2)}${jobLine(p.job)}<div class="nm">${esc(p.name)}</div><div class="cp">${fmt(p.cp)}</div>
      <button class="pm-x" data-act="party-kick" data-id="${p.id}" title="내보내기">×</button></div>`);
  }
  for (let i = party.length; i < RAID.partyMax - 1; i++) slots.push(`<button class="pm empty" data-act="party-invite">${uiIcon('plus', 2)}<span>초대</span></button>`);

  const tiers = Array.from({ length: 10 }, (_, i) => i + 1).map((t) => `
    <button class="tier ${t === d.tier ? 'on' : ''}" data-act="raid-tier" data-tier="${t}" ${t > band ? 'disabled' : ''}>${t > band ? uiIcon('lock', 1) : t}</button>`).join('');

  return `
    <div class="dg-power progress-card">
      <div class="row">
        <div class="cp-label">${uiIcon('sword', 2)} 전투력</div>
        <div class="cp-value">${fmt(cp)}</div>
        <div class="band-badge">${band}단계</div>
      </div>
      <div class="band-bar"><i style="width:${(prog.ratio * 100).toFixed(1)}%"></i></div>
      <div class="sub">${prog.next ? `${band + 1}단계까지 ${fmt(prog.next - cp)} · 레벨과 장비로 올라가요` : '최고 단계예요!'}</div>
      <div class="gem-row">${GEM_ORDER.map((k) => `<span class="gem" title="${GEMS[k].label}">${gemIcon(k, 2)}<b>${fmt(s.gems[k] || 0)}</b></span>`).join('')}</div>
    </div>

    <div class="section-title">${uiIcon('party', 1)} 파티 <span class="muted">${party.length + 1}/${RAID.partyMax} · 합계 전투력 ${fmt(partyCp)}</span>
      ${party.length ? '<button class="btn ghost small push" data-act="party-disband">해산</button>' : ''}</div>
    <div class="party-row">${slots.join('')}</div>
    <div class="guild-row">${uiIcon('crown', 1)} 길드: ${guild ? `<b style="color:${guild.color}">${esc(guild.name)}</b>` : '<span class="muted">없음</span>'}
      <button class="btn ghost small push" data-act="guild-open">${guild ? '길드 정보' : '길드 찾기'}</button></div>

    <div class="section-title">${uiIcon('sword', 1)} 사냥터 <span class="muted">${fieldWhere(ctx)}에서 용사가 늘 사냥해요</span></div>
    ${fieldCard(ctx)}

    <div class="section-title">${uiIcon('dungeon', 1)} 던전</div>

    <div class="dg-card fb ${fb.hot ? 'hot' : ''}">
      <div class="dg-head"><span class="dg-name">필드 보스</span><span class="dg-tag">매일 오후 9시 · 5분 · 20명</span></div>
      <div class="dg-desc">${esc(FIELD_BOSS.name)}를 함께 공격하고, 딜 누적 순위대로 보상을 받아요. 파티는 4명까지 함께 입장.</div>
      <div class="dg-status" data-fb-status>${fb.text}</div>
      <div class="dg-btns">
        <button class="btn ${fb.hot ? 'primary' : ''}" data-act="${fb.act}" ${fb.disabled ? 'disabled' : ''} data-fb-btn>${fb.btn}</button>
        <button class="btn ghost small" data-act="fb-practice">연습하기</button>
        <button class="btn ghost small" data-act="fb-rewards">순위 보상</button>
      </div>
    </div>

    <div class="dg-card day">
      <div class="dg-head"><span class="dg-name">요일 던전 · ${esc(dg.name)}</span><span class="dg-tag">하루 1시간</span></div>
      <div class="dg-desc">${dg.gems.length > 1 ? '일요일은 6가지 보석이 모두 나와요!' : `오늘은 ${GEMS[dg.gems[0]].label}가 나와요.`} 들어가 있는 동안 용사가 자동으로 사냥해요 (1분에 보석 ${rate.toFixed(1)}개).</div>
      <div class="dg-gems">${dg.gems.map((k) => gemIcon(k, 2)).join('')}</div>
      <div class="time-bar"><i style="width:${((day.used / DAY_DUNGEON.dailySec) * 100).toFixed(1)}%"></i></div>
      <div class="dg-status" data-day-status>${day.active ? `<b class="hot">사냥 중</b> · 남은 시간 ${clock(day.left)}` : day.left > 0 ? `오늘 남은 시간 ${clock(day.left)}` : '오늘 시간을 모두 썼어요 · 내일 다시 열려요'}</div>
      <div class="dg-btns">
        ${day.active ? '<button class="btn primary" data-act="day-view">사냥 보기</button>' : `<button class="btn primary" data-act="day-enter" ${day.left <= 0 ? 'disabled' : ''}>입장</button>`}
        <span class="dg-week">${WEEKDAYS_KO.map((w, i) => `<i class="${DAY_DUNGEONS[i].key === dg.key ? 'on' : ''}" title="${esc(DAY_DUNGEONS[i].name)}">${w}</i>`).join('')}</span>
      </div>
    </div>

    <div class="dg-card raid">
      <div class="dg-head"><span class="dg-name">레이드</span><span class="dg-tag">${uiIcon('ticket', 1)} 입장권 <b>${s.raid.tickets}</b>/${RAID.ticketMax} · 매일 +1</span></div>
      <div class="dg-desc">파티로 레이드 보스를 토벌하면 레이드 보물상자(레이드 전용 장비·골드·보석)를 받아요. 성공할 때만 입장권을 써요.</div>
      <div class="tiers">${tiers}</div>
      <div class="raid-boss"><b>${d.tier}단계 · ${esc(boss.name)}</b><span class="muted">권장 전투력 ${fmt(boss.recommended)} (4인 합계)</span></div>
      <div class="dg-status ${preview.cls}">${preview.text}</div>
      <div class="dg-btns">
        ${s.raid.session ? '<button class="btn primary" data-act="raid-view">전투 보기</button>' : `<button class="btn primary" data-act="raid-start" ${s.raid.tickets < 1 ? 'disabled' : ''}>토벌 시작</button>`}
        <span class="muted small">최고 기록 ${s.stats.raidBest ? `${s.stats.raidBest}단계` : '-'} · 토벌 ${s.raid.clears}회</span>
      </div>
    </div>`;
}

/* ── 전투 화면 공통 ─────────────────────────────── */

function battleShell({ title, timerId, sub = '', board = true, skill = true, back = '← 던전', giveUp = false, where = '필드' }) {
  return `
    <div class="dg-battle">
      <div class="dg-bar">
        <button class="btn ghost small" data-act="dg-back">${back}</button>
        <b class="title">${title}</b>
        <span class="timer" id="${timerId}">-:--</span>
      </div>
      <div class="boss-hp"><span class="nm" id="dg-boss-name"></span><div class="bar"><i id="dg-hp"></i></div><span class="pct" id="dg-hp-pct"></span></div>
      <div class="dg-pad" id="dg-pad"><b>눌러서 공격!</b><span>전투 모습은 ${where}에서 보여요</span></div>
      <div class="dg-me">
        <div class="mine">내 피해 <b id="dg-mydmg">0</b>${sub}</div>
        ${giveUp ? '<button class="btn ghost small" data-act="raid-giveup">포기</button>' : ''}
        ${skill ? '<button class="btn gold" data-act="dg-skill" id="dg-skill">필살기</button>' : ''}
      </div>
      <div class="dg-log-title">전투 기록</div>
      <ol class="dg-log" id="dg-log"></ol>
      ${board ? '<ol class="dg-board" id="dg-board"></ol>' : ''}
    </div>`;
}

/** 초당 피해 누적합 */
function prefixOf(arr) {
  const p = new Array(arr.length + 1);
  p[0] = 0;
  for (let i = 0; i < arr.length; i++) p[i + 1] = p[i] + arr[i];
  return p;
}

/**
 * 보스전 실시간 진행 (필드 보스·레이드 공통). 그림은 필드에서, 여기는 결과 값과 시간별 기록.
 * members: [{ id, name, cp, gear, isMe, party, kit }], seriesSeed, fromSec(내가 들어온 초), T, startAt(전투 0초 시각)
 * kit = 자동 시전 스킬 묶음 (자동 공격 피해에 더해지고, 내 시전은 기록에 한 줄씩 남는다)
 * bossId: 레이드 단계(1~10) 또는 'field' — 보스의 고유 스킬 2개 (필드와 같은 시각에 쓴다)
 */
function runBossFight(el, ctx, { key, members, seriesSeed, fromSec, T, startAt, hp, boss, bossId, theme, rules, onEnd, rankLabel, skillName = '필살기', travel = true, practice = false }) {
  const inp = inputFor(ctx, key);
  const meIdx = members.findIndex((m) => m.isMe);
  // 보스 피해 옵션은 내 자동 공격과 터치 · 필살기에 모두 곱한다 (전투 결과 계산과 같게)
  const bossMult = 1 + (members[meIdx].bossBonus || 0);
  // 초당 피해 = 자동 공격 + 자동 시전 (전투 결과 계산과 같은 값 · 보스 피해 옵션은 나에게만)
  const fights = members.map((m) => memberFight(`${seriesSeed}|${m.id}`, m, T, m.isMe ? fromSec : 0));
  const series = fights.map((f) => f.series);
  const casts = fightCasts(fights);
  const myCasts = fights[meIdx].casts.map((c) => ({ ...c, name: (autoSkillOf(c.job) || { name: '자동 시전' }).name }));
  const prefix = series.map(prefixOf);
  const myDps = dpsOf(members[meIdx].cp);
  const tapDmg = myDps * TAP_MULT * bossMult;
  const skillDmg = myDps * (members[meIdx].skillMult || SKILL_MULT) * bossMult;
  // 내 첫 공격 시각: 이때까지 '이동 n초' (필드의 용사도 이때 보스 앞에 도착해 첫 공격)
  const arriveAt = travel ? startAt + fromSec * 1000 : 0;
  const skills = bossSkills(bossId);
  // 필드도 이 터치 · 필살기 피해를 같이 본다. 연습은 상태에 없는 전투라 장소 정보도 넘긴다
  const fight = { key, inp, tapDmg, skillDmg, tap: () => tap(), ended: false, practice: null };
  if (practice) {
    fight.practice = {
      kind: 'fieldBoss', key, name: '필드 보스 연습', gate: 'arena', theme: { ...theme, accent: '#ffd447' },
      boss: { name: boss.name, color: boss.color, crown: boss.crown, horns: boss.horns, skills }, hp, T, startAt, fromSec, arriveAt: startAt + fromSec * 1000,
      series, casts, allies: members.filter((m) => m.party && !m.isMe).slice(0, 3),
    };
  }
  window.__calendarRpgFight = fight;
  // Windows: 위젯 창과 작업표시줄 필드는 다른 창이라 따로 알려 준다
  let practiceSent = false;
  const pushFight = () => {
    if (!ctx.api || !ctx.api.reportFight) return;
    const msg = { key, extra: inp.taps * tapDmg + inp.skills * skillDmg, ended: fight.ended };
    if (fight.practice && !practiceSent) { msg.practice = fight.practice; practiceSent = true; }
    ctx.api.reportFight(msg);
  };
  pushFight();
  const dmgAt = (i, t) => {
    const k = Math.max(0, Math.min(T, Math.floor(t)));
    let v = prefix[i][k] + (k < T ? series[i][k] * Math.max(0, Math.min(1, t - k)) : 0);
    if (i === meIdx) v += inp.taps * tapDmg + inp.skills * skillDmg;
    return v;
  };
  let ended = false;
  const nowSec = () => (Date.now() - startAt) / 1000;
  const addExtra = (t, d) => {
    const k = Math.max(0, Math.min(T, Math.floor(t)));
    inp.extraBySec[k] = (inp.extraBySec[k] || 0) + d;
  };
  const tap = () => {
    const t = nowSec();
    if (ended || t < fromSec || t >= T) return;
    const now = Date.now();
    inp.tapTimes = inp.tapTimes.filter((x) => now - x < 1000);
    if (inp.tapTimes.length >= rules.tapsPerSecMax) return;
    inp.tapTimes.push(now);
    inp.taps += 1;
    addExtra(t, tapDmg);
    scene.hit(tapDmg, { mine: true, input: true });
    sfx('hit');
    pushFight();
  };
  const scene = padScene(el.querySelector('#dg-pad'), tap);
  scene.start();
  const skillBtn = el.querySelector('#dg-skill');
  const skill = () => {
    const t = nowSec();
    if (ended || t < fromSec || t >= T) return;
    if (Date.now() - inp.lastSkill < rules.skillCooldownSec * 1000) return;
    inp.lastSkill = Date.now();
    inp.skills += 1;
    addExtra(t, skillDmg);
    inp.skillLog.push({ sec: Math.floor(t), dmg: skillDmg });
    scene.hit(skillDmg, { mine: true, big: true, input: true });
    sfx('levelup');
    pushFight();
  };
  if (skillBtn) skillBtn.addEventListener('click', skill);
  el.querySelector('#dg-boss-name').textContent = boss.name;
  const logEl = el.querySelector('#dg-log');
  let logSig = '';
  /** 초마다 모두의 피해 합(자동 공격 + 내 터치 · 필살기) → 체력 75 · 50 · 25% · 토벌 시각 */
  const renderLog = (t, left) => {
    if (!logEl) return;
    const rows = [];
    if (t < fromSec) {
      rows.push({ t: null, cls: 'wait', html: `보스에게 가는 중… <b>${Math.max(1, Math.ceil(fromSec - t))}초</b> 뒤 첫 공격` });
    } else {
      const now = Math.min(T, Math.floor(t));
      const marks = [0.75, 0.5, 0.25, 0];
      let mi = 0;
      let extra = 0;
      let killedSec = null;
      // 늦게 합류했으면 그전에 지난 표시는 따로 적지 않고 '몇 %에서 합류'로
      const mark = (sec, remain) => {
        while (mi < marks.length && remain <= hp * marks[mi]) {
          if (marks[mi] === 0) killedSec = Math.max(sec, fromSec);
          else if (sec >= fromSec) rows.push({ t: sec, cls: 'hp', html: `보스 체력 ${Math.round(marks[mi] * 100)}%` });
          mi += 1;
        }
      };
      // 다 지난 초는 그 초 끝의 체력, 지금 초는 지금 체력
      for (let sec = 0; sec < now && mi < marks.length; sec++) {
        extra += inp.extraBySec[sec] || 0;
        let total = extra;
        for (let i = 0; i < prefix.length; i++) total += prefix[i][sec + 1];
        mark(sec, hp - total);
      }
      if (t < T) mark(now, left);
      let before = 0;
      for (let i = 0; i < prefix.length; i++) before += prefix[i][Math.min(T, Math.max(0, Math.floor(fromSec)))];
      const joinPct = Math.round(Math.max(0, hp - before) / hp * 100);
      rows.push({ t: fromSec, cls: 'start', html: fromSec > 0 && joinPct < 100 ? `전투 합류! 보스 체력 ${joinPct}%에서 시작` : '전투 시작! 용사가 공격해요' });
      for (const x of bossSkillTimes(bossId, fromSec, killedSec != null ? killedSec : now + 1)) {
        const col = x.skill.color === 'rainbow' ? 'linear-gradient(90deg,#ff4d6d,#ffd447,#4aa8ff)' : x.skill.color;
        rows.push({ t: x.sec, cls: 'boss', html: `<i class="dot" style="background:${col}"></i>보스의 「${esc(x.skill.name)}」!` });
      }
      for (const u of inp.skillLog) rows.push({ t: u.sec, cls: 'me', html: `${esc(skillName)}! <b>+${fmt(u.dmg)}</b>` });
      const castUntil = killedSec != null ? killedSec : now;
      for (const c of myCasts) {
        if (c.sec < fromSec || c.sec > castUntil) continue;
        rows.push({ t: c.sec, cls: 'auto', html: `자동 시전 「${esc(c.name)}」 <b>+${fmt(c.dmg)}</b>` });
      }
      if (killedSec != null) rows.push({ t: killedSec, cls: 'win', html: '보스 토벌!' });
      else if (t >= T) rows.push({ t: T, cls: 'end', html: '시간 종료' });
      const rank = { win: 0, end: 0, me: 1, auto: 2, boss: 3, hp: 4, start: 9 };
      rows.sort((a, b) => b.t - a.t || (rank[a.cls] ?? 5) - (rank[b.cls] ?? 5));
    }
    const html = logRows(rows);
    if (html === logSig) return;
    logSig = html;
    logEl.innerHTML = html;
  };
  const tick = () => {
    const t = nowSec();
    const tt = Math.max(0, Math.min(T, t));
    let total = 0;
    const dmg = members.map((m, i) => {
      const v = dmgAt(i, tt);
      total += v;
      return v;
    });
    const left = Math.max(0, hp - total);
    const pct = (left / hp) * 100;
    el.querySelector('#dg-hp').style.width = `${pct.toFixed(2)}%`;
    el.querySelector('#dg-hp-pct').textContent = `${pct.toFixed(1)}%`;
    const travelLeft = (arriveAt - Date.now()) / 1000;
    el.querySelector(`#${rules.timerId}`).textContent = travelLeft > 0 ? `이동 ${Math.ceil(travelLeft)}초` : clock(T - tt);
    const order = members.map((m, i) => ({ m, d: dmg[i] })).sort((a, b) => b.d - a.d);
    const myRank = order.findIndex((x) => x.m.isMe) + 1;
    el.querySelector('#dg-mydmg').textContent = fmt(dmg[meIdx]);
    const rankEl = el.querySelector('#dg-myrank');
    if (rankEl) rankEl.textContent = myRank;
    if (skillBtn) {
      const cd = Math.max(0, rules.skillCooldownSec - (Date.now() - inp.lastSkill) / 1000);
      skillBtn.disabled = cd > 0 || t < fromSec || ended;
      skillBtn.textContent = cd > 0 ? `${skillName} ${Math.ceil(cd)}` : skillName;
    }
    const board = el.querySelector('#dg-board');
    if (board) {
      const rows = order.slice(0, 5);
      if (!rows.some((x) => x.m.isMe)) rows.push(order[myRank - 1]);
      board.innerHTML = rows.map((x) => {
        const r = order.indexOf(x) + 1;
        return `<li class="${x.m.isMe ? 'me' : ''} ${x.m.party && !x.m.isMe ? 'party' : ''}"><span class="r">${r}</span><span class="n">${esc(x.m.isMe ? `${x.m.name} (나)` : x.m.name)}</span><span class="d">${fmt(x.d)}</span><span class="p">${((x.d / hp) * 100).toFixed(1)}%</span></li>`;
      }).join('');
    }
    renderLog(t, left);
    if (!ended && (left <= 0 || t >= T)) {
      ended = true;
      fight.ended = true;
      pushFight();
      if (left <= 0) scene.defeat();
      onEnd({ killed: left <= 0, inp, t: tt, myRank, rankLabel });
    }
  };
  const timer = setInterval(tick, 200);
  tick();
  live = { key, stop() { clearInterval(timer); scene.stop(); } };
}

/* ── 필드 보스 ─────────────────────────────── */

const FB_THEME = { sky: ['#1b1433', '#3d2a5c'], ground: '#4a3b6b' };

function fieldBossBattle(el, ctx, practice) {
  const s = ctx.state;
  const d = ui(ctx);
  let room;
  let startAt;
  let fromSec;
  let key;
  if (practice) {
    const st = heroStats(s);
    room = fieldBossRoom({
      day: ctx.today,
      me: { name: s.profile.name, cp: combatPower(s), level: st.level, gear: myGear(s), skillMult: st.skill.mult, bossBonus: st.bossBonus || 0, kit: st.kit },
      party: playersById(s.social.party, ctx.today),
      practice: true,
    });
    startAt = d.practiceStart;
    fromSec = 0;
    key = `fbp:${startAt}`;
  } else {
    room = fieldBossRoomFor(s);
    room.members[0].gear = myGear(s);
    startAt = fieldBossWindow(s.fieldBoss.enteredAt).openAt;
    fromSec = s.fieldBoss.enteredSec;
    key = `fb:${s.fieldBoss.enteredAt}`;
  }
  runBossFight(el, ctx, {
    key,
    members: room.members,
    seriesSeed: room.seed,
    fromSec,
    T: room.durationSec,
    startAt,
    hp: room.hp,
    boss: { name: FIELD_BOSS.name, color: 'gold', crown: true, horns: false },
    bossId: 'field',
    theme: FB_THEME,
    skillName: heroStats(s).skill.name,
    rules: { ...FIELD_BOSS, timerId: 'dg-timer' },
    practice,
    onEnd: ({ inp, t }) => {
      setTimeout(async () => {
        stopLive();
        d.mode = null;
        if (practice) {
          const sim = simulateFieldBoss(room, { enteredSec: 0, reportSec: t, taps: inp.taps, skills: inp.skills });
          showFieldBossResult(ctx, { ...sim.me, rank: sim.me.rank, damage: sim.me.damage, total: sim.total, killed: sim.killed, endSec: sim.endSec, hp: sim.hp, top: sim.ranking.slice(0, 5) }, true);
          ctx.rerender(true);
          return;
        }
        settleOnce(key, async () => {
          const res = await ctx.act('fieldBoss/finish', { taps: inp.taps, skills: inp.skills });
          const ev = res.ok && res.events.find((e) => e.type === 'fieldBossResult');
          ctx.rerender(true);
          if (ev) showFieldBossResult(ctx, ev, false);
        });
      }, 1400);
    },
  });
}

function showFieldBossResult(ctx, r, practice) {
  const reward = r.reward;
  const item = r.item || (reward && reward.itemId ? ctx.state.inventory.find((it) => it.id === reward.itemId) : null);
  const top = (r.top || []).map((m, i) => `<li class="${m.isMe ? 'me' : ''}"><span class="r">${i + 1}</span><span class="n">${esc(m.isMe ? `${m.name} (나)` : m.name)}</span><span class="d">${fmt(m.damage)}</span></li>`).join('');
  const rewards = practice ? '<div class="muted">연습이라 보상은 없어요. 오후 9시에 진짜 보스가 나타나요!</div>' : `
    <div class="reward-list">
      <div>${uiIcon('coin', 2)} 골드 <b>+${fmt(reward.gold)}</b></div>
      <div class="gems">${gemList(reward.gems)}</div>
      ${item ? `<button class="btn small fb-chest" data-a="chest">${chestIcon('gold', 2)} 보상 상자 열기</button>` : ''}
    </div>`;
  openModal(`
    <div class="dg-result">
      <div class="muted">${practice ? '필드 보스 연습 결과' : `필드 보스 결과 · ${esc(reward.label)} 보상`}</div>
      <div class="rank-big">${r.rank}<small>위 / ${FIELD_BOSS.mapSize}명</small></div>
      <div class="muted">내 피해 ${fmt(r.damage)} (보스 체력의 ${((r.damage / r.hp) * 100).toFixed(1)}%) · ${r.killed ? `보스 처치! ${clock(r.endSec)}` : '보스가 도망쳤어요'}</div>
      ${rewards}
      <ol class="mini-board">${top}</ol>
      <div class="modal-actions"><span class="spacer"></span><button class="btn primary" data-a="ok" autofocus>확인</button></div>
    </div>`, (el, close) => {
    // 보상 장비는 상자로: 확인을 눌러도 열어 보고 닫힌다
    const chest = () => {
      close();
      if (item && !practice) openChest(ctx, { kind: 'gold', title: '필드 보스 보상 상자', sub: `${r.rank}위 · ${reward.label} 보상`, items: [item] });
    };
    const btn = el.querySelector('[data-a=chest]');
    if (btn) btn.addEventListener('click', chest);
    el.querySelector('[data-a=ok]').addEventListener('click', chest);
  });
  sfx(practice ? 'check' : 'loot');
}

function showRewardTable() {
  const rows = FIELD_BOSS_REWARDS.map((r) => `<tr><td>${r.label}</td><td>${r.gold}G~</td><td>보석 ${r.gems}</td><td>${r.weights ? `${r.item >= 1 ? '장비 1개' : `장비 ${Math.round(r.item * 100)}%`} (${r.weights.legendary ? `전설 ${r.weights.legendary}%` : ''})` : '-'}</td></tr>`).join('');
  openModal(`<h3>${uiIcon('trophy', 1)} 필드 보스 순위 보상</h3>
    <table class="reward-table"><tr><th>순위</th><th>골드</th><th>보석</th><th>장비</th></tr>${rows}</table>
    <p class="muted small">골드는 전투력 단계마다 15%씩 늘어요. 입장하면 끝날 때까지 자동으로 싸우고, 화면을 누르거나 필살기를 쓰면 피해가 커져요.</p>
    <div class="modal-actions"><span class="spacer"></span><button class="btn primary" data-a="ok" autofocus>확인</button></div>`,
  (el, close) => el.querySelector('[data-a=ok]').addEventListener('click', close));
}

/* ── 레이드 ─────────────────────────────── */

const RAID_THEMES = {
  green: { sky: ['#0f2418', '#24553a'], ground: '#3f7a43' },
  poison: { sky: ['#1a1428', '#3a2a4a'], ground: '#4f6a2f' },
  red: { sky: ['#2a0f14', '#6b1d22'], ground: '#8a3a2a' },
  frost: { sky: ['#0f2236', '#3a6f99'], ground: '#9fc9e0' },
  metal: { sky: ['#1a1d24', '#454b59'], ground: '#6a707f' },
  gold: { sky: ['#2a210f', '#6b5422'], ground: '#a3823a' },
  abyss: { sky: ['#050b1c', '#12244d'], ground: '#1f3a6b' },
  shadow: { sky: ['#0c0814', '#2a1840'], ground: '#3a2a52' },
  rainbow: { sky: ['#2b1d4a', '#7a4a6e'], ground: '#6b5aa8' },
};

function raidBattle(el, ctx) {
  const s = ctx.state;
  const d = ui(ctx);
  const ses = s.raid.session;
  const boss = raidBoss(ses.tier);
  const members = [
    { id: 'me', name: s.profile.name, cp: ses.cp, isMe: true, party: true, gear: myGear(s), skillMult: ses.skillMult, bossBonus: ses.bossBonus || 0, kit: ses.kit || null },
    ...playersById(ses.party || [], s.raid.day).map((p) => ({ ...p, party: true, kit: botKit(p.jobPath) })),
  ];
  runBossFight(el, ctx, {
    key: `raid:${ses.startedAt}`,
    members,
    seriesSeed: `${s.profile.seed}|raid|${ses.startedAt}`,
    fromSec: 0,
    T: RAID.durationSec,
    startAt: ses.fightAt || ses.startedAt,
    hp: boss.hp,
    boss: { name: `${ses.tier}단계 · ${boss.name}`, color: boss.color, crown: boss.crown, horns: boss.horns },
    bossId: ses.tier,
    theme: RAID_THEMES[boss.color] || RAID_THEMES.green,
    skillName: heroStats(s).skill.name,
    rules: { ...RAID, timerId: 'dg-timer' },
    onEnd: ({ inp }) => {
      setTimeout(async () => {
        stopLive();
        d.mode = null;
        settleOnce(`raid:${ses.startedAt}`, async () => {
          const res = await ctx.act('raid/finish', { taps: inp.taps, skills: inp.skills });
          const ev = res.ok && res.events.find((e) => e.type === 'raidResult');
          ctx.rerender(true);
          if (ev) showRaidResult(ctx, ev);
        });
      }, 1400);
    },
  });
}

function showRaidResult(ctx, ev) {
  if (!ev.win) {
    if (ev.giveUp) {
      toast('레이드를 포기했어요. 입장권은 그대로예요.');
      return;
    }
    const pct = ev.hp ? Math.min(99.9, (ev.total / ev.hp) * 100) : 0;
    openModal(`
      <div class="dg-result fail">
        <div class="muted">${ev.tier}단계 · ${esc(ev.boss)}</div>
        <div class="rank-big">토벌 실패</div>
        <div class="muted">보스 체력의 ${pct.toFixed(1)}%를 깎았어요. 입장권은 그대로예요.</div>
        <ul class="tips"><li>파티원을 초대하면 함께 싸워요 (최대 4명)</li><li>전투 중 화면을 누르고 필살기를 쓰면 피해가 커져요</li><li>장비를 바꾸거나 레벨을 올려 전투력을 높여 보세요</li></ul>
        <div class="modal-actions"><span class="spacer"></span><button class="btn primary" data-a="ok" autofocus>확인</button></div>
      </div>`, (el, close) => el.querySelector('[data-a=ok]').addEventListener('click', close));
    sfx('hurt');
    return;
  }
  // 레이드 보물상자: 상자 개봉 연출 → 장비 카드 · 골드 · 경험치 · 보석
  const c = ev.chest;
  sfx('levelup');
  openChest(ctx, {
    kind: 'raid',
    title: `${ev.tier}단계 · ${ev.boss} 토벌!`,
    sub: `${ev.sec}초 만에 쓰러뜨렸어요 · 레이드 보물상자`,
    items: c.items,
    gold: c.gold,
    xp: c.xp,
    gems: c.gems,
  });
}

/* ── 요일 던전 ─────────────────────────────── */

/** 요일 던전: 몇 마리 잡았는지 · 보석을 언제 얼마나 얻었는지 시간별로 (사냥 모습은 필드에서) */
function dayBattle(el, ctx) {
  let leaving = false;
  let logSig = '';
  const tick = () => {
    const s = ctx.state;
    const d = s.dungeon;
    const dg = dayDungeonFor(d.day);
    const st = dayStatus(ctx);
    el.querySelector('#dd-left').textContent = `남은 ${clock(st.left)}`;
    const bar = el.querySelector('#dd-bar');
    if (bar) bar.style.width = `${((st.used / DAY_DUNGEON.dailySec) * 100).toFixed(2)}%`;
    const set = (sel, v) => { const n = el.querySelector(sel); if (n) n.innerHTML = v; };
    const rows = [];
    if (!d.activeSince) {
      set('#dd-kills', fmt(d.kills || 0));
      set('#dd-kills-l', '지난 사냥 처치');
      set('#dd-count', `${d.count}`);
      set('#dd-count-l', '오늘 받은 보석');
      set('#dd-time', clock(d.usedSec));
      set('#dd-time-l', '오늘 사냥');
      rows.push({ t: null, cls: 'wait', html: st.left > 0 ? '입장하면 용사가 던전으로 걸어가 사냥을 시작해요. 잡은 수와 얻은 보석이 시간별로 쌓여요.' : '오늘 사냥 시간을 모두 썼어요. 내일 다시 열려요.' });
    } else {
      const elapsed = Math.max(0, (Date.now() - d.activeSince) / 1000);
      const leftSec = Math.max(0, DAY_DUNGEON.dailySec - d.usedSec);
      const e = Math.min(elapsed, leftSec);
      const drops = dungeonDrops(d.day, powerBand(combatPower(s)), { count: d.count, frac: d.frac }, leftSec);
      const got = drops.filter((x) => x.sec <= e);
      const kills = d.kills || 0;
      set('#dd-kills', fmt(kills));
      set('#dd-kills-l', '처치');
      set('#dd-count', `+${got.length}`);
      set('#dd-count-l', '얻은 보석');
      // 기록 시각 · 보석 계산과 같은 기준 (입장한 때부터, 걸어가는 4초 포함)
      set('#dd-time', clock(e));
      set('#dd-time-l', '사냥 시간');
      const km = Array.isArray(d.killMin) ? d.killMin : [];
      const mins = Math.floor(e / 60);
      if (e < leftSec) {
        const next = drops.find((x) => x.sec > e);
        rows.push({ t: null, cls: 'now', html: elapsed < 4 ? `${esc(dg.name)}${josaRo(dg.name)} 걸어가는 중… <b>${Math.ceil(4 - elapsed)}초</b>` : `처치 <b>${km[mins] || 0}</b>마리${next ? ` · 다음 보석까지 ${clock(next.sec - e)}` : ''}` });
      }
      for (let m = mins - 1; m >= 0; m--) {
        const gs = got.filter((x) => x.sec > m * 60 && x.sec <= (m + 1) * 60);
        rows.push({ t: (m + 1) * 60, cls: gs.length ? 'gem' : '', html: `처치 <b>${km[m] || 0}</b>마리${gs.length ? ` · ${gemSummary(gs)}` : ''}` });
      }
      if (elapsed >= 4) rows.push({ t: 4, cls: 'start', html: `${esc(dg.name)} 도착 · 사냥 시작` });
      rows.push({ t: 0, cls: 'start', html: '출발!' });
      if (st.active && st.left <= 0 && !leaving) {
        leaving = true;
        leave(ctx);
      }
    }
    const html = logRows(rows, 70);
    if (html !== logSig) {
      logSig = html;
      const logEl = el.querySelector('#dd-log');
      if (logEl) logEl.innerHTML = html;
    }
  };
  const timer = setInterval(tick, 500);
  tick();
  live = { key: `day:${ctx.state.dungeon.day}`, stop() { clearInterval(timer); } };
}

function josaRo(word) {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  if (code < 0 || code > 11171) return '로';
  const jong = code % 28;
  return jong === 0 || jong === 8 ? '로' : '으로';
}

async function leave(ctx) {
  stopLive();
  ui(ctx).mode = null;
  const res = await ctx.act('dungeon/leave', {});
  ctx.rerender(true);
  const ev = res.ok && res.events.find((e) => e.type === 'dungeonResult');
  if (ev) {
    if (ev.count) sfx('coin');
    const kills = ev.kills ? ` · 처치 ${fmt(ev.kills)}마리` : '';
    toast(ev.count ? `${esc(ev.name)}: ${gemList(ev.gems)}${kills} (${Math.max(1, Math.floor(ev.sec / 60))}분 사냥)` : `${esc(ev.name)}: 1분 이상 사냥하면 보석이 나와요${kills}`, { life: 3600 });
  }
}

function dayShell(ctx) {
  const s = ctx.state;
  const dg = dayDungeonFor(s.dungeon.day);
  const band = powerBand(combatPower(s));
  const active = Boolean(s.dungeon.activeSince);
  return `
    <div class="dg-battle day">
      <div class="dg-bar">
        <button class="btn ghost small" data-act="dg-back">← 던전</button>
        <b class="title">${esc(dg.name)}</b>
        <span class="timer" id="dd-left">-:--</span>
      </div>
      <div class="time-bar"><i id="dd-bar"></i></div>
      <div class="dd-stats">
        <div class="st"><b id="dd-kills">0</b><span id="dd-kills-l">처치</span></div>
        <div class="st gems"><b><span class="ic">${dg.gems.slice(0, 3).map((k) => gemIcon(k, 1)).join('')}</span><span id="dd-count">+0</span></b><span id="dd-count-l">얻은 보석</span></div>
        <div class="st"><b id="dd-time">0:00</b><span id="dd-time-l">사냥 시간</span></div>
      </div>
      <div class="dg-log-title">시간별 기록${active ? `<span>사냥 모습은 ${fieldWhere(ctx)}에서 보여요</span>` : ''}</div>
      <ol class="dg-log" id="dd-log"></ol>
      <div class="dd-info">
        <div class="muted small">1분마다 보석 ${gemRate(band).toFixed(1)}개 (전투력 ${band}단계) · 앱을 닫아도 사냥은 계속돼요 · 하루 최대 1시간</div>
        <div class="dg-btns">${active ? '<button class="btn primary block" data-act="day-leave">나가서 보석 받기</button>' : '<button class="btn primary block" data-act="day-enter">입장</button>'}</div>
      </div>
    </div>`;
}

/* ── 파티 · 길드 창 ─────────────────────────────── */

function openInvite(ctx) {
  const draw = (el) => {
    const s = ctx.state;
    const cp = combatPower(s);
    const inParty = new Set(s.social.party);
    const full = s.social.party.length >= RAID.partyMax - 1;
    const guildList = s.social.guild ? guildMembers(s.social.guild, ctx.today).slice(0, 8) : [];
    const online = onlinePlayers(cp, ctx.today, new Date().getHours(), { count: 10, exclude: guildList.map((p) => p.id) });
    const row = (p) => {
      const g = guildById(p.guild);
      return `<div class="pl-row">${face(p, 1)}<div class="pl-info">${jobLine(p.job)}<b>${esc(p.name)}</b><span class="muted">Lv.${p.level} · 전투력 ${fmt(p.cp)}${g ? ` · ${esc(g.name)}` : ''}</span></div>
        ${inParty.has(p.id) ? '<span class="muted small">파티원</span>' : `<button class="btn small primary" data-inv="${p.id}" ${full ? 'disabled' : ''}>초대</button>`}</div>`;
    };
    el.querySelector('.pl-list').innerHTML = `
      ${guildList.length ? `<div class="section-title">${uiIcon('crown', 1)} 길드원</div>${guildList.map(row).join('')}` : ''}
      <div class="section-title">${uiIcon('party', 1)} 지금 접속 중 (내 전투력 근처)</div>${online.map(row).join('')}`;
    el.querySelector('.pl-count').textContent = `${s.social.party.length + 1}/${RAID.partyMax}`;
  };
  openModal(`<h3>${uiIcon('party', 1)} 파티 초대 <span class="pl-count muted"></span></h3>
    <p class="muted small" style="margin:0 0 6px">지금은 계정 서버 연결 전이라 가상 플레이어와 파티를 맺어요. 파티원은 필드 보스·레이드에 함께 들어가요.</p>
    <div class="pl-list"></div>
    <div class="modal-actions"><span class="spacer"></span><button class="btn primary" data-a="ok">완료</button></div>`, (el, close) => {
    draw(el);
    el.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-inv]');
      if (b) {
        const res = await ctx.act('party/invite', { id: b.dataset.inv });
        if (res.ok) { sfx('check'); draw(el); }
      }
      if (e.target.closest('[data-a=ok]')) close();
    });
  });
}

export function openGuilds(ctx) {
  const draw = (el) => {
    const s = ctx.state;
    el.querySelector('.gd-list').innerHTML = GUILDS.map((g) => {
      const n = guildMembers(g.id, ctx.today).length + (s.social.guild === g.id ? 1 : 0);
      const mine = s.social.guild === g.id;
      return `<div class="pl-row gd ${mine ? 'mine' : ''}"><span class="gd-dot" style="background:${g.color}"></span><div class="pl-info"><b>${esc(g.name)}</b><span class="muted">${esc(g.motto)} · ${n}명</span></div>
        ${mine ? '<button class="btn small ghost" data-leave="1">탈퇴</button>' : `<button class="btn small primary" data-join="${g.id}">가입</button>`}</div>`;
    }).join('');
  };
  openModal(`<h3>${uiIcon('crown', 1)} 길드</h3>
    <p class="muted small" style="margin:0 0 6px">길드원끼리 길드 채팅을 하고 파티를 맺을 수 있어요. 길드 만들기·일정 취합은 계정 서버가 생기면 열려요.</p>
    <div class="gd-list"></div>
    <div class="modal-actions"><span class="spacer"></span><button class="btn primary" data-a="ok">닫기</button></div>`, (el, close) => {
    draw(el);
    el.addEventListener('click', async (e) => {
      const j = e.target.closest('[data-join]');
      if (j) {
        if (ctx.state.social.guild && !(await confirmDialog('지금 길드를 떠나 새 길드에 가입할까요?', { ok: '가입' }))) return;
        const res = await ctx.act('guild/join', { id: j.dataset.join });
        if (res.ok) { sfx('check'); toast(`${esc(guildById(j.dataset.join).name)} 길드에 가입했어요!`); }
        openGuilds(ctx);
        return;
      }
      if (e.target.closest('[data-leave]')) {
        await ctx.act('guild/leave', {});
        draw(el);
      }
      if (e.target.closest('[data-a=ok]')) close();
    });
  });
}

/* ── 뷰 ─────────────────────────────── */

export const dungeonView = {
  signature(ctx) {
    const s = ctx.state;
    const d = ui(ctx);
    if (d.mode === 'fieldBoss') return `fb|${s.fieldBoss.enteredAt}|${Boolean(s.fieldBoss.result)}`;
    if (d.mode === 'practice') return `fbp|${d.practiceStart}`;
    if (d.mode === 'raid') return `raid|${s.raid.session ? s.raid.session.startedAt : '-'}`;
    if (d.mode === 'day') return `day|${s.dungeon.activeSince}|${s.dungeon.usedSec}`;
    const fp = fieldProgress(s);
    const cp = combatPower(s);
    // 레이드 단계는 허브가 처음 그릴 때 정해진다: 서명도 같은 값으로 (첫 보고에 한 번 더 그리지 않게)
    const band = bandProgress(cp).band;
    const tier = !d.tier || d.tier > band ? band : d.tier;
    return JSON.stringify([cp, s.gems, s.raid, s.dungeon, s.fieldBoss.enteredAt, Boolean(s.fieldBoss.result), s.social, tier, ctx.today,
      fp.stage.n, fp.bossReady, fp.best, fp.clears, d.fsView || 0]);
  },

  render(ctx) {
    stopLive();
    const s = ctx.state;
    const d = ui(ctx);
    // 끝난 세션이면 허브로
    if (d.mode === 'fieldBoss' && (!s.fieldBoss.enteredAt || s.fieldBoss.result)) d.mode = null;
    if (d.mode === 'raid' && !s.raid.session) d.mode = null;
    const where = fieldWhere(ctx);
    if (d.mode === 'fieldBoss' || d.mode === 'practice') {
      return battleShell({ title: d.mode === 'practice' ? '필드 보스 연습' : '필드 보스', timerId: 'dg-timer', sub: ' · <b id="dg-myrank">-</b>위 / 20', where });
    }
    if (d.mode === 'raid') return battleShell({ title: `레이드 ${s.raid.session.tier}단계`, timerId: 'dg-timer', giveUp: true, where });
    if (d.mode === 'day') return dayShell(ctx);
    return hub(ctx);
  },

  afterRender(el, ctx) {
    const s = ctx.state;
    const d = ui(ctx);
    if (d.mode === 'fieldBoss') return fieldBossBattle(el, ctx, false);
    if (d.mode === 'practice') return fieldBossBattle(el, ctx, true);
    if (d.mode === 'raid') {
      // 60초가 지난 레이드는 바로 정산
      if (Date.now() - (s.raid.session.fightAt || s.raid.session.startedAt) > RAID.durationSec * 1000 + 3000) {
        const key = `raid:${s.raid.session.startedAt}`;
        const inp = inputFor(ctx, key);
        d.mode = null;
        settleOnce(key, () => ctx.act('raid/finish', { taps: inp.taps, skills: inp.skills }).then((res) => {
          ctx.rerender(true);
          const ev = res.ok && res.events.find((e) => e.type === 'raidResult');
          if (ev) showRaidResult(ctx, ev);
        }));
        return undefined;
      }
      return raidBattle(el, ctx);
    }
    if (d.mode === 'day') return dayBattle(el, ctx);
    // 오늘 1시간을 다 쓴 사냥은 바로 정산
    const dayNow = dayStatus(ctx);
    if (dayNow.active && dayNow.left <= 0) {
      leave(ctx);
      return undefined;
    }
    // 허브: 시간 표시를 1초마다, 단계가 바뀌면(21시 등) 다시 그림
    const first = fieldBossStatus(ctx).key;
    hubTimer = setInterval(() => {
      if (!el.isConnected) { clearInterval(hubTimer); return; }
      const fb = fieldBossStatus(ctx);
      if (fb.key !== first) { ctx.rerender(true); return; }
      const st = el.querySelector('[data-fb-status]');
      if (st) st.innerHTML = fb.text;
      const day = dayStatus(ctx);
      const ds = el.querySelector('[data-day-status]');
      if (ds && day.active) ds.innerHTML = `<b class="hot">사냥 중</b> · 남은 시간 ${clock(day.left)}`;
      // 사냥터 처치 수: 필드가 보고할 때마다 숫자 · 막대만
      const fs = el.querySelector('[data-field-status]');
      if (fs) {
        const f = fieldStatus(ctx);
        if (fs.innerHTML !== f.html) fs.innerHTML = f.html;
        const bar = el.querySelector('[data-field-bar]');
        if (bar) bar.style.width = `${(f.ratio * 100).toFixed(2)}%`;
      }
    }, 1000);
    // 끝난 필드 보스를 아직 정산하지 않았으면 정산
    const fbState = s.fieldBoss;
    if (fbState.enteredAt && !fbState.result && Date.now() >= fieldBossWindow(fbState.enteredAt).closeAt) {
      const key = `fb:${fbState.enteredAt}`;
      const inp = inputFor(ctx, key);
      settleOnce(key, () => ctx.act('fieldBoss/finish', { taps: inp.taps, skills: inp.skills }).then((res) => {
        const ev = res.ok && res.events.find((e) => e.type === 'fieldBossResult');
        if (ev) showFieldBossResult(ctx, ev, false);
      }));
    }
    return undefined;
  },

  actions: {
    'dg-back': (el, ctx) => {
      // 전투는 계속된다(필드 보스·요일 던전은 자동, 레이드는 60초 뒤 정산). 연습 전투만 그만둔다
      const d = ui(ctx);
      if (d.mode === 'practice') endPractice(ctx, `fbp:${d.practiceStart}`);
      d.mode = null;
      ctx.rerender(true);
    },
    'fb-enter': async (el, ctx) => {
      const res = await ctx.act('fieldBoss/enter', {});
      if (!res.ok) return;
      ui(ctx).mode = 'fieldBoss';
      sfx('buy');
      ctx.rerender(true);
    },
    'fb-view': (el, ctx) => { ui(ctx).mode = 'fieldBoss'; ctx.rerender(true); },
    'fb-result': (el, ctx) => {
      const r = ctx.state.fieldBoss.result;
      if (r) showFieldBossResult(ctx, r, false);
    },
    'fb-practice': (el, ctx) => {
      const d = ui(ctx);
      if (d.practiceStart) endPractice(ctx, `fbp:${d.practiceStart}`);
      // 진짜 전투처럼 필드의 용사가 걸어가서(이동 4초) 0초에 첫 공격
      d.practiceStart = Date.now() + FIELD_BOSS.travelSec * 1000;
      d.mode = 'practice';
      ctx.rerender(true);
    },
    'fb-rewards': () => showRewardTable(),
    'day-enter': async (el, ctx) => {
      const res = await ctx.act('dungeon/enter', {});
      if (!res.ok) return;
      ui(ctx).mode = 'day';
      sfx('buy');
      ctx.rerender(true);
    },
    'day-view': (el, ctx) => { ui(ctx).mode = 'day'; ctx.rerender(true); },
    'day-leave': (el, ctx) => leave(ctx),
    'raid-tier': (el, ctx) => { ui(ctx).tier = Number(el.dataset.tier); ctx.rerender(true); },
    // 사냥터 단계 미리보기 (지금 단계를 누르면 원래대로)
    'fs-view': (el, ctx) => {
      const n = Number(el.dataset.n);
      ui(ctx).fsView = n === fieldProgress(ctx.state).stage.n ? null : n;
      ctx.rerender(true);
    },
    'raid-start': async (el, ctx) => {
      const res = await ctx.act('raid/start', { tier: ui(ctx).tier });
      if (!res.ok) return;
      ui(ctx).mode = 'raid';
      sfx('buy');
      ctx.rerender(true);
    },
    'raid-view': (el, ctx) => { ui(ctx).mode = 'raid'; ctx.rerender(true); },
    'raid-giveup': async (el, ctx) => {
      if (!(await confirmDialog('레이드를 포기할까요? 입장권은 쓰지 않아요.', { ok: '포기' }))) return;
      stopLive();
      ui(ctx).mode = null;
      const res = await ctx.act('raid/finish', { giveUp: true });
      ctx.rerender(true);
      const ev = res.ok && res.events.find((e) => e.type === 'raidResult');
      if (ev) showRaidResult(ctx, ev);
    },
    'party-invite': (el, ctx) => openInvite(ctx),
    'party-kick': (el, ctx) => ctx.act('party/kick', { id: el.dataset.id }),
    'party-disband': async (el, ctx) => {
      if (await confirmDialog('파티를 해산할까요?', { ok: '해산', danger: true })) ctx.act('party/disband', {});
    },
    'guild-open': (el, ctx) => openGuilds(ctx),
  },
};

/** 뒤로 가기(안드로이드): 전투 화면이면 던전 허브로 */
export function dungeonBack(ctx) {
  const d = ctx.ui.dg;
  if (d && d.mode) {
    d.mode = null;
    ctx.rerender(true);
    return true;
  }
  return false;
}
