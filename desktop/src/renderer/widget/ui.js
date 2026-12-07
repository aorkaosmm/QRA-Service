// 위젯 공용 UI 도우미: 이스케이프, 토스트, 떠오르는 글자, 모달, 확인창
import { uiIcon } from '../shared/sprite-canvas.js';
import { jobTitle, jobTitleColor } from '../../shared/job-looks.js';
import { isWebUrl, linkLabel } from '../../core/links.js';

export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** 캐릭터 이름 위에 붙이는 작은 직업 글씨 (예: 「3차 가디언」, 직업 계열 색) */
export const jobLine = (jobId) => `<small class="jt" style="--jc:${jobTitleColor(jobId)}">${esc(jobTitle(jobId))}</small>`;

export const stars = (n) => '★'.repeat(n);

export function timeAgo(ts) {
  const d = new Date(ts);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const root = () => document.getElementById('app');

export function toast(html, { kind = '', life = 2400 } = {}) {
  const box = document.getElementById('toasts');
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.style.setProperty('--life', `${life}ms`);
  el.innerHTML = html;
  box.appendChild(el);
  while (box.children.length > 3) box.firstChild.remove();
  setTimeout(() => el.remove(), life + 400);
}

/** 요소 위에서 글자가 떠오른다 */
export function floatText(anchor, html, { cls = '', dx = 0, dy = 0, delay = 0 } = {}) {
  const host = root();
  if (!host) return;
  const hostRect = host.getBoundingClientRect();
  let r = anchor && anchor.isConnected ? anchor.getBoundingClientRect() : null;
  if (!r || (!r.width && !r.height)) r = { left: hostRect.left + hostRect.width / 2, top: hostRect.top + 70, width: 0 };
  const el = document.createElement('div');
  // 창(모달) 안에서 누른 줄이면 창 위로 띄운다
  el.className = `float-text ${cls}${anchor && anchor.isConnected && anchor.closest('#modal-root') ? ' over' : ''}`;
  el.innerHTML = html;
  el.style.left = `${r.left - hostRect.left + r.width / 2 - 20 + dx}px`;
  el.style.top = `${r.top - hostRect.top - 6 + dy}px`;
  el.style.animationDelay = `${delay}ms`;
  el.style.opacity = '0';
  host.appendChild(el);
  setTimeout(() => el.remove(), 1300 + delay);
}

let modalClose = null;

/**
 * 모달 열기. mount(el, close) 에서 이벤트 연결.
 * onClose(reason): 창이 닫히면 불린다. reason = 'replaced'(다른 창이 열리며 닫힘) · 'closed'(그 밖: 버튼 · Esc · 바깥 · 뒤로 가기)
 */
export function openModal(html, mount, { dismissible = true, onClose = null } = {}) {
  closeModal('replaced');
  const holder = document.getElementById('modal-root');
  holder.innerHTML = `<div class="modal-backdrop"><div class="modal" role="dialog">${html}</div></div>`;
  const backdrop = holder.firstElementChild;
  const modal = backdrop.firstElementChild;
  let closed = false;
  const close = (reason) => {
    if (closed) return;
    closed = true;
    holder.innerHTML = '';
    document.removeEventListener('keydown', onKey);
    modalClose = null;
    if (onClose) onClose(reason === 'replaced' ? 'replaced' : 'closed');
  };
  const onKey = (e) => {
    if (e.key === 'Escape' && dismissible) close();
  };
  document.addEventListener('keydown', onKey);
  if (dismissible) backdrop.addEventListener('mousedown', (e) => { if (e.target === backdrop) close(); });
  modalClose = close;
  if (mount) mount(modal, close);
  const first = modal.querySelector('[autofocus]');
  if (first) setTimeout(() => first.focus(), 30);
  return close;
}

export function closeModal(reason) {
  if (modalClose) modalClose(reason);
}

export const isModalOpen = () => Boolean(modalClose);

/** 확인창. 확인 → true, 취소 · Esc · 바깥 · 뒤로 가기 → false */
export function confirmDialog(message, { ok = '확인', danger = false } = {}) {
  return new Promise((resolve) => {
    let answer = false;
    openModal(
      `<h3>${uiIcon('lock', 1)} 확인</h3><p style="margin:0 0 4px">${message}</p>
       <div class="modal-actions"><span class="spacer"></span>
       <button class="btn ghost" data-r="0">취소</button>
       <button class="btn ${danger ? 'danger' : 'primary'}" data-r="1" autofocus>${esc(ok)}</button></div>`,
      (el, close) => {
        el.querySelectorAll('[data-r]').forEach((b) => b.addEventListener('click', () => {
          answer = b.dataset.r === '1';
          close();
        }));
      },
      { onClose: () => resolve(answer) },
    );
  });
}

/**
 * 일정 링크 열기: Windows 는 기본 브라우저(메인 프로세스), 안드로이드는 브라우저 앱(네이티브), 웹은 새 탭.
 * 웹 주소(http · https)가 아니면 열지 않는다.
 */
export async function openLink(api, url) {
  if (!isWebUrl(url)) {
    toast('열 수 없는 링크예요.', { kind: 'error' });
    return false;
  }
  toast(`${uiIcon('link', 1)} ${esc(linkLabel(url))} 여는 중…`, { life: 1400 });
  if (api && api.openUrl) {
    try {
      const ok = await api.openUrl(url);
      if (ok === false) toast('링크를 열 앱을 찾지 못했어요.', { kind: 'error' });
      return ok !== false;
    } catch {
      // 아래 새 탭으로
    }
  }
  window.open(url, '_blank', 'noopener,noreferrer');
  return true;
}
