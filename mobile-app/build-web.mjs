// 안드로이드 앱 웹 부분 빌드: web/ → www/ (JS 번들, CSS, 도트 글꼴)
// + 네이티브(홈 화면 위젯·라이브 배경화면)가 같은 도트 그림을 쓰도록 sprites.json 내보내기
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';
import { i18nPlugin, loadDict, LANG_BANNER } from './scripts/i18n.mjs';
import {
  composeHero, heroPalette, HERO_BASE_PALETTE, GEAR_COLORS, SLIME_FRAMES, SLIME_COLORS,
  FONT_3X5, COIN_FRAMES, COIN_PALETTE, CROWN, CROWN_PALETTE, INK,
  CHEST_CLOSED, CHEST_OPEN, CHEST_PALETTE, CHEST_GOLD_PALETTE, ITEM_ICONS, WEAPON_ICONS, itemIconPalette,
  GEM_ROWS, gemPalette, HORN, HORN_PALETTE, MONSTER_COLORS,
  KEEPER, KEEPER_WALK, KEEPER_PAL, SOUP, SOUP_PAL, MEAT, MEAT_PAL, TRAY, TRAY_PAL,
} from '../desktop/src/shared/sprites.js';
import { GEMS } from '../desktop/src/core/constants.js';
import { BOSS_ART, BOSS_ARCHS } from '../desktop/src/shared/boss-art.js';
import { MONSTER_ARCHS, MONSTER_PALETTES } from '../desktop/src/shared/monsters.js';
import { SKILL_ART } from '../desktop/src/shared/skill-art.js';
import { JOB_CAPES, jobLook } from '../desktop/src/shared/job-looks.js';
import { jobCapePalette } from '../desktop/src/shared/sprites.js';
import { JOBS } from '../desktop/src/core/jobs.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const desktop = path.join(here, '..', 'desktop');
const www = path.join(here, 'www');
const assets = path.join(here, 'android', 'app', 'src', 'main', 'assets');

fs.rmSync(www, { recursive: true, force: true });
fs.mkdirSync(path.join(www, 'fonts'), { recursive: true });

// JS (영어 화면 문구는 i18n/en.json 에서 끼워 넣는다)
const missing = new Set();
await esbuild.build({
  entryPoints: [path.join(here, 'web', 'app.js')],
  bundle: true,
  format: 'iife',
  minify: true,
  target: 'chrome100',
  outfile: path.join(www, 'app.js'),
  legalComments: 'none',
  logLevel: 'warning',
  banner: { js: LANG_BANNER },
  plugins: [i18nPlugin(loadDict(), (k) => missing.add(k))],
});
if (missing.size) console.warn(`영어가 없는 문구 ${missing.size}개 (node scripts/i18n.mjs): ${[...missing].slice(0, 5).join(' / ')}`);

// CSS + 글꼴
let css = [
  path.join(desktop, 'src/renderer/shared/base.css'),
  path.join(desktop, 'src/renderer/widget/widget.css'),
  path.join(here, 'web', 'app.css'),
].map((f) => fs.readFileSync(f, 'utf8')).join('\n');
css = css.replace(/url\('\.\.\/\.\.\/\.\.\/assets\/fonts\/([^']+)'\)/g, (_, f) => `url('fonts/${f}')`);
css = (await esbuild.transform(css, { loader: 'css', minify: true })).code;
fs.writeFileSync(path.join(www, 'app.css'), css);
// 글꼴 폴더 통째로 (기본 Galmuri + 달력 꾸미기 글꼴 + 무료 글꼴 저작권 안내)
for (const f of fs.readdirSync(path.join(desktop, 'assets', 'fonts'))) {
  fs.copyFileSync(path.join(desktop, 'assets', 'fonts', f), path.join(www, 'fonts', f));
}
fs.copyFileSync(path.join(here, 'web', 'index.html'), path.join(www, 'index.html'));

// 네이티브용 도트 그림 데이터. 색은 안드로이드 형식(#AARRGGBB)으로
const argb = (c) => {
  if (!c) return null;
  const h = c.replace('#', '');
  return h.length === 8 ? `#${h.slice(6)}${h.slice(0, 6)}` : `#ff${h}`;
};
const pal = (p) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, argb(v)]));
const RARITIES = ['common', 'rare', 'epic', 'legendary'];
const base = pal(heroPalette({}));
const parts = {};
for (const slot of ['helmet', 'armor', 'cape']) {
  parts[slot] = {};
  for (const r of RARITIES) {
    const p = pal(heroPalette({ [slot]: { rarity: r } }));
    parts[slot][r] = Object.fromEntries(Object.entries(p).filter(([k, v]) => v !== base[k]));
  }
}
parts.weapon = {};
for (const r of RARITIES) {
  const p = pal(composeHero('idle0', { weapon: { rarity: r } }).palette);
  parts.weapon[r] = Object.fromEntries(['1', '2', '3', '4', '5', '6'].map((k) => [k, p[k]]));
}
const poses = ['idle0', 'idle1', 'walk0', 'walk1', 'atk0', 'atk1', 'atk2', 'hurt', 'faint', 'blink'];
const sprites = {
  hero: {
    w: 32, h: 24, footX: 16,
    poses: Object.fromEntries(poses.map((p) => [p, composeHero(p, { weapon: { rarity: 'common' } }).rows])),
    // 무기 종류별 자세 (궁수 활 · 거너 총 · 마법사 지팡이). 색은 parts.weapon 팔레트를 같이 쓴다
    posesByWeapon: Object.fromEntries(['sword', 'bow', 'gun', 'staff'].map((t) => [t,
      Object.fromEntries(poses.map((p) => [p, composeHero(p, { weapon: { rarity: 'common', type: t } }).rows]))])),
    // 2차 이상 직업: 큰 망토 + 등 문양 자리 (문양 칸 P~Y · 겉감 c · 그늘 C 는 capes 팔레트로 칠한다 — 모양은 직업과 상관없이 같다)
    posesCapeByWeapon: Object.fromEntries(['sword', 'bow', 'gun', 'staff'].map((t) => [t,
      Object.fromEntries(poses.map((p) => [p, composeHero(p, { weapon: { rarity: 'common', type: t }, job: 'knight' }).rows]))])),
    base,
    parts,
  },
  slime: { frames: SLIME_FRAMES, colors: Object.fromEntries(Object.entries({ ...SLIME_COLORS, ...MONSTER_COLORS }).map(([k, v]) => [k, pal(v)])) },
  // 사냥터 단계 몬스터 · 보스: 체형별 그림 묶음(idle · move · atk · squash · stretch · hurt) + 몬스터마다 색 (monsters.js)
  monsters: {
    archs: Object.fromEntries(Object.entries(MONSTER_ARCHS).map(([k, a]) => [k, { move: a.move, w: a.w, h: a.h, frames: a.frames }])),
    pals: Object.fromEntries(Object.entries(MONSTER_PALETTES).map(([k, v]) => [k, pal(v)])),
  },
  // 레이드 · 필드 보스 (슬라임이 아닌 보스): 체형별 그림 + 보스마다 색 (boss-art.js)
  bosses: { archs: BOSS_ARCHS, art: Object.fromEntries(Object.entries(BOSS_ART).map(([k, a]) => [k, { arch: a.arch, pal: pal(a.pal) }])) },
  // 하나의 필드(앱 아래 필드화면 · 라이브 배경화면 · 화면 위 용사 · 위젯)가 같이 쓰는 그림
  chest: { closed: CHEST_CLOSED, open: CHEST_OPEN, palette: pal(CHEST_PALETTE), gold: pal(CHEST_GOLD_PALETTE) },
  items: {
    icons: { ...ITEM_ICONS, ...WEAPON_ICONS },
    palettes: Object.fromEntries(['common', 'rare', 'epic', 'legendary'].map((r) => [r, pal(itemIconPalette(r))])),
  },
  gems: { rows: GEM_ROWS, palettes: Object.fromEntries(Object.entries(GEMS).map(([k, g]) => [k, pal(gemPalette(g))])) },
  horn: { rows: HORN, palette: pal(HORN_PALETTE) },
  keeper: { idle: KEEPER, walk: KEEPER_WALK, palette: pal(KEEPER_PAL) },
  food: { soup: SOUP, soupPal: pal(SOUP_PAL), meat: MEAT, meatPal: pal(MEAT_PAL), tray: TRAY, trayPal: pal(TRAY_PAL) },
  crown: { rows: CROWN, palette: pal(CROWN_PALETTE) },
  // 스킬 그림 (소환수 · 던지는 물건 · 개구리): 데스크톱 필드(skillfx.js 의 g.sprite)와 같은 그림
  skillArt: Object.fromEntries(Object.entries(SKILL_ART).map(([k, a]) => [k, { w: a.w, h: a.h, ax: a.ax, pal: pal(a.pal), frames: a.frames }])),
  // 직업 모습 (job-looks.js): 2차 망토 팔레트(16) + 직업마다 { 망토 키, 3차 발밑 오라 빛깔 }
  capes: Object.fromEntries(Object.entries(JOB_CAPES).map(([k, c]) => [k, pal(jobCapePalette(c))])),
  jobs: Object.fromEntries(Object.values(JOBS).filter((j) => j.tier >= 2).map((j) => {
    const look = jobLook(j.id);
    return [j.id, { cape: j.tier === 3 ? j.parent : j.id, aura: argb(look.aura) }];
  })),
  coin: { frames: COIN_FRAMES, palette: pal(COIN_PALETTE) },
  font: FONT_3X5,
  ink: argb(INK),
  gearColors: Object.fromEntries(Object.entries(GEAR_COLORS).map(([k, v]) => [k, pal(v)])),
};
void HERO_BASE_PALETTE;
fs.mkdirSync(assets, { recursive: true });
fs.writeFileSync(path.join(assets, 'sprites.json'), JSON.stringify(sprites));
const kb = (f) => `${(fs.statSync(f).size / 1024).toFixed(0)}KB`;
console.log(`www/app.js ${kb(path.join(www, 'app.js'))} · www/app.css ${kb(path.join(www, 'app.css'))} · assets/sprites.json ${kb(path.join(assets, 'sprites.json'))}`);
