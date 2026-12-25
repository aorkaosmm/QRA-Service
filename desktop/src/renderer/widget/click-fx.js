// 터치 효과 (꾸미기 › 터치): 앱 어느 화면이든 누른 자리에서 도트 조각이 터지고 0.9초 뒤 스스로 사라진다.
// 화면에 남는 것이 없도록 묶음 하나(.cfx)만 만들고, 애니메이션이 끝나면 통째로 지운다.
import { uiIcon } from '../shared/sprite-canvas.js';

const R = (a, b) => a + Math.random() * (b - a);
const MAX_LIVE = 10; // 빠르게 연타하거나 길게 밀어도 동시에 10묶음까지만
const TRAIL = { first: 14, step: 44, ms: 70, pieces: 3 }; // 밀 때: 처음 14px, 그 뒤 44px · 0.07초마다 조각 3개씩

/** id별 조각 만들기: [html, dx, dy, 회전, 지연] */
const KINDS = {
  sparkle: () => Array.from({ length: 7 }, (_, i) => { const a = (i / 7) * Math.PI * 2; return [uiIcon('star', 1), Math.cos(a) * R(18, 30), Math.sin(a) * R(18, 30), 0, 0]; }),
  heart: () => Array.from({ length: 5 }, () => [uiIcon('heart', 1), R(-22, 22), R(-46, -26), R(-15, 15), R(0, 0.12)]),
  petal: () => Array.from({ length: 8 }, () => [`<i class="px-dot" style="--c:${Math.random() < 0.5 ? '#ffb7d0' : '#ff8fb8'}"></i>`, R(-30, 30), R(10, 34), R(-180, 180), R(0, 0.15)]),
  stamp: () => [[uiIcon('stamp', 3), 0, 0, -14, 0]],
  coin: () => Array.from({ length: 5 }, (_, i) => [uiIcon('coin', 1), (i - 2) * 10, R(-40, -24), 0, i * 0.04]),
  snow: () => Array.from({ length: 9 }, () => [`<i class="px-dot" style="--c:#ffffff"></i>`, R(-32, 32), R(-8, 30), 0, R(0, 0.2)]),
  slime: () => [[uiIcon('slime', 2), 0, -18, 0, 0]],
  firework: () => Array.from({ length: 12 }, (_, i) => { const a = (i / 12) * Math.PI * 2; const c = ['#ff5c6c', '#ffd447', '#6fdc8c', '#4aa8ff', '#b46cff'][i % 5]; return [`<i class="px-dot" style="--c:${c}"></i>`, Math.cos(a) * 34, Math.sin(a) * 34, 0, 0]; }),
  rainbow: () => [['<i class="cfx-ring"></i>', 0, 0, 0, 0], ['<i class="cfx-ring r2"></i>', 0, 0, 0, 0.12]],
};

/** el 가운데(또는 x, y)에서 효과 터뜨리기. trail = 밀 때 따라오는 작은 효과 */
export function clickFx(id, at, { trail = false } = {}) {
  const make = KINDS[id];
  if (!make || typeof document === 'undefined') return;
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  let x = at && at.x;
  let y = at && at.y;
  if (at && at.getBoundingClientRect) {
    const r = at.getBoundingClientRect();
    x = r.left + r.width / 2;
    y = r.top + r.height / 2;
  }
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  // 연타해도 끊기지 않게: 가득 차면 가장 오래된 묶음을 지우고 새로 낸다
  const live = document.querySelectorAll('.cfx');
  if (live.length >= MAX_LIVE) live[0].remove();
  const box = document.createElement('div');
  box.className = `cfx cfx-${id}`;
  box.style.left = `${Math.round(x)}px`;
  box.style.top = `${Math.round(y)}px`;
  let parts = make();
  // 고르게 뽑아 양쪽으로 퍼지는 모양은 그대로
  if (trail && parts.length > TRAIL.pieces) parts = parts.filter((_, i) => i % Math.ceil(parts.length / TRAIL.pieces) === 0);
  box.innerHTML = parts.map(([h, dx, dy, rot, d]) => `<span style="--dx:${dx.toFixed(1)}px;--dy:${dy.toFixed(1)}px;--r:${rot.toFixed(0)}deg;animation-delay:${d.toFixed(2)}s">${h}</span>`).join('');
  document.body.appendChild(box);
  setTimeout(() => box.remove(), 1100);
}

/**
 * 앱 전체에 터치 효과 걸기: 누를 때마다 한 번, 밀어서 넘길 때는 손가락을 따라 작은 효과가 이어진다.
 * 단추 동작보다 먼저 보고(capture) 동작 · 스크롤은 막지 않는다(passive). 코드로 누른 것(좌표 없음)은 뺀다.
 * trailOff() 가 참이면(흔들림 · 번쩍임 줄이기) 밀 때의 효과는 쉰다.
 */
export function bindClickFx(currentId, trailOff = () => false) {
  document.addEventListener('click', (e) => {
    if (!e.isTrusted || (!e.clientX && !e.clientY)) return;
    // 꾸미기에서 효과를 고를 때는 그 효과의 미리보기만
    if (e.target && e.target.closest && e.target.closest('.deco-card[data-cat="click"]')) return;
    clickFx(currentId(), { x: e.clientX, y: e.clientY });
  }, true);

  // 화면이 스크롤되는 동안에는 pointermove 가 끊기므로 touchmove 를 쓴다
  let last = null;
  const start = (e) => {
    const t = e.touches[0];
    last = e.touches.length === 1 ? { x: t.clientX, y: t.clientY, at: 0, need: TRAIL.first } : null;
  };
  const move = (e) => {
    const t = e.touches[0];
    if (!last || !t || e.touches.length !== 1) return;
    const now = performance.now();
    if (now - last.at < TRAIL.ms || Math.hypot(t.clientX - last.x, t.clientY - last.y) < last.need) return;
    last = { x: t.clientX, y: t.clientY, at: now, need: TRAIL.step };
    if (!trailOff()) clickFx(currentId(), last, { trail: true });
  };
  const end = () => { last = null; };
  const opt = { capture: true, passive: true };
  document.addEventListener('touchstart', start, opt);
  document.addEventListener('touchmove', move, opt);
  document.addEventListener('touchend', end, opt);
  document.addEventListener('touchcancel', end, opt);
}
