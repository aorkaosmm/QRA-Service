// 던전 (모험 › 던전): 큰 단추 3개(필드 보스 · 요일 던전 · 레이드) → 누르면 그 던전 페이지(설명 · 입장 · 보상).
// 전투 그림은 필드(작업표시줄 위 · 안드로이드 필드화면)에서, 여기는 결과 값과 시간별 기록. 파티 · 길드는 소셜, 사냥터는 모험 › 사냥터.
import {
  GEMS, GEM_ORDER, FIELD_BOSS, FIELD_BOSSES, fieldBossOn, bossLook, FIELD_BOSS_REWARDS, RAID, DAY_DUNGEON, DAY_DUNGEONS, SLOT_ORDER, WEEKDAYS_KO,
} from '../../../core/constants.js';
import { combatPower, powerBand, bandProgress, heroStats } from '../../../core/progression.js';
import {
  fieldBossWindow, fieldBossRoom, memberFight, fightCasts, raidWounds, dpsOf, TAP_MULT, SKILL_MULT, raidBoss, simulateRaid,
  simulateFieldBoss, dayDungeonFor, gemRate, dungeonDrops,
} from '../../../core/adventure.js';
import { autoSkillOf, autoDesc, botKit, AUTO_FIRST } from '../../../core/skills.js';
import { isLegendKey } from '../../../core/legend-skills.js';
import { bossSkills, bossPatterns, bossSkillTimes } from '../../../core/boss-moves.js';
import { fieldBossRoomFor, partyMembers } from '../../../core/engine.js';
import { uiIcon, gemIcon, heroImg, chestIcon, bossImg, slimeImg } from '../../shared/sprite-canvas.js';
import { openChest } from '../chest-open.js';
import { offerExtraChest } from '../ads.js';
import { esc, toast, openModal, confirmDialog } from '../ui.js';
import { sfx } from '../../shared/sfx.js';
import { fieldWhere } from './field.js';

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
const gemSummary = (list) => {
  const n = {};
  for (const x of list) n[x.gem] = (n[x.gem] || 0) + 1;
  return GEM_ORDER.filter((k) => n[k]).map((k) => `<span class="gem-chip">${gemIcon(k, 1)}${GEMS[k].label} +${n[k]}</span>`).join('');
};
/** 시간별 기록 줄: [{ t(표시 시각, 없으면 '지금'), cls, html }] → 최근 것이 위 */
const logRows = (rows, max = 14) => rows.slice(0, max).map((r) => `<li class="${r.cls || ''}"><span class="t">${r.t == null ? '지금' : clock(r.t)}</span><span class="x">${r.html}</span></li>`).join('');

/** 전투 화면 스킬 3칸: 1차 · 2차 · 3차 직업의 자동 시전 스킬 (아직 전직 전이면 잠긴 칸) */
const TIER_NAMES = ['1차', '2차', '3차'];
function skillSlots(autos) {
  // 직업 스킬 3칸 + 전설 무기를 들었으면 그 고유 스킬 칸 (자동 시전 목록의 맨 뒤)
  const li = autos.findIndex((a) => isLegendKey(a.job));
  return [0, 1, 2, ...(li >= 0 ? [li] : [])].map((i, n) => {
    const a = n < 3 && i === li ? null : autos[i];
    if (!a) {
      return `<div class="sk-slot locked"><div class="sk-ico">${uiIcon('lock', 2)}</div>
        <div class="sk-txt"><b>잠김</b><small>${TIER_NAMES[n]} 전직 후 열려요</small></div></div>`;
    }
    const info = autoSkillOf(a.job) || {};
    const col = info.color || '#ffd447';
    const col2 = info.color2 || col;
    return `<div class="sk-slot" data-sk="${i}" title="${esc(info.name ? autoDesc({ ...info, cd: Math.round(a.cd) }) : '')}">
      <div class="sk-ico" style="--c1:${col};--c2:${col2}"><b>${esc((info.name || '?').slice(0, 1))}</b><i class="sk-cd"></i><span class="sk-t"></span></div>
      <div class="sk-txt"><b>${esc(info.name || '자동 시전')}</b><small>${esc(info.label || '')} · ${Math.round(a.cd)}초마다 자동</small></div></div>`;
  }).join('');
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
  if (!ctx.ui.dg) ctx.ui.dg = { page: null, mode: null, tier: null, practiceStart: 0, inputs: {} };
  return ctx.ui.dg;
}

function inputFor(ctx, key) {
  const d = ui(ctx);
  // extraBySec: 몇 초에 터치 · 필살기로 얼마나 깎았는지 (기록의 '보스 체력 50%' 시각), skillLog: 필살기 기록
  if (!d.inputs[key]) d.inputs = { [key]: { taps: 0, skills: 0, lastSkill: 0, tapTimes: [], extraBySec: {}, skillLog: [] } };
  return d.inputs[key];
}

/* ── 허브: 큰 단추 3개 (필드 보스 · 요일 던전 · 레이드) → 누르면 그 던전 페이지 ─────────────── */

const PAGE_TITLES = { fb: '필드 보스', day: '요일 던전', raid: '레이드' };
/** 전투 화면(모드)이 속한 던전 페이지 */
const PAGE_OF_MODE = { fieldBoss: 'fb', practice: 'fb', day: 'day', raid: 'raid' };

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
const dayText = (day) => (day.active ? `<b class="hot">사냥 중</b> · 남은 시간 ${clock(day.left)}` : day.left > 0 ? `오늘 남은 시간 ${clock(day.left)}` : '오늘 시간을 모두 썼어요 · 내일 다시 열려요');

/** 그림 모서리의 작은 표시 (1초마다 바뀐다) */
function fbBadge(fb) {
  return {
    fighting: { text: '전투 중', cls: 'hot' },
    done: { text: '오늘 완료', cls: 'done' },
    before: { text: '밤 9시 출현', cls: '' },
    open: { text: '지금 출현!', cls: 'hot' },
    closed: { text: '내일 밤 9시', cls: 'done' },
  }[fb.key];
}
function dayBadge(day) {
  if (day.active) return { text: '사냥 중', cls: 'hot' };
  if (day.left <= 0) return { text: '오늘 완료', cls: 'done' };
  return { text: `${Math.ceil(day.left / 60)}분 남음`, cls: '' };
}
function raidBadge(s) {
  if (s.raid.session) return { text: '전투 중', cls: 'hot' };
  return { text: `입장권 ${s.raid.tickets}장`, cls: s.raid.tickets ? '' : 'done' };
}
const badgeHtml = (key, b) => `<span class="dg-badge ${b.cls}" data-badge="${key}">${b.text}</span>`;
function setBadge(el, key, b) {
  el.querySelectorAll(`[data-badge="${key}"]`).forEach((n) => {
    if (n.textContent !== b.text) n.textContent = b.text;
    const cls = `dg-badge ${b.cls}`.trim();
    if (n.className !== cls) n.className = cls;
  });
}

/** 장면 그림: 그 던전의 하늘 · 땅 색 위에 보스(몬스터) 한 마리 */
function scene(theme, art, { big = false, cap = '', extra = '', badge = '', aura = null } = {}) {
  return `<div class="dg-pic ${big ? 'big' : ''}" style="--sky1:${theme.sky[0]};--sky2:${theme.sky[1]};--ground:${theme.ground}${aura ? `;--au1:${aura[1]};--au2:${aura[2]}` : ''}">
      ${badge}${extra}<span class="art ${aura ? 'lit' : ''}">${art}</span>${cap ? `<span class="cap">${cap}</span>` : ''}
    </div>`;
}

function raidPreview(ctx, tier) {
  const s = ctx.state;
  const boss = raidBoss(tier);
  const st = heroStats(s);
  const members = [
    { id: 'me', name: '나', cp: combatPower(s), isMe: true, bossBonus: st.bossBonus || 0, kit: st.kit, vit: { hp: st.maxHp, def: st.def, dodge: st.dodge || 0, regen: st.regen || 0, leech: st.leech || 0 } },
    ...partyMembers(s, s.social.party, ctx.today).map((p) => ({ ...p, kit: botKit(p.jobPath) })),
  ];
  const idle = simulateRaid(boss, members, { seed: 'preview' });
  if (idle.win) {
    if (idle.fall !== null) return { cls: 'warn', text: `예상: 약 ${idle.fall}초에 쓰러지지만 파티가 ${idle.sec}초에 토벌` };
    const hpPct = Math.round((idle.hpLeft / st.maxHp) * 100);
    return { cls: 'ok', text: `예상: 약 ${idle.sec}초에 토벌${hpPct < 40 ? ' · 체력이 아슬아슬해요' : ''}` };
  }
  if (idle.fall !== null) return { cls: 'bad', text: `예상: 보스 공격에 약 ${idle.fall}초 만에 쓰러져요 — 방어구 · 투구 · 망토를 바꾸거나 강화하세요` };
  const max = simulateRaid(boss, members, { seed: 'preview', taps: RAID.tapsPerSecMax * RAID.durationSec, skills: 5 });
  if (max.win) return { cls: 'warn', text: '예상: 조금 부족해요 — 파티원을 모으거나 장비를 강화하세요' };
  return { cls: 'bad', text: '예상: 실패 — 파티원을 모으거나 전투력을 올리세요' };
}

/** 지금 고른 레이드 단계 (전투력 단계까지) */
function raidTier(ctx) {
  const d = ui(ctx);
  const band = bandProgress(combatPower(ctx.state)).band;
  if (!d.tier || d.tier > band) d.tier = band;
  return d.tier;
}

function hub(ctx) {
  const s = ctx.state;
  const fb = fieldBossStatus(ctx);
  const day = dayStatus(ctx);
  const dg = dayDungeonFor(s.dungeon.day);
  const rb = raidBoss(raidTier(ctx));
  const fbToday = fieldBossOn(Date.now());
  const oneGem = dg.gems.length === 1;
  const cards = [
    {
      key: 'fb', cls: 'fb', hot: fb.hot, badge: fbBadge(fb),
      theme: FB_THEME, aura: fbToday.aura, art: bossImg(fbToday.color, { ...bossLook(fbToday), flip: true, scale: fbToday.art ? 2 : 3 }),
      how: '매일 밤 9시, 5분 동안 20명이 함께 공격',
      need: '누구나 · 파티 4명까지',
      reward: '딜 순위별 골드 · 보석 조각 · 장비',
    },
    {
      key: 'day', cls: 'day', hot: day.active, badge: dayBadge(day),
      theme: dg, art: slimeImg(dg.monster, 3), extra: `<span class="gems">${dg.gems.map((k) => gemIcon(k, oneGem ? 2 : 1)).join('')}</span>`,
      how: '입장하면 용사가 자동 사냥',
      need: '하루 1시간',
      reward: oneGem ? `오늘은 ${GEMS[dg.gems[0]].label}` : '오늘은 보석 조각 6가지 모두',
    },
    {
      key: 'raid', cls: 'raid', hot: Boolean(s.raid.session), badge: raidBadge(s),
      theme: RAID_THEMES[rb.color] || RAID_THEMES.green, aura: rb.aura, art: bossImg(rb.color, { ...bossLook(rb), flip: true, scale: rb.art ? 2 : 3 }),
      how: '파티로 60초 안에 보스 토벌',
      need: '입장권 1장 (성공할 때만)',
      reward: '레이드 장비 · 골드 · 보석 조각 · 룬',
    },
  ];
  const picks = cards.map((c) => `
    <button type="button" class="dg-pick ${c.cls} ${c.hot ? 'hot' : ''}" data-act="dg-page" data-page="${c.key}">
      <b class="nm">${PAGE_TITLES[c.key]}</b>
      ${scene(c.theme, c.art, { aura: c.aura, extra: c.extra || '', badge: badgeHtml(c.key, c.badge) })}
      <dl class="dg-brief">
        <dt>수행 방법</dt><dd>${c.how}</dd>
        <dt>요구 사항</dt><dd>${c.need}</dd>
        <dt>보상</dt><dd>${c.reward}</dd>
      </dl>
    </button>`).join('');
  return `
    <div class="dg-picks">${picks}</div>
    ${powerCard(ctx)}
    <div class="dg-moved muted small">
      <span>사냥터는 모험 › 사냥터, 파티 · 길드 · 친구는 소셜에서</span>
      <button class="btn ghost small" data-act="tab" data-tab="field">${uiIcon('slime', 1)} 사냥터</button>
      <button class="btn ghost small" data-act="tab" data-tab="party">${uiIcon('party', 1)} 소셜</button>
    </div>`;
}

/** 전투력 · 단계 · 보석 지갑 (레이드 단계 · 보석 속도가 전투력 단계를 따른다) */
function powerCard(ctx) {
  const s = ctx.state;
  const cp = combatPower(s);
  const prog = bandProgress(cp);
  const band = prog.band;
  return `
    <div class="dg-power progress-card">
      <div class="row">
        <div class="cp-label">${uiIcon('sword', 2)} 전투력</div>
        <div class="cp-value">${fmt(cp)}</div>
        <div class="band-badge">${band}단계</div>
      </div>
      <div class="band-bar"><i style="width:${(prog.ratio * 100).toFixed(1)}%"></i></div>
      <div class="sub">${prog.next ? `${band + 1}단계까지 ${fmt(prog.next - cp)} · 레벨과 장비로 올라가요 · 레이드는 ${band}단계까지 도전` : '최고 단계예요!'}</div>
      <div class="gem-row">${GEM_ORDER.map((k) => `<span class="gem" title="${GEMS[k].label}">${gemIcon(k, 2)}<b>${fmt(s.gems[k] || 0)}</b></span>`).join('')}</div>
    </div>`;
}

/* ── 던전 페이지 (상세) ─────────────────────────────── */

const pageBar = (key, badge) => `
  <div class="dg-bar">
    <button class="btn ghost small" data-act="dg-home">← 던전</button>
    <b class="title">${PAGE_TITLES[key]}</b>
    ${badgeHtml(key, badge)}
  </div>`;
const infoList = (rows) => `<dl class="dg-info">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>`;

const skillRows = (skills) => `<div class="dg-skills">${skills.map((k) => {
  const col = k.color === 'rainbow' ? 'linear-gradient(90deg,#ff4d6d,#ffd447,#4aa8ff)' : k.color;
  return `<div class="row"><i class="dot" style="background:${col}"></i><b>${esc(k.name)}</b><span class="muted">${esc(k.desc)}</span></div>`;
}).join('')}</div>`;

/** 파티 한 줄: 초상 · 인원 · 합계 전투력 · 파티 관리(소셜 › 파티) */
function partyLine(ctx) {
  const s = ctx.state;
  const party = partyMembers(s, s.social.party, ctx.today);
  const faces = [heroImg({ ...heroStats(s).gear, job: myJob(s) }, 1), ...party.map((p) => face(p, 1))].join('');
  const total = combatPower(s) + party.reduce((a, p) => a + p.cp, 0);
  return `<div class="dg-party">
      <span class="faces">${faces}</span>
      <span class="txt">파티 <b>${party.length + 1}</b>/${RAID.partyMax}${party.length ? ` · 합계 전투력 ${fmt(total)}` : ' · 혼자 입장'}</span>
      <button class="btn ghost small" data-act="tab" data-tab="party">파티 관리</button>
    </div>`;
}

function rewardTable() {
  const rows = FIELD_BOSS_REWARDS.map((r) => `<tr><td>${r.label}</td><td>${r.gold}G~</td><td>조각 ${r.gems}</td><td>${r.weights ? `${r.item >= 1 ? '장비 1개' : `장비 ${Math.round(r.item * 100)}%`}${r.weights.legendary ? ` (전설 ${r.weights.legendary}%)` : ''}` : '-'}</td></tr>`).join('');
  return `<div class="table-wrap"><table class="reward-table"><tr><th>순위</th><th>골드</th><th>보석 조각</th><th>장비</th></tr>${rows}</table></div>`;
}

function fbPage(ctx) {
  const fb = fieldBossStatus(ctx);
  const boss = fieldBossOn(Date.now());
  return `
    <div class="dg-page fb">
      ${pageBar('fb', fbBadge(fb))}
      ${scene(FB_THEME, bossImg(boss.color, { ...bossLook(boss), flip: true, scale: 4 }), { big: true, cap: esc(boss.name), aura: boss.aura })}
      <div class="dg-card fb ${fb.hot ? 'hot' : ''}">
        <div class="dg-status" data-fb-status>${fb.text}</div>
        <div class="dg-btns">
          <button class="btn ${fb.hot ? 'primary' : ''}" data-act="${fb.act}" ${fb.disabled ? 'disabled' : ''}>${fb.btn}</button>
          <button class="btn ghost small" data-act="fb-practice">연습하기</button>
        </div>
      </div>
      ${infoList([
        ['수행 방법', `매일 오후 9시, 요일마다 다른 보스가 나타나요. 오늘은 「${esc(boss.name)}」! 최대 ${FIELD_BOSS.mapSize}명이 함께 ${FIELD_BOSS.durationSec / 60}분 동안 공격해요. 입장하면 용사가 자동으로 싸우고, 직업 스킬도 저절로 나가요.`],
        ['요일별 보스', [1, 2, 3, 4, 5, 6, 0].map((d) => `${WEEKDAYS_KO[d]} ${esc(FIELD_BOSSES[d].name)}`).join(' · ')],
        ['요구 사항', `누구나 입장할 수 있어요. 파티원은 ${FIELD_BOSS.partyMax}명까지 함께 들어가요.`],
        ['보상', '딜 누적 순위대로 골드 · 보석 조각 · 장비 상자를 받아요. 골드는 전투력 단계마다 15%씩 늘어요.'],
      ])}
      ${partyLine(ctx)}
      <div class="section-title">${uiIcon('flame', 1)} 보스 스킬</div>
      ${skillRows(bossSkills(boss.id))}
      <div class="section-title">${uiIcon('trophy', 1)} 순위 보상</div>
      ${rewardTable()}
    </div>`;
}

function dayPage(ctx) {
  const s = ctx.state;
  const day = dayStatus(ctx);
  const dg = dayDungeonFor(s.dungeon.day);
  const band = powerBand(combatPower(s));
  const oneGem = dg.gems.length === 1;
  const week = DAY_DUNGEONS.map((x, i) => `<li class="${x.key === dg.key ? 'on' : ''}">
      <span class="wd">${WEEKDAYS_KO[i]}</span><span class="nm">${esc(x.name)}</span>
      <span class="gm">${x.gems.map((k) => gemIcon(k, 1)).join('')}</span><span class="lb">${x.gems.length > 1 ? '보석 조각 6가지' : GEMS[x.gems[0]].label}</span>
    </li>`).join('');
  return `
    <div class="dg-page day">
      ${pageBar('day', dayBadge(day))}
      ${scene(dg, slimeImg(dg.monster, 4), { big: true, cap: `오늘 · ${esc(dg.name)}`, extra: `<span class="gems">${dg.gems.map((k) => gemIcon(k, oneGem ? 2 : 1)).join('')}</span>` })}
      <div class="dg-card day">
        <div class="time-bar"><i style="width:${((day.used / DAY_DUNGEON.dailySec) * 100).toFixed(1)}%"></i></div>
        <div class="dg-status" data-day-status>${dayText(day)}</div>
        <div class="dg-btns">${day.active ? '<button class="btn primary" data-act="day-view">사냥 보기</button>' : `<button class="btn primary" data-act="day-enter" ${day.left <= 0 ? 'disabled' : ''}>입장</button>`}</div>
      </div>
      ${infoList([
        ['수행 방법', '입장하면 용사가 던전으로 걸어가 자동으로 사냥해요. 앱을 닫아도 계속되고, 나오면 그동안 모은 보석 조각을 받아요.'],
        ['요구 사항', `하루 ${DAY_DUNGEON.dailySec / 3600}시간까지 · 매일 새로 열려요`],
        ['보상', `1분마다 보석 조각 ${gemRate(band).toFixed(1)}개 (전투력 ${band}단계 · 단계마다 10%씩 늘어요). 오늘은 ${oneGem ? `${GEMS[dg.gems[0]].label}가` : '6가지 보석 조각이 모두'} 나와요.`],
      ])}
      <div class="section-title">${uiIcon('calendar', 1)} 요일별 던전</div>
      <ul class="dg-weeklist">${week}</ul>
    </div>`;
}

function raidPage(ctx) {
  const s = ctx.state;
  const tier = raidTier(ctx);
  const band = bandProgress(combatPower(s)).band;
  const boss = raidBoss(tier);
  const preview = raidPreview(ctx, tier);
  const tiers = Array.from({ length: 10 }, (_, i) => i + 1).map((t) => `
    <button class="tier ${t === tier ? 'on' : ''}" data-act="raid-tier" data-tier="${t}" ${t > band ? 'disabled' : ''}>${t > band ? uiIcon('lock', 1) : t}</button>`).join('');
  return `
    <div class="dg-page raid">
      ${pageBar('raid', raidBadge(s))}
      ${scene(RAID_THEMES[boss.color] || RAID_THEMES.green, bossImg(boss.color, { ...bossLook(boss), flip: true, scale: 4 }), { big: true, cap: `${tier}단계 · ${esc(boss.name)}`, aura: boss.aura })}
      <div class="dg-card raid">
        <div class="dg-head"><span class="dg-name">${uiIcon('ticket', 1)} 입장권 ${s.raid.tickets}/${RAID.ticketMax}</span><span class="dg-tag">매일 +1 · 성공할 때만 써요</span></div>
        <div class="tiers">${tiers}</div>
        <div class="raid-boss"><b>${tier}단계 · ${esc(boss.name)}</b><span class="muted">권장 전투력 ${fmt(boss.recommended)} (4인 합계)</span></div>
        <div class="dg-status ${preview.cls}">${preview.text}</div>
        <div class="dg-btns">
          ${s.raid.session ? '<button class="btn primary" data-act="raid-view">전투 보기</button>' : `<button class="btn primary" data-act="raid-start" ${s.raid.tickets < 1 ? 'disabled' : ''}>토벌 시작</button>`}
          <span class="muted small">최고 기록 ${s.stats.raidBest ? `${s.stats.raidBest}단계` : '-'} · 토벌 ${s.raid.clears}회</span>
        </div>
      </div>
      ${partyLine(ctx)}
      ${infoList([
        ['수행 방법', `파티(최대 ${RAID.partyMax}명)가 ${RAID.durationSec}초 안에 레이드 보스를 쓰러뜨리면 성공이에요. 보스 공격에 체력이 0이 되면 쓰러지니 방어력과 체력도 챙기세요. 용사와 파티원이 자동으로 공격하고, 전직 스킬이 쿨다운마다 저절로 나가요.`],
        ['요구 사항', `입장권 1장 (성공할 때만 써요, 매일 1장 · 최대 ${RAID.ticketMax}장) · 전투력 ${band}단계라 ${band}단계까지 도전할 수 있어요`],
        ['보상', '레이드 보물상자: 레이드 전용 장비(일반 장비보다 35% 강함) · 골드 · 경험치 · 보석 조각 · 룬'],
      ])}
      <div class="section-title">${uiIcon('flame', 1)} ${tier}단계 보스 스킬</div>
      ${skillRows(bossSkills(tier))}
    </div>`;
}

/* ── 전투 화면 공통 ─────────────────────────────── */

function battleShell({ title, timerId, sub = '', board = true, back = '← 던전', giveUp = false, where = '필드', vit = false }) {
  return `
    <div class="dg-battle">
      <div class="dg-bar">
        <button class="btn ghost small" data-act="dg-back">${back}</button>
        <b class="title">${title}</b>
        <span class="timer" id="${timerId}">-:--</span>
      </div>
      <div class="boss-hp"><span class="nm" id="dg-boss-name"></span><div class="bar"><i id="dg-hp"></i></div><span class="pct" id="dg-hp-pct"></span></div>
      ${vit ? '<div class="boss-hp me-hp" id="dg-me-hp"><span class="nm">내 체력</span><div class="bar"><i></i></div><span class="pct"></span></div>' : ''}
      <div class="dg-skillbar" id="dg-skillbar"></div>
      <div class="dg-me">
        <div class="mine">내 피해 <b id="dg-mydmg">0</b>${sub}</div>
        <span class="muted small">전투 모습은 ${where}에서</span>
        ${giveUp ? '<button class="btn ghost small" data-act="raid-giveup">포기</button>' : ''}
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
 * bossId: 레이드 단계(1~10) 또는 필드 보스 id — 보스의 고유 스킬 2개 (필드와 같은 시각에 쓴다)
 */
function runBossFight(el, ctx, { key, members, seriesSeed, fromSec, T, startAt, hp, boss, bossId, theme, rules, onEnd, wounds = null, rankLabel, skillName = '필살기', travel = true, practice = false }) {
  const inp = inputFor(ctx, key);
  const meIdx = members.findIndex((m) => m.isMe);
  // 보스 피해 옵션은 내 자동 공격과 터치 · 필살기에 모두 곱한다 (전투 결과 계산과 같게)
  const bossMult = 1 + (members[meIdx].bossBonus || 0);
  // 초당 피해 = 자동 공격 + 자동 시전 (전투 결과 계산과 같은 값 · 보스 피해 옵션은 나에게만)
  const fights = members.map((m) => memberFight(`${seriesSeed}|${m.id}`, m, T, m.isMe ? fromSec : 0, m.isMe && wounds && wounds.fall !== null ? wounds.fall : T));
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
  const patterns = bossPatterns(bossId);
  // 필드도 이 터치 · 필살기 피해를 같이 본다. 연습은 상태에 없는 전투라 장소 정보도 넘긴다
  const fight = { key, inp, tapDmg, skillDmg, tap: null, ended: false, practice: null };
  if (practice) {
    fight.practice = {
      kind: 'fieldBoss', key, name: '필드 보스 연습', gate: 'arena', theme: { ...theme, accent: '#ffd447' },
      boss: { name: boss.name, ...bossLook(boss), skills: patterns }, hp, T, startAt, fromSec, arriveAt: startAt + fromSec * 1000,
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
  const vitHp = Math.max(1, (members[meIdx].vit && members[meIdx].vit.hp) || 1);
  const meHp = el.querySelector('#dg-me-hp');
  const nowSec = () => (Date.now() - startAt) / 1000;
  // 스킬 3칸 (조작 없이 자동 시전 · 쿨다운만 보여 준다)
  const myAutos = (members[meIdx].kit && members[meIdx].kit.autos) || [];
  const bar = el.querySelector('#dg-skillbar');
  if (bar) {
    bar.innerHTML = skillSlots(myAutos);
    bar.classList.toggle('four', bar.children.length > 3);
  }
  const slotEls = bar ? [...bar.querySelectorAll('[data-sk]')].map((x) => ({ i: Number(x.dataset.sk), x, cd: x.querySelector('.sk-cd'), t: x.querySelector('.sk-t') })) : [];
  const drawSlots = (t) => {
    for (const sl of slotEls) {
      const a = myAutos[sl.i];
      const cd = Math.max(2, Math.round(a.cd));
      const first = fromSec + AUTO_FIRST[sl.i % AUTO_FIRST.length];
      let left;
      if (ended || t >= T) left = 0;
      else if (t < first) left = first - t;
      else left = cd - ((t - first) % cd);
      const frac = Math.max(0, Math.min(1, left / cd));
      sl.cd.style.setProperty('--p', `${(frac * 100).toFixed(1)}%`);
      sl.t.textContent = left > 0.05 && !ended ? (left < 10 ? left.toFixed(1) : String(Math.ceil(left))) : '';
      sl.x.classList.toggle('ready', !ended && left > cd - 0.6 && t >= first);
    }
  };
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
      // 레이드: 맞은 피해 · 쓰러짐 (보스를 먼저 잡으면 그 뒤는 없다)
      for (const w of wounds ? wounds.hits : []) {
        if (w.at > (killedSec != null ? killedSec - 1 : t)) break;
        rows.push({ t: w.at, cls: 'hurt', html: w.dmg ? `용사가 맞았어요 <b>-${fmt(w.dmg)}</b> · 체력 ${Math.round((w.left / vitHp) * 100)}%` : '보스 공격을 피했어요!' });
        if (wounds.fall === w.at) rows.push({ t: w.at, cls: 'fall', html: members.length > 1 ? '용사가 쓰러졌어요! 파티가 이어서 싸워요' : '용사가 쓰러졌어요!' });
      }
      for (const u of inp.skillLog) rows.push({ t: u.sec, cls: 'me', html: `${esc(skillName)}! <b>+${fmt(u.dmg)}</b>` });
      const castUntil = killedSec != null ? killedSec : now;
      for (const c of myCasts) {
        if (c.sec < fromSec || c.sec > castUntil) continue;
        rows.push({ t: c.sec, cls: 'auto', html: `자동 시전 「${esc(c.name)}」 <b>+${fmt(c.dmg)}</b>` });
      }
      if (killedSec != null) rows.push({ t: killedSec, cls: 'win', html: '보스 토벌!' });
      else if (t >= T) rows.push({ t: T, cls: 'end', html: '시간 종료' });
      const rank = { win: 0, end: 0, fall: 0, me: 1, auto: 2, boss: 3, hp: 4, start: 9 };
      rows.sort((a, b) => b.t - a.t || (rank[a.cls] ?? 5) - (rank[b.cls] ?? 5));
    }
    const html = logRows(rows);
    if (html === logSig) return;
    logSig = html;
    logEl.innerHTML = html;
  };
  let timer = null;
  const tick = () => {
    if (!el.querySelector('#dg-hp')) { clearInterval(timer); return; } // 다른 화면으로 나감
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
    const fell = Boolean(wounds && wounds.fall !== null && t >= wounds.fall && left > 0);
    if (meHp && wounds) {
      const last = wounds.hits.filter((w) => w.at <= t).pop();
      const v = last ? last.left : vitHp;
      meHp.querySelector('i').style.width = `${((v / vitHp) * 100).toFixed(1)}%`;
      meHp.querySelector('.pct').textContent = fell ? '쓰러짐' : `${fmt(v)}`;
    }
    const rankEl = el.querySelector('#dg-myrank');
    if (rankEl) rankEl.textContent = myRank;
    drawSlots(t);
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
    // 혼자 싸우다 쓰러지면 거기서 끝
    if (!ended && (left <= 0 || t >= T || (fell && members.length === 1))) {
      ended = true;
      fight.ended = true;
      pushFight();
      onEnd({ killed: left <= 0, inp, t: tt, myRank, rankLabel });
    }
  };
  timer = setInterval(tick, 200);
  tick();
  live = { key, stop() { clearInterval(timer); } };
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
      party: partyMembers(s, s.social.party, ctx.today),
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
  const fbBoss = fieldBossOn(startAt);
  runBossFight(el, ctx, {
    key,
    members: room.members,
    seriesSeed: room.seed,
    fromSec,
    T: room.durationSec,
    startAt,
    hp: room.hp,
    boss: { name: fbBoss.name, ...bossLook(fbBoss) },
    bossId: fbBoss.id,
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
      const more = () => { if (!practice) offerExtraChest(ctx); };
      if (item && !practice) openChest(ctx, { kind: 'gold', title: '필드 보스 보상 상자', sub: `${r.rank}위 · ${reward.label} 보상`, items: [item], onClose: more });
      else more();
    };
    const btn = el.querySelector('[data-a=chest]');
    if (btn) btn.addEventListener('click', chest);
    el.querySelector('[data-a=ok]').addEventListener('click', chest);
  });
  sfx(practice ? 'check' : 'loot');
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
    { id: 'me', name: s.profile.name, cp: ses.cp, isMe: true, party: true, gear: myGear(s), skillMult: ses.skillMult, bossBonus: ses.bossBonus || 0, kit: ses.kit || null, vit: ses.vit || null },
    ...partyMembers(s, ses.party, s.raid.day).map((p) => ({ ...p, party: true, kit: botKit(p.jobPath) })),
  ];
  const seriesSeed = `${s.profile.seed}|raid|${ses.startedAt}`;
  runBossFight(el, ctx, {
    key: `raid:${ses.startedAt}`,
    members,
    seriesSeed,
    wounds: ses.vit ? raidWounds(ses.tier, ses.vit, seriesSeed) : null,
    fromSec: 0,
    T: RAID.durationSec,
    startAt: ses.fightAt || ses.startedAt,
    hp: boss.hp,
    boss: { name: `${ses.tier}단계 · ${boss.name}`, ...bossLook(boss) },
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
        <div class="muted">${ev.fall != null ? `보스 공격에 ${ev.fall}초 만에 쓰러졌어요. ` : ''}보스 체력의 ${pct.toFixed(1)}%를 깎았어요. 입장권은 그대로예요.</div>
        <ul class="tips">${ev.fall != null ? '<li><b>갑옷 · 투구 · 망토</b>의 방어력과 체력을 올리면 더 오래 버텨요</li>' : ''}<li>파티원을 초대하면 함께 싸워요 (최대 4명)</li><li>전직하면 직업 스킬이 저절로 나가서 피해가 커져요</li><li>장비를 바꾸거나 레벨을 올려 전투력을 높여 보세요</li></ul>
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
    onClose: () => offerExtraChest(ctx),
  });
}

/* ── 요일 던전 ─────────────────────────────── */

/** 요일 던전: 몇 마리 잡았는지 · 보석을 언제 얼마나 얻었는지 시간별로 (사냥 모습은 필드에서) */
function dayBattle(el, ctx) {
  let leaving = false;
  let logSig = '';
  let timer = null;
  const tick = () => {
    if (!el.querySelector('#dd-left')) { clearInterval(timer); return; } // 다른 화면으로 나감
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
      set('#dd-count-l', '오늘 받은 보석 조각');
      set('#dd-time', clock(d.usedSec));
      set('#dd-time-l', '오늘 사냥');
      rows.push({ t: null, cls: 'wait', html: st.left > 0 ? '입장하면 용사가 던전으로 걸어가 사냥을 시작해요. 잡은 수와 얻은 보석 조각이 시간별로 쌓여요.' : '오늘 사냥 시간을 모두 썼어요. 내일 다시 열려요.' });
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
      set('#dd-count-l', '얻은 보석 조각');
      // 기록 시각 · 보석 계산과 같은 기준 (입장한 때부터, 걸어가는 4초 포함)
      set('#dd-time', clock(e));
      set('#dd-time-l', '사냥 시간');
      const km = Array.isArray(d.killMin) ? d.killMin : [];
      const mins = Math.floor(e / 60);
      if (e < leftSec) {
        const next = drops.find((x) => x.sec > e);
        rows.push({ t: null, cls: 'now', html: elapsed < 4 ? `${esc(dg.name)}${josaRo(dg.name)} 걸어가는 중… <b>${Math.ceil(4 - elapsed)}초</b>` : `처치 <b>${km[mins] || 0}</b>마리${next ? ` · 다음 조각까지 ${clock(next.sec - e)}` : ''}` });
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
  timer = setInterval(tick, 500);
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
    toast(ev.count ? `${esc(ev.name)}: ${gemList(ev.gems)}${kills} (${Math.max(1, Math.floor(ev.sec / 60))}분 사냥)` : `${esc(ev.name)}: 1분 이상 사냥하면 보석 조각이 나와요${kills}`, { life: 3600 });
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
        <button class="btn ghost small" data-act="dg-back">← 요일 던전</button>
        <b class="title">${esc(dg.name)}</b>
        <span class="timer" id="dd-left">-:--</span>
      </div>
      <div class="time-bar"><i id="dd-bar"></i></div>
      <div class="dd-stats">
        <div class="st"><b id="dd-kills">0</b><span id="dd-kills-l">처치</span></div>
        <div class="st gems"><b><span class="ic">${dg.gems.slice(0, 3).map((k) => gemIcon(k, 1)).join('')}</span><span id="dd-count">+0</span></b><span id="dd-count-l">얻은 보석 조각</span></div>
        <div class="st"><b id="dd-time">0:00</b><span id="dd-time-l">사냥 시간</span></div>
      </div>
      <div class="dg-log-title">시간별 기록${active ? `<span>사냥 모습은 ${fieldWhere(ctx)}에서 보여요</span>` : ''}</div>
      <ol class="dg-log" id="dd-log"></ol>
      <div class="dd-info">
        <div class="muted small">1분마다 보석 조각 ${gemRate(band).toFixed(1)}개 (전투력 ${band}단계) · 앱을 닫아도 사냥은 계속돼요 · 하루 최대 1시간</div>
        <div class="dg-btns">${active ? '<button class="btn primary block" data-act="day-leave">나가서 보석 조각 받기</button>' : '<button class="btn primary block" data-act="day-enter">입장</button>'}</div>
      </div>
    </div>`;
}

/* ── 뷰 ─────────────────────────────── */

/** 페이지를 옮기면 맨 위부터 */
function go(ctx) {
  ctx.rerender(true);
  const v = document.getElementById('view');
  if (v) v.scrollTop = 0;
}

export const dungeonView = {
  signature(ctx) {
    const s = ctx.state;
    const d = ui(ctx);
    if (d.mode === 'fieldBoss') return `fb|${s.fieldBoss.enteredAt}|${Boolean(s.fieldBoss.result)}`;
    if (d.mode === 'practice') return `fbp|${d.practiceStart}`;
    if (d.mode === 'raid') return `raid|${s.raid.session ? s.raid.session.startedAt : '-'}`;
    if (d.mode === 'day') return `day|${s.dungeon.activeSince}|${s.dungeon.usedSec}`;
    const cp = combatPower(s);
    // 레이드 단계는 처음 그릴 때 정해진다: 서명도 같은 값으로 (첫 보고에 한 번 더 그리지 않게)
    const band = bandProgress(cp).band;
    const tier = !d.tier || d.tier > band ? band : d.tier;
    return JSON.stringify([d.page || 'hub', cp, s.gems, s.raid, s.dungeon, s.fieldBoss.enteredAt, Boolean(s.fieldBoss.result), s.social.party, tier, ctx.today]);
  },

  render(ctx) {
    stopLive();
    const s = ctx.state;
    const d = ui(ctx);
    // 끝난 세션이면 그 던전 페이지로
    if (d.mode === 'fieldBoss' && (!s.fieldBoss.enteredAt || s.fieldBoss.result)) d.mode = null;
    if (d.mode === 'raid' && !s.raid.session) d.mode = null;
    if (d.mode) d.page = PAGE_OF_MODE[d.mode];
    const where = fieldWhere(ctx);
    const back = `← ${PAGE_TITLES[d.page] || '던전'}`;
    if (d.mode === 'fieldBoss' || d.mode === 'practice') {
      return battleShell({ title: d.mode === 'practice' ? '필드 보스 연습' : '필드 보스', timerId: 'dg-timer', sub: ' · <b id="dg-myrank">-</b>위 / 20', where, back });
    }
    if (d.mode === 'raid') return battleShell({ title: `레이드 ${s.raid.session.tier}단계`, timerId: 'dg-timer', giveUp: true, where, back, vit: Boolean(s.raid.session.vit) });
    if (d.mode === 'day') return dayShell(ctx);
    if (d.page === 'fb') return fbPage(ctx);
    if (d.page === 'day') return dayPage(ctx);
    if (d.page === 'raid') return raidPage(ctx);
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
    // 허브 · 던전 페이지: 남은 시간 · 그림 모서리 표시를 1초마다, 필드 보스 단계가 바뀌면(21시 등) 다시 그림
    const first = fieldBossStatus(ctx).key;
    hubTimer = setInterval(() => {
      if (!el.querySelector('.dg-picks, .dg-page')) { clearInterval(hubTimer); hubTimer = null; return; }
      const fb = fieldBossStatus(ctx);
      if (fb.key !== first) { ctx.rerender(true); return; }
      const st = el.querySelector('[data-fb-status]');
      if (st && st.innerHTML !== fb.text) st.innerHTML = fb.text;
      const day = dayStatus(ctx);
      const ds = el.querySelector('[data-day-status]');
      if (ds) { const t = dayText(day); if (ds.innerHTML !== t) ds.innerHTML = t; }
      setBadge(el, 'fb', fbBadge(fb));
      setBadge(el, 'day', dayBadge(day));
      setBadge(el, 'raid', raidBadge(ctx.state));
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
    // 허브의 큰 단추 → 그 던전 페이지, 페이지의 ← 던전 → 허브
    'dg-page': (el, ctx) => {
      const d = ui(ctx);
      d.page = PAGE_TITLES[el.dataset.page] ? el.dataset.page : null;
      d.mode = null;
      go(ctx);
    },
    'dg-home': (el, ctx) => {
      const d = ui(ctx);
      d.page = null;
      d.mode = null;
      go(ctx);
    },
    'dg-back': (el, ctx) => {
      // 전투 화면 → 그 던전 페이지. 전투는 계속된다(필드 보스·요일 던전은 자동, 레이드는 60초 뒤 정산). 연습 전투만 그만둔다
      const d = ui(ctx);
      if (d.mode === 'practice') endPractice(ctx, `fbp:${d.practiceStart}`);
      if (d.mode) d.page = PAGE_OF_MODE[d.mode];
      d.mode = null;
      go(ctx);
    },
    'fb-enter': async (el, ctx) => {
      const res = await ctx.act('fieldBoss/enter', {});
      if (!res.ok) return;
      ui(ctx).mode = 'fieldBoss';
      sfx('buy');
      go(ctx);
    },
    'fb-view': (el, ctx) => { ui(ctx).mode = 'fieldBoss'; go(ctx); },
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
      go(ctx);
    },
    'day-enter': async (el, ctx) => {
      const res = await ctx.act('dungeon/enter', {});
      if (!res.ok) return;
      ui(ctx).mode = 'day';
      sfx('buy');
      go(ctx);
    },
    'day-view': (el, ctx) => { ui(ctx).mode = 'day'; go(ctx); },
    'day-leave': (el, ctx) => leave(ctx),
    'raid-tier': (el, ctx) => { ui(ctx).tier = Number(el.dataset.tier); ctx.rerender(true); },
    'raid-start': async (el, ctx) => {
      const res = await ctx.act('raid/start', { tier: ui(ctx).tier });
      if (!res.ok) return;
      ui(ctx).mode = 'raid';
      sfx('buy');
      go(ctx);
    },
    'raid-view': (el, ctx) => { ui(ctx).mode = 'raid'; go(ctx); },
    'raid-giveup': async (el, ctx) => {
      if (!(await confirmDialog('레이드를 포기할까요? 입장권은 쓰지 않아요.', { ok: '포기' }))) return;
      stopLive();
      ui(ctx).mode = null;
      const res = await ctx.act('raid/finish', { giveUp: true });
      ctx.rerender(true);
      const ev = res.ok && res.events.find((e) => e.type === 'raidResult');
      if (ev) showRaidResult(ctx, ev);
    },
  },
};

/** 뒤로 가기(안드로이드): 전투 화면 → 그 던전 페이지 → 던전 허브 */
export function dungeonBack(ctx) {
  const d = ctx.ui.dg;
  if (!d) return false;
  if (d.mode) {
    if (d.mode === 'practice') endPractice(ctx, `fbp:${d.practiceStart}`);
    d.page = PAGE_OF_MODE[d.mode];
    d.mode = null;
    go(ctx);
    return true;
  }
  if (d.page) {
    d.page = null;
    go(ctx);
    return true;
  }
  return false;
}
