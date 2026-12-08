// 가상 세계: 계정 서버가 생기기 전까지 '다른 플레이어'(랭킹·필드 보스 참가자·파티원·길드원·채팅 상대)를 흉내 낸다.
// 고정 시드라 모든 기기에서 같은 플레이어·같은 랭킹이 나온다. 서버가 생기면 이 모듈 자리를 서버 응답으로 바꾼다.

import { createRng, hashString } from './rng.js';
import { diffDays, addDays, parseKey } from './dates.js';
import { SLOT_ORDER } from './constants.js';
import { JOBS, botJobPath } from './jobs.js';

export const WORLD_SEED = 'calendar-rpg-world-1';
/** 가상 플레이어 전투력이 자라기 시작한 날 */
export const WORLD_EPOCH = '2026-11-01';
const PLAYER_COUNT = 300;

export const GUILDS = [
  { id: 'gd_dawn',  name: '새벽기사단',   motto: '아침 6시 기상 인증하는 길드',   color: '#4aa8ff' },
  { id: 'gd_bread', name: '빵집탐방대',   motto: '주말마다 빵집 지도를 채워요',   color: '#ff9f43' },
  { id: 'gd_study', name: '공부의신',     motto: '오늘도 순공 3시간',             color: '#4cd98a' },
  { id: 'gd_clock', name: '칼퇴연구소',   motto: '업무는 빠르게, 사냥은 길게',     color: '#b46cff' },
  { id: 'gd_slime', name: '슬라임사냥꾼', motto: '필드 보스 매일 출석',           color: '#ff4d6d' },
];

const ADJ = ['새벽', '달빛', '졸린', '성실한', '빵굽는', '야근하는', '공부하는', '용감한', '느긋한', '반짝', '푸른', '붉은', '황금', '은빛',
  '고독한', '행복한', '출근하는', '퇴근한', '배고픈', '작은', '전설의', '조용한', '수줍은', '부지런한', '커피마시는', '산책하는', '노래하는',
  '꿈꾸는', '바람의', '별빛'];
const NOUN = ['검객', '기사', '토끼', '용사', '마법사', '궁수', '고양이', '곰', '여우', '탐험가', '학생', '직장인', '요리사', '슬라임', '드래곤',
  '펭귄', '다람쥐', '음유시인', '수호자', '방랑자', '도적', '사제', '해적', '부엉이', '고래'];

let cache = null;

function rarityFor(rng, cp) {
  // 전투력이 높을수록 좋은 장비를 두르고 있다 (그림용)
  const w = cp > 5000 ? { epic: 30, legendary: 70 }
    : cp > 2500 ? { uncommon: 10, rare: 35, epic: 45, legendary: 10 }
      : cp > 1000 ? { common: 10, uncommon: 35, rare: 40, epic: 14, legendary: 1 }
        : cp > 400 ? { common: 40, uncommon: 40, rare: 18, epic: 2 }
          : { common: 75, uncommon: 22, rare: 3 };
  return rng.weighted(w);
}

/** 가상 플레이어 목록 (한 번 만들어 재사용) */
export function worldPlayers() {
  if (cache) return cache;
  const rng = createRng(WORLD_SEED);
  const used = new Set();
  const out = [];
  for (let i = 0; i < PLAYER_COUNT; i++) {
    let name;
    do {
      name = rng.pick(ADJ) + rng.pick(NOUN) + (rng.chance(0.15) ? String(rng.int(1, 99)) : '');
    } while (used.has(name));
    used.add(name);
    // 막 시작한 초보 8% + 대부분 300~3000, 소수의 상위권 (로그 정규 분포 비슷하게)
    const z = (rng.next() + rng.next() + rng.next() - 1.5) / 0.5;
    const cp0 = rng.chance(0.08) ? rng.int(60, 250) : Math.max(150, Math.round(Math.exp(Math.log(1100) + z * 0.75)));
    const gear = {};
    for (const slot of SLOT_ORDER) gear[slot] = rng.chance(slot === 'weapon' ? 1 : 0.85) ? rarityFor(rng, cp0) : null;
    out.push({
      id: `w${String(i + 1).padStart(3, '0')}`,
      name,
      cp0,
      growth: 0.002 + rng.next() * 0.004,
      gear,
      guild: rng.chance(0.45) ? GUILDS[rng.int(0, GUILDS.length - 1)].id : null,
    });
  }
  cache = out;
  return out;
}

export function findPlayer(id) {
  return worldPlayers().find((p) => p.id === id) || null;
}

export function guildById(id) {
  return GUILDS.find((g) => g.id === id) || null;
}

export const levelFromPower = (cp) => Math.max(1, Math.min(99, Math.round(2 + cp / 115)));

/** 그 날의 모습 (전투력은 하루 0.2~0.6%씩 자란다). 직업은 레벨에 맞는 차수까지 */
export function playerView(p, day) {
  const days = Math.max(0, diffDays(WORLD_EPOCH, day));
  const cp = Math.round(p.cp0 * (1 + p.growth) ** days);
  const level = levelFromPower(cp);
  const jobPath = botJobPath(hashString(p.id), level);
  const job = jobPath.length ? jobPath[jobPath.length - 1] : null;
  const weaponType = jobPath.length ? JOBS[jobPath[0]].weapon : 'sword';
  return { id: p.id, name: p.name, cp, level, gear: { ...p.gear, weaponType, looks: botLooks(p, weaponType, level) }, guild: p.guild, job, jobPath };
}

/**
 * 가상 플레이어 장비 모습 { 부위: 바탕 id } — 사람마다 늘 같은 모양(투구 · 갑옷 · 망토 · 무기)이고, 레벨이 오르면 재질이 좋아진다.
 * 파티 · 랭킹 초상과 필드의 파티원이 이 모양으로 장비를 입는다 (item-art.js · hero-wear.js)
 */
function botLooks(p, weaponType, level) {
  const grade = level >= 61 ? 2 : level >= 31 ? 1 : 0;
  const out = {};
  for (const slot of SLOT_ORDER) {
    if (!p.gear[slot]) continue;
    const cat = slot === 'weapon' ? weaponType : slot;
    out[slot] = `${cat}-${hashString(`${p.id}:${slot}`) % 10}-${grade}`;
  }
  return out;
}

export function playersById(ids, day) {
  return ids.map(findPlayer).filter(Boolean).map((p) => playerView(p, day));
}

export function guildMembers(guildId, day) {
  return worldPlayers().filter((p) => p.guild === guildId).map((p) => playerView(p, day)).sort((a, b) => b.cp - a.cp);
}

/**
 * 전투력 랭킹. me = { name, cp, level, gear, guild }
 * @returns {{ total, top: Array, me: { rank, ... }, podium: Array }}
 */
export function powerRanking(me, day, { limit = 50 } = {}) {
  const all = worldPlayers().map((p) => playerView(p, day));
  all.push({ ...me, id: 'me', isMe: true });
  all.sort((a, b) => b.cp - a.cp || (a.isMe ? -1 : b.isMe ? 1 : a.name.localeCompare(b.name)));
  all.forEach((p, i) => { p.rank = i + 1; });
  const mine = all.find((p) => p.isMe);
  return { total: all.length, top: all.slice(0, limit), podium: all.slice(0, 3), me: mine };
}

/** 지금 접속 중인 플레이어(파티 초대 목록). 내 전투력 근처가 먼저, 시간대마다 바뀐다 */
export function onlinePlayers(myCp, day, slot, { count = 12, exclude = [] } = {}) {
  const rng = createRng(`${WORLD_SEED}|online|${day}|${slot}`);
  const skip = new Set(exclude);
  return worldPlayers()
    .filter((p) => !skip.has(p.id))
    .map((p) => playerView(p, day))
    .map((p) => ({ p, key: Math.abs(Math.log(p.cp / Math.max(50, myCp))) + rng.next() * 0.9 }))
    .sort((a, b) => a.key - b.key)
    .slice(0, count)
    .map((x) => x.p);
}

/* ── 공용 스케쥴 (다른 사람이 올린 일정) ─────────────────────────────── */
// 길드 · 파티 · 친구의 공용 스케쥴에 가상 플레이어가 올린 일정. 같은 날 · 같은 모임이면 모든 기기에서 같은 목록.
// 계정 서버가 생기면 이 함수 자리를 모임의 공용 스케쥴 응답으로 바꾼다 (내가 올린 일정은 저장 데이터 social.shared).

/** 길드마다 매주 같은 요일에 하는 모임 (wd: 0=일) */
const GUILD_PLANS = {
  gd_dawn: [
    { wd: 1, time: '06:00', title: '월요일 새벽 기상 인증', memo: '6시 전에 출석 채팅 남기기' },
    { wd: 3, time: '21:00', title: '수요일 필드 보스 같이 잡기' },
    { wd: 6, time: '07:00', title: '토요일 아침 산책 모임' },
  ],
  gd_bread: [
    { wd: 2, time: '20:00', title: '빵지순례 지도 업데이트' },
    { wd: 6, time: '14:00', title: '동네 소금빵 탐방', memo: '역 앞에서 만나요' },
    { wd: 0, time: '11:00', title: '브런치 정모' },
  ],
  gd_study: [
    { wd: 1, time: '20:00', title: '온라인 스터디 2시간' },
    { wd: 4, time: '20:00', title: '온라인 스터디 2시간' },
    { wd: 0, time: '10:00', title: '주간 모의고사 같이 풀기' },
  ],
  gd_clock: [
    { wd: 2, time: '21:00', title: '레이드 5단계 공략' },
    { wd: 5, time: '18:10', title: '칼퇴 인증 & 불금 레이드' },
    { wd: 0, time: '20:00', title: '다음 주 업무 계획 공유' },
  ],
  gd_slime: [
    { wd: 1, time: '21:00', title: '필드 보스 전원 출석' },
    { wd: 3, time: '21:00', title: '필드 보스 전원 출석' },
    { wd: 6, time: '20:30', title: '레이드 10단계 도전' },
  ],
};
/** 길드원 · 파티원 · 친구가 주마다 올리는 일정: 요일(wd, 없으면 아무 요일) · 시각 후보 */
const MEMBER_PLANS = [
  { t: '스터디 카페 같이 가요', times: ['10:00', '14:00', '19:00'] },
  { t: '요일 던전 같이 돌아요', times: ['12:00', '20:00', '21:00'] },
  { t: '주말 등산 번개', wd: [0, 6], times: ['07:00', '08:00'] },
  { t: '헬스장 같이 가실 분', times: ['07:00', '19:00', '20:00'] },
  { t: '보드게임 모임', wd: [5, 6, 0], times: ['14:00', '19:00'] },
  { t: '전시회 보러 가요', wd: [0, 6], times: ['11:00', '14:00'] },
];
const PARTY_PLANS = [
  { t: '레이드 {tier}단계 같이 가요', times: ['12:30', '19:30', '20:00', '21:30', '22:00'] },
  { t: '필드 보스 같이 가요', times: ['20:50'] },
  { t: '요일 던전 같이 돌아요', times: ['07:30', '12:00', '19:00', '21:00'] },
  { t: '주말 사냥 파티', wd: [0, 6], times: ['10:00', '14:00', '20:00'] },
];
const FRIEND_PLANS = [
  { t: '스터디 카페 같이 갈 사람', times: ['10:00', '13:00', '14:00', '19:00'] },
  { t: '퇴근 후 저녁 먹어요', wd: [1, 2, 3, 4, 5], times: ['18:30', '19:00', '19:30'] },
  { t: '주말 등산 가요', wd: [0, 6], times: ['07:00', '08:00', '09:00'] },
  { t: '영화 보러 가요', times: ['14:00', '19:30', '20:00'] },
  { t: '헬스장 같이 가요', times: ['07:00', '19:00', '20:00'] },
  { t: '카페에서 같이 작업해요', times: ['10:00', '13:00', '14:00'] },
  { t: '산책 같이 해요', times: ['08:00', '19:30', '20:30'] },
  { t: '보드게임 하러 가요', wd: [5, 6, 0], times: ['14:00', '19:00'] },
];

/** 일정 하나 고르기 → { wd, time, title } */
function pickPlan(rng, list, cp = 0) {
  const pl = rng.pick(list);
  return { wd: pl.wd ? rng.pick(pl.wd) : rng.int(0, 6), time: rng.pick(pl.times), title: pl.t.replace('{tier}', String(raidTier(cp))) };
}
const raidTier = (cp) => Math.max(1, Math.min(10, Math.ceil(cp / 600)));

/**
 * 모임의 공용 스케쥴에 다른 사람이 올린 일정 (from 부터 days 일).
 * @param {'guild'|'party'|'friends'} circle
 * @param {{ guild?: string|null, members?: string[], from: string, days?: number }} opts
 *   guild: 길드 id (길드), members: 파티원 · 친구 id (파티 · 친구)
 * @returns {Array<{ id, by, title, date, endDate, time, endTime, repeat, url, memo }>} 날짜 · 시간 순
 */
export function circleSchedule(circle, { guild = null, members = [], from, days = 14 } = {}) {
  const to = addDays(from, days - 1);
  const out = [];
  const add = (by, date, time, title, memo = '', k = 0) => {
    if (date < from || date > to) return;
    out.push({ id: `w:${circle}:${by.id}:${date}:${k}`, by, title, date, endDate: date, time, endTime: null, repeat: 'none', url: '', memo });
  };
  const people = circle === 'guild' ? (guild && GUILD_PLANS[guild] ? guildMembers(guild, from) : []) : playersById(members, from);
  if (!people.length) return out;
  // 겹치는 주(일요일 시작)마다
  for (let week = addDays(from, -parseKey(from).getDay()); week <= to; week = addDays(week, 7)) {
    if (circle === 'guild') {
      // 길드 모임: 길드원 상위 8명 중 한 명이 늘 같은 모임을 연다
      const hosts = people.slice(0, 8);
      GUILD_PLANS[guild].forEach((pl, i) => {
        const host = hosts[hashString(`${guild}|plan|${i}`) % hosts.length];
        add(host, addDays(week, pl.wd), pl.time, pl.title, pl.memo || '', i);
      });
      const rng = createRng(`${WORLD_SEED}|guild-week|${guild}|${week}`);
      const who = rng.pick(people);
      const pl = pickPlan(rng, MEMBER_PLANS, who.cp);
      add(who, addDays(week, pl.wd), pl.time, pl.title, '', 9);
      continue;
    }
    for (const p of people) {
      const rng = createRng(`${WORLD_SEED}|${circle}-week|${p.id}|${week}`);
      if (!rng.chance(circle === 'party' ? 0.85 : 0.6)) continue;
      const pl = pickPlan(rng, circle === 'party' ? PARTY_PLANS : FRIEND_PLANS, p.cp);
      add(p, addDays(week, pl.wd), pl.time, pl.title);
    }
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0) || (a.time < b.time ? -1 : a.time > b.time ? 1 : 0) || (a.id < b.id ? -1 : 1));
}

/** 그 시각에 접속해 있는지 (친구 목록의 초록 점). 같은 사람 · 같은 시간대면 늘 같다 */
export function isOnline(id, day, hour) {
  return createRng(`${WORLD_SEED}|online-dot|${id}|${day}|${hour}`).chance(0.45);
}

/** 이름으로 찾기 (친구 추가). 빈 글자는 [] */
export function searchPlayers(query, day, { limit = 12, exclude = [] } = {}) {
  const q = String(query || '').trim();
  if (!q) return [];
  const skip = new Set(exclude);
  return worldPlayers().filter((p) => !skip.has(p.id) && p.name.includes(q)).slice(0, limit).map((p) => playerView(p, day));
}

/* ── 채팅 문장 ─────────────────────────────── */

const FIELD_LINES = [
  '오늘 필드 보스 9시 맞죠?', '공부 1시간 끝! 슬라임 잡으러 왔어요', '전설 무기 떴다!!!', '야근 끝나고 사냥 중이에요 ㅠㅠ',
  '파티 구해요 (전투력 {cp})', '여기 슬라임 많네요', '점심 뭐 먹지...', '오늘 퍼펙트 데이 달성!', '요일 던전 몇 분 남으셨어요?',
  '레이드 {tier}단계 같이 가실 분~', '와 방금 치명타 터졌어요', '운동 인증하고 왔습니다', '주말에 빵집 탐방 가요',
  '물약 너무 비싸요 ㅋㅋ', '안녕하세요~ 처음 왔어요', '오늘 할 일 다 끝냈다!', '슬라임 왕 나왔어요!!', '보석 모으는 중이에요',
  '내일 시험인데 사냥 중...', '일요일 무지개 보물고 최고', '오늘도 칼퇴 성공', '스트레칭 하고 왔어요', '레벨 {lv} 찍었어요!',
];
const GUILD_LINES = [
  '길드 출석 체크!', '오늘 레이드 몇 시에 가요?', '필드 보스 다 같이 가요!', '빵집 추천 받아요', '이번 주 길드 목표: 퍼펙트 데이 3번',
  '공부 인증: 2시간 완료', '다들 오늘 일정 다 체크하셨나요?', '레이드 장비 먹었어요!', '칼퇴 성공!', '내일 아침 회의 잊지 마세요',
  '신입 길드원 환영해요!', '전투력 {cp} 돌파!', '오늘 요일 던전 보석 몇 개 나왔어요?',
];
const PARTY_LINES = [
  '준비됐어요!', 'ㄱㄱ', '보스 체력 얼마 안 남았어요!', '버프 걸게요', '잠깐 물 좀 마시고 올게요', '오늘 파티 최고다',
  '다음 단계도 가볼까요?', '필살기 쿨 돌았어요', '9시 필드 보스 같이 가요',
];
const REPLIES = ['ㅋㅋㅋ', '좋아요!', '반가워요~', '오 대박', '화이팅!', '저도요!', 'ㅇㅈ', '같이 가요!', '굿굿', '수고하셨어요', '헉 축하해요'];
const NEWS = [
  '{name}님이 전설 장비를 획득했습니다!', '{name}님이 레이드 {tier}단계를 토벌했습니다!', '{name}님이 레벨 {lv}을(를) 달성했습니다!',
  '{guild} 길드가 오늘도 출석 100%를 달성했습니다!',
];

const fill = (t, v) => t.replace(/\{(\w+)\}/g, (_, k) => (v[k] ?? ''));

/**
 * 가상 플레이어 한 줄. channel: 'field' | 'guild' | 'party' | 'system'
 * speakers: 말할 수 있는 플레이어(뷰) 목록. reply=true 면 짧은 대답
 */
export function chatLine(rng, channel, speakers, { reply = false } = {}) {
  if (!speakers.length) return null;
  const who = rng.pick(speakers);
  const vars = { cp: who.cp, lv: who.level, tier: Math.max(1, Math.min(10, Math.ceil(who.cp / 600))), name: who.name };
  if (channel === 'system') {
    const g = guildById(who.guild);
    vars.guild = g ? g.name : GUILDS[0].name;
    return { from: null, text: fill(rng.pick(NEWS), vars) };
  }
  const pool = reply ? REPLIES : channel === 'guild' ? GUILD_LINES : channel === 'party' ? PARTY_LINES : FIELD_LINES;
  return { from: who, text: fill(rng.pick(pool), vars) };
}
