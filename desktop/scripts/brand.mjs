// 앱 아이콘 원본(사용자가 준 도트 그림 assets/brand/icon-source.png, 1024×1024 = 64×64 도트 × 16)을
// 크기별로 만드는 도구 (Windows 아이콘 · 안드로이드 런처 아이콘 공용, Node 전용)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodePNG } from './png.mjs';

export const BRAND_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'brand');
export const ICON_BG = '#6e4325'; // 안드로이드 적응형 아이콘 배경(나무 결 색)

export function loadIconSource() {
  return decodePNG(fs.readFileSync(path.join(BRAND_DIR, 'icon-source.png')));
}

/** 도트 원본으로 줄이기: 칸(cell)마다 가운데 점을 집는다 → 64×64 */
export function pixelArt(src, cells = 64) {
  const cell = src.w / cells;
  const data = new Uint8ClampedArray(cells * cells * 4);
  for (let y = 0; y < cells; y++) for (let x = 0; x < cells; x++) {
    const sx = Math.floor((x + 0.5) * cell), sy = Math.floor((y + 0.5) * cell);
    data.set(src.data.subarray((sy * src.w + sx) * 4, (sy * src.w + sx) * 4 + 4), (y * cells + x) * 4);
  }
  return { w: cells, h: cells, data };
}

/** 아무 크기로: 키울 때는 가장 가까운 점, 줄일 때는 넓이 평균(작은 아이콘도 뭉개지지 않게) */
export function resize(img, W, H = W) {
  const out = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    const y0 = (y * img.h) / H, y1 = ((y + 1) * img.h) / H;
    for (let x = 0; x < W; x++) {
      const x0 = (x * img.w) / W, x1 = ((x + 1) * img.w) / W;
      if (x1 - x0 <= 1 && y1 - y0 <= 1) {
        const sx = Math.min(img.w - 1, Math.floor((x0 + x1) / 2)), sy = Math.min(img.h - 1, Math.floor((y0 + y1) / 2));
        out.set(img.data.subarray((sy * img.w + sx) * 4, (sy * img.w + sx) * 4 + 4), (y * W + x) * 4);
        continue;
      }
      const acc = [0, 0, 0, 0];
      let n = 0;
      for (let sy = Math.floor(y0); sy < Math.ceil(y1); sy++) for (let sx = Math.floor(x0); sx < Math.ceil(x1); sx++) {
        const i = (sy * img.w + sx) * 4;
        const a = img.data[i + 3];
        acc[0] += img.data[i] * a; acc[1] += img.data[i + 1] * a; acc[2] += img.data[i + 2] * a; acc[3] += a;
        n++;
      }
      const o = (y * W + x) * 4;
      if (acc[3]) { out[o] = acc[0] / acc[3]; out[o + 1] = acc[1] / acc[3]; out[o + 2] = acc[2] / acc[3]; }
      out[o + 3] = acc[3] / n;
    }
  }
  return { w: W, h: H, data: out };
}

/** 모양 밖 투명 */
export function clip(img, mask) {
  for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) if (!mask(x + 0.5, y + 0.5)) img.data[(y * img.w + x) * 4 + 3] = 0;
  return img;
}
export const roundRect = (w, r) => (x, y) => {
  const cx = Math.min(Math.max(x, r), w - r);
  const cy = Math.min(Math.max(y, r), w - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
};
export const circle = (w) => (x, y) => (x - w / 2) ** 2 + (y - w / 2) ** 2 <= (w / 2) ** 2;

/** 크기별 아이콘: 64 의 배수는 정수 배 도트, 그 밖은 원본에서 넓이 평균 */
export function iconAt(size, { src = loadIconSource(), art = pixelArt(src) } = {}) {
  return size % 64 === 0 ? resize(art, size) : resize(src, size);
}
