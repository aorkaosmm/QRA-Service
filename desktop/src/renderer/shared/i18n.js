// 언어(한국어 · English) 선택과 번역 문구. 앱 이름은 두 언어 모두 CalendaRPG.
// 고른 언어는 이 기기에 저장한다 (처음에는 기기 언어를 따른다: 한국어면 ko, 아니면 en).

export const APP_NAME = 'CalendaRPG';
export const LANG_KEY = 'calendar_rpg_lang';
export const LANGS = [
  { key: 'ko', label: '한국어' },
  { key: 'en', label: 'English' },
];

function storage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function getLang() {
  let v = null;
  try { v = storage() && storage().getItem(LANG_KEY); } catch { v = null; }
  if (v === 'ko' || v === 'en') return v;
  const nav = (typeof navigator !== 'undefined' && (navigator.language || '')) || '';
  return nav.toLowerCase().startsWith('ko') ? 'ko' : 'en';
}

export function setLang(lang) {
  if (lang !== 'ko' && lang !== 'en') return;
  try { storage() && storage().setItem(LANG_KEY, lang); } catch { /* 무시 */ }
  try { document.documentElement.lang = lang; } catch { /* 무시 */ }
  // 휴대폰 · 웹 빌드는 켤 때 한 번 언어를 정한다 (__EN) → 화면을 다시 연다
  if (typeof __EN !== 'undefined' && __EN !== (lang === 'en')) setTimeout(() => window.location.reload(), 60); // eslint-disable-line no-undef
}

const DICT = {
  // 로그인 화면
  'login.tagline': { ko: '오늘 할 일을 해치우면, 나의 용사가 자란다', en: 'Clear today\'s quests, and your hero grows' },
  'login.kakao': { ko: '카카오로 시작하기', en: 'Start with Kakao' },
  'login.viaBrowser': { ko: '카카오톡으로 바로 로그인하지 못해서 브라우저로 이어 갈게요. 한 번만 더 로그인해 주세요.', en: 'Could not log in with KakaoTalk directly, so we are switching to the browser. Please log in once more.' },
  'login.waitBrowser': { ko: '브라우저에서 로그인을 마치면 자동으로 들어가요. 다른 방법을 눌러도 돼요.', en: 'Finish signing in the browser — or pick another way.' },
  'login.emailLogin': { ko: '이메일로 로그인', en: 'Log in with email' },
  'login.newHere': { ko: '처음이신가요?', en: 'New here?' },
  'login.signupLink': { ko: '회원가입', en: 'Sign up' },
  'login.browseGuest': { ko: '게스트로 둘러보기', en: 'Browse as guest' },
  'login.haveAccount': { ko: '이미 회원이신가요?', en: 'Have an account?' },
  'login.signinLink': { ko: '로그인', en: 'Log in' },
  'login.email': { ko: '이메일로 계속하기', en: 'Continue with email' },
  'login.google': { ko: 'Google로 시작하기', en: 'Start with Google' },
  'login.guest': { ko: '게스트로 시작하기', en: 'Play as guest' },
  'login.guestNote': { ko: '게스트도 나중에 설정 › 계정 › 로그인 연동에서 이메일 · 카카오 · Google 계정으로 옮길 수 있어요.', en: 'Guests can link email, Kakao or Google later in Settings › User › Linked login.' },
  'login.signin': { ko: '로그인', en: 'Sign in' },
  'login.signup': { ko: '가입하기', en: 'Sign up' },
  'login.emailLabel': { ko: '이메일', en: 'Email' },
  'login.password': { ko: '비밀번호', en: 'Password' },
  'login.password2': { ko: '비밀번호 확인', en: 'Confirm password' },
  'login.back': { ko: '뒤로', en: 'Back' },
  'login.or': { ko: '또는', en: 'or' },
  'login.toSignup': { ko: '처음이에요? 가입하기', en: 'New here? Sign up' },
  'login.toSignin': { ko: '이미 가입했어요? 로그인', en: 'Have an account? Sign in' },
  'login.local': { ko: '계정은 이 기기에 안전하게(비밀번호는 암호화해서) 저장돼요.', en: 'Your account is stored on this device (password is hashed).' },
  'login.welcome': { ko: '환영해요, {name}!', en: 'Welcome, {name}!' },
  'login.guestName': { ko: '게스트 용사', en: 'Guest hero' },
  // 오류
  'err.email': { ko: '이메일 주소를 확인해 주세요.', en: 'Please check the email address.' },
  'err.password': { ko: '비밀번호는 6자 이상으로 해 주세요.', en: 'Use at least 6 characters for the password.' },
  'err.mismatch': { ko: '비밀번호 확인이 달라요.', en: 'Passwords do not match.' },
  'err.exists': { ko: '이미 가입된 이메일이에요. 로그인해 주세요.', en: 'This email is already registered. Please sign in.' },
  'err.notFound': { ko: '가입된 이메일이 아니에요. 먼저 가입해 주세요.', en: 'No account with this email. Please sign up first.' },
  'err.wrong': { ko: '비밀번호가 틀렸어요.', en: 'Wrong password.' },
  'err.taken': { ko: '이 계정은 이미 다른 용사에게 연동돼 있어요.', en: 'This account is already linked to another hero.' },
  'err.googleSetup': {
    ko: 'Google 로그인은 아직 연결 준비 중이에요. 앱 개발자가 Google 클라이언트 ID를 등록하면 바로 쓸 수 있어요.',
    en: 'Google sign-in is not set up yet. It works once the app developer registers a Google client ID.',
  },
  'err.kakaoSetup': {
    ko: '카카오 로그인은 아직 연결 준비 중이에요. 앱 개발자가 카카오 앱 키를 등록하면 바로 쓸 수 있어요.',
    en: 'Kakao login is not set up yet. It works once the app developer registers a Kakao app key.',
  },
  'err.kakaoCancel': { ko: '카카오 로그인을 취소했어요.', en: 'Kakao login was cancelled.' },
  'err.googleCancel': { ko: 'Google 로그인을 취소했어요.', en: 'Google sign-in was cancelled.' },
  'err.crypto': { ko: '이 환경에서는 암호화를 쓸 수 없어 이메일 계정을 만들 수 없어요.', en: 'Encryption is unavailable here, so email accounts cannot be created.' },
  // 설정 › 계정 › 로그인 연동
  'acct.title': { ko: '로그인 연동', en: 'Linked login' },
  'acct.current': { ko: '지금 로그인', en: 'Signed in as' },
  'acct.guest': { ko: '게스트', en: 'Guest' },
  'acct.emailRow': { ko: '이메일', en: 'Email' },
  'acct.googleRow': { ko: 'Google', en: 'Google' },
  'acct.kakaoRow': { ko: '카카오', en: 'Kakao' },
  'acct.linked': { ko: '연동됨', en: 'Linked' },
  'acct.notLinked': { ko: '연동 안 됨', en: 'Not linked' },
  'acct.link': { ko: '연동', en: 'Link' },
  'acct.logout': { ko: '로그아웃', en: 'Sign out' },
  'acct.guestWarn': {
    ko: '게스트로 플레이 중이에요. 이메일 · 카카오 · Google 중 하나를 연동하면 로그아웃해도 같은 용사로 다시 들어올 수 있어요.',
    en: 'You are playing as a guest. Link email, Kakao or Google to come back to the same hero after signing out.',
  },
  'acct.linkedDone': { ko: '{what} 연동을 마쳤어요! 이제 이 계정으로도 로그인할 수 있어요', en: '{what} linked! You can now sign in with it.' },
  'acct.logoutAsk': { ko: '로그아웃할까요? 다시 로그인하면 이어서 할 수 있어요.', en: 'Sign out? You can continue after signing in again.' },
  'acct.logoutGuestAsk': {
    ko: '게스트는 로그아웃하면 다시 들어올 방법이 없어요. 먼저 이메일 · 카카오 · Google 중 하나를 연동해 주세요.',
    en: 'A guest cannot sign back in after signing out. Link email, Kakao or Google first.',
  },
  'acct.language': { ko: '언어', en: 'Language' },
  'acct.languageDesc': { ko: '휴대폰 앱은 모든 화면, Windows 앱은 로그인 · 메뉴 · 계정 설정', en: 'All screens in the phone app' },
  'acct.deviceNote': {
    ko: '계정과 모험 기록은 이 기기에 저장돼요. 다른 기기로 옮길 때는 아래 데이터 › 내보내기를 써 주세요.',
    en: 'Account and progress are stored on this device. Use Data › Export to move to another device.',
  },
  // 서버 계정 · 동기화
  'err.confirmSent': { ko: '확인 메일을 보냈어요. 메일의 링크를 누른 뒤 다시 로그인해 주세요.', en: 'We sent a confirmation email. Open the link, then sign in again.' },
  'err.confirm': { ko: '아직 메일 확인을 안 했어요. 받은 메일의 링크를 눌러 주세요.', en: 'Please confirm your email first (check your inbox).' },
  'err.offline': { ko: '서버에 연결할 수 없어요. 인터넷 연결을 확인해 주세요.', en: 'Cannot reach the server. Check your internet connection.' },
  'err.rate': { ko: '요청이 너무 많아요. 잠시 뒤에 다시 해 주세요.', en: 'Too many requests. Please try again shortly.' },
  'err.serverSetup': { ko: '서버에서 이 로그인 방법이 아직 꺼져 있어요.', en: 'This sign-in method is not enabled on the server yet.' },
  'err.expired': { ko: '로그인이 만료됐어요. 다시 로그인해 주세요.', en: 'Your session expired. Please sign in again.' },
  'err.server': { ko: '서버 오류가 났어요. 잠시 뒤에 다시 해 주세요.', en: 'Server error. Please try again shortly.' },
  'err.browser': { ko: '브라우저를 열 수 없었어요.', en: 'Could not open the browser.' },
  'sync.title': { ko: '어느 모험 기록을 쓸까요?', en: 'Which progress should we keep?' },
  'sync.desc': {
    ko: '이 기기와 서버의 모험 기록이 서로 달라요. 고르지 않은 쪽은 사라져요.',
    en: 'This device and the server have different progress. The one you do not pick will be replaced.',
  },
  'sync.local': { ko: '이 기기', en: 'This device' },
  'nick.title': { ko: '닉네임을 정해 주세요', en: 'Choose a nickname' },
  'nick.desc': { ko: '랭킹 · 채팅 · 길드에서 다른 용사들에게 보이는 이름이에요. (2~12자)', en: 'Shown to other heroes in rankings, chat and guilds. (2–12 chars)' },
  'nick.ph': { ko: '용사 이름', en: 'Hero name' },
  'nick.ok': { ko: '이 이름으로 시작', en: 'Start with this name' },
  'nick.short': { ko: '2자 이상 적어 주세요.', en: 'Use at least 2 characters.' },
  'nick.taken': { ko: '이미 다른 용사가 쓰는 이름이에요. 다른 이름을 골라 주세요.', en: 'Another hero already has this name. Please choose another.' },
  'nick.reserved': { ko: "'용사'는 이름으로 쓸 수 없어요.", en: "'용사' can't be used as a name." },
  'nick.offline': { ko: '서버에 연결하지 못했어요. 잠시 뒤 다시 눌러 주세요.', en: "Couldn't reach the server. Please try again shortly." },
  'sync.newTitle': { ko: '새 계정이에요', en: 'New account' },
  'sync.newDesc': { ko: '이 기기에 있던 모험 기록을 이 계정으로 가져올까요, 아니면 처음부터 시작할까요? (관리자 모드는 넘어가지 않아요)', en: 'Bring this device\'s adventure into this account, or start over? (Admin mode does not carry over)' },
  'sync.import': { ko: '이 기기 기록 가져오기', en: 'Bring this device\'s save' },
  'sync.importKeep': { ko: '가져오기', en: 'Bring it' },
  'sync.fresh': { ko: '새로 시작', en: 'Start fresh' },
  'sync.freshBody': { ko: '레벨 1 · 빈 가방 · 빈 달력에서 시작 (설정만 그대로)', en: 'Level 1, empty bag and calendar (settings stay)' },
  'sync.freshKeep': { ko: '새로 시작하기', en: 'Start fresh' },
  'sync.remote': { ko: '서버 (다른 기기)', en: 'Server (other device)' },
  'sync.keep': { ko: '이걸로 계속', en: 'Keep this' },
  'sync.stat': { ko: 'Lv.{level} · {gold}G · 완료 임무 {quests}개 · 장비 {items}개', en: 'Lv.{level} · {gold}G · {quests} quests · {items} items' },
  'sync.row': { ko: '서버 저장', en: 'Cloud save' },
  'sync.ok': { ko: '동기화됨 · {time}', en: 'Synced · {time}' },
  'sync.pending': { ko: '올릴 변경 있음', en: 'Changes pending' },
  'sync.offline': { ko: '오프라인 — 연결되면 올려요', en: 'Offline — will upload when online' },
  'acct.cloudOff': {
    ko: '서버가 아직 연결되지 않아 계정과 모험 기록은 이 기기에만 저장돼요. 다른 기기로는 데이터 › 내보내기를 써 주세요.',
    en: 'No server connected yet, so your account and progress stay on this device. Use Data › Export to move devices.',
  },
  'acct.cloudOn': {
    ko: '계정과 모험 기록이 서버에 저장돼요. 다른 기기에서 같은 계정으로 로그인하면 이어서 할 수 있어요.',
    en: 'Your account and progress are saved to the server. Sign in on another device to continue there.',
  },
  'acct.delete': { ko: '계정 삭제', en: 'Delete account' },
  'acct.deleteDesc': { ko: '서버의 계정과 모험 기록을 지워요 (되돌릴 수 없음)', en: 'Deletes your server account and progress (cannot be undone)' },
  'acct.deleteAsk': {
    ko: '계정과 서버에 저장된 모험 기록을 모두 지울까요? 이 기기의 기록도 처음 상태로 돌아가요. 되돌릴 수 없어요.',
    en: 'Delete your account and all server progress? This device will also start over. This cannot be undone.',
  },
  'acct.deleted': { ko: '계정을 지웠어요.', en: 'Account deleted.' },
  'acct.pendingEmail': { ko: '확인 대기: {email}', en: 'Awaiting confirmation: {email}' },
  'common.cancel': { ko: '취소', en: 'Cancel' },
  'common.ok': { ko: '확인', en: 'OK' },
};

// 아래 메뉴(묶음 · 작은 탭) 영어 이름
export const NAV_EN = {
  plan: 'Plan', adventure: 'Adventure', social: 'Social', hero: 'Hero', settings: 'Settings',
  calendar: 'Calendar', today: 'Today', deco: 'Decor', dungeon: 'Dungeon', field: 'Field', ranking: 'Ranking',
  guild: 'Guild', party: 'Party', friends: 'Friends', bag: 'Bag', forge: 'Forge', shop: 'Shop', auction: 'Auction',
  'set-notify': 'Alerts', 'set-widget': 'Widget', 'set-schedule': 'Plans', 'set-account': 'User',
};

/** 번역: t('login.welcome', { name }) */
export function t(key, vars = {}, lang = getLang()) {
  const e = DICT[key];
  let s = e ? (e[lang] || e.ko) : key;
  for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
  return s;
}

/** 메뉴 이름: 한국어면 원래 이름, 영어면 NAV_EN */
export function navLabel(key, koLabel, lang = getLang()) {
  return lang === 'en' && NAV_EN[key] ? NAV_EN[key] : koLabel;
}
