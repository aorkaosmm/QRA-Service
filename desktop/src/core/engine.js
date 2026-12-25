// 게임 상태와 동작(액션) 처리. 메인 프로세스가 단일 진실 원천으로 이 엔진을 돌리고,
// 렌더러는 액션만 보낸다. 같은 엔진을 향후 모바일 앱·동기화 서버에서도 그대로 쓸 수 있게 순수 JS로 유지.

import { dismantleTotal } from './dismantle.js';
import { SHARD_MERGE, bandByN, cleanShards, craftCost, emptyShards, nextShard } from './craft.js';
import {
  SAVE_VERSION, CATEGORIES, DIFFICULTIES, RARITIES, SLOTS, BATTLE,
  GOLD_CHEST_WEIGHTS, AD_CHEST_WEIGHTS, AD_REWARD, DEFAULT_SETTINGS, DEFAULT_GROUPS, DEFAULT_GROUP_ID, GROUP_COLORS,
  GEMS, GEM_ORDER, DAY_DUNGEON, FIELD_BOSS, FIELD_BOSS_REWARDS, RAID, SLOT_ORDER, PITY, xpToNext, XP_SCALE,
  GEM_DROP_RATE,
  GEAR_SHOP, questDropChance, FOCUS, focusXp, MY_REWARD_TIERS, myRewardTier, adChestFor, AD_EXTRA, adExtraScale, guildAdTier,
} from './constants.js';
import { createRng, newId, hashString } from './rng.js';
import { dayKey, addDays, diffDays } from './dates.js';
import { rollRarity, generateItem, makeItem, sellPrice, weaponTypeOf, baseItemStats, raidItem as makeRaidItem, jobWeaponItem, craftItem } from './items.js';
import { botKit } from './skills.js';
import { upgradeLegacyItems, nerfItemsForSockets } from './item-upgrade.js';
import { ILVL_MAX, ITEM_CATS } from './item-db.js';
import {
  SOCKET_MAX, socketsOf, socketCost, socketClearCost, cantAddSocket, RUNES, RUNE_IDS, runeUpgradeCost, nextRune,
  stageRuneMax, RUNE_DROP_CHANCE, rollRune, GEM_TIERS, gemName, emptyGemStones, matchRuneword,
} from './sockets.js';
import { FIELD_TUNING, FIELD_MAX_STAGE, fieldStage, xpPerKill } from './field-stages.js';
import { killsPerMinuteByDamage } from './idle-hunt.js';
import {
  JOBS, JOB_LEVELS, JOB_RESET_GOLD, WEAPON_LABELS, WEAPON_TYPES, currentJob, classWeapon, jobCost, jobSkill, jobPathName,
} from './jobs.js';
import { heroStats, addXp, removeXp, combatPower, powerBand, fieldBossLocked, waitingXp } from './progression.js';
import {
  fieldBossWindow, fieldBossRoom, simulateFieldBoss, raidBoss, simulateRaid, raidWeights,
  dayDungeonFor, dungeonGems, randomGems,
} from './adventure.js';
import { findPlayer, playersById, guildById } from './world.js';
import { normalizeUrl, URL_MAX } from './links.js';
import { CIRCLE_KEYS, FRIEND_MAX, SHARED_MAX, SHARED_KEEP_DAYS, circleLabel } from './social.js';
import { AUCTION, listingValue, marketValue } from './market.js';
import {
  ENHANCE, AWAKEN_MAX, CUBES, POT_GRADES, POT_OPTIONS, enhOf, enhanceCap, enhanceRate, enhanceCost, breakCost, canBeMaterial,
  canAwakenRarity, awakenCost, potUnlockCost, rollUnlockGrade, rollPotLines, cubeCost, rollCube, potLineCount, spentGems,
} from './forge.js';
import {
  isDailyScheduled, isDailyDone, computeStreak, dailiesForDay, occurrenceStart,
} from './selectors.js';
import {
  DECO_CATS, DECO_ITEMS, DECO_DEFAULT_USE, DECO_EXCHANGE, PERFECT_DAY_PIECES, decoItem, decoOwns, exchangeLeft, exchangeCost,
} from './deco.js';
import { CAL_IMPORT } from './cal-import.js';
import { AD_PASS, adPassLeft, emptyAdPass, PASS, LIMITED_FOREVER, LIMITED_DUP_PIECES, PASS_INSTANT, PASS_MILESTONES, passFree, passPaid, passDay, passStreakTo, passRewardText, emptyPass } from './pass.js';

export class ActionError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ActionError';
  }
}

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const INVENTORY_CAP = 300;
/** 관리자 모드 키의 지문 (키 자체는 앱에 두지 않는다). 라이브 서버라 앱에서는 관리자 모드를 열 수 없다 */
const ADMIN_KEY_ID = 'afgkni';
const adminKeyId = (key) => hashString(`calendar-rpg-admin|${String(key ?? '').trim().toLowerCase()}`).toString(36);
const adminGate = { enabled: false };
/** 개발 · 테스트에서만 관리자 모드를 쓸 수 있게 연다 */
export function setAdminEnabled(v) { adminGate.enabled = Boolean(v); }
/** 관리자 편집기에서 정할 수 있는 값의 범위 */
export const ADMIN_LIMITS = { level: 999, gold: 999999999, gems: 999999, stat: 999999, potValue: 9999, record: 999999999999, raidTickets: 99, potLines: 4, pieces: 999999 };
/** 관리자 모드인지 */
export const isAdmin = (s) => Boolean(s && s.admin && s.admin.on);
const LOG_CAP = 120;
const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
const WORK_DAYS = [1, 2, 3, 4, 5];

/* ── 초기 상태 ─────────────────────────────── */

/** 정식 출시 번호: 저장에 이 값이 없으면 테스트 기간 저장이다 → 불러올 때 게임 진행을 한 번 초기화한다 (launchReset) */
export const LAUNCH = 1;

export function createInitialState(now = Date.now(), { seed } = {}) {
  const today = dayKey(now, DEFAULT_SETTINGS.dayStartHour);
  const daily = (title, category, difficulty, days, time = null) => ({
    id: newId('d_'), title, category, difficulty, days: [...days], time, note: '', url: '',
    startDay: today, history: {}, createdAt: now, updatedAt: now,
  });
  const starter = makeItem({ slot: 'weapon', rarity: 'common', name: '견습 용사의 목검', level: 1, atk: 2, source: 'starter', now });
  return {
    version: SAVE_VERSION,
    xpScale: XP_SCALE,
    profile: { id: newId('u_'), name: '용사', seed: seed || newId('seed_'), createdAt: now },
    hero: {
      level: 1, xp: 0, gold: 30, maxLevelReached: 1,
      equipment: { weapon: starter.id, helmet: null, armor: null, cape: null },
    },
    inventory: [starter],
    dailies: [
      daily('아침 식사', 'meal', 'easy', ALL_DAYS, '08:00'),
      daily('점심 식사', 'meal', 'easy', ALL_DAYS, '12:30'),
      daily('저녁 식사', 'meal', 'easy', ALL_DAYS, '18:30'),
      daily('공부 1시간', 'study', 'normal', ALL_DAYS),
      daily('오늘 업무 계획 세우기', 'work', 'easy', WORK_DAYS, '09:00'),
      daily('업무 마무리 정리', 'work', 'normal', WORK_DAYS, '18:00'),
      daily('스트레칭 10분', 'exercise', 'easy', ALL_DAYS),
    ],
    tasks: [
      {
        id: newId('t_'), type: 'todo', title: 'CalendaRPG 둘러보기 (체크하면 보상!)', date: today, endDate: today,
        time: null, endTime: null, category: 'todo', difficulty: 'easy', repeat: 'none', memo: '', url: '', groupId: DEFAULT_GROUP_ID,
        completions: {}, createdAt: now, updatedAt: now,
      },
    ],
    groups: DEFAULT_GROUPS.map((g) => ({ ...g, createdAt: now })),
    rewards: [
      { id: newId('r_'), tier: 'good', title: '좋아하는 간식', createdAt: now },
      { id: newId('r_'), tier: 'great', title: '게임 1시간', createdAt: now },
      { id: newId('r_'), tier: 'best', title: '보고 싶던 영화 보기', createdAt: now },
    ],
    perfectDays: {},
    pity: { sinceEpic: 0, sinceLegendary: 0 },
    stats: {
      questsDone: 0, slimesDefeated: 0, kingsDefeated: 0, faints: 0, itemsFound: 0,
      legendaryFound: 0, goldEarned: 0, chestsOpened: 0, rewardsBought: 0,
      gemsEarned: 0, dungeonSec: 0, fieldBossRuns: 0, fieldBossBest: 0, raidClears: 0, raidBest: 0,
      auctionSold: 0, auctionBought: 0, piecesEarned: 0,
    },
    daily: { day: today, coins: 0 },
    // 떠돌이 장비 상인: 물건이 들어온 시간대 · 물건 [{ item, price, sold }]
    gearShop: { slot: '', items: [] },
    // 따로 보는 광고: 사냥 부스터 끝 시각 · 연속 기록을 지킨 날 · 받을 수 있는 밤사이 사냥 보상 · 상자 하나 더
    adx: { boostUntil: 0, streakSavedOn: null, idle: null, chest: null, guildWeek: '', guildGot: [] },
    // 월간 캘린더 패스: 시즌 시작일 · 산 여부 · 출석('a') / 메움('f') · 받은 패스 보상 · 받은 개근 보상 · 결석-출석권
    pass: emptyPass(today),
    // 광고 패스: 쓸 수 있는 마지막 날 · 결제 확인값
    adPass: emptyAdPass(),
    // 달력 꾸미기: 달력조각 · 산 꾸미기('분류:id') · 지금 쓰는 꾸미기
    deco: { pieces: 0, owned: [], use: { ...DECO_DEFAULT_USE } },
    job: { path: [], at: null, weapons: [] },
    forge: { n: 0 },
    // 사냥터 단계: 지금 단계 · 이번 단계에서 잡은 수(보스까지) · 가 본 가장 높은 단계 · 보스 처치 횟수 · 모아 둔 처치 경험치(소수)
    field: { stage: 1, kills: 0, best: 1, clears: 0, xpAcc: 0, total: 0, scale: 2 },
    ...adventureDefaults(today),
    log: [],
    settings: { ...DEFAULT_SETTINGS },
    admin: null,
    meta: { createdAt: now, updatedAt: now, launch: LAUNCH },
  };
}

/** 저장 파일/가져오기 데이터를 현재 형식으로 맞춘다 */
/** 길드 · 파티 · 친구를 열었나 (테스트용 봇을 뺐으므로 서버 연결 전까지 닫음) */
const socialGate = { open: false };
/** 서버 연결 뒤(또는 테스트)에 연다 */
export function setSocialOpen(v) { socialGate.open = Boolean(v); }
/** 서버(라이브) 용사 · 길드 · 파티 번호 (uuid) */
export const isLiveId = (id) => typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
/** 남겨 둘 모임원 id: 서버 용사, 또는 (테스트에서 연) 가상 플레이어 */
const keepMember = (id) => isLiveId(id) || (socialGate.open && Boolean(findPlayer(id)));
/** 서버에서 받은 용사 카드 (파티원 · 친구 · 길드원) 다듬기 */
function cleanCard(id, c) {
  if (!isLiveId(id) || !c || typeof c !== 'object') return null;
  const gear = c.gear && typeof c.gear === 'object' ? c.gear : {};
  const g = {};
  for (const slot of Object.keys(SLOTS)) if (typeof gear[slot] === 'string' && RARITIES[gear[slot]]) g[slot] = gear[slot];
  if (typeof gear.weaponType === 'string') g.weaponType = gear.weaponType.slice(0, 20);
  if (gear.looks && typeof gear.looks === 'object') {
    g.looks = {};
    for (const slot of Object.keys(SLOTS)) if (typeof gear.looks[slot] === 'string') g.looks[slot] = gear.looks[slot].slice(0, 40);
  }
  const jobPath = validJobPath(Array.isArray(c.jobPath) ? c.jobPath : []);
  return {
    id, name: String(c.name || '용사').slice(0, 24), level: clampInt(c.level, 1, 999), cp: clampInt(c.cp, 0, 1e12),
    job: jobPath.length ? jobPath[jobPath.length - 1] : null, jobPath, gear: g, guild: isLiveId(c.guild) ? c.guild : null,
  };
}
/** 파티원 정보: 서버 카드(라이브) → 없으면 가상 플레이어(테스트) */
export function partyMembers(s, ids, day) {
  const cards = (s.social && s.social.cards) || {};
  return (ids || []).map((id) => (cards[id] ? { ...cards[id] } : socialGate.open ? playersById([id], day)[0] : null)).filter(Boolean);
}
const SOCIAL_SOON = '다른 용사와 함께하는 기능(길드 · 파티 · 친구)은 서버 연결 뒤에 열려요.';

/** 테스트 기간이면 로그인할 때마다 모든 재화를 채우고 만렙으로, 광고 · 결제가 없는 곳에서는 바로 지급. 출시용은 false */
export const TEST_PERIOD = false;
export const TEST_GRANT = { level: 99, gold: 999999999, gems: 999999, pieces: 999999, raidTickets: 99 };

/** 경험치 숫자를 100배로 키우기 전 저장: 레벨 · 진행률이 그대로이게 옮긴다 (체크를 풀 때 돌려놓을 경험치 기록도) */
function scaleXp(raw) {
  const s = structuredClone(raw);
  const up = (o, k) => { if (o && Number(o[k]) > 0) o[k] = Math.round(Number(o[k]) * XP_SCALE); };
  up(s.hero, 'xp');
  up(s.adx && s.adx.idle, 'xp');
  if (s.field) s.field.xpAcc = 0;
  for (const [list, key] of [[s.dailies, 'history'], [s.tasks, 'completions']]) {
    for (const q of Array.isArray(list) ? list : []) {
      for (const rec of Object.values((q && q[key]) || {})) if (rec && rec.reward) { up(rec.reward, 'xp'); up(rec.reward, 'focus'); }
    }
  }
  s.xpScale = XP_SCALE;
  return s;
}

/** 테스트 지급을 받은 저장인가: 출시 표시가 없거나, 표시가 있어도 옛 테스트 앱으로 다시 열어 재화가 가득 채워진 것 */
function isTestSave(raw) {
  if (!raw.meta || raw.meta.launch !== LAUNCH) return true;
  const full = TEST_GRANT.gems * 0.9;
  return Boolean(raw.gems) && GEM_ORDER.every((g) => Number(raw.gems[g]) >= full) && Number(raw.deco && raw.deco.pieces) >= TEST_GRANT.pieces * 0.9;
}

/**
 * 테스트 기간 저장 → 정식 출시: 레벨 · 장비 · 재화 · 직업 · 사냥터 · 꾸미기를 처음으로.
 * 일정 · 할 일 · 일일임무(기록) · 그룹 · 나만의 보상 목록 · 설정 · 이름 · 길드 · 파티 · 친구는 그대로 남긴다.
 * 돈을 내고 산 패스(결제 확인값이 있는 것)도 남긴다. 테스트 기간에 그냥 열린 패스는 지운다.
 */
function launchReset(raw, now) {
  const next = createInitialState(now, { seed: raw.profile.seed });
  for (const k of ['profile', 'dailies', 'tasks', 'groups', 'rewards', 'perfectDays', 'settings', 'social', 'admin']) if (raw[k]) next[k] = structuredClone(raw[k]);
  const pass = raw.pass || {};
  if (pass.bought && Array.isArray(pass.tokens) && pass.tokens.length) next.pass = structuredClone(pass);
  else if (Array.isArray(pass.tokens) && pass.tokens.length) next.pass.tokens = [...pass.tokens];
  if (raw.adPass) next.adPass = structuredClone(raw.adPass); // 돈을 내고 산 것만 생긴다
  next.stats.questsDone = Math.max(0, Number(raw.stats && raw.stats.questsDone) || 0);
  next.meta = { createdAt: Number(raw.meta && raw.meta.createdAt) || now, updatedAt: now, launch: LAUNCH, launchNotice: true };
  return next;
}

export function migrate(raw, now = Date.now()) {
  if (!raw || typeof raw !== 'object' || !raw.hero || !raw.profile) {
    throw new ActionError('CalendaRPG 저장 데이터 형식이 아니에요.');
  }
  if (raw.xpScale !== XP_SCALE) raw = scaleXp(raw);
  if (isTestSave(raw)) raw = launchReset(raw, now);
  const base = createInitialState(now, { seed: raw.profile.seed });
  const arr = (v, fallback) => (Array.isArray(v) ? v : fallback);
  const s = {
    ...base,
    ...raw,
    version: SAVE_VERSION,
    profile: { ...base.profile, ...raw.profile },
    hero: { ...base.hero, ...raw.hero, equipment: { ...base.hero.equipment, ...(raw.hero.equipment || {}) } },
    inventory: arr(raw.inventory, base.inventory),
    dailies: arr(raw.dailies, base.dailies),
    tasks: arr(raw.tasks, []),
    rewards: migrateRewards(arr(raw.rewards, base.rewards)),
    groups: arr(raw.groups, base.groups),
    calSkip: arr(raw.calSkip, []).filter((k) => typeof k === 'string').slice(-CAL_IMPORT.skipMax),
    log: arr(raw.log, []),
    perfectDays: raw.perfectDays && typeof raw.perfectDays === 'object' ? raw.perfectDays : {},
    pity: { ...base.pity, ...(raw.pity || {}) },
    stats: { ...base.stats, ...(raw.stats || {}) },
    daily: { ...base.daily, ...(raw.daily || {}) },
    gearShop: raw.gearShop && Array.isArray(raw.gearShop.items) ? { slot: String(raw.gearShop.slot || ''), items: raw.gearShop.items.filter((g) => g && g.item && RARITIES[g.item.rarity] && SLOTS[g.item.slot] && g.price > 0).slice(0, GEAR_SHOP.size) } : base.gearShop,
    adx: { ...base.adx, ...(raw.adx || {}) },
    pass: cleanPass(raw.pass, base.pass),
    adPass: cleanAdPass(raw.adPass),
    gems: { ...base.gems, ...(raw.gems || {}) },
    runes: cleanRunes(raw.runes),
    gemStones: cleanGemStones(raw.gemStones),
    shards: cleanShards(raw.shards),
    raid: { ...base.raid, ...(raw.raid || {}) },
    dungeon: { ...base.dungeon, ...(raw.dungeon || {}) },
    fieldBoss: { ...base.fieldBoss, ...(raw.fieldBoss || {}) },
    // 테스트용 가상 플레이어(봇)와의 파티 · 길드 · 친구는 비운다 (실제 플레이어는 서버 연결 뒤)
    social: { ...base.social, ...(raw.social || {}) },
    auction: { ...base.auction, ...(raw.auction || {}) },
    job: { ...base.job, ...(raw.job || {}) },
    forge: { ...base.forge, ...(raw.forge || {}) },
    field: { ...base.field, ...(raw.field || {}) },
    deco: cleanDeco(raw.deco),
    // 예전에는 알림 스위치가 하나였다: 꺼 두었던 사람은 보스 · 광고 알림도 꺼진 채로
    settings: { ...DEFAULT_SETTINGS, ...((raw.settings || {}).notifications === false ? { notifyBoss: false, notifyAds: false } : {}), ...(raw.settings || {}), spawnRate: 'high' },
    admin: adminGate.enabled && raw.admin && raw.admin.on && raw.admin.key === ADMIN_KEY_ID ? { on: true, since: Number(raw.admin.since) || now, key: ADMIN_KEY_ID } : null,
    meta: { ...base.meta, ...(raw.meta || {}) },
  };
  const ids = new Set(s.inventory.map((it) => it.id));
  for (const slot of Object.keys(SLOTS)) {
    if (s.hero.equipment[slot] && !ids.has(s.hero.equipment[slot])) s.hero.equipment[slot] = null;
  }
  for (const d of s.dailies) {
    d.history = d.history || {};
    if (typeof d.url !== 'string') d.url = '';
  }
  s.social.party = (Array.isArray(s.social.party) ? s.social.party : []).filter(keepMember).slice(0, RAID.partyMax - 1);
  s.job.path = validJobPath(s.job.path);
  // 직업 무기를 받은 직업 (예전 저장은 1차 전직 무기를 이미 받았다)
  s.job.weapons = Array.isArray(raw.job && raw.job.weapons) ? raw.job.weapons.filter((id) => JOBS[id]) : s.job.path.slice(0, 1);
  for (const k of ['listings', 'mailbox']) if (!Array.isArray(s.auction[k])) s.auction[k] = [];
  if (!s.auction.bought || typeof s.auction.bought !== 'object') s.auction.bought = {};
  // 가상 경매장 때 올린 매물(서버 번호 없음)은 정산함으로 돌려준다
  if (s.auction.listings.some((l) => l && !('serverId' in l))) {
    s.auction = { ...s.auction, listings: s.auction.listings.filter((l) => 'serverId' in l), mailbox: [...s.auction.mailbox] };
    for (const l of (raw.auction && raw.auction.listings) || []) {
      if (!l || 'serverId' in l) continue;
      s.auction.mailbox.push({ id: newId('m_'), kind: l.kind, item: l.item, gem: l.gem, qty: l.qty, text: `${l.kind === 'gem' ? '보석' : (l.item && l.item.name) || '장비'} · 경매장이 실서버로 바뀌어 돌려받음`, at: now });
    }
  }
  // 저장 버전 1 → 2: 장비 옵션 표가 바뀌었다 (숨은 아이템 레벨 · 티어별 새 수치). 받은 원본은 건드리지 않고 복사해서 고친다
  if ((Number(raw.version) || 1) < 2) {
    s.inventory = structuredClone(s.inventory);
    s.auction.listings = structuredClone(s.auction.listings);
    s.auction.mailbox = structuredClone(s.auction.mailbox);
    upgradeLegacyItems(s);
  } else if (Number(raw.version) < 3) {
    // 저장 버전 2 → 3: 홈 시스템이 들어오며 장비 자체 능력치 · 옵션을 낮춘다 (한 번만)
    s.inventory = structuredClone(s.inventory);
    s.auction.listings = structuredClone(s.auction.listings);
    s.auction.mailbox = structuredClone(s.auction.mailbox);
    nerfItemsForSockets(s);
  }
  s.field.stage = clampInt(s.field.stage, 1, FIELD_MAX_STAGE);
  // 1~3단계 몬스터 체력을 올리며 처치 목표를 줄였다: 예전 저장의 처치 수도 같은 비율로 (진행률 그대로)
  if (!(raw.field && raw.field.scale === 2)) {
    const old = [504000, 605000, 706000][s.field.stage - 1];
    if (old) s.field.kills = Math.floor((Number(s.field.kills) || 0) * (fieldStage(s.field.stage).target / old));
    s.field.scale = 2;
  }
  s.field.kills = clampInt(s.field.kills, 0, fieldStage(s.field.stage).target);
  s.field.at = clampInt(s.field.at, 0, 1e15);
  s.field.killFrac = Math.max(0, Math.min(1, Number(s.field.killFrac) || 0));
  s.field.dropFrac = Math.max(0, Math.min(1, Number(s.field.dropFrac) || 0));
  s.field.best = Math.max(s.field.stage, clampInt(s.field.best, 1, FIELD_MAX_STAGE));
  s.field.clears = clampInt(s.field.clears, 0, 1e9);
  s.field.total = clampInt(s.field.total, 0, 1e12);
  s.field.xpAcc = Math.max(0, Math.min(1, Number(s.field.xpAcc) || 0));
  // 예전 저장의 화면 평균 속도는 쓰지 않는다 (엔진이 능력치로 계산)
  delete s.field.rate;
  if (s.social.guild && !isLiveId(s.social.guild) && !(socialGate.open && guildById(s.social.guild))) s.social.guild = null;
  if (typeof s.social.guildName !== 'string' || !s.social.guild) s.social.guildName = s.social.guild ? String(s.social.guildName || '') : '';
  // 친구 · 공용 스케쥴 (예전 저장에는 없다)
  s.social.friends = [...new Set((Array.isArray(s.social.friends) ? s.social.friends : []).filter(keepMember))].slice(0, FRIEND_MAX);
  {
    const cards = {};
    const raw2 = (raw.social && raw.social.cards) || {};
    for (const id of [...s.social.party, ...s.social.friends]) { const c = cleanCard(id, raw2[id]); if (c) cards[id] = c; }
    s.social.cards = cards;
  }
  if (!s.groups.some((g) => g.id === DEFAULT_GROUP_ID)) s.groups.unshift({ ...DEFAULT_GROUPS[0], createdAt: now });
  const groupIds = new Set(s.groups.map((g) => g.id));
  for (const t of s.tasks) {
    t.completions = t.completions || {};
    if (!t.endDate || t.endDate < t.date) t.endDate = t.date;
    if (!groupIds.has(t.groupId)) t.groupId = DEFAULT_GROUP_ID;
    if (typeof t.url !== 'string') t.url = '';
  }
  const taskIds = new Set(s.tasks.map((t) => t.id));
  s.social.shared = cleanSharedList(s.social.shared).filter((e) => !e.taskId || taskIds.has(e.taskId));
  return s;
}

/* ── 액션 처리 ─────────────────────────────── */

/**
 * @returns {{ state, events }} 새 상태(원본 불변)와 화면 연출용 이벤트 목록
 */
export function applyAction(state, action, ctx = {}) {
  const now = ctx.now ?? Date.now();
  const s = structuredClone(state);
  const handler = HANDLERS[action && action.type];
  if (!handler) throw new ActionError(`알 수 없는 동작이에요: ${action && action.type}`);
  const today = dayKey(now, s.settings.dayStartHour);
  const events = [];
  if (s.daily.day !== today) {
    s.daily = { day: today, coins: 0 };
    pruneShared(s, today);
    events.push({ type: 'dayChanged', day: today });
  }
  if (s.gearShop.slot !== gearShopSlot(now).key) stockGearShop(s, now, gearShopSlot(now).key);
  const c = { now, today, events };
  rollover(s, c, action.type);
  handler(s, action.payload || {}, c);
  s.meta.updatedAt = now;
  return { state: s, events };
}

const HANDLERS = {
  /* 일일임무 */
  'daily/add'(s, p, c) {
    const d = {
      id: newId('d_'),
      title: cleanTitle(p.title),
      category: cleanCategory(p.category, 'todo'),
      difficulty: cleanDifficulty(p.difficulty),
      days: cleanDays(p.days),
      time: cleanTime(p.time),
      note: cleanNote(p.note),
      url: cleanUrl(p.url),
      startDay: c.today,
      history: {},
      createdAt: c.now,
      updatedAt: c.now,
    };
    s.dailies.push(d);
    c.events.push({ type: 'saved', what: 'daily', id: d.id });
  },
  'daily/update'(s, p, c) {
    const d = findDaily(s, p.id);
    const patch = p.patch || {};
    if ('title' in patch) d.title = cleanTitle(patch.title);
    if ('category' in patch) d.category = cleanCategory(patch.category, d.category);
    if ('difficulty' in patch) d.difficulty = cleanDifficulty(patch.difficulty);
    if ('days' in patch) d.days = cleanDays(patch.days);
    if ('time' in patch) d.time = cleanTime(patch.time);
    if ('note' in patch) d.note = cleanNote(patch.note);
    if ('url' in patch) d.url = cleanUrl(patch.url);
    d.updatedAt = c.now;
    c.events.push({ type: 'saved', what: 'daily', id: d.id });
  },
  'daily/delete'(s, p) {
    findDaily(s, p.id);
    s.dailies = s.dailies.filter((d) => d.id !== p.id);
  },
  'daily/toggle'(s, p, c) {
    const d = findDaily(s, p.id);
    const day = p.day || c.today;
    assertDate(day);
    if (day > c.today) throw new ActionError('아직 오지 않은 날의 임무는 완료할 수 없어요.');
    if (!isDailyScheduled(d, day)) throw new ActionError('이 날은 예정된 임무가 아니에요.');
    const done = toggleCompletion(s, c, {
      record: d.history, key: day, questId: d.id, kind: 'daily', title: d.title,
      difficulty: d.difficulty, category: d.category,
      streak: () => computeStreak(d, day) + 1,
    });
    if (done) checkPerfectDay(s, c, day);
  },

  /* 일정·할 일 */
  'task/add'(s, p, c) {
    const type = p.type === 'todo' ? 'todo' : 'event';
    const date = cleanDate(p.date || c.today);
    const t = {
      id: newId('t_'),
      type,
      title: cleanTitle(p.title),
      date,
      endDate: cleanEndDate(p.endDate, date),
      groupId: cleanGroup(s, p.groupId),
      time: cleanTime(p.time),
      endTime: cleanTime(p.endTime),
      category: cleanCategory(p.category, type === 'todo' ? 'todo' : 'life'),
      difficulty: cleanDifficulty(p.difficulty),
      repeat: type === 'event' ? cleanRepeat(p.repeat) : 'none',
      memo: cleanNote(p.memo),
      url: cleanUrl(p.url),
      completions: {},
      createdAt: c.now,
      updatedAt: c.now,
    };
    s.tasks.push(t);
    // 저장하면서 공용 스케쥴(길드 · 파티 · 친구)에 바로 공유
    if (p.share) setTaskShares(s, c, t, p.share);
    c.events.push({ type: 'saved', what: 'task', id: t.id });
  },
  'task/update'(s, p, c) {
    const t = findTask(s, p.id);
    const patch = p.patch || {};
    if ('type' in patch) t.type = patch.type === 'todo' ? 'todo' : 'event';
    if ('title' in patch) t.title = cleanTitle(patch.title);
    if ('date' in patch && !('endDate' in patch)) {
      // 시작 날짜만 옮기면 기간(일수)을 유지한 채 종료 날짜도 함께 옮긴다
      const span = diffDays(t.date, t.endDate || t.date);
      t.date = cleanDate(patch.date);
      t.endDate = addDays(t.date, Math.max(0, span));
    } else {
      if ('date' in patch) t.date = cleanDate(patch.date);
      if ('endDate' in patch || 'date' in patch) t.endDate = cleanEndDate('endDate' in patch ? patch.endDate : t.endDate, t.date);
    }
    if ('groupId' in patch) t.groupId = cleanGroup(s, patch.groupId);
    if ('time' in patch) t.time = cleanTime(patch.time);
    if ('endTime' in patch) t.endTime = cleanTime(patch.endTime);
    if ('category' in patch) t.category = cleanCategory(patch.category, t.category);
    if ('difficulty' in patch) t.difficulty = cleanDifficulty(patch.difficulty);
    if ('repeat' in patch) t.repeat = cleanRepeat(patch.repeat);
    if ('memo' in patch) t.memo = cleanNote(patch.memo);
    if ('url' in patch) t.url = cleanUrl(patch.url);
    if (t.type === 'todo') t.repeat = 'none';
    t.updatedAt = c.now;
    // 공용 스케쥴에 공유한 것도 같이 바뀐다 (공유한 곳을 고르면 그대로 맞춘다)
    syncTaskShares(s, t, c.now);
    if ('share' in patch) setTaskShares(s, c, t, patch.share);
    c.events.push({ type: 'saved', what: 'task', id: t.id });
  },
  'task/delete'(s, p) {
    const gone = findTask(s, p.id);
    // 휴대폰 캘린더에서 불러온 일정을 지우면 다음 맞추기 때 다시 생기지 않게 적어 둔다
    if (gone.ext) s.calSkip = [...(s.calSkip || []), gone.ext.k].slice(-CAL_IMPORT.skipMax);
    s.tasks = s.tasks.filter((t) => t.id !== p.id);
    // 공용 스케쥴에 공유한 것도 내려간다
    s.social.shared = s.social.shared.filter((e) => e.taskId !== p.id);
  },
  'task/toggle'(s, p, c) {
    const t = findTask(s, p.id);
    assertDate(p.occurrence || t.date);
    // 여러 날 일정은 어느 날에 눌러도 그 회차의 시작일로 기록
    const occ = occurrenceStart(t, p.occurrence || t.date);
    if (!occ) throw new ActionError('그 날짜에는 이 일정이 없어요.');
    if (t.type === 'event' && occ > c.today) throw new ActionError('아직 오지 않은 일정은 완료할 수 없어요.');
    toggleCompletion(s, c, {
      record: t.completions, key: occ, questId: t.id, kind: 'task', title: t.title,
      difficulty: t.difficulty, category: t.category, streak: () => 0,
    });
  },

  /* 일정 그룹 */
  /* 휴대폰 캘린더 불러오기 (한 방향: 캘린더 → 앱). events = importRows() 결과, dev = 이 기기 번호, from ~ to = 읽은 기간 */
  'cal/sync'(s, p, c) {
    const dev = String(p.dev || '').slice(0, 40);
    if (!dev || !Array.isArray(p.events)) throw new ActionError('캘린더를 읽지 못했어요.');
    assertDate(p.from);
    assertDate(p.to);
    const skip = new Set(s.calSkip || []);
    const have = new Set(s.tasks.filter((t) => t.ext).map((t) => t.ext.k));
    const seen = new Set();
    let added = 0;
    for (const e of p.events.slice(0, CAL_IMPORT.max)) {
      if (!e || typeof e.k !== 'string' || !DATE_RE.test(e.date || '')) continue;
      seen.add(e.k);
      if (have.has(e.k) || skip.has(e.k)) continue;
      have.add(e.k);
      const date = cleanDate(e.date);
      s.tasks.push({
        id: newId('t_'), type: 'event', title: cleanTitle(e.title), date, endDate: cleanEndDate(e.endDate, date),
        groupId: DEFAULT_GROUP_ID, time: cleanTime(e.time), endTime: cleanTime(e.endTime), category: 'life', difficulty: 'easy',
        repeat: 'none', memo: '', url: '', completions: {}, ext: { k: e.k, dev }, createdAt: c.now, updatedAt: c.now,
      });
      added += 1;
    }
    // 캘린더에서 없어진 것은 내린다: 이 기기에서 불러왔고, 완료하지도 고치지도 않은 것만
    const gone = new Set(s.tasks.filter((t) => t.ext && t.ext.dev === dev && !seen.has(t.ext.k) && t.date >= p.from && t.date <= p.to
      && t.updatedAt === t.createdAt && !Object.keys(t.completions || {}).length).map((t) => t.id));
    if (gone.size) {
      s.tasks = s.tasks.filter((t) => !gone.has(t.id));
      s.social.shared = s.social.shared.filter((e) => !gone.has(e.taskId));
    }
    c.events.push({ type: 'calSync', added, removed: gone.size });
  },
  /* 불러오기 끄기: 불러온 일정 가운데 완료하지 않은 것을 지운다 (완료 기록은 남긴다) */
  'cal/clear'(s, _p, c) {
    const gone = new Set(s.tasks.filter((t) => t.ext && !Object.keys(t.completions || {}).length).map((t) => t.id));
    s.tasks = s.tasks.filter((t) => !gone.has(t.id));
    s.social.shared = s.social.shared.filter((e) => !gone.has(e.taskId));
    s.calSkip = [];
    c.events.push({ type: 'calSync', added: 0, removed: gone.size });
  },
  'group/add'(s, p, c) {
    const name = cleanGroupName(p.name);
    if (s.groups.some((g) => g.name === name)) throw new ActionError('같은 이름의 그룹이 있어요.');
    if (s.groups.length >= 20) throw new ActionError('그룹은 20개까지 만들 수 있어요.');
    const g = { id: newId('g_'), name, color: cleanColor(p.color, s.groups.length), createdAt: c.now };
    s.groups.push(g);
    c.events.push({ type: 'saved', what: 'group', id: g.id });
  },
  'group/update'(s, p) {
    const g = s.groups.find((x) => x.id === p.id);
    if (!g) throw new ActionError('그룹을 찾을 수 없어요.');
    const patch = p.patch || {};
    if ('name' in patch) g.name = cleanGroupName(patch.name);
    if ('color' in patch && g.id !== DEFAULT_GROUP_ID) g.color = cleanColor(patch.color, 0);
  },
  'group/delete'(s, p) {
    if (p.id === DEFAULT_GROUP_ID) throw new ActionError('기본 그룹은 지울 수 없어요.');
    if (!s.groups.some((g) => g.id === p.id)) throw new ActionError('그룹을 찾을 수 없어요.');
    s.groups = s.groups.filter((g) => g.id !== p.id);
    for (const t of s.tasks) if (t.groupId === p.id) t.groupId = DEFAULT_GROUP_ID;
  },

  /* 장비 */
  'item/equip'(s, p, c) {
    const it = findItem(s, p.id);
    const need = classWeapon(s.job.path);
    if (it.slot === 'weapon' && need && weaponTypeOf(it) !== need) {
      throw new ActionError(`${currentJob(s.job.path).name} 직업은 ${WEAPON_LABELS[need]}만 장착할 수 있어요.`);
    }
    s.hero.equipment[it.slot] = it.id;
    c.events.push({ type: 'equip', item: it });
  },
  'item/unequip'(s, p, c) {
    if (!SLOTS[p.slot]) throw new ActionError('알 수 없는 장비 부위예요.');
    s.hero.equipment[p.slot] = null;
    c.events.push({ type: 'equip', item: null, slot: p.slot });
  },
  'item/lock'(s, p) {
    const it = findItem(s, p.id);
    it.locked = !it.locked;
  },
  'item/sell'(s, p, c) {
    const it = findItem(s, p.id);
    if (it.locked) throw new ActionError('잠긴 장비는 판매할 수 없어요.');
    if (s.hero.equipment[it.slot] === it.id) throw new ActionError('장착 중인 장비는 판매할 수 없어요.');
    const price = sellPrice(it);
    s.inventory = s.inventory.filter((x) => x.id !== it.id);
    s.hero.gold += price;
    pushLog(s, c.now, { kind: 'sell', text: `${it.name} 판매 (+${price}G)`, rarity: it.rarity });
    c.events.push({ type: 'sold', count: 1, gold: price });
  },
  'item/sellBulk'(s, p, c) {
    if (!RARITIES[p.rarity]) throw new ActionError('알 수 없는 등급이에요.');
    const equipped = new Set(Object.values(s.hero.equipment).filter(Boolean));
    const targets = s.inventory.filter((it) => it.rarity === p.rarity && !it.locked && !equipped.has(it.id));
    if (!targets.length) throw new ActionError('판매할 장비가 없어요.');
    const gold = targets.reduce((sum, it) => sum + sellPrice(it), 0);
    const ids = new Set(targets.map((it) => it.id));
    s.inventory = s.inventory.filter((it) => !ids.has(it.id));
    s.hero.gold += gold;
    pushLog(s, c.now, { kind: 'sell', text: `${RARITIES[p.rarity].label} 장비 ${targets.length}개 일괄 판매 (+${gold}G)` });
    c.events.push({ type: 'sold', count: targets.length, gold });
  },

  /** 분해: 고른 장비(ids)를 장비 조각으로, 그 장비에 쓴 보석은 돌려준다. 하나라도 장착 중이거나 잠겨 있으면 아무것도 하지 않는다 */
  'item/dismantle'(s, p, c) {
    const ids = new Set(Array.isArray(p.ids) ? p.ids : []);
    const targets = s.inventory.filter((it) => ids.has(it.id));
    if (!targets.length || targets.length !== ids.size) throw new ActionError('분해할 장비를 찾을 수 없어요.');
    const equipped = new Set(Object.values(s.hero.equipment).filter(Boolean));
    if (targets.some((it) => it.locked)) throw new ActionError('잠긴 장비는 분해할 수 없어요.');
    if (targets.some((it) => equipped.has(it.id))) throw new ActionError('장착 중인 장비는 분해할 수 없어요.');
    const got = dismantleTotal(targets);
    s.inventory = s.inventory.filter((it) => !ids.has(it.id));
    for (const x of got.shards) s.shards[x.rarity][x.band - 1] += x.n;
    for (const [g, n] of Object.entries(got.gems)) s.gems[g] = (s.gems[g] || 0) + n; // 돌려받는 것이라 번 보석에는 세지 않는다
    for (const x of got.stones) s.gemStones[x.color][x.tier - 1] += x.n;
    const total = got.shards.reduce((a, x) => a + x.n, 0);
    pushLog(s, c.now, { kind: 'sell', text: `${targets.length === 1 ? targets[0].name : `장비 ${targets.length}개`} 분해 (장비 조각 +${total})` });
    c.events.push({ type: 'dismantled', count: targets.length, ...got });
  },
  /** 제작: 같은 등급 · 단계의 장비 조각 + 골드 → 제작 전용 장비 */
  'item/craft'(s, p, c) {
    const band = bandByN(p.band);
    if (!ITEM_CATS.includes(p.cat) || !RARITIES[p.rarity] || !band) throw new ActionError('무엇을 만들지 골라 주세요.');
    if (s.inventory.length >= INVENTORY_CAP) throw new ActionError('가방이 가득 찼어요. 자리를 비워 주세요.');
    const level = craftLevel(s, band);
    const cost = craftCost(p.rarity, level);
    const have = s.shards[p.rarity][band.n - 1];
    if (have < cost.shards) throw new ActionError(`${RARITIES[p.rarity].label} 장비 조각(${band.label})이 ${cost.shards - have}개 더 필요해요.`);
    spendGold(s, cost.gold);
    s.shards[p.rarity][band.n - 1] -= cost.shards;
    s.stats.crafts = (s.stats.crafts || 0) + 1;
    const item = craftItem(createRng(`${s.profile.seed}|craft|${s.stats.crafts}`), { cat: p.cat, rarity: p.rarity, level, now: c.now });
    s.inventory.push(item);
    pushLog(s, c.now, { kind: 'forge', text: `${item.name} 제작 (-${cost.gold.toLocaleString('ko-KR')}G)`, rarity: item.rarity });
    c.events.push({ type: 'crafted', item, gold: cost.gold });
  },
  /** 조각 합치기: 아래 등급 조각 여러 개 → 한 등급 위 조각 (all 이면 되는 만큼) */
  'shard/merge'(s, p, c) {
    const band = bandByN(p.band);
    const to = nextShard(p.rarity);
    if (!band || !to) throw new ActionError('합칠 수 없는 조각이에요.');
    const need = SHARD_MERGE[p.rarity];
    const max = Math.floor(s.shards[p.rarity][band.n - 1] / need);
    if (max < 1) throw new ActionError(`조각이 ${need}개 필요해요.`);
    const n = p.all ? max : 1;
    s.shards[p.rarity][band.n - 1] -= n * need;
    s.shards[to][band.n - 1] += n;
    c.events.push({ type: 'shardMerge', to, band: band.n, n });
  },

  /* 떠돌이 장비 상인에게서 사기 (i: 자리, id: 화면에서 본 그 장비가 맞는지) */
  'gearShop/buy'(s, p, c) {
    const g = s.gearShop.items[p.i];
    if (!g || g.item.id !== p.id) throw new ActionError('상인의 물건이 바뀌었어요. 다시 골라 주세요.');
    if (g.sold) throw new ActionError('이미 산 장비예요.');
    if (s.inventory.length >= INVENTORY_CAP) throw new ActionError('가방이 가득 찼어요. 장비를 정리한 뒤 사 주세요.');
    spendGold(s, g.price);
    g.sold = true;
    addItem(s, c, { ...structuredClone(g.item), createdAt: c.now });
    c.events.push({ type: 'gearBought', item: g.item, price: g.price });
  },
  /* 광고를 보고 상인의 물건을 바로 바꾸기 (하루 GEAR_SHOP.rerolls 번) */
  'gearShop/reroll'(s, p, c) {
    const n = s.daily.gearReroll || 0;
    if (n >= GEAR_SHOP.rerolls) throw new ActionError(`오늘은 더 바꿀 수 없어요. (하루 ${GEAR_SHOP.rerolls}번)`);
    s.daily.gearReroll = n + 1;
    s.stats.adsWatched = (s.stats.adsWatched || 0) + 1;
    stockGearShop(s, c.now, `${c.today}|r${n + 1}`);
    c.events.push({ type: 'gearReroll', left: GEAR_SHOP.rerolls - n - 1 });
  },
  /* 보상형 광고 한 번 다 봤을 때 (하루 AD_REWARD.perDay 번, 모두 보면 일반 보물 상자) */
  'ad/reward'(s, p, c) {
    const n = s.daily.ads || 0;
    if (n >= AD_REWARD.perDay) throw new ActionError(`오늘 광고 보상은 모두 받았어요. (하루 ${AD_REWARD.perDay}번)`);
    s.daily.ads = n + 1;
    s.stats.adsWatched = (s.stats.adsWatched || 0) + 1;
    const rng = createRng(`${s.profile.seed}|ad|${c.today}|${n}`);
    const reward = { source: 'ad', title: `광고 보상 ${n + 1}/${AD_REWARD.perDay}`, ads: n + 1 };
    if (n < 5) reward.gold = AD_REWARD.goldBase + AD_REWARD.goldPerStage * (s.field.stage || 1);
    else if (n === 5) {
      const g = rng.pick(GEM_ORDER);
      addGems(s, { [g]: AD_REWARD.gems });
      reward.gems = { [g]: AD_REWARD.gems };
    } else reward.pieces = AD_REWARD.pieces;
    grant(s, c, reward);
    // 7번 모두 보면 레벨 구간별 광고 보상 상자: 장비 · 골드 · 보석 조각 · 룬
    if (n + 1 === AD_REWARD.perDay) {
      const box = adChestFor(s.hero.level);
      const items = [];
      for (let i = 0; i < box.items; i++) {
        const rarity = rollRarity(rng, s.pity, box.weights);
        items.push(generateItem(rng, { level: fieldItemLevel(s), rarity, source: 'ad', now: c.now, weaponPref: classWeapon(s.job.path) }));
      }
      let sold = 0;
      for (const it of items) sold += addItem(s, c, it);
      const gems = randomGems(rng, box.gems);
      addGems(s, gems);
      const runes = rng.chance(box.runeChance) ? rollRunes(rng, box.runes, stageRuneMax(s.field.best || 1), 6) : [];
      if (runes.length) addRunes(s, runes);
      s.hero.gold += box.gold;
      s.stats.goldEarned += box.gold;
      s.stats.chestsOpened = (s.stats.chestsOpened || 0) + 1;
      pushLog(s, c.now, { kind: 'reward', text: `오늘 광고를 모두 봤어요! ${box.name}${runes.length ? ` · 룬 ${runeText(runes)}` : ''}`, rarity: items.length ? items[0].rarity : undefined });
      c.events.push({ type: 'adChest', tier: box.tier, name: box.name, kind: box.kind, items, gold: box.gold, gems, runes, soldOverflow: sold });
    }
  },
  /* 사냥 부스터 광고: 30분 동안 사냥 경험치 · 장비 · 룬 드롭 +50% (하루 4번, 남은 시간에 이어 붙는다) */
  'ad/boost'(s, p, c) {
    const used = s.daily.adBoost || 0;
    const cfg = AD_EXTRA.boost;
    if (used >= cfg.perDay) throw new ActionError(`오늘 사냥 부스터는 모두 썼어요. (하루 ${cfg.perDay}번)`);
    s.daily.adBoost = used + 1;
    s.stats.adsWatched = (s.stats.adsWatched || 0) + 1;
    s.adx.boostUntil = Math.max(c.now, s.adx.boostUntil || 0) + cfg.minutes * 60000;
    pushLog(s, c.now, { kind: 'reward', text: `사냥 부스터 ${cfg.minutes}분 (경험치 · 드롭 +${Math.round(cfg.xp * 100)}%)` });
    c.events.push({ type: 'adBoost', until: s.adx.boostUntil, left: cfg.perDay - used - 1 });
  },
  /* 밤사이 사냥 보상 +50% 광고: 오래 비운 동안 얻은 경험치 · 골드의 절반을 더 (하루 1번) */
  'ad/idle'(s, p, c) {
    const it = s.adx.idle;
    if (!it || it.day !== c.today) throw new ActionError('더 받을 사냥 보상이 없어요. (4시간 넘게 비운 뒤 열면 생겨요)');
    if ((s.daily.adIdle || 0) >= AD_EXTRA.idle.perDay) throw new ActionError('오늘은 이미 더 받았어요.');
    s.daily.adIdle = (s.daily.adIdle || 0) + 1;
    s.stats.adsWatched = (s.stats.adsWatched || 0) + 1;
    s.adx.idle = null;
    const mult = AD_EXTRA.idle.mult * adExtraScale(s.hero.level);
    grant(s, c, { xp: Math.round(it.xp * mult), gold: Math.round(it.coins * mult), source: 'ad', title: `자리 비운 ${Math.floor(it.min / 60)}시간 사냥 보상 +${Math.round(mult * 100)}%` });
  },
  /* 레이드 입장권 광고 (하루 1번) */
  'ad/raidTicket'(s, p, c) {
    if ((s.daily.adRaid || 0) >= AD_EXTRA.raid.perDay) throw new ActionError('오늘은 광고 입장권을 이미 받았어요.');
    if (s.raid.tickets >= RAID.ticketMax) throw new ActionError(`입장권이 가득 찼어요. (최대 ${RAID.ticketMax}장)`);
    s.daily.adRaid = (s.daily.adRaid || 0) + 1;
    s.stats.adsWatched = (s.stats.adsWatched || 0) + 1;
    s.raid.tickets += 1;
    pushLog(s, c.now, { kind: 'raid', text: '광고 보상: 레이드 입장권 +1' });
    c.events.push({ type: 'adRaidTicket', tickets: s.raid.tickets });
  },
  /* 상자 하나 더 광고: 오늘 마지막 레이드 · 필드 보스 보상을 한 번 더 (하루 2번) */
  /* 길드 주간 광고 상자: 서버(guild_ad_claim)가 받을 자격을 확인한 뒤에 부른다. 같은 주 · 단계는 한 번만 */
  'guild/adChest'(s, p, c) {
    const box = guildAdTier(p.tier);
    if (!box) throw new ActionError('없는 상자예요.');
    const week = String(p.week || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(week)) throw new ActionError('주 정보가 잘못됐어요.');
    if (s.adx.guildWeek !== week) { s.adx.guildWeek = week; s.adx.guildGot = []; }
    if (s.adx.guildGot.includes(box.tier)) throw new ActionError('이번 주 이 상자는 이미 받았어요.');
    s.adx.guildGot = [...s.adx.guildGot, box.tier];
    const rng = createRng(`${s.profile.seed}|guildad|${week}|${box.tier}`);
    const items = [];
    for (let i = 0; i < box.items; i++) {
      const rarity = rollRarity(rng, s.pity, box.weights);
      items.push(generateItem(rng, { level: fieldItemLevel(s), rarity, source: 'ad', now: c.now, weaponPref: classWeapon(s.job.path) }));
    }
    let sold = 0;
    for (const it of items) sold += addItem(s, c, it);
    const gems = randomGems(rng, box.gems);
    addGems(s, gems);
    addPieces(s, box.pieces);
    s.hero.gold += box.gold;
    s.stats.goldEarned += box.gold;
    s.stats.chestsOpened = (s.stats.chestsOpened || 0) + 1;
    pushLog(s, c.now, { kind: 'reward', text: `길드 광고 상자! ${box.name} · 달력조각 +${box.pieces}`, rarity: items.length ? items[0].rarity : undefined });
    c.events.push({ type: 'adChest', tier: box.tier, name: box.name, kind: box.kind, items, gold: box.gold, gems, runes: [], pieces: box.pieces, soldOverflow: sold, sub: `길드원과 함께 본 광고 · 달력조각 +${box.pieces}` });
  },
  'ad/chest'(s, p, c) {
    const o = s.adx.chest;
    if (!o || o.day !== c.today) throw new ActionError('한 번 더 받을 상자가 없어요. (레이드 · 필드 보스를 마치면 생겨요)');
    if ((s.daily.adChest || 0) >= AD_EXTRA.chest.perDay) throw new ActionError(`오늘 상자 하나 더는 모두 받았어요. (하루 ${AD_EXTRA.chest.perDay}번)`);
    s.daily.adChest = (s.daily.adChest || 0) + 1;
    s.stats.adsWatched = (s.stats.adsWatched || 0) + 1;
    s.adx.chest = null;
    if (o.kind === 'raid') {
      const chest = grantRaidChest(s, c, o.tier, `|ad${s.daily.adChest}`, true);
      c.events.push({ type: 'adExtraChest', kind: 'raid', label: o.label, ...chest });
      return;
    }
    const rng = createRng(`${s.profile.seed}|fbad|${o.day}|${s.daily.adChest}`);
    const gems = randomGems(rng, o.gems || 0);
    addGems(s, gems);
    let item = null;
    if (o.weights && rng.chance(o.item)) {
      item = generateItem(rng, { level: fieldItemLevel(s), rarity: rollRarity(rng, s.pity, o.weights), source: 'fieldBoss', now: c.now, weaponPref: classWeapon(s.job.path) });
      addItem(s, c, item);
    }
    grant(s, c, { gold: o.gold, source: 'ad', title: `${o.label} 한 번 더` });
    c.events.push({ type: 'adExtraChest', kind: 'fieldBoss', label: o.label, items: item ? [item] : [], gold: o.gold, gems });
  },
  /* 연속 기록 지키기 광고: 일일임무를 놓친 어제를 연속 기록에서 지킨다 (7일에 한 번, 보상 · 퍼펙트 데이는 없음) */
  'ad/streak'(s, p, c) {
    const last = s.adx.streakSavedOn;
    if (last && diffDays(last, c.today) < AD_EXTRA.streak.everyDays) throw new ActionError(`연속 기록 지키기는 ${AD_EXTRA.streak.everyDays}일에 한 번이에요.`);
    const y = addDays(c.today, -1);
    const missed = s.dailies.filter((d) => isDailyScheduled(d, y) && !isDailyDone(d, y));
    if (!missed.length) throw new ActionError('어제 놓친 일일임무가 없어요.');
    for (const d of missed) {
      d.history = d.history || {};
      d.history[y] = { ...(d.history[y] || {}), saved: true };
    }
    s.adx.streakSavedOn = c.today;
    s.stats.adsWatched = (s.stats.adsWatched || 0) + 1;
    pushLog(s, c.now, { kind: 'reward', text: `연속 기록 지키기: 어제 일일임무 ${missed.length}개` });
    c.events.push({ type: 'adStreak', day: y, n: missed.length });
  },
  /* 광고 패스 구매: 결제가 끝난 뒤 앱이 보낸다. 같은 결제 토큰은 한 번만 */
  'adPass/buy'(s, p, c) {
    if (!p.token) throw new ActionError('결제 확인이 필요해요.');
    const token = hashString(String(p.token)).toString(36);
    if (s.adPass.tokens.includes(token)) return;
    const from = adPassLeft(s, c.today) ? addDays(s.adPass.until, 1) : c.today;
    s.adPass = { until: addDays(from, AD_PASS.days - 1), tokens: [...s.adPass.tokens, token].slice(-20) };
    pushLog(s, c.now, { kind: 'reward', text: `광고 패스 ${AD_PASS.days}일 (${s.adPass.until}까지)` });
    c.events.push({ type: 'adPassBought', until: s.adPass.until, left: adPassLeft(s, c.today) });
  },
  /* 광고 패스: 오늘 받을 수 있는 광고 보상을 한 번에. 장비 상인 바꾸기(지금 물건이 사라짐) · 연속 기록 지키기(7일에 한 번)는 따로 누른다 */
  'ad/all'(s, _p, c) {
    if (!adPassLeft(s, c.today)) throw new ActionError('광고 패스가 있으면 한 번에 받을 수 있어요.');
    const from = c.events.length;
    let n = 0;
    const run = (type, max) => {
      for (let i = 0; i < max; i++) {
        try { HANDLERS[type](s, {}, c); n += 1; } catch (e) { if (e instanceof ActionError) return; throw e; }
      }
    };
    const boost0 = Math.max(c.now, s.adx.boostUntil || 0);
    run('ad/raidTicket', AD_EXTRA.raid.perDay);
    run('ad/idle', AD_EXTRA.idle.perDay);
    run('ad/chest', 1);
    run('ad/boost', AD_EXTRA.boost.perDay);
    run('ad/reward', AD_REWARD.perDay);
    if (!n) throw new ActionError('지금 받을 수 있는 광고 보상이 없어요.');
    // 하나씩 뜨던 알림은 합쳐서 한 번만 (상자 · 레벨 업은 그대로 보여 준다)
    const all = c.events.splice(from);
    const sum = { type: 'adAll', n, gold: 0, xp: 0, pieces: 0, gems: 0, tickets: 0, chests: 0, boostMin: Math.round((Math.max(c.now, s.adx.boostUntil || 0) - boost0) / 60000) };
    for (const e of all) {
      if (e.type === 'adChest' || e.type === 'adExtraChest') sum.chests += 1;
      if (e.type === 'adRaidTicket') sum.tickets += 1;
      if (e.type !== 'reward' || e.source !== 'ad') continue;
      sum.gold += e.gold || 0;
      sum.xp += e.xp || 0;
      sum.pieces += e.pieces || 0;
      sum.gems += Object.values(e.gems || {}).reduce((a, v) => a + v, 0);
    }
    c.events.push(sum, ...all.filter((e) => !['adRaidTicket', 'adBoost'].includes(e.type) && !(e.type === 'reward' && e.source === 'ad')));
  },
  /* 캘린더 패스: 오늘 출석 (무료 보상, 패스가 있으면 패스 보상도) */
  'pass/checkin'(s, p, c) {
    const ps = s.pass;
    const d = passDay(ps, c.today);
    if (ps.att[d]) throw new ActionError('오늘은 이미 출석했어요.');
    ps.att[d] = 'a';
    const got = [passFree(d)];
    grantPassReward(s, c, passFree(d), `캘린더 패스 ${d}일째 출석`, `free|${d}`);
    if (ps.bought) { claimPaid(s, c, d); got.push(passPaid(d)); }
    const ms = claimMilestones(s, c);
    c.events.push({ type: 'passCheckin', day: d, free: passFree(d), paid: ps.bought ? passPaid(d) : null, ms });
  },
  /* 캘린더 패스 구매: 결제가 끝난 뒤 (또는 테스트 기간) 앱이 보낸다. 지난 출석의 패스 보상도 한꺼번에 */
  'pass/buy'(s, p, c) {
    const ps = s.pass;
    // 실제 결제: 같은 결제 토큰은 한 번만 (지급한 뒤 소비 처리 전에 앱이 꺼진 경우)
    const token = p.token ? hashString(String(p.token)).toString(36) : null;
    if (token && (ps.tokens || []).includes(token)) return;
    if (ps.bought) throw new ActionError('이번 시즌 패스를 이미 가지고 있어요.');
    ps.bought = true;
    ps.boughtAt = c.now;
    if (token) ps.tokens = [...(ps.tokens || []), token].slice(-20);
    s.stats.passBought = (s.stats.passBought || 0) + 1;
    grantPassReward(s, c, PASS_INSTANT.reward, '캘린더 패스 바로 받는 보상', 'instant');
    const days = Object.keys(ps.att).map(Number).filter((d) => ps.att[d] === 'a').sort((a, b) => a - b);
    for (const d of days) claimPaid(s, c, d);
    const ms = claimMilestones(s, c);
    pushLog(s, c.now, { kind: 'reward', text: `캘린더 패스 시즌 ${ps.season} 시작!${days.length ? ` 지난 출석 ${days.length}일 패스 보상 받음` : ''}` });
    c.events.push({ type: 'passBought', days: days.length, ms });
  },
  /* 결석-출석권으로 빠진 날 메우기 (그날 보상은 없고 개근만 이어진다) */
  'pass/fill'(s, p, c) {
    const ps = s.pass;
    const today = passDay(ps, c.today);
    const d = clampInt(p.day, 1, PASS.days);
    if (d >= today) throw new ActionError('지난 날만 메울 수 있어요.');
    if (ps.att[d]) throw new ActionError('이미 출석한 날이에요.');
    if (ps.tickets < 1) throw new ActionError('결석-출석권이 없어요. (패스 15일째 보상 · 레이드에서 가끔)');
    ps.tickets -= 1;
    ps.att[d] = 'f';
    pushLog(s, c.now, { kind: 'reward', text: `결석-출석권으로 ${d}일째를 메웠어요` });
    const ms = claimMilestones(s, c);
    c.events.push({ type: 'passFill', day: d, ms });
  },
  /* 홈: 골드로 뚫기 · 룬 / 보석 박기 · 비우기 */
  'socket/add'(s, p, c) {
    const it = findItem(s, p.id);
    if (!SOCKET_MAX[it.slot]) throw new ActionError('이 부위에는 홈을 뚫을 수 없어요.');
    const why = cantAddSocket(it);
    if (why) throw new ActionError(why);
    const cost = socketCost(it);
    spendGold(s, cost);
    it.sockets = [...socketsOf(it), null];
    s.stats.socketsMade = (s.stats.socketsMade || 0) + 1;
    pushLog(s, c.now, { kind: 'forge', text: `${it.name}에 홈 뚫기 (${it.sockets.length}홈, -${cost.toLocaleString('ko-KR')}G)` });
    c.events.push({ type: 'socket', action: 'add', id: it.id, count: it.sockets.length, gold: cost });
  },
  'socket/insert'(s, p, c) {
    const it = findItem(s, p.id);
    const so = socketsOf(it);
    const idx = so.indexOf(null);
    if (idx < 0) throw new ActionError(so.length ? '빈 홈이 없어요.' : '먼저 홈을 뚫어 주세요.');
    let put;
    if (p.kind === 'rune') {
      const r = RUNES[p.rune];
      if (!r) throw new ActionError('어떤 룬인지 골라 주세요.');
      if (!(s.runes[r.id] > 0)) throw new ActionError(`${r.name}이(가) 없어요.`);
      s.runes[r.id] -= 1;
      if (!s.runes[r.id]) delete s.runes[r.id];
      put = { t: 'rune', id: r.id };
    } else if (p.kind === 'gem') {
      const tier = clampInt(p.tier, 1, 3);
      if (!GEM_ORDER.includes(p.color)) throw new ActionError('어떤 보석인지 골라 주세요.');
      if (!(s.gemStones[p.color][tier - 1] > 0)) throw new ActionError(`${gemName(p.color, tier)}이(가) 없어요.`);
      s.gemStones[p.color][tier - 1] -= 1;
      put = { t: 'gem', color: p.color, tier };
    } else throw new ActionError('룬이나 보석을 골라 주세요.');
    const next = [...so];
    next[idx] = put;
    it.sockets = next;
    let rw = null;
    if (!next.includes(null)) {
      rw = matchRuneword(it);
      if (rw) {
        it.rw = rw.id;
        it.rwBase = it.name;
        it.name = `${rw.name} · ${it.name}`;
      }
    }
    pushLog(s, c.now, { kind: 'forge', text: rw ? `룬워드 「${rw.name}」 완성! (${it.rwBase})` : `${it.name}에 ${put.t === 'rune' ? RUNES[put.id].name : gemName(put.color, put.tier)} 박기` });
    c.events.push({ type: 'socket', action: 'insert', id: it.id, put, runeword: rw ? rw.id : null });
  },
  'socket/clear'(s, p, c) {
    const it = findItem(s, p.id);
    const so = socketsOf(it);
    if (!so.some(Boolean) && !it.rw) throw new ActionError('비울 것이 없어요.');
    const cost = socketClearCost(it);
    spendGold(s, cost);
    it.sockets = so.map(() => null);
    if (it.rw) {
      it.name = it.rwBase || it.name;
      delete it.rw;
      delete it.rwBase;
    }
    pushLog(s, c.now, { kind: 'forge', text: `${it.name}의 홈 비우기 (안의 룬 · 보석은 사라짐, -${cost.toLocaleString('ko-KR')}G)` });
    c.events.push({ type: 'socket', action: 'clear', id: it.id, gold: cost });
  },
  /* 룬 합성: 같은 룬 3개 + 골드 (N 이상은 보석도) → 다음 룬 */
  'rune/upgrade'(s, p, c) {
    const r = RUNES[p.rune];
    if (!r) throw new ActionError('어떤 룬인지 골라 주세요.');
    const to = nextRune(r.id);
    if (!to) throw new ActionError('가장 높은 룬이에요.');
    const cost = runeUpgradeCost(r.id);
    if ((s.runes[r.id] || 0) < cost.runes) throw new ActionError(`${r.name}이(가) ${cost.runes - (s.runes[r.id] || 0)}개 더 필요해요.`);
    if (cost.gem && s.gemStones[cost.gem.color][cost.gem.tier - 1] < 1) throw new ActionError(`${gemName(cost.gem.color, cost.gem.tier)}이(가) 1개 필요해요.`);
    spendGold(s, cost.gold);
    if (cost.gem) s.gemStones[cost.gem.color][cost.gem.tier - 1] -= 1;
    s.runes[r.id] -= cost.runes;
    if (!s.runes[r.id]) delete s.runes[r.id];
    s.runes[to] = (s.runes[to] || 0) + 1;
    pushLog(s, c.now, { kind: 'forge', text: `${r.name} ${cost.runes}개 → ${RUNES[to].name} (-${cost.gold.toLocaleString('ko-KR')}G)` });
    c.events.push({ type: 'runeUpgrade', from: r.id, to, gold: cost.gold });
  },
  /* 보석 만들기: 조각 10 → 보석, 보석 10 → 상급(실패 10%), 상급 100 → 완벽한(실패 20%) */
  'gem/craft'(s, p, c) {
    if (!GEM_ORDER.includes(p.color)) throw new ActionError('어떤 보석인지 골라 주세요.');
    const tier = clampInt(p.tier, 1, 3);
    const t = GEM_TIERS[tier - 1];
    const have = tier === 1 ? s.gems[p.color] || 0 : s.gemStones[p.color][tier - 2];
    const from = tier === 1 ? GEMS[p.color].label : gemName(p.color, tier - 1);
    if (have < t.need) throw new ActionError(`${from}이(가) ${t.need - have}개 더 필요해요.`);
    spendGold(s, t.gold);
    s.stats.gemCrafts = (s.stats.gemCrafts || 0) + 1;
    const rng = createRng(`${s.profile.seed}|gemcraft|${s.stats.gemCrafts}`);
    const ok = !(t.fail > 0 && rng.chance(t.fail));
    const used = ok ? t.need : t.lose;
    if (tier === 1) s.gems[p.color] -= used;
    else s.gemStones[p.color][tier - 2] -= used;
    if (ok) s.gemStones[p.color][tier - 1] += 1;
    const name = gemName(p.color, tier);
    pushLog(s, c.now, { kind: 'forge', text: ok ? `${name} 만들기 성공 (-${t.gold.toLocaleString('ko-KR')}G)` : `${name} 만들기 실패… ${from} ${used}개를 잃었어요.` });
    c.events.push({ type: 'gemCraft', color: p.color, tier, ok, lost: ok ? 0 : used, gold: t.gold });
  },
  /* 달력 꾸미기: 골드 · 보석 → 달력조각 (하루 한도), 조각으로 꾸미기 사기 · 쓰기 */
  'deco/exchange'(s, p, c) {
    const via = p.via;
    const ex = DECO_EXCHANGE[via];
    if (!ex) throw new ActionError('교환 방법을 골라 주세요.');
    const left = exchangeLeft(s, c.today, via);
    if (left <= 0) throw new ActionError('오늘 교환은 이미 했어요. (골드 · 보석 합쳐 하루 1번)');
    const n = Math.min(left, clampInt(p.n ?? 1, 1, ex.perDay));
    const one = exchangeCost(via);
    const cost = { gold: one.gold * n, gems: Object.fromEntries(Object.entries(one.gems).map(([g, v]) => [g, v * n])) };
    payCost(s, cost);
    s.daily.deco = { ...(s.daily.deco || {}), [via]: (s.daily.deco && s.daily.deco[via] || 0) + n };
    addPieces(s, n);
    const paid = via === 'gold' ? `${cost.gold.toLocaleString('ko-KR')}G` : `6색 보석 ${DECO_EXCHANGE.gems.each * n}개씩`;
    pushLog(s, c.now, { kind: 'deco', text: `달력조각 ${n}개 교환 (-${paid})` });
    c.events.push({ type: 'pieces', n, via, left: left - n });
  },
  'deco/buy'(s, p, c) {
    const it = decoItem(p.cat, p.id);
    if (!it) throw new ActionError('없는 꾸미기예요.');
    if (decoOwns(s, p.cat, p.id)) throw new ActionError('이미 가지고 있어요.');
    if (it.limited) throw new ActionError('캘린더 패스로만 받을 수 있어요.');
    if (s.deco.pieces < it.price) throw new ActionError(`달력조각이 부족해요. (${it.price - s.deco.pieces}개 더 필요)`);
    s.deco.pieces -= it.price;
    s.deco.owned.push(`${p.cat}:${p.id}`);
    s.deco.use[p.cat] = p.id;
    const cat = DECO_CATS.find((x) => x.key === p.cat);
    pushLog(s, c.now, { kind: 'deco', text: `${cat.label} 「${it.name}」 구매 (달력조각 -${it.price})` });
    c.events.push({ type: 'decoBought', cat: p.cat, id: p.id, name: it.name, label: cat.label });
  },
  'deco/use'(s, p) {
    if (!decoItem(p.cat, p.id)) throw new ActionError('없는 꾸미기예요.');
    if (!decoOwns(s, p.cat, p.id)) throw new ActionError('아직 사지 않은 꾸미기예요.');
    s.deco.use[p.cat] = p.id;
  },

  /** 단계마다 보상은 1개: 이미 있으면 이름만 바꾼다 */
  'reward/set'(s, p, c) {
    const tier = myRewardTier(p.tier);
    if (!tier) throw new ActionError('보상 단계를 골라 주세요.');
    const title = cleanTitle(p.title);
    const r = s.rewards.find((x) => x.tier === tier.key);
    if (r) r.title = title;
    else s.rewards.push({ id: newId('r_'), tier: tier.key, title, createdAt: c.now });
  },
  'reward/update'(s, p) {
    const r = findReward(s, p.id);
    if ('title' in (p.patch || {})) r.title = cleanTitle(p.patch.title);
  },
  'reward/delete'(s, p) {
    findReward(s, p.id);
    s.rewards = s.rewards.filter((r) => r.id !== p.id);
  },
  /** 나만의 보상 쓰기: 하루에 한 번 (세 단계 통틀어), 확률로 그 단계 보물 상자 */
  'reward/buy'(s, p, c) {
    const r = findReward(s, p.id);
    const tier = myRewardTier(r.tier);
    if (!tier) throw new ActionError('보상 단계가 없는 보상이에요.');
    if (s.daily.myReward) throw new ActionError('나만의 보상은 하루에 한 번만 받을 수 있어요.');
    spendGold(s, tier.cost);
    s.daily.myReward = tier.key;
    s.stats.rewardsBought += 1;
    const rng = createRng(`${s.profile.seed}|myreward|${c.today}`);
    let item = null;
    if (rng.chance(tier.chance)) {
      const rarity = rollRarity(rng, s.pity, tier.weights);
      item = generateItem(rng, { level: fieldItemLevel(s), rarity, source: 'reward', now: c.now, weaponPref: classWeapon(s.job.path) });
    }
    pushLog(s, c.now, { kind: 'reward', text: `나만의 보상(${tier.label}): ${r.title} (-${tier.cost}G)${item ? ` · ${tier.chest}` : ''}` });
    c.events.push({ type: 'customReward', title: r.title, cost: tier.cost, tier: tier.key, chest: Boolean(item) });
    if (item) grant(s, c, { item, source: 'reward', key: tier.key, title: tier.chest });
  },

  /* 작업표시줄(필드) 전투 결과 보고: 사냥터 단계 진행 · 처치 경험치 · 동전 · 장비 드랍 · 단계 보스 */
  'battle/report'(s, p, c) {
    // 안드로이드 필드는 앱이 꺼져 있는 동안(라이브 배경화면) 모아 두었다가 한 번에 보낸다 → 넉넉한 상한
    const faints = clampInt(p.faints, 0, 500);
    // 요일 던전에서 잡은 수: 던전 탭이 이번 사냥 기록(몇 분에 몇 마리)으로 보여 준다
    const dgKills = clampInt(p.dgKills, 0, 20000);
    const d = s.dungeon;
    if (dgKills && d.activeSince) {
      d.kills = (d.kills || 0) + dgKills;
      const m = Math.max(0, Math.min(DAY_DUNGEON.dailySec / 60, Math.floor((c.now - d.activeSince) / 60000)));
      const arr = Array.isArray(d.killMin) ? d.killMin : [];
      while (arr.length <= m) arr.push(0);
      arr[m] += dgKills;
      d.killMin = arr;
    }
    s.stats.slimesDefeated += dgKills;
    s.stats.faints += faints;

    // 사냥터 진행(처치 수 · 경험치 · 골드 · 드롭)은 엔진이 시간으로 계산한다 (accrueField, 화면과 상관없이 24시간).
    // 용사가 화면에 보이며 사냥한 동안(visSec)은 실제로 잡은 수가 계산값보다 많으면 그 차이만큼 더 준다 → 보이는 동안은 둘 중 큰 값.
    const f = s.field;
    const fieldKills = clampInt(p.fieldKills, 0, 200000);
    const visSec = clampInt(p.visSec, 0, 86400);
    if (fieldKills && visSec && Number(p.stage) === f.stage) {
      const kpm = killsPerMinuteByDamage(heroStats(s), fieldStage(f.stage).monsters).byDamage;
      const extra = Math.floor(fieldKills - kpm * (visSec / 60));
      if (extra > 0) {
        const boosted = c.now < (s.adx.boostUntil || 0);
        const acc = { kills: 0, coins: 0, loot: [], sold: 0, xpMul: boosted ? 1 + AD_EXTRA.boost.xp * adExtraScale(s.hero.level) : 1, dropMul: boosted ? 1 + AD_EXTRA.boost.drop * adExtraScale(s.hero.level) : 1 };
        creditFieldKills(s, c, extra, acc);
        fieldLootEvent(s, c, acc);
      }
    }
    if (Number(p.boss) === f.stage && f.kills >= fieldStage(f.stage).target && !fieldBossLocked(s)) clearFieldStage(s, c);
  },


  /* 파티 · 길드 · 친구: 실제 플레이어는 서버 연결 뒤에 연다 (SOCIAL_OPEN) */
  'party/invite'(s, p, c) {
    if (!socialGate.open) throw new ActionError(SOCIAL_SOON);
    const pl = findPlayer(p.id);
    if (!pl) throw new ActionError('플레이어를 찾을 수 없어요.');
    if (s.social.party.includes(pl.id)) throw new ActionError('이미 파티에 있어요.');
    if (s.social.party.length >= RAID.partyMax - 1) throw new ActionError(`파티는 나를 포함해 ${RAID.partyMax}명까지예요.`);
    s.social.party.push(pl.id);
    c.events.push({ type: 'party', action: 'join', id: pl.id, name: pl.name });
  },
  'party/kick'(s, p, c) {
    if (!s.social.party.includes(p.id)) throw new ActionError('파티원이 아니에요.');
    s.social.party = s.social.party.filter((id) => id !== p.id);
    const pl = findPlayer(p.id);
    c.events.push({ type: 'party', action: 'leave', id: p.id, name: pl ? pl.name : '' });
  },
  'party/disband'(s, p, c) {
    if (!s.social.party.length) throw new ActionError('파티가 없어요.');
    s.social.party = [];
    c.events.push({ type: 'party', action: 'disband' });
  },
  'guild/join'(s, p, c) {
    if (!socialGate.open) throw new ActionError(SOCIAL_SOON);
    const g = guildById(p.id);
    if (!g) throw new ActionError('길드를 찾을 수 없어요.');
    if (s.social.guild === g.id) throw new ActionError('이미 가입한 길드예요.');
    s.social.guild = g.id;
    pushLog(s, c.now, { kind: 'guild', text: `${g.name} 길드에 가입했어요` });
    c.events.push({ type: 'guild', action: 'join', id: g.id, name: g.name });
  },
  'guild/leave'(s, p, c) {
    const g = guildById(s.social.guild);
    if (!g) throw new ActionError('가입한 길드가 없어요.');
    s.social.guild = null;
    c.events.push({ type: 'guild', action: 'leave', id: g.id, name: g.name });
  },

  /* 소셜: 친구 · 공용 스케쥴 (길드 · 파티 · 친구) */
  'friend/add'(s, p, c) {
    if (!socialGate.open) throw new ActionError(SOCIAL_SOON);
    const pl = findPlayer(p.id);
    if (!pl) throw new ActionError('플레이어를 찾을 수 없어요.');
    if (s.social.friends.includes(pl.id)) throw new ActionError('이미 친구예요.');
    if (s.social.friends.length >= FRIEND_MAX) throw new ActionError(`친구는 ${FRIEND_MAX}명까지예요.`);
    s.social.friends.push(pl.id);
    c.events.push({ type: 'friend', action: 'add', id: pl.id, name: pl.name });
  },
  'friend/remove'(s, p, c) {
    if (!s.social.friends.includes(p.id)) throw new ActionError('친구가 아니에요.');
    s.social.friends = s.social.friends.filter((id) => id !== p.id);
    const pl = findPlayer(p.id);
    c.events.push({ type: 'friend', action: 'remove', id: p.id, name: pl ? pl.name : '' });
  },
  /** 라이브 서버에서 받은 길드 · 파티 · 친구 (서버가 기준, 저장에는 레이드 · 필드 보스용 카드만) */
  'social/sync'(s, p) {
    const party = (Array.isArray(p.party) ? p.party : []).filter(isLiveId).slice(0, RAID.partyMax - 1);
    const friends = [...new Set((Array.isArray(p.friends) ? p.friends : []).filter(isLiveId))].slice(0, FRIEND_MAX);
    const cards = {};
    for (const id of [...party, ...friends]) { const c = cleanCard(id, p.cards && p.cards[id]); if (c) cards[id] = c; }
    s.social.party = party;
    s.social.friends = friends;
    s.social.guild = isLiveId(p.guild) ? p.guild : null;
    s.social.guildName = s.social.guild ? String(p.guildName || '').slice(0, 16) : '';
    s.social.cards = cards;
  },
  /** 공용 스케쥴에 직접 일정 쓰기 */
  'shared/add'(s, p, c) {
    const circle = cleanCircle(s, p.circle);
    roomForShared(s);
    const e = { id: newId('sh_'), circle, guild: circle === 'guild' ? s.social.guild : null, taskId: null, ...sharedFields(p), createdAt: c.now, updatedAt: c.now };
    s.social.shared.push(e);
    c.events.push({ type: 'saved', what: 'shared', id: e.id });
  },
  'shared/update'(s, p, c) {
    const e = findShared(s, p.id);
    if (e.taskId) throw new ActionError('내 일정에서 공유한 일정은 원래 일정에서 고쳐요.');
    Object.assign(e, sharedFields({ ...e, ...(p.patch || {}) }), { updatedAt: c.now });
    c.events.push({ type: 'saved', what: 'shared', id: e.id });
  },
  /** 내리기 (내 일정에서 공유한 것은 공유 취소, 원래 일정은 그대로) */
  'shared/delete'(s, p) {
    findShared(s, p.id);
    s.social.shared = s.social.shared.filter((e) => e.id !== p.id);
  },
  /** 내 일정을 공용 스케쥴에 공유: 원래 일정을 고치면 같이 바뀌고, 지우면 같이 내려간다 */
  'shared/share'(s, p, c) {
    const t = findTask(s, p.taskId);
    const circle = cleanCircle(s, p.circle);
    if (linkedShare(s, t.id, circle)) throw new ActionError(`이미 ${circleLabel(circle)} 공용 스케쥴에 공유한 일정이에요.`);
    roomForShared(s);
    s.social.shared.push(shareOf(s, t, circle, c.now));
    c.events.push({ type: 'shared', action: 'share', circle, title: t.title });
  },

  /* 요일 던전: 들어가 있는 동안(하루 최대 1시간) 용사가 자동으로 사냥해 보석을 모은다 */
  'dungeon/enter'(s, p, c) {
    const d = s.dungeon;
    if (d.activeSince) throw new ActionError('이미 던전에서 사냥 중이에요.');
    if (d.usedSec >= DAY_DUNGEON.dailySec) throw new ActionError('오늘 입장 시간을 모두 썼어요. 내일 다시 열려요.');
    d.activeSince = c.now;
    d.kills = 0;
    d.killMin = [];
    const dg = dayDungeonFor(d.day);
    c.events.push({ type: 'dungeon', action: 'enter', name: dg.name });
  },
  'dungeon/leave'(s, p, c) {
    if (!s.dungeon.activeSince) throw new ActionError('던전에 들어가 있지 않아요.');
    settleDungeon(s, c, c.now);
  },

  /* 필드 보스: 21:00~21:05, 들어가면 끝날 때까지 자동으로 싸운다(앱을 닫아도) */
  'fieldBoss/enter'(s, p, c) {
    const w = fieldBossWindow(c.now);
    if (w.phase === 'before') throw new ActionError('필드 보스는 오후 9시에 나타나요.');
    if (w.phase === 'closed') throw new ActionError('오늘 필드 보스는 끝났어요. 내일 오후 9시에 다시 나타나요.');
    if (s.fieldBoss.day === w.day && s.fieldBoss.enteredAt) throw new ActionError('오늘은 이미 입장했어요.');
    const enteredSec = Math.min(FIELD_BOSS.durationSec, w.sec + FIELD_BOSS.travelSec);
    const st = heroStats(s);
    // 입장할 때의 전투력 · 스킬 묶음(공격 속도 · 자동 시전)으로 끝까지 싸운다
    s.fieldBoss = {
      day: w.day, enteredAt: c.now, enteredSec, cp: combatPower(s), skillMult: jobSkill(s.job.path).mult,
      bossBonus: st.bossBonus, kit: st.kit, party: [...s.social.party], result: null,
    };
    s.stats.fieldBossRuns += 1;
    c.events.push({ type: 'fieldBoss', action: 'enter', sec: w.sec });
  },
  'fieldBoss/finish'(s, p, c) {
    if (!s.fieldBoss.enteredAt || s.fieldBoss.result) throw new ActionError('정산할 필드 보스 전투가 없어요.');
    settleFieldBoss(s, c, p);
  },

  /* 레이드: 전투력 단계 이하의 보스만 도전, 토벌에 성공할 때만 입장권 1개를 쓴다 */
  'raid/start'(s, p, c) {
    const tier = clampInt(p.tier, 1, 10);
    const cp = combatPower(s);
    const band = powerBand(cp);
    if (tier > band) throw new ActionError(`전투력 ${band}단계예요. ${tier}단계 레이드는 전투력을 더 올려야 열려요.`);
    if (s.raid.tickets < 1) throw new ActionError('레이드 입장권이 없어요. 매일 1개씩 채워져요.');
    // 레이드 장소까지 걸어간 뒤(travelSec) 60초 전투가 시작된다
    const st = heroStats(s);
    s.raid.session = {
      tier, startedAt: c.now, fightAt: c.now + RAID.travelSec * 1000, cp, skillMult: jobSkill(s.job.path).mult,
      vit: { hp: st.maxHp, def: st.def, dodge: st.dodge || 0, regen: st.regen || 0, leech: st.leech || 0 },
      bossBonus: st.bossBonus, kit: st.kit, party: [...s.social.party],
    };
    c.events.push({ type: 'raid', action: 'start', tier });
  },
  'raid/finish'(s, p, c) {
    const ses = s.raid.session;
    if (!ses) throw new ActionError('진행 중인 레이드가 없어요.');
    s.raid.session = null;
    const boss = raidBoss(ses.tier);
    if (p.giveUp) {
      c.events.push({ type: 'raidResult', win: false, giveUp: true, tier: ses.tier, boss: boss.name });
      return;
    }
    const reportSec = Math.max(0, (c.now - (ses.fightAt || ses.startedAt)) / 1000);
    const members = raidMembers(s, ses);
    const res = simulateRaid(boss, members, { seed: `${s.profile.seed}|raid|${ses.startedAt}`, reportSec, taps: p.taps, skills: p.skills });
    if (!res.win) {
      c.events.push({ type: 'raidResult', win: false, tier: ses.tier, boss: boss.name, hp: boss.hp, total: res.total, damage: res.damage, sec: res.sec, fall: res.fall });
      return;
    }
    s.raid.tickets -= 1;
    s.raid.clears += 1;
    s.stats.raidClears += 1;
    s.stats.raidBest = Math.max(s.stats.raidBest, ses.tier);
    const chest = grantRaidChest(s, c, ses.tier);
    s.adx.chest = { kind: 'raid', tier: ses.tier, day: c.today, label: `레이드 ${ses.tier}단계 보물 상자` };
    if (createRng(`${s.profile.seed}|passtk|${s.raid.clears}`).chance(PASS.raidTicketChance)) {
      s.pass.tickets += 1;
      pushLog(s, c.now, { kind: 'raid', text: '레이드에서 결석-출석권을 얻었어요!' });
      c.events.push({ type: 'passTicket', from: 'raid' });
    }
    pushLog(s, c.now, { kind: 'raid', text: `레이드 ${ses.tier}단계 「${boss.name}」 토벌!` });
    c.events.push({ type: 'raidResult', win: true, tier: ses.tier, boss: boss.name, hp: boss.hp, total: res.total, damage: res.damage, sec: res.sec, chest });
  },



  /* 경매장 (실서버 거래소): 서버에서 먼저 사고 · 올리고 · 취소한 뒤, 그 결과를 저장에 반영한다 */
  /** 서버에서 산 매물을 받는다 (payload.listing = market_buy 결과) */
  'auction/buy'(s, p, c) {
    const l = p.listing;
    if (!l || !l.ok || (l.kind !== 'item' && l.kind !== 'gem')) throw new ActionError('매물을 찾을 수 없어요.');
    const price = Math.max(0, Math.floor(Number(l.price) || 0));
    spendGold(s, price);
    s.stats.auctionBought += 1;
    let item = null;
    let gem = null;
    let qty = 0;
    if (l.kind === 'gem') {
      if (!GEMS[l.gem]) throw new ActionError('보석을 알 수 없어요.');
      gem = l.gem;
      qty = Math.max(1, Math.floor(Number(l.qty) || 1));
      s.gems[gem] = (s.gems[gem] || 0) + qty;
    } else {
      item = { ...structuredClone(l.item), id: newId('it_'), createdAt: c.now, source: 'auction', locked: false };
      delete item.potNext;
      if (!SLOTS[item.slot] || !RARITIES[item.rarity]) throw new ActionError('장비 정보가 이상해요.');
      if (s.inventory.length < INVENTORY_CAP) s.inventory.push(item);
      else mail(s, { kind: 'item', item, text: `${item.name} 구매 (가방이 가득 차서 정산함으로)`, at: c.now });
    }
    const name = l.kind === 'gem' ? `${GEMS[gem].label} ${qty}개` : item.name;
    pushLog(s, c.now, { kind: 'auction', text: `경매장 구매: ${name} (-${price}G)`, rarity: item ? item.rarity : undefined });
    c.events.push({ type: 'auctionBuy', id: l.id, name, price, item, gem, qty, seller: l.seller_name || '' });
  },
  'auction/list'(s, p, c) {
    if (s.auction.listings.length >= AUCTION.maxListings) throw new ActionError(`경매장에는 ${AUCTION.maxListings}개까지 올릴 수 있어요.`);
    const price = Math.floor(Number(p.price));
    if (!Number.isFinite(price) || price < 1 || price > AUCTION.maxPrice) throw new ActionError('가격은 1~9,999,999G 사이로 정해 주세요.');
    const hours = AUCTION.hours.includes(Number(p.hours)) ? Number(p.hours) : 24;
    const fee = Math.max(AUCTION.minFee, Math.round(price * AUCTION.feeRate));
    let listing;
    if (p.itemId) {
      const it = findItem(s, p.itemId);
      if (it.locked) throw new ActionError('잠긴 장비는 올릴 수 없어요.');
      if (s.hero.equipment[it.slot] === it.id) throw new ActionError('장착 중인 장비는 올릴 수 없어요.');
      if (it.potNext) throw new ActionError('검은 큐브 결과를 먼저 골라 주세요.');
      listing = { kind: 'item', item: it };
    } else if (GEMS[p.gem]) {
      const qty = Math.floor(Number(p.qty));
      if (!(qty >= 1) || qty > (s.gems[p.gem] || 0)) throw new ActionError('보석 개수를 확인해 주세요.');
      listing = { kind: 'gem', gem: p.gem, qty };
    } else {
      throw new ActionError('올릴 물건을 골라 주세요.');
    }
    spendGold(s, fee);
    if (listing.kind === 'item') s.inventory = s.inventory.filter((x) => x.id !== listing.item.id);
    else s.gems[listing.gem] -= listing.qty;
    const id = newId('al_');
    const value = listingValue(listing, c.today);
    const expiresAt = c.now + hours * 3600 * 1000;
    // 서버에 올라가면 serverId 가 붙는다 (auction/linked). 팔렸는지는 서버가 알려 준다 (auction/sold)
    s.auction.listings.push({ id, ...listing, price, fee, hours, value, createdAt: c.now, expiresAt, sellAt: null, serverId: null });
    c.events.push({ type: 'auctionListed', id, name: listingName(listing), price, fee });
  },
  'auction/cancel'(s, p, c) {
    const l = s.auction.listings.find((x) => x.id === p.id);
    if (!l) throw new ActionError('등록한 매물을 찾을 수 없어요.');
    s.auction.listings = s.auction.listings.filter((x) => x.id !== l.id);
    if (p.refundFee) s.hero.gold += l.fee || 0; // 서버에 올리지 못함: 등록비도 돌려준다
    if (p.expired) mail(s, { kind: l.kind, item: l.item, gem: l.gem, qty: l.qty, text: `${listingName(l)} 기간 만료`, at: c.now });
    else if (l.kind === 'gem') s.gems[l.gem] = (s.gems[l.gem] || 0) + l.qty;
    else if (s.inventory.length < INVENTORY_CAP) s.inventory.push(l.item);
    else mail(s, { kind: 'item', item: l.item, text: `${l.item.name} 등록 취소`, at: c.now });
    c.events.push({ type: p.expired ? 'auctionExpired' : 'auctionCancel', id: l.id, name: listingName(l), refund: Boolean(p.refundFee) });
  },
  /** 서버에 올라간 매물 번호를 붙인다 */
  'auction/linked'(s, p) {
    const l = s.auction.listings.find((x) => x.id === p.id);
    if (!l) throw new ActionError('등록한 매물을 찾을 수 없어요.');
    l.serverId = String(p.serverId || '');
  },
  /** 서버에서 다른 용사가 산 내 매물 → 수수료를 뺀 골드를 정산함으로 (payload.sales = market_claim 결과) */
  'auction/sold'(s, p, c) {
    for (const sale of Array.isArray(p.sales) ? p.sales : []) {
      const l = s.auction.listings.find((x) => x.serverId && x.serverId === sale.id);
      const price = Math.max(0, Math.floor(Number(sale.price) || 0));
      const net = price - Math.round(price * AUCTION.commission);
      const name = l ? listingName(l) : String(sale.name || '매물');
      const buyer = String(sale.buyer_name || '다른 용사');
      if (l) s.auction.listings = s.auction.listings.filter((x) => x.id !== l.id);
      mail(s, { kind: 'gold', amount: net, text: `${name} 판매 · ${buyer}님 구매`, at: c.now });
      s.stats.auctionSold += 1;
      pushLog(s, c.now, { kind: 'auction', text: `경매장 판매: ${name} (+${net}G, 정산함)` });
      c.events.push({ type: 'auctionSold', id: l ? l.id : sale.id, name, price, net, buyer });
    }
  },
  'auction/claim'(s, p, c) {
    const targets = p.id ? s.auction.mailbox.filter((m) => m.id === p.id) : [...s.auction.mailbox];
    if (!targets.length) throw new ActionError('받을 것이 없어요.');
    const got = { gold: 0, items: 0, gems: 0, left: 0 };
    for (const m of targets) {
      if (m.kind === 'item' && s.inventory.length >= INVENTORY_CAP) { got.left += 1; continue; }
      if (m.kind === 'gold') { s.hero.gold += m.amount; s.stats.goldEarned += m.amount; got.gold += m.amount; }
      else if (m.kind === 'item') { s.inventory.push(m.item); got.items += 1; }
      else if (m.kind === 'gem') { s.gems[m.gem] = (s.gems[m.gem] || 0) + m.qty; got.gems += m.qty; }
      s.auction.mailbox = s.auction.mailbox.filter((x) => x.id !== m.id);
    }
    c.events.push({ type: 'auctionClaim', ...got });
  },


  /* 장비 성장: 강화 · 돌파 · 각성 · 잠재능력(큐브) */
  'item/enhance'(s, p, c) {
    const it = findItem(s, p.id);
    const e = enhOf(it);
    const cap = enhanceCap(it);
    if (e.lv >= cap) throw new ActionError(e.breaks < ENHANCE.maxBreaks ? `+${cap}이 지금 최대예요. 돌파하면 더 강화할 수 있어요.` : '최대 강화 단계예요.');
    const rate = enhanceRate(it);
    payGrowth(s, it, enhanceCost(it));
    const rng = forgeRng(s, it, 'enh');
    let result;
    if (rng.next() < rate) {
      e.lv += 1;
      e.fails = 0;
      result = 'success';
    } else {
      e.fails += 1;
      if (e.lv >= ENHANCE.dropFrom && rng.chance(ENHANCE.dropChance)) {
        e.lv -= 1;
        result = 'drop';
      } else result = 'fail';
    }
    it.enh = e;
    if (result === 'success' && e.lv >= 10) pushLog(s, c.now, { kind: 'forge', text: `${it.name} +${e.lv} 강화 성공!`, rarity: it.rarity });
    c.events.push({ type: 'forge', action: 'enhance', result, id: it.id, lv: e.lv, rate, fails: e.fails });
  },
  'item/breakthrough'(s, p, c) {
    const it = findItem(s, p.id);
    const e = enhOf(it);
    if (e.breaks >= ENHANCE.maxBreaks) throw new ActionError(`돌파는 ${ENHANCE.maxBreaks}번까지예요.`);
    if (e.lv < enhanceCap(it)) throw new ActionError(`+${enhanceCap(it)}까지 강화해야 돌파할 수 있어요.`);
    const mat = findItem(s, p.materialId);
    const equipped = new Set(Object.values(s.hero.equipment).filter(Boolean));
    if (!canBeMaterial(it, mat, equipped)) throw new ActionError('재료는 같은 부위, 같거나 높은 등급의 다른 장비여야 해요 (장착·잠금 제외).');
    payGrowth(s, it, breakCost(it));
    s.inventory = s.inventory.filter((x) => x.id !== mat.id);
    e.breaks += 1;
    it.enh = e;
    pushLog(s, c.now, { kind: 'forge', text: `${it.name} ${e.breaks}차 돌파! (최대 +${enhanceCap(it)})`, rarity: it.rarity });
    c.events.push({ type: 'forge', action: 'breakthrough', result: 'success', id: it.id, breaks: e.breaks, cap: enhanceCap(it), material: mat.name });
  },
  'item/awaken'(s, p, c) {
    const it = findItem(s, p.id);
    if (!canAwakenRarity(it)) throw new ActionError('영웅·전설 장비만 각성할 수 있어요.');
    const e = enhOf(it);
    if (e.awaken >= AWAKEN_MAX) throw new ActionError('이미 최대 각성이에요.');
    if (e.breaks < e.awaken + 1) throw new ActionError(`${e.awaken + 1}단계 각성은 돌파 ${e.awaken + 1}회가 필요해요.`);
    payGrowth(s, it, awakenCost(it));
    e.awaken += 1;
    it.enh = e;
    // 2단계 각성: 잠재능력 4번째 줄이 열린다
    if (it.pot && it.pot.lines.length < potLineCount(it)) {
      const extra = rollPotLines(forgeRng(s, it, 'awk'), it, it.pot.grade);
      it.pot.lines.push(extra[extra.length - 1]);
    }
    pushLog(s, c.now, { kind: 'forge', text: `${it.name} ${e.awaken}단계 각성!`, rarity: it.rarity });
    c.events.push({ type: 'forge', action: 'awaken', result: 'success', id: it.id, awaken: e.awaken });
  },
  'item/potential'(s, p, c) {
    const it = findItem(s, p.id);
    if (it.pot) throw new ActionError('이미 잠재능력이 열려 있어요. 큐브로 다시 설정할 수 있어요.');
    payCost(s, potUnlockCost(it));
    const rng = forgeRng(s, it, 'pot');
    const grade = rollUnlockGrade(rng, it);
    it.pot = { grade, lines: rollPotLines(rng, it, grade) };
    c.events.push({ type: 'forge', action: 'potential', result: 'success', id: it.id, grade });
  },
  'item/cube'(s, p, c) {
    const it = findItem(s, p.id);
    if (!it.pot) throw new ActionError('먼저 잠재능력을 열어 주세요.');
    if (it.potNext) throw new ActionError('검은 큐브 결과를 먼저 골라 주세요.');
    const kind = CUBES[p.kind] ? p.kind : 'red';
    payCost(s, cubeCost(it, kind));
    const next = rollCube(forgeRng(s, it, `cube-${kind}`), it, kind);
    const up = POT_GRADES[next.grade].rank > POT_GRADES[it.pot.grade].rank;
    const before = structuredClone(it.pot);
    if (CUBES[kind].choose) it.potNext = next;
    else it.pot = next;
    if (up) pushLog(s, c.now, { kind: 'forge', text: `${it.name} 잠재능력 ${POT_GRADES[next.grade].label} 등급 상승!`, rarity: it.rarity });
    c.events.push({ type: 'forge', action: 'cube', kind, result: up ? 'up' : 'success', id: it.id, grade: next.grade, before, after: next, pending: CUBES[kind].choose });
  },
  'item/cubeChoose'(s, p, c) {
    const it = findItem(s, p.id);
    if (!it.potNext) throw new ActionError('고를 큐브 결과가 없어요.');
    const keepAfter = p.keep === 'after';
    if (keepAfter) it.pot = it.potNext;
    delete it.potNext;
    c.events.push({ type: 'forge', action: 'choose', result: 'success', id: it.id, keep: keepAfter ? 'after' : 'before' });
  },

  /* 직업: 전직(레벨 10/30/60 + 골드·보석), 초기화 */
  'job/advance'(s, p, c) {
    const job = JOBS[p.id];
    if (!job) throw new ActionError('직업을 찾을 수 없어요.');
    const path = s.job.path;
    const cur = currentJob(path);
    if (job.tier !== path.length + 1 || (cur ? job.parent !== cur.id : job.parent !== null)) throw new ActionError('지금 고를 수 없는 직업이에요.');
    const need = JOB_LEVELS[job.tier - 1];
    if (s.hero.level < need) throw new ActionError(`레벨 ${need}부터 ${job.tier}차 전직을 할 수 있어요.`);
    const cost = jobCost(job);
    if (s.hero.gold < cost.gold) throw new ActionError(`골드가 부족해요. (${cost.gold - s.hero.gold}G 더 필요)`);
    for (const [g, n] of Object.entries(cost.gems)) {
      if ((s.gems[g] || 0) < n) throw new ActionError(`${GEMS[g].label}이(가) ${n - (s.gems[g] || 0)}개 더 필요해요.`);
    }
    s.hero.gold -= cost.gold;
    for (const [g, n] of Object.entries(cost.gems)) s.gems[g] -= n;
    s.job.path = [...path, job.id];
    s.job.at = c.now;
    let item = null;
    if (!s.job.weapons.includes(job.id)) {
      // 전직 기념 직업 무기 (1차 희귀 · 2 · 3차 영웅, 직업마다 한 번). 들고 있던 무기가 계열과 다르면 바꿔 든다
      const rng = createRng(`${s.profile.seed}|job|${job.id}`);
      item = jobWeaponItem(rng, job.id, s.hero.level, { now: c.now });
      s.job.weapons.push(job.id);
      addItem(s, c, item);
      const held = s.inventory.find((it) => it.id === s.hero.equipment.weapon);
      if (s.inventory.some((it) => it.id === item.id) && (!held || weaponTypeOf(held) !== job.weapon)) s.hero.equipment.weapon = item.id;
    }
    pushLog(s, c.now, { kind: 'job', text: `${job.tier}차 전직: ${job.name}` });
    c.events.push({ type: 'jobAdvance', id: job.id, name: job.name, tier: job.tier, item, skill: job.skill });
  },
  'job/reset'(s, p, c) {
    const tier = s.job.path.length;
    if (!tier) throw new ActionError('아직 전직하지 않았어요.');
    spendGold(s, JOB_RESET_GOLD * tier);
    s.job.path = [];
    s.job.at = c.now;
    pushLog(s, c.now, { kind: 'job', text: '직업 초기화 (초보자)' });
    c.events.push({ type: 'jobReset', gold: JOB_RESET_GOLD * tier });
  },

  /* 프로필·설정 */
  /** 테스트 기간 지급: 골드 · 보석 · 달력조각 · 레이드 입장권을 가득, 레벨은 만렙 */
  'test/grant'(s, p, c) {
    if (!TEST_PERIOD) throw new ActionError('테스트 기간이 아니에요.');
    const maxHp = heroStats(s).maxHp;
    if (s.hero.level < TEST_GRANT.level) {
      s.hero.level = TEST_GRANT.level;
      s.hero.xp = 0;
    }
    s.hero.maxLevelReached = Math.max(s.hero.maxLevelReached || 1, s.hero.level);
    s.hero.gold = Math.max(s.hero.gold, TEST_GRANT.gold);
    for (const g of GEM_ORDER) s.gems[g] = Math.max(s.gems[g] || 0, TEST_GRANT.gems);
    s.deco.pieces = Math.max(s.deco.pieces || 0, TEST_GRANT.pieces);
    s.raid.tickets = Math.max(s.raid.tickets, TEST_GRANT.raidTickets);
    c.events.push({ type: 'testGrant' });
    if (heroStats(s).maxHp > maxHp) c.events.push({ type: 'potion' });
  },
  /** 정식 출시 초기화 안내를 봤다 */
  'launch/seen'(s) {
    delete s.meta.launchNotice;
  },
  /** 처음 입장 튜토리얼을 봤다 (done: false 면 다시 보이게) */
  'tutorial/done'(s, p) {
    s.profile.tutorialDone = !(p && p.done === false);
    if (!s.profile.tutorialDone) s.profile.tips = [];
  },
  /** 탭을 처음 열 때 나오는 짧은 설명을 봤다 */
  'tutorial/tip'(s, p) {
    const seen = Array.isArray(s.profile.tips) ? s.profile.tips : [];
    const k = String((p && p.k) || '').slice(0, 20);
    if (k && !seen.includes(k)) s.profile.tips = [...seen, k].slice(-30);
  },
  'hero/rename'(s, p) {
    const name = String(p.name || '').trim().slice(0, 12);
    if (!name) throw new ActionError('이름을 입력해 주세요.');
    s.profile.name = name;
  },
  'settings/update'(s, p) {
    for (const [k, v] of Object.entries(p.patch || {})) {
      if (!(k in DEFAULT_SETTINGS)) continue;
      s.settings[k] = cleanSetting(k, v);
    }
  },
  'system/tick'() {
    // 날짜 변경 · 방치 사냥 정산은 applyAction 앞단(rollover)에서 수행
  },
  'data/replace'(s, p, c) {
    const next = migrate(p.state, c.now);
    for (const k of Object.keys(s)) delete s[k];
    Object.assign(s, next);
    c.events.push({ type: 'replaced' });
  },
  'data/reset'(s, p, c) {
    const keepSettings = s.settings;
    const keepAdmin = p && p.keepAdmin === false ? null : (s.admin || null);
    const keepPass = s.pass && s.pass.bought ? s.pass : null; // 돈을 내고 연 패스는 초기화해도 남는다 (받은 기록도 그대로)
    const next = createInitialState(c.now);
    next.settings = { ...keepSettings };
    next.admin = keepAdmin;
    if (keepPass) next.pass = keepPass;
    for (const k of Object.keys(s)) delete s[k];
    Object.assign(s, next);
    c.events.push({ type: 'replaced' });
  },

  /* 관리자(테스트) 모드: 설정에서 관리자 키를 넣으면 켜지고, 관리자 편집기에서 무엇이든 정할 수 있다.
     정한 값은 보상 · 비용 · 조건 없이 그대로 들어간다 (레벨 보상 · 전직 비용 · 강화 확률 등을 건너뜀) */
  'admin/unlock'(s, p, c) {
    if (!adminGate.enabled) throw new ActionError('관리자 모드는 쓸 수 없어요.');
    if (adminKeyId(p.key) !== ADMIN_KEY_ID) throw new ActionError('관리자 키가 맞지 않아요.');
    const was = isAdmin(s);
    s.admin = { on: true, since: was ? s.admin.since : c.now, key: ADMIN_KEY_ID };
    if (!was) pushLog(s, c.now, { kind: 'admin', text: '관리자 모드를 켰어요' });
    c.events.push({ type: 'admin', on: true, first: !was });
  },
  'admin/lock'(s, p, c) {
    if (!isAdmin(s)) throw new ActionError('관리자 모드가 이미 꺼져 있어요.');
    s.admin = null;
    pushLog(s, c.now, { kind: 'admin', text: '관리자 모드를 껐어요' });
    c.events.push({ type: 'admin', on: false });
  },
  /** 이름 · 레벨 · 경험치 · 골드. 레벨을 정하면 그 레벨까지 자연스럽게 올라온 것으로 본다(이후 레벨 업 보상은 새 레벨부터) */
  'admin/hero'(s, p, c) {
    needAdmin(s);
    const maxHp = heroStats(s).maxHp;
    if ('name' in p) {
      const name = String(p.name ?? '').trim().slice(0, 12);
      if (!name) throw new ActionError('이름을 입력해 주세요.');
      s.profile.name = name;
    }
    if ('level' in p) {
      const lv = clampInt(p.level, 1, ADMIN_LIMITS.level);
      s.hero.level = lv;
      s.hero.maxLevelReached = lv;
    }
    const xpMax = xpToNext(s.hero.level) - 1;
    s.hero.xp = clampInt('xp' in p ? p.xp : s.hero.xp, 0, xpMax);
    if ('gold' in p) s.hero.gold = clampInt(p.gold, 0, ADMIN_LIMITS.gold);
    c.events.push({ type: 'adminSaved', what: 'hero' });
    adminRefill(s, c, maxHp, p);
  },
  /** 직업: id 하나로 그 직업까지의 전직 경로 전체 (없으면 초보자). 레벨 · 비용 조건 없음 */
  'admin/job'(s, p, c) {
    needAdmin(s);
    const maxHp = heroStats(s).maxHp;
    const path = [];
    if (p.id) {
      if (!JOBS[p.id]) throw new ActionError('직업을 찾을 수 없어요.');
      for (let j = JOBS[p.id]; j; j = j.parent ? JOBS[j.parent] : null) path.unshift(j.id);
    }
    s.job.path = path;
    s.job.at = c.now;
    c.events.push({ type: 'adminSaved', what: 'job', name: jobPathName(path) });
    adminRefill(s, c, maxHp, p);
  },
  'admin/gems'(s, p, c) {
    needAdmin(s);
    const gems = p.gems && typeof p.gems === 'object' ? p.gems : {};
    for (const g of GEM_ORDER) if (g in gems) s.gems[g] = clampInt(gems[g], 0, ADMIN_LIMITS.gems);
    c.events.push({ type: 'adminSaved', what: 'gems' });
  },
  /**
   * 장비 만들기(id 없음) · 고치기(id). 부위 · 무기 종류 · 등급 · 이름 · 레벨 · 능력치 · 강화(돌파 · 각성) · 잠재능력 ·
   * 잠금 · 레이드 장비 · 장착. 능력치를 안 주면 새 장비는 그 레벨 · 등급의 기준 능력치
   */
  'admin/item'(s, p, c) {
    needAdmin(s);
    const maxHp = heroStats(s).maxHp;
    const creating = !p.id;
    let it;
    if (creating) {
      if (s.inventory.length >= INVENTORY_CAP) throw new ActionError(`가방이 가득 찼어요. (최대 ${INVENTORY_CAP}개)`);
      const slot = SLOTS[p.slot] ? p.slot : 'weapon';
      const rarity = RARITIES[p.rarity] ? p.rarity : 'common';
      const level = clampInt(p.level ?? s.hero.level, 1, ADMIN_LIMITS.level);
      const weaponType = slot === 'weapon' ? (WEAPON_TYPES.includes(p.weaponType) ? p.weaponType : 'sword') : null;
      const rng = createRng(`${s.profile.seed}|admin|${c.now}|${s.inventory.length}`);
      const ilvl = p.ilvl !== undefined && p.ilvl !== null && p.ilvl !== '' ? clampInt(p.ilvl, 1, ILVL_MAX) : null;
      it = generateItem(rng, { level, rarity, slot, weaponType, source: 'admin', now: c.now, ilvl });
      Object.assign(it, baseItemStats({ slot, rarity, level, weaponType }));
      s.inventory.push(it);
    } else {
      it = findItem(s, p.id);
    }
    adminPatchItem(s, it, p, c);
    if (p.equip) s.hero.equipment[it.slot] = it.id;
    c.events.push({ type: 'adminSaved', what: 'item', id: it.id, created: creating, name: it.name });
    if (p.equip) c.events.push({ type: 'equip', item: it });
    adminRefill(s, c, maxHp, p);
  },
  'admin/itemDelete'(s, p, c) {
    needAdmin(s);
    const ids = new Set((Array.isArray(p.ids) ? p.ids : [p.id]).filter(Boolean));
    if (!ids.size) throw new ActionError('지울 장비를 골라 주세요.');
    for (const slot of SLOT_ORDER) if (ids.has(s.hero.equipment[slot])) s.hero.equipment[slot] = null;
    const before = s.inventory.length;
    s.inventory = s.inventory.filter((it) => !ids.has(it.id));
    c.events.push({ type: 'adminSaved', what: 'itemDelete', count: before - s.inventory.length });
  },
  /** 사냥터 단계 · 처치 수 (boss: 처치 수를 채워 보스를 바로 부른다) */
  'admin/field'(s, p, c) {
    needAdmin(s);
    const f = s.field;
    if ('stage' in p) f.stage = clampInt(p.stage, 1, FIELD_MAX_STAGE);
    f.best = Math.max(f.best || 1, f.stage);
    if ('kills' in p) f.kills = clampInt(p.kills, 0, fieldStage(f.stage).target);
    if (p.boss) f.kills = fieldStage(f.stage).target;
    c.events.push({ type: 'adminSaved', what: 'field', stage: f.stage, kills: f.kills });
  },
  /** 장착 (직업 무기 제한 없이) */
  'admin/equip'(s, p, c) {
    needAdmin(s);
    const maxHp = heroStats(s).maxHp;
    const it = findItem(s, p.id);
    s.hero.equipment[it.slot] = it.id;
    c.events.push({ type: 'equip', item: it });
    adminRefill(s, c, maxHp, p);
  },
  /** 던전 · 레이드 · 필드 보스 · 동전 · 천장 */
  'admin/progress'(s, p, c) {
    needAdmin(s);
    if ('raidTickets' in p) s.raid.tickets = clampInt(p.raidTickets, 0, ADMIN_LIMITS.raidTickets);
    if (p.cancelRaid) s.raid.session = null;
    if (p.resetDungeon) {
      // 오늘 쓴 시간만 되돌린다. 사냥 중이면 지금부터 다시 1시간
      if (s.dungeon.activeSince) s.dungeon.activeSince = c.now;
      s.dungeon.usedSec = 0;
    }
    if (p.resetFieldBoss) s.fieldBoss = adventureDefaults(c.today).fieldBoss;
    if (p.resetCoins) s.daily.coins = 0;
    if (p.pity && typeof p.pity === 'object') {
      if ('sinceEpic' in p.pity) s.pity.sinceEpic = clampInt(p.pity.sinceEpic, 0, PITY.epic - 1);
      if ('sinceLegendary' in p.pity) s.pity.sinceLegendary = clampInt(p.pity.sinceLegendary, 0, PITY.legendary - 1);
    }
    c.events.push({ type: 'adminSaved', what: 'progress' });
  },
  /** 달력 꾸미기: 달력조각 수 · 꾸미기 모두 갖기(all) · 산 것 비우기(none) · 오늘 교환 횟수 되돌리기 */
  'admin/deco'(s, p, c) {
    needAdmin(s);
    if ('pieces' in p) s.deco.pieces = clampInt(p.pieces, 0, ADMIN_LIMITS.pieces);
    if (p.owned === 'all') {
      s.deco.owned = DECO_CATS.flatMap(({ key }) => DECO_ITEMS[key].filter((it) => it.price > 0).map((it) => `${key}:${it.id}`));
    } else if (p.owned === 'none') {
      s.deco.owned = [];
      s.deco.use = { ...DECO_DEFAULT_USE };
    }
    if (p.resetExchange) s.daily.deco = {};
    c.events.push({ type: 'adminSaved', what: 'deco' });
  },
  /** 모험 기록(통계) */
  'admin/stats'(s, p, c) {
    needAdmin(s);
    for (const [k, v] of Object.entries(p.patch || {})) {
      if (k in s.stats) s.stats[k] = clampInt(v, 0, ADMIN_LIMITS.record);
    }
    c.events.push({ type: 'adminSaved', what: 'stats' });
  },
  /** 필드의 용사 체력 모두 회복 (물약과 같은 효과, 골드 없이) */
  'admin/heal'(s, p, c) {
    needAdmin(s);
    c.events.push({ type: 'potion' });
  },
  /** 저장 데이터(JSON)를 통째로 바꾼다. 관리자 모드는 그대로 */
  'admin/replace'(s, p, c) {
    needAdmin(s);
    const keep = s.admin;
    const next = migrate(p.state, c.now);
    for (const k of Object.keys(s)) delete s[k];
    Object.assign(s, next);
    s.admin = keep;
    c.events.push({ type: 'replaced' });
  },
};

/* ── 관리자 ─────────────────────────────── */

/** 관리자 편집으로 최대 체력이 늘면 필드의 용사 체력도 가득 채운다 (물약 연출). heal: false 면 생략 */
function adminRefill(s, c, maxHpBefore, p) {
  if (p && p.heal === false) return;
  if (heroStats(s).maxHp > maxHpBefore) c.events.push({ type: 'potion' });
}

function needAdmin(s) {
  if (!isAdmin(s)) throw new ActionError('관리자 모드에서만 할 수 있어요. 설정 › 계정에서 관리자 키를 넣어 주세요.');
}

/** 관리자 편집기의 장비 값 반영 (준 값만) */
function adminPatchItem(s, it, p, c) {
  const before = { slot: it.slot, weaponType: it.slot === 'weapon' ? it.weaponType || 'sword' : null, rarity: it.rarity };
  if (SLOTS[p.slot] && p.slot !== it.slot) {
    if (s.hero.equipment[it.slot] === it.id) s.hero.equipment[it.slot] = null;
    it.slot = p.slot;
  }
  if (it.slot === 'weapon') it.weaponType = WEAPON_TYPES.includes(p.weaponType) ? p.weaponType : it.weaponType || 'sword';
  else delete it.weaponType;
  if (RARITIES[p.rarity]) it.rarity = p.rarity;
  let named = false;
  if ('name' in p) {
    const name = String(p.name ?? '').trim().replace(/\s+/g, ' ').slice(0, 30);
    if (name) {
      it.name = name;
      named = true;
    }
  }
  if ('level' in p) it.level = clampInt(p.level, 1, ADMIN_LIMITS.level);
  // 숨은 아이템 레벨: 바꾸면 접두 · 접미 옵션을 그 레벨로 다시 굴린다 (유니크 · 세트 · 직업 무기는 옵션이 정해져 있어 레벨만 바꾼다)
  const ilvl = 'ilvl' in p && p.ilvl !== null && p.ilvl !== '' ? clampInt(p.ilvl, 1, ILVL_MAX) : null;
  const named0 = Boolean(it.uid || it.set || it.jw);
  const ilvlChanged = ilvl !== null && ilvl !== (it.ilvl || null);
  // 부위 · 무기 종류 · 등급이 바뀌면 바탕 · 옵션(유니크 · 세트 포함)을 새 모양에 맞게 다시 굴린다 (능력치 · 강화 · 잠재는 아래에서 따로)
  if (it.slot !== before.slot || (it.weaponType || null) !== before.weaponType || it.rarity !== before.rarity || (ilvlChanged && !named0)) {
    const rng = createRng(`${s.profile.seed}|adminreroll|${it.id}|${c.now}`);
    const fresh = generateItem(rng, {
      level: it.level, rarity: it.rarity, slot: it.slot, weaponType: it.weaponType || null, source: it.source || 'admin', now: it.createdAt || c.now,
      ilvl: ilvl || it.ilvl || null,
    });
    for (const k of ['base', 'mods', 'uid', 'set', 'jw', 'ilvl', 'craft', 'master']) {
      if (fresh[k] !== undefined) it[k] = fresh[k];
      else delete it[k];
    }
    if (!named) it.name = fresh.name;
  } else if (ilvlChanged) {
    it.ilvl = ilvl;
  }
  for (const k of ['atk', 'def', 'hp', 'luck']) {
    if (k in p && p[k] !== null && p[k] !== '') it[k] = clampInt(p[k], 0, ADMIN_LIMITS.stat);
  }
  if ('locked' in p) it.locked = Boolean(p.locked);
  if ('raid' in p) {
    const tier = clampInt(p.raid, 0, 10);
    if (tier) it.raid = tier;
    else delete it.raid;
  }
  if (p.enh && typeof p.enh === 'object') {
    const e = enhOf(it);
    const maxLv = ENHANCE.baseMax + ENHANCE.breakStep * ENHANCE.maxBreaks;
    const lv = clampInt(p.enh.lv ?? e.lv, 0, maxLv);
    // +16부터는 돌파가 필요하다: 모자란 돌파 횟수는 채운다
    const needBreaks = Math.ceil(Math.max(0, lv - ENHANCE.baseMax) / ENHANCE.breakStep);
    const breaks = Math.max(needBreaks, clampInt(p.enh.breaks ?? e.breaks, 0, ENHANCE.maxBreaks));
    const awaken = clampInt(p.enh.awaken ?? e.awaken, 0, AWAKEN_MAX);
    if (lv || breaks || awaken) it.enh = { lv, fails: 0, breaks, awaken };
    else delete it.enh;
  }
  if ('pot' in p) {
    delete it.potNext;
    const grade = p.pot && POT_GRADES[p.pot.grade] ? p.pot.grade : null;
    if (!grade) {
      delete it.pot;
    } else {
      let lines = Array.isArray(p.pot.lines)
        ? p.pot.lines.slice(0, ADMIN_LIMITS.potLines).filter((l) => l && POT_OPTIONS[l.k])
          .map((l) => ({ k: l.k, v: clampInt(l.v, 1, ADMIN_LIMITS.potValue), g: POT_GRADES[l.g] ? l.g : grade }))
        : [];
      if (!lines.length) lines = rollPotLines(createRng(`${s.profile.seed}|adminpot|${it.id}|${c.now}`), it, grade);
      it.pot = { grade, lines };
    }
  }
}

/* ── 보상 처리 ─────────────────────────────── */

function toggleCompletion(s, c, { record, key, questId, kind, title, difficulty, category, streak }) {
  const rec = record[key];
  if (rec && rec.done) {
    removeXp(s.hero, rec.reward.xp);
    s.hero.gold = Math.max(0, s.hero.gold - rec.reward.gold);
    s.stats.questsDone = Math.max(0, s.stats.questsDone - 1);
    rec.done = false;
    rec.undoneAt = c.now;
    c.events.push({ type: 'revert', kind, questId, occurrence: key, title, xp: rec.reward.xp, gold: rec.reward.gold });
    return false;
  }
  let reward;
  let item = null;
  let focus = null;
  if (rec && rec.reward) {
    // 같은 날 다시 체크: 경험치·골드만 동일하게 돌려주고 장비는 다시 굴리지 않는다
    reward = rec.reward;
  } else {
    const rolled = rollQuestReward(s, { questId, occurrence: key, difficulty, streak: streak(), now: c.now });
    item = rolled.item;
    reward = { xp: rolled.xp, gold: rolled.gold, streak: rolled.streak, itemId: item ? item.id : null, itemRarity: item ? item.rarity : null };
    // 오늘의 집중: 하루 처음 5개는 경험치 보너스 (취소했다 다시 체크해도 같은 보상이라 횟수가 늘지 않는다)
    const used = s.daily.focus || 0;
    if (used < FOCUS.perDay) {
      s.daily.focus = used + 1;
      reward.focus = focusXp(s.hero.level);
      reward.xp += reward.focus;
      focus = { n: used + 1, of: FOCUS.perDay, xp: reward.focus };
    }
  }
  record[key] = { done: true, at: c.now, reward };
  s.stats.questsDone += 1;
  grant(s, c, {
    xp: reward.xp, gold: reward.gold, item, heal: (DIFFICULTIES[difficulty] || DIFFICULTIES.normal).heal,
    source: kind, questId, occurrence: key, title, category, streak: reward.streak, ...(focus ? { focus } : {}),
  });
  return true;
}

function rollQuestReward(s, { questId, occurrence, difficulty, streak, now }) {
  const rng = createRng(`${s.profile.seed}|q|${questId}|${occurrence}`);
  const d = DIFFICULTIES[difficulty] || DIFFICULTIES.normal;
  const stats = heroStats(s);
  const streakBonus = Math.min(0.5, Math.max(0, streak - 1) * 0.03);
  const xp = Math.max(1, Math.round(d.xp * (1 + streakBonus) * rng.range(0.9, 1.1) * (1 + (stats.xpBonus || 0))));
  const goldBase = rng.int(d.gold[0], d.gold[1]);
  const gold = Math.max(1, Math.round(goldBase * (1 + (s.hero.level - 1) * 0.05) * (1 + streakBonus * 0.5) * (1 + (stats.goldBonus || 0))));
  let item = null;
  if (rng.chance(questDropChance(difficulty, stats.dropBonus))) {
    const rarity = rollRarity(rng, s.pity);
    item = generateItem(rng, { level: fieldItemLevel(s), rarity, source: 'quest', now, weaponPref: classWeapon(s.job.path) });
  }
  return { xp, gold, item, streak };
}

function grant(s, c, { xp = 0, gold = 0, item = null, heal = 0, pieces = 0, ...info }) {
  const levels = [];
  if (xp) addXp(s.hero, xp, (lv) => levels.push(lv));
  s.hero.gold += gold;
  s.stats.goldEarned += gold;
  if (pieces) addPieces(s, pieces);
  let soldOverflow = 0;
  if (item) soldOverflow = addItem(s, c, item);
  c.events.push({ type: 'reward', xp, gold, item, heal, soldOverflow, ...(pieces ? { pieces } : {}), ...info });
  for (const lv of levels) onLevelUp(s, c, lv);
}

function onLevelUp(s, c, level) {
  const ev = { type: 'levelUp', level, gold: 0, item: null };
  if (level > s.hero.maxLevelReached) {
    s.hero.maxLevelReached = level;
    ev.gold = 20 + level * 5;
    s.hero.gold += ev.gold;
    s.stats.goldEarned += ev.gold;
    if (level % 5 === 0) {
      const rng = createRng(`${s.profile.seed}|lv|${level}`);
      const rarity = rollRarity(rng, s.pity, GOLD_CHEST_WEIGHTS);
      ev.item = generateItem(rng, { level: fieldItemLevel(s), rarity, source: 'levelup', now: c.now, weaponPref: classWeapon(s.job.path) });
      addItem(s, c, ev.item);
    }
  }
  pushLog(s, c.now, { kind: 'level', text: `레벨 ${level} 달성!` });
  c.events.push(ev);
}

function checkPerfectDay(s, c, day) {
  if (s.perfectDays[day]) return;
  const list = dailiesForDay(s, day);
  if (list.length < 2 || !list.every((d) => isDailyDone(d, day))) return;
  // 퍼펙트 데이에는 장비 상자가 없다 (경험치 · 골드 · 체력 · 달력조각만)
  s.perfectDays[day] = { at: c.now };
  pushLog(s, c.now, { kind: 'perfect', text: `퍼펙트 데이! 일일임무를 모두 완료했어요 (달력조각 +${PERFECT_DAY_PIECES})` });
  grant(s, c, { xp: 3300, gold: 20, heal: 1, pieces: PERFECT_DAY_PIECES, source: 'perfect', title: '퍼펙트 데이 보너스' });
}

/** 가방에 넣는다. 가방이 가득 차면 자동 판매하고 판매 금액을 돌려준다 */
function addItem(s, c, item) {
  s.stats.itemsFound += 1;
  if (item.rarity === 'legendary') s.stats.legendaryFound += 1;
  if (s.inventory.length >= INVENTORY_CAP) {
    const price = sellPrice(item);
    s.hero.gold += price;
    pushLog(s, c.now, { kind: 'sell', text: `가방이 가득 차서 ${item.name} 자동 판매 (+${price}G)`, rarity: item.rarity });
    return price;
  }
  s.inventory.push(item);
  pushLog(s, c.now, { kind: 'item', text: `${RARITIES[item.rarity].label} 장비 획득: ${item.name}`, rarity: item.rarity });
  return 0;
}

/** 상인의 물건이 바뀌는 시간대 (기기 시각 0시 · 12시) */
export function gearShopSlot(now) {
  const d = new Date(now);
  const half = d.getHours() < 12 ? 0 : 1;
  return { key: `${dayKey(now, 0)}|${half}`, end: new Date(d.getFullYear(), d.getMonth(), d.getDate(), (half + 1) * GEAR_SHOP.hours).getTime() };
}
/** 상인의 물건을 새로 채운다 */
function stockGearShop(s, now, salt) {
  const rng = createRng(`${s.profile.seed}|gearshop|${salt}`);
  const items = Array.from({ length: GEAR_SHOP.size }, () => {
    const rarity = rng.weighted(GEAR_SHOP.weights);
    const item = generateItem(rng, { level: fieldItemLevel(s), rarity, source: 'shop', now, weaponPref: classWeapon(s.job.path) });
    return { item, price: Math.max(1, Math.round(marketValue(item) * GEAR_SHOP.priceMul[rarity])), sold: false };
  });
  s.gearShop = { slot: gearShopSlot(now).key, items };
}

function addPieces(s, n) {
  s.deco.pieces += n;
  s.stats.piecesEarned = (s.stats.piecesEarned || 0) + n;
}

/** 저장 데이터의 꾸미기: 모르는 항목은 버리고, 못 가진 것을 쓰고 있으면 기본으로 */
function cleanDeco(raw) {
  const d = raw && typeof raw === 'object' ? raw : {};
  const owned = [...new Set((Array.isArray(d.owned) ? d.owned : []).filter((k) => {
    const [cat, id] = String(k).split(':');
    return decoItem(cat, id) && decoItem(cat, id).price > 0;
  }))];
  const limited = {};
  for (const [k, v] of Object.entries(d.limited && typeof d.limited === 'object' ? d.limited : {})) {
    const [cat, id] = String(k).split(':');
    if (decoItem(cat, id) && decoItem(cat, id).limited && typeof v === 'string') limited[k] = LIMITED_FOREVER;
  }
  const out = { pieces: clampInt(d.pieces, 0, ADMIN_LIMITS.pieces), owned, use: { ...DECO_DEFAULT_USE }, limited };
  const use = d.use && typeof d.use === 'object' ? d.use : {};
  for (const { key } of DECO_CATS) if (decoOwns({ deco: out }, key, use[key])) out.use[key] = use[key];
  return out;
}

/* ── 홈 · 룬 · 보석 ─────────────────────────────── */

function cleanRunes(raw) {
  const out = {};
  for (const id of RUNE_IDS) {
    const n = Math.floor(Number(raw && raw[id]) || 0);
    if (n > 0) out[id] = n;
  }
  return out;
}
function cleanGemStones(raw) {
  const out = emptyGemStones();
  for (const g of GEM_ORDER) for (let t = 0; t < 3; t++) out[g][t] = Math.max(0, Math.floor(Number(raw && raw[g] && raw[g][t]) || 0));
  return out;
}
function addRunes(s, ids) {
  for (const id of ids) s.runes[id] = (s.runes[id] || 0) + 1;
  s.stats.runesFound = (s.stats.runesFound || 0) + ids.length;
}
/** 룬 n개 뽑기 (단계 최고 룬 기준, 아래로 span 단계까지) */
function rollRunes(rng, n, maxRank, span) {
  const out = [];
  for (let i = 0; i < n; i++) out.push(rollRune(rng, maxRank, maxRank - span));
  return out;
}
const runeText = (ids) => {
  const cnt = {};
  for (const id of ids) cnt[id] = (cnt[id] || 0) + 1;
  return Object.entries(cnt).map(([id, n]) => `${RUNES[id].name}${n > 1 ? ` ×${n}` : ''}`).join(', ');
};

function spendGold(s, amount) {
  if (s.hero.gold < amount) throw new ActionError(`골드가 부족해요. (${amount - s.hero.gold}G 더 필요)`);
  s.hero.gold -= amount;
}

function pushLog(s, at, entry) {
  s.log.unshift({ id: newId('l_'), at, ...entry });
  if (s.log.length > LOG_CAP) s.log.length = LOG_CAP;
}


/* ── 던전 · 레이드 ─────────────────────────────── */

function adventureDefaults(today) {
  return {
    gems: Object.fromEntries(GEM_ORDER.map((k) => [k, 0])),
    runes: {},
    gemStones: emptyGemStones(),
    shards: emptyShards(),
    raid: { tickets: RAID.startTickets, day: today, clears: 0, session: null },
    dungeon: { day: today, usedSec: 0, activeSince: null, frac: 0, count: 0, kills: 0, killMin: [] },
    fieldBoss: { day: null, enteredAt: null, enteredSec: 0, cp: 0, party: [], result: null },
    social: { party: [], guild: null, guildName: '', friends: [], shared: [], cards: {} },
    auction: { listings: [], mailbox: [], bought: {} },
  };
}

/** 날짜가 바뀌면: 레이드 입장권 채우기, 어제 던전 정산, 끝난 필드 보스 정산 */
/* ── 방치형 사냥 ─────────────────────────────── */

/** 지금 사냥터 단계의 장비 레벨 (일정 · 레벨업 · 보스 · 레이드 장비도 이 레벨로 나온다) */
function fieldItemLevel(s) {
  return fieldStage(s.field.stage).itemLevel;
}

/** 만들 장비의 레벨: 지금 사냥터의 장비 레벨 (고른 단계의 구간 안에서) */
export const craftLevel = (s, band) => Math.max(band.lo, Math.min(band.hi, fieldItemLevel(s)));

/** 한 번에 정산하는 최대 시간 (그 이상 안 열었으면 그만큼만) */
export const ACCRUE_MAX_MIN = 30 * 24 * 60;
/** 단계 보스를 이 시간(분) 안에 쓰러뜨릴 수 있으면 자동으로 이긴다. 보스 체력 배수 30 기준이라 배수가 크면 그만큼 늘어난다 */
export const FIELD_BOSS_AUTO_MIN = 5;
/** 자동 처치는 계산한 시간보다 넉넉하게: 화면에 보이는 보스전이 먼저 끝나도록 */
const BOSS_AUTO_SLACK = 1.5;
/** 처치 한 마리 동전 수 (화면 필드의 평균: 1~2닢 + 가끔 왕 · 금빛) */
export const COINS_PER_KILL = 1.5;

/** 지금 능력치로 1분 처치 · 골드 (사냥터 화면 · 시뮬레이터 표시용) */
export function fieldRate(s) {
  const st = fieldStage(s.field.stage);
  const r = killsPerMinuteByDamage(heroStats(s), st.monsters);
  return { kpm: r.byDamage, gpm: r.byDamage * COINS_PER_KILL * st.coin, dpm: r.dmg };
}

/** 단계 보스를 쓰러뜨리는 데 걸리는 분 */
function bossMinutes(s, st) {
  const stats = heroStats(s);
  const r = killsPerMinuteByDamage(stats, [st.boss]);
  return st.boss.hp / Math.max(1, r.dmg * (1 + (stats.bossBonus || 0)));
}

/**
 * 지난 정산 뒤 흐른 시간만큼 사냥한다 (화면과 상관없이 24시간):
 * 1분 처치 = 1분 피해 ÷ 몬스터 체력, 처치마다 경험치 · 동전(하루 상한) · 장비 드롭, 목표를 채우면 단계 보스.
 * 1시간씩 나눠서 레벨 · 장비가 오르면 그다음 시간부터 반영한다.
 */
function accrueField(s, c) {
  const f = s.field;
  if (!f.at) { f.at = c.now; return; }
  const whole = Math.floor((c.now - f.at) / 60000);
  if (whole < 1) return;
  const from = f.at;
  f.at += whole * 60000;
  let left = Math.min(whole, ACCRUE_MAX_MIN);
  const acc = { kills: 0, coins: 0, loot: [], sold: 0, xp: 0 };
  let t0 = f.at - left * 60000;
  while (left > 0) {
    const m = Math.min(60, left);
    left -= m;
    // 사냥 부스터가 켜져 있던 몫만큼 경험치 · 드롭이 늘어난다
    const on = Math.max(0, Math.min(t0 + m * 60000, s.adx.boostUntil || 0) - t0) / (m * 60000);
    t0 += m * 60000;
    acc.xpMul = 1 + AD_EXTRA.boost.xp * adExtraScale(s.hero.level) * on;
    acc.dropMul = 1 + AD_EXTRA.boost.drop * adExtraScale(s.hero.level) * on;
    const kpm = killsPerMinuteByDamage(heroStats(s), fieldStage(f.stage).monsters).byDamage;
    const raw = kpm * m + (f.killFrac || 0);
    const k = Math.floor(raw);
    f.killFrac = raw - k;
    creditFieldKills(s, c, k, acc);
    stepFieldBoss(s, c, t0);
  }
  fieldLootEvent(s, c, acc);
  if (whole >= 10 && acc.kills > 0) c.events.push({ type: 'fieldIdle', stage: f.stage, sec: whole * 60, kills: acc.kills, coins: acc.coins });
  // 오래 자리를 비웠으면(밤사이 등) 그동안 얻은 경험치 · 골드를 광고로 한 번 더 받을 수 있다
  if (whole >= AD_EXTRA.idle.minMin && (acc.xp > 0 || acc.coins > 0)) {
    s.adx.idle = { from, to: f.at, min: whole, xp: acc.xp, coins: acc.coins, day: c.today };
  }
}

/** 사냥터 처치 k마리: 단계 처치 수 · 경험치 · 동전(하루 상한) · 장비 드롭 · 단계 보스 (계산 몫 · 화면 몫 공통) */
function creditFieldKills(s, c, k, acc) {
  if (k <= 0) return;
  const f = s.field;
  const st = fieldStage(f.stage);
  acc.kills += k;
  // 처치 목표를 넘긴 몫(단계 보스가 기다리는 동안)은 경험치를 10%만, 다음 단계 권장 레벨에 닿으면 0:
  // 장비를 키우지 않고 낮은 단계에 머물며 레벨만 올리는 것을 막는다
  const waitXp = waitingXp(s, st);
  const over = Math.max(0, f.kills + k - st.target) - Math.max(0, f.kills - st.target);
  f.kills = Math.min(st.target, f.kills + k);
  const totalBefore = f.total || 0;
  f.total = totalBefore + k;
  s.stats.slimesDefeated += k;
  // 경험치 (소수는 모아 두었다가 정수만)
  const gain = (k - over + over * waitXp) * xpPerKill(st) * (acc.xpMul || 1) + (f.xpAcc || 0);
  const xpWhole = Math.floor(gain + 1e-9);
  f.xpAcc = Math.round((gain - xpWhole) * 1000) / 1000;
  if (xpWhole > 0) {
    acc.xp = (acc.xp || 0) + xpWhole;
    const levels = [];
    addXp(s.hero, xpWhole, (lv) => levels.push(lv));
    for (const lv of levels) onLevelUp(s, c, lv);
  }
  // 동전: 단계가 오를수록 하루 상한도 오른다
  const coins = Math.min(Math.max(0, st.coinCap - s.daily.coins), Math.round(k * COINS_PER_KILL * st.coin));
  s.hero.gold += coins;
  s.daily.coins += coins;
  s.stats.goldEarned += coins;
  acc.coins += coins;
  // 장비 드롭: 처치 수 × 드롭 확률 (한 번에 최대 5개)
  const dropRaw = k * st.dropChance * (acc.dropMul || 1) + (f.dropFrac || 0);
  const drops = Math.floor(dropRaw);
  f.dropFrac = dropRaw - drops;
  const wp = classWeapon(s.job.path);
  for (let i = 0; i < Math.min(5, drops); i++) {
    const rng = createRng(`${s.profile.seed}|fdrop|${totalBefore}|${i}`);
    const rarity = rng.weighted(st.weights);
    const level = Math.max(1, st.itemLevel + rng.int(-2, 2));
    const item = generateItem(rng, { level, rarity, source: 'field', now: c.now, weaponPref: wp });
    acc.sold += addItem(s, c, item);
    acc.loot.push(item);
  }
  // 룬: 처치 수 × 룬 확률 (단계 최고 룬부터 10단계 아래까지, 높을수록 드물게)
  const runeRaw = k * RUNE_DROP_CHANCE * (acc.dropMul || 1) + (f.runeFrac || 0);
  const runeN = Math.floor(runeRaw);
  f.runeFrac = runeRaw - runeN;
  if (runeN > 0) {
    const got = rollRunes(createRng(`${s.profile.seed}|frune|${totalBefore}`), Math.min(30, runeN), stageRuneMax(f.stage), 10);
    addRunes(s, got);
    acc.runes = (acc.runes || []).concat(got);
  }
}

/**
 * 단계 보스 자동 처치: 처치 목표를 채우면 보스가 나타나고, 쓰러뜨리는 데 걸리는 시간이 지나야 이긴다.
 * 화면에서는 그동안 보스전이 벌어지고, 먼저 쓰러뜨리면 바로 넘어간다 (battle/report). at = 지금 정산하는 때
 */
function stepFieldBoss(s, c, at) {
  const f = s.field;
  const st = fieldStage(f.stage);
  if (f.kills < st.target || fieldBossLocked(s)) { delete f.bossAt; return; }
  if (!f.bossAt || f.bossAt > at) { f.bossAt = at; return; }
  const min = bossMinutes(s, st);
  if (min <= FIELD_BOSS_AUTO_MIN * (FIELD_TUNING.bossHp[st.n - 1] / 30) && at - f.bossAt >= (min * BOSS_AUTO_SLACK + 0.5) * 60000) clearFieldStage(s, c);
}

function fieldLootEvent(s, c, acc) {
  if (acc.loot.length) c.events.push({ type: 'fieldLoot', items: acc.loot.slice(-3), sold: acc.sold, stage: s.field.stage, count: acc.loot.length });
  if (acc.runes && acc.runes.length) {
    c.events.push({ type: 'runeLoot', runes: acc.runes.slice(-10), count: acc.runes.length });
    pushLog(s, c.now, { kind: 'rune', text: `사냥터에서 룬 획득: ${runeText(acc.runes)}` });
  }
}

/** 단계 보스 처치: 보상 상자와 함께 다음 단계로 */
function clearFieldStage(s, c) {
  const f = s.field;
  const st = fieldStage(f.stage);
  const from = f.stage;
  const boss = st.boss;
  const rng = createRng(`${s.profile.seed}|fboss|${from}|${f.clears}`);
  const rarity = rng.weighted(st.bossWeights);
  const item = generateItem(rng, { level: st.bossItemLevel, rarity, source: 'fieldStage', now: c.now, weaponPref: classWeapon(s.job.path) });
  f.clears += 1;
  f.kills = 0;
  delete f.bossAt;
  if (f.stage < FIELD_MAX_STAGE) f.stage += 1;
  f.best = Math.max(f.best || 1, f.stage);
  const next = fieldStage(f.stage);
  pushLog(s, c.now, { kind: 'fieldStage', text: `사냥터 ${from}단계 보스 「${boss.name}」 처치!${f.stage !== from ? ` → ${f.stage}단계 「${next.name}」` : ''}` });
  // 단계 보스 룬: 1~2개, 단계 최고 룬부터 4단계 아래까지
  const runes = rollRunes(rng, rng.chance(0.5) ? 2 : 1, stageRuneMax(from), 4);
  addRunes(s, runes);
  pushLog(s, c.now, { kind: 'rune', text: `단계 보스 룬: ${runeText(runes)}` });
  grant(s, c, { xp: st.bossXp, gold: st.bossGold, item, source: 'fieldStage', runes, title: `${from}단계 보스 「${boss.name}」 처치 보상`, key: `fstage:${from}:${f.clears}` });
  c.events.push({ type: 'fieldStage', from, to: f.stage, boss: boss.name, name: next.name, final: from === FIELD_MAX_STAGE });
}

/* ── 캘린더 패스 ─────────────────────────────── */

function cleanPass(raw, base) {
  const p = raw && typeof raw === 'object' ? raw : {};
  const obj = (v) => (v && typeof v === 'object' ? v : {});
  return {
    ...base,
    start: typeof p.start === 'string' ? p.start : base.start,
    bought: Boolean(p.bought),
    boughtAt: p.boughtAt || null,
    att: obj(p.att), paid: obj(p.paid), ms: obj(p.ms),
    tokens: Array.isArray(p.tokens) ? p.tokens.filter((t) => typeof t === 'string').slice(-20) : [],
    tickets: clampInt(p.tickets, 0, 99),
    season: clampInt(p.season ?? 1, 1, 100000),
  };
}

function cleanAdPass(raw) {
  const p = raw && typeof raw === 'object' ? raw : {};
  return {
    until: typeof p.until === 'string' && DATE_RE.test(p.until) ? p.until : null,
    tokens: Array.isArray(p.tokens) ? p.tokens.filter((t) => typeof t === 'string').slice(-20) : [],
  };
}

/** 시즌이 끝나면 새 시즌(출석판 · 패스 초기화, 출석권 · 한정 꾸미기는 그대로) */
function rolloverPass(s, c) {
  const ps = s.pass;
  if (passDay(ps, c.today) > PASS.days || passDay(ps, c.today) < 1) {
    s.pass = { ...emptyPass(c.today), tokens: ps.tokens || [], tickets: ps.tickets, season: (ps.season || 1) + 1 };
  }
  if (!s.deco.limited) s.deco.limited = {};
}

function claimPaid(s, c, d) {
  if (s.pass.paid[d]) return;
  s.pass.paid[d] = true;
  grantPassReward(s, c, passPaid(d), `캘린더 패스 ${d}일째 보상`, `paid|${d}`);
}

/** 개근 단계 보상: 패스가 있고 1일부터 그 단계까지 빠진 날이 없으면 */
function claimMilestones(s, c) {
  const ps = s.pass;
  const got = [];
  if (!ps.bought) return got;
  for (const m of PASS_MILESTONES) {
    if (ps.ms[m.d] || !passStreakTo(ps, m.d)) continue;
    ps.ms[m.d] = true;
    grantPassReward(s, c, m.reward, `캘린더 패스 ${m.d}일 개근 보상`, `ms|${m.d}`);
    got.push(m.d);
  }
  return got;
}

/** 패스 보상 하나 주기 */
function grantPassReward(s, c, r, title, key) {
  const rng = createRng(`${s.profile.seed}|pass|${s.pass.season}|${key}`);
  const reward = { source: 'pass', title, key: `pass:${s.pass.season}:${key}` };
  if (r.gold) reward.gold = r.gold;
  if (r.pieces) reward.pieces = r.pieces;
  if (r.gemsEach) { const g = Object.fromEntries(GEM_ORDER.map((k) => [k, r.gemsEach])); addGems(s, g); reward.gems = g; }
  if (r.gemsRand) { const g = randomGems(rng, r.gemsRand); addGems(s, g); reward.gems = g; }
  if (r.raid) { s.raid.tickets = Math.min(RAID.ticketMax, s.raid.tickets + r.raid); }
  if (r.rune) { const runes = rollRunes(rng, r.rune, stageRuneMax(s.field.best || 1), 6); addRunes(s, runes); reward.runes = runes; }
  if (r.ticket) s.pass.tickets += r.ticket;
  if (r.chest) {
    const weights = r.chest === 'gold' ? GOLD_CHEST_WEIGHTS : MY_REWARD_TIERS[1].weights;
    reward.item = generateItem(rng, { level: fieldItemLevel(s), rarity: rollRarity(rng, s.pity, weights), source: 'reward', now: c.now, weaponPref: classWeapon(s.job.path) });
    reward.chestKind = r.chest;
  }
  if (r.deco) {
    const fresh = [];
    for (const k of r.deco) {
      const [cat, id] = k.split(':');
      if (s.deco.limited[k]) { reward.pieces = (reward.pieces || 0) + (LIMITED_DUP_PIECES[cat] || 5); continue; }
      s.deco.limited[k] = LIMITED_FOREVER;
      s.deco.use[cat] = id;
      fresh.push(k);
    }
    if (fresh.length) reward.deco = fresh;
  }
  pushLog(s, c.now, { kind: 'reward', text: `${title}: ${passRewardText(r)}` });
  grant(s, c, reward);
}

function rollover(s, c, type) {
  accrueField(s, c);
  rolloverPass(s, c);
  if (s.raid.day !== c.today) {
    const days = diffDays(s.raid.day, c.today);
    if (days > 0) s.raid.tickets = Math.min(RAID.ticketMax, s.raid.tickets + days);
    s.raid.day = c.today;
  }
  if (s.dungeon.day !== c.today) {
    if (s.dungeon.activeSince) settleDungeon(s, c, c.now);
    s.dungeon = { day: c.today, usedSec: 0, activeSince: null, frac: 0, count: 0, kills: 0, killMin: [] };
  }
  settleAuction(s, c);
  // 끝난 필드 보스를 화면이 정산하지 못했으면(앱을 닫음 등) 10분 뒤 자동 정산. 화면의 정산 요청은 터치 횟수를 지킨다
  const fb = s.fieldBoss;
  if (type !== 'fieldBoss/finish' && fb.enteredAt && !fb.result
    && c.now >= fieldBossWindow(fb.enteredAt).closeAt + FIELD_BOSS_GRACE_MS) settleFieldBoss(s, c, {});
}
const FIELD_BOSS_GRACE_MS = 10 * 60 * 1000;

function addGems(s, gems) {
  let n = 0;
  for (const [k, v] of Object.entries(gems)) {
    if (!GEMS[k] || !v) continue;
    s.gems[k] = (s.gems[k] || 0) + v;
    n += v;
  }
  s.stats.gemsEarned += n;
  return n;
}

function settleDungeon(s, c, now) {
  const d = s.dungeon;
  const left = Math.max(0, DAY_DUNGEON.dailySec - d.usedSec);
  const sec = Math.max(0, Math.min(left, Math.floor((now - d.activeSince) / 1000)));
  d.activeSince = null;
  d.usedSec += sec;
  s.stats.dungeonSec += sec;
  const band = powerBand(combatPower(s));
  const got = dungeonGems(d.day, sec, band, { count: d.count, frac: d.frac });
  d.count += got.whole;
  d.frac = got.frac;
  addGems(s, got.gems);
  const dg = dayDungeonFor(d.day);
  if (got.whole) pushLog(s, c.now, { kind: 'dungeon', text: `${dg.name}: 보석 ${got.whole}개` });
  c.events.push({ type: 'dungeonResult', name: dg.name, sec, gems: got.gems, count: got.whole, kills: d.kills || 0, left: DAY_DUNGEON.dailySec - d.usedSec });
}

/** 필드 보스 방을 입장 때 모습(전투력·파티)으로 다시 만든다 */
export function fieldBossRoomFor(s, fb = s.fieldBoss) {
  const st = heroStats(s);
  const gear = {};
  for (const slot of SLOT_ORDER) gear[slot] = st.gear[slot] ? { rarity: st.gear[slot].rarity } : null;
  return fieldBossRoom({
    day: fb.day,
    me: {
      name: s.profile.name, cp: fb.cp, level: st.level, gear, guild: s.social.guild, skillMult: fb.skillMult,
      bossBonus: fb.bossBonus || 0, kit: fb.kit || null, job: currentJob(s.job.path) ? currentJob(s.job.path).id : null,
    },
    party: partyMembers(s, fb.party, fb.day),
  });
}

function settleFieldBoss(s, c, p) {
  const fb = s.fieldBoss;
  const w = fieldBossWindow(fb.enteredAt);
  const room = fieldBossRoomFor(s);
  const reportSec = Math.min(FIELD_BOSS.durationSec, Math.max(fb.enteredSec + 1, (Math.min(c.now, w.closeAt) - w.openAt) / 1000));
  const sim = simulateFieldBoss(room, { enteredSec: fb.enteredSec, reportSec, taps: p.taps, skills: p.skills });
  const rank = sim.me.rank;
  const tier = FIELD_BOSS_REWARDS.find((r) => rank <= r.maxRank) || FIELD_BOSS_REWARDS[FIELD_BOSS_REWARDS.length - 1];
  const band = powerBand(fb.cp);
  const rng = createRng(`${s.profile.seed}|fb|${fb.day}`);
  const gold = Math.round(tier.gold * (1 + 0.15 * (band - 1)));
  const gems = randomGems(rng, tier.gems);
  let item = null;
  if (tier.weights && rng.chance(tier.item)) {
    const rarity = rollRarity(rng, s.pity, tier.weights);
    item = generateItem(rng, { level: fieldItemLevel(s), rarity, source: 'fieldBoss', now: c.now, weaponPref: classWeapon(s.job.path) });
    addItem(s, c, item);
  }
  addGems(s, gems);
  s.stats.fieldBossBest = s.stats.fieldBossBest ? Math.min(s.stats.fieldBossBest, rank) : rank;
  fb.result = {
    rank, damage: sim.me.damage, total: sim.total, killed: sim.killed, endSec: sim.endSec, hp: sim.hp,
    reward: { label: tier.label, gold, gems, itemId: item ? item.id : null }, at: c.now,
    top: sim.ranking.slice(0, 5).map((m) => ({ name: m.name, damage: m.damage, isMe: Boolean(m.isMe), party: Boolean(m.party) })),
  };
  pushLog(s, c.now, { kind: 'fieldBoss', text: `필드 보스 딜 ${rank}위 (${tier.label} 보상)` });
  grant(s, c, { gold, source: 'fieldBoss', title: '필드 보스' });
  s.adx.chest = { kind: 'fieldBoss', day: c.today, label: `필드 보스 ${tier.label} 보상`, gold, gems: tier.gems, item: tier.item || 0, weights: tier.weights || null };
  c.events.push({ type: 'fieldBossResult', ...fb.result, item });
}

function raidMembers(s, ses) {
  const day = s.raid.day;
  return [
    { id: 'me', name: s.profile.name, cp: ses.cp, isMe: true, skillMult: ses.skillMult, bossBonus: ses.bossBonus || 0, kit: ses.kit || null, vit: ses.vit || null },
    ...partyMembers(s, ses.party, day).map((p) => ({ id: p.id, name: p.name, cp: p.cp, kit: botKit(p.jobPath) })),
  ];
}

/** 레이드 전용 장비 (보스 세트 이름 · 능력치 ×1.35 · 세트 효과) */
function raidItem(rng, s, tier, now) {
  const rarity = rollRarity(rng, s.pity, raidWeights(tier));
  const slot = rng.pick(SLOT_ORDER);
  return makeRaidItem(rng, { tier, level: Math.max(fieldItemLevel(s), tier * 5), rarity, slot, weaponPref: classWeapon(s.job.path), now });
}

/** 레이드 보물상자: 레이드 전용 장비 1개(+확률로 1개 더), 골드·보석·경험치, 확률로 황금 상자 장비 */
/** 레이드 보상 상자. noXp = 광고로 한 번 더 열 때 (경험치는 클리어 보상이라 두 번 주지 않는다) */
function grantRaidChest(s, c, tier, salt = '', noXp = false) {
  const rng = createRng(`${s.profile.seed}|raidchest|${s.raid.clears}${salt}`);
  // 장비는 확률로: 레이드 장비 (45% + 단계마다 3%), 한 개 더 (2% + 단계마다 0.5%), 덤 장비 8%
  const items = [];
  if (rng.chance(0.45 + 0.03 * tier)) items.push(raidItem(rng, s, tier, c.now));
  if (items.length && rng.chance(0.02 + 0.005 * tier)) items.push(raidItem(rng, s, tier, c.now));
  if (rng.chance(0.08)) {
    const rarity = rollRarity(rng, s.pity, GOLD_CHEST_WEIGHTS);
    items.push(generateItem(rng, { level: fieldItemLevel(s), rarity, source: 'raid', now: c.now, weaponPref: classWeapon(s.job.path) }));
  }
  const gold = Math.round(150 * tier * rng.range(0.8, 1.2));
  const colors = [rng.pick(GEM_ORDER), rng.pick(GEM_ORDER)];
  const gems = randomGems(rng, Math.max(1, Math.round((3 + 2 * tier) * 2 * GEM_DROP_RATE)), colors);
  const xp = noXp ? 0 : 3300 * tier;
  for (const it of items) addItem(s, c, it);
  addGems(s, gems);
  // 룬: 40% + 단계마다 5% (사냥터 최고 단계보다 한 단계 높은 룬까지)
  const runes = rng.chance(0.4 + 0.05 * tier) ? rollRunes(rng, 1, stageRuneMax(s.field.best || 1) + 1, 6) : [];
  if (runes.length) addRunes(s, runes);
  grant(s, c, { xp, gold, source: 'raid', title: `레이드 ${tier}단계`, ...(runes.length ? { runes } : {}) });
  return { items, gold, gems, xp, runes };
}


/* ── 장비 성장 ─────────────────────────────── */

/** 강화·큐브 결과용 난수 (저장된 횟수로 이어지는 결정적 난수) */
function forgeRng(s, it, what) {
  s.forge.n = (s.forge.n || 0) + 1;
  return createRng(`${s.profile.seed}|forge|${what}|${it.id}|${s.forge.n}`);
}

/** 골드·보석 비용을 확인하고 낸다 */
function payCost(s, cost) {
  if (s.hero.gold < cost.gold) throw new ActionError(`골드가 부족해요. (${(cost.gold - s.hero.gold).toLocaleString('ko-KR')}G 더 필요)`);
  for (const [g, n] of Object.entries(cost.gems || {})) {
    if ((s.gems[g] || 0) < n) throw new ActionError(`${GEMS[g].label}이(가) ${n - (s.gems[g] || 0)}개 더 필요해요.`);
  }
  s.hero.gold -= cost.gold;
  for (const [g, n] of Object.entries(cost.gems || {})) s.gems[g] -= n;
}

/** 강화 · 돌파 · 각성 비용: 낸 보석을 장비에 적어 둔다 (분해하면 돌려준다) */
function payGrowth(s, it, cost) {
  const spent = spentGems(it);
  payCost(s, cost);
  for (const [g, n] of Object.entries(cost.gems || {})) spent[g] = (spent[g] || 0) + n;
  if (Object.keys(spent).length) it.spent = spent;
}

/* ── 경매장 ─────────────────────────────── */

function listingName(l) {
  return l.kind === 'gem' ? `${GEMS[l.gem].label} ${l.qty}개` : l.item.name;
}

function mail(s, entry) {
  s.auction.mailbox.push({ id: newId('m_'), ...entry });
  if (s.auction.mailbox.length > 60) s.auction.mailbox.splice(0, s.auction.mailbox.length - 60);
}

/** 팔렸거나 기간이 끝난 내 매물을 정산함으로, 오래된 구매 기록 정리 */
function settleAuction(s, c) {
  // 판매 · 기간 만료는 서버가 정한다 (auction/sold · 만료 회수). 여기서는 예전 구매 기록만 정리
  const keep = addDays(c.today, -1);
  for (const [id, day] of Object.entries(s.auction.bought)) if (day < keep) delete s.auction.bought[id];
}

/** 저장된 전직 경로가 나무 구조에 맞는지 (틀리면 맞는 데까지만) */
function validJobPath(path) {
  const out = [];
  for (const id of Array.isArray(path) ? path : []) {
    const j = JOBS[id];
    if (!j || j.tier !== out.length + 1 || j.parent !== (out.length ? out[out.length - 1] : null)) break;
    out.push(id);
  }
  return out;
}

/* ── 조회·검증 ─────────────────────────────── */

function findDaily(s, id) {
  const d = s.dailies.find((x) => x.id === id);
  if (!d) throw new ActionError('일일임무를 찾을 수 없어요.');
  return d;
}
function findTask(s, id) {
  const t = s.tasks.find((x) => x.id === id);
  if (!t) throw new ActionError('일정을 찾을 수 없어요.');
  return t;
}
function findItem(s, id) {
  const it = s.inventory.find((x) => x.id === id);
  if (!it) throw new ActionError('장비를 찾을 수 없어요.');
  return it;
}
function findReward(s, id) {
  const r = s.rewards.find((x) => x.id === id);
  if (!r) throw new ActionError('보상을 찾을 수 없어요.');
  return r;
}

/* ── 소셜: 공용 스케쥴 ─────────────────────────────── */

function cleanCircle(s, v) {
  if (!CIRCLE_KEYS.includes(v)) throw new ActionError('어느 공용 스케쥴인지 골라 주세요.');
  if (v === 'guild' && !s.social.guild) throw new ActionError('길드에 가입하면 길드 공용 스케쥴을 쓸 수 있어요.');
  return v;
}
function findShared(s, id) {
  const e = s.social.shared.find((x) => x.id === id);
  if (!e) throw new ActionError('공용 일정을 찾을 수 없어요.');
  return e;
}
function roomForShared(s) {
  if (s.social.shared.length >= SHARED_MAX) throw new ActionError(`공용 일정은 ${SHARED_MAX}개까지 올릴 수 있어요. 지난 일정을 내려 주세요.`);
}
/** 직접 쓴 공용 일정의 값 (검사) */
function sharedFields(p) {
  const date = cleanDate(p.date);
  return {
    title: cleanTitle(p.title),
    date,
    endDate: cleanEndDate(p.endDate, date),
    time: cleanTime(p.time),
    endTime: cleanTime(p.endTime),
    repeat: cleanRepeat(p.repeat),
    url: cleanUrl(p.url),
    memo: cleanNote(p.memo),
  };
}
/** 내 일정 → 공용 일정 값 (복사본, 원래 일정을 고치면 syncTaskShares 가 따라 고친다) */
const taskShareFields = (t) => ({
  title: t.title, date: t.date, endDate: t.endDate || t.date, time: t.time || null, endTime: t.endTime || null,
  repeat: t.repeat || 'none', url: t.url || '', memo: t.memo || '',
});
const shareOf = (s, t, circle, now) => ({
  id: newId('sh_'), circle, guild: circle === 'guild' ? s.social.guild : null, taskId: t.id, ...taskShareFields(t), createdAt: now, updatedAt: now,
});
/** 이 일정을 이 모임에 공유한 것 (길드는 지금 길드) */
function linkedShare(s, taskId, circle) {
  return s.social.shared.find((e) => e.taskId === taskId && e.circle === circle && (circle !== 'guild' || e.guild === s.social.guild)) || null;
}
function syncTaskShares(s, t, now) {
  for (const e of s.social.shared) if (e.taskId === t.id) Object.assign(e, taskShareFields(t), { updatedAt: now });
}
/** 일정을 공유할 모임을 정확히 circles 로 맞춘다 (없는 곳은 올리고, 빠진 곳은 내린다) */
function setTaskShares(s, c, t, circles) {
  const want = new Set((Array.isArray(circles) ? circles : []).filter((k) => CIRCLE_KEYS.includes(k)));
  if (want.has('guild') && !s.social.guild) throw new ActionError('길드에 가입하면 길드 공용 스케쥴에 공유할 수 있어요.');
  for (const circle of CIRCLE_KEYS) {
    const has = linkedShare(s, t.id, circle);
    if (want.has(circle) && !has) {
      roomForShared(s);
      s.social.shared.push(shareOf(s, t, circle, c.now));
    } else if (!want.has(circle) && has) {
      s.social.shared = s.social.shared.filter((e) => e !== has);
    }
  }
}
/** 하루가 바뀌면: 반복 없는 공용 일정이 끝난 지 30일이 지났으면 정리 */
function pruneShared(s, today) {
  const keep = addDays(today, -SHARED_KEEP_DAYS);
  s.social.shared = s.social.shared.filter((e) => (e.repeat && e.repeat !== 'none') || (e.endDate || e.date) >= keep);
}
/** 저장 데이터의 공용 일정 목록 다듬기 (모양이 틀린 것은 버린다) */
function cleanSharedList(list) {
  const out = [];
  for (const e of Array.isArray(list) ? list : []) {
    if (!e || typeof e !== 'object' || !CIRCLE_KEYS.includes(e.circle) || !DATE_RE.test(String(e.date))) continue;
    const title = String(e.title ?? '').trim().replace(/\s+/g, ' ').slice(0, 60);
    if (!title) continue;
    out.push({
      id: String(e.id || newId('sh_')),
      circle: e.circle,
      guild: e.circle === 'guild' && (isLiveId(e.guild) || guildById(e.guild)) ? e.guild : null,
      taskId: e.taskId ? String(e.taskId) : null,
      title,
      date: e.date,
      endDate: DATE_RE.test(String(e.endDate)) && e.endDate >= e.date ? e.endDate : e.date,
      time: TIME_RE.test(String(e.time)) ? e.time : null,
      endTime: TIME_RE.test(String(e.endTime)) ? e.endTime : null,
      repeat: ['none', 'weekly', 'monthly', 'yearly'].includes(e.repeat) ? e.repeat : 'none',
      url: normalizeUrl(e.url) || '',
      memo: String(e.memo ?? '').trim().slice(0, 500),
      createdAt: Number(e.createdAt) || 0,
      updatedAt: Number(e.updatedAt) || 0,
    });
    if (out.length >= SHARED_MAX) break;
  }
  return out;
}

function cleanTitle(v) {
  const t = String(v ?? '').trim().replace(/\s+/g, ' ').slice(0, 60);
  if (!t) throw new ActionError('제목을 입력해 주세요.');
  return t;
}
function cleanNote(v) {
  return String(v ?? '').trim().slice(0, 500);
}
/** 링크: 빈 값은 '', 'naver.com' 은 'https://naver.com/', 웹 주소(http · https)가 아니면 오류 */
function cleanUrl(v) {
  const raw = String(v ?? '').trim();
  if (raw.length > URL_MAX) throw new ActionError(`링크가 너무 길어요. (${URL_MAX}자까지)`);
  const u = normalizeUrl(raw);
  if (u === null) throw new ActionError('링크는 http:// 또는 https:// 로 시작하는 웹 주소만 넣을 수 있어요.');
  return u;
}
function cleanCategory(v, fallback) {
  return CATEGORIES[v] ? v : fallback;
}
function cleanDifficulty(v) {
  return DIFFICULTIES[v] ? v : 'normal';
}
function cleanTime(v) {
  if (v === null || v === undefined || v === '') return null;
  if (!TIME_RE.test(v)) throw new ActionError('시간 형식은 HH:MM 이에요.');
  return v;
}
function cleanDate(v) {
  assertDate(v);
  return v;
}
function cleanEndDate(v, start) {
  if (v === null || v === undefined || v === '') return start;
  assertDate(v);
  if (v < start) throw new ActionError('종료 날짜가 시작 날짜보다 빨라요.');
  return v;
}
function cleanGroup(s, id) {
  return (s.groups || []).some((g) => g.id === id) ? id : DEFAULT_GROUP_ID;
}
function cleanGroupName(v) {
  const t = String(v ?? '').trim().replace(/\s+/g, ' ').slice(0, 12);
  if (!t) throw new ActionError('그룹 이름을 입력해 주세요.');
  return t;
}
function cleanColor(v, index) {
  return /^#[0-9a-fA-F]{6}$/.test(String(v)) ? String(v) : GROUP_COLORS[index % GROUP_COLORS.length];
}
function assertDate(v) {
  if (!DATE_RE.test(String(v))) throw new ActionError('날짜 형식이 올바르지 않아요.');
}
function cleanDays(v) {
  const days = Array.isArray(v) ? [...new Set(v.map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6))].sort() : [];
  if (!days.length) throw new ActionError('반복할 요일을 하나 이상 골라 주세요.');
  return days;
}
function cleanRepeat(v) {
  return ['none', 'weekly', 'monthly', 'yearly'].includes(v) ? v : 'none';
}
/** 예전 나만의 보상(가격을 정해 여러 개) → 단계마다 1개 (싼 것부터 좋음 · 아주 좋음 · 매우 좋음) */
function migrateRewards(list) {
  if (list.every((r) => r && myRewardTier(r.tier))) {
    const seen = new Set();
    return list.filter((r) => !seen.has(r.tier) && seen.add(r.tier));
  }
  const old = list.filter((r) => r && typeof r.title === 'string').sort((a, b) => (Number(a.cost) || 0) - (Number(b.cost) || 0));
  return MY_REWARD_TIERS.map((t, i) => (old[i] ? { id: old[i].id || newId('r_'), tier: t.key, title: old[i].title, createdAt: old[i].createdAt || 0 } : null)).filter(Boolean);
}
function clampNum(v, min, max) {
  const n = Number(v) || 0;
  return Math.round(Math.min(max, Math.max(min, n)) * 100) / 100;
}
function clampInt(v, min, max) {
  const n = Math.floor(Number(v) || 0);
  return Math.min(max, Math.max(min, n));
}
function cleanSetting(key, v) {
  const def = DEFAULT_SETTINGS[key];
  switch (key) {
    case 'dayStartHour': return clampInt(v, 0, 6);
    case 'spawnRate': return 'high'; // 늘 높음 (예전 저장의 낮음 · 보통도 높음으로)
    case 'widgetOpacity': return Math.min(1, Math.max(0.5, Number(v) || def));
    case 'theme': return v === 'light' ? 'light' : 'dark';
    case 'appTheme': return ['system', 'dark', 'light'].includes(v) ? v : def;
    case 'notifyLeadMinutes': return [0, 5, 10, 15, 30].includes(Number(v)) ? Number(v) : def;
    default: return typeof def === 'boolean' ? Boolean(v) : def;
  }
}
