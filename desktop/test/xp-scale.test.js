import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createInitialState, applyAction, migrate } from '../src/core/engine.js';
import { xpToNext, XP_SCALE } from '../src/core/constants.js';
import { killXp } from '../src/core/progression.js';
import { fieldStage, FIELD_MAX_STAGE } from '../src/core/field-stages.js';

const NOW = new Date(2027, 2, 10, 12, 0).getTime();
const act = (s, type, payload = {}, now = NOW) => applyAction(s, { type, payload }, { now }).state;

test('경험치 100배 전 저장: 레벨 · 진행률 그대로, 체크 해제도 맞게, 한 번만 옮긴다', () => {
  const raw = JSON.parse(JSON.stringify(createInitialState(NOW, { seed: 'x' })));
  delete raw.xpScale;
  raw.hero.level = 7; raw.hero.xp = 150;
  const d = raw.dailies[0];
  d.history = { [raw.daily.day]: { done: true, reward: { xp: 60, gold: 1, focus: 50 } } };
  raw.adx.idle = { from: 1, to: 2, min: 300, xp: 9, coins: 5, day: raw.daily.day };
  const m = migrate(raw, NOW);
  assert.equal(raw.hero.xp, 150, '원본은 그대로');
  assert.equal(m.hero.level, 7);
  assert.equal(m.hero.xp, 150 * XP_SCALE);
  assert.ok(Math.abs(m.hero.xp / xpToNext(7) - 150 / (60 + 6 * 40)) < 1e-9);
  assert.equal(m.adx.idle.xp, 900);
  assert.equal(migrate(JSON.parse(JSON.stringify(m)), NOW).hero.xp, m.hero.xp, '두 번 커지지 않는다');
  assert.equal(act(m, 'daily/toggle', { id: d.id }).hero.xp, 9000);
});

test('사냥 경험치: 새 용사도 1분이면 오르고, 필드에 뜨는 값은 보스 대기 · 부스터를 따른다', () => {
  const s = createInitialState(NOW, { seed: 'k' });
  for (let n = 1; n <= FIELD_MAX_STAGE; n++) assert.ok(fieldStage(n).xpPer100 >= 50, '두 마리에 1 이상');
  assert.equal(killXp(s, NOW), fieldStage(1).xpPer100 / 100);
  let t = act(s, 'system/tick'); t = act(t, 'system/tick', {}, NOW + 60000);
  assert.ok(t.hero.xp > 0);
  const w = structuredClone(s); w.field.kills = fieldStage(1).target;
  assert.equal(killXp(w, NOW), Math.round(fieldStage(1).xpPer100 / 1000 * 1000) / 1000);
  w.hero.level = fieldStage(2).level;
  assert.equal(killXp(w, NOW), 0);
  assert.ok(killXp(act(s, 'ad/boost'), NOW) > killXp(s, NOW));
});
