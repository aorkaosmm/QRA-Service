// 스킬 도감 만들기: node docs/skill-gallery/build.mjs <나올 폴더>  (게임 코드가 바뀌면 다시 만든다. esbuild 는 mobile-app 의 것을 쓴다)
import { copyFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const out = process.argv[2];
if (!out) throw new Error('usage: node build.mjs <out dir>');
mkdirSync(out, { recursive: true });
const here = (f) => fileURLToPath(new URL(f, import.meta.url));
const esbuild = createRequire(new URL('../../mobile-app/package.json', import.meta.url))('esbuild');
await esbuild.build({ entryPoints: [here('./gallery.js')], bundle: true, format: 'iife', outfile: `${out}/gallery.bundle.js`, target: 'es2022', charset: 'utf8', logLevel: 'warning' });
copyFileSync(here('./index.html'), `${out}/index.html`);
