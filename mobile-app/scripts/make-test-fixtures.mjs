// 안드로이드 네이티브 테스트 자료 만들기: 앱(field-sync.js)이 하나뿐인 필드(Field.java)에 실제로 보내는 JSON.
// 엔진(직업 · 스킬 · 보스전 계산)을 바꾸면 다시 만들어서 Robolectric 테스트(NativeTest)로 맞춰 본다.
//   cd mobile-app && node scripts/make-test-fixtures.mjs
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createInitialState, applyAction } from '../../desktop/src/core/engine.js';
import { nextJobs } from '../../desktop/src/core/jobs.js';
import { onlinePlayers } from '../../desktop/src/core/world.js';
import { dayKey } from '../../desktop/src/core/dates.js';
import { combatPower } from '../../desktop/src/core/progression.js';
import { bossMoveAt } from '../../desktop/src/core/boss-moves.js';
import { ATTACKS, allJobSkills } from '../../desktop/src/core/skills.js';
import { buildPlace } from '../../desktop/src/renderer/battle/activity.js';
import { fieldSetup, placeForField, autoForField } from '../web/field-sync.js';

const OUT = fileURLToPath(new URL('../android/app/src/test/resources/', import.meta.url));
const NOW = new Date(2026, 10, 28, 21, 1, 0).getTime();
const act = (s, type, payload, now = NOW) => applyAction(s, { type, payload }, { now }).state;

// 2차 거너(원거리 · 자동 시전 2개)가 마법사 · 궁수 · 전사 파티원과 함께 레이드 1단계에 들어간다
let s = createInitialState(NOW, { seed: 'fixture-seed' });
s.hero.level = 35;
s.hero.maxLevelReached = 35;
s.hero.gold = 1_000_000;
for (const k of Object.keys(s.gems)) s.gems[k] = 1000;
s = act(s, 'job/advance', { id: 'gunner' });
s = act(s, 'job/advance', { id: nextJobs(s.job.path)[0].id });
const day = dayKey(NOW, s.settings.dayStartHour);
const pool = onlinePlayers(combatPower(s), day, 0, { count: 200 });
for (const w of ['staff', 'bow', 'sword']) {
  const pl = pool.find((p) => p.gear.weaponType === w && p.jobPath.length > 0 && !s.social.party.includes(p.id));
  if (pl) s = act(s, 'party/invite', { id: pl.id });
}
s = act(s, 'raid/start', { tier: 1 });

const setup = fieldSetup(s, NOW);
const activity = placeForField(buildPlace(s, { kind: 'raid', key: `raid:${s.raid.session.startedAt}` }));
// 보스 동작 시간표: -1 = 쉼, 0 = 공격, 1 · 2 = 첫째 · 둘째 스킬 (Field.moveAt 과 같은 모양)
const moveCode = (m) => (!m ? -1 : m.kind === 'attack' ? 0 : m.idx + 1);
const moves = Array.from({ length: 120 }, (_, sec) => moveCode(bossMoveAt(sec)));
writeFileSync(`${OUT}raid-from-app.json`, `${JSON.stringify({ activity, setup, moves })}\n`);

// 84개 직업의 자동 시전 스킬 전부 (필드가 받는 모양) + 무기 계열별 기본 공격
const skills = { attacks: ATTACKS, autos: allJobSkills().map((x) => autoForField(x.auto)) };
writeFileSync(`${OUT}skills-from-app.json`, `${JSON.stringify(skills)}\n`);

// 사냥터 10단계: 단계마다 필드가 받는 용사 정보 (단계 몬스터 3종 · 보스 스킬 · 처치 수는 보스 직전)
const stages = [];
for (let n = 1; n <= 10; n++) {
  let t = createInitialState(NOW, { seed: 'fixture-seed' });
  t.hero.level = Math.min(100, n * 10);
  t.hero.maxLevelReached = t.hero.level;
  t = act(t, 'admin/unlock', { key: '848715' });
  t = act(t, 'admin/field', { stage: n, kills: 67199 });
  stages.push(fieldSetup(t, NOW));
}
writeFileSync(`${OUT}stages-from-app.json`, `${JSON.stringify({ stages })}\n`);

console.log(`raid-from-app.json: 자동 시전 ${activity.casts.length}번 · 파티원 ${activity.allies.length}명 · 스킬 ${setup.autos.length}개 (${setup.attack.kind}/${setup.attack.proj})`);
console.log(`skills-from-app.json: 스킬 ${skills.autos.length}개`);
console.log(`stages-from-app.json: ${stages.map((x) => `${x.stage.n}:${x.stage.boss.skill.kind}(${x.stage.kills})`).join(' ')}`);
