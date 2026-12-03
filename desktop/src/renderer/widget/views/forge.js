// 대장간 (상점 탭 안): 강화 · 돌파 · 각성 · 잠재능력(큐브)
import { RARITIES, SLOTS, SLOT_ORDER } from '../../../core/constants.js';
import {
  ENHANCE, AWAKEN_MAX, CUBES, POT_GRADES, enhOf, enhanceCap, enhanceRate, enhanceCost, breakCost, canBeMaterial,
  canAwakenRarity, awakenCost, potUnlockCost, cubeCost, effectiveStats, potLineText, enhLabel, potLineCount,
} from '../../../core/forge.js';
import { WEAPON_LABELS } from '../../../core/jobs.js';
import { weaponTypeOf } from '../../../core/items.js';
import { uiIcon, gemIcon, itemIcon } from '../../shared/sprite-canvas.js';
import { esc, confirmDialog } from '../ui.js';
import { sfx } from '../../shared/sfx.js';
import { ForgeStage } from '../forge-stage.js';

/** 대장간 무대(모루·망치·불빛)는 하나만 만들어 다시 그릴 때마다 옮겨 붙인다 */
const stage = new ForgeStage();
const RARITY_GLOW = { common: '#d6dae2', rare: '#4aa8ff', epic: '#c07bff', legendary: '#ffb52e' };
const glowOf = (it) => (it.pot ? POT_GRADES[it.pot.grade].color : RARITY_GLOW[it.rarity]);
let busy = false;

const fmt = (n) => Math.round(n).toLocaleString('ko-KR');
const STAT_LABELS = { atk: '공격', def: '방어', hp: '체력', luck: '행운' };
const TABS = [['enhance', '강화'], ['break', '돌파'], ['awaken', '각성'], ['pot', '잠재능력']];

function fg(ctx) {
  if (!ctx.ui.fg) ctx.ui.fg = { id: null, tab: 'enhance', mat: null, last: null };
  return ctx.ui.fg;
}

/** 지금 고른 장비 (없으면 장착 무기 → 가방 첫 장비) */
function selected(ctx) {
  const s = ctx.state;
  const f = fg(ctx);
  let it = s.inventory.find((x) => x.id === f.id);
  if (!it) {
    it = s.inventory.find((x) => x.id === s.hero.equipment.weapon) || s.inventory[0] || null;
    f.id = it ? it.id : null;
  }
  return it;
}

export function forgeSelect(ctx, id, tab) {
  const f = fg(ctx);
  f.id = id;
  if (tab) f.tab = tab;
  f.mat = null;
  f.last = null;
}

function costHtml(s, cost) {
  const parts = [`<span class="${s.hero.gold >= cost.gold ? 'ok' : 'no'}">${uiIcon('coin', 1)}${fmt(cost.gold)}</span>`];
  for (const [g, n] of Object.entries(cost.gems || {})) parts.push(`<span class="${(s.gems[g] || 0) >= n ? 'ok' : 'no'}">${gemIcon(g, 1)}${fmt(n)}</span>`);
  return `<span class="fg-cost">${parts.join('')}</span>`;
}
const affordable = (s, cost) => s.hero.gold >= cost.gold && Object.entries(cost.gems || {}).every(([g, n]) => (s.gems[g] || 0) >= n);

export function potHtml(item, pot = item.pot, { title = '' } = {}) {
  if (!pot) return '<div class="pot none muted small">잠재능력 없음</div>';
  const g = POT_GRADES[pot.grade];
  return `<div class="pot" style="--pg:${g.color}">
    <div class="pot-grade">${title ? `${esc(title)} · ` : ''}<b>${g.label}</b></div>
    ${pot.lines.map((l) => `<div class="pot-line" style="--lg:${POT_GRADES[l.g || pot.grade].color}">${esc(potLineText(l))}</div>`).join('')}
  </div>`;
}

function stars(n, max, cls) {
  return `<span class="${cls}">${'★'.repeat(n)}<i>${'☆'.repeat(Math.max(0, max - n))}</i></span>`;
}

function itemCard(ctx, it) {
  const e = enhOf(it);
  const st = effectiveStats(it);
  const cap = enhanceCap(it);
  const slot = it.slot === 'weapon' ? `무기(${WEAPON_LABELS[weaponTypeOf(it)]})` : SLOTS[it.slot].label;
  const f = fg(ctx);
  const recent = f.last && Date.now() - f.last.at < 1800 && f.last.id === it.id ? f.last : null;
  return `
    <div class="fg-card rc-${it.rarity} ${recent ? `anim-${recent.result}` : ''}">
      ${recent ? `<div class="fg-burst ${recent.result}">${esc(recent.text)}</div>` : ''}
      <div class="fg-ico">${itemIcon(it, 4)}</div>
      <div class="fg-info">
        <b class="t-${it.rarity}">${esc(enhLabel(it))}${esc(it.name)}</b>
        <small>${RARITIES[it.rarity].label} · ${slot} · Lv ${it.level}${it.raid ? ' · 레이드' : ''}</small>
        <div class="fg-gauge"><i style="width:${(e.lv / 30) * 100}%"></i><em style="left:${(cap / 30) * 100}%"></em><span>+${e.lv} / 최대 +${cap}</span></div>
        <div class="fg-marks">돌파 ${stars(e.breaks, ENHANCE.maxBreaks, 'brk')} ${canAwakenRarity(it) ? `각성 ${stars(e.awaken, AWAKEN_MAX, 'awk')}` : ''}</div>
        <div class="fg-stats">${['atk', 'def', 'hp', 'luck'].filter((k) => st[k]).map((k) => `<span>${STAT_LABELS[k]} <b>${fmt(st[k])}</b></span>`).join('')}</div>
      </div>
    </div>
    ${potHtml(it)}`;
}

/* ── 탭별 ─────────────────────────────── */

function enhanceTab(ctx, it) {
  const s = ctx.state;
  const e = enhOf(it);
  const cap = enhanceCap(it);
  if (e.lv >= cap) {
    return `<div class="fg-panel"><div class="fg-big">+${e.lv} 최대!</div>
      <div class="muted small">${e.breaks < ENHANCE.maxBreaks ? '[돌파] 탭에서 최대 강화 단계를 +5 올릴 수 있어요.' : '모든 돌파를 마친 최고 장비예요.'}</div></div>`;
  }
  const rate = enhanceRate(it);
  const pity = e.fails * ENHANCE.pityStep;
  const cost = enhanceCost(it);
  const now = effectiveStats(it);
  const next = effectiveStats({ ...it, enh: { ...e, lv: e.lv + 1 } });
  const gain = ['atk', 'def', 'hp', 'luck'].filter((k) => next[k] > now[k]).map((k) => `${STAT_LABELS[k]} +${next[k] - now[k]}`).join(' · ');
  return `<div class="fg-panel">
    <div class="fg-big">+${e.lv} <span class="muted">→</span> +${e.lv + 1}</div>
    <div class="fg-rate"><b>${Math.round(rate * 100)}%</b> 성공${pity ? ` <span class="pity">(장인의 기운 +${Math.round(pity * 100)}%p)</span>` : ''}</div>
    <div class="muted small">${gain ? `성공하면 ${gain}` : ''}${e.lv >= ENHANCE.dropFrom ? ' · 실패하면 50% 확률로 1단계 하락' : ' · 실패해도 단계는 그대로'}</div>
    <div class="fg-act">${costHtml(s, cost)}<button class="btn gold" data-act="fg-enhance" ${affordable(s, cost) ? '' : 'disabled'}>${uiIcon('star', 1)} 강화</button></div>
  </div>`;
}

function breakTab(ctx, it) {
  const s = ctx.state;
  const e = enhOf(it);
  const f = fg(ctx);
  if (e.breaks >= ENHANCE.maxBreaks) return '<div class="fg-panel"><div class="fg-big">돌파 완료</div><div class="muted small">3번 모두 돌파해 최대 +30까지 강화할 수 있어요.</div></div>';
  const cap = enhanceCap(it);
  const equipped = new Set(Object.values(s.hero.equipment).filter(Boolean));
  const mats = s.inventory.filter((m) => canBeMaterial(it, m, equipped));
  if (f.mat && !mats.some((m) => m.id === f.mat)) f.mat = null;
  const cost = breakCost(it);
  const ready = e.lv >= cap;
  return `<div class="fg-panel">
    <div class="fg-big">${e.breaks + 1}차 돌파 <span class="muted small">최대 +${cap} → +${cap + ENHANCE.breakStep} · 능력치 +10%</span></div>
    <div class="${ready ? 'ok' : 'no'} small">조건: +${cap} 강화 ${ready ? '완료' : `(지금 +${e.lv})`}</div>
    <div class="small muted">재료: 같은 부위, 같거나 높은 등급 장비 1개 (장착·잠금 제외)</div>
    <div class="fg-mats">${mats.length ? mats.map((m) => `<button class="inv-item rc-${m.rarity} r-${m.rarity} ${f.mat === m.id ? 'picked' : ''}" data-act="fg-mat" data-id="${m.id}" title="${esc(m.name)}">${itemIcon(m, 3)}</button>`).join('') : '<span class="muted small">재료로 쓸 장비가 없어요.</span>'}</div>
    <div class="fg-act">${costHtml(s, cost)}<button class="btn gold" data-act="fg-break" ${ready && f.mat && affordable(s, cost) ? '' : 'disabled'}>돌파</button></div>
  </div>`;
}

function awakenTab(ctx, it) {
  const s = ctx.state;
  const e = enhOf(it);
  if (!canAwakenRarity(it)) return '<div class="fg-panel"><div class="fg-big">각성 불가</div><div class="muted small">영웅·전설 장비만 각성할 수 있어요.</div></div>';
  if (e.awaken >= AWAKEN_MAX) return '<div class="fg-panel"><div class="fg-big">각성 완료 ★★★</div><div class="muted small">최고 단계까지 각성했어요.</div></div>';
  const need = e.awaken + 1;
  const ready = e.breaks >= need;
  const cost = awakenCost(it);
  return `<div class="fg-panel">
    <div class="fg-big">${need}단계 각성 <span class="muted small">능력치 +15%${need === 2 ? ' · 잠재능력 4번째 줄' : ''}</span></div>
    <div class="${ready ? 'ok' : 'no'} small">조건: 돌파 ${need}회 ${ready ? '완료' : `(지금 ${e.breaks}회)`}</div>
    <div class="fg-act">${costHtml(s, cost)}<button class="btn gold" data-act="fg-awaken" ${ready && affordable(s, cost) ? '' : 'disabled'}>각성</button></div>
  </div>`;
}

function potTab(ctx, it) {
  const s = ctx.state;
  if (!it.pot) {
    const cost = potUnlockCost(it);
    return `<div class="fg-panel">
      <div class="fg-big">잠재능력 개방</div>
      <div class="muted small">무작위 옵션 ${potLineCount(it)}줄이 붙어요 (레어 · 에픽 · 유니크 · 레전드리). 영웅 장비는 에픽, 전설 장비는 에픽 이상이 나오기 쉬워요.</div>
      <div class="fg-act">${costHtml(s, cost)}<button class="btn gold" data-act="fg-pot" ${affordable(s, cost) ? '' : 'disabled'}>개방</button></div>
    </div>`;
  }
  if (it.potNext) {
    return `<div class="fg-panel">
      <div class="fg-big">검은 큐브 결과</div>
      <div class="pot-compare">${potHtml(it, it.pot, { title: '이전' })}${potHtml(it, it.potNext, { title: '새 결과' })}</div>
      <div class="fg-act"><span class="spacer"></span><button class="btn ghost" data-act="fg-choose" data-keep="before">이전 유지</button><button class="btn primary" data-act="fg-choose" data-keep="after">새로 적용</button></div>
    </div>`;
  }
  const red = cubeCost(it, 'red');
  const black = cubeCost(it, 'black');
  const up = (k) => {
    const p = CUBES[k].up[it.pot.grade];
    return p ? `등급 상승 ${(p * 100).toFixed(1)}%` : '최고 등급';
  };
  return `<div class="fg-panel">
    <div class="cube-row"><div><b class="cube red">■</b> <b>빨간 큐브</b><small class="muted">옵션을 바로 다시 설정 · ${up('red')}</small></div>
      <div class="fg-act">${costHtml(s, red)}<button class="btn" data-act="fg-cube" data-kind="red" ${affordable(s, red) ? '' : 'disabled'}>사용</button></div></div>
    <div class="cube-row"><div><b class="cube black">■</b> <b>검은 큐브</b><small class="muted">결과를 보고 이전·새 옵션 중 고르기 · ${up('black')}</small></div>
      <div class="fg-act">${costHtml(s, black)}<button class="btn" data-act="fg-cube" data-kind="black" ${affordable(s, black) ? '' : 'disabled'}>사용</button></div></div>
  </div>`;
}

/* ── 공개 ─────────────────────────────── */

export function forgeSignature(ctx) {
  const s = ctx.state;
  const f = fg(ctx);
  return JSON.stringify([f.id, f.tab, f.mat, f.last && f.last.at, s.hero.gold, s.gems, s.inventory.map((i) => [i.id, i.enh, i.pot && i.pot.grade, Boolean(i.potNext), i.locked]), s.hero.equipment]);
}

export function forgeRender(ctx) {
  const s = ctx.state;
  const f = fg(ctx);
  const it = selected(ctx);
  if (!it) return '<div class="empty">가방에 장비가 없어요.</div>';
  const body = f.tab === 'break' ? breakTab(ctx, it) : f.tab === 'awaken' ? awakenTab(ctx, it) : f.tab === 'pot' ? potTab(ctx, it) : enhanceTab(ctx, it);
  const equippedIds = SLOT_ORDER.map((sl) => s.hero.equipment[sl]).filter(Boolean);
  const pick = (x) => `<button class="inv-item rc-${x.rarity} r-${x.rarity} ${x.id === it.id ? 'picked' : ''}" data-act="fg-pick" data-id="${x.id}" title="${esc(enhLabel(x) + x.name)}">${itemIcon(x, 3)}${enhOf(x).lv ? `<span class="enh-tag">+${enhOf(x).lv}</span>` : ''}${x.pot ? `<span class="pot-dot" style="background:${POT_GRADES[x.pot.grade].color}"></span>` : ''}</button>`;
  const equipped = s.inventory.filter((x) => equippedIds.includes(x.id));
  const others = s.inventory.filter((x) => !equippedIds.includes(x.id))
    .sort((a, b) => RARITIES[b.rarity].rank - RARITIES[a.rarity].rank || enhOf(b).lv - enhOf(a).lv || b.level - a.level);
  return `
    <div class="fg-stage-host"></div>
    ${itemCard(ctx, it)}
    <div class="fg-tabs">${TABS.map(([k, label]) => `<button data-act="fg-tab" data-v="${k}" class="${f.tab === k ? 'on' : ''}">${label}</button>`).join('')}</div>
    ${body}
    <div class="section-title">${uiIcon('sword', 1)} 장착 중</div>
    <div class="fg-pick">${equipped.map(pick).join('') || '<span class="muted small">없음</span>'}</div>
    <div class="section-title">${uiIcon('bag', 1)} 가방</div>
    <div class="fg-pick">${others.map(pick).join('')}</div>
    <p class="muted small rank-note">강화 +10부터 부위 보석(무기 루비 · 투구 토파즈 · 갑옷 에메랄드 · 망토 사파이어)이 들어가요. 실패할 때마다 다음 확률이 5%p 올라요(장인의 기운).</p>`;
}

export function forgeBind(root, ctx) {
  stage.attach(root.querySelector('.fg-stage-host'));
  const it = selected(ctx);
  if (it) stage.setItem(it, glowOf(it));
}

/** 망치질(또는 큐브·재료) 연출 → 엔진 → 결과 빛 */
async function run(ctx, type, payload, describe, anim = 'enhance') {
  if (busy) return null;
  busy = true;
  try {
    sfx('hit');
    await stage.strike(anim);
    const res = await ctx.act(type, payload);
    if (!res.ok) return null;
    const ev = res.events.find((e) => e.type === 'forge');
    if (ev) {
      const f = fg(ctx);
      f.last = { id: payload.id, result: ev.result, text: describe(ev), at: Date.now() };
      const it = ctx.state.inventory.find((x) => x.id === payload.id);
      const color = ev.grade ? POT_GRADES[ev.grade].color : it ? glowOf(it) : '#ffd447';
      const look = anim === 'awaken' ? 'awaken' : anim === 'break' ? 'break' : ev.result;
      stage.result(look === 'choose' ? 'success' : look, color);
      sfx(ev.result === 'success' || ev.result === 'up' ? (ev.result === 'up' ? 'legendary' : 'levelup') : ev.result === 'drop' ? 'hurt' : 'uncheck');
      ctx.rerender(true);
    }
    return ev;
  } finally {
    busy = false;
  }
}

export const forgeActions = {
  'fg-tab': (el, ctx) => { fg(ctx).tab = el.dataset.v; ctx.rerender(true); },
  'fg-pick': (el, ctx) => { forgeSelect(ctx, el.dataset.id); ctx.rerender(true); },
  'fg-mat': (el, ctx) => { fg(ctx).mat = el.dataset.id; ctx.rerender(true); },
  'fg-enhance': (el, ctx) => run(ctx, 'item/enhance', { id: fg(ctx).id }, (ev) => (ev.result === 'success' ? `+${ev.lv} 성공!` : ev.result === 'drop' ? `하락… +${ev.lv}` : '실패')),
  'fg-break': async (el, ctx) => {
    const f = fg(ctx);
    const mat = ctx.state.inventory.find((x) => x.id === f.mat);
    if (!mat || !(await confirmDialog(`재료 「${esc(mat.name)}」이(가) 사라져요. 돌파할까요?`, { ok: '돌파' }))) return;
    stage.matItem = mat;
    await run(ctx, 'item/breakthrough', { id: f.id, materialId: f.mat }, (ev) => `${ev.breaks}차 돌파! 최대 +${ev.cap}`, 'break');
    f.mat = null;
  },
  'fg-awaken': (el, ctx) => run(ctx, 'item/awaken', { id: fg(ctx).id }, (ev) => `${ev.awaken}단계 각성!`, 'awaken'),
  'fg-pot': (el, ctx) => {
    stage.cubeKind = 'black';
    return run(ctx, 'item/potential', { id: fg(ctx).id }, (ev) => `${POT_GRADES[ev.grade].label} 잠재능력!`, 'cube');
  },
  'fg-cube': (el, ctx) => {
    stage.cubeKind = el.dataset.kind;
    return run(ctx, 'item/cube', { id: fg(ctx).id, kind: el.dataset.kind }, (ev) => (ev.result === 'up' ? `${POT_GRADES[ev.grade].label} 등급 상승!` : ev.pending ? '결과를 골라 주세요' : '재설정'), 'cube');
  },
  'fg-choose': (el, ctx) => run(ctx, 'item/cubeChoose', { id: fg(ctx).id, keep: el.dataset.keep }, (ev) => (ev.keep === 'after' ? '새 옵션 적용' : '이전 옵션 유지'), 'awaken'),
};

/** 장비 상세 등에서 대장간으로 */
export function openForgeFor(ctx, id, tab = 'enhance') {
  forgeSelect(ctx, id, tab);
  ctx.ui.shopMode = 'forge';
  if (ctx.switchTab) ctx.switchTab('shop');
}

