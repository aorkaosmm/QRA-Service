// 안드로이드 네이티브 테스트 자료 만들기: 앱(field-sync.js)이 하나뿐인 필드(Field.java)에 실제로 보내는 JSON.
// 엔진(직업 · 스킬 · 보스전 계산)을 바꾸면 다시 만들어서 Robolectric 테스트(NativeTest)로 맞춰 본다.
//   cd mobile-app && node scripts/make-test-fixtures.mjs
import { allLegendSkills } from '../../desktop/src/core/legend-skills.js';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createInitialState, applyAction, setAdminEnabled, setSocialOpen } from '../../desktop/src/core/engine.js';
import { nextJobs } from '../../desktop/src/core/jobs.js';
import { onlinePlayers } from '../../desktop/src/core/world.js';
import { dayKey } from '../../desktop/src/core/dates.js';
import { combatPower } from '../../desktop/src/core/progression.js';
import { bossMoveAt, bossMotion, bossPatterns } from '../../desktop/src/core/boss-moves.js';
import { bossHit } from '../../desktop/src/renderer/battle/bossfx.js';
import { RAID_BOSSES, FIELD_BOSSES } from '../../desktop/src/core/constants.js';
import { ATTACKS, allJobSkills } from '../../desktop/src/core/skills.js';
import { buildPlace } from '../../desktop/src/renderer/battle/activity.js';
import { fieldSetup, placeForField, autoForField } from '../web/field-sync.js';
import { createRng } from '../../desktop/src/core/rng.js';
import { setItem, raidItem, generateItem } from '../../desktop/src/core/items.js';
import { SETS } from '../../desktop/src/core/item-db.js';
import { setFxParts, setFxOutline, SET_FX_KINDS, THEME_FX, RAID_FX } from '../../desktop/src/shared/set-fx.js';

const OUT = fileURLToPath(new URL('../android/app/src/test/resources/', import.meta.url));
const NOW = new Date(2026, 10, 28, 21, 1, 0).getTime();
const act = (s, type, payload, now = NOW) => applyAction(s, { type, payload }, { now }).state;

// 2차 거너(원거리 · 자동 시전 2개)가 마법사 · 궁수 · 전사 파티원과 함께 레이드 1단계에 들어간다
setAdminEnabled(true); // 사냥터 단계를 바로 바꾸기 위해
setSocialOpen(true); // 가상 파티원을 쓰기 위해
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
// 보스 몸의 움직임 (bossMotion): 쉬는 동안 + 보스 17종 × 공격 3가지를 Field.bossMotion 과 맞춰 본다
// samples: [동작 번호, t, 맞는 중(1/0), dx, dy, frame, 움직임(통통 · 걷기 · 미끄러지기 · 날기)]
const MOTIONS = ['', 'walk', 'glide', 'fly'];
const poseMoves = [null];
const poseMotion = [0];
for (const b of [...RAID_BOSSES, ...FIELD_BOSSES]) {
  bossPatterns(b.id || b.tier).forEach((def, i) => {
    poseMoves.push({ skill: i < 2, sec: i < 2 ? 7 : 3, reach: 37.5, def });
    poseMotion.push(MOTIONS.indexOf(b.motion || ''));
  });
}
const samples = [];
const round3 = (v) => Math.round(v * 1000) / 1000;
poseMoves.forEach((m, i) => {
  const from = m ? m.sec : -2.5;
  const n = m ? Math.ceil(m.def.dur / 0.11) : 230;
  for (let k = 0; k < n; k++) {
    const t = round3(from + 0.013 + k * (m ? 0.11 : 0.05));
    for (const hurt of m ? [false] : [false, true]) {
      for (const q of m ? [poseMotion[i]] : [0, 1, 2, 3]) {
        const p = bossMotion(t, m, hurt, MOTIONS[q]);
        samples.push([i, t, hurt ? 1 : 0, p.dx, p.dy, p.frame, q]);
      }
    }
  }
});
// 공격 그림 (bossHit): 순간마다 그린 것의 개수와 합 [동작 번호, 공격 번호, mt, 개수, x합, y합, 너비합, 높이합, 진하기합]
const draws = [];
poseMoves.forEach((m, i) => m && m.def.hits.forEach((h, j) => {
  for (let k = 0; k < 9; k++) {
    const mt = round3(h[1] - h[4] + 0.017 + k * 0.137);
    const sum = [0, 0, 0, 0, 0, 0];
    const add = (x, y, w, hh, a) => [1, x, y, w, hh, a].forEach((v, q) => { sum[q] += v; });
    const g = { px: (x, y, w, hh, c, a) => add(x, y, w, hh, a), glow: (x, y, r, c, a) => add(x, y, r, 0, a), tint: () => '#ffffff' };
    bossHit(g, h[0], h[5], 60, 130, 52, 2, 150, 30, mt, h[1], h[4], j);
    draws.push([i, j, mt, ...sum.map(round3)]);
  }
}));
const bossPoses = { moves: poseMoves, samples, draws };
writeFileSync(`${OUT}raid-from-app.json`, `${JSON.stringify({ activity, setup, moves, bossPoses })}\n`);

/** 전설 무기 고유 스킬: 동작 24가지마다 레벨이 가장 높은 무기 하나 */
const legendSamples = () => ['sword', 'bow', 'gun', 'staff'].flatMap((cat) => allLegendSkills().filter((x) => x.cat === cat).slice(0, 14)).map((x) => x.auto) /* 무기 종류마다 14개면 부품을 모두 쓴다 */;
// 84개 직업의 자동 시전 스킬 전부 (필드가 받는 모양) + 무기 계열별 기본 공격
const skills = { attacks: ATTACKS, autos: allJobSkills().map((x) => autoForField(x.auto)), legends: legendSamples().map(autoForField) };
writeFileSync(`${OUT}skills-from-app.json`, `${JSON.stringify(skills)}\n`);

// 사냥터 10단계: 단계마다 필드가 받는 용사 정보 (단계 몬스터 3종 · 보스 스킬 · 처치 수는 보스 직전)
const stages = [];
for (let n = 1; n <= 10; n++) {
  let t = createInitialState(NOW, { seed: 'fixture-seed' });
  t.hero.level = Math.min(100, n * 10);
  t.hero.maxLevelReached = t.hero.level;
  t = act(t, 'admin/unlock', { key: '848715' });
  t = act(t, 'admin/field', { stage: n, kills: 67199 });
  const setup = fieldSetup(t, NOW);
  delete setup.stage.locked; // 성장 조건을 채운 용사: 처치 수만 채우면 보스가 나온다
  stages.push(setup);
}
writeFileSync(`${OUT}stages-from-app.json`, `${JSON.stringify({ stages })}\n`);

// 풀세트 이펙트: 무늬 16가지의 여러 순간 (SetFx.parts 가 setFxParts 와 같은 장면을 만드는지)
// + 세트 4부위 · 레이드 세트 4부위 · 세트 3부위(이펙트 없음)를 낀 용사의 필드 설정 (gear.colors · gear.look · gear.setFx)
const FX_T = [0, 0.37, 1.234, 7.77, 59.9, 1234.567];
const fxParts = {};
for (const kind of SET_FX_KINDS) fxParts[kind] = FX_T.map((t) => ({ t, ...setFxParts(kind, t) }));
const SLOTS4 = ['weapon', 'helmet', 'armor', 'cape'];
const dressed = (items) => {
  const t = createInitialState(NOW, { seed: 'fixture-seed' });
  t.hero.level = 60;
  t.hero.maxLevelReached = 60;
  for (const it of items) {
    t.inventory.push(it);
    t.hero.equipment[it.slot] = it.id;
  }
  return fieldSetup(t, NOW);
};
const frng = createRng('set-fx-fixture');
const fireSet = SETS.find((x) => x.theme === 'fire');
const setPieces = SLOTS4.map((slot) => setItem(frng, fireSet.pieces.find((x) => x.slot === slot), 60));
const raidPieces = SLOTS4.map((slot) => raidItem(frng, { tier: 4, level: 60, rarity: 'legendary', slot, weaponPref: 'sword', now: NOW }));
const plainHelmet = generateItem(frng, { level: 60, rarity: 'epic', slot: 'helmet', now: NOW });
const setFx = {
  parts: fxParts,
  outline: FX_T.map((t) => ({ t, a: setFxOutline(t) })),
  full: { setup: dressed(setPieces), kind: THEME_FX[fireSet.theme], set: fireSet.id },
  raid: { setup: dressed(raidPieces), kind: RAID_FX[4] },
  partial: { setup: dressed([setPieces[0], plainHelmet, setPieces[2], setPieces[3]]) },
};
writeFileSync(`${OUT}setfx-from-app.json`, `${JSON.stringify(setFx)}\n`);

console.log(`setfx-from-app.json: 무늬 ${SET_FX_KINDS.length}가지 × ${FX_T.length}순간 · 풀세트 ${setFx.full.setup.gear.setFx && setFx.full.setup.gear.setFx.kind} · 레이드 ${setFx.raid.setup.gear.setFx && setFx.raid.setup.gear.setFx.kind} · 3부위 ${setFx.partial.setup.gear.setFx}`);
console.log(`raid-from-app.json: 자동 시전 ${activity.casts.length}번 · 파티원 ${activity.allies.length}명 · 스킬 ${setup.autos.length}개 (${setup.attack.kind}/${setup.attack.proj})`);
console.log(`skills-from-app.json: 스킬 ${skills.autos.length}개`);
console.log(`stages-from-app.json: ${stages.map((x) => `${x.stage.n}:${x.stage.boss.skills.map((k) => k.kind).join('+')}(${x.stage.kills})`).join(' ')}`);
