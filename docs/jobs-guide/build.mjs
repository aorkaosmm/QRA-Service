// 직업 · 스킬 도감(HTML 한 장)을 게임 코드의 직업 · 스킬 표와 스프라이트로 만든다.
//   node docs/jobs-guide/build.mjs <out.html>
// 화면 틀은 page.src.html, 데이터(DATA)와 스프라이트(SPR)는 이 스크립트가 /*DATA*/ 자리에 넣는다.
import { readFileSync, writeFileSync } from 'node:fs';
const out = process.argv[2];
if (!out) throw new Error('usage: node build.mjs <out.html>');
const imp = (p) => import(new URL(`../../desktop/${p}`, import.meta.url).href);
const { JOBS, CLASS_IDS, FOCUS_LABELS, WEAPON_LABELS } = await imp('src/core/jobs.js');
const { ATTACKS, TIER_AUTO, FX_REACH, FX_LABELS, autoSkillOf, passiveOf, autoDesc, passiveDesc } = await imp('src/core/skills.js');
const { composeHero, SLIME_FRAMES, SLIME_COLORS } = await imp('src/shared/sprites.js');
const { MONSTER_ARCHS, MONSTER_PALETTES } = await imp('src/shared/monsters.js');
const { rasterize } = await imp('src/shared/pixel.js');
const { encodePNG } = await imp('scripts/png.mjs');

const png = (rows, pal) => {
  const im = rasterize(rows, pal);
  return `data:image/png;base64,${Buffer.from(encodePNG(im.w, im.h, Buffer.from(im.data))).toString('base64')}`;
};
const pct = (v) => Math.round(v * 1000) / 10;
const jobs = Object.values(JOBS).map((j) => {
  const a = autoSkillOf(j.id);
  const p = passiveOf(j.id);
  return {
    id: j.id, name: j.name, desc: j.desc, tier: j.tier, parent: j.parent, cls: j.classId, weapon: j.weapon, color: j.color,
    focus: FOCUS_LABELS[j.focus] || j.focus, bonus: { atk: pct(j.bonus.atk), def: pct(j.bonus.def), hp: pct(j.bonus.hp), luck: pct(j.bonus.luck) },
    ult: { name: j.skill.name, mult: j.skill.mult }, children: j.children,
    auto: { name: a.name, fx: a.fx, fxLabel: FX_LABELS[a.fx], shape: a.shape, color: a.color, color2: a.color2, n: a.n, pace: a.pace, cd: a.cd, mult: a.mult, reach: a.reach, desc: autoDesc(a) },
    passive: { name: p.name, desc: passiveDesc(p) },
  };
});
const sprites = {};
for (const w of ['sword', 'staff', 'gun', 'bow']) {
  const gear = { weapon: { rarity: 'epic', type: w }, helmet: { rarity: 'rare' }, armor: { rarity: 'epic' }, cape: { rarity: 'legendary' } };
  for (const pose of ['idle0', 'walk0', 'atk1']) {
    const c = composeHero(pose, gear);
    sprites[`hero_${w}_${pose}`] = png(c.rows, c.palette);
  }
}
for (const f of ['idle', 'squash', 'stretch']) sprites[`slime_${f}`] = png(SLIME_FRAMES[f], SLIME_COLORS.green);
sprites.mush = png(MONSTER_ARCHS.mush.frames.idle, MONSTER_PALETTES['little-mush']);
sprites.wolf = png(MONSTER_ARCHS.beast.frames.idle, MONSTER_PALETTES['gray-wolf']);
const classes = CLASS_IDS.map((id) => ({ id, name: JOBS[id].name, weapon: JOBS[id].weapon, weaponLabel: WEAPON_LABELS[JOBS[id].weapon], color: JOBS[id].color, desc: JOBS[id].desc, attack: ATTACKS[JOBS[id].weapon] }));
const data = { jobs, classes, tierAuto: TIER_AUTO, reach: FX_REACH, fxLabels: FX_LABELS };
const page = readFileSync(new URL('./page.src.html', import.meta.url), 'utf8');
if (!page.includes('/*DATA*/')) throw new Error('page.src.html 에 /*DATA*/ 자리가 없어요');
const inline = `const DATA=${JSON.stringify(data)};\nconst SPR=${JSON.stringify(sprites)};`;
writeFileSync(out, page.replace('/*DATA*/', () => inline));
console.log(`직업 ${jobs.length} · 계열 ${classes.length} · 스프라이트 ${Object.keys(sprites).length} → ${out}`);
