// 장비 분해 창: 등급을 골라 한꺼번에 보석 조각으로 (용사 › 가방 › 분해)
import { GEMS, RARITIES, RARITY_ORDER } from '../../core/constants.js';
import { dismantleGroups, dismantleTotal } from '../../core/dismantle.js';
import { gemIcon, uiIcon } from '../shared/sprite-canvas.js';
import { confirmDialog, openModal } from './ui.js';

/** 받을 보석 조각 줄 */
export const gemsHtml = (gems) => Object.entries(gems).map(([g, n]) => `<span class="dm-gem" title="${GEMS[g].label}">${gemIcon(g, 1)} ${n.toLocaleString('ko-KR')}</span>`).join('');

export function openDismantle(ctx) {
  const pick = new Set(ctx.ui.dmPick || ['common']);
  let keepBetter = ctx.ui.dmKeep !== false;
  openModal(`
    <h3>${uiIcon('sword', 1)} 장비 분해</h3>
    <p class="muted small" style="margin:0 0 6px">고른 등급의 장비를 보석 조각으로 바꿔요. 되돌릴 수 없어요.</p>
    <div class="dm-list" id="dm-list"></div>
    <label class="dm-row"><input type="checkbox" id="dm-keep" ${keepBetter ? 'checked' : ''}><span>지금 장착한 것보다 좋은 장비는 남기기</span></label>
    <p class="muted small" style="margin:4px 0">장착 중 · 잠금 · 강화했거나 룬, 보석, 잠재능력이 있는 장비는 늘 빠져요.</p>
    <div class="dm-sum" id="dm-sum"></div>
    <div class="modal-actions"><span class="spacer"></span><button class="btn ghost" data-a="cancel">취소</button><button class="btn primary" data-a="ok"></button></div>`,
  (el, close) => {
    const ok = el.querySelector('[data-a=ok]');
    const chosen = () => {
      const groups = dismantleGroups(ctx.state, { keepBetter });
      return { groups, items: RARITY_ORDER.filter((r) => pick.has(r)).flatMap((r) => groups[r]) };
    };
    const draw = () => {
      const { groups, items } = chosen();
      el.querySelector('#dm-list').innerHTML = RARITY_ORDER.map((r) => `<label class="dm-row ${groups[r].length ? '' : 'none'}">
        <input type="checkbox" data-r="${r}" ${pick.has(r) ? 'checked' : ''}><b class="t-${r}">${RARITIES[r].label}</b><span class="spacer"></span><span>${groups[r].length}개</span></label>`).join('');
      el.querySelector('#dm-sum').innerHTML = items.length ? `<span>받을 보석 조각</span>${gemsHtml(dismantleTotal(items))}` : '<span class="muted">고른 등급에 분해할 장비가 없어요.</span>';
      ok.textContent = `${items.length}개 분해`;
      ok.disabled = !items.length;
    };
    draw();
    el.addEventListener('change', (e) => {
      const r = e.target.dataset.r;
      if (r) { if (e.target.checked) pick.add(r); else pick.delete(r); }
      if (e.target.id === 'dm-keep') keepBetter = e.target.checked;
      ctx.ui.dmPick = [...pick];
      ctx.ui.dmKeep = keepBetter;
      draw();
    });
    el.querySelector('[data-a=cancel]').addEventListener('click', close);
    ok.addEventListener('click', async () => {
      const { items } = chosen();
      const rare = ['epic', 'legendary'].map((r) => [r, items.filter((x) => x.rarity === r).length]).filter(([, n]) => n);
      close();
      if (rare.length && !(await confirmDialog(`${rare.map(([r, n]) => `<b class="t-${r}">${RARITIES[r].label} ${n}개</b>`).join(', ')}가 들어 있어요. 분해할까요?`, { ok: '분해', danger: true }))) return;
      await ctx.act('item/dismantle', { ids: items.map((x) => x.id) });
    });
  });
}
