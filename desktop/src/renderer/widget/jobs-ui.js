// 직업 창: 현재 전직 경로·보너스, 다음 전직 후보(조건·비용·필살기), 전체 직업 나무, 직업 초기화
import { GEMS } from '../../core/constants.js';
import {
  JOBS, JOB_TREE, JOB_LEVELS, JOB_RESET_GOLD, FOCUS_LABELS, WEAPON_LABELS, TIER_NAMES,
  currentJob, jobBonus, jobSkill, nextJobs, jobCost,
} from '../../core/jobs.js';
import { combatPower, heroStats } from '../../core/progression.js';
import { autoSkillOf, passiveOf, autoDesc, passiveDesc, attackOf } from '../../core/skills.js';
import { openItemDetail } from './forms.js';
import { uiIcon, gemIcon, weaponIcon, itemIcon } from '../shared/sprite-canvas.js';
import { jobPortrait, startSkillStage } from './job-preview.js';
import { esc, openModal, confirmDialog, toast } from './ui.js';
import { sfx } from '../shared/sfx.js';

const fmt = (n) => Math.round(n).toLocaleString('ko-KR');
const TIER_LABEL = TIER_NAMES;
const pct = (v) => `+${Math.round(v * 100)}%`;

function bonusLine(b) {
  return [['atk', '공격'], ['def', '방어'], ['hp', '체력'], ['luck', '행운']]
    .filter(([k]) => b[k] >= 0.005).map(([k, l]) => `${l} ${pct(b[k])}`).join(' · ');
}

/** 전직할 수 있는 상태인지 (레벨만 보면) */
export function jobReady(state) {
  const path = state.job ? state.job.path : [];
  return path.length < 3 && state.hero.level >= JOB_LEVELS[path.length];
}

export function jobLabel(path) {
  const j = currentJob(path);
  return j ? `${TIER_LABEL[j.tier]} ${j.name}` : '초보자';
}

function costHtml(state, job) {
  const c = jobCost(job);
  const need = JOB_LEVELS[job.tier - 1];
  const ok = (b) => (b ? 'ok' : 'no');
  const parts = [`<span class="${ok(state.hero.level >= need)}">Lv ${need}</span>`, `<span class="${ok(state.hero.gold >= c.gold)}">${uiIcon('coin', 1)}${fmt(c.gold)}</span>`];
  for (const [g, n] of Object.entries(c.gems)) parts.push(`<span class="${ok((state.gems[g] || 0) >= n)}">${gemIcon(g, 1)}${n}</span>`);
  return parts.join('');
}

function canAfford(state, job) {
  const c = jobCost(job);
  return state.hero.level >= JOB_LEVELS[job.tier - 1] && state.hero.gold >= c.gold
    && Object.entries(c.gems).every(([g, n]) => (state.gems[g] || 0) >= n);
}

/** 직업의 자동 시전 스킬 · 패시브 (a = 옵션 반영 값이 있으면 그 값으로) */
function skillLines(job, a = null) {
  const auto = a || autoSkillOf(job.id);
  const pas = passiveOf(job.id);
  return `
    ${auto ? `<div class="job-skill auto" style="--sc:${auto.color}"><i></i><b>자동 「${esc(auto.name)}」</b> <span>${esc(autoDesc(auto))} · ${esc(auto.label || '')}</span></div>` : ''}
    ${pas ? `<div class="job-skill passive"><i></i><b>패시브 「${esc(pas.name)}」</b> <span>${esc(passiveDesc(pas))}</span></div>` : ''}`;
}

/** 기본 공격 한 줄: 근접(밀쳐내기) · 원거리(사거리) */
function attackLine(atk) {
  return atk.kind === 'melee'
    ? `기본 공격: 근접 베기 · 사거리 ${atk.range} · 적을 밀쳐냄`
    : `기본 공격: ${esc(atk.label || '원거리')} · 사거리 ${atk.range} · 밀쳐내지 않음`;
}

/** 1차 계열의 전투 스타일 한 줄 (직업 고르기 버튼 아래) */
const CLASS_STYLE = {
  warrior: '근접 · 앞에서 버티며 베고 밀쳐내요',
  archer: '장거리 · 가장 멀리서 화살로 끊어 쳐요',
  gunner: '원거리 · 빠른 연사로 쉬지 않고 쏴요',
  mage: '중거리 · 한 방이 센 마법을 날려요',
};
/** 카드 아래 한 줄: 1차는 전투 스타일, 그 뒤는 성향 · 자동 스킬 */
function styleLine(job) {
  if (job.tier === 1) return CLASS_STYLE[job.id] || job.desc;
  const auto = autoSkillOf(job.id);
  return `${FOCUS_LABELS[job.focus]} · ${job.desc}${auto ? ` · 「${auto.name}」` : ''}`;
}


/** 고르기 버튼 (2×2) */
function pickCard(job) {
  return `<button type="button" class="job-pick" style="--jc:${job.color}" data-pick="${job.id}" data-preview="${job.id}">
      <span class="jp-art">${jobPortrait(job, 3)}</span>
      <b>${esc(job.name)}</b>
      <small>${esc(styleLine(job))}</small>
    </button>`;
}

/** 아래 차수 소개 한 줄 (작은 초상 · 이름 · 설명 · 자동 스킬) */
function introRow(job, kids = []) {
  const auto = autoSkillOf(job.id);
  return `<div class="job-intro" style="--jc:${job.color}" data-preview="${job.id}">
      <span class="ji-art">${jobPortrait(job, 2)}</span>
      <div class="ji-text"><b>${esc(job.name)}</b> <span class="job-focus">${FOCUS_LABELS[job.focus]}</span>
        <small>${esc(job.desc)}${auto ? ` · 자동 「${esc(auto.name)}」` : ''}</small>
        ${kids.length ? `<div class="ji-kids">${kids.map((k) => `<span class="ji-kid" style="--jc:${k.color}" title="${esc(k.desc)}" data-preview="${k.id}"><span class="ji-kid-art">${jobPortrait(k, 1)}</span><span>${esc(k.name)}</span></span>`).join('')}</div>` : ''}
      </div>
    </div>`;
}

/** 고른 직업 소개: 이 직업 + 앞으로 갈 수 있는 2차 · 3차 + 직업 선택하기 */
function detailHtml(state, job) {
  const atk = attackOf(job.weapon);
  const kids = job.children.map((id) => JOBS[id]);
  const ready = canAfford(state, job);
  const need = JOB_LEVELS[job.tier - 1];
  const why = state.hero.level < need ? `Lv ${need}부터 선택할 수 있어요 (지금 Lv.${state.hero.level})` : ready ? '' : '골드 · 보석 조각이 모자라요';
  let future = '';
  if (job.tier === 1) {
    future = `<div class="section-title">${uiIcon('star', 1)} 2차 전직 <span class="muted">Lv ${JOB_LEVELS[1]}</span> · 3차 전직 <span class="muted">Lv ${JOB_LEVELS[2]}</span></div>
      <div class="job-intros">${kids.map((k) => introRow(k, k.children.map((id) => JOBS[id]))).join('')}</div>`;
  } else if (job.tier === 2) {
    future = `<div class="section-title">${uiIcon('star', 1)} 3차 전직 <span class="muted">Lv ${JOB_LEVELS[2]}</span></div>
      <div class="job-intros">${kids.map((k) => introRow(k)).join('')}</div>`;
  }
  return `<div class="job-detail" style="--jc:${job.color}">
      <div class="jd-hero">
        <span class="jd-art"><canvas class="job-stage" data-stage="${job.id}"></canvas>
          <span class="jd-skill">${esc((autoSkillOf(job.id) || {}).name || '')}</span></span>
        <div class="jd-text">
          <small>${TIER_LABEL[job.tier]} 전직 · ${WEAPON_LABELS[job.weapon]}</small>
          <b>${esc(job.name)}</b>
          <span>${esc(job.tier === 1 ? CLASS_STYLE[job.id] : job.desc)}</span>
          <span class="job-focus">${FOCUS_LABELS[job.focus]}</span>
        </div>
      </div>
      <div class="job-now">
        <div>보너스 ${bonusLine(job.bonus)} · 필살기 「${esc(job.skill.name)}」 ×${job.skill.mult}</div>
        ${job.tier === 1 ? `<div class="muted small">${attackLine(atk)}</div>` : ''}
        <div class="job-kit">${skillLines(job)}</div>
      </div>
      ${future}
    </div>
    <div class="job-choose">
      <button type="button" class="btn ghost small" data-back>‹ 다른 직업</button>
      <span class="job-cost">${costHtml(state, job)}</span>
      <button type="button" class="btn primary" data-adv="${job.id}" ${ready ? '' : 'disabled'}>직업 선택하기</button>
      ${why ? `<div class="job-why">${esc(why)}</div>` : ''}
    </div>`;
}

function treeHtml(path) {
  const on = new Set(path);
  const li = (j) => `<span class="jt ${on.has(j.id) ? 'on' : ''}">${esc(j.name)}</span>`;
  return JOB_TREE.map((c) => `
    <details class="job-tree" ${on.has(c.id) ? 'open' : ''}>
      <summary>${weaponIcon(JOBS[c.id].weapon, 1)} ${li(JOBS[c.id])}</summary>
      ${c.children.map((b) => `<div class="jt-row">${li(JOBS[b.id])}<span class="jt-arrow">›</span>${b.children.map((t) => li(JOBS[t.id])).join('')}</div>`).join('')}
    </details>`).join('');
}

/** 직업 창: 지금 직업 → 다음 차수 4개 버튼 → 누르면 그 직업과 이후 갈래 소개 + 직업 선택하기 */
/** 스킬 무대 미리보기: [data-preview] 위에 마우스를 올리면 그림 자리에 그 직업 스킬 무대, 떼면 원래 그림 */
const stops = new Set();
let closeActive = null; // 지금 떠 있는 미리보기 하나만 (3차 칸에 올리면 그 위 2차 줄 미리보기는 닫힌다)
function stopAll() { stops.forEach((f) => f()); stops.clear(); closeActive = null; }
function bindPreviews(root) {
  root.querySelectorAll('canvas[data-stage]').forEach((c) => {
    const job = JOBS[c.dataset.stage];
    if (job) stops.add(startSkillStage(c, job));
  });
  root.querySelectorAll('[data-preview]').forEach((host) => {
    const job = JOBS[host.dataset.preview];
    const art = host.querySelector('.jp-art, .ji-art, .ji-kid-art');
    if (!job || !art) return;
    let stop = null;
    let pop = null;
    const close = () => {
      if (!stop) return;
      stop();
      stops.delete(stop);
      stop = null;
      if (pop) pop.remove();
      pop = null;
      host.classList.remove('previewing');
      if (closeActive === close) closeActive = null;
    };
    host.addEventListener('mouseenter', (e) => {
      if (stop || (e.sourceCapabilities && e.sourceCapabilities.firesTouchEvents)) return;
      if (closeActive) closeActive();
      closeActive = close;
      pop = document.createElement('span');
      pop.className = 'job-pop';
      pop.style.setProperty('--jc', job.color);
      pop.innerHTML = `<canvas class="job-stage"></canvas><span class="jd-skill"></span>`;
      pop.querySelector('.jd-skill').textContent = (autoSkillOf(job.id) || {}).name || '';
      host.appendChild(pop);
      host.classList.add('previewing');
      stop = startSkillStage(pop.querySelector('canvas'), job);
      stops.add(stop);
    });
    host.addEventListener('mouseleave', close);
  });
}

export function openJobs(ctx, pickId = null) {
  let picked = pickId;
  const draw = (el) => {
    stopAll();
    const s = ctx.state;
    const path = s.job.path;
    const cur = currentJob(path);
    const b = jobBonus(path);
    const sk = jobSkill(path);
    const next = nextJobs(path);
    const tier = path.length;
    const st = heroStats(s);
    const body = el.querySelector('.job-body');
    const reset = el.querySelector('[data-a=reset]');
    if (picked && JOBS[picked] && next.some((j) => j.id === picked)) {
      body.innerHTML = detailHtml(s, JOBS[picked]);
      reset.style.display = 'none';
      body.scrollTop = 0;
      bindPreviews(body);
      return;
    }
    picked = null;
    body.innerHTML = `
      <div class="job-path">${['초보자', ...path.map((id) => JOBS[id].name)].map((n, i) => `<span class="jp ${i === path.length ? 'cur' : ''}"><small>${i ? TIER_LABEL[i] : '시작'}</small>${esc(n)}</span>`).join('<span class="jt-arrow">›</span>')}</div>
      <div class="job-now">
        <div>${cur ? `<b style="color:${cur.color}">${esc(cur.name)}</b> · ${esc(cur.desc)}` : '<b>초보자</b> · 아무 무기나 쓸 수 있어요'}</div>
        <div class="muted small">보너스 ${bonusLine(b) || '없음'} · 필살기 「${esc(sk.name)}」 ×${sk.mult} · 전투력 ${fmt(combatPower(s))}</div>
        <div class="muted small">${attackLine(st.attack)}</div>
        ${path.length ? `<div class="job-kit">${path.map((id, i) => skillLines(JOBS[id], st.autos[i])).join('')}</div>` : ''}
      </div>
      ${tier < 3 ? `
        <div class="section-title">${uiIcon('star', 1)} ${tier ? `${tier + 1}차 전직` : '직업 고르기'} <span class="muted">Lv ${JOB_LEVELS[tier]}부터 · 지금 Lv.${s.hero.level}</span></div>
        <div class="job-picks">${next.map((j) => pickCard(j)).join('')}</div>
        <p class="muted small">버튼을 누르면 그 직업과 앞으로 갈 수 있는 전직을 보여 줘요.</p>`
        : '<div class="job-max">최종 3차 전직을 마쳤어요!</div>'}
      <details class="job-all"><summary>${uiIcon('crown', 1)} 전체 직업 (84개)</summary>${treeHtml(path)}</details>
      <p class="muted small">전직 비용: 1차 300G · 2차 2,000G + 직업 보석 조각 30 · 3차 10,000G + 직업 보석 조각 100 + 다른 조각 각 20. 직업 보석 조각 = 전사 루비 · 궁수 에메랄드 · 거너 호박석 · 마법사 자수정 (요일 던전·경매장에서 모아요)</p>`;
    reset.style.display = tier ? '' : 'none';
    reset.textContent = `직업 초기화 (${fmt(JOB_RESET_GOLD * tier)}G)`;
    bindPreviews(body);
  };
  openModal(`<h3>${uiIcon('sword', 1)} 직업</h3><div class="job-body"></div>
    <div class="modal-actions"><button class="btn ghost small" data-a="reset" hidden></button><span class="spacer"></span><button class="btn primary" data-a="ok">닫기</button></div>`,
  (el, close) => {
    draw(el);
    el.addEventListener('click', async (e) => {
      const pick = e.target.closest('[data-pick]');
      if (pick) {
        picked = pick.dataset.pick;
        sfx('check');
        draw(el);
        return;
      }
      if (e.target.closest('[data-back]')) {
        picked = null;
        draw(el);
        return;
      }
      const adv = e.target.closest('[data-adv]');
      if (adv) {
        const job = JOBS[adv.dataset.adv];
        const c = jobCost(job);
        const gemTxt = Object.entries(c.gems).map(([g, n]) => `${GEMS[g].label} ${n}`).join(', ');
        if (!(await confirmDialog(`<b>${esc(job.name)}</b>(으)로 ${job.tier}차 전직할까요?<br><span class="muted small">비용 ${fmt(c.gold)}G${gemTxt ? ` · ${gemTxt}` : ''}</span>`, { ok: '전직' }))) {
          openJobs(ctx, job.id);
          return;
        }
        const res = await ctx.act('job/advance', { id: job.id });
        const ev = res.ok && res.events.find((x) => x.type === 'jobAdvance');
        if (ev) celebrate(ctx, ev);
        else openJobs(ctx, job.id);
        return;
      }
      if (e.target.closest('[data-a=reset]')) {
        const tier = ctx.state.job.path.length;
        if (await confirmDialog(`직업을 초기화하고 초보자로 돌아갈까요? (${fmt(JOB_RESET_GOLD * tier)}G, 쓴 비용은 돌려받지 못해요)`, { ok: '초기화', danger: true })) {
          const res = await ctx.act('job/reset', {});
          if (res.ok) toast('초보자로 돌아갔어요.');
        }
        openJobs(ctx);
        return;
      }
      if (e.target.closest('[data-a=ok]')) close();
    });
  }, { onClose: stopAll });
}

function celebrate(ctx, ev) {
  const job = JOBS[ev.id];
  sfx('levelup');
  openModal(`
    <div class="job-celebrate" style="--jc:${job.color}">
      <div class="rays"></div>
      <div class="muted">${job.tier}차 전직 완료!</div>
      <canvas data-hero width="96" height="72"></canvas>
      <div class="job-new">${esc(job.name)}</div>
      <div class="muted small">${esc(job.desc)}</div>
      <div class="reward-list">
        <div>${uiIcon('star', 2)} 보너스 ${bonusLine(job.bonus)}</div>
        <div>${uiIcon('flame', 2)} 필살기 「${esc(job.skill.name)}」 ×${job.skill.mult}</div>
        <div class="job-kit">${skillLines(job)}</div>
        ${ev.item ? `<button class="btn small ghost t-${ev.item.rarity}" data-a="weapon">${itemIcon(ev.item, 1)} ${esc(ev.item.name)} 획득 · 장착 (자세히)</button>` : ''}
      </div>
      <div class="muted small">전투력 ${fmt(combatPower(ctx.state))} · 가방의 ${heroStats(ctx.state).job ? WEAPON_LABELS[job.weapon] : '무기'}만 장착할 수 있어요</div>
      <div class="modal-actions"><span class="spacer"></span><button class="btn primary" data-a="ok" autofocus>확인</button></div>
    </div>`, (el, close) => {
    el.querySelector('[data-a=ok]').addEventListener('click', close);
    const w = el.querySelector('[data-a=weapon]');
    if (w) w.addEventListener('click', () => { close(); openItemDetail(ctx, ev.item); });
  });
  toast(`${uiIcon('star', 1)} ${job.tier}차 전직! <b>${esc(job.name)}</b>`, { kind: 'level', life: 3200 });
}
