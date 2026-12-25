// 한국어로 켜면 문구를 끼워 넣기 전과 똑같은지, 영어로 켜도 저장되는 장비 이름은 한국어 그대로인지 확인한다: node scripts/i18n-check.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';
import { i18nPlugin, loadDict } from './i18n.mjs';

const core = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'desktop', 'src', 'core');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'i18n-'));
const entry = `
import * as C from ${JSON.stringify(`${core}/constants.js`)}; import * as J from ${JSON.stringify(`${core}/jobs.js`)}; import * as S from ${JSON.stringify(`${core}/skills.js`)};
import * as F from ${JSON.stringify(`${core}/field-stages.js`)}; import * as I from ${JSON.stringify(`${core}/items.js`)}; import * as D from ${JSON.stringify(`${core}/item-db.js`)};
import * as B from ${JSON.stringify(`${core}/boss-moves.js`)}; import * as K from ${JSON.stringify(`${core}/sockets.js`)}; import * as E from ${JSON.stringify(`${core}/engine.js`)}; import { createRng } from ${JSON.stringify(`${core}/rng.js`)};
const safe = (m) => JSON.stringify(Object.fromEntries(Object.entries(m).filter(([, v]) => typeof v !== 'function')), (k, v) => (v instanceof Map ? [...v] : v instanceof Set ? [...v] : v));
export const text = () => [C, J, F, B, K, D].map(safe).concat(S.allJobSkills().map((x) => S.autoDesc(x.auto)), S.allJobSkills().map((x) => x.job.name + x.auto.name));
export const names = () => { const r = createRng('chk'); const out = [...D.UNIQUES, ...D.SET_PIECES, ...D.RAID_PIECES, ...D.JOB_WEAPONS, ...D.BASES].map((x) => x.name);
  for (let i = 0; i < 400; i++) out.push(I.generateItem(r, { level: 1 + (i % 100), rarity: ['uncommon', 'rare', 'epic', 'legendary'][i % 4], source: 'x', now: 0 }).name, I.craftItem(r, { cat: 'gun', rarity: 'rare', level: 1 + (i % 99), now: 0 }).name, I.raidItem(r, { tier: 1 + (i % 10), level: 50, rarity: 'epic', now: 0 }).name);
  out.push(E.createInitialState(0, { seed: 'a' }).inventory[0].name); return out; };`;
fs.writeFileSync(path.join(dir, 'e.mjs'), entry);
const PAIR = 'const __KO={},__ENOF={},__PAIR=(e,k)=>{if(!__EN)return k;__KO[e]=k;__ENOF[k]=e;return e};';
const run = async (name, en, plug) => {
  const out = path.join(dir, `${name}.mjs`);
  await esbuild.build({ entryPoints: [path.join(dir, 'e.mjs')], bundle: true, format: 'esm', platform: 'node', outfile: out, logLevel: 'error', banner: { js: plug ? `const __EN=${en};${PAIR}` : '' }, plugins: plug ? [i18nPlugin(loadDict(), (k) => { throw new Error(`영어 없음: ${k}`); })] : [] });
  return import(pathToFileURL(out).href);
};
const [raw, ko, en] = [await run('raw', false, false), await run('ko', false, true), await run('en', true, true)];
const same = (a, b, what) => { a.forEach((x, i) => { if (x !== b[i]) throw new Error(`${what} 다름: ${String(x).slice(0, 200)} / ${String(b[i]).slice(0, 200)}`); }); console.log(`${what}: ${a.length}개 같음`); };
same(raw.text(), ko.text(), '한국어 문구');
same(raw.names(), ko.names(), '한국어 장비 이름');
same(raw.names(), en.names(), '영어로 켰을 때 저장되는 장비 이름');
const left = en.text().slice(6).filter((x) => /[가-힣]/.test(x));
if (left.length) throw new Error(`영어 스킬 설명에 한국어: ${left[0]}`);
fs.rmSync(dir, { recursive: true, force: true });
