// 사냥터 (모험 › 사냥터): 지금 단계 · 처치 수 · 몬스터 · 필드 보스 · 보상표. 용사는 필드에서 늘 사냥한다
import { RARITIES, RARITY_ORDER } from '../../../core/constants.js';
import {
  FIELD_KILL_TARGET, FIELD_MAX_STAGE, ONE_SHOT_SEC, ELITE_WORTH, fieldStage, fieldProgress,
} from '../../../core/field-stages.js';
import { uiIcon, mobIcon } from '../../shared/sprite-canvas.js';
import { esc } from '../ui.js';

const fmt = (n) => Math.round(n).toLocaleString('ko-KR');

/** 전투 모습이 보이는 곳: 안드로이드 · 웹은 아래 필드화면, Windows 는 작업표시줄 위 필드 */
export const fieldWhere = (ctx) => (ctx.api && (ctx.api.nativeField || ctx.api.isWeb) ? '아래 필드화면' : '작업표시줄 위 필드');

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

function ui(ctx) {
  if (!ctx.ui.fs) ctx.ui.fs = { view: null };
  return ctx.ui.fs;
}

/** 지금 단계 처치 수 · 보스 상태 (1초마다 이것만 바꾼다) */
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
  // 평균 사냥 속도 (필드가 보이는 동안 잰 값). 화면에 안 보일 때도 이 속도로 사냥한 것으로 쳐요
  const r = ctx.state.field && ctx.state.field.rate;
  const eta = r && r.kpm > 0 ? `지금 속도로 약 ${span((left / r.kpm) * 60)}` : `1방컷 기준 약 ${span(left * ONE_SHOT_SEC)}`;
  const pace = r && r.kpm > 0 ? `<br><span class="muted small">평균 1분에 ${r.kpm.toFixed(1)}마리 · ${fmt(r.gpm)}G — 화면에 안 보일 때도 이 속도로 사냥해요 (한 번에 최대 12시간)</span>` : '';
  return { ratio, ready: false, html: `<b>${fmt(fp.kills)}</b> / ${fmt(FIELD_KILL_TARGET)}마리 · 남은 ${fmt(left)}마리 (${eta})${pace}` };
}

function fieldCard(ctx) {
  const s = ctx.state;
  const fp = fieldProgress(s);
  const cur = fp.stage.n;
  const viewN = ui(ctx).view;
  const st = viewN ? fieldStage(viewN) : fp.stage;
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

let timer = null;

export const fieldView = {
  signature(ctx) {
    const fp = fieldProgress(ctx.state);
    return JSON.stringify([fp.stage.n, fp.bossReady, fp.best, fp.clears, ui(ctx).view || 0]);
  },
  render(ctx) {
    clearInterval(timer);
    return `
      <div class="section-title">${uiIcon('slime', 1)} 사냥터 <span class="muted">${fieldWhere(ctx)}에서 용사가 늘 사냥해요</span></div>
      ${fieldCard(ctx)}`;
  },
  // 처치 수: 필드가 보고할 때마다 숫자 · 막대만 1초마다 바꾼다
  afterRender(el, ctx) {
    timer = setInterval(() => {
      if (!el.isConnected || !el.querySelector('[data-field-status]')) { clearInterval(timer); return; }
      const fs = el.querySelector('[data-field-status]');
      const f = fieldStatus(ctx);
      if (fs.innerHTML !== f.html) fs.innerHTML = f.html;
      const bar = el.querySelector('[data-field-bar]');
      if (bar) bar.style.width = `${(f.ratio * 100).toFixed(2)}%`;
    }, 1000);
  },
  actions: {
    // 단계 미리보기 (지금 단계를 누르면 원래대로)
    'fs-view': (el, ctx) => {
      const n = Number(el.dataset.n);
      ui(ctx).view = n === fieldProgress(ctx.state).stage.n ? null : n;
      ctx.rerender(true);
    },
  },
};
