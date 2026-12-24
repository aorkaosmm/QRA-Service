// 스프라이트 → 캔버스/이미지 변환 (캐시). 렌더러 전용.
import { rasterize, flipX } from '../../shared/pixel.js';
import {
  gearFrom,
  UI_ICONS, CATEGORY_ICONS, composeHero,
  CHEST_CLOSED, CHEST_OPEN, CHEST_PALETTE, CHEST_GOLD_PALETTE, POTION, POTION_PALETTE,
  GEM_ROWS, gemPalette, HORN, HORN_PALETTE, CHEST_RAID_PALETTE, MONSTER_COLORS, SLIME_FRAMES, SLIME_COLORS, CROWN, CROWN_PALETTE,
} from '../../shared/sprites.js';
import { BOSS_ART, BOSS_ARCHS, BOSS_W, BOSS_H } from '../../shared/boss-art.js';
import { MONSTER_ARCHS, MONSTER_PALETTES } from '../../shared/monsters.js';
import { auraParts, jobLook, rgba } from '../../shared/job-looks.js';
import { GEMS, GEM_ORDER, RARITIES } from '../../core/constants.js';
import { itemArt, itemArtKey, ART, wornKey } from '../../shared/item-art.js';
import { setFxParts, setFxOutline } from '../../shared/set-fx.js';

/** 크기 제한이 있는 캐시: 넘치면 가장 먼저 넣은 것부터 버린다 (오래 켜 두는 위젯 · 필드에서 메모리가 계속 늘지 않게) */
function capped(max) {
  const m = new Map();
  const set = m.set.bind(m);
  m.set = (k, v) => { set(k, v); if (m.size > max) m.delete(m.keys().next().value); return m; };
  return m;
}
const canvasCache = capped(2500);
const urlCache = capped(4000);

function toCanvas(img) {
  const c = document.createElement('canvas');
  c.width = img.w;
  c.height = img.h;
  c.getContext('2d').putImageData(new ImageData(img.data, img.w, img.h), 0, 0);
  return c;
}

/** 문자열 격자 + 팔레트 → 캔버스(정수 배율) */
export function spriteCanvas(rows, palette, { scale = 1, flip = false, key = null } = {}) {
  const k = key ? `${key}|${scale}|${flip ? 1 : 0}` : null;
  if (k && canvasCache.has(k)) return canvasCache.get(k);
  const base = toCanvas(rasterize(flip ? flipX(rows) : rows, palette));
  let out = base;
  if (scale !== 1) {
    out = document.createElement('canvas');
    out.width = base.width * scale;
    out.height = base.height * scale;
    const ctx = out.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(base, 0, 0, out.width, out.height);
  }
  if (k) canvasCache.set(k, out);
  return out;
}

/** 단색 실루엣 (피격 번쩍임용) */
export function silhouette(canvas, color = '#ffffff') {
  const c = document.createElement('canvas');
  c.width = canvas.width;
  c.height = canvas.height;
  const ctx = c.getContext('2d');
  ctx.drawImage(canvas, 0, 0);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, c.width, c.height);
  return c;
}

/**
 * 그림 둘레 테두리 (한 색): 한 색으로 칠한 그림을 상하좌우로 px 픽셀씩 밀어 깐 뒤 그림 자리는 비운다 (풀세트 이펙트 테두리).
 * 결과는 그림보다 사방 px 픽셀 큰 캔버스 → (그림 x - px, 그림 y - px)에 그린다. 안드로이드 FieldRenderer.outline 과 같은 방식.
 */
const outlineCache = new WeakMap();
export function outlineCanvas(spr, color, px = 1) {
  let m = outlineCache.get(spr);
  if (!m) { m = new Map(); outlineCache.set(spr, m); }
  const key = `${color}|${px}`;
  if (m.has(key)) return m.get(key);
  const sil = silhouette(spr, color);
  const c = document.createElement('canvas');
  c.width = spr.width + px * 2;
  c.height = spr.height + px * 2;
  const x = c.getContext('2d');
  for (const [dx, dy] of [[0, 1], [2, 1], [1, 0], [1, 2]]) x.drawImage(sil, dx * px, dy * px);
  x.globalCompositeOperation = 'destination-out';
  x.drawImage(spr, px, px);
  m.set(key, c);
  return c;
}

function spriteURL(key, rows, palette) {
  if (urlCache.has(key)) return urlCache.get(key);
  const url = spriteCanvas(rows, palette).toDataURL();
  urlCache.set(key, url);
  return url;
}

const img = (url, w, h, scale, cls = '') =>
  `<img class="px ${cls}" src="${url}" width="${w * scale}" height="${h * scale}" alt="" draggable="false">`;

/** UI 아이콘 HTML (10×10 원본) */
export function uiIcon(name, scale = 2, cls = '') {
  const d = UI_ICONS[name];
  if (!d) return '';
  return img(spriteURL(`ui:${name}`, d.rows, d.palette), 10, 10, scale, cls);
}

export function catIcon(category, scale = 2, cls = '') {
  const d = CATEGORY_ICONS[category] || CATEGORY_ICONS.todo;
  return img(spriteURL(`cat:${category}`, d.rows, d.palette), 10, 10, scale, cls);
}

/** 장비 아이콘 HTML (16×16 도트, item-art.js — 장비마다 다른 그림). scale = 정수 배율 */
export function itemIcon(item, scale = 3, cls = '') {
  const a = itemArt(item);
  return img(spriteURL(`ia:${itemArtKey(item)}`, a.rows, a.palette), ART, ART, scale, cls);
}

/** 장비 그림 캔버스 (상자 개봉 · 대장간 · 필드가 패널과 같은 그림을 쓴다) */
export function itemCanvas(item, scale = 1) {
  const a = itemArt(item);
  return spriteCanvas(a.rows, a.palette, { scale, key: `ia:${itemArtKey(item)}` });
}

/** 분류마다 대표 모양 (무기 종류 아이콘 · 빈 칸 그림자) */
const REP_ARCH = { sword: 1, bow: 2, gun: 3, staff: 6, helmet: 4, armor: 7, cape: 4 };

/** 무기 종류 아이콘 (직업 화면): 그 무기의 대표 모양, 등급이 높을수록 좋은 재질 */
export function weaponIcon(type, scale = 2, rarity = 'rare') {
  const t = REP_ARCH[type] != null ? type : 'sword';
  const grade = rarity === 'legendary' ? 2 : rarity === 'epic' ? 1 : 0;
  return itemIcon({ slot: 'weapon', weaponType: t, base: `${t}-${REP_ARCH[t]}-${grade}`, rarity }, scale);
}

/** 빈 장비 칸 (흐린 그림자) */
export function slotIcon(slot, scale = 3, cls = '') {
  const cat = slot === 'weapon' ? 'sword' : slot;
  const a = itemArt({ slot, ...(slot === 'weapon' ? { weaponType: 'sword' } : {}), base: `${cat}-${REP_ARCH[cat] ?? 1}-0`, rarity: 'common' });
  const ghost = Object.fromEntries(Object.keys(a.palette).map((k) => [k, k === 'o' ? '#00000055' : '#ffffff1c']));
  return img(spriteURL(`slot:${slot}`, a.rows, ghost), ART, ART, scale, cls);
}

export function shopIcon(key, scale = 3) {
  if (key === 'potion') return img(spriteURL('shop:potion', POTION, POTION_PALETTE), 8, 11, scale);
  const pal = key === 'goldChest' ? CHEST_GOLD_PALETTE : CHEST_PALETTE;
  return img(spriteURL(`shop:${key}`, CHEST_CLOSED, pal), 12, 11, scale);
}

/** 용사 초상화를 캔버스에 그린다 (장비 반영) */
export function drawHero(canvas, pose, gear, { scale = 3, flip = false, aura = null, t = 0, setFx = null } = {}) {
  const c = composeHero(pose, gear);
  const sig = `hero:${pose}:${gearSig(gear)}`;
  const sprite = spriteCanvas(c.rows, c.palette, { scale, flip, key: sig });
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const dx = Math.round((canvas.width - sprite.width) / 2);
  const dy = canvas.height - sprite.height;
  // 3차 직업: 발밑 오라 (필드와 같은 모양 — 뒤쪽 → 용사 → 앞쪽 고리) · 풀세트 이펙트 (set-fx.js)
  const fx = dx + (flip ? 15 : 16) * scale;
  if (aura) drawAuraPx(ctx, fx, canvas.height, scale, aura, t, false);
  if (setFx) {
    drawSetFxPx(ctx, fx, canvas.height, scale, setFx, t, false);
    // 풀세트 테두리 (세트 장식 색, 숨 쉬듯)
    ctx.globalAlpha = setFxOutline(t);
    ctx.drawImage(outlineCanvas(sprite, setFx.c1, scale), dx - scale, dy - scale);
    ctx.globalAlpha = 1;
  }
  ctx.drawImage(sprite, dx, dy);
  if (aura) drawAuraPx(ctx, fx, canvas.height, scale, aura, t, true);
  if (setFx) drawSetFxPx(ctx, fx, canvas.height, scale, setFx, t, true);
}

/**
 * 풀세트 이펙트를 캔버스 픽셀로 (패널 초상): fx = 발밑 가운데 x, by = 바닥 y, s = 도트 배율, fxDef = setFxOf() 결과.
 * front = false 면 부드러운 빛 · 뒤쪽 도트, true 면 앞쪽 도트 (battle.js drawSetFx 와 같은 순서)
 */
export function drawSetFxPx(ctx, fx, by, s, fxDef, t, front) {
  const P = setFxParts(fxDef.kind, t);
  const col = (c) => (c ? fxDef.c2 : fxDef.c1);
  if (!front) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const g of P.glows) {
      const cx = fx + (g.x + 0.5) * s;
      const cy = by - (g.y + 0.5) * s;
      const r = g.r * s;
      const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      grad.addColorStop(0, rgba(col(g.c), g.a));
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    }
    ctx.restore();
  }
  for (const d of P.dots) {
    if (d.front !== front) continue;
    ctx.globalAlpha = d.a;
    ctx.fillStyle = col(d.c);
    ctx.fillRect(fx + Math.round(d.x) * s, by - (Math.round(d.y) + Math.max(1, Math.round(d.h))) * s, Math.max(1, Math.round(d.w)) * s, Math.max(1, Math.round(d.h)) * s);
  }
  ctx.globalAlpha = 1;
}

/**
 * 발밑 오라를 캔버스 픽셀로 (패널 초상 · 랭킹 · 파티 그림): fx = 발밑 가운데 x, by = 바닥 y (캔버스 픽셀), s = 도트 배율.
 * front = false 면 광원 · 뒤쪽 고리, true 면 앞쪽 고리 · 빛 알갱이 (battle.js drawAura 와 같은 순서)
 */
export function drawAuraPx(ctx, fx, by, s, color, t, front) {
  const A = auraParts(t);
  const dot = (d) => {
    ctx.globalAlpha = Math.max(0, Math.min(1, d.a));
    ctx.fillRect(fx + Math.round(d.x) * s, by - (Math.round(d.y) + 1) * s, s, s);
  };
  if (!front) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.translate(fx + s / 2, by - (A.glow.y + 0.5) * s);
    ctx.scale(1, A.glow.ry / A.glow.rx);
    const r = A.glow.rx * s;
    const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
    grad.addColorStop(0, color);
    grad.addColorStop(0.6, rgba(color, A.glow.mid));
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = Math.min(1, A.glow.a);
    ctx.fillStyle = grad;
    ctx.fillRect(-r, -r, r * 2, r * 2);
    ctx.restore();
  }
  ctx.fillStyle = color;
  for (const d of A.dots) if (d.front === front) dot(d);
  if (front) A.motes.forEach(dot);
  ctx.globalAlpha = 1;
}

export function gearSig(gear) {
  const w = gear.weapon ? (gear.weapon.type || gear.weapon.weaponType || 'sword')[0] : '';
  return ['weapon', 'helmet', 'armor', 'cape'].map((s) => (gear[s] ? gear[s].rarity[0] : '-')).join('') + w + (gear.job ? `:${gear.job}` : '') + `|${wornKey(gear)}`;
}

/* ── 던전 · 레이드 ─────────────────────────────── */

/** 장비 조각 (등급 색의 부서진 쇳조각) */
const SHARD_ROWS = ['......oo..', '..oo.oxmo.', '.oxmooxmo.', '.oxmmoxmmo', '..ommoommo', '.oo.oo.oo.', 'oxmo..oo..', 'oxmmooxmo.', '.ommmoomo.', '..ooo..o..'];
export function shardIcon(rarity, scale = 2, cls = '') {
  const c = RARITIES[rarity] ? RARITIES[rarity].color : '#ffffff';
  return img(spriteURL(`shard:${rarity}`, SHARD_ROWS, { o: '#1a1423', x: '#ffffff', m: rarity === 'common' ? '#b9c0cc' : c }), 10, 10, scale, cls);
}
export function gemIcon(key, scale = 2, cls = '') {
  const g = GEMS[key];
  if (!g) return '';
  return img(spriteURL(`gem:${key}`, GEM_ROWS, gemPalette(g)), 10, 10, scale, cls);
}

const CHEST_PALS = { wood: CHEST_PALETTE, gold: CHEST_GOLD_PALETTE, raid: CHEST_RAID_PALETTE };

/** 보물 상자 아이콘 (나무 · 황금 · 레이드) */
export function chestIcon(kind = 'wood', scale = 3, open = false) {
  const pal = CHEST_PALS[kind] || CHEST_PALETTE;
  return img(spriteURL(`chest:${kind}:${open ? 1 : 0}`, open ? CHEST_OPEN : CHEST_CLOSED, pal), 12, 11, scale);
}

export function raidChestIcon(scale = 3, open = false) {
  return chestIcon('raid', scale, open);
}

/** 장비 등급 문자열 · 장비 객체 → composeHero 형식 (sprites.js gearFrom, 예전 이름 그대로 내보낸다) */
export { gearFrom };

/** 용사 캔버스 (정수 배율, 캐시) */
export function heroSprite(pose, gear, scale = 1, flip = false) {
  const c = composeHero(pose, gear);
  return spriteCanvas(c.rows, c.palette, { scale, flip, key: `hero:${pose}:${gearSig(gear)}` });
}

/** 다른 플레이어 초상 HTML (랭킹·파티 목록) */
export function heroImg(gearRarities, scale = 2, pose = 'idle0') {
  const gear = gearFrom(gearRarities);
  const key = `heroimg:${pose}:${gearSig(gear)}`;
  if (!urlCache.has(key)) {
    // 3차 직업은 발밑 오라를 한 장면으로 같이 그린다
    const spr = heroSprite(pose, gear, 1);
    const aura = jobLook(gear.job).aura;
    let out = spr;
    if (aura) {
      out = document.createElement('canvas');
      out.width = 32;
      out.height = 24;
      const c = out.getContext('2d');
      drawAuraPx(c, 16, 24, 1, aura, 0.6, false);
      c.drawImage(spr, 0, 0);
      drawAuraPx(c, 16, 24, 1, aura, 0.6, true);
    }
    urlCache.set(key, out.toDataURL());
  }
  return img(urlCache.get(key), 32, 24, scale, 'hero-img');
}

function monsterPalette(color, tick = 0) {
  if (color === 'rainbow') {
    const g = GEMS[GEM_ORDER[Math.floor(tick / 6) % GEM_ORDER.length]];
    return { g: g.color, G: g.shade, l: g.light, w: '#ffffff', e: INK_EYES, o: '#1a1423' };
  }
  return MONSTER_COLORS[color] || SLIME_COLORS[color] || SLIME_COLORS.green;
}
const INK_EYES = '#1a1423';

/** 몬스터(슬라임) 1배 캔버스. frame: idle | squash | stretch | hurt */
export function monsterSprite(color, frame = 'idle', tick = 0) {
  const key = `mon:${color}:${frame}:${color === 'rainbow' ? Math.floor(tick / 6) % 6 : 0}`;
  return spriteCanvas(SLIME_FRAMES[frame] || SLIME_FRAMES.idle, monsterPalette(color, tick), { key });
}

/**
 * 보스 1배 캔버스: 슬라임 + (왕관) + (뿔). 위쪽 여백 6칸에 장식을 얹는다.
 * 그림은 오른쪽을 본다. flip 이면 좌우를 뒤집어 왼쪽(용사 쪽)을 본다.
 * @returns {HTMLCanvasElement} 18×18
 */
export function bossSprite(color, { crown = false, horns = false, art = '', frame = 'idle', tick = 0, flip = false } = {}) {
  const A = BOSS_ART[art];
  if (A) return spriteCanvas(BOSS_ARCHS[A.arch][frame] || BOSS_ARCHS[A.arch].idle, A.pal, { flip, key: `bossart:${art}:${frame}` });
  const key = `boss:${color}:${crown ? 1 : 0}${horns ? 1 : 0}:${frame}:${color === 'rainbow' ? Math.floor(tick / 6) % 6 : 0}`;
  if (flip) {
    const fk = `${key}:flip`;
    if (canvasCache.has(fk)) return canvasCache.get(fk);
    const src = bossSprite(color, { crown, horns, frame, tick });
    const out = document.createElement('canvas');
    out.width = src.width;
    out.height = src.height;
    const g = out.getContext('2d');
    g.translate(src.width, 0);
    g.scale(-1, 1);
    g.drawImage(src, 0, 0);
    canvasCache.set(fk, out);
    return out;
  }
  if (canvasCache.has(key)) return canvasCache.get(key);
  const out = document.createElement('canvas');
  out.width = 18;
  out.height = 18;
  const ctx = out.getContext('2d');
  const body = monsterSprite(color, frame, tick);
  ctx.drawImage(body, 0, 6);
  const top = frame === 'squash' ? 6 + 4 : frame === 'stretch' ? 6 : 6 + 2;
  if (horns) {
    const h = spriteCanvas(HORN, HORN_PALETTE, { key: 'horn' });
    const hf = spriteCanvas(HORN, HORN_PALETTE, { flip: true, key: 'horn' });
    ctx.drawImage(h, 3, top - 3);
    ctx.drawImage(hf, 11, top - 3);
  }
  if (crown) ctx.drawImage(spriteCanvas(CROWN, CROWN_PALETTE, { key: 'crown' }), 5, top - 4);
  canvasCache.set(key, out);
  return out;
}

/** 보스 그림 HTML (던전 단추 · 상세). 그림은 오른쪽을 보고, flip 이면 왼쪽(용사 쪽)을 본다 */
export function bossImg(color, { crown = false, horns = false, art = '', flip = false, scale = 3, cls = '' } = {}) {
  const key = `bossimg:${color}:${crown ? 1 : 0}${horns ? 1 : 0}:${art}:${flip ? 1 : 0}`;
  let url = urlCache.get(key);
  if (!url) {
    url = bossSprite(color, { crown, horns, art, flip }).toDataURL();
    urlCache.set(key, url);
  }
  return BOSS_ART[art] ? img(url, BOSS_W, BOSS_H, scale, cls) : img(url, 18, 18, scale, cls);
}

/** 슬라임 몬스터 그림 HTML (요일 던전 단추 · 상세) */
export function slimeImg(color, scale = 3, cls = '') {
  const key = `slimeimg:${color}`;
  let url = urlCache.get(key);
  if (!url) {
    url = monsterSprite(color).toDataURL();
    urlCache.set(key, url);
  }
  return img(url, 18, 12, scale, cls);
}

/**
 * 사냥터 몬스터 아이콘 (체형 그림 × 몬스터 색, 필드와 같은 그림). 왕관 · 뿔은 필드처럼 머리 맨 윗줄에 얹는다.
 * 체형마다 크기가 달라도 18×20 칸 바닥 가운데에 맞춰서, 나란히 놓으면 발끝이 맞는다.
 */
const MOB_ICON_W = 18;
const MOB_ICON_H = 20;
export function mobIcon(id, arch, scale = 2, { crown = false, horns = false, cls = '' } = {}) {
  const key = `mobicon:${id}:${arch}:${crown ? 1 : 0}${horns ? 1 : 0}`;
  let url = urlCache.get(key);
  if (!url) {
    const A = MONSTER_ARCHS[arch] || MONSTER_ARCHS.slime;
    const rows = A.frames.idle;
    const pal = MONSTER_PALETTES[id] || SLIME_COLORS[id] || MONSTER_COLORS[id] || SLIME_COLORS.green;
    const c = document.createElement('canvas');
    c.width = MOB_ICON_W;
    c.height = MOB_ICON_H;
    const g = c.getContext('2d');
    const x0 = Math.floor((MOB_ICON_W - A.w) / 2);
    const y0 = MOB_ICON_H - A.h;
    g.drawImage(spriteCanvas(rows, pal, { key: `mb:${id}:${arch}:idle` }), x0, y0);
    if (crown || horns) {
      let top = 0;
      while (top < rows.length - 1 && !/[^.]/.test(rows[top])) top++;
      const ty = y0 + top;
      const cx = Math.round(x0 + A.w / 2);
      if (horns) {
        g.drawImage(spriteCanvas(HORN, HORN_PALETTE, { key: 'horn' }), cx - 6, ty - 3);
        g.drawImage(spriteCanvas(HORN, HORN_PALETTE, { flip: true, key: 'horn' }), cx + 2, ty - 3);
      }
      if (crown) {
        const cr = spriteCanvas(CROWN, CROWN_PALETTE, { key: 'crown' });
        g.drawImage(cr, Math.round(cx - cr.width / 2), ty - cr.height + 2);
      }
    }
    url = c.toDataURL();
    urlCache.set(key, url);
  }
  return img(url, MOB_ICON_W, MOB_ICON_H, scale, cls);
}
