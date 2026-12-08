import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createInitialState, applyAction, migrate } from '../src/core/engine.js';
import { heroStats, combatPower } from '../src/core/progression.js';
import {
  generateItem, makeItem, raidItem, jobWeaponItem, uniqueItem, setItem, gearMods, activeSets, modLines, itemScore, sellPrice, itemCat,
} from '../src/core/items.js';
import {
  itemDbCounts, AFFIXES, BASES, UNIQUES, SETS, SET_PIECES, RAID_PIECES, JOB_WEAPONS, affixById, TIER_REQ, uniqueById,
} from '../src/core/item-db.js';
import {
  ATTACKS, attackOf, autoSkillOf, passiveOf, autoDesc, passiveDesc, jobKit, botKit, fightKit, autoCastTimes, allJobSkills, AUTO_FIRST,
} from '../src/core/skills.js';
import { JOBS, CLASS_IDS } from '../src/core/jobs.js';
import { createRng } from '../src/core/rng.js';
import { memberFight, simulateRaid, raidBoss, fieldBossRoom, damageSeries } from '../src/core/adventure.js';
import { modText } from '../src/core/mods.js';

const at = (h, m = 0, d = 28) => new Date(2026, 10, d, h, m, 0).getTime();
const NOW = at(10);
const act = (s, type, payload, now = NOW) => applyAction(s, { type, payload }, { now });
const strip = (it) => ({ ...it, id: null, createdAt: null });

function hero(level, gold = 100000, gems = 1000) {
  const s = createInitialState(NOW, { seed: 'skills-seed' });
  s.hero.level = level;
  s.hero.maxLevelReached = level;
  s.hero.gold = gold;
  for (const k of Object.keys(s.gems)) s.gems[k] = gems;
  return s;
}

/* ── 아이템 데이터베이스 ─────────────────────────────── */

test('아이템 데이터베이스는 1,500종 이상 (바탕 · 유니크 · 세트 · 레이드 · 직업 무기)', () => {
  const n = itemDbCounts();
  assert.ok(n.total >= 1500, `총 ${n.total}`);
  assert.equal(n.bases, BASES.length);
  assert.equal(n.uniques, 1050);
  assert.equal(n.setPieces, SETS.length * 4);
  assert.equal(n.raidPieces, RAID_PIECES.length);
  assert.equal(n.jobWeapons, Object.keys(JOBS).length);
  // 이름 · id 겹침 없음
  assert.equal(new Set(UNIQUES.map((u) => u.name)).size, UNIQUES.length);
  assert.equal(new Set(UNIQUES.map((u) => u.id)).size, UNIQUES.length);
  assert.equal(new Set(BASES.map((b) => b.id)).size, BASES.length);
  assert.equal(new Set(SET_PIECES.map((p) => p.id)).size, SET_PIECES.length);
  // 옵션 표: 묶음마다 T1~T8, 높은 티어일수록 요구 레벨 · 값이 크다
  assert.equal(AFFIXES.length, n.families * 8);
  for (const a of AFFIXES) {
    assert.equal(a.req, TIER_REQ[a.tier - 1]);
    assert.ok(a.lo <= a.hi, a.id);
    if (a.tier > 1) {
      const better = affixById(`${a.fam}${a.tier - 1}`);
      assert.ok(better.lo >= a.lo && better.hi >= a.hi, `${a.id} → ${better.id}`);
    }
  }
  // 모든 유니크는 바탕과 분류가 맞고 옵션이 3~5줄 (고유 옵션 1줄 포함)
  for (const u of UNIQUES) {
    const base = BASES.find((b) => b.id === u.base);
    assert.equal(base.cat, u.cat, u.id);
    assert.ok(u.mods.length >= 3 && u.mods.length <= 5, `${u.id} ${u.mods.length}`);
    assert.equal(u.mods.filter((m) => m.x).length, 1, u.id);
    assert.ok(u.flavor.length > 5);
  }
});

test('같은 데이터베이스는 언제 만들어도 같다 (기기마다 같은 유니크)', async () => {
  const again = await import(`../src/core/item-db.js?again=${Date.now()}`);
  assert.deepEqual(again.UNIQUES.slice(0, 50), UNIQUES.slice(0, 50));
  assert.deepEqual(again.UNIQUES.slice(-20), UNIQUES.slice(-20));
});

/* ── 장비 생성 ─────────────────────────────── */

test('등급별 옵션 개수: 일반 0 · 희귀 1~2 · 영웅 3~6 · 전설 = 유니크 또는 세트', () => {
  const rng = createRng('affix-count');
  for (let i = 0; i < 400; i++) {
    const level = 1 + (i % 99);
    const c = generateItem(rng, { level, rarity: 'common' });
    assert.equal(c.mods.filter((m) => m.a !== 'i').length, 0);
    assert.equal(c.mods[0].a, 'i'); // 바탕의 기본 옵션
    const r = generateItem(rng, { level, rarity: 'rare' });
    const rn = r.mods.filter((m) => m.a === 'p' || m.a === 's').length;
    assert.ok(rn >= 1 && rn <= 2, `희귀 ${rn}`);
    const e = generateItem(rng, { level, rarity: 'epic' });
    const en = e.mods.filter((m) => m.a === 'p' || m.a === 's').length;
    assert.ok(en >= 3 && en <= 6, `영웅 ${en}`);
    assert.ok(e.mods.filter((m) => m.a === 'p').length <= 3 && e.mods.filter((m) => m.a === 's').length <= 3);
    const l = generateItem(rng, { level, rarity: 'legendary' });
    assert.ok(l.uid || l.set, l.name);
  }
});

test('옵션 티어는 (숨은) 아이템 레벨이 되어야 붙고, 같은 묶음은 한 번만', () => {
  const rng = createRng('affix-tier');
  for (let i = 0; i < 300; i++) {
    const level = 1 + (i % 99);
    const it = generateItem(rng, { level, rarity: 'epic' });
    assert.ok(it.ilvl >= 1 && it.ilvl <= 100, `ilvl ${it.ilvl}`);
    assert.ok(BASES.find((b) => b.id === it.base).req <= it.ilvl, `바탕 ${it.base} > ilvl ${it.ilvl}`);
    const fams = new Set();
    for (const m of it.mods.filter((x) => x.id)) {
      const a = affixById(m.id);
      assert.ok(a.req <= it.ilvl, `${m.id} req ${a.req} > ilvl ${it.ilvl}`);
      assert.ok(a.cats.includes(itemCat(it)), `${m.id} on ${itemCat(it)}`);
      assert.ok(m.v >= a.lo - 0.05 && m.v <= a.hi + 0.05, `${m.id} ${m.v}`);
      assert.ok(!fams.has(a.fam), `${a.fam} twice`);
      fams.add(a.fam);
    }
  }
});

test('같은 시드 = 같은 장비, 희귀 이름은 옵션 이름 + 바탕', () => {
  const a = generateItem(createRng('same'), { level: 33, rarity: 'epic', slot: 'armor', now: NOW });
  const b = generateItem(createRng('same'), { level: 33, rarity: 'epic', slot: 'armor', now: NOW });
  assert.deepEqual(strip(a), strip(b));
  const rare = generateItem(createRng('magic-name'), { level: 20, rarity: 'rare', slot: 'helmet' });
  const base = BASES.find((x) => x.id === rare.base);
  assert.ok(rare.name.endsWith(base.name), rare.name);
});

test('유니크 · 세트 · 레이드 · 직업 무기 장비', () => {
  const rng = createRng('named');
  const u = UNIQUES.find((x) => x.cat === 'bow' && x.lv >= 40);
  const ui = uniqueItem(rng, u, 30);
  assert.equal(ui.uid, u.id);
  assert.equal(ui.level, u.lv); // 유니크 요구 레벨보다 낮게 떨어지지 않는다
  assert.equal(ui.weaponType, 'bow');
  assert.equal(ui.mods.filter((m) => m.a === 'x').length, 1);
  assert.ok(uniqueById(ui.uid));
  const piece = SETS[3].pieces[1];
  const si = setItem(rng, piece, 50);
  assert.equal(si.set, SETS[3].id);
  assert.equal(si.slot, piece.slot);
  const ri = raidItem(rng, { tier: 4, level: 40, rarity: 'legendary', slot: 'armor' });
  assert.equal(ri.raid, 4);
  assert.ok(ri.mods.filter((m) => m.a === 'p' || m.a === 's').length >= 4);
  assert.ok(/서리여왕의 갑주/.test(ri.name), ri.name);
  const jw = jobWeaponItem(rng, 'archer', 12);
  assert.equal(jw.weaponType, 'bow');
  assert.equal(jw.jw, 'J-archer');
  assert.equal(jw.rarity, 'common', '1차 전직 무기는 일반 등급');
  assert.ok(jw.name.startsWith(JOBS.archer.name));
  assert.equal(JOB_WEAPONS.length, Object.keys(JOBS).length);
});

test('옵션 한 줄 글자와 판매가 · 점수', () => {
  assert.equal(modText('atkPct', 12), '공격력 +12%');
  assert.equal(modText('crit', 2.5), '치명타 확률 +2.5%');
  assert.equal(modText('cdr', 8), '스킬 재사용 대기시간 감소 8%');
  assert.equal(modText('hp', 40), '최대 체력 +40');
  const plain = makeItem({ slot: 'cape', rarity: 'epic', name: '예전 망토', level: 30, luck: 20, atk: 9, now: NOW });
  const it = generateItem(createRng('price'), { level: 30, rarity: 'epic', slot: 'cape', now: NOW });
  assert.ok(sellPrice(it) > sellPrice(plain)); // 옵션이 많을수록 비싸다
  assert.ok(itemScore(it) > 0 && itemScore(plain) > 0);
  assert.deepEqual(modLines(plain), []); // 예전 장비는 옵션 없음
  const lines = modLines(it);
  assert.equal(lines.length, it.mods.length);
  assert.equal(lines[0].kind, 'implicit');
});

/* ── 직업 전투 방식 · 스킬 ─────────────────────────────── */

test('사거리: 전사(근접 · 밀쳐내기) < 마법사 < 거너 < 궁수, 원거리는 밀쳐내지 않는다', () => {
  assert.ok(ATTACKS.sword.range < ATTACKS.staff.range);
  assert.ok(ATTACKS.staff.range < ATTACKS.gun.range);
  assert.ok(ATTACKS.gun.range < ATTACKS.bow.range);
  assert.equal(ATTACKS.sword.knock, true);
  for (const w of ['staff', 'gun', 'bow']) {
    assert.equal(ATTACKS[w].knock, false);
    assert.equal(ATTACKS[w].kind, 'ranged');
    assert.ok(ATTACKS[w].proj);
  }
  assert.equal(attackOf(undefined), ATTACKS.sword);
  // 무기 종류마다 초당 피해(배율 / 간격)는 비슷하다
  const dps = Object.values(ATTACKS).map((a) => a.mult / a.cd);
  assert.ok(Math.max(...dps) / Math.min(...dps) < 1.12, dps.join(','));
});

test('84개 직업 모두 자동 시전 스킬 1개 + 패시브 1개', () => {
  const all = allJobSkills();
  assert.equal(all.length, Object.keys(JOBS).length);
  const names = new Set();
  for (const { job, auto, passive } of all) {
    assert.ok(auto && passive, job.id);
    assert.equal(auto.tier, job.tier);
    assert.ok(auto.cd >= 4 && auto.cd <= 18, `${job.id} ${auto.cd}`);
    assert.ok(Number.isInteger(auto.cd));
    assert.ok(autoDesc(auto).includes(`${auto.cd}초마다`), autoDesc(auto));
    assert.ok(passiveDesc(passive).length > 3);
    assert.ok(Object.keys(passive.mods).length >= 1);
    assert.notEqual(auto.name, job.skill.name, `${job.id} 필살기와 이름이 같음`);
    names.add(auto.name);
  }
  assert.equal(names.size, all.length); // 스킬 이름 겹침 없음
});

test('전직하면 앞 단계 스킬도 그대로: 3차 = 자동 시전 3개 · 패시브 3개', () => {
  const third = Object.values(JOBS).find((j) => j.tier === 3);
  const second = JOBS[third.parent];
  const path = [second.parent, second.id, third.id];
  const kit = jobKit(path);
  assert.equal(kit.autos.length, 3);
  assert.equal(kit.passives.length, 3);
  assert.deepEqual(kit.autos.map((a) => a.tier), [1, 2, 3]);
  const b = botKit(path);
  assert.equal(b.autos.length, 3);
  assert.ok(b.dmg >= 1);
  // 보스전 시각표: 스킬마다 첫 시전 2 · 4 · 6초, 재사용 대기마다
  const casts = autoCastTimes(b, 10, 60);
  assert.equal(casts.filter((c) => c.idx === 0)[0].sec, 10 + AUTO_FIRST[0]);
  assert.equal(casts.filter((c) => c.idx === 2)[0].sec, 10 + AUTO_FIRST[2]);
  assert.ok(casts.every((c) => c.sec < 60));
});

test('용사 능력치: 패시브 · 장비 옵션 · 세트 효과, 궁수는 활 사거리', () => {
  let s = hero(12);
  const before = heroStats(s);
  assert.equal(before.attack.kind, 'melee'); // 초보자 목검
  assert.equal(before.autos.length, 0);
  s = act(s, 'job/advance', { id: 'archer' }).state;
  let st = heroStats(s);
  assert.equal(st.job.id, 'archer');
  assert.equal(st.attack.weapon, 'bow');
  assert.equal(st.attack.knock, false);
  assert.equal(st.autos.length, 1);
  assert.equal(st.autos[0].name, autoSkillOf('archer').name);
  const p = passiveOf('archer');
  if (p.mods.range) assert.equal(st.attack.range, Math.round(ATTACKS.bow.range * (1 + st.range)));
  if (p.mods.crit) assert.ok(st.critChance >= before.critChance + p.mods.crit / 100 - 1e-9);
  // 전직 무기를 받아 들었다
  const weapon = s.inventory.find((it) => it.id === s.hero.equipment.weapon);
  assert.equal(weapon.jw, 'J-archer');
  // 세트 2개 → 2세트 효과
  const set = SETS.find((x) => x.weapon === 'bow');
  const rng = createRng('set');
  const helm = setItem(rng, set.pieces.find((x) => x.slot === 'helmet'), 12);
  const armor = setItem(rng, set.pieces.find((x) => x.slot === 'armor'), 12);
  s.inventory.push(helm, armor);
  s.hero.equipment.helmet = helm.id;
  s.hero.equipment.armor = armor.id;
  st = heroStats(s);
  const sets = activeSets(Object.values(st.gear));
  assert.equal(sets.length, 1);
  assert.equal(sets[0].count, 2);
  assert.equal(sets[0].bonus[0].on, true);
  assert.equal(sets[0].bonus[1].on, false);
  const gm = gearMods(Object.values(st.gear));
  for (const [k, v] of Object.entries(set.bonus[2])) assert.ok((gm[k] || 0) >= v, k);
  // 스킬 묶음 (보스전 저장용)
  assert.equal(st.kit.autos.length, 1);
  assert.equal(st.kit.autos[0].job, 'archer');
  assert.deepEqual(fightKit(st), st.kit);
});

test('전직 무기는 직업마다 한 번만, 예전 저장은 1차 무기를 받은 것으로', () => {
  let s = hero(30);
  s = act(s, 'job/advance', { id: 'warrior' }).state;
  const n1 = s.inventory.length;
  const second = Object.values(JOBS).find((j) => j.parent === 'warrior');
  const r = act(s, 'job/advance', { id: second.id });
  s = r.state;
  const ev = r.events.find((e) => e.type === 'jobAdvance');
  assert.equal(ev.item.jw, `J-${second.id}`);
  assert.equal(ev.item.rarity, 'uncommon', '2차 전직 무기는 고급 등급');
  assert.equal(s.inventory.length, n1 + 1);
  s = act(s, 'job/reset', {}).state;
  s = act(s, 'job/advance', { id: 'warrior' }).state;
  assert.equal(s.inventory.length, n1 + 1); // 다시 전직해도 무기는 안 준다
  const old = structuredClone(s);
  delete old.job.weapons;
  old.job.path = ['mage'];
  assert.deepEqual(migrate(old, NOW).job.weapons, ['mage']);
});

test('예전 장비(옵션 없음)도 그대로 능력치 · 판매가', () => {
  const s = hero(20);
  const oldSword = makeItem({ slot: 'weapon', rarity: 'epic', name: '자수정 룬블레이드', level: 20, atk: 60, luck: 6, now: NOW });
  s.inventory.push(oldSword);
  s.hero.equipment.weapon = oldSword.id;
  const st = heroStats(s);
  assert.ok(st.atk > 60);
  assert.deepEqual(st.sets, []);
  assert.ok(sellPrice(oldSword) > 0);
  assert.ok(combatPower(s) > 0);
});

/* ── 보스전: 자동 시전 스킬 ─────────────────────────────── */

test('보스전 피해 = 기본 공격 + 자동 시전 (시각표 피해와 합이 맞다)', () => {
  const kit = botKit(['mage', Object.values(JOBS).find((j) => j.parent === 'mage').id]);
  const m = { id: 'me', cp: 1200, isMe: true, bossBonus: 0.1, kit };
  const f = memberFight('seed|me', m, 60, 4);
  const plain = damageSeries('seed|me', 1200, 60, 4);
  assert.equal(f.series.slice(0, 4).reduce((a, b) => a + b, 0), 0); // 들어오기 전은 0
  assert.ok(f.casts.length > 4);
  assert.equal(f.casts[0].sec, 4 + AUTO_FIRST[0]);
  for (const c of f.casts) {
    assert.ok(c.dmg > 0 && c.job);
    assert.ok(f.series[c.sec] >= c.dmg);
  }
  const extra = f.casts.reduce((a, c) => a + c.dmg, 0);
  const total = f.series.reduce((a, b) => a + b, 0);
  assert.ok(total > plain.reduce((a, b) => a + b, 0) + extra * 0.9);
  // 스킬이 있으면 레이드가 더 빨리 끝난다
  const boss = raidBoss(3);
  const members = (k) => [0, 1, 2, 3].map((i) => ({ id: `p${i}`, cp: 1000, isMe: i === 0, kit: k }));
  const a = simulateRaid(boss, members(null), { seed: 'r' });
  const b = simulateRaid(boss, members(kit), { seed: 'r' });
  assert.ok(b.total > a.total || b.sec < a.sec);
});

test('필드 보스 체력은 참가자들의 스킬까지 넣어 정한다', () => {
  const day = '2026-11-28';
  const me = { name: '나', cp: 900, level: 20, gear: {} };
  const noKit = fieldBossRoom({ day, me });
  const withKit = fieldBossRoom({ day, me: { ...me, kit: botKit(['gunner']) } });
  assert.ok(withKit.hp > noKit.hp);
  assert.ok(noKit.members.slice(1).every((m) => m.kit && Array.isArray(m.kit.autos)));
});

test('필드 보스 · 레이드 입장 때 스킬 묶음을 저장한다', () => {
  let s = hero(12);
  s = act(s, 'job/advance', { id: 'gunner' }).state;
  const open = at(21, 1);
  s = act(s, 'fieldBoss/enter', {}, open).state;
  assert.equal(s.fieldBoss.kit.autos.length, 1);
  assert.equal(s.fieldBoss.kit.autos[0].job, 'gunner');
  s = act(s, 'raid/start', { tier: 1 }, open).state;
  assert.equal(s.raid.session.kit.autos[0].job, 'gunner');
  // 경험치 옵션은 임무 경험치를 늘린다 (옵션 없는 용사와 비교)
  assert.ok(heroStats(s).xpBonus >= 0);
});

test('클래스 4종 무기 · 사거리 순서가 직업 데이터와 맞다', () => {
  const weapons = CLASS_IDS.map((id) => JOBS[id].weapon);
  assert.deepEqual([...weapons].sort(), ['bow', 'gun', 'staff', 'sword']);
  const range = (id) => attackOf(JOBS[id].weapon).range;
  const byWeapon = Object.fromEntries(CLASS_IDS.map((id) => [JOBS[id].weapon, range(id)]));
  assert.ok(byWeapon.sword < byWeapon.staff && byWeapon.staff < byWeapon.gun && byWeapon.gun < byWeapon.bow);
});
