// 전설 무기 고유 스킬: 모든 전설 무기에 하나씩, 용사가 움직이며 공격하고, 레벨이 높을수록 커진다
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { APPROACH, ATTACK, FINISH } from '../src/core/legend-moves.js';
import { LEGEND_THEMES, allLegendSkills, legendSkillOf, legendAutoByKey, legendScale, legendVolume } from '../src/core/legend-skills.js';
import { UNIQUES, SETS, RAID_SETS, WEAPON_CATS } from '../src/core/item-db.js';
import { autoSkillOf, autoDesc } from '../src/core/skills.js';
import { FIELD_STAGES } from '../src/core/field-stages.js';
import { heroStats } from '../src/core/progression.js';
import { createInitialState } from '../src/core/engine.js';
import { SKILL_ART } from '../src/shared/skill-art.js';
import { LEGEND_DRAWS, castFx, stepFx, drawFx, movesHero } from '../src/renderer/battle/skillfx.js';

const all = allLegendSkills();

test('전설 무기(유니크 · 세트 · 레이드)마다 이름이 다른 고유 스킬이 있다', () => {
  const uniq = UNIQUES.filter((u) => WEAPON_CATS.includes(u.cat));
  const raid = RAID_SETS.flatMap((r) => r.pieces).filter((p) => WEAPON_CATS.includes(p.cat));
  assert.equal(all.length, uniq.length + SETS.length + raid.length);
  assert.equal(new Set(all.map((x) => x.name)).size, all.length, '이름이 모두 다르다');
  for (const x of all) {
    const a = legendSkillOf(x.weapon);
    assert.ok(a && a.legend === x.id, `${x.id} 장비 → 스킬`);
    assert.ok(APPROACH[x.cat][x.parts[0]] && ATTACK[x.cat][x.parts[1]] && FINISH[x.parts[2]], `${x.id} 무기 종류에 맞는 동작`);
    assert.deepEqual(autoSkillOf(a.job), a, '열쇠로 다시 찾는다');
    assert.ok(!autoDesc(a).includes('{'), autoDesc(a));
  }
  assert.equal(all.length, 760);
  assert.equal(new Set(all.map((x) => `${x.cat}|${x.parts[0]}|${x.parts[1]}`)).size, 760, '다가가기 × 공격이 겹치는 무기가 없다');
  assert.equal(new Set(all.map((x) => JSON.stringify(x.auto.seq))).size, 760, '동작표가 760가지');
  for (const cat of WEAPON_CATS) for (const [i, P] of [APPROACH[cat], ATTACK[cat], FINISH].entries()) {
    assert.deepEqual(new Set(all.filter((x) => x.cat === cat).slice(0, 14).map((x) => x.parts[i])), new Set(Object.keys(P)), `${cat} 부품을 고르게 쓴다`);
  }
  assert.equal(legendSkillOf({ slot: 'weapon', rarity: 'epic', weaponType: 'sword' }), null);
  assert.ok(legendSkillOf({ slot: 'weapon', rarity: 'legendary', weaponType: 'gun', name: '옛 전설 총' }), '번호 없는 예전 전설 무기도');
  assert.equal(legendAutoByKey('lg:nope:1'), null);
});

test('레벨이 높을수록 이펙트가 크다', () => {
  let last = 0;
  for (let lv = 1; lv <= 120; lv++) { assert.ok(legendScale(lv) >= last); last = legendScale(lv); }
  assert.deepEqual([1, 45, 90].map(legendVolume), [1, 2, 3]);
  assert.ok(legendScale(90) / legendScale(1) > 2);
});

test('낮은 레벨 유니크가 종류마다 넉넉하고, 전설은 1단계 사냥터부터 0.05%', () => {
  for (const cat of WEAPON_CATS) assert.ok(UNIQUES.filter((u) => u.cat === cat && u.lv <= 10).length >= 20, cat);
  const w = FIELD_STAGES[0].weights;
  assert.ok(Math.abs(w.legendary / Object.values(w).reduce((a, b) => a + b, 0) - 0.0005) < 1e-6, JSON.stringify(w));
});

test('전설 무기를 들면 자동 시전 맨 뒤에 고유 스킬이 붙는다', () => {
  const s = createInitialState(Date.UTC(2026, 0, 5, 3), { seed: 'legend' });
  const x = all.find((q) => q.cat === 'sword' && q.lv <= 1);
  const it = { ...x.weapon, id: 'lg1', atk: 10, def: 0, hp: 0, luck: 0, mods: [] };
  s.inventory.push(it);
  s.hero.equipment.weapon = 'lg1';
  const st = heroStats(s);
  if (st.gear.weapon && st.gear.weapon.id === 'lg1') assert.ok(st.autos.at(-1).job.startsWith('lg:'));
  else assert.fail('장착 모양이 바뀌었다');
});

for (const x of all) {
  const k = `${x.id} 「${x.name}」 ${x.mech}`;
  const m = x.auto.seq;
  test(`${k}: 움직이고 · 맞히고 · 빛나고 · 끝난다`, () => {
    assert.ok(Math.abs(m.h.reduce((a, h) => a + h[6], 0) - 1) < 2e-3, '피해 몫의 합 = 1');
    assert.equal(m.h.at(-1)[0], 'theme', '마지막 타격이 마무리');
    for (const d of m.d) {
      assert.ok(LEGEND_DRAWS.includes(d[0]), d[0]);
      assert.ok(d[2] < d[3] && d[3] <= m.T, `${d[0]} 시간`);
      if (['spr', 'ride'].includes(d[0])) assert.ok(SKILL_ART[d[1]], d[1]);
    }
    for (let i = 1; i < m.m.length; i++) assert.ok(m.m[i][2] === m.m[i - 1][3] && m.m[i][3] > m.m[i][2], '길이 이어진다');
    {
      for (const boss of [false, true]) for (const dir of [1, -1]) {
        const a = x.auto;
        const at = 200 + dir * 40;
        let hit = 0;
        let n = 0;
        let glow = 0;
        const fin = (...v) => assert.ok(v.every(Number.isFinite), `${k} NaN`);
        const g = {
          H: 50, px: (x0, y, w, h, c, al = 1) => { fin(x0, y, w, h, al); n++; }, glow: (x0, y, r, c, al = 1) => { fin(x0, y, r, al); glow++; },
          line: (...v) => { fin(...v.slice(0, 4)); n++; }, ring: (...v) => { fin(...v.slice(0, 4)); n++; }, disc: (...v) => { fin(...v.slice(0, 3)); n++; },
          sprite() {}, spriteS: (nm, f, x0, y, fl, al, sc) => { fin(x0, y, al, sc); assert.ok(SKILL_ART[nm]); n++; },
          weapon: (key, art, cat, x0, y, px, ang) => { fin(x0, y, px, ang); assert.equal(art.rows.length, 16); n++; }, hero: (x0, y) => { fin(x0, y); n++; },
        };
        const foe = { id: 1, x: at, y: 0, s: 1, hp: 1, maxHp: 10 };
        const w = {
          foes: () => [foe], foe: () => foe, hit(x0, x1, mu) { fin(x0, x1, mu); if (x1 >= at - 7 && x0 <= at + 7) hit += mu; return 1; },
          hitOne: () => 1, pull() {}, move() {}, wall() {}, taunt() {}, heal(f) { assert.ok(f > 0 && f < 0.1); }, buff() {}, shake() {}, bounds: () => [0, 400], burst() {},
        };
        const fx = castFx(a, { x: 200, dir, tx: at, near: [at], hand: 11, boss });
        let far = 0;
        let end = null;
        let f = 0;
        for (; f < 200; f++) {
          if (!stepFx(fx, 1 / 30, w, 200)) break;
          if (fx.mv) { far = Math.max(far, Math.abs(fx.mv.x - 200), fx.mv.y); end = fx.mv.x; assert.ok(fx.mv.y <= 26, '화면 안'); }
          drawFx(fx, g);
        }
        assert.ok(f < 200, '끝난다');
        assert.ok(movesHero(fx.mech) && far > 15, `용사가 움직인다 ${far}`);
        assert.ok(hit >= a.mult * 0.7, `피해 ${hit} / ${a.mult}`);
        assert.ok(n > 50 && glow > 10);
        if (boss) assert.ok(Math.abs(end - 200) < 8, `보스전은 제자리로 돌아온다 ${end}`);
      }
    }
  });
}
test('테마 16가지마다 색 · 터지는 모양 · 효과', () => { assert.equal(Object.keys(LEGEND_THEMES).length, 16); });
