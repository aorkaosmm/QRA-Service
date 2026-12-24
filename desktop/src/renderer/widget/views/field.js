// 사냥터 (모험 › 사냥터): 지금 단계 · 처치 수 · 몬스터 · 필드 보스 · 보상표. 용사는 필드에서 늘 사냥한다
import { RARITIES, RARITY_ORDER, AD_EXTRA, adBoostPct } from '../../../core/constants.js';
import {
  FIELD_MAX_STAGE, ELITE_WORTH, fieldStage, fieldProgress,
} from '../../../core/field-stages.js';
import { fieldRate } from '../../../core/engine.js';
import { growthScore } from '../../../core/progression.js';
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
const pctTxt = (v) => String(Number(v >= 10 ? v.toFixed(0) : v >= 1 ? v.toFixed(1) : v >= 0.1 ? v.toFixed(2) : v.toFixed(3)));
const rarityLine = (w) => RARITY_ORDER.filter((k) => w[k]).map((k) => `<i class="t-${k}">${RARITIES[k].label} ${pctTxt(w[k])}%</i>`).join('');

function ui(ctx) {
  if (!ctx.ui.fs) ctx.ui.fs = { view: null };
  return ctx.ui.fs;
}

/** 지금 단계 처치 수 · 보스 상태 (1초마다 이것만 바꾼다) */
function fieldStatus(ctx) {
  const fp = fieldProgress(ctx.state);
  const st = fp.stage;
  const ratio = fp.kills / st.target;
  const gs = growthScore(ctx.state);
  const cpNote = st.bossGrowth ? ` · 보스 조건 장비 성장 <b class="${gs >= st.bossGrowth ? 'ok' : 'no'}">${fmt(gs)} / ${fmt(st.bossGrowth)}</b>` : '';
  if (fp.bossReady && st.bossGrowth && gs < st.bossGrowth) {
    return { ratio, ready: false, html: `<b class="hot">보스가 기다려요</b> · 처치 수는 채웠지만 장비가 약해요 (기다리는 동안 사냥 경험치 10%, 다음 사냥터 권장 레벨부터는 0)${cpNote}<br><span class="muted small">장비 성장 = 강화 단계 + 돌파 ×3 + 각성 ×5 + 채운 홈 ×2(+보석 등급) + 룬워드. 대장간에서 장비를 키우면 「${esc(st.boss.name)}」${josaIGa(st.boss.name)} 나타나요</span>` };
  }
  if (fp.bossReady) {
    const nm = st.boss.name;
    const after = st.n < FIELD_MAX_STAGE ? `쓰러뜨리면 ${st.n + 1}단계로 넘어가요` : '쓰러뜨리면 보상 상자를 받고 다시 도전해요';
    return { ratio, ready: true, html: `<b class="hot">필드 보스 등장!</b> ${fieldWhere(ctx)}에 「${esc(nm)}」${josaIGa(nm)} 나타나요 · ${after}` };
  }
  const left = st.target - fp.kills;
  // 사냥 속도 = 1분 피해(평타 + 스킬) ÷ 몬스터 체력. 화면에 안 보일 때도(24시간) 이 속도로 사냥해요
  const r = fieldRate(ctx.state);
  const eta = r.kpm > 0 ? `지금 속도로 약 ${span((left / r.kpm) * 60)}` : '';
  const pace = `<br><span class="muted small">1분 피해 ${fmt(r.dpm)} · 1분에 ${r.kpm.toFixed(1)}마리 · ${fmt(r.gpm)}G — 앱을 꺼 둬도 이 속도로 사냥해요. 용사가 화면에서 더 많이 잡으면 그만큼 더 쳐 줘요</span>`;
  return { ratio, ready: false, html: `<b>${fmt(fp.kills)}</b> / ${fmt(st.target)}마리 · 남은 ${fmt(left)}마리${eta ? ` (${eta})` : ''}${cpNote}${pace}${boostLine(ctx)}` };
}

/** 사냥 부스터 (광고): 켜져 있으면 남은 시간, 아니면 켜면 얼마나 빨라지는지 */
function boostLine(ctx) {
  const s = ctx.state;
  const min = Math.max(0, Math.ceil((((s.adx && s.adx.boostUntil) || 0) - Date.now()) / 60000));
  const left = AD_EXTRA.boost.perDay - ((s.daily && s.daily.adBoost) || 0);
  const pct = adBoostPct(s.hero.level);
  const cut = AD_EXTRA.boost.minutes * pct * left;
  if (min > 0) return `<br><span class="field-boost">사냥 부스터 ${min}분 남음</span> <span class="muted small">경험치 · 장비 · 룬 드롭 +${Math.round(pct * 100)}%</span>`;
  if (left <= 0) return '';
  return `<br><span class="muted small">${uiIcon('sword', 1)} 광고 사냥 부스터 ${left}번을 모두 켜면 사냥 ${span(cut * 60)} 몫의 경험치를 더 받아요 (용사 › 상점)</span>`;
}

function fieldCard(ctx) {
  const s = ctx.state;
  const fp = fieldProgress(s);
  const cur = fp.stage.n;
  const viewN = ui(ctx).view;
  const st = viewN ? fieldStage(viewN) : fp.stage;
  const isCur = st.n === cur;
  const boss = st.boss;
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
      <div class="dg-desc">${esc(st.desc)} ${fmt(st.target)}마리를 잡으면 필드 보스가 나타나요.</div>
      ${where}
      <div class="fs-mons">${mons}</div>
      <div class="fs-boss">
        <div class="pic">${mobIcon(boss.id, boss.arch, 2, { crown: boss.crown, horns: boss.horns })}</div>
        <div class="info">
          <div class="nm">필드 보스 「${esc(boss.name)}」</div>
          <div class="st"><span>체력 ${fmt(boss.hp)}</span><span>공격 ${fmt(boss.atk)}</span><span>방어 ${fmt(boss.def)}</span></div>
          ${boss.skills.map((k) => `<div class="sk"><i class="fs-dot" style="background:${k.color}"></i><b>${esc(k.name)}</b>${k.kind === 'summon' ? ' <span class="muted">소환</span>' : ''} ${esc(k.desc)}</div>`).join('')}
        </div>
      </div>
      <div class="fs-rew">
        <div><span>경험치</span><b>1,000마리당 ${fmt(st.xpPer100 * 10)} EXP</b><small>왕 몬스터는 ${ELITE_WORTH}마리 몫</small></div>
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
    return JSON.stringify([fp.stage.n, fp.bossReady, fp.best, fp.clears, ui(ctx).view || 0, fp.stage.bossGrowth && growthScore(ctx.state) >= fp.stage.bossGrowth]);
  },
  render(ctx) {
    clearInterval(timer);
    return `
      <div class="section-title">${uiIcon('slime', 1)} 사냥터 <span class="muted">${fieldWhere(ctx)}에서 용사가 늘 사냥해요</span></div>
      ${fieldCard(ctx)}`;
  },
  // 처치 수: 필드가 보고할 때마다 숫자 · 막대만 1초마다 바꾼다
  afterRender(el, ctx) {
    // 같은 화면을 다시 그릴 때마다 타이머가 쌓이지 않게 앞의 것을 먼저 끈다
    clearInterval(timer);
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
