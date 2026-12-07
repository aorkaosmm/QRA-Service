import { test } from 'node:test';
import assert from 'node:assert/strict';

import { setAdminEnabled, createInitialState, applyAction, migrate } from '../src/core/engine.js';
setAdminEnabled(true);
import {
  FIELD_STAGES, FIELD_MAX_STAGE, FIELD_KILL_TARGET, ONE_SHOT_SEC, WEEK_SEC, MONSTER_PROJ, BOSS_SKILL_KINDS,
  fieldStage, fieldProgress, xpPerKill, monsterById,
} from '../src/core/field-stages.js';
import { BATTLE, RARITY_ORDER } from '../src/core/constants.js';
import { MONSTER_ARCHS, MONSTER_PALETTES } from '../src/shared/monsters.js';

const NOW = new Date(2026, 11, 4, 10, 0, 0).getTime();
const fresh = () => createInitialState(NOW, { seed: 'field-seed' });
const act = (s, type, payload = {}, now = NOW) => applyAction(s, { type, payload }, { now });

test('보스 출현 처치 수 = 1방컷 기준 1주일 (기본 출현 속도 평균 9초 → 67,200마리)', () => {
  const n = BATTLE.spawnRates.normal.interval;
  assert.equal(ONE_SHOT_SEC, (n[0] + n[1]) / 2);
  assert.equal(ONE_SHOT_SEC, 9);
  assert.equal(WEEK_SEC, 604800);
  assert.equal(FIELD_KILL_TARGET, 67200);
});

test('10단계 · 단계마다 근거리 2 · 원거리 1 몬스터와 고유 스킬 보스 1마리', () => {
  assert.equal(FIELD_STAGES.length, FIELD_MAX_STAGE);
  const ids = new Set();
  const skillIds = new Set();
  const skillKinds = new Set();
  FIELD_STAGES.forEach((st, i) => {
    assert.equal(st.n, i + 1);
    assert.ok(st.name && st.desc && st.theme && st.theme.grass);
    assert.equal(st.monsters.length, 3);
    assert.equal(st.monsters.filter((m) => m.role === 'melee').length, 2, `${st.name} 근거리 2`);
    assert.equal(st.monsters.filter((m) => m.role === 'ranged').length, 1, `${st.name} 원거리 1`);
    for (const m of st.monsters) {
      assert.ok(!ids.has(m.id), `몬스터 id 중복 ${m.id}`);
      ids.add(m.id);
      assert.ok(MONSTER_ARCHS[m.arch], `${m.name} 체형 ${m.arch}`);
      assert.ok(MONSTER_PALETTES[m.id], `${m.name} 색`);
      assert.ok(m.hp > 0 && m.atk > 0 && m.def >= 0);
      if (m.role === 'ranged') {
        assert.ok(MONSTER_PROJ[m.proj], `${m.name} 투사체 ${m.proj}`);
        assert.ok(m.range >= 50 && m.range <= 80 && m.shotCd > 1 && /^#[0-9a-f]{6}$/i.test(m.projColor));
      }
    }
    const b = st.boss;
    assert.ok(b.name && MONSTER_ARCHS[b.arch] && MONSTER_PALETTES[b.id], `${st.name} 보스`);
    assert.ok(b.hp > st.monsters[0].hp * 20, '보스 체력은 몬스터보다 훨씬 많다');
    assert.ok(b.skill && b.skill.name && b.skill.desc && BOSS_SKILL_KINDS[b.skill.kind], `${b.name} 스킬`);
    assert.ok(!skillIds.has(b.skill.id));
    skillIds.add(b.skill.id);
    skillKinds.add(b.skill.kind);
    assert.ok(b.skill.cd >= 6 && b.skill.tele > 0.5, '스킬은 예고 뒤에 몇 초마다');
    if (b.skill.kind === 'summon') assert.ok(monsterById(b.skill.monster), '소환하는 몬스터가 있다');
  });
  assert.ok(skillKinds.size >= 9, '보스 스킬은 거의 모두 다른 모양');
});

test('단계가 오를수록 몬스터 능력치 · 경험치 · 동전 · 드랍 확률 · 등급이 오른다', () => {
  for (let i = 1; i < FIELD_STAGES.length; i++) {
    const a = FIELD_STAGES[i - 1];
    const b = FIELD_STAGES[i];
    const minHp = (st) => Math.min(...st.monsters.map((m) => m.hp));
    const maxAtk = (st) => Math.max(...st.monsters.map((m) => m.atk));
    const avgHp = (st) => st.monsters.reduce((n, m) => n + m.hp, 0) / st.monsters.length;
    assert.ok(minHp(b) > minHp(a) && avgHp(b) > avgHp(a) * 1.05, `${b.n}단계 체력`);
    assert.ok(maxAtk(b) > maxAtk(a), `${b.n}단계 공격`);
    assert.ok(b.monsters[0].def > a.monsters[0].def);
    assert.ok(b.boss.hp > a.boss.hp && b.boss.atk > a.boss.atk);
    assert.ok(b.level > a.level && b.itemLevel > a.itemLevel);
    assert.ok(b.xpPer100 > a.xpPer100);
    assert.ok(b.coin >= a.coin && b.coinCap > a.coinCap);
    assert.ok(b.dropChance > a.dropChance);
    assert.ok(b.weights.legendary > a.weights.legendary && b.weights.epic > a.weights.epic && b.weights.common < a.weights.common);
    assert.ok(b.bossWeights.legendary > a.bossWeights.legendary);
    assert.ok(b.bossXp > a.bossXp && b.bossGold > a.bossGold);
  }
  assert.equal(xpPerKill(fieldStage(1)), 0.05);
  assert.equal(fieldStage(0).n, 1);
  assert.equal(fieldStage(99).n, 10);
});

test('새 저장 · 예전 저장은 1단계에서 시작', () => {
  const s = fresh();
  assert.deepEqual(s.field, { stage: 1, kills: 0, best: 1, clears: 0, xpAcc: 0, total: 0 });
  const old = fresh();
  delete old.field;
  const m = migrate(JSON.parse(JSON.stringify(old)), NOW);
  assert.equal(m.field.stage, 1);
  assert.equal(fieldProgress(m).target, FIELD_KILL_TARGET);
  const bad = migrate({ ...JSON.parse(JSON.stringify(old)), field: { stage: 99, kills: 1e9, best: -3 } }, NOW);
  assert.equal(bad.field.stage, 10);
  assert.equal(bad.field.kills, FIELD_KILL_TARGET);
  assert.equal(bad.field.best, 10);
});

test('처치 보고: 지금 단계에서 잡은 수만 보스 진행 (던전 · 지난 단계 제외, 목표에서 멈춤)', () => {
  let s = fresh();
  s = act(s, 'battle/report', { kills: 7, fieldKills: 5, dgKills: 2, stage: 1 }).state;
  assert.equal(s.field.kills, 5);
  assert.equal(s.stats.slimesDefeated, 7);
  s = act(s, 'battle/report', { kills: 4, stage: 2 }).state; // 이미 지나간/다른 단계 → 진행 X
  assert.equal(s.field.kills, 5);
  s = act(s, 'battle/report', { kills: 3 }).state; // 예전 필드(단계 표시 없음) → 지금 단계
  assert.equal(s.field.kills, 8);
  s.field.kills = FIELD_KILL_TARGET - 2;
  s = act(s, 'battle/report', { kills: 10, fieldKills: 10, stage: 1 }).state;
  assert.equal(s.field.kills, FIELD_KILL_TARGET);
  assert.equal(fieldProgress(s).bossReady, true);
});

test('처치 경험치: 100마리당 단계 값, 소수는 모아서 (1단계 20마리 = 1)', () => {
  let s = fresh();
  const xp0 = s.hero.xp;
  let r = act(s, 'battle/report', { kills: 10, stage: 1 });
  s = r.state;
  assert.equal(s.hero.xp, xp0);
  assert.equal(s.field.xpAcc, 0.5);
  r = act(s, 'battle/report', { kills: 10, stage: 1 });
  assert.equal(r.state.hero.xp, xp0 + 1);
  assert.equal(r.state.field.xpAcc, 0);
  assert.ok(r.events.some((e) => e.type === 'fieldXp' && e.xp === 1));
  // 10단계 · 정예(왕관) 1마리 = 10마리 몫
  let t = fresh();
  t.field.stage = 10;
  r = act(t, 'battle/report', { kills: 1, kings: 1, stage: 10 });
  assert.equal(r.state.hero.xp + 0, t.hero.xp + Math.floor(10 * xpPerKill(fieldStage(10))));
});

test('동전 하루 상한은 단계가 오를수록 크다', () => {
  const s1 = act(fresh(), 'battle/report', { kills: 1, coins: 9999, stage: 1 }).state;
  assert.equal(s1.daily.coins, fieldStage(1).coinCap);
  const t = fresh();
  t.field.stage = 6;
  const s6 = act(t, 'battle/report', { kills: 1, coins: 9999, stage: 6 }).state;
  assert.equal(s6.daily.coins, fieldStage(6).coinCap);
  assert.ok(fieldStage(6).coinCap > fieldStage(1).coinCap);
});

test('장비 드랍: 단계 확률 · 장비 레벨 · 등급 표 (10단계가 1단계보다 좋은 등급이 잦다)', () => {
  const roll = (stage, reports) => {
    let s = fresh();
    s.field.stage = stage;
    s.inventory = [];
    const items = [];
    for (let i = 0; i < reports; i++) {
      const r = act(s, 'battle/report', { kills: 50, stage });
      s = r.state;
      for (const e of r.events) if (e.type === 'fieldLoot') items.push(...e.items);
      s.inventory = []; // 가방이 차지 않게
    }
    return { items, kills: reports * 50 };
  };
  const a = roll(1, 600);
  const b = roll(10, 600);
  const rate = (x) => x.items.length / x.kills;
  assert.ok(Math.abs(rate(a) - fieldStage(1).dropChance) < fieldStage(1).dropChance * 0.5, `1단계 드랍률 ${rate(a)}`);
  assert.ok(Math.abs(rate(b) - fieldStage(10).dropChance) < fieldStage(10).dropChance * 0.4, `10단계 드랍률 ${rate(b)}`);
  for (const it of a.items) {
    assert.equal(it.source, 'field');
    assert.ok(Math.abs(it.level - fieldStage(1).itemLevel) <= 2);
  }
  for (const it of b.items) assert.ok(Math.abs(it.level - fieldStage(10).itemLevel) <= 2);
  const good = (x) => x.items.filter((it) => it.rarity === 'epic' || it.rarity === 'legendary').length / Math.max(1, x.items.length);
  assert.ok(good(b) > good(a), `좋은 등급 비율 1단계 ${good(a)} · 10단계 ${good(b)}`);
  // 같은 처치 수 = 같은 드랍 (기기와 상관없이)
  assert.deepEqual(roll(3, 40).items.map((it) => it.name), roll(3, 40).items.map((it) => it.name));
});

test('단계 보스: 처치 수를 채운 뒤에만, 쓰러뜨리면 보상 상자(영웅 이상)와 함께 다음 단계', () => {
  let s = fresh();
  // 아직 처치 수가 모자라면 보스 처치 보고는 무시
  let r = act(s, 'battle/report', { kills: 1, stage: 1, boss: 1 });
  assert.equal(r.state.field.stage, 1);
  assert.ok(!r.events.some((e) => e.type === 'fieldStage'));
  s.field.kills = FIELD_KILL_TARGET;
  const before = { gold: s.hero.gold, inv: s.inventory.length };
  r = act(s, 'battle/report', { kills: 1, stage: 1, boss: 1 });
  const st = r.state;
  assert.equal(st.field.stage, 2);
  assert.equal(st.field.kills, 0);
  assert.equal(st.field.best, 2);
  assert.equal(st.field.clears, 1);
  const ev = r.events.find((e) => e.type === 'fieldStage');
  assert.deepEqual({ from: ev.from, to: ev.to, boss: ev.boss, name: ev.name }, { from: 1, to: 2, boss: '왕버섯 대장', name: '안개 숲' });
  const rw = r.events.find((e) => e.type === 'reward' && e.source === 'fieldStage');
  assert.ok(rw && rw.item && ['epic', 'legendary'].includes(rw.item.rarity));
  assert.equal(rw.item.source, 'fieldStage');
  assert.equal(rw.gold, fieldStage(1).bossGold);
  assert.equal(rw.xp, fieldStage(1).bossXp);
  assert.ok(st.hero.gold >= before.gold + fieldStage(1).bossGold);
  assert.equal(st.inventory.length, before.inv + 1);
  assert.ok(st.log.some((l) => l.kind === 'fieldStage'));
  // 다른 단계 번호의 보스 처치는 무시
  st.field.kills = FIELD_KILL_TARGET;
  assert.equal(act(st, 'battle/report', { boss: 1, stage: 2 }).state.field.stage, 2);
  // 10단계 보스: 단계는 10에 머물고 처치 수만 처음부터 (다시 잡을 수 있다)
  const t = fresh();
  t.field.stage = 10;
  t.field.kills = FIELD_KILL_TARGET;
  r = act(t, 'battle/report', { boss: 10, stage: 10 });
  assert.equal(r.state.field.stage, 10);
  assert.equal(r.state.field.kills, 0);
  assert.equal(r.events.find((e) => e.type === 'fieldStage').final, true);
  void RARITY_ORDER;
});

test('관리자: 사냥터 단계 · 처치 수 · 보스 바로 부르기', () => {
  let s = act(fresh(), 'admin/unlock', { key: '848715' }).state;
  s = act(s, 'admin/field', { stage: 7, kills: 1234 }).state;
  assert.equal(s.field.stage, 7);
  assert.equal(s.field.kills, 1234);
  assert.equal(s.field.best, 7);
  s = act(s, 'admin/field', { boss: true }).state;
  assert.equal(fieldProgress(s).bossReady, true);
  s = act(s, 'admin/field', { stage: 99, kills: -5 }).state;
  assert.equal(s.field.stage, 10);
  assert.equal(s.field.kills, 0);
  assert.throws(() => act(fresh(), 'admin/field', { stage: 3 }), /관리자/);
});
