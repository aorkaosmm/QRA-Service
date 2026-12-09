// 상자 개봉: 상점 상자 · 임무 보상 · 레벨 달성 · 퍼펙트 데이 · 필드 보스 · 레이드 보물상자가 모두 같은 연출로 열린다.
// 상자가 떨어져 흔들리다 열리고(눌러서 바로 열기), 떠오른 장비의 카드(능력치 · 옵션 등급 · 유니크 · 세트)를 보여 준다.
import { GEMS, GEM_ORDER } from '../../core/constants.js';
import { heroStats } from '../../core/progression.js';
import { classWeapon } from '../../core/jobs.js';
import { weaponTypeOf } from '../../core/items.js';
import { uiIcon, gemIcon } from '../shared/sprite-canvas.js';
import { esc, openModal } from './ui.js';
import { sfx } from '../shared/sfx.js';
import { itemCardHtml } from './forms.js';
import { ChestStage, bestRarity } from './chest-stage.js';

const fmt = (n) => Math.round(n).toLocaleString('ko-KR');
const GRADE = { legendary: '★ 전설 ★', epic: '◆ 영웅 ◆', rare: '희귀', uncommon: '고급', common: '일반' };

/** 보상 출처 → 상자 모양 (나무 · 황금 · 레이드) */
export function chestKindFor(source, key = '') {
  if (source === 'raid') return 'raid';
  if (source === 'reward') return key === 'best' ? 'raid' : key === 'great' ? 'gold' : 'wood';
  if (source === 'shop') return key === 'goldChest' ? 'gold' : 'wood';
  if (source === 'perfect' || source === 'levelup' || source === 'fieldBoss' || source === 'pass') return 'gold';
  // 사냥터 단계 보스 보상은 레이드처럼 보랏빛 큰 상자
  if (source === 'fieldStage') return 'raid';
  return 'wood';
}

/**
 * @param {object} ctx
 * @param {{ kind?: string, title?: string, sub?: string, items?: object[], gold?: number, xp?: number, gems?: object, onClose?: Function }} o
 */
export function openChest(ctx, { kind = 'wood', title = '보물 상자', sub = '', items = [], gold = 0, xp = 0, gems = null, onClose = null } = {}) {
  const list = items.filter(Boolean);
  const best = bestRarity(list);
  const gear = heroStats(ctx.state).gear;
  const single = list.length === 1 ? list[0] : null;
  const need = classWeapon(ctx.state.job ? ctx.state.job.path : []);
  const canEquip = single && !(single.slot === 'weapon' && need && weaponTypeOf(single) !== need)
    && ctx.state.inventory.some((it) => it.id === single.id) && !(gear[single.slot] && gear[single.slot].id === single.id);
  const gemChips = gems ? GEM_ORDER.filter((k) => gems[k]).map((k) => `<span class="gem-chip">${gemIcon(k, 1)}${GEMS[k].label} +${gems[k]}</span>`).join('') : '';
  const extras = gold || xp || gemChips ? `
    <div class="co-extra">
      ${gold ? `<span>${uiIcon('coin', 1)} 골드 <b>+${fmt(gold)}</b></span>` : ''}
      ${xp ? `<span>${uiIcon('star', 1)} 경험치 <b>+${fmt(xp)}</b></span>` : ''}
      ${gemChips ? `<span class="gems">${gemChips}</span>` : ''}
    </div>` : '';
  const html = `
    <div class="chest-open rc-${best}">
      <div class="co-title">${esc(title)}</div>
      ${sub ? `<div class="co-sub">${esc(sub)}</div>` : ''}
      <div class="co-stage" role="button" aria-label="상자 열기"></div>
      <div class="co-hint">상자를 누르면 바로 열려요</div>
      <div class="co-reveal" hidden>
        ${list.length ? `<div class="co-grade t-${best}">${GRADE[best]}${list.length > 1 ? ` <small>장비 ${list.length}개</small>` : ''}</div>` : ''}
        ${list.map((it) => itemCardHtml(ctx, it, { compare: gear[it.slot] && gear[it.slot].id !== it.id ? gear[it.slot] : null, compact: list.length > 1 })).join('')}
        ${extras}
      </div>
      <div class="modal-actions">
        ${canEquip ? '<button class="btn" data-a="equip" disabled>바로 장착</button>' : ''}
        <span class="spacer"></span>
        <button class="btn primary" data-a="ok" autofocus>열기</button>
      </div>
    </div>`;
  let closed = false;
  const timers = [];
  openModal(html, (el, close) => {
    const okBtn = el.querySelector('[data-a=ok]');
    const done = () => {
      if (closed) return;
      closed = true;
      timers.forEach(clearTimeout);
      close();
      if (onClose) onClose();
    };
    const reveal = () => {
      el.querySelector('.co-hint').hidden = true;
      el.querySelector('.co-reveal').hidden = false;
      okBtn.textContent = '확인';
      const eq = el.querySelector('[data-a=equip]');
      if (eq) eq.disabled = false;
    };
    const reduced = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const stage = new ChestStage({
      kind, items: list, gold, reduced,
      onOpen: (quiet) => {
        if (quiet) return;
        sfx('chestOpen');
        timers.push(setTimeout(() => sfx(best === 'legendary' ? 'legendary' : 'loot'), 140));
      },
      onReveal: reveal,
    });
    const host = el.querySelector('.co-stage');
    stage.attach(host);
    if (stage.revealed || reduced) reveal();
    // 흔들리는 동안 덜컹덜컹
    for (let t = 0.34; t < stage.openAt - 0.05; t += 0.24) timers.push(setTimeout(() => { if (!stage.opened) sfx('rattle'); }, t * 1000));
    host.addEventListener('click', () => stage.skip());
    okBtn.addEventListener('click', () => {
      // 아직 안 열렸으면 먼저 연다 (결과를 못 보고 닫히지 않게)
      if (!stage.opened) { stage.skip(); return; }
      if (!stage.revealed) { stage.revealed = true; reveal(); return; }
      done();
    });
    const eq = el.querySelector('[data-a=equip]');
    if (eq) {
      eq.addEventListener('click', async () => {
        await ctx.act('item/equip', { id: single.id });
        done();
      });
    }
  }, { dismissible: true });
  // 바깥 클릭 · ESC 로 닫혀도 다음 상자가 나오도록
  const watch = setInterval(() => {
    if (!document.querySelector('.chest-open')) {
      clearInterval(watch);
      timers.forEach(clearTimeout);
      if (!closed) { closed = true; if (onClose) onClose(); }
    }
  }, 200);
}
