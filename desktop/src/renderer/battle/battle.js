// 작업표시줄 전투: 용사가 작업표시줄 위를 걸으며 슬라임과 싸운다.
// 피격 시 뒤로 튕겨 나가고(넉백) 머리 위로 데미지 숫자가 떠오른다. 임무 보상은 하늘에서 상자로 떨어진다.
import { resolveApi } from '../shared/api.js';
import { heroStats, fieldBossLocked, killXp } from '../../core/progression.js';
import { BATTLE, GEMS, STAGE_AURAS } from '../../core/constants.js';
import { dayKey } from '../../core/dates.js';
import {
  composeHero, SLIME_COLORS, CROWN, CROWN_PALETTE, CHEST_CLOSED, CHEST_OPEN,
  CHEST_PALETTE, CHEST_GOLD_PALETTE, COIN_FRAMES, COIN_PALETTE, FONT_3X5, INK,
  GEAR_COLORS, MONSTER_COLORS, GEM_ROWS, gemPalette, HORN, HORN_PALETTE,
} from '../../shared/sprites.js';
import {
  spriteCanvas, silhouette, outlineCanvas, gearSig, bossSprite, heroSprite as allyHeroSprite, gearFrom, itemCanvas,
} from '../shared/sprite-canvas.js';
import * as P from './places.js';
import * as A from './activity.js';
import { setSoundEnabled, sfx } from '../shared/sfx.js';
import { bossAura, bossHit } from './bossfx.js';
import { BOSS_MOVE, bossMoveAt, bossMotion, bossFace, hitSpan, hitsOnHero } from '../../core/boss-moves.js';
import { AUTO_FIRST, PROJ_COLORS, ATTACKS, autoSkillOf, attackOf, elemGlow } from '../../core/skills.js';
import * as FX from './skillfx.js';
import * as SF from './stagefx.js';
import { fieldProgress, monsterById, MONSTER_PROJ } from '../../core/field-stages.js';
import { MONSTER_ARCHS, MONSTER_PALETTES } from '../../shared/monsters.js';
import { SKILL_ART } from '../../shared/skill-art.js';
import { WEAPON_ART_ANGLE } from '../../shared/item-art.js';
import { jobLook, jobTitle, jobTitleColor, auraParts, rgba } from '../../shared/job-looks.js';
import { setFxOf, setFxParts, setFxOutline } from '../../shared/set-fx.js';

const canvasEl = document.getElementById('stage');
// 도트 1칸 = CSS 몇 px (기본 3, 모바일처럼 좁은 곳은 <canvas data-scale="2">)
const CSS_PX = Number(canvasEl && canvasEl.dataset.scale) || 3;
const GRAVITY = 560; // 도트/초²
const HERO_SPEED = 30;
const RARITY_COLOR = { common: '#f4f6fa', uncommon: '#5cd65c', rare: '#4a9dff', epic: '#b65cff', legendary: '#ffe03a' };
// 사냥터 단계 몬스터 · 보스 (안드로이드 Field.java 와 같은 값)
const WALK_SPEED = 13; // 걷는 몬스터 (도트/초)
const FLY_SPEED = 14; // 나는 몬스터
const AIM_TIME = 0.35; // 원거리 몬스터: 쏘기 전에 힘 모으기
const SHOT_GRAV = 240; // 포물선 투사체 중력
const BOSS_CALL = 2.6; // 보스 등장 경고
/* 손맛 (타격 순간의 시간표). 안드로이드 Field.java · FieldRenderer.java 의 같은 이름 값과 같다 */
const LAG_HOLD = 0.3; // 깎인 체력을 밝게 남겨 두는 시간
const LAG_DRAIN = 1.2; // 그 뒤 빠지는 빠르기 (최대 체력 / 초)
const HIT_T = 0.3; // 맞은 몸이 눌렸다 돌아오는 시간
const DEATH_T = 0.35; // 쓰러져 갈라지는 시간
const DROP_WARN = 0.9; // 보스가 떨어질 자리 표적이 보이는 시간
const RAGE = 0.3; // 보스 격분 (체력 비율)
const LOW_HP = 0.25; // 용사 체력 부족
const BOSS_FIRST = 3; // 보스가 들어와서 첫 스킬까지
const BOSS_RECOVER = 0.45; // 스킬을 쓰고 잠깐 멈춤
const DROP_SPEED = 220; // 떨어지는 바위 · 운석
const MOB_CAP = 7; // 소환으로 늘어나는 몬스터 상한

const canvas = canvasEl;
const ctx = canvas.getContext('2d');
let S = 3; // 기기 픽셀 / 도트
let W = 400; // 도트 단위 폭
let H = 50;
let dpr = 1;

const rand = (a, b) => a + Math.random() * (b - a);
const randi = (a, b) => Math.floor(rand(a, b + 1));
const easeOut = (u) => 1 - (1 - u) * (1 - u);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

const game = {
  api: null,
  state: null,
  stats: null,
  gear: {},
  gearKey: '',
  hero: null,
  slimes: [],
  coins: [],
  chests: [],
  particles: [],
  texts: [],
  labels: [],
  bubble: null,
  spawnT: 2.5,
  kills: 0,
  kingEvery: 20,
  shake: 0,
  flash: 0,
  flashColor: '#ffffff',
  pending: { kills: 0, kings: 0, coins: 0, faints: 0, dgKills: 0, fieldKills: 0, visSec: 0, boss: 0 },
  reportT: 5,
  hover: null,
  ignoring: true,
  chatterT: rand(90, 160),
  time: 0,
  // 장소: field(사냥터) · inn(여관) · travel(던전 가는 길) · dungeon(던전·보스)
  scene: 'field',
  seq: null,
  panel: null,
  room: null,
  npc: null,
  food: null,
  bandage: false,
  place: null,
  act: null,
  actKey: null,
  pendingReturn: null,
  lastResult: null,
  signs: [],
  fade: 0,
  fadeCx: null,
  fadeW: 95,
  gemFx: [],
  allies: [],
  // 던전 탭(위젯 창)의 전투: { key, extra(터치 · 필살기 피해), ended, practice(연습 전투 장소) }
  fight: null,
  // 스킬 이펙트 · 원거리 투사체 · 맞은 자리 빛 · 연속 시전 대기
  fx: [],
  shots: [],
  hitFx: [],
  echo: [],
  autoSig: '',
  // 사냥터 단계 (field-stages.js): 지금 단계 · 나와 있는 보스 · 보스 등장 경고 · 쓰러뜨리고 단계가 오르기를 기다리는 단계
  stage: null,
  stageN: 1,
  boss: null,
  bossCall: 0,
  bossDown: 0,
  // 몬스터 투사체 · 보스 스킬 효과
  mobShots: [],
  hazards: [],
  // 소환된 부하 (몬스터 목록을 도는 중에는 넣지 않고 한 바퀴 끝나면)
  summonQ: [],
  // 스킬이 세운 벽 (몬스터 · 몬스터 투사체를 막는다) · 미끼 (몬스터가 그쪽으로)
  walls: [],
  taunt: null,
  mobUid: 0,
};

/* ───────────── 스킬 이펙트 그리기 도구 (도트 좌표, y = 땅에서 위로) ───────────── */

const G = {
  get H() { return H; },
  px(x, y, w, h, color, a = 1) {
    if (a <= 0.01 || w <= 0 || h <= 0) return;
    const hh = Math.max(1, Math.round(h));
    ctx.globalAlpha = Math.min(1, a);
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x), H - Math.round(y) - hh, Math.max(1, Math.round(w)), hh);
    ctx.globalAlpha = 1;
  },
  /** 광원: 더하기 합성으로 밝게 */
  glow(x, y, r, color, a = 1) {
    if (a <= 0.01 || r <= 0) return;
    const cx = x + 0.5;
    const cy = H - 1 - y + 0.5;
    const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    grad.addColorStop(0, color);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = Math.min(1, a);
    ctx.fillStyle = grad;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  },
  /** 납작한 광원 (발밑 오라): 가로 rx · 세로 ry 타원, 60% 지점에서 mid 배로 옅어진다 */
  glowFlat(x, y, rx, ry, color, a = 1, mid = 0.5) {
    if (a <= 0.01 || rx <= 0 || ry <= 0) return;
    ctx.save();
    ctx.translate(x + 0.5, H - 1 - y + 0.5);
    ctx.scale(1, ry / rx);
    const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    grad.addColorStop(0, color);
    grad.addColorStop(0.6, rgba(color, mid));
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = Math.min(1, a);
    ctx.fillStyle = grad;
    ctx.fillRect(-rx, -rx, rx * 2, rx * 2);
    ctx.restore();
  },
  line(x0, y0, x1, y1, color, a = 1) {
    const n = Math.max(1, Math.round(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
    for (let i = 0; i <= n; i++) G.px(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, 1, 1, color, a);
  },
  ring(cx, cy, rx, ry, color, a = 1, from = 0, to = Math.PI * 2) {
    if (rx <= 0 || ry <= 0 || a <= 0.01) return;
    const n = Math.max(8, Math.round((rx + ry) * Math.abs(to - from) * 0.6));
    for (let i = 0; i <= n; i++) {
      const t = from + ((to - from) * i) / n;
      G.px(cx + Math.cos(t) * rx, cy + Math.sin(t) * ry, 1, 1, color, a);
    }
  },
  disc(cx, cy, r, color, a = 1) {
    if (r <= 0 || a <= 0.01) return;
    const rr = Math.ceil(r);
    for (let yy = -rr; yy <= rr; yy++) {
      const w = Math.sqrt(Math.max(0, r * r - yy * yy));
      if (w > 0.2) G.px(cx - w, cy + yy, Math.max(1, w * 2), 1, color, a);
    }
  },
  /** 스킬 그림 (skill-art.js): (x, y) = 그림 아래 가운데(발밑) */
  sprite(name, frame, x, y, flip = false, a = 1) {
    const art = SKILL_ART[name];
    if (!art || a <= 0.01) return;
    const f = art.frames[frame] ? frame : Object.keys(art.frames)[0];
    const spr = spriteCanvas(art.frames[f], art.pal, { flip, key: `sk:${name}:${f}` });
    const ax = flip ? art.w - art.ax : art.ax;
    ctx.globalAlpha = Math.min(1, a);
    ctx.drawImage(spr, Math.round(x - ax), H - Math.round(y) - art.h);
    ctx.globalAlpha = 1;
  },
  /** 크기를 바꿔 그리는 스킬 그림 (전설 무기 고유 스킬의 나무 · 탈것) */
  spriteS(name, frame, x, y, flip = false, a = 1, sc = 1) {
    const art = SKILL_ART[name];
    if (!art || a <= 0.01 || sc <= 0) return;
    const f = art.frames[frame] ? frame : Object.keys(art.frames)[0];
    const spr = spriteCanvas(art.frames[f], art.pal, { flip, key: `sk:${name}:${f}` });
    const ax = flip ? art.w - art.ax : art.ax;
    ctx.globalAlpha = Math.min(1, a);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(spr, Math.round(x - ax * sc), H - Math.round(y) - Math.round(art.h * sc), Math.round(art.w * sc), Math.round(art.h * sc));
    ctx.globalAlpha = 1;
  },
  /** 거대한 무기: 장비 그림을 px 크기로, 가리키는 각도 ang(도, 앞 = 0 · 위 = 90)로 */
  weapon(key, art, cat, x, y, px, ang, flip = false, a = 1) {
    if (a <= 0.01 || px <= 0) return;
    const spr = spriteCanvas(art.rows, art.palette, { key: `ia:${key}` });
    ctx.save();
    ctx.translate(Math.round(x), H - Math.round(y));
    if (flip) ctx.scale(-1, 1);
    ctx.rotate((-(ang - (WEAPON_ART_ANGLE[cat] || 0)) * Math.PI) / 180);
    ctx.globalAlpha = Math.min(1, a);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(spr, -px / 2, -px / 2, px, px);
    ctx.restore();
  },
  /** 시전한 쪽(용사 · 파티원) 모습을 한 색으로: 잔상 · 분신 (color 가 null 이면 본래 색) */
  owner: null,
  hero(x, y, flip, color, a = 1, pose = 'idle0') {
    if (a <= 0.01) return;
    const o = G.owner;
    const ally = o && o !== game.hero;
    const spr = ally ? allyHeroSprite(pose, allyGear(o), 1, flip) : heroSprite(pose, flip);
    ctx.globalAlpha = Math.min(1, a);
    ctx.drawImage(color ? tinted(spr, color) : spr, Math.round(x) - (flip ? 15 : 16), H - 24 - Math.round(y) - (ally ? 4 : 0));
    ctx.globalAlpha = 1;
  },
};

/** 파티원 장비 + 직업 (2차 망토 · 3차 오라) */
const allyGear = (a) => gearFrom({ ...(a.gear || {}), job: a.job || null });

/**
 * 3차 직업 발밑 오라: 납작한 광원 + 천천히 도는 빛 고리 + 피어오르는 빛 알갱이 (job-looks.js auraParts).
 * front = false 면 광원 · 뒤쪽 고리 (용사보다 먼저), true 면 앞쪽 고리 · 빛 알갱이 (용사 다음). (x, y) = 발밑 가운데
 */
function drawAura(x, y, color, t, a, front) {
  if (!color || a <= 0.02) return;
  const A = auraParts(t);
  if (!front) G.glowFlat(x, y + A.glow.y, A.glow.rx, A.glow.ry, color, A.glow.a * a, A.glow.mid);
  for (const d of A.dots) if (d.front === front) G.px(x + d.x, y + d.y, 1, 1, color, d.a * a);
  if (front) for (const m of A.motes) G.px(x + m.x, y + m.y, 1, 1, color, m.a * a);
}

/** 오라는 땅에 깔린다: 스킬로 떠오르면 높이만큼 옅어진다 */
const auraFade = (y) => clamp(1 - y / 30, 0.3, 1);

/**
 * 풀세트 이펙트 (set-fx.js setFxParts): 부드러운 빛 · 뒤쪽 도트는 용사보다 먼저, 앞쪽 도트는 용사 다음.
 * (x, y) = 발밑 가운데, fx = { kind, c1, c2 } (c1 = 세트 장식 색, c2 = 세트 보석 색)
 */
function drawSetFx(x, y, fx, t, a, front) {
  if (!fx || a <= 0.02) return;
  const P = setFxParts(fx.kind, t);
  const col = (c) => (c ? fx.c2 : fx.c1);
  if (!front) for (const g of P.glows) G.glow(x + g.x, y + g.y, g.r, col(g.c), g.a * a);
  for (const d of P.dots) if (d.front === front) G.px(x + d.x, y + d.y, d.w, d.h, col(d.c), d.a * a);
}

/** 한 색으로 칠한 그림 (캐시) */
const tintCache = new WeakMap();
function tinted(spr, color) {
  let m = tintCache.get(spr);
  if (!m) { m = new Map(); tintCache.set(spr, m); }
  if (!m.has(color)) m.set(color, silhouette(spr, color));
  return m.get(color);
}

/* ───────────── 화면 크기 ───────────── */

/** 캔버스를 감싼 요소 크기에 맞춘다 (Electron 전투 창에서는 창 전체, 모바일 시안에서는 전투 띠) */
function resize() {
  dpr = window.devicePixelRatio || 1;
  const host = canvas.parentElement || document.body;
  const rect = host.getBoundingClientRect();
  const cssW = Math.max(1, Math.round(rect.width || window.innerWidth));
  const cssH = Math.max(1, Math.round(rect.height || window.innerHeight));
  canvas.width = Math.max(1, Math.round(cssW * dpr));
  canvas.height = Math.max(1, Math.round(cssH * dpr));
  canvas.style.width = `${cssW}px`;
  canvas.style.height = `${cssH}px`;
  S = Math.max(1, Math.round(CSS_PX * dpr));
  W = Math.ceil(canvas.width / S);
  H = Math.ceil(canvas.height / S);
  if (game.hero) game.hero.x = clamp(game.hero.x, 8, W - 8);
}

/* ───────────── 스프라이트 ───────────── */

function heroSprite(pose, flip, white = false) {
  const key = `bh:${pose}:${game.gearKey}`;
  const c = composeHero(pose, game.gear);
  const spr = spriteCanvas(c.rows, c.palette, { flip, key });
  if (!white) return spr;
  const wk = `${key}|${flip}|white`;
  if (!heroSprite.white) heroSprite.white = new Map();
  if (!heroSprite.white.has(wk)) heroSprite.white.set(wk, silhouette(spr));
  return heroSprite.white.get(wk);
}

const slimePal = (color) => SLIME_COLORS[color] || MONSTER_COLORS[color] || SLIME_COLORS.green;

const crownSprite = () => spriteCanvas(CROWN, CROWN_PALETTE, { key: 'crown' });
const hornSprite = (flip) => spriteCanvas(HORN, HORN_PALETTE, { flip, key: 'horn' });
const mobPal = (key) => MONSTER_PALETTES[key] || slimePal(key);
/** 몬스터 대표 색 · 밝은 색 (터질 때 조각) */
function mobMain(s) {
  const p = mobPal(s.color);
  return p.b || p.a || p.g || '#ffffff';
}
const mobLight = (s) => mobPal(s.color).l || mobPal(s.color).w || mobMain(s);

/** 사냥터 몬스터 그림 (체형 그림 × 몬스터 색). white = 맞았을 때 하얗게 */
function mobSprite(key, arch, frame, flip, white = false) {
  const A = MONSTER_ARCHS[arch] || MONSTER_ARCHS.slime;
  const ck = `mb:${key}:${arch}:${frame}`;
  const spr = spriteCanvas(A.frames[frame] || A.frames.idle, mobPal(key), { flip, key: ck });
  if (!white) return spr;
  const wk = `${ck}:${flip}:w`;
  if (!mobSprite.white) mobSprite.white = new Map();
  if (!mobSprite.white.has(wk)) mobSprite.white.set(wk, silhouette(spr));
  return mobSprite.white.get(wk);
}

/** 그림에서 맨 위 칠해진 줄 (왕관 · 뿔 자리) */
const topRows = new Map();
function mobTop(arch, frame) {
  const k = `${arch}:${frame}`;
  if (!topRows.has(k)) {
    const A = MONSTER_ARCHS[arch] || MONSTER_ARCHS.slime;
    const rows = A.frames[frame] || A.frames.idle;
    let i = 0;
    while (i < rows.length - 1 && !/[^.]/.test(rows[i])) i++;
    topRows.set(k, i);
  }
  return topRows.get(k);
}
const chestSprite = (open, gold) => spriteCanvas(open ? CHEST_OPEN : CHEST_CLOSED, gold ? CHEST_GOLD_PALETTE : CHEST_PALETTE, { key: `chest:${open}:${gold}` });
const coinSprite = (f) => spriteCanvas(COIN_FRAMES[f], COIN_PALETTE, { key: `coin:${f}` });
/** 상자에서 떠오르는 장비 (16×16, 패널 아이콘과 같은 그림) */
const itemSprite = (item) => itemCanvas(item, 1);
const gemSprite = (key) => spriteCanvas(GEM_ROWS, gemPalette(GEMS[key]), { key: `gem:${key}` });

/** 3×5 비트맵 글꼴 (외곽선 포함) 캐시 */
const textCache = new Map();
function textSprite(text, color, scale = 1) {
  const key = `${text}|${color}|${scale}`;
  if (textCache.has(key)) return textCache.get(key);
  const chars = [...String(text).toUpperCase()];
  const gw = 3 * scale;
  const gh = 5 * scale;
  const gap = scale;
  const w = chars.length * (gw + gap) - gap + 2;
  const h = gh + 2;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  const plot = (fill, ox, oy) => {
    g.fillStyle = fill;
    chars.forEach((ch, i) => {
      const glyph = FONT_3X5[ch] || FONT_3X5[' '];
      for (let y = 0; y < 5; y++) {
        for (let x = 0; x < 3; x++) {
          if (glyph[y][x] === '1') g.fillRect(1 + i * (gw + gap) + x * scale + ox, 1 + y * scale + oy, scale, scale);
        }
      }
    });
  };
  for (const [ox, oy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, 1], [-1, 1], [1, -1]]) plot(INK, ox, oy);
  plot(color, 0, 0);
  if (textCache.size > 300) textCache.clear();
  textCache.set(key, c);
  // 피해 숫자는 끝없이 달라지므로 오래된 글자 그림은 버린다
  if (textCache.size > 400) textCache.delete(textCache.keys().next().value);
  return c;
}

/* ───────────── 생성 ───────────── */

function makeHero() {
  return {
    x: Math.round(W * 0.5), y: 0, vx: 0, vy: 0, face: -1, state: 'idle', t: 0, anim: 0,
    hp: game.stats.maxHp, invuln: 0, atkCd: 0, lastHit: -99, wanderX: null, wanderT: 2,
    hitDone: false, walking: false, chest: null, hitFlash: 0,
    autoT: (game.stats.autos || []).map((a, i) => AUTO_FIRST[i % AUTO_FIRST.length]), kite: 0, castT: 0,
  };
}

function setState(h, s) {
  h.state = s;
  h.t = 0;
}

const SLIME_TYPES = {
  green: { hp: 1, atk: 1 },
  blue: { hp: 1.4, atk: 1.1 },
  red: { hp: 1.2, atk: 1.5 },
  purple: { hp: 1.8, atk: 1.3 },
  gold: { hp: 1, atk: 1 },
  metal: { hp: 1, atk: 0.8 },
};

/** 몬스터 하나 (사냥터 단계 몬스터 · 보물 슬라임 · 던전 슬라임 · 단계 보스 · 소환된 부하) */
function newMob(o) {
  const A = MONSTER_ARCHS[o.arch] || MONSTER_ARCHS.slime;
  const fly = A.move === 'fly';
  return {
    x: o.x, y: fly ? 5 : 0, vx: 0, vy: 0, face: o.face, color: o.color, arch: o.arch || 'slime', move: A.move,
    role: o.role || 'melee', kind: o.kind || 'normal', size: o.size || 1, name: o.name || '',
    hp: o.hp, maxHp: o.hp, atk: o.atk, def: o.def, speed: o.speed || 1,
    range: o.range || 0, shotCd: o.shotCd || 0, proj: o.proj || null, projColor: o.projColor || '#ffffff',
    shotT: rand(0.6, 1.4), aimT: 0, alt: fly ? rand(4, 7) : 0, phase: rand(0, 6.28),
    hopT: rand(0.2, 0.8), onGround: !fly, squash: 0, stretch: 0, flash: 0, lastHurt: -99,
    entered: false, dead: false, deadT: 0, t: 0, walking: false, stagger: 0, cast: null,
    uid: ++game.mobUid, st: freshStatus(), lagHp: o.hp, lagT: 0, hitT: 0, hitDir: 0, drop: false, rage: false, steamT: 0,
  };
}

/** 몬스터 상태 이상 (스킬 효과): 남은 시간(초)과 세기 */
function freshStatus() {
  return {
    slow: 0, slowV: 0, stun: 0, root: 0, rootLook: '', freeze: 0, freezeM: 0,
    burn: 0, burnM: 0, burnSpread: 0, burnTick: 0, spreadT: 0, bleed: 0, bleedM: 0, bleedTick: 0,
    poison: 0, poisonM: 0, poisonN: 0, poisonTick: 0, fear: 0, fearX: 0, vuln: 0, vulnV: 0,
    frog: 0, frogT: 0, lift: 0, liftM: 0, link: 0, linkV: 0, linkG: 0, mark: 0, markM: 0,
  };
}

/** 단계 몬스터 정의(field-stages.js) → 몬스터. 왕 = 크기 2 · 체력 6배 · 공격 1.6배 */
function stageMob(mon, { kind = 'normal', x = 0, face = 1 } = {}) {
  const king = kind === 'king';
  return newMob({
    color: mon.id, arch: mon.arch, role: mon.role, kind, size: king ? 2 : 1, name: mon.name,
    hp: Math.round(mon.hp * (king ? 6 : 1)), atk: mon.atk * (king ? 1.6 : 1), def: mon.def, speed: mon.speed,
    range: mon.range, shotCd: mon.shotCd, proj: mon.proj, projColor: mon.projColor, x, face,
  });
}

function spawnSlime({ forceKing = false } = {}) {
  const [bx0, bx1] = bounds();
  const fromLeft = game.scene === 'dungeon' ? false : Math.random() < 0.5;
  let m;
  if (game.scene === 'dungeon' && game.place && game.place.monster) {
    // 요일 던전: 그 던전의 슬라임 (용사 레벨 기준)
    const L = game.stats.level;
    const t = SLIME_TYPES[game.place.monster] || SLIME_TYPES.green;
    m = newMob({ color: game.place.monster, arch: 'slime', hp: Math.round((16 + 8 * L) * t.hp), atk: (3 + 1.4 * L) * t.atk, def: L * 0.4 });
  } else {
    // 사냥터: 지금 단계 몬스터 (근거리 A 40% · 근거리 B 35% · 원거리 25%), 보물 슬라임 (메탈 4% · 황금 4%), 정해진 마리수마다 왕
    const st = game.stage;
    const SL = st.level;
    const r = Math.random();
    if (forceKing) m = stageMob(st.monsters[0], { kind: 'king' });
    else if (r < 0.04) m = newMob({ color: 'metal', arch: 'slime', kind: 'metal', hp: 4 + Math.floor(SL / 3), atk: (3 + 1.4 * SL) * 0.8, def: SL * 0.4 });
    else if (r < 0.08) m = newMob({ color: 'gold', arch: 'slime', kind: 'gold', hp: 16 + 8 * SL, atk: 3 + 1.4 * SL, def: SL * 0.4 });
    else {
      const q = Math.random();
      m = stageMob(st.monsters[q < 0.4 ? 0 : q < 0.75 ? 1 : 2]);
    }
  }
  m.x = fromLeft ? bx0 - 20 * m.size : bx1 + 20 * m.size;
  m.face = fromLeft ? 1 : -1;
  game.slimes.push(m);
  if (m.kind === 'king') {
    game.shake = Math.max(game.shake, 2);
    addText('KING!', fromLeft ? 30 : W - 30, 26, '#ffd447', 2);
  }
  return m;
}

function addText(text, x, y, color, scale = 1, { vy = 22, life = 1.0, delay = 0, stack = false } = {}) {
  // stack: 같은 자리에 막 뜬 숫자가 있으면 그 위로 (여러 번 맞을 때 숫자가 겹치지 않게)
  if (stack) for (let k = 0; k < 4 && game.texts.some((t) => t.t < 0.3 && Math.abs(t.x - x) < 9 && Math.abs(t.y - y) < 5 * t.scale); k++) y += 6;
  game.texts.push({ text: String(text), x, y, color, scale, vy, life, t: -delay });
  if (game.texts.length > 50) game.texts.shift();
}

function addLabel(text, x, y, color, { life = 2.2, vy = 6, size = 1, delay = 0, stack = false } = {}) {
  // stack: 아직 떠 있는 라벨과 겹치면 한 줄 위로 (스킬 이름이 연달아 뜰 때)
  if (stack) for (let k = 0; k < 4 && game.labels.some((l) => l.t < l.life - 0.15 && Math.abs(l.x - x) < 36 && Math.abs(l.y - y) < 5); k++) y += 5;
  game.labels.push({ text, x, y, color, life, vy, t: -delay, size });
  if (game.labels.length > 12) game.labels.shift();
}

function burst(x, y, color, n = 8, { speed = 70, up = 90, life = 0.6, size = 1 } = {}) {
  for (let i = 0; i < n; i++) {
    game.particles.push({
      x, y, vx: rand(-speed, speed), vy: rand(up * 0.4, up * 1.2), life: rand(life * 0.6, life), t: 0, color, size, grav: true,
    });
  }
  if (game.particles.length > 260) game.particles.splice(0, game.particles.length - 260);
}

function sparkle(x, y, color, n = 10) {
  for (let i = 0; i < n; i++) {
    game.particles.push({ x: x + rand(-10, 10), y: y + rand(0, 14), vx: rand(-8, 8), vy: rand(14, 34), life: rand(0.6, 1.2), t: 0, color, size: 1, grav: false, twinkle: true });
  }
}

function dust(x, n = 4) {
  for (let i = 0; i < n; i++) {
    game.particles.push({ x: x + rand(-3, 3), y: 1, vx: rand(-25, 25), vy: rand(5, 18), life: rand(0.25, 0.45), t: 0, color: 'rgba(230,230,240,0.55)', size: 1, grav: false });
  }
}

function say(text, life = 4) {
  game.bubble = { text, t: 0, life };
}

/* ───────────── 손맛 ───────────── */

/** 설정: 흔들림 · 번쩍임 줄이기 */
const calmFx = () => Boolean(game.state && game.state.settings && game.state.settings.reduceFx);

/** 순간 멈춤: 큰 한 방에만 (1.2초에 한 번까지, force 는 보스 · 왕 처치) */
function hitStop(sec, force = false) {
  if (calmFx() || (!force && game.time - (game.stopAt ?? -99) < 1.2)) return;
  game.stopAt = game.time;
  game.stopT = Math.max(game.stopT || 0, sec);
}

/** 체력은 바로 깎이고, 잃은 만큼은 LAG_HOLD 동안 남았다가 빠진다 */
function lagHit(o, before) {
  if (!(o.lagHp > before)) { o.lagHp = before; o.lagT = LAG_HOLD; }
}
function lagStep(o, hp, max, dt) {
  if (!(o.lagHp > hp)) { o.lagHp = hp; return; }
  if (o.lagT > 0) o.lagT -= dt;
  else o.lagHp = Math.max(hp, o.lagHp - max * LAG_DRAIN * dt);
}

/** 맞은 몸의 눌림 (+ 납작 · − 길쭉): 처음 가장 크고 한 번 되튄 뒤 돌아온다. 큰 몬스터는 조금만 */
function hitSquash(hitT, size) {
  if (!(hitT > 0)) return 0;
  const t = HIT_T - hitT;
  return (size > 1 ? 0.09 : 0.22) * Math.exp(-t * 9) * Math.cos(t * 24);
}

/** 심장 박동 (1초에 두근 한 번, 두 박 사이 0.14초): 0~1 */
function heartBeat(t) {
  const u = t % 1;
  return u < 0.14 ? 1 - u / 0.14 : u < 0.32 ? 1 - (u - 0.14) / 0.18 : 0;
}

/** 격분한 보스의 붉은 맥박 (1초에 3번): 0~1 */
const ragePulse = (t) => (calmFx() ? 0.5 : 0.5 + 0.5 * Math.sin(t * Math.PI * 6));

/** 격분한 보스 머리 양쪽의 김 */
function steam(x, y) {
  for (const d of [-1, 1]) game.particles.push({ x: x + d * 6, y, vx: d * rand(14, 26), vy: rand(10, 18), life: rand(0.35, 0.5), t: 0, color: 'rgba(255,214,206,0.7)', size: 2, grav: false, puff: true });
}

/* ───────────── 전투 ───────────── */

function nearestSlime(h) {
  let best = null;
  let bd = Infinity;
  for (const s of game.slimes) {
    if (s.dead || !s.entered) continue;
    const d = Math.abs(s.x - h.x);
    if (d < bd) { bd = d; best = s; }
  }
  return best;
}

function rollHeroDamage(mult = 1) {
  const st = game.stats;
  const crit = Math.random() < st.critChance;
  const amount = st.atk * rand(0.85, 1.15) * (crit ? st.critMult : 1) * mult;
  return { amount, crit };
}

/** 근접(전사): 앞의 적을 베고 밀쳐낸다 */
function heroStrike() {
  const h = game.hero;
  const reach = game.stats.attack.range + 8;
  let hit = false;
  for (const s of game.slimes) {
    if (s.dead) continue;
    const dx = (s.x - h.x) * h.face;
    if (dx > -6 && dx < reach + s.size * 8 && Math.abs(s.y - h.y) < 14 * s.size) {
      damageSlime(s, rollHeroDamage(game.stats.attack.mult), h.face);
      hit = true;
    }
  }
  if (hit) sfx('hit');
}

/** 이동 속도 (이동 속도 옵션) */
const heroSpeed = () => HERO_SPEED * (1 + (game.stats.move || 0));
/** 기본 공격 간격 (공격 속도 옵션) */
const attackCd = () => game.stats.attack.cd / (1 + (game.stats.aspd || 0));
/** 원거리 공격 빛깔: 장비 원소 피해 옵션이 있으면 그 원소 색 */
const shotGlow = () => elemGlow(game.stats);

/** 원거리 기본 공격 한 발 (밀쳐내기 없음) */
function fireShot(target, boss = false) {
  const h = game.hero;
  const atk = game.stats.attack;
  const hd = FX.shotFrom(atk.proj, h.x, h.y, h.face, !boss && target ? Math.abs(target.x - h.x) : Infinity);
  const bn = boss ? bossNow(game.place) : null;
  const tx = boss ? bn.x - 8 : target ? target.x : hd.x + h.face * atk.range;
  const ty = boss ? 10 + bn.dy : target ? target.y + 5 * target.size : hd.y;
  const shot = FX.makeShot(atk, { x: hd.x, y: hd.y, dir: h.face, tx, ty, color: PROJ_COLORS[atk.proj] || '#ffffff', glow: shotGlow() });
  shot.roll = boss ? null : rollHeroDamage(atk.mult);
  shot.boss = boss;
  shot.fire = (h.fireT || 0) > 0;
  game.shots.push(shot);
  if (atk.proj === 'bullet') game.hitFx.push({ kind: 'muzzle', x: hd.x, y: hd.y, color: '#fff3a8', t: 0, life: 0.08 });
  sfx('hit');
}

/** 체력 회복 (흡혈 · 처치 회복): 조금씩 모아서 숫자로 */
function healHero(amount) {
  const h = game.hero;
  if (!(amount > 0) || h.state === 'faint') return;
  const before = h.hp;
  h.hp = Math.min(game.stats.maxHp, h.hp + amount);
  h.healAcc = (h.healAcc || 0) + (h.hp - before);
  if (h.healAcc >= 1 && game.time - (h.healShown || 0) > 0.7) {
    addText(`+${Math.round(h.healAcc)}`, h.x + 8, h.y + 18, '#6fdc8c', 1, { life: 0.9 });
    h.healAcc = 0;
    h.healShown = game.time;
  }
}

/**
 * 적에게 피해. knock = 밀쳐내기(전사의 근접 공격), color = 스킬 피해 숫자 색, share = 영혼 결속으로 나눠 주기
 * 약화(vuln) 중이면 더 아프다
 */
function damageSlime(s, { amount, crit }, dir, { knock = true, color = null, share = true } = {}) {
  const st = s.st;
  if (st && st.vuln > 0) amount *= 1 + st.vulnV;
  const dmg = s.kind === 'metal' ? (crit ? 2 : 1) : Math.max(1, Math.round(amount - s.def * 0.5));
  lagHit(s, s.hp);
  s.hp -= dmg;
  s.flash = 0.12;
  s.hitT = HIT_T;
  if (dir) s.hitDir = dir;
  s.lastHurt = game.time;
  if (knock && !s.cast) {
    // 큰 몬스터는 덜 밀리고, 보스는 거의 밀리지 않는다 (스킬을 쓰는 중에는 꿈쩍도 안 함)
    const boss = s.kind === 'boss';
    const big = s.size > 1;
    s.vx = dir * (boss ? 20 : big ? 40 : 95);
    s.vy = boss ? 30 : big ? 55 : 105;
    s.onGround = false;
    s.stagger = boss ? 0.15 : 0.35;
  }
  const top = s.y + 12 * s.size;
  addText(crit ? `${dmg}!` : `${dmg}`, s.x + rand(-3, 3), top + 2, crit ? '#ffd447' : color || '#ffffff', crit ? 2 : 1, { stack: true });
  if (crit) {
    game.shake = Math.max(game.shake, 3);
    burst(s.x, s.y + 6 * s.size, '#ffffff', 6, { speed: 60, up: 60, life: 0.35 });
  }
  if (game.stats.leech > 0 && s.kind !== 'metal') healHero(dmg * game.stats.leech);
  // 영혼 결속: 묶인 다른 적도 나눠 받는다 (나눠 받은 피해는 다시 나누지 않는다)
  if (share && st && st.link > 0) {
    for (const o of game.slimes) {
      if (o === s || o.dead || !(o.st.link > 0) || o.st.linkG !== st.linkG) continue;
      damageSlime(o, { amount: dmg * st.linkV + o.def * 0.5, crit: false }, dir, { knock: false, color: '#7fe3ff', share: false });
    }
  }
  if (s.hp <= 0 && !s.dead) killSlime(s);
}

function killSlime(s) {
  s.dead = true;
  s.deadT = 0;
  // 조각은 맞은 쪽으로 튄다
  for (let i = 0; i < 5 * s.size; i++) game.particles.push({ x: s.x, y: s.y + rand(3, 9) * s.size, vx: (s.hitDir || 1) * rand(40, 120), vy: rand(30, 90), life: rand(0.3, 0.5), t: 0, color: i % 2 ? mobMain(s) : mobLight(s), size: s.size, grav: true });
  if (s.kind === 'king') hitStop(0.1, true);
  // 현상금 표식: 쓰러지면 터지면서 주변 적에게 피해, 동전을 더 떨어뜨린다
  const bounty = s.st && s.st.mark > 0;
  if (bounty) {
    s.st.mark = 0;
    burst(s.x, s.y + 6, '#ffd447', 14, { speed: 80, up: 90, life: 0.5 });
    game.hitFx.push({ kind: 'magic', x: s.x, y: s.y + 6, color: '#ffd447', t: 0, life: 0.35 });
    game.shake = Math.max(game.shake, 2);
    for (const o of game.slimes) {
      if (o === s || o.dead || Math.abs(o.x - s.x) > 16) continue;
      damageSlime(o, { amount: game.stats.atk * s.st.markM, crit: false }, Math.sign(o.x - s.x) || 1, { knock: false, color: '#ffd447' });
    }
  }
  if (game.stats.onKill > 0) healHero(game.stats.maxHp * game.stats.onKill);
  burst(s.x, s.y + 5 * s.size, mobMain(s), 10 * s.size, { speed: 70 * s.size, up: 110, life: 0.7, size: s.size });
  burst(s.x, s.y + 5 * s.size, mobLight(s), 5 * s.size, { speed: 60, up: 90, life: 0.5 });
  if (game.scene === 'dungeon' && game.place) {
    // 던전에서는 동전 대신 반짝임. 보석은 정해진 때(정산과 같은 계산)에 따로 나온다
    sparkle(s.x, s.y + 6, '#ffffff', 4);
    game.kills += 1;
    game.pending.kills += 1;
    if (!game.place.boss) game.pending.dgKills += 1;
    return;
  }
  const boss = s.kind === 'boss';
  const coins = boss ? randi(20, 28) : s.kind === 'king' ? randi(10, 14) : s.kind === 'metal' ? randi(5, 8) : s.kind === 'gold' ? randi(4, 6) : randi(1, 2);
  // 동전 한 닢 값은 단계가 오를수록 오른다
  const value = game.stage ? game.stage.coin : 1;
  const extra = bounty ? randi(2, 3) : 0;
  for (let i = 0; i < coins + extra; i++) {
    game.coins.push({ x: s.x, y: s.y + 6, vx: rand(-45, 45), vy: rand(90, 150), t: 0, magnet: false, value, f: randi(0, 1) });
  }
  game.kills += 1;
  game.pending.kills += 1;
  game.pending.fieldKills += 1;
  // 처치 경험치 숫자: 1이 안 되는 몫은 모아서, 한꺼번에 잡으면 합쳐서
  game.xpFloat = (game.xpFloat || 0) + (game.killXp || 0);
  if (game.xpFloat >= 1 && game.time - (game.xpFloatAt ?? -9) > 0.35) {
    addText(`+${Math.floor(game.xpFloat)} EXP`, s.x, s.y + 20, '#7fe3ff', 1, { life: 0.9 });
    game.xpFloat -= Math.floor(game.xpFloat);
    game.xpFloatAt = game.time;
  }
  if (s.kind === 'king') {
    game.pending.kings += 1;
    game.shake = Math.max(game.shake, 5);
    addText('KING DOWN!', s.x, s.y + 30, '#ffd447', 2, { life: 1.6 });
  }
  if (boss) bossDefeated(s);
}

/** 단계 보스를 쓰러뜨렸다: 바로 알려서 다음 단계로 (보상 상자는 엔진 보상으로 하늘에서 떨어진다) */
function bossDefeated(s) {
  game.boss = null;
  game.bossDown = game.stageN;
  game.pending.boss = game.stageN;
  game.hazards = [];
  game.mobShots = [];
  hitStop(0.2, true);
  game.shake = Math.max(game.shake, 8);
  game.flash = 0.5;
  game.flashColor = s.tint || '#ffe9a8';
  burst(s.x, s.y + 10, '#ffd447', 26, { speed: 110, up: 140, life: 0.9, size: 2 });
  sparkle(s.x, 6, '#ffd447', 24);
  addText('BOSS DOWN!', s.x, s.y + 34, '#ffd447', 2, { life: 2.2, vy: 8 });
  sfx('levelup');
  flushReport();
}

/**
 * 용사가 맞는다. o = { atk, mult, x(때린 쪽), heavy(왕 · 보스: 크게 튕김), ranged(투사체: 조금 튕김), dot(지속 피해: 튕김 · 무적 없음), color }
 * src = 부딪힌 몬스터 (반대로 튕겨 나간다. 보스는 그대로)
 */
function hurtHero(o, src = null) {
  const h = game.hero;
  const st = game.stats;
  const push = src && src.kind !== 'boss';
  // 회피: 피해 · 넉백 없이 (부딪힌 몬스터만 튕겨 나간다)
  if (st.dodge > 0 && Math.random() < st.dodge) {
    if (!o.dot) h.invuln = 0.6;
    if (push) {
      const d = Math.sign(h.x - src.x) || -src.face || 1;
      src.vx = -d * 50;
      src.vy = 70;
      src.onGround = false;
    }
    addText('MISS', h.x, h.y + 26, '#9fd8ff', 1, { life: 0.8 });
    return;
  }
  const raw = o.atk * (o.mult || 1) * rand(0.8, 1.2);
  const dmg = Math.max(1, Math.round((raw * 100) / (100 + st.def * 4)));
  lagHit(h, h.hp);
  h.hp -= dmg;
  h.lastHit = game.time;
  if (o.heavy && !o.dot) hitStop(0.07);
  const dir = Math.sign(h.x - o.x) || (src ? -src.face : 0) || 1;
  if (o.dot) {
    h.hitFlash = 0.06;
    addText(`${dmg}`, h.x + rand(-3, 3), h.y + 22, o.color || '#ff8fa3', 1, { life: 0.7, stack: true });
  } else {
    h.invuln = 1.0;
    h.hitFlash = 0.1;
    // 넉백: 맞은 반대 방향으로 튕겨 나간다
    h.vx = dir * (o.heavy ? 170 : o.ranged ? 70 : 125);
    h.vy = o.heavy ? 150 : o.ranged ? 70 : 120;
    h.face = -dir;
    setState(h, 'hurt');
    addText(`${dmg}`, h.x + rand(-2, 2), h.y + 24, '#ff4d6d', o.heavy ? 2 : 1);
    game.shake = Math.max(game.shake, o.heavy ? 4 : 2);
    dust(h.x, 5);
    sfx('hurt');
  }
  if (push && !o.dot) {
    src.vx = -dir * 45;
    src.vy = 60;
    src.onGround = false;
  }
  if (h.hp <= 0) {
    h.hp = 0;
    setState(h, 'faint');
    h.vx = dir * 60;
    game.pending.faints += 1;
    addLabel('쓰러졌다…', h.x, 26, '#ff8fa3', { life: 2.2 });
  }
}

/** 몬스터와 부딪힘 */
function hitHero(s) {
  hurtHero({ atk: s.atk, x: s.x, heavy: s.size > 1 }, s);
}

/** 보스 스킬 · 투사체에 맞을 수 있는 때 (사냥터에서 깨어 있고 무적이 아닐 때). dot = 지속 피해는 무적과 상관없이 */
function canHurtHero(dot = false) {
  const h = game.hero;
  return game.scene === 'field' && !game.seq && h.state !== 'faint' && !heroDodging() && (dot || h.invuln <= 0);
}

function revive() {
  const h = game.hero;
  h.hp = game.stats.maxHp;
  h.invuln = 1.5;
  setState(h, 'cheer');
  h.vy = 120;
  sparkle(h.x, 4, '#7fe3ff', 14);
  addLabel('부활!', h.x, 30, '#7fe3ff');
}

/* ───────────── 갱신 ───────────── */

function updateHero(dt) {
  const h = game.hero;
  const st = game.stats;
  h.t += dt;
  h.anim += dt;
  h.invuln = Math.max(0, h.invuln - dt);
  h.atkCd = Math.max(0, h.atkCd - dt);
  h.hitFlash = Math.max(0, h.hitFlash - dt);
  lagStep(h, h.hp, st.maxHp, dt);
  h.vy -= GRAVITY * dt;
  h.y += h.vy * dt;
  if (h.y <= 0) { h.y = 0; h.vy = 0; }
  h.x += h.vx * dt;
  if (h.y === 0) h.vx *= Math.exp(-8 * dt);
  if (Math.abs(h.vx) < 1) h.vx = 0;
  const [bx0, bx1] = bounds();
  h.x = clamp(h.x, bx0, bx1);
  h.walking = false;
  h.chew = Math.max(0, (h.chew || 0) - dt);
  h.kite = Math.max(0, (h.kite || 0) - dt);
  h.castT = Math.max(0, (h.castT || 0) - dt);
  h.graceT = Math.max(0, (h.graceT || 0) - dt);
  // 패시브 · 장비의 초당 체력 회복 (여관 · 쓰러짐 제외)
  if (st.regen > 0 && h.state !== 'faint' && h.state !== 'sleep' && game.scene !== 'inn' && h.hp < st.maxHp) {
    h.hp = Math.min(st.maxHp, h.hp + st.maxHp * st.regen * dt);
  }

  // 스킬로 움직이는 중(돌진 · 도약 · 순간이동): 스킬이 정한 자리에 있다
  if (h.mvLock > 0) {
    h.mvLock = Math.max(0, h.mvLock - dt);
    // 돌진 · 도약이 끝난 직후 잠깐은 부딪혀도 다치지 않는다 (착지하자마자 튕겨 나가지 않게)
    if (h.mvLock === 0 && !h.mvHold) h.graceT = 0.5;
    h.y = h.mvY || 0;
    h.vx = 0;
    h.vy = 0;
    if (h.state === 'attack' || h.state === 'hurt') setState(h, 'idle');
    if (isBossFight() && !game.seq) bossStep(dt);
    return;
  }
  // 쓰러지면 잠시 뒤 여관으로
  // 쓰러지면 잠시 뒤 여관으로 (레이드에서는 전투가 끝날 때까지 누워 있는다)
  if (h.state === 'faint' && !game.seq && !isBossFight()) { if (h.t > 2.2) startInn(); return; }
  if (game.seq) { stepSeq(dt); return; }
  if (game.scene === 'dungeon' && game.place && game.place.boss) { bossStep(dt); return; }
  if (h.state === 'hurt') { if (h.t > 0.4 && h.y === 0) setState(h, 'idle'); return; }
  if (h.state === 'attack') {
    const dur = h.atkDur || 0.36;
    if (!h.hitDone && h.t >= dur / 3) {
      h.hitDone = true;
      if (st.attack.kind === 'melee') heroStrike();
      else fireShot(h.shotTarget && !h.shotTarget.dead ? h.shotTarget : nearestSlime(h));
    }
    if (h.t >= dur) setState(h, 'idle');
    return;
  }
  if (h.state === 'open') {
    if (h.t >= 0.45) {
      if (h.chest) openChest(h.chest);
      h.chest = null;
      setState(h, 'cheer');
      h.vy = 110;
    }
    return;
  }
  if (h.state === 'cheer') { if (h.t >= 0.7 && h.y === 0) setState(h, 'idle'); return; }

  if (game.time - h.lastHit > 5 && h.hp < st.maxHp) h.hp = Math.min(st.maxHp, h.hp + st.maxHp * 0.03 * dt);

  let tx = null;
  const chest = game.chests.find((c) => c.state === 'closed' && c.landed);
  if (chest) {
    if (Math.abs(chest.x - h.x) < 7) {
      h.face = chest.x >= h.x ? 1 : -1;
      h.chest = chest;
      chest.state = 'opening';
      setState(h, 'open');
      return;
    }
    tx = chest.x;
  } else {
    const target = nearestSlime(h);
    const atk = st.attack;
    if (target) {
      const dx = target.x - h.x;
      const dist = Math.abs(dx);
      h.face = dx >= 0 ? 1 : -1;
      if (atk.kind === 'melee') {
        // 전사: 붙어서 베고 밀쳐낸다
        const reach = atk.range + target.size * 6;
        if (dist <= reach) {
          if (h.atkCd <= 0 && h.y === 0) { startAttack(h, target); return; }
        } else {
          tx = target.x - Math.sign(dx) * (reach - 4);
        }
      } else {
        // 마법사 · 거너 · 궁수: 사거리 안에서 쏘고, 너무 붙으면 조금 물러선다 (끝에 몰리면 그 자리에서 쏜다)
        const range = atk.range + target.size * 4;
        const close = Math.min(20, atk.range * 0.4) + target.size * 4;
        if (h.kite > 0 || dist < close) {
          const back = clamp(h.x - Math.sign(dx) * 24, bx0, bx1);
          if (Math.abs(back - h.x) > 3) {
            if (h.kite <= 0) h.kite = 0.7;
            tx = back;
          } else {
            h.kite = 0;
          }
        }
        if (tx === null) {
          if (dist <= range) {
            if (h.atkCd <= 0 && h.y === 0) { startAttack(h, target); return; }
          } else {
            tx = target.x - Math.sign(dx) * range * 0.8;
          }
        }
      }
    } else {
      h.wanderT -= dt;
      if (h.wanderT <= 0) {
        h.wanderX = Math.random() < 0.65 ? rand(bx0, bx1) : null;
        h.wanderT = rand(3, 8);
      }
      tx = h.wanderX;
    }
  }
  if (tx !== null && Math.abs(tx - h.x) > 2 && Math.abs(h.vx) < 25) {
    const dir = Math.sign(tx - h.x);
    h.face = dir;
    h.x = clamp(h.x + dir * heroSpeed() * dt, bx0, bx1);
    h.walking = true;
  }
}

/** 기본 공격 시작 (공격 속도에 맞춰 동작도 빨라진다) */
function startAttack(h, target) {
  setState(h, 'attack');
  h.hitDone = false;
  h.atkCd = attackCd();
  h.atkDur = Math.min(0.36, h.atkCd * 0.9);
  h.shotTarget = target || null;
}

/* ───────────── 자동 시전 스킬 · 투사체 ───────────── */

/** 적 목록 (가까운 순 x). 보스전이면 보스 앞 */
function targetsNear(x, range) {
  if (game.scene === 'dungeon' && game.place && game.place.boss) return game.place.dead ? [] : [bossNow(game.place).x - 6];
  return game.slimes
    .filter((s) => !s.dead && s.entered && Math.abs(s.x - x) <= range)
    .sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))
    .map((s) => s.x);
}

/* ── 스킬이 닿는 세계 (skillfx.js 의 w): 필드는 몬스터, 보스전은 보스(피해 숫자는 전투 시간표가 정한다) ── */

const isBossFight = () => game.scene === 'dungeon' && game.place && game.place.boss;
const mobHalf = (s) => 3 + s.size * 4;
const mobView = (s) => ({ id: s.uid, x: s.x, y: s.y, s: s.size, hp: s.hp / s.maxHp, maxHp: s.maxHp });
const liveMob = (id) => game.slimes.find((s) => s.uid === id && !s.dead && s.entered) || null;
/** 왕은 효과가 짧게, 보스는 아주 짧게 */
const statusK = (s) => (s.kind === 'boss' ? 0.3 : s.kind === 'king' ? 0.6 : 1);
const moveK = (s) => (s.kind === 'boss' ? 0.15 : s.kind === 'king' ? 0.5 : 1);
const STATUS_COLOR = { burn: '#ff9f43', bleed: '#ff4d6d', poison: '#9be15d' };

/** 스킬 한 번 맞기: 피해(치명 · 처형) → 효과 */
function skillHit(s, m, fx, E) {
  let roll = rollHeroDamage(m);
  if (E.some((e) => e.k === 'crit') && !roll.crit) roll = { amount: roll.amount * game.stats.critMult, crit: true };
  const ex = E.find((e) => e.k === 'exec');
  if (ex && s.kind !== 'boss' && s.kind !== 'metal' && s.hp / s.maxHp <= ex.v) {
    // 처형: 체력이 적게 남은 적은 한 번에
    roll = { amount: s.hp + s.def * 0.5 + 1, crit: true };
    addLabel('처형!', s.x, s.y + 14 * s.size + 6, fx.c, { life: 0.9, vy: 6, size: 0.8 });
  }
  const origin = E.find((e) => Number.isFinite(e.x));
  const ox = origin ? origin.x : fx.ox;
  damageSlime(s, roll, Math.sign(s.x - ox) || fx.dir, { knock: false, color: fx.c });
  if (!s.dead && E.length) applyEffects(s, E, fx, ox);
}

/** 상태 이상 걸기 (왕 · 보스는 짧게, 보스는 일부를 기절로 바꾼다) */
function applyEffects(s, E, fx, ox) {
  const st = s.st;
  const k = statusK(s);
  const boss = s.kind === 'boss';
  for (const e of E) {
    const t = e.t * k;
    switch (e.k) {
      case 'slow': st.slowV = st.slow > 0 ? Math.max(st.slowV, e.v) : e.v; st.slow = Math.max(st.slow, t); break;
      case 'stun': st.stun = Math.max(st.stun, t); break;
      case 'root':
        if (boss) { st.slow = Math.max(st.slow, t); st.slowV = Math.max(st.slowV, 0.5); } else { st.root = Math.max(st.root, t); st.rootLook = e.look || 'vine'; }
        break;
      case 'freeze':
        if (boss) st.stun = Math.max(st.stun, 0.5);
        else { st.freeze = Math.max(st.freeze, t); st.freezeM = Math.max(st.freezeM, e.m); }
        break;
      case 'burn':
        st.burn = Math.max(st.burn, e.t); // 지속 피해 시간은 줄이지 않는다
        st.burnM = Math.max(st.burnM, e.m);
        if (e.v > 0) st.burnSpread = Math.max(st.burnSpread, e.v);
        break;
      case 'bleed': st.bleed = Math.max(st.bleed, e.t); st.bleedM = Math.max(st.bleedM, e.m); break;
      case 'poison':
        st.poison = Math.max(st.poison, e.t);
        st.poisonM = Math.max(st.poisonM, e.m);
        st.poisonN = Math.min(e.v || 5, st.poisonN + 1);
        break;
      case 'fear':
        if (boss) st.stun = Math.max(st.stun, 0.4);
        else { st.fear = Math.max(st.fear, t); st.fearX = ox; }
        break;
      case 'vuln': st.vulnV = st.vuln > 0 ? Math.max(st.vulnV, e.v) : e.v; st.vuln = Math.max(st.vuln, e.t); break;
      case 'frog':
        if (boss) st.stun = Math.max(st.stun, 0.4);
        else { st.frog = Math.max(st.frog, t); s.aimT = 0; burst(s.x, s.y + 5, '#d8c8ff', 8, { speed: 40, up: 50, life: 0.4 }); }
        break;
      case 'lift':
        if (boss) st.stun = Math.max(st.stun, 0.4);
        else { st.lift = Math.max(st.lift, e.t); st.liftM = Math.max(st.liftM, e.m); s.aimT = 0; }
        break;
      case 'link': st.link = Math.max(st.link, e.t); st.linkV = e.v; st.linkG = e.x; break;
      case 'mark': st.mark = Math.max(st.mark, e.t); st.markM = Math.max(st.markM, e.m); break;
      case 'push': {
        if (boss || s.cast) break;
        const d = Math.sign(s.x - (Number.isFinite(e.x) ? e.x : ox)) || fx.dir;
        const big = s.size > 1;
        s.vx = d * e.v * (big ? 0.5 : 1);
        if (!(st.lift > 0) && s.move !== 'fly') { s.vy = Math.max(s.vy, big ? 30 : 50); s.onGround = false; }
        s.stagger = Math.max(s.stagger, 0.3);
        break;
      }
      case 'up':
        if (boss || s.cast || st.lift > 0) break;
        s.vy = e.v * (s.size > 1 ? 0.55 : 1);
        s.onGround = false;
        s.stagger = Math.max(s.stagger, 0.35);
        break;
      default:
    }
  }
  if (st.stun > 0 || st.freeze > 0) s.aimT = 0;
}

/** 상태 이상 진행: 시간 줄이기 · 지속 피해(0.5초마다) · 얼음 깨짐 · 부양 끝 내리꽂기 · 들불 번짐 */
function stepStatus(s, dt) {
  const st = s.st;
  const atk = game.stats.atk;
  const dot = (key, m, color) => damageSlime(s, { amount: atk * m + s.def * 0.5, crit: false }, 0, { knock: false, color, share: false });
  const wasFrozen = st.freeze > 0;
  const wasLifted = st.lift > 0;
  for (const key of ['slow', 'stun', 'root', 'freeze', 'fear', 'vuln', 'frog', 'lift', 'link', 'mark']) if (st[key] > 0) st[key] = Math.max(0, st[key] - dt);
  if (wasFrozen && st.freeze <= 0 && st.freezeM > 0) {
    // 얼음이 깨지며 추가 피해
    const m = st.freezeM;
    st.freezeM = 0;
    burst(s.x, s.y + 5 * s.size, '#bfe8ff', 12, { speed: 60, up: 70, life: 0.45 });
    damageSlime(s, { amount: atk * m + s.def * 0.5, crit: false }, 0, { knock: false, color: '#bfe8ff' });
    if (s.dead) return;
  }
  if (wasLifted && st.lift <= 0) {
    // 공중에 띄웠다가 내리꽂는다
    const m = st.liftM;
    st.liftM = 0;
    s.vy = s.move === 'fly' ? 0 : -260;
    game.shake = Math.max(game.shake, 2);
    game.hitFx.push({ kind: 'magic', x: s.x, y: s.y, color: '#bfe8ff', t: 0, life: 0.3 });
    if (m > 0) damageSlime(s, { amount: atk * m + s.def * 0.5, crit: false }, 0, { knock: false, color: '#bfe8ff' });
    if (s.dead) return;
  }
  for (const [key, tickKey, mKey] of [['burn', 'burnTick', 'burnM'], ['bleed', 'bleedTick', 'bleedM'], ['poison', 'poisonTick', 'poisonM']]) {
    if (!(st[key] > 0)) continue;
    st[key] = Math.max(0, st[key] - dt);
    st[tickKey] += dt;
    if (st[tickKey] >= 0.5) {
      st[tickKey] -= 0.5;
      dot(key, st[mKey] * (key === 'poison' ? st.poisonN : 1), STATUS_COLOR[key]);
      if (s.dead) return;
    }
    if (st[key] <= 0) { st[tickKey] = 0; if (key === 'poison') st.poisonN = 0; if (key === 'burn') st.burnSpread = 0; }
  }
  // 들불: 불붙은 적에게서 가까운 적에게 옮겨 붙는다
  if (st.burn > 0 && st.burnSpread > 0) {
    st.spreadT += dt;
    if (st.spreadT >= 0.6) {
      st.spreadT = 0;
      const o = game.slimes.filter((m) => m !== s && !m.dead && m.entered && !(m.st.burn > 0) && Math.abs(m.x - s.x) <= 14)
        .sort((a, b) => Math.abs(a.x - s.x) - Math.abs(b.x - s.x))[0];
      if (o) {
        st.burnSpread -= 1;
        o.st.burn = 2.5;
        o.st.burnM = st.burnM;
        o.st.burnSpread = st.burnSpread;
        game.hitFx.push({ kind: 'magic', x: o.x, y: o.y + 5, color: '#ff9f43', t: 0, life: 0.3 });
      }
    }
  }
}

const fieldWorld = {
  foes(x, range) {
    return game.slimes
      .filter((s) => !s.dead && s.entered && Math.abs(s.x - x) <= range + 2 * s.size)
      .sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))
      .map(mobView);
  },
  foe(id) { const s = liveMob(id); return s ? mobView(s) : null; },
  hit(x0, x1, m, fx, E) {
    let n = 0;
    for (const s of game.slimes.slice()) {
      if (s.dead || !s.entered) continue;
      const half = mobHalf(s);
      if (s.x + half < x0 || s.x - half > x1) continue;
      skillHit(s, m, fx, E);
      n += 1;
    }
    return n;
  },
  hitOne(id, m, fx, E) {
    const s = liveMob(id);
    if (!s) return 0;
    skillHit(s, m, fx, E);
    return 1;
  },
  /** 끌어당기기 (speed < 0 이면 밀어내기) */
  pull(x0, x1, cx, speed, dt) {
    for (const s of game.slimes) {
      if (s.dead || !s.entered || s.x < x0 || s.x > x1 || s.cast) continue;
      const d = cx - s.x;
      const step = Math.abs(speed) * dt * moveK(s);
      s.x += speed > 0 ? Math.sign(d) * Math.min(Math.abs(d), step) : -(Math.sign(d) || 1) * step;
    }
  },
  /** 함께 밀고 가기 (방패 돌진 · 굴러가는 포탄 · 회오리) */
  move(x0, x1, dx) {
    const [bx0, bx1] = bounds();
    for (const s of game.slimes) {
      if (s.dead || !s.entered || s.x < x0 || s.x > x1 || s.kind === 'boss') continue;
      s.x = clamp(s.x + dx * moveK(s), bx0, bx1);
    }
  },
  wall(x0, x1) { game.walls.push([x0, x1]); },
  taunt(x) { game.taunt = { x, t: game.time }; },
  heal(frac) { healHero(game.stats.maxHp * frac); },
  buff(kind, dur) { if (kind === 'fire') game.hero.fireT = dur; },
  shake(n) {
    game.shake = Math.max(game.shake, n);
    if (n >= 4) hitStop(0.07); // 3차 · 상위 전설 스킬의 마지막 한 방
  },
  bounds: () => bounds(),
  burst(x, y, color, n) { burst(x, y, color, n, { speed: 60, up: 80, life: 0.5 }); },
};

/** 보스전의 보스 (피해 · 효과는 보여 주기만: 숫자는 전투 시간표) */
const bossFoe = () => {
  const p = game.place;
  if (!p || !p.boss || p.dead) return null;
  const b = bossNow(p);
  return { id: -1, x: b.x - 6, y: 8 + b.dy, s: 3, hp: p.left / p.hp, maxHp: p.hp };
};
function bossTouch(fx, x) {
  const p = game.place;
  p.hurt = 0.12;
  const b = bossNow(p);
  burst(clamp(x, b.x - 14, b.x + 2), 14 + b.dy, fx.c, 4, { speed: 45, up: 60, life: 0.35 });
  showBossNum(fx);
  return 1;
}
const bossWorld = {
  foes() { const b = bossFoe(); return b ? [b] : []; },
  foe(id) { return id === -1 ? bossFoe() : null; },
  hit(x0, x1, m, fx) {
    const b = bossFoe();
    if (!b || x1 < b.x - 12 || x0 > b.x + 12) return 0;
    return bossTouch(fx, (x0 + x1) / 2);
  },
  hitOne(id, m, fx) { const b = id === -1 ? bossFoe() : null; return b ? bossTouch(fx, b.x) : 0; },
  pull() {},
  move() {},
  wall() {},
  taunt() {},
  heal() {},
  buff() {},
  shake(n) { game.shake = Math.max(game.shake, Math.min(n, 3)); },
  bounds: () => bounds(),
  burst(x, y, color, n) { burst(x, y, color, n, { speed: 60, up: 80, life: 0.5 }); },
};

/** 보스전 스킬 피해 숫자: 처음 맞힐 때 (안 맞히면 1.5초 뒤) */
function showBossNum(fx) {
  const n = fx.bossNum;
  if (!n || n.shown) return;
  n.shown = true;
  addText(n.text, n.x, n.y, n.color, n.scale, { life: 1.3, delay: n.delay, vy: 8 });
}

/** 스킬이 움직인 시전한 쪽(용사 · 파티원)을 그 자리에 놓는다 */
function applyMotion(f) {
  const mv = f.mv;
  if (!mv) return;
  const o = f.owner || game.hero;
  // 같은 프레임에 둘이면 움직이는 쪽이 이긴다 (제자리 동작은 양보)
  if (o.mvFrame === game.frame && mv.hold && !o.mvHold) return;
  const [bx0, bx1] = bounds();
  o.mvFrame = game.frame;
  o.mvLock = 0.08;
  o.mvHold = Boolean(mv.hold);
  o.x = clamp(mv.x, bx0 - 4, bx1 + 4);
  o.mvY = Math.max(0, mv.y);
  o.fxPose = mv.pose;
  o.fxAlpha = mv.a;
  o.fxFace = mv.face;
  if (o === game.hero) {
    o.y = o.mvY;
    o.vx = 0;
    o.vy = 0;
  }
}

/** 용사가 스킬로 움직이는 중(돌진 · 도약)이거나 막 끝난 참: 이때는 몬스터에 부딪혀도 다치지 않는다 */
const heroDodging = () => Boolean(game.hero) && ((game.hero.mvLock > 0 && !game.hero.mvHold) || (game.hero.graceT || 0) > 0);

/** 스킬 하나 시전 (필드) */
function castAuto(a, near, echo = false) {
  const h = game.hero;
  const dir = Math.sign(near[0] - h.x) || h.face;
  h.face = dir;
  h.castT = 0.35;
  h.castColor = a.color;
  const f = FX.castFx(a, { x: h.x, dir, tx: near[0], near, hand: h.y + 11 });
  f.owner = h;
  game.fx.push(f);
  addLabel(echo ? `${a.name} ×2` : a.name, h.x, h.y + 36, a.color, { life: 1.3, vy: 5, size: 0.9, stack: true });
  sparkle(h.x, 6, a.color, 6);
  sfx('hit');
  if (!echo && Math.random() < (game.stats.multicast || 0)) game.echo.push({ a, at: game.time + 0.35 });
}

/** 지금 스킬 묶음이 바뀌면(전직 · 장비) 시전 시각을 처음부터 */
function resetAutos() {
  const autos = game.stats.autos || [];
  game.autoSig = autos.map((a) => `${a.job}:${a.cd}`).join('|');
  if (game.hero) game.hero.autoT = autos.map((a, i) => AUTO_FIRST[i % AUTO_FIRST.length]);
}

/** 필드 · 요일 던전: 스킬마다 재사용 대기시간이 지나고 사거리 안에 적이 있으면 저절로 시전 */
function autoLogic(dt) {
  const h = game.hero;
  const autos = game.stats.autos || [];
  if (!autos.length || !h || h.state === 'faint' || h.state === 'sleep' || game.seq) return;
  if (game.scene !== 'field' && !(game.scene === 'dungeon' && game.place && !game.place.boss)) return;
  if (!h.autoT || h.autoT.length !== autos.length) resetAutos();
  // 돌진 · 도약하는 중에는 다른 돌진 · 도약 스킬을 잠깐 미룬다 (몸은 하나)
  const moving = h.mvLock > 0 && !h.mvHold;
  autos.forEach((a, i) => {
    h.autoT[i] -= dt;
    if (h.autoT[i] > 0) return;
    if (moving && !a.still) { h.autoT[i] = 0.1; return; }
    const near = targetsNear(h.x, a.reach);
    if (!near.length) { h.autoT[i] = 0; return; }
    castAuto(a, near);
    h.autoT[i] = a.cd;
  });
  for (const e of game.echo) {
    if (e.done || game.time < e.at) continue;
    if (h.mvLock > 0 && !h.mvHold && !e.a.still) { e.at = game.time + 0.1; continue; }
    e.done = true;
    const near = targetsNear(h.x, e.a.reach);
    if (near.length) castAuto(e.a, near, true);
  }
  game.echo = game.echo.filter((e) => !e.done);
}

function updateFxAll(dt) {
  const boss = isBossFight();
  const w = boss ? bossWorld : fieldWorld;
  game.frame = (game.frame || 0) + 1;
  game.walls = [];
  game.fx = game.fx.filter((f) => {
    let alive = false;
    try {
      alive = FX.stepFx(f, dt, w, (f.owner || game.hero).x);
      applyMotion(f);
    } catch (err) {
      // 스킬 하나가 잘못돼도 필드는 계속 움직인다
      console.error('[skill]', f.mech, err);
      return false;
    }
    if (f.bossNum && !f.bossNum.shown && f.t > 1.5) showBossNum(f);
    return alive;
  });
  if (game.hero) game.hero.fireT = Math.max(0, (game.hero.fireT || 0) - dt);
  for (const sh of game.shots) {
    if (!FX.stepShot(sh, dt)) { sh.dead = true; continue; }
    if (sh.boss) {
      const p = game.place;
      if (!p || !p.boss) { sh.dead = true; continue; }
      if (!p.dead && sh.x >= bossNow(p).x - 10) {
        sh.dead = true;
        p.hurt = 0.1;
        game.hitFx.push({ kind: sh.kind, x: sh.x, y: sh.y, color: sh.glow || sh.color, t: 0, life: 0.25 });
      }
      continue;
    }
    for (const m of game.slimes) {
      if (m.dead || !m.entered) continue;
      if (Math.abs(m.x - sh.x) <= 2 + m.size * 4 && Math.abs(m.y + 5 * m.size - sh.y) <= 7 * m.size) {
        damageSlime(m, sh.roll, sh.dir, { knock: false });
        sh.dead = true;
        game.hitFx.push({ kind: sh.kind, x: sh.x, y: sh.y, color: sh.glow || sh.color, t: 0, life: 0.25 });
        if (sh.fire) fireShotBlast(sh, m);
        break;
      }
    }
  }
  game.shots = game.shots.filter((sh) => !sh.dead);
  for (const e of game.hitFx) e.t += dt;
  game.hitFx = game.hitFx.filter((e) => e.t < e.life);
}

/** 과열 화염탄: 불붙은 탄이 맞은 자리에서 터진다 (주변 적에게 작은 피해 + 화상) */
function fireShotBlast(sh, hit) {
  game.hitFx.push({ kind: 'magic', x: sh.x, y: sh.y, color: '#ff7a3d', t: 0, life: 0.3 });
  burst(sh.x, sh.y, '#ff9f43', 6, { speed: 40, up: 40, life: 0.3 });
  for (const m of game.slimes) {
    if (m.dead || !m.entered || Math.abs(m.x - sh.x) > 7 + m.size * 3) continue;
    if (m !== hit) damageSlime(m, { amount: sh.roll.amount * 0.5, crit: false }, sh.dir, { knock: false, color: '#ff9f43' });
    if (!m.dead) { m.st.burn = Math.max(m.st.burn, 2); m.st.burnM = Math.max(m.st.burnM, 0.04); }
  }
}

function clearFx() {
  game.walls = [];
  game.taunt = null;
  game.fx = [];
  game.shots = [];
  game.hitFx = [];
  game.echo = [];
  game.mobShots = [];
  game.hazards = [];
}

function drawFxAll() {
  for (const sh of game.shots) FX.drawShot(sh, G);
  for (const f of game.fx) {
    G.owner = f.owner || game.hero;
    try {
      FX.drawFx(f, G);
    } catch (err) {
      console.error('[skill draw]', f.mech, err);
      f.broken = true;
    }
  }
  G.owner = null;
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  if (game.fx.some((f) => f.broken)) game.fx = game.fx.filter((f) => !f.broken);
  for (const e of game.hitFx) {
    if (e.kind === 'muzzle') G.glow(e.x, e.y, 5, e.color, 0.9 * (1 - e.t / e.life));
    else if (e.kind === 'mob') SF.drawMobHit(e.x, e.y, e.color, e.t / e.life, G);
    else FX.drawShotHit(e.kind, e.x, e.y, e.color, e.t / e.life, G);
  }
  const h = game.hero;
  if (h && h.castT > 0 && !h.hidden) G.glow(h.x, h.y + 10, 14, h.castColor || '#ffffff', 0.6 * (h.castT / 0.35));
}

function updateSlimes(dt) {
  const h = game.hero;
  const [bx0, bx1] = bounds();
  const active = game.scene === 'field' && !game.seq && h.state !== 'faint';
  // 미끼(눈사람): 가까운 몬스터는 용사 대신 미끼에게로
  const taunt = game.taunt && game.time - game.taunt.t < 0.2 ? game.taunt : null;
  for (const s of game.slimes) {
    s.t += dt;
    s.flash = Math.max(0, s.flash - dt);
    s.stagger = Math.max(0, (s.stagger || 0) - dt);
    s.hitT = Math.max(0, s.hitT - dt);
    if (s.dead) { s.deadT += dt; continue; }
    lagStep(s, s.hp, s.maxHp, dt);
    if (s.drop) { dropBoss(s, dt); continue; }
    if (s.kind === 'boss') rageStep(s, s.hp / s.maxHp, s.x, s.y + 20, dt);
    const st = s.st;
    stepStatus(s, dt);
    if (s.dead) continue;
    const prevX = s.x;
    // 기절 · 얼음 · 부양: 아무것도 못 한다. 개구리: 폴짝폴짝. 공포: 도망. 속박: 제자리 (쏘기는 한다)
    const held = st.stun > 0 || st.freeze > 0 || st.lift > 0;
    const frog = st.frog > 0;
    if (st.lift > 0) liftPhysics(s, dt);
    else if (s.move === 'fly' && !frog) flyPhysics(s, dt);
    else groundPhysics(s, dt);
    // 큰 몬스터(왕 · 보스)는 몸이 화면 밖으로 나가지 않게 안쪽으로
    const pad = (s.size - 1) * 10;
    if (s.entered) s.x = clamp(s.x, bx0 - 2 + pad, bx1 + 2 - pad);
    else if (s.x > bx0 + pad && s.x < bx1 - pad) s.entered = true;

    if (frog) frogHop(s, dt);
    else if (!held) {
      // 보스: 스킬을 쓰는 동안은 그 자리에서 (돌진은 스킬이 움직인다)
      const busy = s.kind === 'boss' && bossLogic(s, dt, active);
      if (!busy) {
        let dir = Math.sign(h.x - s.x) || 1;
        if (!s.entered) dir = s.x < (bx0 + bx1) / 2 ? 1 : -1; // 들어오는 중엔 무조건 안쪽으로
        else if (s.kind === 'metal') dir = -dir; // 메탈은 도망
        else if (st.fear > 0) dir = Math.sign(s.x - st.fearX) || -dir; // 공포: 포효한 쪽에서 멀리
        else if (taunt && Math.abs(taunt.x - s.x) < 90) dir = Math.sign(taunt.x - s.x) || dir;
        else if (h.state === 'faint') dir = Math.sin(s.t * 0.9 + s.phase) > 0 ? 1 : -1; // 기절하면 신나서 이리저리
        // 원거리 몬스터: 사거리 안이면 멈춰 서서 쏜다 (겁먹으면 쏘지 않는다)
        const calm = st.fear > 0;
        const inRange = s.role === 'ranged' && s.entered && h.state !== 'faint' && !calm && Math.abs(h.x - s.x) <= s.range;
        if (s.role === 'ranged') rangedLogic(s, dt, inRange && active);
        const speedK = st.root > 0 ? 0 : st.slow > 0 ? Math.max(0.15, 1 - st.slowV) : 1;
        moveMob(s, dt, dir, inRange || s.aimT > 0, speedK);
      }
    }
    // 스킬 벽: 넘어오지 못한다
    if (game.walls.length && s.kind !== 'boss') wallBlock(s, prevX);

    const calm = held || frog || st.fear > 0;
    if (active && !calm && h.invuln <= 0 && !heroDodging() && s.entered
      && Math.abs(s.x - h.x) < 5 + s.size * 6 && Math.abs(s.y - h.y) < 9 * s.size) {
      hitHero(s);
    }
  }
  game.slimes = game.slimes.filter((s) => !(s.dead && s.deadT > DEATH_T));
  if (game.summonQ.length) {
    game.slimes.push(...game.summonQ);
    game.summonQ = [];
  }
}

/** 부양: 공중에 둥실 떠 있다 (끝나면 내리꽂힌다) */
function liftPhysics(s, dt) {
  s.y += (16 - s.y) * Math.min(1, dt * 5);
  s.vy = 0;
  s.x += s.vx * dt;
  s.vx *= Math.exp(-6 * dt);
  s.onGround = false;
}

/** 개구리: 아무 데로나 폴짝 */
function frogHop(s, dt) {
  const st = s.st;
  st.frogT -= dt;
  if (s.onGround && st.frogT <= 0) {
    s.vx = rand(-28, 28);
    s.vy = rand(70, 100);
    s.onGround = false;
    st.frogT = rand(0.5, 1.0);
  }
}

/** 스킬 벽: 지난 프레임에 있던 쪽으로 되돌린다 */
function wallBlock(s, prevX) {
  const half = mobHalf(s);
  for (const [x0, x1] of game.walls) {
    const mid = (x0 + x1) / 2;
    if (prevX <= mid && s.x + half > x0) { s.x = Math.min(s.x, x0 - half); s.vx = Math.min(0, s.vx); }
    else if (prevX > mid && s.x - half < x1) { s.x = Math.max(s.x, x1 + half); s.vx = Math.max(0, s.vx); }
  }
}

/** 땅에 붙어 사는 몬스터 (통통 · 걷기): 중력 · 착지 · 미끄럼 */
function groundPhysics(s, dt) {
  s.vy -= GRAVITY * dt;
  s.y += s.vy * dt;
  s.x += s.vx * dt;
  if (s.y <= 0) {
    if (!s.onGround) {
      s.onGround = true;
      s.squash = 0.12;
      if (s.size > 1) { game.shake = Math.max(game.shake, 2); dust(s.x, 6); }
    }
    s.y = 0;
    s.vy = 0;
    s.vx *= Math.exp(-12 * dt);
  } else {
    s.onGround = false;
  }
  s.squash = Math.max(0, s.squash - dt);
  s.stretch = Math.max(0, s.stretch - dt);
}

/** 나는 몬스터: 정해진 높이에서 둥실둥실, 밀치면 밀렸다가 돌아온다 */
function flyPhysics(s, dt) {
  s.x += s.vx * dt;
  s.vx *= Math.exp(-5 * dt);
  if (s.vy !== 0) {
    s.y += s.vy * dt;
    s.vy *= Math.exp(-6 * dt);
    if (Math.abs(s.vy) < 4) s.vy = 0;
  }
  const target = s.alt + Math.sin(s.t * 4 + s.phase) * 1.5;
  s.y += (target - s.y) * Math.min(1, dt * 5);
  s.onGround = false;
}

/** 체형대로 용사 쪽으로: 통통(뛰기) · 걷기 · 날기. hold = 제자리 (원거리 몬스터가 사거리 안), speedK = 느려짐(0 = 속박) */
function moveMob(s, dt, dir, hold, speedK = 1) {
  const boss = s.kind === 'boss';
  const big = s.kind === 'king' || boss;
  if (s.move === 'hop') {
    s.hopT -= dt;
    // 밀쳐진 직후에만 잠깐 멈춘다 (원거리 공격은 밀쳐내지 못해 계속 다가온다)
    if (s.onGround && s.hopT <= 0 && s.stagger <= 0) {
      s.face = dir;
      if (hold || speedK <= 0) { s.hopT = rand(0.4, 0.8); return; }
      s.vx = dir * rand(28, 46) * s.speed * (big ? 0.75 : 1) * speedK;
      s.vy = rand(95, 130) * (big ? 0.9 : 1);
      s.onGround = false;
      s.stretch = 0.15;
      s.hopT = big ? rand(1.6, 2.4) : rand(0.8, 1.5);
    }
    return;
  }
  s.walking = false;
  if (s.stagger > 0 || (s.move === 'walk' && !s.onGround)) return;
  s.face = dir;
  if (hold || speedK <= 0) return;
  const sp = (s.move === 'fly' ? FLY_SPEED : WALK_SPEED) * s.speed * (boss ? 0.6 : big ? 0.75 : 1) * speedK;
  s.x += dir * sp * dt;
  s.walking = true;
}

/** 원거리 몬스터: 쏠 때가 되면 잠깐 힘을 모았다가(공격 그림) 투사체를 쏜다 */
function rangedLogic(s, dt, canShoot) {
  if (s.aimT > 0) {
    s.aimT -= dt;
    if (s.aimT <= 0) {
      s.aimT = 0;
      if (canShoot) fireMobShot(s);
    }
    return;
  }
  if (!canShoot || !(s.move === 'fly' || s.onGround)) return;
  s.shotT -= dt;
  if (s.shotT <= 0) {
    s.aimT = AIM_TIME;
    s.shotT = s.shotCd * rand(0.85, 1.15);
    s.face = Math.sign(game.hero.x - s.x) || s.face;
  }
}

/** 몬스터 손 · 입 위치 (투사체가 나가는 곳) */
function mobMouth(s) {
  const A = MONSTER_ARCHS[s.arch] || MONSTER_ARCHS.slime;
  return { x: s.x + s.face * 5 * s.size, y: s.y + Math.round(A.h * 0.55) * s.size };
}

function fireMobShot(s) {
  const h = game.hero;
  const P = MONSTER_PROJ[s.proj] || MONSTER_PROJ.seed;
  const m = mobMouth(s);
  const tx = h.x;
  const ty = h.y + 9;
  const dist = Math.max(8, Math.abs(tx - m.x));
  const dir = Math.sign(tx - m.x) || s.face;
  let vx;
  let vy;
  let grav = 0;
  if (P.motion === 'arc') {
    // 포물선: 날아가는 시간 동안 중력을 받아 용사 자리에 떨어진다
    const T = dist / P.speed;
    vx = (tx - m.x) / T;
    grav = SHOT_GRAV;
    vy = (ty - m.y) / T + 0.5 * grav * T;
  } else {
    vx = dir * P.speed;
    vy = ((ty - m.y) * P.speed) / dist;
  }
  game.mobShots.push({ kind: s.proj, x: m.x, y: m.y, vx, vy, grav, color: s.projColor, glow: P.glow, size: P.size, trail: P.trail, atk: s.atk, t: 0, life: 3, trailT: 0 });
  game.hitFx.push({ kind: 'muzzle', x: m.x, y: m.y, color: s.projColor, t: 0, life: 0.12 });
}

/** 몬스터 투사체: 날아가다 용사에 맞으면 피해 (밀쳐내기는 작게), 땅에 떨어지면 사라진다 */
function updateMobShots(dt) {
  const h = game.hero;
  for (const sh of game.mobShots) {
    sh.t += dt;
    sh.vy -= sh.grav * dt;
    sh.x += sh.vx * dt;
    sh.y += sh.vy * dt;
    if (sh.trail) {
      sh.trailT -= dt;
      if (sh.trailT <= 0) {
        sh.trailT = 0.03;
        game.particles.push({ x: sh.x, y: sh.y, vx: 0, vy: 0, life: 0.3, t: 0, color: sh.color, size: 1, grav: false });
      }
    }
    // 스킬 벽에 막힌다
    if (game.walls.some(([x0, x1]) => sh.x >= x0 - 1 && sh.x <= x1 + 1 && sh.y < 17)) {
      sh.dead = true;
      game.hitFx.push({ kind: 'mob', x: sh.x, y: sh.y, color: sh.color, t: 0, life: 0.3 });
      continue;
    }
    if (game.scene === 'field' && !game.seq && h.state !== 'faint' && !heroDodging() && Math.abs(sh.x - h.x) <= 4 && sh.y >= h.y && sh.y <= h.y + 18) {
      sh.dead = true;
      game.hitFx.push({ kind: 'mob', x: sh.x, y: sh.y, color: sh.color, t: 0, life: 0.3 });
      if (h.invuln <= 0) hurtHero({ atk: sh.atk, x: sh.x - Math.sign(sh.vx) * 6, ranged: true });
      continue;
    }
    if (sh.y <= 0) {
      sh.dead = true;
      burst(sh.x, 1, sh.color, 4, { speed: 30, up: 30, life: 0.3 });
      continue;
    }
    if (sh.t > sh.life || sh.x < -10 || sh.x > W + 10) sh.dead = true;
  }
  game.mobShots = game.mobShots.filter((sh) => !sh.dead);
}

/* ───────────── 사냥터 단계 보스 ───────────── */

/** 지금 단계에서 잡은 수 (엔진이 24시간 방치 사냥으로 센다) */
function stageKills() {
  const f = game.state && game.state.field;
  return f && Number(f.stage) === game.stageN ? f.kills || 0 : 0;
}

/** 보스가 나올 때: 처치 수를 채웠고, 이 단계 보스를 아직 쓰러뜨리지 않았을 때 */
const bossDue = () => Boolean(game.stage) && !game.bossLocked && game.bossDown !== game.stageN && stageKills() >= game.stage.target;

/** 보스가 떨어질 자리: 용사 반대편 */
function bossLanding() {
  const [bx0, bx1] = bounds();
  return game.hero.x > (bx0 + bx1) / 2 ? bx0 + 34 : bx1 - 34;
}

/** 떨어질 자리 표적: 점선 고리가 줄어들고 가운데로 빛줄기가 내려온다 */
function drawBossTarget() {
  if (!(game.bossCall > 0 && game.bossCall <= DROP_WARN) || game.bossX == null) return;
  const u = 1 - game.bossCall / DROP_WARN;
  const rx = 34 - 20 * u;
  for (let i = 0; i < 24; i++) {
    if ((i + Math.floor(game.time * 12)) % 3 === 0) continue;
    const a = (i / 24) * Math.PI * 2;
    G.px(game.bossX + Math.cos(a) * rx, 3 + Math.sin(a) * 3, 2, 1, i % 2 ? '#ff4d6d' : '#ffe9a8', 0.5 + 0.5 * u);
  }
  G.px(game.bossX - 1, 2, 2, H, '#ff4d6d', 0.12 + 0.3 * u);
  G.glow(game.bossX, 4, 16, '#ff4d6d', 0.25 + 0.4 * u);
}

/** 처치 수를 채우면 떨어질 자리를 알린 뒤 보스가 용사 반대편에 내려꽂힌다. 보스가 있는 동안 다른 몬스터는 쉰다 */
function stageBossLogic(dt) {
  game.boss = game.slimes.find((s) => s.kind === 'boss' && !s.dead) || null;
  const h = game.hero;
  if (game.scene !== 'field' || game.seq || h.state === 'faint') { game.bossCall = 0; return; }
  if (game.bossCall > 0) {
    game.bossCall -= dt;
    if (game.bossCall <= 0) {
      game.bossCall = 0;
      spawnBoss();
    }
    return;
  }
  if (!game.boss && bossDue()) {
    game.bossCall = BOSS_CALL;
    game.bossX = bossLanding();
    game.bubble = null;
    addText('WARNING!', h.x, h.y + 36, '#ff4d6d', 2, { life: 2.2, vy: 3 });
    addLabel(`${game.stage.boss.name} 등장!`, h.x, h.y + 30, '#ffb0c0', { life: 2.6, size: 1.2, vy: 2 });
    game.shake = Math.max(game.shake, 3);
    game.flash = 0.2;
    game.flashColor = '#ff4d6d';
  }
}

/** 보스 격분: 체력이 30% 아래로 내려가면 한 번 알리고, 그 뒤로 김을 뿜는다 (세기는 그대로) */
function rageStep(o, ratio, x, y, dt) {
  if (ratio > RAGE) { o.rage = false; return; }
  if (!o.rage) {
    o.rage = true;
    o.steamT = 0;
    addLabel('격분!', x + (Math.sign(game.hero.x - x) || 1) * 28, 24, '#ff6d6d', { life: 1.4, vy: 4, size: 1.1, stack: true });
    burst(x, y - 8, '#ff4d6d', 12, { speed: 80, up: 80, life: 0.5 });
  }
  o.steamT -= dt;
  if (o.steamT <= 0) { o.steamT = 0.28; steam(x, y); }
}

/** 하늘에서 떨어지는 보스: 땅에 닿으면 납작하게 눌렸다 일어선다 */
function dropBoss(s, dt) {
  const ground = s.move === 'fly' ? s.alt : 0;
  s.vy -= GRAVITY * dt;
  s.y += s.vy * dt;
  if (s.y > ground) return;
  s.y = ground;
  s.vy = 0;
  s.drop = false;
  s.entered = true;
  s.onGround = s.move !== 'fly';
  s.squash = 0.2;
  s.hitT = HIT_T;
  game.shake = Math.max(game.shake, 6);
  for (const d of [-1, 1]) dustCloud(s.x + d * 8, -d, 4);
  burst(s.x, 3, s.tint, 12, { speed: 110, up: 50, life: 0.45 });
  game.hitFx.push({ kind: 'magic', x: s.x, y: 5, color: s.tint, t: 0, life: 0.35 });
  addText('BOSS!', clamp(s.x + (Math.sign(game.hero.x - s.x) || 1) * 36, 20, W - 20), 24, '#ff4d6d', 2, { life: 1.6, vy: 6 });
  if (Math.abs(game.hero.x - s.x) < 26) game.hero.invuln = Math.max(game.hero.invuln, 0.8);
}

function spawnBoss() {
  const b = game.stage.boss;
  const x = game.bossX ?? bossLanding();
  game.bossX = null;
  const m = newMob({
    color: b.id, arch: b.arch, role: 'boss', kind: 'boss', size: 2, name: b.name,
    hp: b.hp, atk: b.atk, def: b.def, speed: 1, x, face: Math.sign(game.hero.x - x) || 1,
  });
  m.skills = b.skills;
  m.skill = b.skills[0];
  m.skillN = 0;
  m.tint = b.skill.color; // 오라 · 체력바 빛깔 (쓰는 스킬이 바뀌어도 그대로)
  m.crown = Boolean(b.crown);
  m.horns = Boolean(b.horns);
  m.skillT = BOSS_FIRST;
  if (m.move === 'fly') m.alt = 7;
  m.drop = true;
  m.y = H + 12;
  m.vy = -220;
  m.onGround = false;
  game.slimes.push(m);
  game.boss = m;
  return m;
}

/** 스킬을 쓰고 제자리에 멈춰 있는 시간: 연속 공격은 마지막 공격이 터질 때까지 */
const bossHold = (sk) => (sk.hits ? sk.hits[sk.hits.length - 1][1] + 0.2 : BOSS_RECOVER);

/** 다음 스킬 (고유 1 → 고유 2 → 소환). 부른 몬스터가 아직 남아 있으면 소환은 건너뛴다 */
function nextBossSkill(s) {
  let sk = s.skills[s.skillN % s.skills.length];
  if (sk.kind === 'summon' && game.slimes.filter((m) => m.summoned && !m.dead).length >= sk.count) {
    s.skillN += 1;
    sk = s.skills[s.skillN % s.skills.length];
  }
  s.skillN += 1;
  return sk;
}

/** 보스: 재사용 대기 → 예고(힘 모으기 · 맞을 자리 표시) → 발동 → 잠깐 멈춤. 스킬 중이면 true */
function bossLogic(s, dt, active) {
  const sk = s.skill;
  const c = s.cast;
  if (c) {
    c.t += dt;
    if (c.phase === 'tele') {
      // 용사가 쓰러지거나 자리를 비우면 그만둔다
      if (!active) { s.cast = null; s.skillT = 1.5; return false; }
      if (c.t >= sk.tele) {
        c.phase = 'act';
        c.t = 0;
        bossAct(s, c);
      }
      return true;
    }
    if (sk.kind === 'charge' && !c.done) { chargeStep(s, c, dt); return true; }
    if (c.t >= bossHold(sk)) {
      s.cast = null;
      s.skillT = sk.cd;
      return false;
    }
    return true;
  }
  if (!active || !s.entered) return false;
  s.skillT -= dt;
  if (s.skillT <= 0 && (s.move === 'fly' || s.onGround) && s.stagger <= 0) {
    bossTele(s);
    return true;
  }
  return false;
}

/** 스킬 예고: 용사 쪽을 보고 힘을 모은다. 떨어질 자리 · 소환 자리는 지금 정한다 */
function bossTele(s) {
  const h = game.hero;
  const sk = nextBossSkill(s);
  s.skill = sk;
  const [bx0, bx1] = bounds();
  const dir = Math.sign(h.x - s.x) || s.face || 1;
  s.face = dir;
  s.vx = 0;
  const c = { phase: 'tele', t: 0, dir, spots: [], done: false, puff: -1 };
  const n = sk.count || 1;
  if (sk.kind === 'drop' || sk.kind === 'bolt' || sk.kind === 'pool') {
    for (let i = 0; i < n; i++) c.spots.push(clamp(h.x + (i - (n - 1) / 2) * (sk.spread || 0) + rand(-3, 3), bx0, bx1));
  } else if (sk.kind === 'summon') {
    for (let i = 0; i < n; i++) c.spots.push(clamp(s.x + (i % 2 ? -1 : 1) * dir * (22 + 16 * Math.floor(i / 2)), bx0, bx1));
  }
  s.cast = c;
  // 스킬 이름은 보스 이름표(체력바 위) 보다 한 줄 위에
  const A = MONSTER_ARCHS[s.arch] || MONSTER_ARCHS.slime;
  addLabel(sk.name, s.x, s.y + A.h * s.size + 14, sk.color, { life: sk.tele + 0.8, vy: 1.5, size: 1.1, stack: true });
}

/** 스킬 발동 */
function bossAct(s, c) {
  const h = game.hero;
  const sk = s.skill;
  const base = { color: sk.color, atk: s.atk, mult: sk.mult, t: 0 };
  switch (sk.kind) {
    case 'nova':
      game.hazards.push({ kind: 'nova', x: s.x, y: s.y + 6, r: sk.radius, color: sk.color, t: 0, life: 0.6 });
      burst(s.x, s.y + 8, sk.color, 18, { speed: 90, up: 90, life: 0.6 });
      game.shake = Math.max(game.shake, 4);
      if (canHurtHero() && Math.abs(h.x - s.x) <= sk.radius) hurtHero({ atk: s.atk, mult: sk.mult, x: s.x, heavy: true });
      break;
    case 'charge':
      c.from = s.x;
      c.dist = clamp(Math.abs(h.x - s.x) + 24, 40, 150);
      c.hit = false;
      break;
    case 'drop':
      c.spots.forEach((x, i) => game.hazards.push({ ...base, kind: 'drop', obj: sk.obj, x, y: H + 10, delay: i * 0.15, r: sk.radius, hitT: -1 }));
      break;
    case 'pool':
      c.spots.forEach((x, i) => game.hazards.push({
        ...base, kind: 'glob', x0: s.x + s.face * 6, y0: s.y + 14, tx: x, x: s.x, y: s.y + 14, T: 0.55 + i * 0.08, r: sk.radius, dur: sk.dur, tick: sk.tick,
      }));
      break;
    case 'tornado':
      game.hazards.push({ ...base, kind: 'tornado', x: s.x + c.dir * 8, dir: c.dir, speed: sk.speed, w: sk.width, life: sk.dur, tick: sk.tick, tickT: 0 });
      break;
    case 'spikes':
      for (let i = 0; i < sk.count; i++) game.hazards.push({ ...base, kind: 'spike', x: s.x + c.dir * (12 + i * sk.step), delay: i * sk.interval, r: sk.radius, done: false });
      break;
    case 'summon':
      c.spots.forEach((x, i) => {
        game.hazards.push(bossHazard(s, c, sk, [sk.fx[0], 0.3, s.x - x - 10, s.x - x + 10, 0.3, sk.fx[1]], i, -1));
        summonMob(sk.monsters[i % sk.monsters.length], x, sk.color);
      });
      break;
    case 'combo':
      sk.hits.forEach((hit, i) => game.hazards.push(bossHazard(s, c, sk, hit, i, c.dir)));
      if (sk.hop && s.move !== 'fly') { s.vy = 130; s.onGround = false; }
      break;
    case 'bolt':
      c.spots.forEach((x, i) => game.hazards.push({ ...base, kind: 'bolt', x, delay: i * 0.12, r: sk.radius, done: false, seed: rand(0, 100) }));
      break;
    case 'beam':
      game.hazards.push({ ...base, kind: 'beam', x: s.x + c.dir * 8, dir: c.dir, hgt: sk.height, life: sk.dur, done: false });
      game.shake = Math.max(game.shake, 5);
      break;
    default:
  }
  sfx('hit');
}

/**
 * 빛나는 범위 공격 하나 (그림 = bossfx.js bossHit). bossHit 은 '보스가 오른쪽, 용사가 왼쪽'으로 그리므로
 * 자리는 그 방향으로 계산하고, 보스가 오른쪽을 보면(dir > 0) 보스를 축으로 뒤집는다
 */
function bossHazard(s, c, sk, [k, at, a, b, tele, shape], n, dir) {
  const hx = dir > 0 ? 2 * s.x - game.hero.x : game.hero.x;
  const aim = a === -1 && Boolean(sk.hits);
  return {
    kind: 'hit', k, shape, at, tele, n, dir, bx: s.x, by: s.y + 14, color: sk.color, atk: s.atk, mult: sk.mult, t: 0, done: false,
    x0: aim ? hx - b : s.x - b, x1: aim ? hx + b : s.x - a, heavy: sk.hits ? n === sk.hits.length - 1 : false,
  };
}

/** 돌진: 용사 쪽으로 정해진 거리만큼 (벽에 닿으면 멈춤), 부딪히면 크게 튕겨 나간다 */
function chargeStep(s, c, dt) {
  const h = game.hero;
  const sk = s.skill;
  const [bx0, bx1] = bounds();
  s.x += c.dir * sk.speed * dt;
  s.walking = true;
  if (Math.floor(c.t / 0.05) !== c.puff) { c.puff = Math.floor(c.t / 0.05); dustCloud(s.x, c.dir, 2); }
  if (!c.hit && canHurtHero() && Math.abs(h.x - s.x) < 6 + s.size * 6 && h.y < 14) {
    c.hit = true;
    hurtHero({ atk: s.atk, mult: sk.mult, x: s.x - c.dir * 10, heavy: true });
  }
  const pad = (s.size - 1) * 10;
  if (Math.abs(s.x - c.from) >= c.dist || s.x <= bx0 + pad || s.x >= bx1 - pad || c.t > 1.2) {
    s.x = clamp(s.x, bx0 + pad, bx1 - pad);
    s.walking = false;
    c.done = true;
    c.t = 0;
    dust(s.x, 8);
    game.shake = Math.max(game.shake, 3);
  }
}

/** 부하 소환 (리치의 해골 병사 등). 몬스터가 너무 많으면 건너뛴다 */
function summonMob(id, x, color) {
  const mon = monsterById(id);
  if (!mon || game.slimes.filter((m) => !m.dead).length + game.summonQ.length >= MOB_CAP) return;
  const m = stageMob(mon, { x, face: Math.sign(game.hero.x - x) || 1 });
  m.entered = true;
  m.summoned = true;
  game.summonQ.push(m);
  game.hazards.push({ kind: 'rise', x, color, t: 0, life: 0.6 });
  burst(x, 3, color, 8, { speed: 30, up: 60, life: 0.5 });
}

/** 보스 스킬 효과: 떨어지는 바위 · 독 웅덩이 · 회오리 · 가시 · 낙뢰 · 광선 */
function updateHazards(dt) {
  const h = game.hero;
  const added = [];
  for (const z of game.hazards) {
    z.t += dt;
    switch (z.kind) {
      case 'nova':
      case 'rise':
        if (z.t >= z.life) z.dead = true;
        break;
      case 'hit':
        if (!z.done && z.t >= z.at) {
          z.done = true;
          if (z.mult > 0) {
            game.shake = Math.max(game.shake, z.heavy ? 4 : 2);
            const hx = z.dir > 0 ? 2 * z.bx - h.x : h.x;
            if (canHurtHero() && hx >= z.x0 - 2 && hx <= z.x1 + 2) hurtHero({ atk: z.atk, mult: z.mult, x: z.bx, heavy: z.heavy, ranged: !z.heavy });
          }
        }
        if (z.t >= z.at + 1.8) z.dead = true;
        break;
      case 'drop': {
        if (z.hitT >= 0) {
          z.hitT += dt;
          if (z.hitT >= 0.45) z.dead = true;
          break;
        }
        if (z.t < z.delay) break;
        z.y -= DROP_SPEED * dt;
        if (z.y <= 0) {
          z.y = 0;
          z.hitT = 0;
          const meteor = z.obj === 'meteor';
          game.shake = Math.max(game.shake, meteor ? 6 : 3);
          burst(z.x, 2, meteor ? '#ffb35c' : '#b8a58a', meteor ? 18 : 10, { speed: meteor ? 90 : 60, up: meteor ? 110 : 80, life: 0.6 });
          dust(z.x, meteor ? 10 : 6);
          if (canHurtHero() && Math.abs(h.x - z.x) <= z.r && h.y < z.r + 6) hurtHero({ atk: z.atk, mult: z.mult, x: z.x, heavy: true });
        }
        break;
      }
      case 'glob': {
        const u = Math.min(1, z.t / z.T);
        z.x = z.x0 + (z.tx - z.x0) * u;
        z.y = z.y0 * (1 - u) + 72 * u * (1 - u);
        if (u >= 1) {
          z.dead = true;
          added.push({ kind: 'pool', x: z.tx, r: z.r, color: z.color, atk: z.atk, mult: z.mult, life: z.dur, tick: z.tick, tickT: 0, t: 0, seed: rand(0, 50) });
          burst(z.tx, 1, z.color, 6, { speed: 40, up: 40, life: 0.4 });
        }
        break;
      }
      case 'pool':
      case 'tornado': {
        const pool = z.kind === 'pool';
        if (!pool) z.x += z.dir * z.speed * dt;
        z.tickT -= dt;
        if (z.tickT <= 0) {
          z.tickT = z.tick;
          const half = pool ? z.r : z.w / 2;
          if (canHurtHero(true) && Math.abs(h.x - z.x) <= half && h.y < (pool ? 6 : 16)) hurtHero({ atk: z.atk, mult: z.mult, x: z.x, dot: true, color: z.color });
        }
        if (Math.random() < dt * (pool ? 6 : 20)) {
          game.particles.push(pool
            ? { x: z.x + rand(-z.r, z.r), y: 1, vx: 0, vy: rand(8, 16), life: 0.5, t: 0, color: z.color, size: 1, grav: false }
            : { x: z.x + rand(-z.w / 2, z.w / 2), y: rand(0, 14), vx: rand(-20, 20), vy: rand(5, 20), life: 0.4, t: 0, color: z.color, size: 1, grav: false });
        }
        if (z.t >= z.life || z.x < -10 || z.x > W + 10) z.dead = true;
        break;
      }
      case 'spike': {
        const k = z.t - z.delay;
        if (k >= 0 && !z.done) {
          z.done = true;
          burst(z.x, 2, z.color, 5, { speed: 40, up: 70, life: 0.4 });
          if (canHurtHero() && Math.abs(h.x - z.x) <= z.r && h.y < 10) hurtHero({ atk: z.atk, mult: z.mult, x: z.x, heavy: true });
        }
        if (k > 0.6) z.dead = true;
        break;
      }
      case 'bolt': {
        const k = z.t - z.delay;
        if (k >= 0 && !z.done) {
          z.done = true;
          game.flash = Math.max(game.flash, 0.18);
          game.flashColor = '#fff7c0';
          game.shake = Math.max(game.shake, 3);
          burst(z.x, 1, z.color, 8, { speed: 50, up: 60, life: 0.4 });
          if (canHurtHero() && Math.abs(h.x - z.x) <= z.r) hurtHero({ atk: z.atk, mult: z.mult, x: z.x, heavy: true });
        }
        if (k > 0.3) z.dead = true;
        break;
      }
      case 'beam': {
        if (!z.done) {
          z.done = true;
          const x1 = z.dir > 0 ? W : 0;
          const inBeam = (h.x - z.x) * z.dir >= -4 && (x1 - h.x) * z.dir >= 0;
          if (canHurtHero() && inBeam && h.y < z.hgt) hurtHero({ atk: z.atk, mult: z.mult, x: z.x, heavy: true });
        }
        if (z.t >= z.life) z.dead = true;
        break;
      }
      default:
        z.dead = true;
    }
  }
  game.hazards = game.hazards.filter((z) => !z.dead).concat(added);
}

/** 단계 보스의 빛나는 범위 공격 (레이드 보스와 같은 그림, 오른쪽을 보면 뒤집어서) */
function drawBossHazard(z) {
  const flip = z.dir > 0;
  bossHit({
    px: (x, y, w, h, c, a) => LIGHT.px(flip ? 2 * z.bx - x - w : x, y, w, h, c, a),
    glow: (x, y, r, c, a) => LIGHT.glow(flip ? 2 * z.bx - x : x, y, r, c, a),
    tint: () => z.color,
  }, z.k, z.shape, z.x0, z.x1, H - 2, 4, z.bx - 8, H - z.by, z.t, z.at, z.tele, z.n);
}

/** 단계 몬스터 · 보스 스킬 그리기 (예고 · 효과 · 투사체 · 원거리 몬스터 힘 모으기) */
function drawStageFx() {
  for (const s of game.slimes) {
    if (s.dead) continue;
    if (s.kind === 'boss' && s.cast && s.cast.phase === 'tele') SF.drawTele(s, s.cast, s.skill, G, W);
    if (s.aimT > 0) {
      const m = mobMouth(s);
      G.glow(m.x, m.y, 3 + 4 * (1 - s.aimT / AIM_TIME), s.projColor, 0.55);
    }
  }
  for (const z of game.hazards) if (z.kind === 'hit') drawBossHazard(z); else SF.drawHazard(z, G, W);
  for (const sh of game.mobShots) SF.drawMobShot(sh, G);
}

/** 사냥터 몬스터를 모두 치운다 (단계가 바뀔 때) */
function clearMobs() {
  for (const s of game.slimes) if (!s.dead) burst(s.x, s.y + 5, mobMain(s), 4, { speed: 40, up: 50, life: 0.4 });
  game.slimes = [];
  game.summonQ = [];
  game.boss = null;
  game.bossCall = 0;
  game.mobShots = [];
  game.hazards = [];
  game.spawnT = Math.min(game.spawnT, 2);
}

/** 오늘 더 주울 수 있는 동전 (하루 상한은 사냥터 단계가 오를수록 오른다) */
function capLeft() {
  const used = (game.state.daily && game.state.daily.day === todayKey() ? game.state.daily.coins : 0) + game.pending.coins;
  return (game.stage ? game.stage.coinCap : BATTLE.coinDailyCap) - used;
}

function updateCoins(dt) {
  const h = game.hero;
  for (const c of game.coins) {
    c.t += dt;
    const dx = h.x - c.x;
    const dy = h.y + 10 - c.y;
    if (c.t > 0.7 && (Math.abs(dx) < 40 || c.t > 4) && !c.magnet) {
      // 가까운 것부터 차례로, 천천히 출발해 끝에서 빨라진다
      c.magnet = true;
      c.mt = -Math.min(0.25, Math.abs(dx) * 0.006);
    }
    if (c.magnet && (c.mt += dt) > 0) {
      const d = Math.hypot(dx, dy) || 1;
      const sp = Math.min(420, 30 + 900 * c.mt * c.mt);
      c.x += (dx / d) * sp * dt;
      c.y += (dy / d) * sp * dt;
      if (d < Math.max(5, sp * dt)) {
        c.done = true;
        const gain = Math.min(c.value, capLeft());
        if (gain > 0) {
          game.pending.coins += gain;
          addText(`+${gain}G`, h.x + rand(-4, 4), h.y + 22, '#ffd447', 1, { vy: 18, life: 0.8 });
        }
        sfx('coin');
      }
    } else if (!c.magnet) {
      c.vy -= GRAVITY * dt;
      c.y += c.vy * dt;
      c.x += c.vx * dt;
      if (c.y <= 0) {
        c.y = 0;
        c.vy = Math.abs(c.vy) > 40 ? -c.vy * 0.45 : 0;
        c.vx *= 0.6;
      }
    }
  }
  game.coins = game.coins.filter((c) => !c.done);
}

function spawnChest(item) {
  const h = game.hero;
  const x = clamp(h.x + rand(-34, 34), 14, W - 14);
  game.chests.push({ x, y: H + 8, vy: 0, state: 'closed', landed: false, item, t: 0, openT: 0 });
}

function updateChests(dt) {
  for (const c of game.chests) {
    c.t += dt;
    if (!c.landed) {
      c.vy -= GRAVITY * 0.8 * dt;
      c.y += c.vy * dt;
      if (Math.random() < 0.6) game.particles.push({ x: c.x + rand(-5, 5), y: c.y + rand(0, 8), vx: 0, vy: 0, life: 0.4, t: 0, color: RARITY_COLOR[c.item.rarity], size: 1, grav: false, twinkle: true });
      if (c.y <= 0) {
        c.y = 0;
        if (c.vy < -70) {
          c.vy = -c.vy * 0.3;
          dust(c.x, 6);
          game.shake = Math.max(game.shake, 1.5);
        } else {
          c.vy = 0;
          c.landed = true;
        }
      }
    }
    if (c.state === 'opened') c.openT += dt;
  }
  game.chests = game.chests.filter((c) => !(c.state === 'opened' && c.openT > 3.8));
}

function openChest(c) {
  c.state = 'opened';
  c.openT = 0;
  const it = c.item;
  const col = RARITY_COLOR[it.rarity];
  sparkle(c.x, 8, col, it.rarity === 'legendary' ? 30 : 14);
  burst(c.x, 10, col, 12, { speed: 50, up: 120, life: 0.8 });
  addLabel(it.name, c.x, 30, col, { life: 3.2, vy: 2, size: it.rarity === 'legendary' ? 1.2 : 1 });
  if (it.rarity === 'legendary') {
    game.flash = 0.55;
    game.flashColor = '#ffe9a8';
    game.shake = Math.max(game.shake, 6);
    addText('LEGENDARY!', c.x, 36, '#ffe03a', 2, { life: 2.2, vy: 4 });
  } else if (it.rarity === 'epic') {
    game.flash = 0.25;
    game.flashColor = '#e3c9ff';
    addText('EPIC!', c.x, 36, '#c07bff', 2, { life: 1.8, vy: 4 });
  }
}

function updateFx(dt) {
  for (const p of game.particles) {
    p.t += dt;
    if (p.grav) p.vy -= GRAVITY * 0.7 * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.grav && p.y < 0) { p.y = 0; p.vy *= -0.3; p.vx *= 0.5; }
  }
  game.particles = game.particles.filter((p) => p.t < p.life);
  for (const t of game.texts) { t.t += dt; if (t.t > 0) t.y += t.vy * dt * (1 - t.t / t.life); }
  game.texts = game.texts.filter((t) => t.t < t.life);
  for (const l of game.labels) { l.t += dt; if (l.t > 0) l.y += l.vy * dt; }
  game.labels = game.labels.filter((l) => l.t < l.life);
  if (game.bubble) { game.bubble.t += dt; if (game.bubble.t > game.bubble.life) game.bubble = null; }
  game.shake = Math.max(0, game.shake - dt * 25);
  game.flash = Math.max(0, game.flash - dt * 1.4);
}

function spawnLogic(dt) {
  const rate = BATTLE.spawnRates.high; // 슬라임 출현은 늘 높음
  game.spawnT -= dt;
  if (game.spawnT > 0 || game.hero.state === 'faint' || game.seq) return;
  if (game.scene === 'dungeon') {
    if (game.place && !game.place.boss && game.slimes.filter((s) => !s.dead).length < 2) spawnSlime();
    game.spawnT = rand(1.2, 2.2);
    return;
  }
  if (game.scene !== 'field') return;
  // 단계 보스가 나와 있거나 나오는 중이면 다른 몬스터는 쉰다
  if (game.boss || game.bossCall > 0) {
    game.spawnT = rand(1.5, 3);
    return;
  }
  const alive = game.slimes.filter((s) => !s.dead).length;
  const kingDue = game.kills > 0 && game.kills >= game.nextKing;
  if (kingDue && !game.slimes.some((s) => s.kind === 'king' && !s.dead)) {
    spawnSlime({ forceKing: true });
    game.nextKing = game.kills + game.kingEvery;
  } else if (alive < rate.max) {
    spawnSlime();
  }
  game.spawnT = rand(rate.interval[0], rate.interval[1]);
}

/** 지금 사냥터에서 사냥 중인가 (여관 · 던전 · 이동 중 · 쓰러짐은 아니다) */
function huntingNow() {
  return game.scene === 'field' && !game.seq && game.hero && game.hero.state !== 'faint';
}

function reportLogic(dt) {
  // 용사가 화면에서 사냥한 시간: 그동안은 실제 처치 수와 계산값 중 큰 쪽으로 친다 (엔진)
  if (huntingNow()) game.pending.visSec += dt;
  game.reportT -= dt;
  if (game.reportT > 0) return;
  // 던전에서는 던전 탭의 처치 기록이 바로 따라오도록 자주
  game.reportT = game.scene === 'dungeon' ? 1 : 5;
  flushReport();
}

/** 사냥 기록 보내기: 쓰러짐 · 던전 처치 · 단계 보스 처치 + 화면에서 사냥한 시간과 그동안 잡은 수 (엔진이 계산값과 비교) */
function flushReport() {
  const p = game.pending;
  if (!p.kills && !p.kings && !p.coins && !p.faints && !p.dgKills && !p.boss) return;
  game.api.battleReport({ ...p, visSec: Math.round(p.visSec), stage: game.stageN });
  game.pending = { kills: 0, kings: 0, coins: 0, faints: 0, dgKills: 0, fieldKills: 0, visSec: 0, boss: 0 };
}

let hpSent = { hp: -1, max: -1, fainted: null, at: 0 };
function reportHp(now) {
  if (!game.api.reportHp) return;
  const h = game.hero;
  const hp = Math.ceil(h.hp);
  const fainted = h.state === 'faint';
  const inn = game.scene === 'inn' || (game.seq && game.seq.kind === 'inn');
  const place = game.scene;
  if (hp === hpSent.hp && game.stats.maxHp === hpSent.max && fainted === hpSent.fainted && inn === hpSent.inn && place === hpSent.place) return;
  if (now - hpSent.at < 250) return;
  hpSent = { hp, max: game.stats.maxHp, fainted, inn, place, at: now };
  game.api.reportHp({ hp, maxHp: game.stats.maxHp, fainted, inn, place });
}

function todayKey() {
  return dayKey(Date.now(), game.state.settings.dayStartHour);
}

function chatterText() {
  return A.chatterText(game.state);
}

function chatterLogic(dt) {
  game.chatterT -= dt;
  if (game.chatterT > 0) return;
  game.chatterT = rand(200, 320);
  if (game.hero.state !== 'faint' && game.scene === 'field' && !game.seq) say(chatterText(), 5);
}

/* ───────────── 그리기 ───────────── */

function heroPose(h) {
  if (h.state === 'sleep') return 'faint';
  if (h.sit) return h.chew > 0 ? 'blink' : 'idle0';
  if (h.walking && h.run) return Math.floor(h.anim * 14) % 2 ? 'walk0' : 'walk1';
  switch (h.state) {
    case 'attack': {
      const d = h.atkDur || 0.36;
      return h.t < d / 3 ? 'atk0' : h.t < d / 2 ? 'atk1' : 'atk2'; // 짧게 휘두르고 끝 자세를 붙잡는다
    }
    case 'hurt': return 'hurt';
    case 'faint': return 'faint';
    case 'cheer': return 'walk1';
    case 'open': return 'idle1';
    default:
      if (h.walking) return Math.floor(h.anim * 8) % 2 ? 'walk0' : 'walk1';
      if (h.anim % 4 < 0.12) return 'blink';
      return Math.floor(h.anim * 1.6) % 2 ? 'idle1' : 'idle0';
  }
}

/** 근접 평타의 베기 궤적: 칼끝을 따라가는 초승달, 0.15초 안에 뒤쪽부터 가늘어진다 */
function drawSwing(h) {
  const u = (h.t - (h.atkDur || 0.36) / 3) / 0.15;
  if (u < 0 || u >= 1) return;
  const head = 1.9 - 2.7 * easeOut(Math.min(1, u * 2));
  const tail = 1.9 - 2.7 * u * u;
  for (let i = 0; i <= 14; i++) {
    const k = i / 14;
    const a = tail + (head - tail) * k;
    const th = Math.max(1, Math.round(3.4 * k * (1 - u * 0.7)));
    for (let j = 0; j < th; j++) G.px(h.x + h.face * (4 + Math.cos(a) * (15 - j)), h.y + 9 + Math.sin(a) * (13 - j), 1, 1, j ? '#ffd98a' : '#ffffff', (0.35 + 0.65 * k) * (1 - u * 0.6));
  }
}

function shadow(x, y, w) {
  const a = clamp(0.28 - y * 0.006, 0.06, 0.28);
  ctx.fillStyle = `rgba(0,0,0,${a.toFixed(3)})`;
  const ww = Math.max(2, Math.round(w * (1 - Math.min(0.5, y / 60))));
  ctx.fillRect(Math.round(x - ww / 2), H - 1, ww, 1);
}

function drawBar(x, y, w, ratio, color, h = 1, lag = 0) {
  ctx.fillStyle = INK;
  ctx.fillRect(Math.round(x - w / 2) - 1, y - 1, w + 2, h + 2);
  ctx.fillStyle = '#3a2340';
  ctx.fillRect(Math.round(x - w / 2), y, w, h);
  if (lag > ratio) {
    ctx.fillStyle = '#ffe9c8';
    ctx.fillRect(Math.round(x - w / 2), y, Math.round(w * Math.min(1, lag)), h);
  }
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x - w / 2), y, Math.max(0, Math.round(w * ratio)), h);
}

/** 몬스터 그림 고르기: 통통 뛰는 체형은 납작 · 늘어남, 걷기 · 날기는 두 그림을 번갈아, 쏘거나 스킬을 쓸 때는 공격 그림 */
function mobFrame(s) {
  const A = MONSTER_ARCHS[s.arch] || MONSTER_ARCHS.slime;
  const casting = Boolean(s.cast) && (s.cast.phase === 'tele' || (s.skill.kind !== 'charge' && s.cast.t < bossHold(s.skill)));
  if (s.move === 'hop') {
    if (s.flash > 0 && A.frames.hurt) return 'hurt';
    if (s.aimT > 0 || casting) return 'atk';
    if (s.squash > 0) return 'squash';
    if (!s.onGround || s.stretch > 0) return 'stretch';
    return 'idle';
  }
  if (s.aimT > 0 || casting) return 'atk';
  if (s.move === 'fly') return Math.floor((s.t + s.phase) * 7) % 2 ? 'move' : 'idle';
  return s.walking ? (Math.floor((s.t + s.phase) * 6) % 2 ? 'move' : 'idle') : 'idle';
}

function drawMob(s) {
  const st = s.st;
  if (st && st.frog > 0 && !s.dead) {
    // 변이의 저주: 잠깐 개구리
    G.sprite('frog', s.onGround ? 'f0' : 'f1', s.x, s.y, s.face < 0, 1);
    if (s.flash > 0.06) G.glow(s.x, s.y + 3, 6, '#ffffff', 0.6);
    if (st.frog < 0.4 || st.frog > 2.7) G.glow(s.x, s.y + 4, 10, '#d8c8ff', 0.5);
    if (game.time - s.lastHurt < 4 && s.hp < s.maxHp) drawBar(s.x, H - Math.round(s.y) - 10, 10, s.hp / s.maxHp, '#ff6d6d');
    return;
  }
  const frozen = st && (st.freeze > 0 || st.stun > 0);
  const frame = frozen ? (s.move === 'hop' ? 'idle' : 'idle') : mobFrame(s);
  const spr = mobSprite(s.color, s.arch, frame, s.face < 0, s.flash > 0.06);
  const sq = s.dead ? 0 : hitSquash(s.hitT, s.size);
  const w = Math.round(spr.width * s.size * (1 + sq));
  const hh = Math.round(spr.height * s.size * (1 - sq));
  const x0 = Math.round(s.x - w / 2);
  const y0 = H - hh - Math.round(s.y);
  const aura = s.kind === 'boss' && !s.dead && s.skill ? STAGE_AURAS[game.stage.n - 1] : null;
  const lit = (front) => aura && bossAura(LIGHT, s.x, y0 + hh / 2, H - 2, 32, game.time, aura, s.tint, '#fff3d0', front);
  lit(false);
  if (s.rage && !s.dead) LIGHT.glow(s.x, y0 + hh / 2, hh * 0.75, '#ff3b3b', 0.2 + 0.3 * ragePulse(game.time));
  if (s.dead) {
    // 두 쪽으로 갈라져 벌어지며 사라진다
    const u = clamp(s.deadT / DEATH_T, 0, 1);
    const gap = Math.round(easeOut(u) * 6 * s.size);
    const half = spr.width / 2;
    ctx.globalAlpha = Math.max(0, 1 - u * u);
    ctx.drawImage(spr, 0, 0, half, spr.height, x0 - gap, y0, w / 2, hh);
    ctx.drawImage(spr, half, 0, half, spr.height, x0 + w / 2 + gap, y0 + Math.round(u * 2 * s.size), w / 2, hh);
    ctx.globalAlpha = 1;
    return;
  }
  ctx.drawImage(spr, x0, y0, w, hh);
  if (s.rage) {
    ctx.globalAlpha = 0.12 + 0.33 * ragePulse(game.time);
    ctx.drawImage(tinted(spr, '#ff2a2a'), x0, y0, w, hh);
    ctx.globalAlpha = 1;
  }
  // 왕관 · 뿔 (왕 · 보스)
  if (s.kind === 'king' || s.crown || s.horns) {
    const top = y0 + Math.round(mobTop(s.arch, frame) * s.size * (1 - sq));
    if (s.horns) {
      const k = s.size;
      ctx.drawImage(hornSprite(false), Math.round(s.x) - 6 * k, top - 3 * k, 4 * k, 5 * k);
      ctx.drawImage(hornSprite(true), Math.round(s.x) + 2 * k, top - 3 * k, 4 * k, 5 * k);
    }
    if (s.kind === 'king' || s.crown) {
      const cr = crownSprite();
      ctx.drawImage(cr, Math.round(s.x - cr.width / 2), top - cr.height + 2);
    }
  }
  lit(true);
  if (st) FX.drawStatus({ x: s.x, y: s.y, w: Math.round(w * 0.7), h: Math.round(hh * 0.85), st, t: game.time + s.phase }, G);
  if (s.kind === 'boss') {
    // 보스 체력바 + 이름 (머리 위)
    const by = y0 - 5;
    drawBar(s.x, by, 30, s.hp / s.maxHp, s.rage && ragePulse(game.time) > 0.6 ? '#ff3b3b' : s.tint || '#ff4d6d', 2, s.lagHp / s.maxHp);
    game.signs.push({ text: s.name, x: s.x, y: H - by + 3, color: '#ffe9a8', px: 9, stroke: true });
  } else if (game.time - s.lastHurt < 4 && s.hp < s.maxHp) {
    drawBar(s.x, y0 - 3, 10 * s.size, s.hp / s.maxHp, '#ff6d6d', 1, s.lagHp / s.maxHp);
  }
}

function render() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const still = calmFx();
  const sx = !still && game.shake > 0.3 ? Math.round(rand(-1, 1) * Math.min(2, game.shake / 2)) : 0;
  const sy = !still && game.shake > 0.3 ? Math.round(rand(-1, 1) * Math.min(1, game.shake / 3)) : 0;
  const oy = canvas.height - H * S;
  ctx.setTransform(S, 0, 0, S, sx * S, oy + sy * S);
  ctx.imageSmoothingEnabled = false;
  const h = game.hero;
  const inField = game.scene === 'field';
  game.signs = [];
  drawPlaceLayer(sx, sy, oy);
  drawPlaceActors();

  // 상자 빛기둥
  for (const c of inField ? game.chests : []) {
    if (c.state !== 'opened') continue;
    const col = RARITY_COLOR[c.item.rarity];
    const fade = c.openT > 3.0 ? Math.max(0, 1 - (c.openT - 3.0) / 0.8) : 1;
    const pulse = 0.35 + 0.15 * Math.sin(c.openT * 10);
    const bw = c.item.rarity === 'legendary' ? 10 : 6;
    const top = H - 1 - Math.min(H, 70);
    const grad = ctx.createLinearGradient(0, H, 0, top);
    grad.addColorStop(0, `${col}${Math.round(255 * pulse * fade).toString(16).padStart(2, '0')}`);
    grad.addColorStop(1, `${col}00`);
    ctx.fillStyle = grad;
    ctx.fillRect(Math.round(c.x - bw / 2), top, bw, H - top - 4);
  }

  // 그림자
  if (h.state !== 'sleep' && !h.sit && !(h.mvLock > 0 && (h.fxAlpha ?? 1) < 0.1)) shadow(h.x, h.y, h.state === 'faint' ? 14 : 10);
  for (const s of game.slimes) if (!s.dead) shadow(s.x, s.y, 12 * s.size);
  for (const c of inField ? game.chests : []) shadow(c.x, c.y, 11);

  // 상자
  for (const c of inField ? game.chests : []) {
    const fade = c.state === 'opened' && c.openT > 3.0 ? Math.max(0, 1 - (c.openT - 3.0) / 0.8) : 1;
    ctx.globalAlpha = fade;
    const gold = c.item.rarity === 'epic' || c.item.rarity === 'legendary';
    const spr = chestSprite(c.state === 'opened', gold);
    ctx.drawImage(spr, Math.round(c.x) - 6, H - spr.height - Math.round(c.y));
    if (c.state === 'opened') {
      const rise = Math.min(1, c.openT / 0.5);
      const iy = H - 11 - 14 - Math.round(rise * 12 + Math.sin(c.openT * 4) * 1.5);
      ctx.drawImage(itemSprite(c.item), Math.round(c.x) - 8, iy);
    }
    ctx.globalAlpha = 1;
  }

  // 동전
  for (const c of inField ? game.coins : []) {
    const spr = coinSprite(Math.floor((c.t + c.f) * 8) % 2);
    ctx.drawImage(spr, Math.round(c.x) - 2, H - 5 - Math.round(c.y));
  }

  // 몬스터 (사냥터 단계 몬스터 · 보물 슬라임 · 던전 슬라임 · 단계 보스)
  for (const s of game.slimes) drawMob(s);

  // 함께 싸우는 파티원 (보스전)
  drawAllies();

  // 용사 (스킬로 움직이는 중이면 스킬이 정한 자세 · 방향 · 투명도)
  const moving = h.mvLock > 0;
  const blinkHide = !moving && h.invuln > 0 && h.state !== 'hurt' && Math.floor(h.invuln * 14) % 2 === 0;
  const lift = h.state === 'sleep' ? 9 : h.sit ? 4 : 0;
  const heroA = moving ? clamp(h.fxAlpha ?? 1, 0, 1) : 1;
  const aura = game.look && game.look.aura && !h.hidden && h.state !== 'sleep' && h.state !== 'faint' ? game.look.aura : null;
  const auraA = heroA * auraFade(h.y);
  if (aura) drawAura(h.x, 0, aura, game.time, auraA, false);
  const setFx = game.setFx && !h.hidden && h.state !== 'sleep' && h.state !== 'faint' ? game.setFx : null;
  if (setFx) drawSetFx(h.x, h.y, setFx, game.time, heroA, false);
  const low = game.scene !== 'inn' && h.state !== 'faint' && h.state !== 'sleep' && h.hp > 0 && h.hp / game.stats.maxHp <= LOW_HP;
  const beat = low ? (still ? 0.3 : heartBeat(game.time)) : 0;
  if (low && !h.hidden) G.glow(h.x, h.y + 9, 17, '#ff3b4d', 0.22 + 0.38 * beat);
  if (!blinkHide && !h.hidden && heroA > 0.02) {
    const face = moving ? h.fxFace || h.face : h.face;
    const pose = moving ? h.fxPose || 'idle0' : heroPose(h);
    const spr = heroSprite(pose, face < 0, h.hitFlash > 0);
    const fx = face < 0 ? 15 : 16;
    const sx = Math.round(h.x) - fx;
    const sy = H - 24 - Math.round(h.y) - lift;
    // 풀세트 테두리: 용사 둘레 1도트를 세트 장식 색으로 (숨 쉬듯, set-fx.js setFxOutline)
    if (setFx) {
      ctx.globalAlpha = Math.min(1, heroA * setFxOutline(game.time));
      ctx.drawImage(outlineCanvas(spr, setFx.c1), sx - 1, sy - 1);
    }
    ctx.globalAlpha = heroA;
    ctx.drawImage(spr, sx, sy);
    ctx.globalAlpha = 1;
    if (game.bandage) drawBandage(h, fx, lift);
  }
  if (aura) drawAura(h.x, 0, aura, game.time, auraA, true);
  if (setFx) drawSetFx(h.x, h.y, setFx, game.time, heroA, true);
  if (h.state === 'sleep') drawBlanket(h);
  if (h.state !== 'faint' && h.state !== 'sleep' && !h.hidden && heroA > 0.5) {
    // 용사 체력바는 항상 머리 위에 표시
    const ratio = h.hp / game.stats.maxHp;
    drawBar(h.x, H - 27 - Math.round(h.y) - lift, 16, ratio, ratio > 0.5 ? '#6fdc8c' : ratio > 0.25 ? '#ffd447' : beat > 0.45 ? '#ffe9c8' : '#ff4d6d', 1, h.lagHp / game.stats.maxHp);
  }
  if (h.state === 'attack' && !moving && game.stats.attack.kind === 'melee') drawSwing(h);
  drawBossTarget();
  drawPlaceFront();
  drawBossFx();
  drawFxAll();
  drawStageFx();

  // 파티클 (puff = 다리 뒤 구름먼지: 점점 커지며 흐려짐)
  for (const p of game.particles) {
    const a = 1 - p.t / p.life;
    if (p.twinkle && Math.floor(p.t * 12) % 2) continue;
    ctx.globalAlpha = Math.max(0, Math.min(1, a * (p.puff ? 0.9 : 1.4)));
    ctx.fillStyle = p.color;
    const sz = p.puff ? Math.round(p.size * (1 + p.t / p.life * 1.6)) : p.size;
    ctx.fillRect(Math.round(p.x - (p.puff ? sz / 2 : 0)), H - 1 - Math.round(p.y) - (p.puff ? sz - 1 : 0), sz, sz);
  }
  ctx.globalAlpha = 1;
  // 던전 보석
  for (const g of game.gemFx) {
    ctx.globalAlpha = Math.max(0, 1 - g.t / 1.1);
    ctx.drawImage(gemSprite(g.key), Math.round(g.x) - 5, H - 10 - Math.round(g.y));
  }
  ctx.globalAlpha = 1;

  // 데미지·보상 숫자 (비트맵 글꼴)
  for (const t of game.texts) {
    if (t.t < 0) continue;
    const a = t.t > t.life * 0.65 ? 1 - (t.t - t.life * 0.65) / (t.life * 0.35) : 1;
    // 큰 숫자(치명 · 보스)는 크게 떠서 제 크기로 꽂힌다
    const pop = t.t < 0.08 ? 1 : 0;
    const spr = textSprite(t.text, t.color, t.scale);
    const z = pop && t.scale > 1 && spr.width < 50 ? 1.6 - 0.6 * (t.t / 0.08) : 1;
    const tw = Math.round(spr.width * z);
    const th = Math.round(spr.height * z);
    ctx.globalAlpha = Math.max(0, a);
    const tx = clamp(Math.round(t.x - tw / 2), 1, Math.max(1, W - tw - 1));
    const ty = Math.max(1, H - Math.round(t.y) - Math.round((spr.height + th) / 2) - pop);
    ctx.drawImage(spr, tx, ty, tw, th);
  }
  ctx.globalAlpha = 1;

  // ── 기기 픽셀 단위: 한글 라벨·말풍선·번쩍임
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const toDev = (x, y) => [x * S + sx * S, oy + (H - y) * S + sy * S];
  const k = Math.max(1, Math.round(dpr));
  for (const l of game.labels) {
    if (l.t < 0) continue;
    const a = l.t > l.life - 0.5 ? (l.life - l.t) / 0.5 : 1;
    const [dx, dy] = toDev(l.x, l.y);
    drawKoText(l.text, dx, dy, l.color, Math.round(12 * k * l.size), a);
  }
  if (game.bubble || game.hover === 'hero') {
    const text = game.hover === 'hero'
      ? `${game.state.profile.name} Lv.${game.stats.level} · HP ${Math.ceil(h.hp)}/${game.stats.maxHp}`
      : game.bubble.text;
    const [dx, dy] = toDev(h.x, h.y + 30);
    const job = game.stats.job ? game.stats.job.id : null;
    drawBubble(text, dx, dy, k, game.hover === 'hero' ? { text: jobTitle(job), color: inkOf(jobTitleColor(job)) } : null);
  }
  for (const sg of game.signs) {
    const [dx, dy] = toDev(sg.x, sg.y);
    drawKoText(sg.text, dx, dy, sg.color || '#2a1c12', Math.round((sg.px || 9) * k), 1, sg.stroke);
  }
  if (game.flash > 0) {
    ctx.globalAlpha = Math.min(calmFx() ? 0.12 : 0.5, game.flash);
    ctx.fillStyle = game.flashColor;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.globalAlpha = 1;
  }
  // 장면 전환 페이드 (용사 주변만 — 작업표시줄 전체를 가리지 않게)
  if (game.fade > 0.01) {
    const cx = game.fadeCx ?? h.x;
    const fw = game.fadeW || 95;
    const [x0] = toDev(cx - fw, 0);
    const [x1] = toDev(cx + fw, 0);
    ctx.globalAlpha = Math.min(1, game.fade);
    ctx.fillStyle = '#0d0b14';
    ctx.fillRect(Math.max(0, x0), 0, Math.min(canvas.width, x1) - Math.max(0, x0), canvas.height);
    ctx.globalAlpha = 1;
  }
}

function drawKoText(text, x, y, color, px, alpha = 1, stroke = true) {
  ctx.globalAlpha = Math.max(0, alpha);
  ctx.font = `700 ${px}px Galmuri11, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(3, Math.round(px / 4));
  const half = ctx.measureText(text).width / 2 + ctx.lineWidth;
  const cx = Math.round(clamp(x, half + 2, canvas.width - half - 2));
  const cy = Math.round(clamp(y, px + 4, canvas.height));
  ctx.strokeStyle = INK;
  if (stroke !== false) ctx.strokeText(text, cx, cy);
  ctx.fillStyle = color;
  ctx.fillText(text, cx, cy);
  ctx.globalAlpha = 1;
}

/** 밝은 말풍선 바탕에서 읽히게 직업 색을 어둡게 */
function inkOf(hex) {
  const n = parseInt(hex.slice(1), 16);
  const f = (v) => Math.round(v * 0.55).toString(16).padStart(2, '0');
  return `#${f((n >> 16) & 255)}${f((n >> 8) & 255)}${f(n & 255)}`;
}

/** 말풍선. title = { text, color } 이면 이름 줄 위에 작은 글씨 (직업) */
function drawBubble(text, x, y, k, title = null) {
  const px = 12 * k;
  const tpx = 9 * k;
  ctx.font = `${tpx}px Galmuri11, sans-serif`;
  const ttw = title ? Math.ceil(ctx.measureText(title.text).width) : 0;
  ctx.font = `${px}px Galmuri11, sans-serif`;
  const tw = Math.max(Math.ceil(ctx.measureText(text).width), ttw);
  const pad = 6 * k;
  const bw = tw + pad * 2;
  const th = title ? tpx + 2 * k : 0;
  const bh = px + pad * 1.4 + th;
  let bx = Math.round(x - bw / 2);
  bx = clamp(bx, 4, canvas.width - bw - 4);
  const by = Math.round(y - bh - 6 * k);
  ctx.fillStyle = INK;
  ctx.fillRect(bx - k * 2, by, bw + k * 4, bh);
  ctx.fillRect(bx, by - k * 2, bw, bh + k * 4);
  ctx.fillStyle = '#fffaf0';
  ctx.fillRect(bx, by, bw, bh);
  // 꼬리
  const tx = clamp(Math.round(x), bx + 8 * k, bx + bw - 8 * k);
  ctx.fillStyle = INK;
  ctx.fillRect(tx - 3 * k, by + bh, 6 * k, 3 * k);
  ctx.fillRect(tx - k, by + bh + 3 * k, 2 * k, 2 * k);
  ctx.fillStyle = '#fffaf0';
  ctx.fillRect(tx - k * 2, by + bh - k, 4 * k, 3 * k);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  if (title) {
    ctx.font = `${tpx}px Galmuri11, sans-serif`;
    ctx.fillStyle = title.color;
    ctx.fillText(title.text, bx + pad, by + pad * 0.7 + tpx / 2 + k);
    ctx.font = `${px}px Galmuri11, sans-serif`;
  }
  ctx.fillStyle = '#2a2633';
  ctx.fillText(text, bx + pad, by + th + (bh - th) / 2 + k);
}

/* ───────────── 입력 (클릭 통과 + 호버 판정) ───────────── */

function worldPoint(e) {
  const r = canvas.getBoundingClientRect();
  return { x: ((e.clientX - r.left) * dpr) / S, y: (canvas.height - (e.clientY - r.top) * dpr) / S };
}

function hitTest(p) {
  const h = game.hero;
  for (const c of game.chests) {
    if (c.state === 'closed' && Math.abs(p.x - c.x) < 8 && p.y >= c.y - 1 && p.y < c.y + 12) return { type: 'chest', ref: c };
  }
  for (const s of game.slimes) {
    if (s.dead) continue;
    if (Math.abs(p.x - s.x) < 8 * s.size && p.y >= s.y - 1 && p.y < s.y + 11 * s.size) return { type: 'slime', ref: s };
  }
  if (Math.abs(p.x - h.x) < 8 && p.y >= h.y - 1 && p.y < h.y + 18) return { type: 'hero' };
  return null;
}

function setIgnore(ignore) {
  if (ignore === game.ignoring) return;
  game.ignoring = ignore;
  game.api.setIgnoreMouse(ignore);
}

function onMove(e) {
  if (!game.state || !game.state.settings.battleInteractive) {
    game.hover = null;
    setIgnore(true);
    return;
  }
  const hit = hitTest(worldPoint(e));
  game.hover = hit ? hit.type : null;
  canvas.style.cursor = hit ? 'pointer' : 'default';
  setIgnore(!hit);
}

function onDown(e) {
  if (!game.state || !game.state.settings.battleInteractive) return;
  const hit = hitTest(worldPoint(e));
  if (!hit) return;
  if (hit.type === 'hero') {
    game.api.openWidget();
    say(chatterText(), 4);
  } else if (hit.type === 'slime') {
    // 플레이어 지원 공격: 클릭한 슬라임을 때린다
    const dir = Math.sign(hit.ref.x - game.hero.x) || 1;
    damageSlime(hit.ref, rollHeroDamage(0.6), dir);
    burst(hit.ref.x, hit.ref.y + 6, '#ffffff', 5, { speed: 40, up: 50, life: 0.3 });
    sfx('hit');
  } else if (hit.type === 'chest' && hit.ref.landed) {
    game.hero.x = clamp(hit.ref.x - 6, 8, W - 8);
  }
}

/* ───────────── 상태·이벤트 ───────────── */

function applyState(s) {
  game.state = s;
  game.stats = heroStats(s);
  // 직업: 2차 망토 · 3차 발밑 오라 (job-looks.js)
  const jobId = game.stats.job ? game.stats.job.id : null;
  game.gear = { ...game.stats.gear, job: jobId };
  game.look = jobLook(jobId);
  // 풀세트 이펙트: 한 세트 장비 네 부위를 다 끼면 (set-fx.js)
  game.setFx = setFxOf(game.stats.gear);
  const key = gearSig(game.gear);
  if (key !== game.gearKey) game.gearKey = key;
  if (game.hero) game.hero.hp = Math.min(game.hero.hp, game.stats.maxHp);
  const sig = (game.stats.autos || []).map((a) => `${a.job}:${a.cd}`).join('|');
  if (sig !== game.autoSig) resetAutos();
  setSoundEnabled(s.settings.sound);
  if (!s.settings.battleInteractive) setIgnore(true);
  // 사냥터 단계: 바뀌면(보스 처치 · 관리자) 남은 몬스터는 사라지고 새 단계 몬스터가 나온다
  const prog = fieldProgress(s);
  // 장비 성장 점수가 모자라면 처치 수를 채워도 단계 보스가 나오지 않는다 (엔진 · 안드로이드 필드와 같은 규칙)
  game.bossLocked = fieldBossLocked(s);
  game.killXp = killXp(s);
  if (!game.stage || prog.stage.n !== game.stageN) {
    const changed = Boolean(game.stage);
    game.stage = prog.stage;
    game.stageN = prog.stage.n;
    game.bossDown = 0;
    game.bossCall = 0;
    if (changed && game.hero && game.scene === 'field') clearMobs();
  } else if (game.bossDown && prog.kills < prog.stage.target) {
    game.bossDown = 0;
  }
  if (game.hero) checkActivity();
}

function onEvents(events) {
  const h = game.hero;
  let delay = 0;
  let lift = 0;
  for (const ev of events) {
    if (ev.type === 'reward') {
      // 같은 보상의 숫자들은 위아래로 쌓아서 함께 떠오른다
      if (ev.xp) { addText(`+${ev.xp} EXP`, h.x, h.y + 26 + lift, '#7fe3ff', 1, { life: 1.5, delay }); lift += 8; }
      if (ev.gold) { addText(`+${ev.gold}G`, h.x, h.y + 26 + lift, '#ffd447', 1, { life: 1.5, delay }); lift += 8; }
      delay += 0.35;
      if (ev.heal && h.state !== 'faint') {
        const amt = Math.round(game.stats.maxHp * Math.min(1, ev.heal));
        const real = Math.min(amt, game.stats.maxHp - Math.ceil(h.hp));
        h.hp = Math.min(game.stats.maxHp, h.hp + amt);
        if (real > 0) { addText(`+${real}`, h.x + 8, h.y + 18, '#6fdc8c', 1, { life: 1.1, delay }); }
      }
      if (ev.item) spawnChest(ev.item);
      if ((ev.xp || ev.item) && (h.state === 'idle' || h.state === 'cheer')) { setState(h, 'cheer'); h.vy = 100; }
      if (ev.source === 'perfect') say('퍼펙트 데이!', 4);
    } else if (ev.type === 'levelUp') {
      h.hp = game.stats.maxHp;
      if (h.state === 'faint') revive();
      addText('LEVEL UP!', h.x, h.y + 34, '#7fe3ff', 2, { life: 2.2, vy: 10, delay });
      sparkle(h.x, 4, '#7fe3ff', 22);
      sparkle(h.x, 4, '#ffd447', 10);
      if (ev.item) spawnChest(ev.item);
    } else if (ev.type === 'potion') {
      if (h.state === 'faint') revive();
      const real = game.stats.maxHp - Math.ceil(h.hp);
      h.hp = game.stats.maxHp;
      addText(real > 0 ? `+${real}` : 'FULL', h.x, h.y + 24, '#6fdc8c', 1, { life: 1.2 });
      sparkle(h.x, 2, '#ff8fa3', 12);
    } else if (ev.type === 'customReward') {
      say(`「${ev.title.length > 10 ? `${ev.title.slice(0, 9)}…` : ev.title}」 즐겨요!`, 4);
      sparkle(h.x, 4, '#ffd447', 12);
      if (h.state === 'idle') { setState(h, 'cheer'); h.vy = 120; }
    } else if (ev.type === 'equip') {
      sparkle(h.x, 4, ev.item ? RARITY_COLOR[ev.item.rarity] : '#ffffff', 10);
    } else if (ev.type === 'fieldStage') {
      // 단계 보스 처치 → 다음 사냥터 (몬스터가 바뀌고 더 강해진다)
      if (game.scene === 'field') clearMobs();
      game.bubble = null;
      addText('STAGE CLEAR!', h.x, h.y + 36, '#ffd447', 2, { life: 2.6, vy: 3, delay });
      addLabel(ev.final ? '마지막 사냥터의 보스를 쓰러뜨렸다!' : `${ev.to}단계 「${ev.name}」`, h.x, h.y + 30, '#7fe3ff', { life: 3.4, size: 1.2, vy: 2, delay: delay + 0.3 });
      game.flash = 0.45;
      game.flashColor = '#fff3b0';
      sparkle(h.x, 4, '#ffd447', 24);
      sparkle(h.x, 4, '#7fe3ff', 12);
      sfx('levelup');
      delay += 0.5;
    } else if (ev.type === 'fieldXp') {
      // 사냥 경험치 (몇 마리마다 1씩 모여서)
      addText(`+${ev.xp} EXP`, h.x, h.y + 26 + lift, '#7fe3ff', 1, { life: 1.1, delay });
      lift += 8;
    } else if (ev.type === 'fieldLoot') {
      // 몬스터가 떨어뜨린 장비: 하늘에서 상자로
      for (const it of ev.items || []) spawnChest(it);
    } else if (ev.type === 'replaced') {
      game.hero = makeHero();
      game.slimes = [];
      game.chests = [];
      game.bossDown = 0;
      game.bossCall = 0;
    } else if (ev.type === 'raidResult') {
      game.lastResult = { kind: 'raid', win: ev.win, giveUp: ev.giveUp, at: Date.now() };
    } else if (ev.type === 'fieldBossResult') {
      game.lastResult = { kind: 'fieldBoss', rank: ev.rank, killed: ev.killed, at: Date.now() };
    } else if (ev.type === 'dungeonResult') {
      game.lastResult = { kind: 'day', count: ev.count, at: Date.now() };
    }
  }
}

/* ───────────── 장소: 여관 · 던전 가는 길 · 던전 ───────────── */

const INN_REGEN = 0.04; // 여관에서 최대 체력의 4%/초 회복 → 약 25초
const RUN_SPEED = 80; // 사냥터로 달려갈 때
const ROAD_SPEED = 42; // 던전 가는 길 스크롤

/** 받침에 맞는 '로/으로' */
function josaRo(word) {
  const c = word.charCodeAt(word.length - 1);
  if (c < 0xac00 || c > 0xd7a3) return '로';
  const jong = (c - 0xac00) % 28;
  return jong === 0 || jong === 8 ? '로' : '으로';
}

/** 지금 용사가 움직일 수 있는 범위 */
function bounds() {
  if (game.panel && game.scene !== 'field') return [game.panel.x0 + 8, game.panel.x1 - 8];
  return [8, W - 8];
}

function isNight() {
  const hr = new Date().getHours();
  return hr >= 19 || hr < 6;
}

function next(q, phase) {
  q.phase = phase;
  q.t = 0;
}

/** 목표 x 로 걷기. 다 왔으면 true */
function walkTo(h, x, speed, dt) {
  const d = x - h.x;
  if (Math.abs(d) <= 1) { h.x = x; return true; }
  h.face = Math.sign(d);
  h.x += Math.sign(d) * Math.min(Math.abs(d), speed * dt);
  h.walking = true;
  return false;
}

function npcWalk(n, x, dt) {
  const d = x - n.x;
  n.walk = Math.abs(d) > 1;
  if (!n.walk) { n.x = x; return true; }
  n.face = Math.sign(d);
  n.x += Math.sign(d) * Math.min(Math.abs(d), 22 * dt);
  return false;
}

function clearField() {
  for (const s of game.slimes) if (!s.dead) burst(s.x, s.y + 5, mobMain(s), 4, { speed: 40, up: 50, life: 0.4 });
  game.slimes = [];
  game.coins = [];
  game.boss = null;
  game.bossCall = 0;
  clearFx();
}

/** 다리 뒤로 구름먼지 */
function dustCloud(x, dir, n = 1) {
  for (let i = 0; i < n; i++) {
    game.particles.push({
      x: x - dir * rand(3, 6), y: rand(0, 2), vx: -dir * rand(12, 30), vy: rand(3, 10), life: rand(0.45, 0.8), t: 0,
      color: 'rgba(236,236,246,0.8)', size: randi(2, 3), grav: false, puff: true,
    });
  }
  if (game.particles.length > 260) game.particles.splice(0, game.particles.length - 260);
}

function stepSeq(dt) {
  const q = game.seq;
  q.t += dt;
  const h = game.hero;
  if (q.kind === 'inn') stepInn(q, h, dt);
  else if (q.kind === 'dash') stepDash(q, h, dt);
  else if (q.kind === 'travel') stepTravel(q, h, dt);
  else if (q.kind === 'arrive') { game.fade = Math.max(0, 1 - q.t / 0.45); if (q.t >= 0.45) { game.seq = null; game.fade = 0; } }
  else if (q.kind === 'return') stepReturn(q, h, dt);
}

/* ── 여관: 쓰러짐 → 객실 침대 → 붕대 감고 회복 → 식당 수프·고기 → 튼튼해짐 → 사냥터로 ── */

function startInn() {
  const h = game.hero;
  clearFx();
  game.seq = { kind: 'inn', phase: 'fadeOut', t: 0, cx: h.x };
  game.fadeCx = h.x;
  game.fadeW = 95;
  addLabel('여관으로 옮겨지는 중…', h.x, 34, '#ff8fa3', { life: 1.6, delay: 0.2 });
}

function enterInnRoom(q) {
  const h = game.hero;
  clearField();
  game.scene = 'inn';
  game.room = 'room';
  game.panel = P.panelRect(W, H, q.cx, P.INN_W, 48);
  game.fadeCx = game.panel.x0 + game.panel.w / 2;
  const L = P.roomLayout(game.panel);
  game.bandage = true;
  h.hp = Math.max(1, Math.round(game.stats.maxHp * 0.02));
  h.x = L.bedX + L.bedW / 2;
  h.y = 0;
  h.vx = 0;
  h.vy = 0;
  h.face = 1;
  h.invuln = 0;
  setState(h, 'sleep');
}

function regen(h, dt) {
  h.hp = Math.min(game.stats.maxHp, h.hp + game.stats.maxHp * INN_REGEN * dt);
}

function stepInn(q, h, dt) {
  const r = game.panel;
  switch (q.phase) {
    case 'fadeOut':
      game.fade = Math.min(1, q.t / 1.0);
      if (q.t >= 1.1) { enterInnRoom(q); next(q, 'wake'); }
      return;
    case 'wake': {
      game.fade = Math.max(0, 1 - q.t / 0.8);
      const z = Math.floor(q.t / 0.7);
      if (z !== q.z && q.t < 2.4) { q.z = z; addText('Z', h.x + 8 + (z % 2) * 3, 16 + (z % 3), '#c8d4ff', 1, { vy: 9, life: 1.3 }); }
      if (q.t >= 1.7 && !q.said) { q.said = true; addLabel('여관에서 깨어났다…', h.x, 36, '#ffe9a8', { life: 2.4 }); }
      regen(h, dt);
      if (q.t >= 3.2) { setState(h, 'idle'); h.x += 6; h.vy = 60; q.wx = null; q.wt = 1.4; next(q, 'rest'); }
      return;
    }
    case 'rest': {
      // 붕대를 감고 천천히(절뚝) 방을 돌아다니며 회복
      regen(h, dt);
      const L = P.roomLayout(r);
      q.wt -= dt;
      if (q.wt <= 0) { q.wx = q.wx === null || Math.random() < 0.5 ? rand(L.wanderL, L.wanderR) : null; q.wt = rand(2.4, 4.6); }
      if (q.wx !== null) walkTo(h, q.wx, 10, dt);
      if (q.t > 2.5 && !q.b1) { q.b1 = true; say('아야야… 조금만 쉬자', 3); }
      if (q.t > 11 && !q.b2) { q.b2 = true; say('붕대 감으니 좀 낫네', 3); }
      if (h.hp >= game.stats.maxHp) { h.hp = game.stats.maxHp; say('다 나았다! 배고파~ 밥 먹으러 가자', 2.6); next(q, 'toStairs'); }
      return;
    }
    case 'toStairs':
      if (walkTo(h, P.roomLayout(r).doorX + 5, 18, dt)) next(q, 'down');
      return;
    case 'down':
      game.fade = Math.min(1, q.t / 0.45);
      if (q.t >= 0.5) {
        game.room = 'hall';
        const L = P.hallLayout(r);
        h.x = L.stairsX + 6;
        h.face = -1;
        game.npc = { x: L.keeperX, home: L.keeperX, face: 1, walk: false, carry: false };
        game.food = null;
        next(q, 'up');
      }
      return;
    case 'up':
      game.fade = Math.max(0, 1 - q.t / 0.45);
      if (q.t >= 0.45) next(q, 'toTable');
      return;
    case 'toTable': {
      const L = P.hallLayout(r);
      if (walkTo(h, L.tableX + 19, 20, dt)) {
        h.face = -1;
        h.sit = true;
        say('수프랑 고기 주세요!', 2.2);
        next(q, 'order');
      }
      return;
    }
    case 'order': {
      // 여관 주인이 쟁반에 수프와 뼈다귀 고기를 들고 온다
      const L = P.hallLayout(r);
      const n = game.npc;
      if (q.t < 0.8) return;
      if (!q.served) {
        n.carry = true;
        if (npcWalk(n, L.tableX - 14, dt)) {
          q.served = true;
          n.carry = false;
          game.food = { soup: 1, meat: 1 };
          addLabel('맛있게 드세요~', n.x, 32, '#ffe9a8', { life: 1.6 });
        }
      } else if (npcWalk(n, n.home, dt)) {
        n.face = 1;
        next(q, 'eat');
      }
      return;
    }
    case 'eat': {
      const f = game.food;
      f.soup = Math.max(0, 1 - q.t / 3.2);
      f.meat = Math.max(0, 1 - q.t / 4.0);
      const bite = Math.floor(q.t / 0.45);
      if (bite !== q.bite) {
        q.bite = bite;
        h.chew = 0.2;
        burst(h.x - 5, 13, '#e07a40', 2, { speed: 20, up: 30, life: 0.3 });
        if (bite % 3 === 0) addLabel('냠냠', h.x - 4, 30, '#ffd447', { life: 0.9, vy: 12 });
      }
      if (q.t >= 4.3) { game.food = null; powerUp(h); next(q, 'power'); }
      return;
    }
    case 'power':
      if (q.t >= 2.1) next(q, 'exit');
      return;
    case 'exit':
      if (walkTo(h, P.hallLayout(r).doorX + 7, 30, dt)) next(q, 'outFade');
      return;
    case 'outFade':
      game.fade = Math.min(1, q.t / 0.35);
      if (q.t >= 0.4) leaveToField(h, '다시 사냥터로!');
      return;
    default:
  }
}

/** 수프·고기를 다 먹고 튼튼해지는 연출: 붕대가 날아가고 반짝 */
function powerUp(h) {
  h.sit = false;
  game.bandage = false;
  setState(h, 'cheer');
  h.vy = 150;
  h.hp = game.stats.maxHp;
  burst(h.x, 18, '#ffffff', 10, { speed: 60, up: 90, life: 0.8 });
  sparkle(h.x, 6, '#ffd447', 20);
  sparkle(h.x, 6, '#7fe3ff', 10);
  addLabel('튼튼해졌다!', h.x, 38, '#ffd447', { life: 2.2, size: 1.3 });
  addText('HP MAX', h.x, 30, '#6fdc8c', 1, { life: 1.6, vy: 10, delay: 0.3 });
  game.flash = 0.35;
  game.flashColor = '#fff3b0';
  h.buff = 6;
  sfx('levelup');
}

/** 건물·던전에서 나와 사냥터로 달려간다 */
function leaveToField(h, text) {
  const from = game.panel ? game.panel.x0 + 10 : h.x;
  game.scene = 'field';
  game.room = null;
  game.npc = null;
  game.food = null;
  game.panel = null;
  game.place = null;
  game.allies = [];
  clearFx();
  h.sit = false;
  h.hidden = false;
  h.x = clamp(from, 8, W - 8);
  h.y = 0;
  setState(h, 'idle');
  const dir = h.x < W / 2 ? 1 : -1;
  h.face = dir;
  game.seq = { kind: 'dash', t: 0, dir, until: clamp(h.x + dir * Math.min(W * 0.35, 150), 12, W - 12) };
  if (text) addLabel(text, h.x + dir * 20, 30, '#7fe3ff', { life: 1.8 });
}

function stepDash(q, h, dt) {
  game.fade = Math.max(0, 1 - q.t / 0.4);
  h.run = true;
  const done = walkTo(h, q.until, RUN_SPEED, dt) || q.t > 3;
  if (Math.floor(q.t / 0.06) !== q.puff) { q.puff = Math.floor(q.t / 0.06); dustCloud(h.x, q.dir, 1); }
  if (done) {
    h.run = false;
    game.seq = null;
    game.fade = 0;
    game.fadeCx = null;
    game.fadeW = 95;
    game.spawnT = Math.min(game.spawnT, 1.5);
    setState(h, 'idle');
  }
}

/* ── 던전 · 레이드 · 필드 보스: 상태에서 찾아 그 장소로 걸어간다 ── */

function activityNow() {
  const f = tabFight();
  return A.activityNow(game.state, Date.now(), f && f.practice ? { key: f.key, place: f.practice, ended: f.ended } : null);
}

function checkActivity() {
  const a = activityNow();
  const key = a ? a.key : null;
  if (key === game.actKey) return;
  const prev = game.act;
  game.act = a;
  game.actKey = key;
  if (a) {
    game.pendingReturn = null;
    startTravel(a);
  } else if (prev) {
    // 결과 이벤트가 상태보다 조금 늦게 올 수 있어 잠깐 기다렸다가 돌아간다
    game.pendingReturn = { prev, at: performance.now() + 450 };
  }
}

let actT = 0;
function activityLogic(dt) {
  actT -= dt;
  if (actT <= 0) { actT = 0.5; checkActivity(); }
  if (game.pendingReturn && performance.now() >= game.pendingReturn.at) {
    const { prev } = game.pendingReturn;
    game.pendingReturn = null;
    startReturn(prev);
  }
}

/** 활동 → 장소 정보 (무대·입구·보스·파티원·피해 기록) */
function buildPlace(a) {
  return A.buildPlace(game.state, a);
}

/** 던전 · 레이드 · 필드 보스 무대는 오른쪽 끝에 붙는다 (너비 고정, 좁은 화면이면 거의 다) */
function dockW() {
  return W <= 260 ? W - 4 : clamp(Math.round(W * 0.36), 170, 220);
}
function dockRect(h) {
  return P.panelRect(W, H, W, dockW(), h);
}
/** 보스 무대 왼쪽에서 보스 앞까지 달려가는 시간(초). 이만큼 먼저 들어가면 0초(첫 공격)에 딱 도착한다 */
function approachSec() {
  return Math.max(0.6, (dockW() - 68) / RUN_SPEED + 0.4);
}
const ease = (u) => u * u * (3 - 2 * u);
function setFade(r) {
  game.fadeCx = r.x0 + r.w / 2;
  game.fadeW = r.w / 2 + 3;
}

function startTravel(a) {
  const h = game.hero;
  const place = buildPlace(a);
  if (!place) return;
  // 여관에서 쉬던 중이면 서둘러 나선다
  if (game.seq && game.seq.kind === 'inn') { h.hp = game.stats.maxHp; game.bandage = false; }
  if (h.state === 'faint' || h.state === 'sleep') setState(h, 'idle');
  h.sit = false;
  h.hidden = false;
  game.place = place;
  game.room = null;
  game.npc = null;
  game.food = null;
  clearField();
  // 보스전: 내 첫 공격 시각(던전 탭의 '이동 n초'가 끝나는 때)에 맞춰 보스 앞에 도착하도록 먼저 무대에 들어간다
  place.hitAt = A.hitAtOf(place);
  place.enterAt = place.boss ? place.hitAt - approachSec() * 1000 : place.arriveAt;
  const left = (place.enterAt - Date.now()) / 1000;
  if (left <= 0.4) { enterDungeon(true); return; }
  game.scene = 'travel';
  // 길은 용사 자리에서 시작해 오른쪽 무대 자리로 미끄러져 간다
  const from = P.panelRect(W, H, h.x, Math.min(180, dockW()), 48);
  const to = dockRect(48);
  game.panel = { ...from };
  setFade(from);
  const off = Math.round(Math.min(48, from.w * 0.28));
  h.x = from.x0 + off;
  h.y = 0;
  h.face = 1;
  setState(h, 'idle');
  game.seq = { kind: 'travel', t: 0, dur: left, scroll: 0, from, to, off, signX: off + 40 + left * ROAD_SPEED * 0.3, gateX: off + 12 + left * ROAD_SPEED };
  say(`${place.name}${josaRo(place.name)} 출발!`, 2.4);
}

function stepTravel(q, h, dt) {
  if (q.from && q.to) {
    const u = ease(clamp(q.t / Math.max(0.3, Math.min(1.2, q.dur * 0.6)), 0, 1));
    const x0 = Math.round(q.from.x0 + (q.to.x0 - q.from.x0) * u);
    const w = Math.round(q.from.w + (q.to.w - q.from.w) * u);
    game.panel = { ...q.to, x0, w, x1: x0 + w };
    setFade(game.panel);
    h.x = x0 + q.off;
  }
  q.scroll += ROAD_SPEED * dt;
  h.run = true;
  h.walking = true;
  h.face = 1;
  if (Math.floor(q.t / 0.08) !== q.puff) { q.puff = Math.floor(q.t / 0.08); dustCloud(h.x, 1, 1); }
  if (q.t >= q.dur - 0.35) game.fade = Math.min(1, (q.t - (q.dur - 0.35)) / 0.35);
  if (q.t >= q.dur) { h.run = false; enterDungeon(false); }
}

/** 던전 · 보스 무대 시작 (오른쪽 끝) */
function enterDungeon(skipFade) {
  const h = game.hero;
  const p = game.place;
  game.scene = 'dungeon';
  game.panel = dockRect(50);
  setFade(game.panel);
  h.y = 0;
  h.face = 1;
  h.run = false;
  setState(h, 'idle');
  game.seq = skipFade ? null : { kind: 'arrive', t: 0 };
  if (skipFade) game.fade = 0;
  if (p.boss) {
    p.bossX = game.panel.x1 - (p.boss && p.boss.art ? 30 : 24);
    // 원거리 직업은 사거리만큼 뒤에서 쏜다 (무대 안에서)
    p.spot = bossSpot(p, game.stats.attack);
    p.lastSec = -1;
    p.moveSec = -1;
    p.move = null;
    p.left = p.hp;
    p.dead = false;
    p.hurt = 0;
    // 지난 자동 시전은 건너뛴다
    const nowSec = (Date.now() - p.startAt) / 1000;
    raidEnter(p, nowSec);
    p.castIdx = 0;
    while (p.casts && p.castIdx < p.casts.length && p.casts[p.castIdx].sec < nowSec - 0.5) p.castIdx += 1;
    // 이미 싸우는 중(늦게 들어옴)이면 보스 앞에서, 아니면 무대 왼쪽에서 달려간다
    const late = nowSec >= (p.fromSec || 0) - 0.3;
    h.x = late ? p.spot : game.panel.x0 + 14;
    const spots = allySpots(p, p.allies || []);
    game.allies = (p.allies || []).map((m, i) => {
      const wt = (m.gear && m.gear.weaponType) || 'sword';
      const tx = spots[i];
      return { ...m, wt, x: late ? tx : game.panel.x0 + 8, tx, delay: late ? 0 : 0.15 + i * 0.2, phase: rand(0, 2), atkT: rand(0, 1), swing: 0, hit: 0, walk: false };
    });
  } else {
    h.x = game.panel.x0 + 24;
    game.allies = [];
    game.spawnT = 0.5;
    // 지난 보석은 건너뛴다 (앱을 다시 켰을 때 한꺼번에 튀지 않게)
    p.dropIdx = 0;
    const now = Date.now();
    while (p.drops && p.dropIdx < p.drops.length && p.drops[p.dropIdx].at <= now - 2000) p.dropIdx += 1;
  }
  addLabel(p.boss ? `${p.name} 도착! ${p.boss.name}` : `${p.name} 도착!`, game.panel.x0 + game.panel.w / 2, 40, '#ffe9a8', { life: 2.2 });
}

/** 보스 앞 서는 자리: 근접은 바로 앞, 원거리는 사거리만큼 뒤 */
function bossSpot(p, atk) {
  const back = atk.kind === 'melee' ? 0 : Math.round((atk.range - ATTACKS.sword.range) * 0.5);
  return Math.max(game.panel.x0 + 16, p.bossX - 30 - back);
}

/** 파티원 자리: 전사는 보스 앞, 원거리는 사거리만큼 뒤 (같은 쪽끼리 9도트씩 뒤로, 용사 자리는 비켜서) */
function allySpots(p, allies) {
  const used = { melee: 0, ranged: 0 };
  return allies.map((m) => {
    const atk = attackOf((m.gear && m.gear.weaponType) || 'sword');
    const k = used[atk.kind]++;
    let tx = bossSpot(p, atk) - 10 - k * 9;
    if (Math.abs(tx - p.spot) < 8) tx -= 12;
    return Math.max(game.panel.x0 + 8, tx);
  });
}

/** 그 초에 참가자 i 의 자동 시전 피해 합 (초당 피해 숫자에서 빼고 스킬 숫자로 따로 보여 준다) */
function castDmgAt(p, i, sec) {
  if (!p.castMap) {
    p.castMap = new Map();
    for (const c of p.casts || []) p.castMap.set(`${c.who}|${c.sec}`, (p.castMap.get(`${c.who}|${c.sec}`) || 0) + c.dmg);
  }
  return p.castMap.get(`${i}|${sec}`) || 0;
}

/** 보스전 자동 시전 (전투 시간표 = 계산과 같은 때): 나 · 보이는 파티원의 스킬 이펙트 + 스킬 피해 숫자 */
function bossCasts(p, t) {
  const h = game.hero;
  while (p.casts && p.castIdx < p.casts.length && p.casts[p.castIdx].sec <= t) {
    const c = p.casts[p.castIdx++];
    if (t - c.sec > 0.6 || p.dead || c.who > game.allies.length) continue;
    const who = c.who === 0 ? h : game.allies[c.who - 1];
    const a = c.job ? autoSkillOf(c.job) : null;
    if (!who || !a) continue;
    // 돌진 · 도약 중인 사람은 다음 돌진 · 도약을 건너뛴다 (피해 숫자는 그대로)
    const busy = who.mvLock > 0 && !who.mvHold && !a.still;
    const bxNow = bossNow(p).x;
    const f = FX.castFx(a, { x: who.x, dir: 1, tx: bxNow - 6, near: [bxNow - 6], hand: 11, boss: true });
    f.owner = who;
    if (!busy) game.fx.push(f);
    // 스킬 피해 숫자: 보스 몸 위에 (내 것은 크게 가운데, 파티원은 작게 왼쪽 아래부터 한 줄씩) — 같은 초에 여럿이 써도 겹치지 않고 보스 이름표를 가리지 않게
    // 스킬이 처음 맞힐 때 뜬다
    const me = c.who === 0;
    const nx = me ? bxNow - 2 + rand(-3, 3) : bxNow - 16 + rand(-2, 2);
    f.bossNum = { text: Math.round(c.dmg).toLocaleString('en-US'), x: nx, y: me ? 20 : c.who * 6 - 2, color: a.color, scale: me ? 2 : 1, delay: c.who * 0.12, shown: false };
    if (busy) showBossNum(f);
    if (me) {
      h.castT = 0.35;
      h.castColor = a.color;
      addLabel(a.name, h.x, 30, a.color, { life: 1.3, vy: 4, size: 0.9, stack: true });
    } else {
      who.swing = 0.36;
    }
  }
}

function cumAt(p, i, t) {
  const arr = p.series[i];
  const k = Math.max(0, Math.min(p.T, Math.floor(t)));
  if (!p.prefix) p.prefix = [];
  if (!p.prefix[i]) {
    const pre = new Array(arr.length + 1);
    pre[0] = 0;
    for (let j = 0; j < arr.length; j++) pre[j + 1] = pre[j] + arr[j];
    p.prefix[i] = pre;
  }
  return p.prefix[i][k] + (k < p.T ? arr[k] * Math.max(0, Math.min(1, t - k)) : 0);
}

/** 던전 탭의 전투: 같은 창(브라우저 · 안드로이드)이면 바로, Windows 는 위젯 창에서 알려 준 것 */
function tabFight() {
  const f = typeof window !== 'undefined' ? window.__calendarRpgFight : null;
  if (f && f.key && f.inp) return { key: f.key, extra: f.inp.taps * f.tapDmg + f.inp.skills * f.skillDmg, ended: f.ended, practice: f.practice };
  return game.fight;
}

/** 던전 탭에서 누른 터치 · 필살기 피해 */
function tabExtra(p) {
  const f = tabFight();
  return f && f.key === p.key ? f.extra || 0 : 0;
}

/** 보스전: 0초(내 첫 공격)에 맞춰 보스 앞에 도착 → 용사 · 파티원이 번갈아 때리고, 보스는 공격 · 고유 스킬로 맞선다 */
function bossStep(dt) {
  const h = game.hero;
  const p = game.place;
  const t = (Date.now() - p.startAt) / 1000;
  const tt = clamp(t, 0, p.T);
  const from = p.fromSec || 0;
  let total = 0;
  for (let i = 0; i < p.series.length; i++) total += cumAt(p, i, tt);
  total += tabExtra(p);
  p.left = Math.max(0, p.hp - total);
  p.hurt = Math.max(0, p.hurt - dt);
  // 보스전은 쉬지 않고 깎이므로 잃은 만큼이 늘 조금 뒤따라온다
  p.lagHp = p.lagHp > p.left ? p.left + (p.lagHp - p.left) * Math.exp(-1.6 * dt) : p.left;
  const bx = bossNow(p).x;
  if (!p.dead && p.left <= 0) {
    p.deadDx = bx - p.bossX;
    p.dead = true;
    p.deadT = 0;
    p.move = null;
    hitStop(0.2, true);
    burst(bx, 18, '#ffd447', 26, { speed: 110, up: 140, life: 0.9, size: 2 });
    burst(bx, 18, '#ffffff', 14, { speed: 80, up: 120, life: 0.7 });
    game.shake = Math.max(game.shake, 6);
    addText('BOSS DOWN!', bx, 40, '#ffd447', 2, { life: 2 });
  }
  if (p.dead) p.deadT += dt;
  else if (t >= 0 && t < p.T) rageStep(p, p.left / p.hp, bx, 30, dt);
  const sec = Math.floor(tt);
  if (sec !== p.lastSec && t >= 0 && t < p.T && !p.dead) {
    p.lastSec = sec;
    // 초당 기본 공격 피해 (자동 시전 피해는 스킬 숫자로 따로)
    const hits = p.series.map((arr, i) => ({ i, d: (arr[sec] || 0) - castDmgAt(p, i, sec) })).filter((x) => x.d > 0).sort((a, b) => b.d - a.d).slice(0, 2);
    hits.forEach((x, k) => addText(Math.round(x.d).toLocaleString('en-US'), bx + rand(-8, 8), 34 + k * 7, x.i === 0 ? '#ffffff' : '#c9c3dd', 1, { life: 0.9, delay: k * 0.15 }));
  }
  bossMoves(p, t);
  if (t >= 0) bossCasts(p, t);
  raidFall(p, t);
  // 용사 (스킬로 움직이는 중이면 스킬에 맡긴다)
  const atk = game.stats.attack;
  if (h.state === 'faint') {
    h.run = false; // 쓰러졌다: 파티원이 이어서 싸운다
  } else if (h.mvLock > 0) {
    // 스킬 움직임
  } else if (h.state === 'attack') {
    const dur = h.atkDur || 0.36;
    if (!h.hitDone && h.t >= dur / 3) {
      h.hitDone = true;
      if (!p.dead) {
        if (atk.kind === 'melee') { p.hurt = 0.12; burst(bx - 12, 14, '#ffffff', 4, { speed: 40, up: 50, life: 0.3 }); sfx('hit'); } else fireShot(null, true);
      }
    }
    if (h.t >= dur) setState(h, 'idle');
  } else if (h.state === 'cheer') {
    if (h.t >= 0.7 && h.y === 0) setState(h, 'idle');
  } else if (!p.dead && t < from) {
    // 0초에 맞춰 보스 앞으로 달려간다
    const d = Math.abs(p.spot - h.x);
    h.run = d > 1;
    if (walkTo(h, p.spot, Math.max(RUN_SPEED, d / Math.max(0.15, from - t - 0.2)), dt)) { h.run = false; h.face = 1; }
  } else if (!p.dead) {
    h.run = false;
    if (walkTo(h, p.spot, heroSpeed(), dt)) {
      h.face = 1;
      h.atkCd = Math.max(0, h.atkCd - dt);
      if (h.atkCd <= 0) startAttack(h, null);
    }
  } else if (p.dead && h.state === 'idle' && h.y === 0 && Math.random() < dt) {
    setState(h, 'cheer');
    h.vy = 100;
  }
  // 파티원: 뒤따라 들어와 자리를 잡고 함께 때린다
  for (const a of game.allies) {
    a.hit = Math.max(0, (a.hit || 0) - dt);
    a.swing = Math.max(0, a.swing - dt);
    if (a.mvLock > 0) { a.mvLock = Math.max(0, a.mvLock - dt); continue; }
    if (a.delay > 0) { a.delay -= dt; continue; }
    const d = a.tx - a.x;
    if (Math.abs(d) > 1) {
      a.walk = true;
      a.x += Math.sign(d) * Math.min(Math.abs(d), Math.max(RUN_SPEED, Math.abs(d) / Math.max(0.15, from - t - 0.2)) * dt);
      continue;
    }
    a.x = a.tx;
    a.walk = false;
    a.atkT += dt;
    if (!p.dead && t >= from && a.atkT > 0.9 + (a.phase % 0.6)) {
      a.atkT = 0;
      a.swing = 0.36;
      // 원거리 파티원도 쏜다 (보이기만, 피해는 전투 시간표)
      const aa = attackOf(a.wt);
      if (aa.kind !== 'melee') {
        const b = bossNow(p);
        const shot = FX.makeShot(aa, { ...FX.shotFrom(aa.proj, a.x, 0, 1), dir: 1, tx: b.x - 8, ty: 10 + b.dy, color: PROJ_COLORS[aa.proj] || '#ffffff' });
        shot.boss = true;
        game.shots.push(shot);
      }
    }
  }
}

/** 레이드: 가득 찬 체력으로 들어간다. 늦게 화면을 열었으면 지금까지 맞은 만큼 깎고 시작 */
function raidEnter(p, t) {
  const h = game.hero;
  if (!p.wounds || !p.wounds.hits.length) return;
  p.hpBefore = h.hp;
  const past = p.wounds.hits.filter((x) => x.at <= t).pop();
  h.hp = past ? past.left : game.stats.maxHp;
  h.lagHp = h.hp;
}
/** 레이드: 결과 계산과 같은 때에 쓰러진다 */
function raidFall(p, t) {
  const h = game.hero;
  const w = p.wounds;
  if (!w || !w.hits.length || h.state === 'faint') return;
  if (w.fall === null || p.dead || t < w.fall) { h.hp = Math.max(1, h.hp); return; }
  h.hp = 0;
  h.mvLock = 0;
  h.y = 0;
  setState(h, 'faint');
  game.shake = Math.max(game.shake, 6);
  burst(h.x, 8, '#ff4d6d', 16, { speed: 70, up: 90, life: 0.7 });
  addLabel(game.allies.length ? '쓰러졌다! 파티가 이어서 싸운다' : '쓰러졌다…', h.x, 30, '#ff8fa3', { life: 2.4 });
  sfx('hurt');
}

/** 보스 공격 · 고유 스킬: 전투 시간표(bossMoveAt)대로, 용사가 보스 앞에 온 뒤부터 */
function bossMoves(p, t) {
  if (p.dead || t < (p.fromSec || 0) || t >= p.T) {
    if (p.dead) p.move = null;
    return;
  }
  const sec = Math.floor(t);
  if (sec !== p.moveSec) {
    p.moveSec = sec;
    const m = bossMoveAt(sec);
    // 그 초에 막 들어선 때만 시작 (늦게 열었으면 다음 동작부터)
    if (m && t - sec < 0.4) startMove(p, m, sec);
  }
  const m = p.move;
  if (!m) return;
  const mt = t - m.sec;
  // 발이 땅에 쿵 닿는 순간: 화면이 흔들리고 먼지가 인다
  const land = m.def.land || [];
  while (m.landN < land.length && mt >= land[m.landN]) {
    m.landN += 1;
    const x = p.bossX + bossPose(p, t).dx;
    game.shake = Math.max(game.shake, 4);
    for (const dir of [-1, 1]) dustCloud(x + dir * 6, -dir, 3);
  }
  // 공격이 하나씩 터진다. 용사에게 닿는 것끼리 피해를 나눠 가진다
  m.def.hits.forEach((hit, i) => {
    if (m.done[i] || mt < hit[1]) return;
    m.done[i] = true;
    game.shake = Math.max(game.shake, m.kind === 'skill' ? 3 : 2);
    if (m.onHero.includes(i)) partyHit(m, (m.kind === 'skill' ? BOSS_MOVE.skillPct : BOSS_MOVE.attackPct) / m.onHero.length, hitSpan(hit, m.lo, m.hi, m.heroX));
  });
  if (mt >= m.def.dur) p.move = null;
}

function startMove(p, m, sec) {
  const def = p.boss.skills && p.boss.skills[m.kind === 'skill' ? m.idx : 2];
  if (!def || !def.path) return;
  // 자리는 시작할 때 정한다: 무대 왼쪽 끝(lo) ~ 보스 앞(hi), 용사가 선 곳, 용사까지 다가갈 거리
  const heroX = game.hero.x;
  const hi = p.bossX - 16;
  const lo = Math.min(hi - 60, Math.max(game.panel ? game.panel.x0 + 4 : 4, Math.min(heroX, ...game.allies.map((a) => a.x)) - 60));
  p.move = { kind: m.kind, idx: m.idx, sec, def, reach: Math.max(0, p.bossX - (heroX + 18)), heroX, lo, hi, onHero: hitsOnHero(def.hits, lo, hi, heroX), done: [], landN: 0 };
  if (def.name) addLabel(`「${def.name}」`, p.bossX - 6, 46, def.color === 'rainbow' ? '#ffffff' : def.color, { life: 1.8 });
}

/**
 * 보스 공격이 닿는다. 레이드: 결과 계산과 같은 진짜 피해(wounds) — 0이 되면 쓰러진다.
 * 필드 보스: 체력이 조금 깎이는 연출만 (최대의 30% 아래로는 막아 냄). 파티원도 번쩍
 */
function partyHit(m, pct, [x0, x1]) {
  const h = game.hero;
  const color = m.def ? fxColor(m.def) : '#ffffff';
  const skill = m.kind === 'skill';
  game.shake = Math.max(game.shake, skill ? 4 : 2);
  burst(h.x, 10, color, skill ? 8 : 4, { speed: 50, up: 60, life: 0.4 });
  const max = game.stats.maxHp;
  const wounds = game.place && game.place.wounds;
  const row = wounds && wounds.hits.length ? wounds.hits.find((x) => x.sec === m.sec) : null;
  const dmg = row ? Math.round(row.dmg / m.onHero.length) : Math.max(1, Math.round(max * pct));
  if (h.state === 'faint') { /* 이미 쓰러졌다 */ } else if (row) {
    m.landed = (m.landed || 0) + 1;
    if (!row.dmg) { if (m.landed === 1) addText('MISS', h.x, h.y + 28, '#9fd8ff', 1, { life: 0.8 }); } else {
      lagHit(h, h.hp);
      h.hp = m.landed >= m.onHero.length ? row.left : Math.max(1, h.hp - dmg);
      h.lastHit = game.time;
      const big = row.dmg >= max * 0.2;
      addText(`-${dmg}`, h.x, h.y + 28, '#ff4d6d', big && m.onHero.length < 3 ? 2 : 1, { life: 0.9, stack: true });
      if (big) hitStop(0.07);
    }
  } else if (wounds && wounds.hits.length) { /* 시각표에 없는 마지막 공격: 연출만 */ } else if (h.hp - dmg < max * BOSS_MOVE.floor) addText('GUARD', h.x, h.y + 28, '#9fd8ff', 1, { life: 0.8 });
  else {
    lagHit(h, h.hp);
    h.hp -= dmg;
    h.lastHit = game.time;
    addText(`-${dmg}`, h.x, h.y + 28, '#ff6d6d', 1, { life: 0.9 });
  }
  h.hitFlash = 0.12;
  if (h.state !== 'attack') h.x -= 2;
  for (const a of game.allies) {
    if (a.x < x0 - 4 || a.x > x1 + 4) continue;
    a.hit = 0.15;
    if (skill) burst(a.x, 10, color, 4, { speed: 40, up: 50, life: 0.35 });
  }
  sfx(skill ? 'hurt' : 'hit');
}

const RAINBOW = ['#ff4d6d', '#ff9f43', '#ffd447', '#6fdc8c', '#4aa8ff', '#c07bff'];
function fxColor(def, i = 0) {
  return def.color === 'rainbow' ? RAINBOW[(i + Math.floor(game.time * 12)) % RAINBOW.length] : def.color;
}

/**
 * 보스 그림의 위치 · 모양 (boss-moves.js bossMotion: 공격 · 스킬마다 몸이 다르게 움직이고, 쉬는 동안엔 앞뒤로 깡충).
 * 쓰러지면 그 자리에서 사라진다.
 */
function bossPose(p, t) {
  if (p.dead) return { dx: p.deadDx || 0, dy: 0, frame: 'hurt' };
  return bossMotion(t, p.move, p.hurt > 0, p.boss.motion);
}

/** 지금 보스 몸 (가운데 x · 떠 있는 높이): 화살 · 스킬 · 피해 숫자가 움직이는 보스를 따라간다 */
function bossNow(p) {
  const pose = bossPose(p, (Date.now() - p.startAt) / 1000);
  return { x: p.bossX + pose.dx, dy: pose.dy };
}

/** 요일 던전: 정해진 때(정산과 같은 계산)마다 용사 머리 위로 보석이 튀어 오른다 */
function dropStep() {
  const p = game.place;
  if (game.scene !== 'dungeon' || !p || p.boss || !p.drops) return;
  const now = Date.now();
  while (p.dropIdx < p.drops.length && p.drops[p.dropIdx].at <= now) {
    const g = p.drops[p.dropIdx];
    p.dropIdx += 1;
    if (now - g.at > 3000) continue;
    const h = game.hero;
    const col = GEMS[g.gem] ? GEMS[g.gem].color : '#ffffff';
    game.gemFx.push({ key: g.gem, x: h.x, y: h.y + 18, vy: 60, t: 0 });
    sparkle(h.x, 14, col, 10);
    addText('+1', h.x + 9, h.y + 30, col, 1, { life: 1.2 });
    sfx('coin');
  }
}

function startReturn(prev) {
  const h = game.hero;
  if (game.scene !== 'dungeon' && game.scene !== 'travel') { game.place = null; return; }
  const res = game.lastResult && game.lastResult.kind === prev.kind && Date.now() - game.lastResult.at < 8000 ? game.lastResult : null;
  let text = '돌아가자!';
  let win = false;
  if (prev.kind === 'raid') { win = Boolean(res && res.win); text = !res ? '레이드 끝!' : res.win ? '토벌 성공!' : res.giveUp ? '후퇴…' : '토벌 실패…'; }
  if (prev.kind === 'fieldBoss') { win = Boolean(res && res.killed); text = res ? `딜 ${res.rank}위!` : '필드 보스 끝!'; }
  if (prev.kind === 'day') text = res && res.count ? `보석 조각 ${res.count}개 획득!` : '사냥 끝!';
  const p = game.place;
  if (win && p && p.boss && !p.dead) {
    const bx = bossNow(p).x;
    p.deadDx = bx - p.bossX;
    p.left = 0; p.dead = true; p.deadT = 0;
    burst(bx, 18, '#ffd447', 26, { speed: 110, up: 140, life: 0.9, size: 2 });
  }
  game.slimes = [];
  // 레이드에서 맞은 체력은 두고 온다 (쓰러졌어도 사냥터로는 걸어서 돌아간다)
  if (prev.kind === 'raid' && p && p.hpBefore) h.hp = Math.max(1, Math.min(game.stats.maxHp, p.hpBefore));
  setState(h, win || prev.kind === 'day' ? 'cheer' : 'idle');
  if (h.state === 'cheer') h.vy = 130;
  addLabel(text, h.x, 38, win ? '#ffd447' : '#ffe9a8', { life: 2.2, size: 1.2 });
  game.seq = { kind: 'return', phase: 'result', t: 0 };
}

function stepReturn(q, h, dt) {
  if (q.phase === 'result') {
    if (h.state === 'cheer' && h.t >= 0.7 && h.y === 0) setState(h, 'idle');
    if (q.t >= 2.0) {
      game.scene = 'travel';
      game.place = null;
      game.allies = [];
      game.panel = dockRect(48);
      setFade(game.panel);
      h.x = game.panel.x1 - Math.round(Math.min(48, game.panel.w * 0.28));
      h.face = -1;
      q.scroll = 0;
      next(q, 'road');
    }
    return;
  }
  if (q.phase === 'road') {
    q.scroll -= ROAD_SPEED * dt;
    h.run = true;
    h.walking = true;
    h.face = -1;
    if (Math.floor(q.t / 0.08) !== q.puff) { q.puff = Math.floor(q.t / 0.08); dustCloud(h.x, -1, 1); }
    if (q.t >= 2.2) game.fade = Math.min(1, (q.t - 2.2) / 0.35);
    if (q.t >= 2.6) { h.run = false; leaveToField(h, '사냥터 도착!'); }
  }
}

/* ── 그리기 ── */

/** 장소 배경 (여관 · 길 · 던전 무대). 위젯 패널과 같은 불투명도로 깔린다 */
function drawPlaceBack(c) {
  const r = game.panel;
  if (!r || game.scene === 'field') return;
  const t = game.time;
  if (game.scene === 'inn') {
    if (game.room === 'room') {
      P.drawInnRoom(c, r, t, { night: isNight() });
      game.signs.push({ text: '2층 객실', x: r.x1 - 44, y: H - r.h + 10, color: '#ffe9a8', px: 9 });
    } else {
      P.drawInnHall(c, r, t);
      game.signs.push({ text: '여관 식당', x: r.x0 + r.w * 0.45, y: H - r.h + 10, color: '#ffe9a8', px: 9 });
    }
    return;
  }
  if (game.scene === 'travel') {
    const q = game.seq || { scroll: 0 };
    const p = game.place;
    const theme = p ? p.theme : { sky: ['#6fb4ff', '#d8f1ff'], ground: '#62d46f' };
    const out = P.drawRoad(c, r, t, {
      scroll: q.scroll || 0,
      sky: isNight() ? ['#151a3a', '#3b3a6b'] : ['#7fc6ff', '#d8f1ff'],
      ground: '#4f8a3f',
      sign: p && q.signX ? { x: q.signX } : null,
      gate: p && q.gateX ? { x: q.gateX, type: p.gate, accent: theme.accent } : null,
    });
    if (out.sign && p) game.signs.push({ text: `→ ${p.name}`, x: out.sign.x, y: 13, color: '#ffffff', px: 8 });
    if (q.kind === 'return') game.signs.push({ text: '← 사냥터', x: r.x0 + r.w * 0.5, y: H - r.h + 9, color: '#ffffff', px: 9 });
    return;
  }
  if (game.scene === 'dungeon') {
    const p = game.place;
    if (!p) return;
    P.drawStage(c, r, t, { ...p.theme, kind: p.boss ? 'boss' : 'day' });
    if (!p.boss) game.signs.push({ text: p.name, x: r.x0 + r.w / 2, y: H - r.h + 9, color: '#ffffff', px: 9 });
  }
}

/** 위젯 설정의 '배경 불투명도' (작업표시줄 위 장소 배경도 같게) */
function placeOpacity() {
  const v = Number(game.state && game.state.settings && game.state.settings.widgetOpacity);
  return Number.isFinite(v) ? clamp(v, 0.2, 1) : 1;
}

let bgLayer = null;
let bgCtx = null;
/** 배경은 따로 한 장에 그린 뒤 불투명도를 한 번만 입혀 얹는다 (겹친 부분이 진해지지 않게) */
function drawPlaceLayer(sx, sy, oy) {
  if (!game.panel || game.scene === 'field') return;
  const op = placeOpacity();
  if (op >= 0.999) { drawPlaceBack(ctx); return; }
  if (!bgLayer) {
    bgLayer = document.createElement('canvas');
    bgCtx = bgLayer.getContext('2d');
  }
  if (bgLayer.width !== canvas.width || bgLayer.height !== canvas.height) {
    bgLayer.width = canvas.width;
    bgLayer.height = canvas.height;
  }
  bgCtx.setTransform(1, 0, 0, 1, 0, 0);
  bgCtx.clearRect(0, 0, bgLayer.width, bgLayer.height);
  bgCtx.setTransform(S, 0, 0, S, sx * S, oy + sy * S);
  bgCtx.imageSmoothingEnabled = false;
  drawPlaceBack(bgCtx);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = op;
  ctx.drawImage(bgLayer, 0, 0);
  ctx.restore();
}

/** 장소의 인물 · 보스 · 체력바 (불투명) */
function drawPlaceActors() {
  const r = game.panel;
  if (!r || game.scene === 'field') return;
  const t = game.time;
  if (game.scene === 'inn' && game.room !== 'room') {
    const n = game.npc;
    if (n) {
      const spr = P.keeperSprite(n.walk && Math.floor(t * 6) % 2, n.face < 0);
      ctx.drawImage(spr, Math.round(n.x) - 7, H - 3 - spr.height + 1);
      if (n.carry) {
        const tray = P.traySprite();
        ctx.drawImage(tray, Math.round(n.x) - 6 + n.face * 6, H - 3 - 13);
        ctx.drawImage(P.soupSprite(), Math.round(n.x) - 5 + n.face * 6, H - 3 - 19);
      }
    }
    return;
  }
  if (game.scene !== 'dungeon' || !game.place || !game.place.boss) return;
  const p = game.place;
  const ft = (Date.now() - p.startAt) / 1000;
  if (!p.dead || p.deadT < 0.8) {
    const pose = bossPose(p, ft);
    // 그림은 오른쪽을 본다: 용사 쪽(왼쪽)을 보게 뒤집는다
    const face = bossFace(game.hero.x, p.bossX + pose.dx);
    const spr = bossSprite(p.boss.color, { crown: p.boss.crown, horns: p.boss.horns, art: p.boss.art, frame: pose.frame === 'hide' ? 'idle' : pose.frame, tick: Math.floor(t * 10), flip: face < 0 });
    const ghost = pose.frame === 'hide' ? 0.15 : 1; // 그림자로 숨은 동안
    const bh = Math.min(36, (r.h - 10));
    const k = bh / 18;
    const wide = Math.round(spr.width * k);
    const size = Math.round(spr.height * k);
    const x = Math.round(p.bossX + pose.dx - wide / 2);
    const y = H - 4 - size + Math.round(2 * k) - pose.dy;
    if (pose.dy > 2) shadow(p.bossX + pose.dx, pose.dy, 22);
    const au = !p.dead && p.boss.aura;
    const ax = p.bossX + pose.dx;
    const ay = y + size / 2 + (p.boss.art ? 0 : 5);
    const aw = p.boss.art ? 46 : 30;
    if (au) bossAura(LIGHT, ax, ay, H - 4, aw, t, au[0], au[1], au[2], false);
    if (p.rage && !p.dead) LIGHT.glow(ax, ay, size * 0.8, '#ff3b3b', 0.2 + 0.3 * ragePulse(t));
    ctx.globalAlpha = p.dead ? Math.max(0, 1 - p.deadT / 0.8) : ghost;
    ctx.drawImage(p.hurt > 0.06 ? silhouette(spr) : spr, x, y, wide, size);
    if (p.rage && !p.dead && p.hurt <= 0.06) {
      ctx.globalAlpha = ghost * (0.12 + 0.33 * ragePulse(t));
      ctx.drawImage(tinted(spr, '#ff2a2a'), x, y, wide, size);
    }
    ctx.globalAlpha = 1;
    if (au) bossAura(LIGHT, ax, ay, H - 4, aw, t, au[0], au[1], au[2], true);
  }
  drawBar(r.x0 + r.w / 2, H - r.h + 3, Math.round(r.w * 0.55), p.left / p.hp, p.rage && ragePulse(t) > 0.6 ? '#ff8a5c' : '#ff4d6d', 2, p.lagHp / p.hp);
  const clock = ft < 0 ? p.T : Math.max(0, p.T - ft);
  game.signs.push({ text: `${p.boss.name} · ${Math.floor(clock / 60)}:${String(Math.floor(clock % 60)).padStart(2, '0')}`, x: r.x0 + r.w / 2, y: H - r.h + 15, color: '#ffffff', px: 8 });
}

function px(x, y, w, h, color, a = 1) {
  if (w <= 0 || h <= 0 || a <= 0) return;
  ctx.globalAlpha = Math.min(1, a);
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
  ctx.globalAlpha = 1;
}

/** 보스 빛 (bossfx.js): 겹칠수록 밝아지는 빛 */
const LIGHT = {
  px,
  glow(x, y, r, color, a) {
    if (a <= 0 || r <= 0) return;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, `${color}00`);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = Math.min(1, a);
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
    ctx.restore();
  },
};

/** 보스 공격의 예고 · 폭발 (용사 · 파티원 앞에). 자리와 순서는 보스마다 다르다 (core/boss-moves.js) */
function drawBossFx() {
  const p = game.place;
  if (game.scene !== 'dungeon' || !p || !p.boss || !p.move || !game.panel) return;
  const t = (Date.now() - p.startAt) / 1000;
  const m = p.move;
  const pose = bossPose(p, t);
  const g = { ...LIGHT, tint: (i) => fxColor(m.def, i) };
  m.def.hits.forEach((hit, i) => {
    const [x0, x1] = hitSpan(hit, m.lo, m.hi, m.heroX);
    bossHit(g, hit[0], hit[5], x0, x1, H - 4, H - game.panel.h + 2, p.bossX + pose.dx - 12, H - 26 - Math.min(20, pose.dy), t - m.sec, hit[1], hit[4], i);
  });
}

function drawPlaceFront() {
  if (game.scene === 'inn' && game.room === 'hall' && game.food) {
    const L = P.hallLayout(game.panel);
    const fy = H - 3 - 11;
    const f = game.food;
    if (f.soup > 0) {
      ctx.drawImage(P.soupSprite(), L.tableX - 9, fy - 6);
      if (Math.floor(game.time * 3) % 2) { ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.fillRect(L.tableX - 6, fy - 10, 1, 2); ctx.fillRect(L.tableX - 3, fy - 11, 1, 2); }
    }
    if (f.meat > 0) {
      const m = P.meatSprite();
      const w = Math.max(1, Math.round(m.width * f.meat));
      ctx.drawImage(m, 0, 0, w, m.height, L.tableX + 1, fy - 6, w, m.height);
    }
  }
}

function drawAllies() {
  if (game.scene !== 'dungeon' || !game.allies.length) return;
  for (const a of game.allies) {
    const bob = Math.floor((game.time + a.phase) * 2.5) % 2;
    let pose = a.swing ? (a.swing > 0.24 ? 'atk0' : a.swing > 0.12 ? 'atk1' : 'atk2') : bob ? 'idle1' : 'idle0';
    if (a.walk) pose = Math.floor((game.time + a.phase) * 14) % 2 ? 'walk0' : 'walk1';
    // 스킬로 움직이는 중 (돌진 · 도약)
    const moving = a.mvLock > 0;
    if (moving) pose = a.fxPose || pose;
    const flip = moving && (a.fxFace || 1) < 0;
    const alpha = 0.95 * (moving ? clamp(a.fxAlpha ?? 1, 0, 1) : 1);
    if (alpha < 0.02) continue;
    const spr = allyHeroSprite(pose, allyGear(a), 1, flip);
    const aura = jobLook(a.job).aura;
    const auraA = alpha * auraFade(moving ? a.mvY || 0 : 0);
    if (aura) drawAura(a.x, 4, aura, game.time + a.phase, auraA, false);
    ctx.globalAlpha = alpha;
    ctx.drawImage(a.hit > 0.06 ? silhouette(spr) : spr, Math.round(a.x) - (flip ? 15 : 16), H - 4 - 24 - Math.round(moving ? a.mvY || 0 : 0));
    ctx.globalAlpha = 1;
    if (aura) drawAura(a.x, 4, aura, game.time + a.phase, auraA, true);
  }
}

/** 붕대: 이마를 두른 흰 띠 + 반창고 (누워 있으면 세로) */
function drawBandage(h, fx, lift) {
  const flip = h.face < 0;
  const ox = Math.round(h.x) - fx;
  const oy = H - 24 - Math.round(h.y) - lift;
  const px = (x) => (flip ? 31 - x : x);
  ctx.fillStyle = '#ffffff';
  if (h.state === 'sleep') {
    for (let y = 12; y <= 17; y++) ctx.fillRect(ox + px(17), oy + y, 1, 1);
    ctx.fillStyle = '#ff6d6d';
    ctx.fillRect(ox + px(17), oy + 14, 1, 1);
    return;
  }
  for (let x = 11; x <= 21; x++) ctx.fillRect(ox + px(x), oy + 12, 1, 1);
  ctx.fillStyle = '#ff6d6d';
  ctx.fillRect(ox + px(18), oy + 12, 1, 1);
  ctx.fillStyle = '#ffe2c4';
  ctx.fillRect(ox + px(19), oy + 16, 2, 1);
}

/** 자는 동안 이불을 덮는다 (다리 쪽) */
function drawBlanket(h) {
  const L = P.roomLayout(game.panel);
  const fy = H - 3;
  ctx.fillStyle = INK;
  ctx.fillRect(L.bedX - 1, fy - 12, 19, 7);
  ctx.fillStyle = '#c0504d';
  ctx.fillRect(L.bedX, fy - 11, 17, 6);
  ctx.fillStyle = '#e0706d';
  ctx.fillRect(L.bedX, fy - 11, 17, 1);
}

function updateGemFx(dt) {
  for (const g of game.gemFx) {
    g.t += dt;
    g.y += g.vy * dt;
    g.vy -= 40 * dt;
  }
  game.gemFx = game.gemFx.filter((g) => g.t < 1.1);
  const h = game.hero;
  if (h && h.buff > 0) {
    h.buff -= dt;
    if (Math.random() < dt * 10) sparkle(h.x, 4, '#ffd447', 1);
  }
}

/* ───────────── 루프 ───────────── */

let last = performance.now();
function loop(now) {
  let dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (game.state) {
    // 순간 멈춤: 멈춘 만큼 이 프레임의 시간에서 뺀다 (화면은 계속 그린다)
    if (game.stopT > 0) {
      const u = Math.min(dt, game.stopT);
      game.stopT -= u;
      dt -= u;
    }
    game.time += dt;
    updateHero(dt);
    autoLogic(dt);
    updateSlimes(dt);
    stageBossLogic(dt);
    updateMobShots(dt);
    updateHazards(dt);
    updateFxAll(dt);
    if (game.scene === 'field') {
      updateCoins(dt);
      updateChests(dt);
    }
    updateGemFx(dt);
    updateFx(dt);
    activityLogic(dt);
    dropStep();
    spawnLogic(dt);
    reportLogic(dt);
    chatterLogic(dt);
    reportHp(now);
    render();
  }
  requestAnimationFrame(loop);
}

async function main() {
  game.api = await resolveApi();
  const init = await game.api.init();
  resize();
  window.addEventListener('resize', resize);
  if (window.ResizeObserver && canvas.parentElement) new ResizeObserver(() => resize()).observe(canvas.parentElement);
  game.api.onLayout && game.api.onLayout(() => setTimeout(resize, 30));
  applyState(init.state);
  game.hero = makeHero();
  game.nextKing = game.kingEvery;
  game.api.onState(applyState);
  game.api.onEvents(onEvents);
  // Windows: 위젯 창 던전 탭의 터치 · 필살기 피해와 연습 전투
  if (game.api.onFight) {
    game.api.onFight((f) => {
      if (!f || !f.key) { game.fight = null; return; }
      const prev = game.fight && game.fight.key === f.key ? game.fight : null;
      game.fight = { key: String(f.key), extra: Number(f.extra) || 0, ended: Boolean(f.ended), practice: f.practice || (prev && prev.practice) || null };
    });
  }
  // 포인터 이벤트: 마우스(Windows)와 터치(모바일) 모두
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerdown', onDown);
  document.addEventListener('mouseleave', () => { game.hover = null; setIgnore(true); });
  window.addEventListener('beforeunload', flushReport);
  try { await document.fonts.load('12px Galmuri11'); } catch { /* 글꼴 없으면 기본 글꼴 */ }
  say('오늘도 모험을 떠나 볼까요?', 4);
  game.debug = {
    spawnSlime, spawnChest, hitHero, startInn, checkActivity, spawnBoss, flushReport, dims: () => ({ W, H, S }),
    /** 보스 스킬 바로 쓰기 */
    bossSkill: () => { if (game.boss) game.boss.skillT = 0; },
    /** 직업 하나의 자동 시전 스킬을 바로 쓴다 (점검용) */
    castJob: (job, over = null) => {
      const a0 = autoSkillOf(job);
      const a = a0 && over ? { ...a0, ...over } : a0;
      const near = a ? targetsNear(game.hero.x, a.reach) : [];
      if (!near.length) return false;
      castAuto(a, near);
      return true;
    },
    /** 지금 단계 몬스터 i 번째를 x 자리에 바로 (점검용) */
    spawnMon: (i, x) => {
      const m = stageMob(game.stage.monsters[i], { x, face: Math.sign(game.hero.x - x) || 1 });
      m.entered = true;
      game.slimes.push(m);
      return m;
    },
  };
  window.__calendarRpgBattle = game; // 디버그·테스트용
  requestAnimationFrame((t) => { last = t; loop(t); });
}

main().catch((err) => console.error('[battle]', err));

export { GEAR_COLORS };
