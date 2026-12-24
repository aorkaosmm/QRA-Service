// 직업 · 스킬 도감(HTML 한 장)을 게임 코드의 직업 · 스킬 표와 필드 그림 코드로 만든다.
//   node docs/jobs-guide/build.mjs <out.html>
// 화면 틀은 page.src.html. 데이터(DATA)는 /*DATA*/ 자리에, 필드(field.js 를 esbuild 로 묶은 것)는 /*FIELD*/ 자리에 넣는다.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const out = process.argv[2];
if (!out) throw new Error('usage: node build.mjs <out.html>');
const imp = (p) => import(new URL(`../../desktop/${p}`, import.meta.url).href);
const { JOBS, CLASS_IDS, FOCUS_LABELS, WEAPON_LABELS } = await imp('src/core/jobs.js');
const { ATTACKS, TIER_AUTO, MECHS, autoSkillOf, passiveOf, autoDesc, passiveDesc } = await imp('src/core/skills.js');
const { jobLook, jobTitle, jobTitleColor } = await imp('src/shared/job-looks.js');

const pct = (v) => Math.round(v * 1000) / 10;
const jobs = Object.values(JOBS).map((j) => {
  const a = autoSkillOf(j.id);
  const p = passiveOf(j.id);
  const look = jobLook(j.id);
  return {
    id: j.id, name: j.name, desc: j.desc, tier: j.tier, parent: j.parent, cls: j.classId, weapon: j.weapon, color: j.color,
    focus: FOCUS_LABELS[j.focus] || j.focus, bonus: { atk: pct(j.bonus.atk), def: pct(j.bonus.def), hp: pct(j.bonus.hp), luck: pct(j.bonus.luck) },
    ult: { name: j.skill.name, mult: j.skill.mult }, children: j.children,
    auto: { name: a.name, mech: a.lg || a.mech, label: a.label, color: a.color, color2: a.color2, pace: a.pace, cd: a.cd, mult: a.mult, reach: a.reach, desc: autoDesc(a) },
    passive: { name: p.name, desc: passiveDesc(p) },
    look: { cape: look.cape, aura: look.aura }, title: jobTitle(j.id), titleColor: jobTitleColor(j.id),
  };
});
// 스킬은 직업마다 다른 메커니즘 하나씩 (색 · 개수만 바꾼 스킬 없음)
const mechs = new Set(jobs.map((j) => j.auto.mech));
if (mechs.size !== jobs.length) throw new Error(`메커니즘이 겹쳐요: 직업 ${jobs.length} · 메커니즘 ${mechs.size}`);
for (const m of mechs) if (!MECHS[m] && !m.startsWith('job-')) throw new Error(`skills.js MECHS 에 없는 메커니즘: ${m}`);

const classes = CLASS_IDS.map((id) => ({ id, name: JOBS[id].name, weapon: JOBS[id].weapon, weaponLabel: WEAPON_LABELS[JOBS[id].weapon], color: JOBS[id].color, desc: JOBS[id].desc, attack: ATTACKS[JOBS[id].weapon] }));
const data = { jobs, classes, tierAuto: TIER_AUTO, mechCount: mechs.size };

// 필드: 게임과 같은 스킬 · 그림 코드를 한 덩어리로 (esbuild 는 안드로이드 앱 쪽 개발 도구를 빌려 쓴다)
const require = createRequire(new URL('../../mobile-app/package.json', import.meta.url));
const esbuild = require('esbuild');
const built = await esbuild.build({
  entryPoints: [fileURLToPath(new URL('./field.js', import.meta.url))],
  bundle: true, format: 'iife', globalName: 'GuideField', write: false, minify: true, target: 'es2020', legalComments: 'none', logLevel: 'warning',
});
const safe = (s) => s.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');
const field = safe(built.outputFiles[0].text);

const page = readFileSync(new URL('./page.src.html', import.meta.url), 'utf8');
for (const mark of ['/*DATA*/', '/*FIELD*/']) if (!page.includes(mark)) throw new Error(`page.src.html 에 ${mark} 자리가 없어요`);
const inline = safe(`const DATA=${JSON.stringify(data)};`);
writeFileSync(out, page.replace('/*FIELD*/', () => field).replace('/*DATA*/', () => inline));
console.log(`직업 ${jobs.length} · 계열 ${classes.length} · 메커니즘 ${mechs.size} · 필드 ${Math.round(field.length / 1024)}KB → ${out}`);
