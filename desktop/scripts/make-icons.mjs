// 앱·트레이 아이콘 생성 (용사가 달력을 색연필로 칠하는 뒷모습, src/shared/app-art.js): node scripts/make-icons.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Canvas, encodeICO } from './png.mjs';
import { iconArt, scaleNearest, clipTo } from '../src/shared/app-art.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'build'); // 설치 파일용 (electron-builder)
const runDir = path.join(root, 'assets', 'icons'); // 앱 실행 중에 쓰는 아이콘
fs.mkdirSync(outDir, { recursive: true });
fs.mkdirSync(runDir, { recursive: true });

const art = iconArt(); // 32×32
const round = (w, r) => (x, y) => {
  const cx = Math.min(Math.max(x, r), w - r);
  const cy = Math.min(Math.max(y, r), w - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
};

/** size 정사각 아이콘: 32 배수면 정수 배율, 아니면 가까운 점으로. 모서리는 둥글게 */
function sized(size) {
  const img = scaleNearest(art, size);
  if (size >= 32) clipTo(img, round(size, size * 0.18));
  const cv = new Canvas(size, size);
  cv.blit(img, 0, 0, 1);
  return cv;
}

const sizes = [16, 32, 48, 64, 128, 256];
const pngs = sizes.map((size) => ({ size, png: sized(size).png() }));
const png256 = pngs.find((p) => p.size === 256).png;
fs.writeFileSync(path.join(outDir, 'icon.png'), png256);
fs.writeFileSync(path.join(outDir, 'icon.ico'), encodeICO(pngs));
fs.writeFileSync(path.join(runDir, 'icon.png'), png256);
fs.writeFileSync(path.join(runDir, 'tray.png'), sized(16).png());
fs.writeFileSync(path.join(runDir, 'tray@2x.png'), sized(32).png());
console.log('icons →', outDir, runDir);
