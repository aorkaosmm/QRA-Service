// 대장간 (용사 › 대장간): 강화 · 돌파 · 각성 · 잠재능력(큐브) · 홈 · 룬·보석
import { RARITIES, SLOTS, SLOT_ORDER, GEMS, GEM_ORDER } from '../../../core/constants.js';
import {
  SOCKET_MAX, socketsOf, socketCost, socketClearCost, cantAddSocket, RUNES, RUNE_IDS, runeUpgradeCost, nextRune,
  GEM_TIERS, gemName, gemMods, RUNEWORDS, runewordsFor, socketMods, socketLabel,
} from '../../../core/sockets.js';
import { modText } from '../../../core/mods.js';
import {
  ENHANCE, AWAKEN_MAX, CUBES, POT_GRADES, enhOf, enhanceCap, enhanceRate, enhanceCost, breakCost, canBeMaterial,
  canAwakenRarity, awakenCost, potUnlockCost, cubeCost, effectiveStats, potLineText, enhLabel, potLineCount,
} from '../../../core/forge.js';
import { WEAPON_LABELS, classWeapon } from '../../../core/jobs.js';
import { weaponTypeOf } from '../../../core/items.js';
import { SHARD_BANDS, SHARD_MERGE, bandByN, bandOf, craftCost, nextShard, CRAFT_MASTER, CRAFT_NOUNS } from '../../../core/craft.js';
import { craftLevel } from '../../../core/engine.js';
import { ITEM_CATS, CAT_LABELS, slotOfCat, bestTier } from '../../../core/item-db.js';
import { RARITY_ORDER } from '../../../core/constants.js';
import { openItemDetail } from '../forms.js';
import { uiIcon, gemIcon, shardIcon, itemIcon } from '../../shared/sprite-canvas.js';
import { esc, confirmDialog } from '../ui.js';
import { sfx } from '../../shared/sfx.js';
import { ForgeStage } from '../forge-stage.js';

/** 대장간 무대(모루·망치·불빛)는 하나만 만들어 다시 그릴 때마다 옮겨 붙인다 */
const stage = new ForgeStage();
const RARITY_GLOW = { common: '#f4f6fa', uncommon: '#5cd65c', rare: '#4a9dff', epic: '#b65cff', legendary: '#ffe03a' };
const glowOf = (it) => (it.pot ? POT_GRADES[it.pot.grade].color : RARITY_GLOW[it.rarity]);
let busy = false;

const fmt = (n) => Math.round(n).toLocaleString('ko-KR');
const STAT_LABELS = { atk: '공격', def: '방어', hp: '체력', luck: '행운' };
const TABS = [['enhance', '강화'], ['break', '돌파'], ['awaken', '각성'], ['pot', '잠재능력'], ['socket', '홈'], ['rune', '룬·보석'], ['craft', '제작']];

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
      <div class="fg-ico">${itemIcon(it, 3)}</div>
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
      <div class="muted small">무작위 옵션 ${potLineCount(it)}줄이 붙어요 (고급 · 희귀 · 영웅 · 전설). 영웅 장비는 희귀, 전설 장비는 희귀 이상이 나오기 쉬워요.</div>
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

const modsLine = (mods) => Object.entries(mods).map(([k, v]) => modText(k, v)).join(' · ');
const runeChip = (id, extra = '') => `<span class="rune-chip r${Math.ceil(RUNES[id].rank / 6.5)}"${extra}>${id}</span>`;
const sockBox = (x) => (x
  ? x.t === 'rune' ? `<span class="sock full" title="${esc(socketLabel(x))}">${runeChip(x.id)}</span>` : `<span class="sock full" title="${esc(socketLabel(x))}">${gemIcon(x.color, 1)}<i>${x.tier}</i></span>`
  : '<span class="sock" title="빈 홈"></span>');

function socketTab(ctx, it) {
  const s = ctx.state;
  const max = SOCKET_MAX[it.slot] || 0;
  if (!max) return '<div class="fg-panel"><div class="fg-big">홈 없음</div><div class="muted small">이 부위에는 홈을 뚫을 수 없어요.</div></div>';
  const so = socketsOf(it);
  const why = cantAddSocket(it);
  const addCost = why ? null : { gold: socketCost(it) };
  const empty = so.indexOf(null) >= 0;
  const sm = socketMods(it);
  const runes = RUNE_IDS.filter((id) => s.runes[id] > 0);
  const gems = [];
  for (const g of GEM_ORDER) for (let t = 3; t >= 1; t--) if (s.gemStones[g][t - 1] > 0) gems.push([g, t, s.gemStones[g][t - 1]]);
  const rws = runewordsFor(it);
  const filled = so.filter(Boolean);
  return `<div class="fg-panel">
    <div class="fg-big">홈 ${so.length} / ${max}${it.rw ? ` <span class="rw-name">룬워드 「${esc(RUNEWORDS.find((r) => r.id === it.rw).name)}」</span>` : ''}</div>
    <div class="sock-row">${so.map(sockBox).join('')}${'<span class="sock locked"></span>'.repeat(max - so.length)}</div>
    ${Object.keys(sm).length ? `<div class="small sock-mods">${esc(modsLine(sm))}</div>` : ''}
    ${addCost ? `<div class="fg-act"><span class="small muted">${so.length + 1}번째 홈</span>${costHtml(s, addCost)}<button class="btn gold" data-act="fg-sock-add" ${affordable(s, addCost) ? '' : 'disabled'}>홈 뚫기</button></div>` : `<div class="small muted">${esc(why)}</div>`}
    ${empty ? `<div class="section-title small">빈 홈에 박기 (앞에서부터)</div>
      <div class="sock-pick">${runes.map((id) => `<button class="sock-opt" data-act="fg-sock-put" data-kind="rune" data-rune="${id}" title="${esc(modsLine(it.slot === 'weapon' ? RUNES[id].w : RUNES[id].a))}">${runeChip(id)}<small>×${s.runes[id]}</small></button>`).join('')}
      ${gems.map(([g, t, n]) => `<button class="sock-opt" data-act="fg-sock-put" data-kind="gem" data-color="${g}" data-tier="${t}" title="${esc(gemName(g, t))} · ${esc(modsLine(gemMods(g, t, it.slot)))}">${gemIcon(g, 1)}<i>${t}</i><small>×${n}</small></button>`).join('')}
      ${runes.length || gems.length ? '' : '<span class="muted small">룬이나 보석이 없어요. 사냥터 · 단계 보스 · 레이드에서 룬을, [룬·보석] 탭에서 보석을 만들 수 있어요.</span>'}</div>` : ''}
    ${filled.length || it.rw ? `<div class="fg-act"><span class="small muted">홈 비우기 (안의 룬 · 보석은 사라져요)</span>${costHtml(s, { gold: socketClearCost(it) })}<button class="btn ghost" data-act="fg-sock-clear" ${s.hero.gold >= socketClearCost(it) ? '' : 'disabled'}>비우기</button></div>` : ''}
    ${it.rarity === 'common' && !it.rw && rws.length ? `<details class="rw-list"><summary class="small">이 장비로 만들 수 있는 룬워드 ${rws.length}개 (홈 수 = 룬 수, 순서대로)</summary>
      ${rws.map((r) => `<div class="rw-row"><b>${esc(r.name)}</b> ${[...r.runes].map((id) => runeChip(id)).join('')}<div class="small">${esc(modsLine(r.mods))}</div></div>`).join('')}</details>`
      : it.rarity !== 'common' ? '<div class="muted small">룬워드는 일반(흰색) 장비에만 만들 수 있어요. 이 장비에는 룬 · 보석 옵션만 붙어요.</div>' : ''}
  </div>`;
}

function runeTab(ctx) {
  const s = ctx.state;
  const runes = RUNE_IDS.filter((id) => s.runes[id] > 0);
  const gemRow = (g) => {
    const st = s.gemStones[g];
    const have = [s.gems[g] || 0, st[0], st[1], st[2]];
    const btn = (t) => {
      const T = GEM_TIERS[t - 1];
      const ok = have[t - 1] >= T.need && s.hero.gold >= T.gold;
      return `<button class="btn small" data-act="fg-gem" data-color="${g}" data-tier="${t}" ${ok ? '' : 'disabled'} title="${esc(gemName(g, t))}: 재료 ${T.need}개 + ${fmt(T.gold)}G${T.fail ? ` · 실패 ${T.fail * 100}% (재료 ${T.lose}개 · 골드를 잃어요)` : ''}">→${t}</button>`;
    };
    const cell = (label, n) => `<span class="gem-n"><small>${label}</small><b>${fmt(n)}</b></span>`;
    return `<div class="gemup-row"><div class="gem-nm">${gemIcon(g, 1)}<b>${esc(GEMS[g].name)}</b></div>
      <div class="gem-steps">${cell('조각', have[0])}${btn(1)}${cell('보석', have[1])}${btn(2)}${cell('상급', have[2])}${btn(3)}${cell('완벽', have[3])}</div></div>`;
  };
  return `<div class="fg-panel">
    <div class="fg-big">룬 <span class="muted small">같은 룬 3개 + 골드 → 다음 룬 (N부터 보석도)</span></div>
    <div class="rune-grid">${runes.length ? runes.map((id) => {
      const c = runeUpgradeCost(id);
      const to = nextRune(id);
      const ok = to && s.runes[id] >= c.runes && s.hero.gold >= c.gold && (!c.gem || s.gemStones[c.gem.color][c.gem.tier - 1] > 0);
      return `<div class="rune-cell">${runeChip(id)}<small>×${s.runes[id]} · Lv ${RUNES[id].lv}</small>
        ${to ? `<button class="btn small" data-act="fg-rune-up" data-rune="${id}" ${ok ? '' : 'disabled'} title="${c.runes}개 + ${fmt(c.gold)}G${c.gem ? ` + ${esc(gemName(c.gem.color, c.gem.tier))}` : ''}">→${to}</button>` : ''}</div>`;
    }).join('') : '<span class="muted small rune-empty">아직 룬이 없어요. 사냥터(처치 3000마리에 1개쯤) · 단계 보스 · 레이드에서 나와요.</span>'}</div>
    <div class="fg-big">보석 <span class="muted small">조각 10 → 보석 · 10 → 상급(실패 ${GEM_TIERS[1].fail * 100}%) · 10 → 완벽한(실패 ${GEM_TIERS[2].fail * 100}%)</span></div>
    ${GEM_ORDER.map(gemRow).join('')}
    <details class="rw-list"><summary class="small">룬워드 도감 (${RUNEWORDS.length}개 · 일반 장비 + 홈 수 = 룬 수)</summary>
      ${['weapon', 'armor', 'cape'].map((sl) => `<div class="section-title small">${SLOTS[sl].label}</div>${RUNEWORDS.filter((r) => r.slots.includes(sl)).map((r) => `<div class="rw-row"><b>${esc(r.name)}</b> ${[...r.runes].map((id) => runeChip(id)).join('')}<div class="small">${esc(modsLine(r.mods))}</div></div>`).join('')}`).join('')}
    </details>
  </div>`;
}

/* ── 제작: 장비 조각 → 제작 전용 장비 ─────────────────────────────── */

function craftPick(ctx) {
  if (!ctx.ui.craft) ctx.ui.craft = { cat: classWeapon(ctx.state.job.path) || 'sword', rarity: 'rare', band: bandOf(craftLevel(ctx.state, { lo: 1, hi: 100 })).n };
  return ctx.ui.craft;
}
const OPTION_TEXT = { common: '옵션 없음 · 룬워드 바탕으로 좋아요', uncommon: '옵션 1개', rare: '옵션 1~2개', epic: '옵션 3~6개', legendary: '옵션 4~6개' };

function craftTab(ctx) {
  const s = ctx.state;
  const p = craftPick(ctx);
  const band = bandByN(p.band);
  const level = craftLevel(s, band);
  const cost = craftCost(p.rarity, level);
  const have = (r) => s.shards[r][band.n - 1];
  const ok = have(p.rarity) >= cost.shards && s.hero.gold >= cost.gold;
  const sample = { id: 'sample', slot: slotOfCat(p.cat), weaponType: p.cat, rarity: p.rarity, level, name: 'sample', craft: band.n, mods: [], base: `${p.cat}-1-${Math.min(2, Math.floor((band.n - 1) / 2))}` };
  return `<div class="fg-panel craft">
    <div class="fg-big">제작 전용 장비 <span class="muted small">장비를 분해한 조각으로 만들어요</span></div>
    <div class="seg wrap">${ITEM_CATS.map((c) => `<button data-act="fg-craft-set" data-k="cat" data-v="${c}" class="${p.cat === c ? 'on' : ''}">${CAT_LABELS[c]}</button>`).join('')}</div>
    <div class="craft-bands">${SHARD_BANDS.map((b) => `<button data-act="fg-craft-set" data-k="band" data-v="${b.n}" class="${p.band === b.n ? 'on' : ''}">${b.label}<small>Lv ${b.lo}~${b.hi}</small></button>`).join('')}</div>
    <div class="craft-rar">${RARITY_ORDER.map((r) => `<button data-act="fg-craft-set" data-k="rarity" data-v="${r}" class="${p.rarity === r ? 'on' : ''}">${shardIcon(r, 2)}<b class="t-${r}">${RARITIES[r].label}</b><small>${fmt(have(r))}개</small></button>`).join('')}</div>
    <div class="craft-out">${itemIcon(sample, 3)}<div><b class="t-${p.rarity}">${band.maker}의 ${CRAFT_NOUNS[p.cat]}</b><small>${RARITIES[p.rarity].label} · Lv ${level} · ${OPTION_TEXT[p.rarity]}</small>
      ${p.rarity === 'common' ? '' : `<small>${Math.round(CRAFT_MASTER * 100)}% 확률로 <b>걸작</b>: 옵션 대부분이 최고 티어(T${bestTier(level)})</small>`}</div></div>
    <div class="fg-row craft-go"><span class="fg-cost"><span class="${have(p.rarity) >= cost.shards ? 'ok' : 'no'}">${shardIcon(p.rarity, 1)}${fmt(have(p.rarity))}/${cost.shards}</span><span class="${s.hero.gold >= cost.gold ? 'ok' : 'no'}">${uiIcon('coin', 1)}${fmt(cost.gold)}</span></span>
      <button class="btn primary" data-act="fg-craft" ${ok ? '' : 'disabled'}>${uiIcon('hammer', 1)} 제작</button></div>
    <div class="section-title small">조각 합치기 · ${band.label}</div>
    <div class="craft-merge">${RARITY_ORDER.filter(nextShard).map((r) => `<button class="btn small" data-act="fg-merge" data-r="${r}" ${have(r) >= SHARD_MERGE[r] ? '' : 'disabled'}>${shardIcon(r, 1)}${SHARD_MERGE[r]} → ${shardIcon(nextShard(r), 1)}1</button>`).join('')}</div>
    <div class="muted small">바탕 능력치는 사냥터 장비보다 낮지만, 옵션이 잘 붙으면 더 좋아요. 제작 장비도 분해할 수 있어요(조각 1개).</div>
  </div>`;
}

/* ── 공개 ─────────────────────────────── */

export function forgeSignature(ctx) {
  const s = ctx.state;
  const f = fg(ctx);
  return JSON.stringify([s.shards, s.field.stage, ctx.ui.craft, f.id, f.tab, f.mat, f.last && f.last.at, s.hero.gold, s.hero.level, s.gems, s.runes, s.gemStones, s.inventory.map((i) => [i.id, i.enh, i.pot && i.pot.grade, Boolean(i.potNext), i.locked, i.sockets, i.rw]), s.hero.equipment]);
}

export function forgeRender(ctx) {
  const s = ctx.state;
  const f = fg(ctx);
  const it = selected(ctx);
  if (!it) return `${craftTab(ctx)}<div class="empty">가방에 장비가 없어요.</div>`;
  const body = f.tab === 'craft' ? craftTab(ctx) : f.tab === 'break' ? breakTab(ctx, it) : f.tab === 'awaken' ? awakenTab(ctx, it) : f.tab === 'pot' ? potTab(ctx, it) : f.tab === 'socket' ? socketTab(ctx, it) : f.tab === 'rune' ? runeTab(ctx) : enhanceTab(ctx, it);
  const equippedIds = SLOT_ORDER.map((sl) => s.hero.equipment[sl]).filter(Boolean);
  const pick = (x) => `<button class="inv-item rc-${x.rarity} r-${x.rarity} ${x.id === it.id ? 'picked' : ''}" data-act="fg-pick" data-id="${x.id}" title="${esc(enhLabel(x) + x.name)}">${itemIcon(x, 3)}${enhOf(x).lv ? `<span class="enh-tag">+${enhOf(x).lv}</span>` : ''}${x.pot ? `<span class="pot-dot" style="background:${POT_GRADES[x.pot.grade].color}"></span>` : ''}${socketsOf(x).length ? `<span class="sock-tag">${x.rw ? 'RW' : `◇${socketsOf(x).length}`}</span>` : ''}</button>`;
  const equipped = s.inventory.filter((x) => equippedIds.includes(x.id));
  const others = s.inventory.filter((x) => !equippedIds.includes(x.id))
    .sort((a, b) => RARITIES[b.rarity].rank - RARITIES[a.rarity].rank || enhOf(b).lv - enhOf(a).lv || b.level - a.level);
  return `
    <div class="fg-stage-host"></div>
    ${f.tab === 'craft' ? '' : itemCard(ctx, it)}
    <div class="fg-tabs">${TABS.map(([k, label]) => `<button data-act="fg-tab" data-v="${k}" class="${f.tab === k ? 'on' : ''}">${label}</button>`).join('')}</div>
    ${body}
    <div class="section-title">${uiIcon('sword', 1)} 장착 중</div>
    <div class="fg-pick">${equipped.map(pick).join('') || '<span class="muted small">없음</span>'}</div>
    <div class="section-title">${uiIcon('bag', 1)} 가방</div>
    <div class="fg-pick">${others.map(pick).join('')}</div>
    <p class="muted small rank-note">강화 +10부터 부위 보석 조각(무기 루비 · 투구 토파즈 · 갑옷 에메랄드 · 망토 사파이어)이 들어가요. 실패할 때마다 다음 확률이 5%p 올라요(장인의 기운). 홈은 무기 6 · 갑옷 6 · 투구 4 · 망토 4개까지 뚫을 수 있고, 보석만 박혀 있으면 더 뚫을 수 있어요(룬이 박히면 불가).</p>`;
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

/** 홈 · 룬 · 보석: 망치질 연출 → 엔진 → 결과 */
async function simple(ctx, type, payload, describe, look = () => 'success') {
  if (busy) return null;
  busy = true;
  try {
    sfx('hit');
    await stage.strike('enhance');
    const res = await ctx.act(type, payload);
    if (!res.ok) return null;
    const ev = res.events.find((e) => e.type === 'socket' || e.type === 'runeUpgrade' || e.type === 'gemCraft');
    if (ev) {
      const f = fg(ctx);
      const r = look(ev);
      f.last = { id: f.id, result: r, text: describe(ev), at: Date.now() };
      const it = ctx.state.inventory.find((x) => x.id === f.id);
      stage.result(r, it ? glowOf(it) : '#ffd447');
      sfx(r === 'up' ? 'legendary' : r === 'success' ? 'levelup' : 'uncheck');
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
  'fg-sock-add': (el, ctx) => simple(ctx, 'socket/add', { id: fg(ctx).id }, () => '홈 뚫기!'),
  'fg-sock-put': (el, ctx) => {
    const d = el.dataset;
    const payload = d.kind === 'rune' ? { id: fg(ctx).id, kind: 'rune', rune: d.rune } : { id: fg(ctx).id, kind: 'gem', color: d.color, tier: Number(d.tier) };
    return simple(ctx, 'socket/insert', payload, (ev) => (ev.runeword ? `룬워드 「${RUNEWORDS.find((r) => r.id === ev.runeword).name}」 완성!` : '박기 완료'), (ev) => (ev.runeword ? 'up' : 'success'));
  },
  'fg-sock-clear': async (el, ctx) => {
    if (!(await confirmDialog('홈 안의 룬 · 보석이 모두 사라져요. 비울까요?', { ok: '비우기' }))) return;
    return simple(ctx, 'socket/clear', { id: fg(ctx).id }, () => '홈을 비웠어요');
  },
  'fg-rune-up': (el, ctx) => simple(ctx, 'rune/upgrade', { rune: el.dataset.rune }, (ev) => `${ev.to} 룬 합성!`),
  'fg-gem': (el, ctx) => simple(ctx, 'gem/craft', { color: el.dataset.color, tier: Number(el.dataset.tier) }, (ev) => (ev.ok ? `${gemName(ev.color, ev.tier)} 완성!` : `실패… 재료 ${ev.lost}개 잃음`), (ev) => (ev.ok ? 'success' : 'fail')),
  'fg-craft-set': (el, ctx) => { const { k, v } = el.dataset; craftPick(ctx)[k] = k === 'band' ? Number(v) : v; ctx.rerender(true); },
  'fg-merge': async (el, ctx) => {
    const res = await ctx.act('shard/merge', { rarity: el.dataset.r, band: craftPick(ctx).band });
    if (res.ok) sfx('coin');
  },
  'fg-craft': async (el, ctx) => {
    if (busy) return;
    busy = true;
    try {
      sfx('hit');
      await stage.strike('enhance');
      const res = await ctx.act('item/craft', { ...craftPick(ctx) });
      const ev = res.ok && res.events.find((e) => e.type === 'crafted');
      if (!ev) return;
      const great = Boolean(ev.item.master);
      forgeSelect(ctx, ev.item.id);
      stage.setItem(ev.item, glowOf(ev.item));
      stage.result(great ? 'up' : 'success', glowOf(ev.item));
      sfx(great ? 'legendary' : 'levelup');
      ctx.rerender(true);
      openItemDetail(ctx, ev.item);
    } finally {
      busy = false;
    }
  },
  'fg-choose': (el, ctx) => run(ctx, 'item/cubeChoose', { id: fg(ctx).id, keep: el.dataset.keep }, (ev) => (ev.keep === 'after' ? '새 옵션 적용' : '이전 옵션 유지'), 'awaken'),
};

/** 장비 상세 등에서 대장간으로 */
export function openForgeFor(ctx, id, tab = 'enhance') {
  forgeSelect(ctx, id, tab);
  if (ctx.switchTab) ctx.switchTab('forge');
}

