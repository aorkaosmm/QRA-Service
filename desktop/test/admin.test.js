import { test } from 'node:test';
import assert from 'node:assert/strict';

import { setAdminEnabled, createInitialState, applyAction, migrate, isAdmin, ADMIN_LIMITS } from '../src/core/engine.js';
setAdminEnabled(true);
import { heroStats, addXp } from '../src/core/progression.js';
import { baseItemStats, generateItem } from '../src/core/items.js';
import { baseById } from '../src/core/item-db.js';
import { createRng } from '../src/core/rng.js';
import { effectiveStats, enhanceCap, potLineCount } from '../src/core/forge.js';
import { JOBS } from '../src/core/jobs.js';
import { xpToNext, PITY } from '../src/core/constants.js';

const NOW = new Date(2026, 11, 3, 14, 0, 0).getTime();
// 방치 사냥(시간으로 정산)은 field-stages 테스트에서 따로 본다: 여기서는 끈다 (정산 시각을 먼 미래로)
const noIdle = (s) => { s.field.at = 9e14; return s; };
const fresh = () => noIdle(createInitialState(NOW, { seed: 'admin-seed' }));
const act = (s, type, payload = {}, now = NOW) => applyAction(s, { type, payload }, { now });
const KEY = '848715';
const admin = () => act(fresh(), 'admin/unlock', { key: KEY }).state;

test('관리자 키: 848715(앞뒤 공백 무시)로만 켜지고, 저장 · 초기화 뒤에도 유지', () => {
  const s = fresh();
  assert.equal(isAdmin(s), false);
  // 예전 키(Test)와 비슷한 숫자는 모두 거절
  for (const key of ['Test', 'test', 'tset', '84871', '8487150', '848 715', '']) {
    assert.throws(() => act(s, 'admin/unlock', { key }), /관리자 키가 맞지 않아요/);
  }
  assert.throws(() => act(s, 'admin/unlock', {}), /관리자 키가 맞지 않아요/);
  for (const key of [KEY, ` ${KEY} `, 848715]) {
    const r = act(s, 'admin/unlock', { key });
    assert.equal(isAdmin(r.state), true);
    assert.deepEqual(r.events.find((e) => e.type === 'admin'), { type: 'admin', on: true, first: true });
  }
  const on = admin();
  assert.equal(on.admin.since, NOW);
  assert.equal(on.log[0].kind, 'admin');
  // 다시 넣어도 처음 켠 시각 유지
  assert.equal(act(on, 'admin/unlock', { key: KEY }, NOW + 5000).state.admin.since, NOW);
  // 저장 파일(JSON)을 다시 읽어도, 초기화해도 관리자
  assert.equal(isAdmin(migrate(JSON.parse(JSON.stringify(on)), NOW)), true);
  assert.equal(isAdmin(act(on, 'data/reset').state), true);
  // 끄기
  const off = act(on, 'admin/lock').state;
  assert.equal(isAdmin(off), false);
  assert.throws(() => act(off, 'admin/lock'), /이미 꺼져/);
  assert.equal(migrate({ ...JSON.parse(JSON.stringify(off)), admin: { on: false } }, NOW).admin, null);
  // 예전 키로 켜 둔 관리자 모드(키 지문 없음 · 다른 키 지문)는 저장 데이터를 읽을 때 꺼진다
  const saved = JSON.parse(JSON.stringify(on));
  assert.equal(migrate({ ...saved, admin: { on: true, since: NOW } }, NOW).admin, null);
  assert.equal(migrate({ ...saved, admin: { ...saved.admin, key: 'old-key' } }, NOW).admin, null);
  assert.deepEqual(migrate(saved, NOW).admin, saved.admin);
});

test('관리자가 아니면 편집 동작은 모두 거절', () => {
  const s = fresh();
  for (const [type, payload] of [
    ['admin/hero', { level: 50 }], ['admin/job', { id: 'warrior' }], ['admin/gems', { gems: { ruby: 9 } }],
    ['admin/item', { slot: 'weapon', rarity: 'legendary' }], ['admin/itemDelete', { id: s.inventory[0].id }],
    ['admin/equip', { id: s.inventory[0].id }], ['admin/progress', { raidTickets: 9 }], ['admin/stats', { patch: { faints: 1 } }],
    ['admin/heal', {}], ['admin/replace', { state: s }],
  ]) {
    assert.throws(() => act(s, type, payload), /관리자 모드에서만/, type);
  }
});

test('용사: 이름 · 레벨 · 경험치 · 골드를 그대로 정한다 (레벨 보상 없이, 다음 레벨부터 보상)', () => {
  const s = admin();
  const r = act(s, 'admin/hero', { name: '  테스터  ', level: 60, xp: 9999999, gold: 1234567 });
  const h = r.state.hero;
  assert.equal(r.state.profile.name, '테스터');
  assert.equal(h.level, 60);
  assert.equal(h.maxLevelReached, 60);
  assert.equal(h.xp, xpToNext(60) - 1); // 다음 레벨 바로 전까지
  assert.equal(h.gold, 1234567);
  assert.equal(r.state.inventory.length, s.inventory.length); // 레벨 달성 상자 없음
  assert.ok(r.events.some((e) => e.type === 'adminSaved' && e.what === 'hero'));
  // 범위 밖 값은 잘라 낸다
  const big = act(r.state, 'admin/hero', { level: 5000, gold: -5 }).state;
  assert.equal(big.hero.level, ADMIN_LIMITS.level);
  assert.equal(big.hero.gold, 0);
  assert.throws(() => act(r.state, 'admin/hero', { name: '   ' }), /이름을 입력/);
  // 레벨을 낮추면 경험치도 그 레벨에 맞게
  const low = act(r.state, 'admin/hero', { level: 2 }).state;
  assert.equal(low.hero.level, 2);
  assert.ok(low.hero.xp < xpToNext(2));
  // 정한 레벨 다음부터는 평소처럼 레벨 업 (임무 완료로)
  const lv = act(r.state, 'admin/hero', { level: 7, xp: xpToNext(7) - 1 }).state;
  const todo = lv.tasks[0];
  const done = act(lv, 'task/toggle', { id: todo.id });
  const up = done.events.find((e) => e.type === 'levelUp');
  assert.equal(up.level, 8);
  assert.ok(up.gold > 0);
});

test('직업: 고른 직업까지의 전직 경로 전체 · 초보자로 · 없는 직업은 거절', () => {
  const s = admin();
  const third = Object.values(JOBS).find((j) => j.tier === 3);
  const r = act(s, 'admin/job', { id: third.id });
  assert.equal(r.state.job.path.length, 3);
  assert.equal(r.state.job.path[2], third.id);
  assert.equal(JOBS[r.state.job.path[1]].id, third.parent);
  assert.equal(JOBS[r.state.job.path[0]].tier, 1);
  assert.equal(r.state.hero.level, 1); // 레벨 조건 없음
  assert.equal(r.state.hero.gold, s.hero.gold); // 비용 없음
  assert.equal(heroStats(r.state).job.id, third.id);
  assert.equal(act(r.state, 'admin/job', { id: null }).state.job.path.length, 0);
  assert.equal(act(r.state, 'admin/job', { id: 'mage' }).state.job.path.join(), 'mage');
  assert.throws(() => act(s, 'admin/job', { id: 'nope' }), /직업을 찾을 수 없어요/);
  // 저장 파일을 다시 읽어도 경로가 맞다
  assert.equal(migrate(JSON.parse(JSON.stringify(r.state)), NOW).job.path.join(), r.state.job.path.join());
});

test('보석: 색마다 개수를 정한다 (범위 안으로)', () => {
  const s = admin();
  const r = act(s, 'admin/gems', { gems: { ruby: 500, amethyst: -3, topaz: '42', nope: 9 } }).state;
  assert.equal(r.gems.ruby, 500);
  assert.equal(r.gems.amethyst, 0);
  assert.equal(r.gems.topaz, 42);
  assert.equal(r.gems.nope, undefined);
  assert.equal(r.gems.emerald, 0);
  assert.equal(act(r, 'admin/gems', { gems: { ruby: 1e9 } }).state.gems.ruby, ADMIN_LIMITS.gems);
});

test('장비 만들기: 기준 능력치 · +30(돌파 자동) · 각성 · 잠재능력 · 장착, 다시 고치기 · 지우기', () => {
  const s = act(admin(), 'admin/job', { id: 'warrior' }).state;
  const made = act(s, 'admin/item', {
    slot: 'weapon', weaponType: 'bow', rarity: 'legendary', level: 50, name: '테스트 활',
    enh: { lv: 30, breaks: 0, awaken: 3 }, pot: { grade: 'legendary' }, equip: true,
  });
  const st = made.state;
  const it = st.inventory.find((x) => x.name === '테스트 활');
  assert.ok(it);
  assert.equal(it.source, 'admin');
  assert.equal(it.weaponType, 'bow');
  assert.equal(it.level, 50);
  const base = baseItemStats({ slot: 'weapon', rarity: 'legendary', level: 50, weaponType: 'bow' });
  for (const k of ['atk', 'def', 'hp', 'luck']) assert.equal(it[k], base[k], k);
  assert.deepEqual(it.enh, { lv: 30, fails: 0, breaks: 3, awaken: 3 }); // +30에는 돌파 3번이 필요
  assert.equal(enhanceCap(it), 30);
  assert.equal(it.pot.grade, 'legendary');
  assert.equal(it.pot.lines.length, potLineCount(it)); // 2단계 각성부터 4줄
  assert.equal(it.pot.lines.length, 4);
  // 전사인데 활도 장착 (관리자는 직업 무기 제한 없음)
  assert.equal(st.hero.equipment.weapon, it.id);
  assert.ok(made.events.some((e) => e.type === 'equip'));
  assert.ok(made.events.some((e) => e.type === 'adminSaved' && e.created));
  assert.ok(heroStats(st).atk > heroStats(s).atk);
  assert.equal(st.inventory.length, s.inventory.length + 1);

  // 고치기: 부위를 망토로 → 무기 칸은 비고 무기 종류는 사라진다. 능력치 · 잠재 줄 직접
  const fix = act(st, 'admin/item', {
    id: it.id, slot: 'cape', rarity: 'epic', name: '  고친   망토 ', atk: 7, def: '', hp: 3, luck: 1e9, locked: true, raid: 4,
    enh: { lv: 12, breaks: 0, awaken: 0 }, pot: { grade: 'unique', lines: [{ k: 'crit', v: 9 }, { k: 'bad', v: 1 }, { k: 'gold', v: 0 }] },
  }).state;
  const f = fix.inventory.find((x) => x.id === it.id);
  assert.equal(f.slot, 'cape');
  assert.equal(f.weaponType, undefined);
  assert.equal(fix.hero.equipment.weapon, null);
  assert.equal(f.rarity, 'epic');
  assert.equal(f.name, '고친 망토');
  assert.equal(f.atk, 7);
  assert.equal(f.def, it.def); // 빈 칸은 그대로
  assert.equal(f.hp, 3);
  assert.equal(f.luck, ADMIN_LIMITS.stat);
  assert.equal(f.locked, true);
  assert.equal(f.raid, 4);
  assert.deepEqual(f.enh, { lv: 12, fails: 0, breaks: 0, awaken: 0 });
  assert.deepEqual(f.pot, { grade: 'unique', lines: [{ k: 'crit', v: 9, g: 'unique' }, { k: 'gold', v: 1, g: 'unique' }] });
  assert.equal(effectiveStats(f).atk > 7, true); // 강화 보너스 반영
  // 부위 · 등급이 바뀌면 바탕 · 옵션도 망토(영웅)에 맞게 새로 (세트 표시는 사라진다)
  assert.ok(it.base && baseById(it.base).slot === 'weapon');
  assert.equal(baseById(f.base).slot, 'cape');
  assert.equal(f.set, undefined);
  assert.equal(f.uid, undefined);
  assert.ok(f.mods.filter((m) => m.a === 'p' || m.a === 's').length >= 3); // 영웅 = 접두 · 접미 3~6개
  // 부위 · 등급을 그대로 두고 고치면 옵션은 그대로
  const same = act(fix, 'admin/item', { id: it.id, slot: 'cape', rarity: 'epic', weaponType: 'sword', level: 60 }).state.inventory.find((x) => x.id === it.id);
  assert.deepEqual(same.mods, f.mods);
  assert.equal(same.base, f.base);
  assert.equal(same.name, '고친 망토');
  // 강화 · 잠재 없애기, 레이드 표시 없애기
  const plain = act(fix, 'admin/item', { id: it.id, enh: { lv: 0, breaks: 0, awaken: 0 }, pot: null, raid: 0 }).state.inventory.find((x) => x.id === it.id);
  assert.equal(plain.enh, undefined);
  assert.equal(plain.pot, undefined);
  assert.equal(plain.raid, undefined);

  // 지우기: 장착 중이면 칸도 비운다
  const eq = act(fix, 'admin/equip', { id: it.id }).state;
  assert.equal(eq.hero.equipment.cape, it.id);
  const del = act(eq, 'admin/itemDelete', { ids: [it.id, 'nope'] });
  assert.equal(del.state.hero.equipment.cape, null);
  assert.equal(del.state.inventory.some((x) => x.id === it.id), false);
  assert.equal(del.events.find((e) => e.what === 'itemDelete').count, 1);
  assert.throws(() => act(eq, 'admin/itemDelete', {}), /지울 장비/);
  assert.throws(() => act(eq, 'admin/item', { id: 'nope', name: 'x' }), /장비를 찾을 수 없어요/);
});

test('장비 만들기: 능력치를 직접 주면 그 값, 가방이 가득 차면 거절', () => {
  const s = admin();
  const r = act(s, 'admin/item', { slot: 'armor', rarity: 'rare', level: 3, atk: 1, def: 2, hp: 3, luck: 4 }).state;
  const it = r.inventory[r.inventory.length - 1];
  assert.deepEqual([it.atk, it.def, it.hp, it.luck], [1, 2, 3, 4]);
  assert.equal(it.weaponType, undefined);
  assert.ok(it.name.length > 0); // 이름을 안 주면 그 부위 · 등급의 이름
  const full = structuredClone(r);
  while (full.inventory.length < 300) full.inventory.push({ ...it, id: `x${full.inventory.length}` });
  assert.throws(() => act(full, 'admin/item', { slot: 'cape' }), /가방이 가득/);
});

test('기준 능력치는 드롭 장비 능력치 범위의 가운데 값', () => {
  assert.deepEqual(baseItemStats({ slot: 'weapon', rarity: 'legendary', level: 10 }), { atk: 32, def: 0, hp: 0, luck: 5 });
  assert.deepEqual(baseItemStats({ slot: 'armor', rarity: 'common', level: 1 }), { atk: 0, def: 2, hp: 9, luck: 0 });
  // 무작위 장비(바탕 · 옵션에 따라 흔들림)의 평균이 기준 근처
  const b = baseItemStats({ slot: 'helmet', rarity: 'epic', level: 40 });
  let def = 0;
  for (let i = 0; i < 300; i++) {
    const it = generateItem(createRng(`base|${i}`), { level: 40, rarity: 'epic', slot: 'helmet' });
    def += it.def;
  }
  assert.ok(Math.abs(def / 300 - b.def) <= b.def * 0.15, `${def / 300} vs ${b.def}`);
});

test('던전 · 레이드 · 필드 보스 · 동전 · 천장 되돌리기', () => {
  let s = admin();
  s = act(s, 'admin/progress', { raidTickets: 7 }).state;
  assert.equal(s.raid.tickets, 7);
  assert.equal(act(s, 'admin/progress', { raidTickets: 500 }).state.raid.tickets, ADMIN_LIMITS.raidTickets);
  // 레이드 진행 중 → 취소
  s.raid.session = { tier: 1, startedAt: NOW, fightAt: NOW + 4000, cp: 1, party: [] };
  s = act(s, 'admin/progress', { cancelRaid: true }).state;
  assert.equal(s.raid.session, null);
  // 요일 던전 오늘 시간 · 사냥 중이면 지금부터 다시
  s.dungeon.usedSec = 1800;
  s.dungeon.activeSince = NOW - 600000;
  s = act(s, 'admin/progress', { resetDungeon: true }, NOW + 1000).state;
  assert.equal(s.dungeon.usedSec, 0);
  assert.equal(s.dungeon.activeSince, NOW + 1000);
  // 필드 보스 오늘 입장 기록 지우기 · 동전 한도
  s.fieldBoss = { day: '2026-12-03', enteredAt: NOW, enteredSec: 4, cp: 10, party: [], result: { rank: 1 } };
  s.daily.coins = 60;
  s = act(s, 'admin/progress', { resetFieldBoss: true, resetCoins: true }).state;
  assert.equal(s.fieldBoss.enteredAt, null);
  assert.equal(s.fieldBoss.result, null);
  assert.equal(s.daily.coins, 0);
  // 천장 (보장 직전까지만)
  s = act(s, 'admin/progress', { pity: { sinceEpic: 999, sinceLegendary: 5 } }).state;
  assert.equal(s.pity.sinceEpic, PITY.epic - 1);
  assert.equal(s.pity.sinceLegendary, 5);
});

test('모험 기록 · 체력 회복 · 저장 데이터 통째로 바꾸기', () => {
  const s = admin();
  const r = act(s, 'admin/stats', { patch: { slimesDefeated: 777, faints: -1, unknown: 5 } }).state;
  assert.equal(r.stats.slimesDefeated, 777);
  assert.equal(r.stats.faints, 0);
  assert.equal(r.stats.unknown, undefined);
  assert.deepEqual(act(s, 'admin/heal').events.map((e) => e.type), ['potion']);
  // 통째로 바꿔도 관리자 모드는 그대로, 형식이 틀리면 거절
  const other = createInitialState(NOW, { seed: 'other' });
  other.hero.level = 33;
  const rep = act(s, 'admin/replace', { state: JSON.parse(JSON.stringify(other)) });
  assert.equal(rep.state.hero.level, 33);
  assert.equal(rep.state.profile.seed, 'other');
  assert.equal(isAdmin(rep.state), true);
  assert.ok(rep.events.some((e) => e.type === 'replaced'));
  assert.throws(() => act(s, 'admin/replace', { state: { nope: 1 } }), /저장 데이터 형식/);
  // 경험치를 더해도 레벨 계산은 평소대로
  const h = { level: 1, xp: 0 };
  addXp(h, xpToNext(1));
  assert.equal(h.level, 2);
});

test('최대 체력이 늘어나는 관리자 편집이면 필드 용사 체력도 가득 (물약 연출 한 번)', () => {
  const s = admin();
  const types = (r) => r.events.map((e) => e.type);
  // 레벨을 올리면 최대 체력이 늘어 → potion
  const up = act(s, 'admin/hero', { level: 40 });
  assert.ok(types(up).includes('potion'));
  // 골드만 바꾸면 체력 그대로 → 없음
  assert.ok(!types(act(up.state, 'admin/hero', { gold: 10 })).includes('potion'));
  // 레벨을 낮춰도(최대 체력 감소) 없음
  assert.ok(!types(act(up.state, 'admin/hero', { level: 3 })).includes('potion'));
  // 체력 직업으로 바꾸면 potion
  const tank = Object.values(JOBS).find((j) => j.bonus && j.bonus.hp > 0);
  assert.ok(types(act(up.state, 'admin/job', { id: tank.id })).includes('potion'));
  // 갑옷을 만들어 장착하면 potion, heal: false 면 생략
  assert.ok(types(act(up.state, 'admin/item', { slot: 'armor', rarity: 'legendary', equip: true })).includes('potion'));
  const quiet = act(up.state, 'admin/item', { slot: 'armor', rarity: 'legendary', equip: true, heal: false });
  assert.ok(!types(quiet).includes('potion'));
  assert.ok(types(quiet).includes('equip'));
  // 장착 안 하고 만들기만 하면 없음
  assert.ok(!types(act(up.state, 'admin/item', { slot: 'helmet', rarity: 'epic' })).includes('potion'));
});
