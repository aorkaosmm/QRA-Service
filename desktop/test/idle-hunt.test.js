import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  IDLE_CAP_SEC, IDLE_DEFAULT_KILL_SEC, IDLE_WINDOW_SEC, idleGain, newRate, perMinute, sampleRate,
} from '../src/core/idle-hunt.js';
import { createInitialState, applyAction } from '../src/core/engine.js';

test('평균: 보인 동안 잡은 기록으로 분당 처치 · 골드', () => {
  const r = newRate();
  for (let i = 0; i < 600; i++) sampleRate(r, 1, { kills: i % 5 === 0 ? 1 : 0, coins: i % 5 === 0 ? 3 : 0 });
  const pm = perMinute(r, 1);
  assert.ok(Math.abs(pm.kills - 12) < 1e-9);
  assert.ok(Math.abs(pm.coins - 36) < 1e-9);
});

test('평균: 기록이 짧으면 기본값과 섞고, 창보다 길면 비율 유지한 채 줄인다', () => {
  const pm0 = perMinute(newRate(), 2);
  assert.ok(Math.abs(pm0.kills - 60 / IDLE_DEFAULT_KILL_SEC) < 1e-9);
  assert.ok(Math.abs(pm0.coins - (60 / IDLE_DEFAULT_KILL_SEC) * 1.5 * 2) < 1e-9);
  const r = newRate();
  sampleRate(r, IDLE_WINDOW_SEC * 2, { kills: 400, coins: 800 });
  assert.equal(r.sec, IDLE_WINDOW_SEC);
  assert.equal(r.kills, 200);
  assert.ok(Math.abs(perMinute(r).kills - 400 / (IDLE_WINDOW_SEC * 2) * 60) < 1e-9);
});

test('안 보인 시간: 평균 × 시간, 12시간 상한, 골드는 오늘 남은 만큼, 소수는 이월', () => {
  const r = newRate();
  sampleRate(r, 600, { kills: 100, kings: 2, coins: 300 }); // 분당 10마리 · 30G
  const g = idleGain(r, 3600, {});
  assert.equal(g.kills, 600);
  assert.equal(g.coins, 1800);
  assert.equal(g.kings, 12);
  const cap = idleGain(r, 48 * 3600, { coinsLeft: 500 });
  assert.equal(cap.sec, IDLE_CAP_SEC);
  assert.equal(cap.kills, 10 * 60 * 12);
  assert.equal(cap.coins, 500);
  assert.equal(idleGain(r, 2, {}).kills, 0);
  // 소수 이월: 9초 × 2 = 1.5마리 → 1마리 + 0.5 → 다음 9초에 1마리
  const a = idleGain(r, 9, {});
  assert.equal(a.kills, 1);
  const b = idleGain(r, 9, { carry: a.carry });
  assert.equal(b.kills, 2);
});

test('엔진: 평균 속도를 저장하고 안 보인 동안의 사냥을 알린다', () => {
  let s = createInitialState(Date.UTC(2026, 0, 5, 3));
  const res = applyAction(s, { type: 'battle/report', payload: {
    kills: 600, fieldKills: 600, coins: 50, stage: 1, rate: { kpm: 10, gpm: 30 }, idle: { sec: 3600, kills: 600, coins: 50 },
  } }, { now: Date.UTC(2026, 0, 5, 4) });
  s = res.state;
  assert.equal(s.field.kills, 600);
  assert.equal(s.field.rate.kpm, 10);
  assert.equal(s.field.rate.gpm, 30);
  assert.ok(res.events.some((e) => e.type === 'fieldIdle' && e.kills === 600 && e.sec === 3600));
});
