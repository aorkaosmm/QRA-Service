import { test } from 'node:test';
import assert from 'node:assert/strict';
import { composeHero } from '../src/shared/sprites.js';
import { WEAPON_TIP } from '../src/core/legend-moves.js';
import { jobMoveOf } from '../src/core/job-moves.js';
import { legendSkillOf } from '../src/core/legend-skills.js';
import { SHOT_FROM, shotFrom } from '../src/renderer/battle/skillfx.js';

/** 그림에서 무기의 앞쪽 끝 (발 가운데 기준 앞으로 · 위로) */
function tipOf(type, pose) {
  const c = composeHero(pose, { weapon: { type, rarity: 'common' } });
  const row = 18; // 총신 · 메긴 화살 높이
  return [Math.max(...[...c.rows[row]].map((ch, x) => ('o1234'.includes(ch) ? x : -1))) - c.foot.x, c.foot.y - row];
}

test('총구 · 화살촉: 투사체가 나가는 자리가 무기 그림의 끝과 맞는다', () => {
  for (const w of ['gun', 'bow']) {
    const idle = tipOf(w, 'idle0');
    assert.ok(Math.abs(WEAPON_TIP[w][0] - idle[0]) <= 2 && WEAPON_TIP[w][1] === idle[1], `${w} ${idle}`);
  }
  const gun = tipOf('gun', 'atk1');
  assert.deepEqual(SHOT_FROM.bullet, [gun[0] + 1, gun[1]], '총구 바로 앞');
  // 날아가는 화살은 길이 5: 꼬리가 활에 닿은 채로 나간다
  const bow = tipOf('bow', 'atk1');
  assert.deepEqual(SHOT_FROM.arrow, [bow[0] + 6, bow[1]]);
  assert.deepEqual(shotFrom('bullet', 100, 0, -1), { x: 88, y: 5 });
  assert.deepEqual(shotFrom('arrow', 100, 0, 1, 6), { x: 106, y: 5 }, '붙어 있는 적은 지나치지 않는다');
});

test('총 · 활 스킬: 손에서 쏘는 것은 크기와 상관없이 총구 · 화살촉에서', () => {
  for (const [id, tier, w] of [['archer', 1, 'bow'], ['gunner', 1, 'gun'], ['sniper', 2, 'bow'], ['deadeye', 3, 'bow'], ['plasmagunner', 3, 'gun']]) {
    const a = jobMoveOf(id, tier, w);
    assert.deepEqual(a.tip, WEAPON_TIP[w]);
    const from = a.seq.d.filter((q) => (['shot', 'bigarrow', 'meteor'].includes(q[0]) || q[0] === 'muzzle') && q[4] === 0 && q[5] > 0);
    assert.ok(from.length > 0, id);
    for (const q of from) assert.ok(Math.abs(q[5] * a.scale - 10) < 1e-6 && Math.abs(q[6] * a.scale - 5) < 1e-6, `${id} ${q}`);
  }
  assert.equal(jobMoveOf('mage', 1, 'staff').tip, null);
  assert.deepEqual(legendSkillOf({ slot: 'weapon', rarity: 'legendary', weaponType: 'gun', name: 'x' }).tip, WEAPON_TIP.gun);
});
