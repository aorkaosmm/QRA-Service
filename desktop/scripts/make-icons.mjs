// 앱·트레이 아이콘 생성 (원본: assets/brand/icon-source.png): node scripts/make-icons.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Canvas, encodeICO } from './png.mjs';
import { loadIconSource, pixelArt, iconAt, clip, roundRect } from './brand.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'build'); // 설치 파일용 (electron-builder)
const runDir = path.join(root, 'assets', 'icons'); // 앱 실행 중에 쓰는 아이콘
fs.mkdirSync(outDir, { recursive: true });
fs.mkdirSync(runDir, { recursive: true });

const src = loadIconSource();
const art = pixelArt(src);
/** 모서리 둥근 아이콘 (16 은 너무 작아 네모 그대로) */
function sized(size) {
  const img = iconAt(size, { src, art });
  if (size > 16) clip(img, roundRect(size, size * 0.19));
  const cv = new Canvas(size, size);
  cv.blit(img, 0, 0, 1);
  return cv;
}

const sizes = [16, 24, 32, 48, 64, 128, 256];
const pngs = sizes.map((size) => ({ size, png: sized(size).png() }));
const png256 = pngs.find((p) => p.size === 256).png;
fs.writeFileSync(path.join(outDir, 'icon.png'), png256);
fs.writeFileSync(path.join(outDir, 'icon.ico'), encodeICO(pngs));
fs.writeFileSync(path.join(runDir, 'icon.png'), png256);
fs.writeFileSync(path.join(runDir, 'tray.png'), sized(16).png());
fs.writeFileSync(path.join(runDir, 'tray@2x.png'), sized(32).png());
console.log('icons →', outDir, runDir);
