// 처음 입장 튜토리얼: 화면을 어둡게 하고 설명하는 곳만 밝게(스포트라이트) + 말풍선.
// 단계마다 그 탭으로 실제로 옮겨 진짜 화면을 보여 준다. 끝내거나 건너뛰면 'tutorial/done' (계정 저장을 따라 다른 기기에서도 다시 안 나옴).
// 설정 › 계정 › '튜토리얼 다시 보기'로 언제든 다시.
import { uiIcon } from '../shared/sprite-canvas.js';
import { esc, closeModal } from './ui.js';

/** 단계: tab = 먼저 옮길 작은 탭, target = 밝힐 곳(선택자 · 함수, 없으면 가운데 말풍선만) */
export function tutorialSteps(platform) {
  const fieldWhere = platform === 'win'
    ? '용사는 화면 맨 아래 작업표시줄 위에서 저절로 사냥해요. 창을 닫아도 용사는 계속 싸워요.'
    : platform === 'android'
      ? '용사는 이 필드화면에서 저절로 사냥해요. 라이브 배경화면 · 화면 위 용사 · 홈 위젯도 모두 같은 필드예요.'
      : '용사는 이 필드화면에서 저절로 사냥해요.';
  return [
    { icon: 'star', title: 'CalendaRPG에 오신 걸 환영해요!', body: '일정을 지키면 내 용사가 강해지는 달력 RPG예요.<br>1분만 같이 둘러볼까요?' },
    { tab: 'calendar', target: '.cal-grid', icon: 'calendar', title: '달력', body: '빈 날짜를 누르면 바로 <b>일정 추가</b>, 일정이 있는 날은 그날 목록이 열려요.<br>여러 날 일정은 막대로 이어져요.' },
    { tab: 'today', target: '#view', icon: 'check', title: '오늘 할 일', body: '오늘 일정과 <b>일일임무</b>를 체크하면 경험치 · 골드 · <b>장비 상자</b>를 받아요.<br>매일 해내면 연속 보너스도 있어요.' },
    { target: platform === 'win' ? null : '#battle-strip', icon: 'sword', title: '필드', body: `${fieldWhere}<br>체크한 일정만큼 용사가 강해져요.` },
    { tab: 'dungeon', target: '.dg-picks', icon: 'dungeon', title: '던전', body: '<b>필드 보스</b>(매일 밤 9시) · <b>요일 던전</b> · <b>레이드</b>.<br>들어가면 자동으로 싸우고, 스킬 칸 3개가 쿨다운마다 저절로 써져요.' },
    { tab: 'bag', target: '#view', icon: 'bag', title: '용사', body: '가방에서 장비를 끼고 <b>전직</b>(3차까지)해요.<br>대장간 강화 · 상점 · <b>경매장</b>(다른 용사와 거래)도 여기 있어요.' },
    { tab: 'guild', target: '#view', icon: 'party', title: '소셜', body: '<b>길드 · 파티 · 친구</b>를 맺어요.<br>파티원은 레이드에 함께 들어가고, 공용 일정을 같이 써요.' },
    { target: '#chat-dock', icon: 'chat', title: '채팅', body: '누르면 <b>전체 · 길드 · 파티</b> 채팅이 실시간으로 열려요.' },
    { tab: 'deco', target: '#view', icon: 'piece', title: '달력 꾸미기', body: '달력조각으로 테마 · 글꼴 · 글색 · 싸인펜을 바꿔요.<br>홈 위젯 달력에도 그대로 보여요.' },
    { tab: 'calendar', icon: 'trophy', title: '준비 끝!', body: '첫 일정을 추가하고 체크해서 첫 보상을 받아 보세요.<br><span class="muted small">설정 › 계정에서 튜토리얼을 다시 볼 수 있어요.</span>', last: true },
  ];
}

/**
 * @param ctx widget ctx (act · state)
 * @param {{ switchTab: (k) => void, platform: string, onAddTask?: () => void }} o
 * @returns {Promise<'done'|'skip'|'add'>}
 */
export function runTutorial(ctx, { switchTab, platform, onAddTask }) {
  closeModal('replaced');
  const steps = tutorialSteps(platform);
  const root = document.createElement('div');
  root.className = 'tut';
  root.innerHTML = '<div class="tut-hole"></div><div class="tut-bubble" role="dialog" aria-live="polite"></div>';
  document.body.appendChild(root);
  const hole = root.querySelector('.tut-hole');
  const bubble = root.querySelector('.tut-bubble');
  let i = 0;

  const targetOf = (st) => {
    if (!st.target) return null;
    const el = typeof st.target === 'function' ? st.target() : document.querySelector(st.target);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return r.width > 4 && r.height > 4 ? r : null;
  };

  const place = () => {
    const st = steps[i];
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const r = targetOf(st);
    const pad = 6;
    if (r) {
      const top = Math.max(4, r.top - pad);
      const left = Math.max(4, r.left - pad);
      const bottom = Math.min(vh - 4, r.bottom + pad);
      const right = Math.min(vw - 4, r.right + pad);
      Object.assign(hole.style, { display: 'block', top: `${top}px`, left: `${left}px`, width: `${right - left}px`, height: `${bottom - top}px` });
      hole.classList.remove('none');
    } else {
      Object.assign(hole.style, { display: 'block', top: `${vh / 2}px`, left: `${vw / 2}px`, width: '0px', height: '0px' });
      hole.classList.add('none');
    }
    // 말풍선: 밝힌 곳 위나 아래 남는 쪽, 둘 다 좁으면 화면 아래쪽
    const bw = Math.min(330, vw - 24);
    bubble.style.width = `${bw}px`;
    const bh = bubble.offsetHeight;
    let top;
    if (!r) top = (vh - bh) / 2;
    else if (vh - r.bottom - 14 >= bh) top = r.bottom + 14;
    else if (r.top - 14 >= bh) top = r.top - 14 - bh;
    else top = vh - bh - 16;
    const cx = r ? (r.left + r.right) / 2 : vw / 2;
    bubble.style.top = `${Math.max(8, Math.min(vh - bh - 8, top))}px`;
    bubble.style.left = `${Math.max(12, Math.min(vw - bw - 12, cx - bw / 2))}px`;
  };

  const draw = () => {
    const st = steps[i];
    if (st.tab) switchTab(st.tab);
    const dots = steps.map((_, k) => `<i class="${k === i ? 'on' : ''}"></i>`).join('');
    bubble.innerHTML = `
      <div class="tut-head">${st.icon ? uiIcon(st.icon, 2) : ''}<b>${esc(st.title)}</b><span class="tut-n">${i + 1}/${steps.length}</span></div>
      <p>${st.body}</p>
      <div class="tut-dots">${dots}</div>
      <div class="tut-btns">
        ${st.last ? '' : '<button type="button" class="btn small ghost" data-t="skip">건너뛰기</button>'}
        <span class="spacer"></span>
        ${i > 0 ? '<button type="button" class="btn small" data-t="prev">이전</button>' : ''}
        ${st.last
    ? `${onAddTask ? '<button type="button" class="btn small" data-t="done">시작하기</button><button type="button" class="btn small primary" data-t="add">일정 추가하기</button>' : '<button type="button" class="btn small primary" data-t="done">시작하기</button>'}`
    : `<button type="button" class="btn small primary" data-t="next">${i === 0 ? '둘러보기' : '다음'}</button>`}
      </div>`;
    // 탭을 옮긴 뒤 화면이 그려지고 나서 자리 잡기
    requestAnimationFrame(() => requestAnimationFrame(place));
    const focus = bubble.querySelector('[data-t=next], [data-t=add], [data-t=done]');
    if (focus) focus.focus({ preventScroll: true });
  };

  return new Promise((resolve) => {
    const finish = async (how) => {
      window.removeEventListener('resize', place);
      document.removeEventListener('keydown', onKey, true);
      root.remove();
      try { await ctx.act('tutorial/done', {}); } catch { /* 다음에 */ }
      switchTab('calendar');
      if (how === 'add' && onAddTask) onAddTask();
      resolve(how);
    };
    const go = (d) => {
      i = Math.max(0, Math.min(steps.length - 1, i + d));
      draw();
    };
    const onKey = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); finish('skip'); }
      else if (e.key === 'ArrowRight' && !steps[i].last) { e.stopPropagation(); go(1); }
      else if (e.key === 'ArrowLeft' && i > 0) { e.stopPropagation(); go(-1); }
    };
    bubble.addEventListener('click', (e) => {
      e.stopPropagation(); // 단계를 바꾸면 말풍선 내용이 새로 그려져 바깥 누름으로 잘못 읽히지 않게
      const b = e.target.closest('[data-t]');
      if (!b) return;
      const t = b.dataset.t;
      if (t === 'next') go(1);
      else if (t === 'prev') go(-1);
      else finish(t);
    });
    // 어두운 곳을 눌러도 다음으로 (마지막 단계는 버튼으로만)
    root.addEventListener('click', (e) => { if (!bubble.contains(e.target) && !steps[i].last) go(1); });
    window.addEventListener('resize', place);
    document.addEventListener('keydown', onKey, true);
    draw();
  });
}
