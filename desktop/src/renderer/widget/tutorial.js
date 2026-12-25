// 처음 입장 튜토리얼: 화면을 어둡게 하고 설명하는 곳만 밝게(스포트라이트) + 구름 말풍선 한 줄.
// 구름을 누르면 다음 단계(첫 구름에는 '눌러 보세요' 손가락). 오른쪽 위 [튜토리얼 끝내기]로 언제든 끝낸다.
// 처음에는 5단계만: 인사 → 첫 할 일을 직접 체크하고 보상 받기 → 용사가 강해지는 필드 → 일정 추가 → 끝.
// 나머지(꾸미기 · 대장간 · 던전 · 길드 · 배경화면 …)는 그 탭을 처음 누를 때 한두 줄로 알려 준다 (tabTips · runTip).
// 한국어 · 영어 두 벌: 처음 고른 언어(getLang)를 따른다.
// 끝내거나 건너뛰면 'tutorial/done' (계정 저장을 따라 다른 기기에서도 다시 안 나옴). 설정 › 계정 › '튜토리얼 다시 보기'로 언제든 다시.
import { uiIcon } from '../shared/sprite-canvas.js';
import { getLang } from '../shared/i18n.js';
import { closeModal } from './ui.js';

/** 단계 문구 (한 줄씩). k = 아래 STEPS 의 열쇠 */
const TEXT = {
  ko: {
    hello: '할 일을 끝내면 내 용사가 강해져요!',
    doFirst: '여기를 눌러 첫 할 일을 끝내 보세요',
    grew: '용사가 강해졌어요! 여기서 사냥해요',
    grewWin: '강해졌어요! 작업표시줄 위에서 사냥해요',
    addCal: '빈 날짜를 누르면 바로 일정 추가!',
    calImport: '쓰던 구글 캘린더 일정도 불러올 수 있어요',
    focus: '하루 처음 5개가 용사를 가장 빨리 키워요',
    close: '닫기',
    tapMe: '구름을 톡 눌러 보세요',
    decoNeed: '꾸미려면 달력조각을 모아야 해요',
    perfect: '그날 일일임무를 다 하면 조각 1개!',
    exchange: '골드 · 보석 조각으로도 조각을 바꿔요',
    gear: '장비를 끼고 대장간에서 강화해요',
    job: '레벨이 오르면 전직해요 (3차까지)',
    dungeon: '던전 · 레이드에서 골드와 보석 조각을 모아요',
    guildClub: '길드는 일종의 동호회예요',
    guildPlay: '던전 · 레이드도 같이 갈 수 있고',
    guildSched: '일정을 나누는 스케쥴러로도 써요',
    optAndroid: '설정 › 위젯에서 라이브 배경화면을 누르면',
    optAndroid2: '홈 화면에서도 용사를 볼 수 있어요~',
    optWin: 'Ctrl+Alt+B 로 작업표시줄 용사를 켜고 꺼요',
    last: '준비 끝! 첫 일정을 만들어 봐요',
    next: '다음',
    prev: '이전',
    end: '튜토리얼 끝내기',
    start: '시작하기',
    add: '일정 추가하기',
  },
  en: {
    hello: 'Finish a task and your hero grows!',
    doFirst: 'Tap here to finish your first task',
    grew: 'Nice! Your hero got stronger and hunts here',
    grewWin: 'Nice! Your hero hunts above the taskbar',
    addCal: 'Tap an empty day to add a plan!',
    calImport: 'You can bring in your Google Calendar too',
    focus: 'Your first 5 tasks a day give the most EXP',
    close: 'Close',
    tapMe: 'Tap the cloud to go on',
    decoNeed: 'Decorations cost Calendar Pieces',
    perfect: 'Finish all daily quests: +1 piece!',
    exchange: 'Or trade gold and gems your hero earned',
    gear: 'Equip gear and upgrade it at the forge',
    job: 'Level up to change jobs (up to 3rd tier)',
    dungeon: 'Dungeons and raids give gold and gems',
    guildClub: 'A guild is like a club',
    guildPlay: 'You can run dungeons and raids together',
    guildSched: 'And use it as a shared scheduler',
    optAndroid: 'Settings › Widgets › Live wallpaper',
    optAndroid2: 'shows your hero on the home screen too~',
    optWin: 'Ctrl+Alt+B shows or hides the taskbar hero',
    last: 'All set! Make your first plan',
    next: 'next',
    prev: 'back',
    end: 'End tutorial',
    start: 'Start',
    add: 'Add a plan',
  },
};

const first = (sel) => () => document.querySelector(sel);
const view = first('#view');

/**
 * 단계: k = 문구, tab = 먼저 옮길 작은 탭, target = 밝힐 곳(선택자 · 함수, 없으면 가운데 구름만), icon = 구름 속 작은 그림
 * @param {'win'|'android'|'web'} platform
 */
export function tutorialSteps(platform) {
  return [
    { k: 'hello', tab: 'today', icon: 'star', hint: true },
    { k: 'doFirst', tab: 'today', icon: 'check', target: () => document.querySelector('[data-key^="task:"]:not(.done) .chk:not([disabled])') || document.querySelector('.quest:not(.done) .chk:not([disabled])'), press: true },
    platform === 'win' ? { k: 'grewWin', icon: 'sword' } : { k: 'grew', icon: 'sword', target: first('#battle-strip') },
    { k: 'addCal', tab: 'calendar', icon: 'calendar', target: first('.cal-grid') },
    { k: 'last', tab: 'calendar', icon: 'trophy', last: true },
  ];
}

/** 탭을 처음 누를 때 나오는 짧은 설명 (탭 → 단계). 한 번 본 탭은 profile.tips 에 적힌다 */
export function tabTips(platform) {
  const wall = () => { const b = document.querySelector('[data-act=platform][data-id=wallpaper]'); return b ? b.closest('.row-setting') : null; };
  return {
    today: [{ k: 'focus', icon: 'sword', target: first('.focus-line') }],
    deco: [
      { k: 'decoNeed', icon: 'piece', target: first('.deco-grid') },
      { k: 'perfect', icon: 'crown', target: first('.deco-note') },
      { k: 'exchange', icon: 'piece', target: first('.deco-ex') },
    ],
    bag: [{ k: 'job', icon: 'star', target: () => document.querySelector('.job-line') || view() }],
    forge: [{ k: 'gear', icon: 'bag', target: view }],
    dungeon: [{ k: 'dungeon', icon: 'dungeon', target: () => document.querySelector('.dg-picks') || view() }],
    guild: [
      { k: 'guildClub', icon: 'party', target: view },
      { k: 'guildPlay', icon: 'dungeon' },
      { k: 'guildSched', icon: 'calendar' },
    ],
    'set-schedule': platform === 'android' ? [{ k: 'calImport', icon: 'calendar', target: () => { const b = document.querySelector('[data-act=cal-import]'); return b ? b.closest('.row-setting') || b : null; } }] : null,
    'set-widget': platform === 'android'
      ? [{ k: 'optAndroid', icon: 'gear', target: wall }, { k: 'optAndroid2', icon: 'star', target: wall }]
      : platform === 'win' ? [{ k: 'optWin', icon: 'gear', target: first('.key-list') }] : null,
  };
}

/** 구름 말풍선 모양 (몽글몽글한 위 · 아래 + 꼬리 방울) */
function cloudHtml(L, st, i, n, hasAdd, closeHere) {
  const icon = st.icon ? `<span class="tut-ic">${uiIcon(st.icon, 2)}</span>` : '';
  const foot = st.last
    ? `<div class="tut-last">${hasAdd ? `<button type="button" class="tut-pill" data-t="done">${L.start}</button><button type="button" class="tut-pill on" data-t="add">${L.add}</button>` : `<button type="button" class="tut-pill on" data-t="done">${L.start}</button>`}</div>`
    : `<span class="tut-next">${closeHere ? L.close : `${L.next} ▸`}</span>`;
  return `
    <div class="tut-cloud" data-t="cloud">
      <i class="puff p1"></i><i class="puff p2"></i><i class="puff p3"></i><i class="puff p4"></i>
      <div class="tut-line">${icon}<span>${L[st.k]}</span></div>
      ${st.hint ? `<div class="tut-sub">${L.tapMe}</div>` : ''}
      <div class="tut-foot">
        ${i > 0 ? `<button type="button" class="tut-back" data-t="prev">◂ ${L.prev}</button>` : '<span></span>'}
        <span class="tut-n">${i + 1}/${n}</span>
        ${foot}
      </div>
    </div>
    <i class="tail t1"></i><i class="tail t2"></i>
    ${st.hint ? '<div class="tut-finger" aria-hidden="true">👆</div>' : ''}`;
}

/**
 * @param ctx widget ctx (act · state)
 * @param {{ switchTab: (k) => void, platform: string, onAddTask?: () => void, lang?: 'ko'|'en' }} o
 * @returns {Promise<'done'|'skip'|'add'>}
 */
export function runTutorial(ctx, { switchTab, platform, onAddTask, lang = getLang(), tip = null }) {
  closeModal('replaced');
  const L = TEXT[lang] || TEXT.ko;
  // tip = 탭 설명 하나만 (마지막 구름을 누르면 닫힌다)
  const steps = tip ? tabTips(platform)[tip] || [] : tutorialSteps(platform);
  if (!steps.length) return Promise.resolve('done');
  const root = document.createElement('div');
  root.className = 'tut';
  root.lang = lang;
  root.innerHTML = `<div class="tut-hole"></div><button type="button" class="tut-end" data-t="skip">✕ ${tip ? L.close : L.end}</button><div class="tut-bubble" role="dialog" aria-live="polite"></div>`;
  document.body.appendChild(root);
  const hole = root.querySelector('.tut-hole');
  const bubble = root.querySelector('.tut-bubble');
  let i = 0;

  const targetEl = (st) => {
    if (!st.target) return null;
    const el = typeof st.target === 'function' ? st.target() : document.querySelector(st.target);
    return el && el.isConnected ? el : null;
  };

  const place = () => {
    const st = steps[i];
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const el = targetEl(st);
    // 길게 스크롤되는 화면이면 밝힐 곳을 보이는 자리로
    if (el && el.scrollIntoView) {
      const r0 = el.getBoundingClientRect();
      if (r0.top < 0 || r0.bottom > vh) el.scrollIntoView({ block: 'nearest' });
    }
    let r = el ? el.getBoundingClientRect() : null;
    if (r && (r.width <= 4 || r.height <= 4)) r = null;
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
    // 구름: 밝힌 곳 위나 아래 남는 쪽(꼬리 방울이 그쪽을 가리킨다), 둘 다 좁으면 화면 아래쪽
    const bw = Math.min(320, vw - 28);
    bubble.style.width = `${bw}px`;
    const bh = bubble.offsetHeight;
    let top;
    let side = 'none';
    if (!r) top = (vh - bh) / 2;
    else if (vh - r.bottom - 22 >= bh) { top = r.bottom + 22; side = 'up'; }
    else if (r.top - 22 >= bh + 44) { top = r.top - 22 - bh; side = 'down'; }
    else { top = Math.max(50, Math.min(vh - bh - 16, r.top + 20)); side = 'none'; }
    const cx = r ? (r.left + r.right) / 2 : vw / 2;
    const left = Math.max(14, Math.min(vw - bw - 14, cx - bw / 2));
    bubble.style.top = `${Math.max(46, Math.min(vh - bh - 8, top))}px`;
    bubble.style.left = `${left}px`;
    bubble.dataset.side = side;
    bubble.style.setProperty('--tx', `${Math.max(24, Math.min(bw - 24, cx - left))}px`);
  };

  const draw = () => {
    const st = steps[i];
    if (st.tab) switchTab(st.tab);
    bubble.innerHTML = cloudHtml(L, st, i, steps.length, Boolean(onAddTask), tip && i === steps.length - 1);
    hole.classList.toggle('press', Boolean(st.press && targetEl(st)));
    bubble.classList.remove('pop');
    void bubble.offsetWidth; // 새 구름마다 통통 튀어나오기
    bubble.classList.add('pop');
    // 탭을 옮긴 뒤 화면이 그려지고 나서 자리 잡기
    requestAnimationFrame(() => requestAnimationFrame(place));
  };

  return new Promise((resolve) => {
    const finish = async (how) => {
      window.removeEventListener('resize', place);
      document.removeEventListener('keydown', onKey, true);
      root.remove();
      if (tip) {
        try { await ctx.act('tutorial/tip', { k: tip }); } catch { /* 다음에 */ }
        resolve(how);
        return;
      }
      try { await ctx.act('tutorial/done', {}); } catch { /* 다음에 */ }
      switchTab('calendar');
      if (how === 'add' && onAddTask) onAddTask();
      resolve(how);
    };
    let pressing = false;
    /** 밝힌 체크 단추를 진짜로 눌러 준다 → 보상이 뜨는 것을 잠깐 보여 주고 다음 구름 */
    const press = (el) => {
      if (pressing) return;
      pressing = true;
      el.click();
      bubble.style.visibility = 'hidden';
      setTimeout(() => { pressing = false; bubble.style.visibility = ''; if (root.isConnected) go(1); }, 1100);
    };
    const go = (d) => {
      if (d > 0 && i >= steps.length - 1) { finish('done'); return; }
      i = Math.max(0, Math.min(steps.length - 1, i + d));
      draw();
    };
    const onKey = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); finish('skip'); }
      else if ((e.key === 'ArrowRight' || e.key === 'Enter' || e.key === ' ') && !steps[i].last) {
        e.preventDefault(); e.stopPropagation();
        const el = steps[i].press ? targetEl(steps[i]) : null;
        if (el) press(el); else go(1);
      }
      else if (e.key === 'ArrowLeft' && i > 0) { e.stopPropagation(); go(-1); }
    };
    root.addEventListener('click', (e) => {
      e.stopPropagation();
      const b = e.target.closest('[data-t]');
      const t = b ? b.dataset.t : null;
      const el = steps[i].press ? targetEl(steps[i]) : null;
      if (el && t !== 'skip' && t !== 'prev') {
        const r = el.getBoundingClientRect();
        const near = e.clientX > r.left - 14 && e.clientX < r.right + 14 && e.clientY > r.top - 14 && e.clientY < r.bottom + 14;
        if (near || t === 'cloud') { press(el); return; }
      }
      if (t === 'prev') go(-1);
      else if (t === 'skip' || t === 'done' || t === 'add') finish(t);
      else if (t === 'cloud' && !steps[i].last) go(1);
      else if (!bubble.contains(e.target)) {
        // 어두운 곳을 누르면 구름이 '나를 눌러요' 하고 흔들린다
        bubble.classList.remove('wiggle');
        void bubble.offsetWidth;
        bubble.classList.add('wiggle');
      }
    });
    window.addEventListener('resize', place);
    document.addEventListener('keydown', onKey, true);
    draw();
  });
}
