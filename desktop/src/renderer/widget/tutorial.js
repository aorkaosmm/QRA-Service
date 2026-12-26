// 처음 입장 튜토리얼: 화면을 어둡게 하고 설명하는 곳만 밝게(스포트라이트) + 구름 말풍선 한 줄.
// 구름을 누르면 다음 단계(첫 구름에는 '눌러 보세요' 손가락). 오른쪽 위 [튜토리얼 끝내기]로 언제든 끝낸다.
// 순서: 인사 → 캘린더 쓰는 법 → 일일임무(습관) 쓰는 법 → 필드 → 맨 끝에 '시작하기' 할 일을 직접 체크하고 보상 상자.
// 상자가 뜨면 다른 설명이 가려지므로 체크는 반드시 마지막이고, 누르면 튜토리얼이 끝난다.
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
    addCal: '캘린더: 빈 날짜를 누르면 일정을 써요',
    calBar: '일정은 색 막대로 보여요. 누르면 고치거나 지워요',
    calNav: '◀ ▶ 로 달을 넘기고, [오늘]로 돌아와요',
    habitAdd: '매일 할 일은 일일임무로! 여기서 습관을 추가해요',
    habitDays: '요일과 시간을 정해 두면 그날 저절로 나와요',
    habitStreak: '왼쪽 네모를 눌러 체크! 매일 하면 연속 보너스',
    focus: '하루 처음 5개가 용사를 가장 빨리 키워요',
    grew: '용사는 여기서 혼자 사냥하며 자라요',
    grewWin: '용사는 작업표시줄 위에서 혼자 사냥해요',
    doFirst: '준비 끝! 여기를 눌러 시작하고 보상을 받으세요',
    calImport: '쓰던 구글 캘린더 일정도 불러올 수 있어요',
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
    addCal: 'Calendar: tap an empty day to add a plan',
    calBar: 'Plans show as color bars. Tap one to edit or delete',
    calNav: 'Use ◀ ▶ to change month, and [Today] to come back',
    habitAdd: 'For things you do every day, add a daily quest here',
    habitDays: 'Pick days and a time, and it shows up by itself',
    habitStreak: 'Tap the box to check it. Daily streaks pay more',
    focus: 'Your first 5 tasks a day give the most EXP',
    grew: 'Your hero hunts and grows here on its own',
    grewWin: 'Your hero hunts on its own above the taskbar',
    doFirst: 'All set! Tap here to start and get your reward',
    calImport: 'You can bring in your Google Calendar too',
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
const FIRST_TASK = '[data-key^="task:"]:not(.done) .chk:not([disabled])';
export function tutorialSteps(platform, everDone = false) {
  const quest = first('.quest[data-key^="daily:"], .cat-group .quest');
  return [
    { k: 'hello', tab: 'calendar', icon: 'star', hint: true },
    { k: 'addCal', tab: 'calendar', icon: 'calendar', target: first('.cal-grid') },
    { k: 'calBar', tab: 'calendar', icon: 'calendar', target: () => document.querySelector('.cal-grid .cal-bar') || document.querySelector('.cal-grid') },
    { k: 'calNav', tab: 'calendar', icon: 'calendar', target: first('.cal-head') },
    { k: 'habitAdd', tab: 'today', icon: 'plus', target: first('[data-act=new-daily]') },
    { k: 'habitDays', tab: 'today', icon: 'check', target: quest },
    { k: 'habitStreak', tab: 'today', icon: 'crown', target: () => { const q = quest(); return q && (q.querySelector('.chk') || q); } },
    { k: 'focus', tab: 'today', icon: 'sword', target: first('.focus-line') },
    platform === 'win' ? { k: 'grewWin', icon: 'sword' } : { k: 'grew', icon: 'sword', target: first('#battle-strip') },
    // 다시 보기 등으로 남은 할 일이 없으면 보통 마지막 구름
    document.querySelector(FIRST_TASK) || !everDone ? { k: 'doFirst', tab: 'today', icon: 'trophy', target: () => document.querySelector(FIRST_TASK), press: true, last: true } : { k: 'last', tab: 'calendar', icon: 'trophy', last: true },
  ];
}

/** 탭을 처음 누를 때 나오는 짧은 설명 (탭 → 단계). 한 번 본 탭은 profile.tips 에 적힌다 */
export function tabTips(platform) {
  const wall = () => { const b = document.querySelector('[data-act=platform][data-id=wallpaper]'); return b ? b.closest('.row-setting') : null; };
  return {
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
    ? `<div class="tut-last">${hasAdd && !st.press ? `<button type="button" class="tut-pill" data-t="done">${L.start}</button><button type="button" class="tut-pill on" data-t="add">${L.add}</button>` : `<button type="button" class="tut-pill on" data-t="done">${L.start}</button>`}</div>`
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
  const steps = tip ? tabTips(platform)[tip] || [] : tutorialSteps(platform, Object.values(ctx.state.tasks || []).every((t) => Object.keys(t.completions || {}).length));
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
      // 아래쪽 필드 띠 · 메뉴에 가려지는 곳도 안 보이는 것으로 친다
      const strip = document.querySelector('#battle-strip');
      const low = strip && !strip.contains(el) && strip.offsetHeight ? Math.min(vh, strip.getBoundingClientRect().top) : vh;
      if (el !== strip && (r0.top < 44 || r0.bottom > low) && r0.height < low - 60) el.scrollIntoView({ block: 'center' });
      else if (r0.top < 0 || r0.bottom > vh) el.scrollIntoView({ block: 'nearest' });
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
      if (how !== 'start') switchTab('calendar');
      if (how === 'add' && onAddTask) onAddTask();
      resolve(how);
    };
    let pressing = false;
    /** 맨 마지막: 튜토리얼을 닫고 밝힌 체크 단추를 진짜로 눌러 준다 → 가리는 것 없이 보상 상자가 뜬다 */
    const press = async () => {
      if (pressing) return;
      pressing = true;
      const st = steps[i];
      await finish('start');
      const el = targetEl(st);
      if (el) el.click();
    };
    const go = (d) => {
      if (d > 0 && i >= steps.length - 1) { finish('done'); return; }
      i = Math.max(0, Math.min(steps.length - 1, i + d));
      draw();
    };
    const onKey = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); finish('skip'); }
      else if ((e.key === 'ArrowRight' || e.key === 'Enter' || e.key === ' ') && (!steps[i].last || steps[i].press)) {
        e.preventDefault(); e.stopPropagation();
        const el = steps[i].press ? targetEl(steps[i]) : null;
        if (el) press(); else go(1);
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
        if (near || t === 'cloud' || t === 'done') { press(); return; }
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
