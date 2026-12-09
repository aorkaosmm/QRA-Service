import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createInitialState, applyAction, migrate } from '../src/core/engine.js';
import { computeStreak, isDailyDone } from '../src/core/selectors.js';
import { addDays } from '../src/core/dates.js';
import { AD_EXTRA, RAID } from '../src/core/constants.js';

// 2026-11-27(금) 10:00 로컬
const NOW = new Date(2026, 10, 27, 10, 0, 0).getTime();
const HOUR = 3600e3;
const DAY = 86400e3;
const act = (s, type, payload, now = NOW) => applyAction(s, { type, payload }, { now });
const fresh = () => { const s = createInitialState(NOW, { seed: 'ad-seed' }); s.field.at = NOW; return s; };

test('사냥 부스터: 하루 4번, 30분씩 이어 붙고 그동안 사냥 경험치가 1.5배', () => {
  let s = fresh();
  for (let i = 0; i < AD_EXTRA.boost.perDay; i++) s = act(s, 'ad/boost', {}).state;
  assert.equal(s.adx.boostUntil, NOW + AD_EXTRA.boost.perDay * AD_EXTRA.boost.minutes * 60e3);
  assert.throws(() => act(s, 'ad/boost', {}), /하루 4번/);
  // 같은 1시간: 부스터 켠 쪽이 경험치를 더 받는다 (레벨 1 고정 비교를 위해 총 경험치로 본다)
  const xpOf = (st) => st.hero.level * 1e6 + st.hero.xp;
  const lv90 = () => { const f = fresh(); f.hero.level = AD_EXTRA.earlyLv; return f; }; // Lv90부터 효과 그대로
  const plain = act(lv90(), 'ad/reward', {}, NOW + HOUR).state; // 아무 동작으로 정산
  let b = act(lv90(), 'ad/boost', {}).state;
  b = act(b, 'ad/boost', {}).state;
  b = act(b, 'ad/reward', {}, NOW + HOUR).state;
  assert.ok(xpOf(b) > xpOf(plain), '부스터 1시간 경험치가 더 많다');
  assert.ok(b.stats.adsWatched >= 2);
  // 다음 날 다시 4번
  assert.equal(act(s, 'ad/boost', {}, NOW + DAY).state.daily.adBoost, 1);
});

test('밤사이 사냥 보상 +50%: 4시간 넘게 비운 뒤 한 번, 경험치 · 골드의 절반을 더 받는다', () => {
  let s = fresh();
  s = act(s, 'ad/reward', {}, NOW + 2 * HOUR).state;
  assert.equal(s.adx.idle, null, '2시간은 안 생긴다');
  s = act(s, 'ad/reward', {}, NOW + 9 * HOUR).state;
  const it = s.adx.idle;
  assert.ok(it && it.min >= AD_EXTRA.idle.minMin && it.xp > 0);
  const gold0 = s.hero.gold;
  const r = act(s, 'ad/idle', {}, NOW + 9 * HOUR);
  assert.equal(r.state.hero.gold, gold0 + Math.round(it.coins * AD_EXTRA.idle.mult * (s.hero.level < AD_EXTRA.earlyLv ? AD_EXTRA.earlyScale : 1)));
  assert.equal(r.state.adx.idle, null);
  assert.throws(() => act(r.state, 'ad/idle', {}, NOW + 9 * HOUR), /보상이 없어요/);
});

test('레이드 입장권 광고: 하루 1번 +1장 (가득 차면 못 받음)', () => {
  let s = fresh();
  const t0 = s.raid.tickets;
  s = act(s, 'ad/raidTicket', {}).state;
  assert.equal(s.raid.tickets, t0 + 1);
  assert.throws(() => act(s, 'ad/raidTicket', {}), /이미 받았어요/);
  const full = fresh();
  full.raid.tickets = RAID.ticketMax;
  assert.throws(() => act(full, 'ad/raidTicket', {}), /가득 찼어요/);
});

test('상자 하나 더: 레이드 · 필드 보스를 마친 날 하루 2번까지, 같은 상자를 다시 연다', () => {
  let s = fresh();
  assert.throws(() => act(s, 'ad/chest', {}), /상자가 없어요/);
  s.adx.chest = { kind: 'raid', tier: 2, day: '2026-11-27', label: '레이드 2단계 보물 상자' };
  const g0 = s.hero.gold;
  let r = act(s, 'ad/chest', {});
  assert.ok(r.state.hero.gold > g0);
  assert.equal(r.events.find((e) => e.type === 'adExtraChest').kind, 'raid');
  s = r.state;
  assert.throws(() => act(s, 'ad/chest', {}), /상자가 없어요/);
  s.adx.chest = { kind: 'fieldBoss', day: '2026-11-27', label: '필드 보스 1등 보상', gold: 900, gems: 4, item: 1, weights: { rare: 1 } };
  r = act(s, 'ad/chest', {});
  const ev = r.events.find((e) => e.type === 'adExtraChest');
  assert.equal(ev.gold, 900);
  assert.equal(ev.items.length, 1);
  s = r.state;
  s.adx.chest = { kind: 'raid', tier: 1, day: '2026-11-27', label: 'x' };
  assert.throws(() => act(s, 'ad/chest', {}), /하루 2번/);
  // 지난날 상자는 못 받는다
  s.adx.chest = { kind: 'raid', tier: 1, day: '2026-11-26', label: 'x' };
  assert.throws(() => act(s, 'ad/chest', {}, NOW + DAY), /상자가 없어요/);
});

test('연속 기록 지키기: 놓친 어제를 지키면 연속 기록이 이어지고, 7일에 한 번', () => {
  let s = fresh();
  const d = s.dailies[0];
  const today = '2026-11-27';
  // 3일 전 · 2일 전 완료, 어제 놓침
  for (const k of [3, 2]) { d.history[addDays(today, -k)] = { done: true }; }
  d.startDay = addDays(today, -10);
  const before = computeStreak(d, today);
  s = act(s, 'ad/streak', {}).state;
  const d2 = s.dailies.find((x) => x.id === d.id);
  assert.ok(computeStreak(d2, today) > before);
  assert.equal(isDailyDone(d2, addDays(today, -1)), false, '완료는 아니다');
  assert.throws(() => act(s, 'ad/streak', {}, NOW + 3 * DAY), /7일에 한 번/);
});

test('저장: 광고 상태는 다시 읽어도 그대로, 예전 저장은 기본값', () => {
  let s = act(fresh(), 'ad/boost', {}).state;
  const back = migrate(JSON.parse(JSON.stringify(s)), NOW);
  assert.equal(back.adx.boostUntil, s.adx.boostUntil);
  const old = JSON.parse(JSON.stringify(fresh()));
  delete old.adx;
  assert.deepEqual(migrate(old, NOW).adx, { boostUntil: 0, streakSavedOn: null, idle: null, chest: null });
});
