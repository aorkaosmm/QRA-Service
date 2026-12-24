import { test } from 'node:test';
import assert from 'node:assert/strict';

import { setAdminEnabled, createInitialState, applyAction, migrate } from '../src/core/engine.js';
setAdminEnabled(true);
import {
  FIELD_STAGES, FIELD_MAX_STAGE, FIELD_KILL_TARGET, FIELD_TUNING, MONSTER_PROJ, BOSS_SKILL_KINDS,
  fieldStage, fieldProgress, xpPerKill,
} from '../src/core/field-stages.js';
import { fieldRate, ACCRUE_MAX_MIN } from '../src/core/engine.js';
import { killsPerMinuteByDamage, skillTargets } from '../src/core/idle-hunt.js';
import { heroStats, growthScore } from '../src/core/progression.js';
import { BATTLE, RARITY_ORDER } from '../src/core/constants.js';
import { MONSTER_ARCHS, MONSTER_PALETTES } from '../src/shared/monsters.js';

const NOW = new Date(2026, 11, 4, 10, 0, 0).getTime();
const MIN = 60 * 1000;
const HOUR = 60 * MIN;
/** 정산 시각을 NOW 로 맞춘 새 저장 (첫 행동에서 시각만 잡히는 것을 건너뛴다) */
const fresh = () => { const s = createInitialState(NOW, { seed: 'field-seed' }); s.field.at = NOW; return s; };
/** 화면에서 거의 0초에 n마리 잡은 보고 → 계산값보다 많은 만큼 그대로 들어간다 */
const shown = (s, n, stage = s.field.stage, extra = {}) => act(s, 'battle/report', { kills: n, fieldKills: n, visSec: 1, stage, ...extra });
const act = (s, type, payload = {}, now = NOW) => applyAction(s, { type, payload }, { now });

test('보스 출현 처치 수: 단계마다 정한 목표, 몬스터 체력 배율은 성장 일정에 맞춘 값', () => {
  assert.equal(FIELD_KILL_TARGET, FIELD_TUNING.target[0]);
  FIELD_STAGES.forEach((st, i) => {
    assert.equal(st.target, FIELD_TUNING.target[i]);
    assert.ok(st.target >= 100000, '보스까지 10만 마리 이상 (방치 며칠 ~ 몇 달)');
  });
  // 배율 자체는 성장 일정에 맞춘 값 (몬스터 레벨 기본 체력과 곱해져 실제 체력은 단계마다 오른다: 아래 능력치 테스트)
  for (const m of FIELD_TUNING.hpMult) assert.ok(m >= 1);
  assert.ok(FIELD_TUNING.hpMult[9] / FIELD_TUNING.hpMult[0] > 10, '10단계 배율은 1단계의 10배 이상');
});

test('10단계 · 단계마다 근거리 2 · 원거리 1 몬스터와 고유 스킬 보스 1마리', () => {
  assert.equal(FIELD_STAGES.length, FIELD_MAX_STAGE);
  const ids = new Set();
  const skillIds = new Set();
  const skillKinds = new Set();
  const combos = new Set();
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
    assert.equal(b.skills.length, 3, '고유 스킬 2개 + 소환');
    assert.equal(b.skill, b.skills[0]);
    for (const k of b.skills) {
      assert.ok(k.name && k.desc && BOSS_SKILL_KINDS[k.kind], `${b.name} 스킬`);
      assert.ok(!skillIds.has(k.id), k.id);
      skillIds.add(k.id);
      assert.ok(k.cd >= 6 && k.tele > 0.5, '스킬은 예고 뒤에 몇 초마다');
      if (k.kind === 'combo') {
        assert.ok(!combos.has(JSON.stringify(k.hits)), `${k.name}: 보스마다 다른 공격`);
        combos.add(JSON.stringify(k.hits));
        for (const [i, h] of k.hits.entries()) assert.ok(h.length === 6 && (i === 0 || h[1] > k.hits[i - 1][1]), `${k.name} 순서`);
      }
    }
    skillKinds.add(b.skill.kind);
    const call = b.skills[2];
    assert.equal(call.kind, 'summon');
    assert.equal(call.monsters.length, call.count);
    for (const id of call.monsters) assert.ok(st.monsters.some((m) => m.id === id), `${b.name}: 이 사냥터 몬스터만 소환 (${id})`);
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
  assert.equal(xpPerKill(fieldStage(1)), FIELD_TUNING.xpPer100[0] / 100);
  assert.equal(fieldStage(0).n, 1);
  assert.equal(fieldStage(99).n, 10);
});

test('몬스터 체력: 단계마다 약함 · 보통 · 단단함, 예전 저장은 처치 진행률을 지킨다', () => {
  for (const st of FIELD_STAGES) {
    const [low, mid, high] = st.monsters.map((m) => m.hp).sort((a, b) => a - b);
    assert.equal(low, st.monsters[2].hp, `${st.name}: 원거리가 가장 약하다`);
    assert.ok(high > mid * 1.5 && mid > low * 1.3, `${st.name}: 단단한 몬스터`);
  }
  const s = fresh();
  s.field = { stage: 2, kills: 302500, best: 2 };
  const m = migrate(s, NOW);
  assert.equal(m.field.kills, fieldStage(2).target / 2, '605,000마리 중 절반 → 새 목표의 절반');
  assert.equal(migrate(m, NOW).field.kills, m.field.kills, '한 번만 바꾼다');
});

test('새 저장 · 예전 저장은 1단계에서 시작', () => {
  const s = createInitialState(NOW, { seed: 'field-seed' });
  assert.deepEqual(s.field, { stage: 1, kills: 0, best: 1, clears: 0, xpAcc: 0, total: 0, scale: 2 });
  const old = fresh();
  delete old.field;
  const m = migrate(JSON.parse(JSON.stringify(old)), NOW);
  assert.equal(m.field.stage, 1);
  assert.equal(fieldProgress(m).target, FIELD_KILL_TARGET);
  const bad = migrate({ ...JSON.parse(JSON.stringify(old)), field: { stage: 99, kills: 1e9, best: -3, rate: { kpm: 9 } } }, NOW);
  assert.equal(bad.field.stage, 10);
  assert.equal(bad.field.kills, fieldStage(10).target);
  assert.equal(bad.field.best, 10);
  assert.equal(bad.field.rate, undefined, '예전 화면 평균 속도는 버린다');
});

test('1분 처치 = 1분 피해(평타 + 스킬, 스킬은 범위만큼 여러 마리) ÷ 몬스터 평균 체력', () => {
  const stats = { atk: 100, critChance: 0, critMult: 2, aspd: 0, attack: { cd: 1, mult: 1 }, autos: [{ cd: 6, mult: 3, reach: 60 }], multicast: 0 };
  const mons = [{ hp: 1000, def: 0 }, { hp: 3000, def: 0 }];
  const r = killsPerMinuteByDamage(stats, mons);
  assert.equal(r.basic, 60 * 100);
  assert.equal(skillTargets({ reach: 60 }), 2);
  assert.equal(r.skills, 10 * 2 * 300, '쿨 6초 → 1분 10번 × 2마리 × 300');
  assert.equal(r.dmg, 6000 + 6000);
  assert.equal(r.byDamage, 12000 / 2000);
  // 치명타 기대값 · 방어
  const c = killsPerMinuteByDamage({ ...stats, autos: [], critChance: 0.5 }, [{ hp: 100, def: 20 }]);
  assert.equal(c.basic, 60 * (100 * 1.5 - 10));
});

test('방치 사냥: 화면과 상관없이 지난 시간(분)만큼 계산값으로 처치 · 경험치 · 골드', () => {
  let s = fresh();
  const kpm = fieldRate(s).kpm;
  assert.ok(kpm > 0);
  let r = act(s, 'system/tick', {}, NOW + 30 * 1000); // 1분이 안 지나면 그대로
  assert.equal(r.state.field.total, 0);
  r = act(s, 'system/tick', {}, NOW + 90 * MIN);
  s = r.state;
  assert.equal(s.field.at, NOW + 90 * MIN);
  assert.ok(Math.abs(s.field.total - kpm * 90) <= kpm * 90 * 0.25 + 2, `90분 ${s.field.total} ≈ ${kpm * 90}`);
  assert.ok(s.stats.slimesDefeated === s.field.total);
  assert.ok(s.hero.gold > 30 && s.daily.coins > 0);
  assert.ok(s.hero.level > 1 || s.hero.xp > 0);
  const ev = r.events.find((e) => e.type === 'fieldIdle');
  assert.ok(ev && ev.sec === 90 * 60 && ev.kills === s.field.total);
  // 한 번에 정산하는 시간은 최대 ACCRUE_MAX_MIN
  const t = fresh();
  const far = act(t, 'system/tick', {}, NOW + (ACCRUE_MAX_MIN + 5000) * MIN).state;
  assert.equal(far.field.at, NOW + (ACCRUE_MAX_MIN + 5000) * MIN);
  // 첫 정산 전(예전 저장)은 시각만 잡는다
  const u = createInitialState(NOW, { seed: 'x' });
  assert.equal(act(u, 'system/tick', {}, NOW + HOUR).state.field.total, 0);
});

test('화면에 보이는 동안: 실제로 잡은 수가 계산값보다 많으면 그 차이만큼 더 (적으면 계산값 그대로)', () => {
  let s = fresh();
  const kpm = fieldRate(s).kpm;
  // 60초 동안 화면에서 계산값보다 100마리 더
  const more = Math.ceil(kpm) + 100;
  s = act(s, 'battle/report', { kills: more, fieldKills: more, visSec: 60, stage: 1 }).state;
  assert.ok(Math.abs(s.field.kills - (more - kpm)) <= 1, `${s.field.kills}`);
  const k1 = s.field.kills;
  // 계산값보다 적게 잡았으면 더하지 않는다 (시간 몫은 엔진이 이미 정산)
  s = act(s, 'battle/report', { kills: 1, fieldKills: 1, visSec: 600, stage: 1 }).state;
  assert.equal(s.field.kills, k1);
  // 다른 단계 · 시간 없는 보고는 무시
  s = act(s, 'battle/report', { kills: 50, fieldKills: 50, visSec: 1, stage: 2 }).state;
  s = act(s, 'battle/report', { kills: 50, fieldKills: 50, stage: 1 }).state;
  assert.equal(s.field.kills, k1);
  // 목표에서 멈춘다
  s.field.kills = FIELD_KILL_TARGET - 2;
  s = shown(s, 10).state;
  assert.ok(s.field.kills === FIELD_KILL_TARGET || s.field.stage === 2);
});

test('처치 경험치: 100마리당 단계 값, 소수는 모아서 (1단계 20마리 = 1)', () => {
  let s = fresh();
  const xp0 = s.hero.xp;
  const per = xpPerKill(fieldStage(1));
  const n = Math.round(0.5 / per);
  let r = shown(s, n);
  s = r.state;
  const got = s.hero.xp - xp0 + s.field.xpAcc;
  assert.ok(Math.abs(got - (n - fieldRate(fresh()).kpm / 60) * per) < 0.05, `${got}`);
  assert.ok(s.field.xpAcc < 1);
});

test('동전 하루 상한은 단계가 오를수록 크다', () => {
  const s1 = shown(fresh(), 50000).state;
  assert.equal(s1.daily.coins, fieldStage(1).coinCap);
  const t = fresh();
  t.field.stage = 6;
  const s6 = shown(t, 50000).state;
  assert.equal(s6.daily.coins, fieldStage(6).coinCap);
  assert.ok(fieldStage(6).coinCap > fieldStage(1).coinCap);
});

test('장비 드랍: 단계 확률 · 장비 레벨(사냥터 단계 기준) · 등급 표 (10단계가 1단계보다 좋은 등급이 잦다)', () => {
  const roll = (stage, reports, per = 1000) => {
    let s = fresh();
    s.field.stage = stage;
    s.inventory = [];
    const items = [];
    for (let i = 0; i < reports; i++) {
      s.field.kills = 0;
      const r = shown(s, per, stage);
      s = r.state;
      for (const e of r.events) if (e.type === 'fieldLoot') items.push(...e.items);
      s.inventory = []; // 가방이 차지 않게
    }
    return { items, kills: reports * per };
  };
  const a = roll(1, 300);
  const b = roll(10, 300);
  const rate = (x) => x.items.length / x.kills;
  assert.ok(Math.abs(rate(a) - fieldStage(1).dropChance) < fieldStage(1).dropChance * 0.35, `1단계 드랍률 ${rate(a)}`);
  assert.ok(Math.abs(rate(b) - fieldStage(10).dropChance) < fieldStage(10).dropChance * 0.35, `10단계 드랍률 ${rate(b)}`);
  for (const it of a.items) {
    assert.equal(it.source, 'field');
    assert.ok(Math.abs(it.level - fieldStage(1).itemLevel) <= 2);
  }
  for (const it of b.items) assert.ok(Math.abs(it.level - fieldStage(10).itemLevel) <= 2);
  const rank = { common: 0, uncommon: 1, rare: 2, epic: 3, legendary: 4 };
  const good = (x) => x.items.filter((it) => rank[it.rarity] >= 2).length / Math.max(1, x.items.length);
  assert.ok(good(b) > good(a), `희귀 이상 비율 1단계 ${good(a)} · 10단계 ${good(b)}`);
  assert.ok(good(a) < 0.1, '1단계는 희귀 이상이 드물다');
  // 같은 처치 수 = 같은 드랍 (기기와 상관없이)
  assert.deepEqual(roll(3, 20).items.map((it) => it.name), roll(3, 20).items.map((it) => it.name));
});

test('단계 보스: 처치 수를 채운 뒤에만, 쓰러뜨리면 보상 상자와 함께 다음 단계 (화면 처치 · 자동 처치)', () => {
  let s = fresh();
  // 아직 처치 수가 모자라면 보스 처치 보고는 무시
  let r = act(s, 'battle/report', { kills: 1, stage: 1, boss: 1 });
  assert.equal(r.state.field.stage, 1);
  assert.ok(!r.events.some((e) => e.type === 'fieldStage'));
  s.field.kills = FIELD_KILL_TARGET;
  // 추천 전투력이 모자라면 처치 수를 채워도 보스 처치가 받아들여지지 않는다
  assert.ok(fieldStage(1).bossGrowth > 0);
  r = act(s, 'battle/report', { kills: 1, stage: 1, boss: 1 });
  assert.equal(r.state.field.stage, 1);
  // 장착 무기를 강화해 성장 점수를 채우면 풀린다
  const wpn = s.inventory.find((x) => x.id === s.hero.equipment.weapon);
  wpn.enh = { lv: 15, fails: 0, breaks: 3, awaken: 3 };
  assert.ok(growthScore(s) >= fieldStage(1).bossGrowth);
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
  assert.ok(rw && rw.item && rw.item.rarity !== 'common', '보스 상자는 고급 이상');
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
  t.hero.level = 3000;
  t.inventory.forEach((x) => { x.enh = { lv: 30, fails: 0, breaks: 3, awaken: 3 }; });
  t.inventory[0].sockets = [{ t: 'gem', color: 'ruby', tier: 3 }, { t: 'gem', color: 'ruby', tier: 3 }, { t: 'gem', color: 'ruby', tier: 3 }, { t: 'gem', color: 'ruby', tier: 3 }];
  // 10단계 보스 기준(80)을 넘기려면 갑옷도 키운다
  const arm = { ...structuredClone(t.inventory[0]), id: 'it_test_armor', slot: 'armor' };
  t.inventory.push(arm);
  t.hero.equipment.armor = arm.id;
  t.field.stage = 10;
  t.field.kills = fieldStage(10).target;
  r = act(t, 'battle/report', { boss: 10, stage: 10 });
  assert.equal(r.state.field.stage, 10);
  assert.equal(r.state.field.kills, 0);
  assert.equal(r.events.find((e) => e.type === 'fieldStage').final, true);
  // 방치 중: 목표를 채우면 보스가 나타나고, 쓰러뜨리는 데 걸리는 시간이 지나야 다음 단계
  const u = fresh();
  u.inventory.forEach((x) => { x.enh = { lv: 30, fails: 0, breaks: 3, awaken: 3 }; });
  u.field.kills = FIELD_KILL_TARGET - 1;
  u.hero.level = 3000; // 공격력 약 6,000
  const w0 = act(u, 'system/tick', {}, NOW + 2 * MIN);
  assert.equal(w0.state.field.stage, 1, '나타나자마자 이기지는 않는다');
  const w = act(w0.state, 'system/tick', {}, NOW + 5 * MIN);
  assert.equal(w.state.field.bossAt, undefined);
  assert.ok(w.state.field.stage >= 2, `자동 처치 ${w.state.field.stage}`);
  void RARITY_ORDER;
  void heroStats;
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
