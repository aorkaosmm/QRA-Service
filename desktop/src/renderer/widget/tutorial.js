// 처음 입장 튜토리얼: 화면을 어둡게 하고 설명하는 곳만 밝게(스포트라이트) + 구름 말풍선 한 줄.
// 구름을 누르면 다음 단계(첫 구름에는 '눌러 보세요' 손가락). 오른쪽 위 [튜토리얼 끝내기]로 언제든 끝낸다.
// 이야기 순서: 화면 구성 → 달력 쓰는 법 → 꾸미기는 상점에서 달력조각으로 → 조각 모으는 법(오늘 할 일 · 용사 육성 · 전직 · 던전)
//   → 길드(동호회: 같이 던전 + 일정 공유 스케쥴러, 공유 달력 · 내 일정 붙이기) → 옵션(안드로이드는 라이브 배경화면) → 끝.
// 한국어 · 영어 두 벌: 처음 고른 언어(getLang)를 따른다.
// 끝내거나 건너뛰면 'tutorial/done' (계정 저장을 따라 다른 기기에서도 다시 안 나옴). 설정 › 계정 › '튜토리얼 다시 보기'로 언제든 다시.
import { uiIcon } from '../shared/sprite-canvas.js';
import { getLang } from '../shared/i18n.js';
import { closeModal } from './ui.js';

/** 단계 문구 (한 줄씩). k = 아래 STEPS 의 열쇠 */
const TEXT = {
  ko: {
    hello: 'CalendaRPG에 온 걸 환영해요!',
    tapMe: '구름을 톡 눌러 보세요',
    tabs: '아래 탭: 일정·모험·소셜·용사·설정',
    subtabs: '탭마다 위에 작은 탭이 있어요',
    fieldWin: '용사는 작업표시줄 위에서 저절로 사냥해요',
    field: '여기 필드에서 내 용사가 저절로 사냥해요',
    chat: '여기를 누르면 채팅이 열려요',
    calTap: '빈 날짜를 누르면 바로 일정 추가!',
    calBar: '여러 날 일정은 막대로 쭉 이어져요',
    today: '오늘 할 일을 체크하면 보상을 받아요',
    decoShop: '달력은 여기 상점에서 꾸며요',
    decoNeed: '꾸미려면 달력조각을 모아야 해요',
    howPieces: '달력조각은 어떻게 모을까요?',
    perfect: '그날 일일임무를 다 하면 조각 1개!',
    exchange: '골드 · 보석 조각으로도 조각을 바꿔요',
    hero: '그래서 내 용사를 키워야 해요!',
    gear: '장비를 끼고 대장간에서 강화해요',
    job: '레벨이 오르면 전직해요 (3차까지)',
    dungeon: '던전 · 레이드에서 골드와 보석 조각을 모아요',
    guild: '그리고 길드가 있어요!',
    guildClub: '길드는 일종의 동호회예요',
    guildPlay: '던전 · 레이드도 같이 갈 수 있고',
    guildSched: '일정을 나누는 스케쥴러로도 써요',
    guildCal: '길드 공유 달력에 일정을 쓰고 고쳐요',
    guildAttach: '[내 일정 붙이기]로 내 일정도 올려요',
    optAndroid: '설정 › 위젯에서 라이브 배경화면을 누르면',
    optAndroid2: '홈 화면에서도 용사를 볼 수 있어요~',
    optWin: 'Ctrl+Alt+B 로 작업표시줄 용사를 켜고 꺼요',
    optWeb: '설정에서 테마 · 소리 · 알림을 바꿔요',
    last: '준비 끝! 첫 일정을 만들어 봐요',
    next: 'next',
    prev: '이전',
    end: '튜토리얼 끝내기',
    start: '시작하기',
    add: '일정 추가하기',
  },
  en: {
    hello: 'Welcome to CalendaRPG!',
    tapMe: 'Tap the cloud to go on',
    tabs: 'Plan · Adventure · Social · Hero · Settings',
    subtabs: 'Each tab has small tabs on top',
    fieldWin: 'Your hero hunts by itself above the taskbar',
    field: 'Your hero hunts by itself in this field',
    chat: 'Tap here to open the chat',
    calTap: 'Tap an empty day to add a plan!',
    calBar: 'Multi-day plans stretch as one bar',
    today: 'Check off today\'s tasks to get rewards',
    decoShop: 'Decorate your calendar in this shop',
    decoNeed: 'Decorations cost Calendar Pieces',
    howPieces: 'So how do you get Calendar Pieces?',
    perfect: 'Finish all daily quests: +1 piece!',
    exchange: 'Or trade gold and gems your hero earned',
    hero: 'That\'s why you grow your hero!',
    gear: 'Equip gear and upgrade it at the forge',
    job: 'Level up to change jobs (up to 3rd tier)',
    dungeon: 'Dungeons and raids give gold and gems',
    guild: 'And there are guilds!',
    guildClub: 'A guild is like a club',
    guildPlay: 'You can run dungeons and raids together',
    guildSched: 'And use it as a shared scheduler',
    guildCal: 'Write and edit plans on the guild calendar',
    guildAttach: '[Attach my plan] posts your own plan',
    optAndroid: 'Settings › Widgets › Live wallpaper',
    optAndroid2: 'shows your hero on the home screen too~',
    optWin: 'Ctrl+Alt+B shows or hides the taskbar hero',
    optWeb: 'Change theme, sound and alerts in Settings',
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
  const options = platform === 'android'
    ? [
      { k: 'optAndroid', tab: 'set-widget', icon: 'gear', target: () => { const b = document.querySelector('[data-act=platform][data-id=wallpaper]'); return b ? b.closest('.row-setting') : null; } },
      { k: 'optAndroid2', tab: 'set-widget', icon: 'star', target: () => { const b = document.querySelector('[data-act=platform][data-id=wallpaper]'); return b ? b.closest('.row-setting') : null; } },
    ]
    : platform === 'win'
      ? [{ k: 'optWin', tab: 'set-widget', icon: 'gear', target: first('.key-list') }]
      : [{ k: 'optWeb', tab: 'set-widget', icon: 'gear', target: view }];
  return [
    // 1. 화면 구성
    { k: 'hello', tab: 'calendar', icon: 'star', hint: true },
    { k: 'tabs', icon: 'calendar', target: first('#tabs') },
    { k: 'subtabs', icon: 'calendar', target: first('#subtabs') },
    platform === 'win' ? { k: 'fieldWin', icon: 'sword' } : { k: 'field', icon: 'sword', target: first('#battle-strip') },
    { k: 'chat', icon: 'chat', target: first('#chat-dock') },
    // 2. 달력 쓰는 법 → 꾸미기는 상점에서 달력조각으로
    { k: 'calTap', tab: 'calendar', icon: 'calendar', target: first('.cal-grid') },
    { k: 'calBar', tab: 'calendar', icon: 'calendar', target: first('.cal-grid') },
    { k: 'today', tab: 'today', icon: 'check', target: view },
    { k: 'decoShop', tab: 'deco', icon: 'shop', target: first('.deco-grid') },
    { k: 'decoNeed', tab: 'deco', icon: 'piece', target: first('.deco-grid') },
    // 3. 달력조각 모으는 법 → 용사 · 육성 · 전직 · 던전
    { k: 'howPieces', tab: 'deco', icon: 'piece' },
    { k: 'perfect', tab: 'deco', icon: 'crown', target: first('.deco-note') },
    { k: 'exchange', tab: 'deco', icon: 'piece', target: first('.deco-ex') },
    { k: 'hero', tab: 'bag', icon: 'sword', target: view },
    { k: 'gear', tab: 'forge', icon: 'bag', target: view },
    { k: 'job', tab: 'bag', icon: 'star', target: () => document.querySelector('.job-line') || view() },
    { k: 'dungeon', tab: 'dungeon', icon: 'dungeon', target: () => document.querySelector('.dg-picks') || view() },
    // 4. 길드: 동호회 · 같이 던전 · 일정 공유 스케쥴러 · 공유 달력 · 내 일정 붙이기
    { k: 'guild', tab: 'guild', icon: 'party', target: view },
    { k: 'guildClub', tab: 'guild', icon: 'party' },
    { k: 'guildPlay', tab: 'guild', icon: 'dungeon' },
    { k: 'guildSched', tab: 'guild', icon: 'calendar' },
    { k: 'guildCal', tab: 'guild', icon: 'calendar', target: () => document.querySelector('.gcal .cal-grid') || view() },
    { k: 'guildAttach', tab: 'guild', icon: 'calendar', target: () => document.querySelector('.gcal [data-act=sh-pick]') || document.querySelector('[data-act=sh-pick]') || view() },
    // 5. 옵션
    ...options,
    { k: 'last', tab: 'calendar', icon: 'trophy', last: true },
  ];
}

/** 구름 말풍선 모양 (몽글몽글한 위 · 아래 + 꼬리 방울) */
function cloudHtml(L, st, i, n, hasAdd) {
  const icon = st.icon ? `<span class="tut-ic">${uiIcon(st.icon, 2)}</span>` : '';
  const foot = st.last
    ? `<div class="tut-last">${hasAdd ? `<button type="button" class="tut-pill" data-t="done">${L.start}</button><button type="button" class="tut-pill on" data-t="add">${L.add}</button>` : `<button type="button" class="tut-pill on" data-t="done">${L.start}</button>`}</div>`
    : `<span class="tut-next">${L.next} ▸</span>`;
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
export function runTutorial(ctx, { switchTab, platform, onAddTask, lang = getLang() }) {
  closeModal('replaced');
  const L = TEXT[lang] || TEXT.ko;
  const steps = tutorialSteps(platform);
  const root = document.createElement('div');
  root.className = 'tut';
  root.lang = lang;
  root.innerHTML = `<div class="tut-hole"></div><button type="button" class="tut-end" data-t="skip">✕ ${L.end}</button><div class="tut-bubble" role="dialog" aria-live="polite"></div>`;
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
    bubble.innerHTML = cloudHtml(L, st, i, steps.length, Boolean(onAddTask));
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
      else if ((e.key === 'ArrowRight' || e.key === 'Enter' || e.key === ' ') && !steps[i].last) { e.preventDefault(); e.stopPropagation(); go(1); }
      else if (e.key === 'ArrowLeft' && i > 0) { e.stopPropagation(); go(-1); }
    };
    root.addEventListener('click', (e) => {
      e.stopPropagation();
      const b = e.target.closest('[data-t]');
      const t = b ? b.dataset.t : null;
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
