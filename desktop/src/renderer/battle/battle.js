// 작업표시줄 전투: 용사가 작업표시줄 위를 걸으며 슬라임과 싸운다.
// 피격 시 뒤로 튕겨 나가고(넉백) 머리 위로 데미지 숫자가 떠오른다. 임무 보상은 하늘에서 상자로 떨어진다.
import { resolveApi } from '../shared/api.js';
import { heroStats } from '../../core/progression.js';
import { BATTLE, GEMS } from '../../core/constants.js';
import { dayKey } from '../../core/dates.js';
import {
  composeHero, SLIME_FRAMES, SLIME_COLORS, CROWN, CROWN_PALETTE, CHEST_CLOSED, CHEST_OPEN,
  CHEST_PALETTE, CHEST_GOLD_PALETTE, COIN_FRAMES, COIN_PALETTE, FONT_3X5, INK, ITEM_ICONS,
  itemIconPalette, GEAR_COLORS, MONSTER_COLORS, GEM_ROWS, gemPalette, WEAPON_ICONS,
} from '../../shared/sprites.js';
import {
  spriteCanvas, silhouette, gearSig, bossSprite, heroSprite as allyHeroSprite, gearFrom,
} from '../shared/sprite-canvas.js';
import * as P from './places.js';
import * as A from './activity.js';
import { setSoundEnabled, sfx } from '../shared/sfx.js';
import { BOSS_MOVE, bossMoveAt } from '../../core/boss-moves.js';

const canvasEl = document.getElementById('stage');
// 도트 1칸 = CSS 몇 px (기본 3, 모바일처럼 좁은 곳은 <canvas data-scale="2">)
const CSS_PX = Number(canvasEl && canvasEl.dataset.scale) || 3;
const GRAVITY = 560; // 도트/초²
const HERO_SPEED = 30;
const RARITY_COLOR = { common: '#d6dae2', rare: '#4aa8ff', epic: '#c07bff', legendary: '#ffb52e' };

const canvas = canvasEl;
const ctx = canvas.getContext('2d');
let S = 3; // 기기 픽셀 / 도트
let W = 400; // 도트 단위 폭
let H = 50;
let dpr = 1;

const rand = (a, b) => a + Math.random() * (b - a);
const randi = (a, b) => Math.floor(rand(a, b + 1));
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
  pending: { kills: 0, kings: 0, coins: 0, faints: 0, dgKills: 0 },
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
};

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

function slimeSprite(color, frame, flip, white = false) {
  const spr = spriteCanvas(SLIME_FRAMES[frame], slimePal(color), { flip, key: `sl:${color}:${frame}` });
  if (!white) return spr;
  const wk = `sl:${color}:${frame}:${flip}:w`;
  if (!slimeSprite.white) slimeSprite.white = new Map();
  if (!slimeSprite.white.has(wk)) slimeSprite.white.set(wk, silhouette(spr));
  return slimeSprite.white.get(wk);
}

const crownSprite = () => spriteCanvas(CROWN, CROWN_PALETTE, { key: 'crown' });
const chestSprite = (open, gold) => spriteCanvas(open ? CHEST_OPEN : CHEST_CLOSED, gold ? CHEST_GOLD_PALETTE : CHEST_PALETTE, { key: `chest:${open}:${gold}` });
const coinSprite = (f) => spriteCanvas(COIN_FRAMES[f], COIN_PALETTE, { key: `coin:${f}` });
const itemSprite = (item) => {
  const wt = item.slot === 'weapon' && item.weaponType && item.weaponType !== 'sword' ? item.weaponType : '';
  return spriteCanvas(wt ? WEAPON_ICONS[wt] : ITEM_ICONS[item.slot], itemIconPalette(item.rarity), { key: `bi:${item.slot}:${wt}:${item.rarity}` });
};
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
  return c;
}

/* ───────────── 생성 ───────────── */

function makeHero() {
  return {
    x: Math.round(W * 0.5), y: 0, vx: 0, vy: 0, face: -1, state: 'idle', t: 0, anim: 0,
    hp: game.stats.maxHp, invuln: 0, atkCd: 0, lastHit: -99, wanderX: null, wanderT: 2,
    hitDone: false, walking: false, chest: null, hitFlash: 0,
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

function spawnSlime({ forceKing = false } = {}) {
  const L = game.stats.level;
  let color = 'green';
  let kind = 'normal';
  const [bx0, bx1] = bounds();
  if (game.scene === 'dungeon' && game.place && game.place.monster) {
    color = game.place.monster;
  } else if (forceKing) {
    kind = 'king';
    color = L < 5 ? 'green' : L < 10 ? 'blue' : L < 15 ? 'red' : 'purple';
  } else {
    const r = Math.random();
    if (r < 0.04) { kind = 'metal'; color = 'metal'; } else if (r < 0.08) { kind = 'gold'; color = 'gold'; } else {
      const pool = ['green', 'green'];
      if (L >= 3) pool.push('blue', 'blue');
      if (L >= 6) pool.push('red', 'red');
      if (L >= 10) pool.push('purple');
      color = pool[randi(0, pool.length - 1)];
    }
  }
  const t = SLIME_TYPES[color] || SLIME_TYPES.green;
  const size = kind === 'king' ? 2 : 1;
  let hp = Math.round((16 + 8 * L) * t.hp * (kind === 'king' ? 6 : 1));
  if (kind === 'metal') hp = 4 + Math.floor(L / 3);
  const fromLeft = game.scene === 'dungeon' ? false : Math.random() < 0.5;
  game.slimes.push({
    x: fromLeft ? bx0 - 20 * size : bx1 + 20 * size, y: 0, vx: 0, vy: 0, face: fromLeft ? 1 : -1,
    color, kind, size, hp, maxHp: hp,
    atk: (3 + 1.4 * L) * t.atk * (kind === 'king' ? 1.6 : 1),
    def: L * 0.4,
    hopT: rand(0.2, 0.8), onGround: true, squash: 0, stretch: 0, flash: 0, lastHurt: -99,
    entered: false, dead: false, deadT: 0, t: 0,
  });
  if (kind === 'king') {
    game.shake = Math.max(game.shake, 2);
    addText('KING!', fromLeft ? 30 : W - 30, 26, '#ffd447', 2);
  }
}

function addText(text, x, y, color, scale = 1, { vy = 22, life = 1.0, delay = 0 } = {}) {
  game.texts.push({ text: String(text), x, y, color, scale, vy, life, t: -delay });
  if (game.texts.length > 50) game.texts.shift();
}

function addLabel(text, x, y, color, { life = 2.2, vy = 6, size = 1, delay = 0 } = {}) {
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

function heroStrike() {
  const h = game.hero;
  const reach = 22;
  let hit = false;
  for (const s of game.slimes) {
    if (s.dead) continue;
    const dx = (s.x - h.x) * h.face;
    if (dx > -6 && dx < reach + s.size * 8 && Math.abs(s.y - h.y) < 14 * s.size) {
      damageSlime(s, rollHeroDamage(), h.face);
      hit = true;
    }
  }
  if (hit) sfx('hit');
}

function damageSlime(s, { amount, crit }, dir) {
  const dmg = s.kind === 'metal' ? (crit ? 2 : 1) : Math.max(1, Math.round(amount - s.def * 0.5));
  s.hp -= dmg;
  s.flash = 0.12;
  s.lastHurt = game.time;
  s.vx = dir * (s.kind === 'king' ? 40 : 95);
  s.vy = s.kind === 'king' ? 55 : 105;
  s.onGround = false;
  const top = s.y + 12 * s.size;
  addText(crit ? `${dmg}!` : `${dmg}`, s.x + rand(-3, 3), top + 2, crit ? '#ffd447' : '#ffffff', crit ? 2 : 1);
  if (crit) {
    game.shake = Math.max(game.shake, 3);
    burst(s.x, s.y + 6 * s.size, '#ffffff', 6, { speed: 60, up: 60, life: 0.35 });
  }
  if (s.hp <= 0) killSlime(s);
}

function killSlime(s) {
  s.dead = true;
  s.deadT = 0;
  const pal = slimePal(s.color);
  burst(s.x, s.y + 5 * s.size, pal.g, 10 * s.size, { speed: 70 * s.size, up: 110, life: 0.7, size: s.size });
  burst(s.x, s.y + 5 * s.size, pal.l, 5 * s.size, { speed: 60, up: 90, life: 0.5 });
  if (game.scene === 'dungeon' && game.place) {
    // 던전에서는 동전 대신 반짝임. 보석은 정해진 때(정산과 같은 계산)에 따로 나온다
    sparkle(s.x, s.y + 6, '#ffffff', 4);
    game.kills += 1;
    game.pending.kills += 1;
    if (!game.place.boss) game.pending.dgKills += 1;
    return;
  }
  const coins = s.kind === 'king' ? randi(10, 14) : s.kind === 'metal' ? randi(5, 8) : s.kind === 'gold' ? randi(4, 6) : randi(1, 2);
  for (let i = 0; i < coins; i++) {
    game.coins.push({ x: s.x, y: s.y + 6, vx: rand(-45, 45), vy: rand(90, 150), t: 0, magnet: false, value: 1, f: randi(0, 1) });
  }
  game.kills += 1;
  game.pending.kills += 1;
  if (s.kind === 'king') {
    game.pending.kings += 1;
    game.shake = Math.max(game.shake, 5);
    addText('KING DOWN!', s.x, s.y + 30, '#ffd447', 2, { life: 1.6 });
  }
}

function hitHero(s) {
  const h = game.hero;
  const st = game.stats;
  const raw = s.atk * rand(0.8, 1.2);
  const dmg = Math.max(1, Math.round((raw * 100) / (100 + st.def * 4)));
  h.hp -= dmg;
  h.lastHit = game.time;
  h.invuln = 1.0;
  h.hitFlash = 0.1;
  const dir = Math.sign(h.x - s.x) || -s.face || 1;
  // 넉백: 맞은 반대 방향으로 튕겨 나간다
  h.vx = dir * (s.kind === 'king' ? 170 : 125);
  h.vy = s.kind === 'king' ? 150 : 120;
  h.face = -dir;
  s.vx = -dir * 45;
  s.vy = 60;
  s.onGround = false;
  setState(h, 'hurt');
  addText(`${dmg}`, h.x + rand(-2, 2), h.y + 24, '#ff4d6d', s.kind === 'king' ? 2 : 1);
  game.shake = Math.max(game.shake, s.kind === 'king' ? 4 : 2);
  dust(h.x, 5);
  sfx('hurt');
  if (h.hp <= 0) {
    h.hp = 0;
    setState(h, 'faint');
    h.vx = dir * 60;
    game.pending.faints += 1;
    addLabel('쓰러졌다…', h.x, 26, '#ff8fa3', { life: 2.2 });
  }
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

  // 쓰러지면 잠시 뒤 여관으로
  if (h.state === 'faint' && !game.seq) { if (h.t > 2.2) startInn(); return; }
  if (game.seq) { stepSeq(dt); return; }
  if (game.scene === 'dungeon' && game.place && game.place.boss) { bossStep(dt); return; }
  if (h.state === 'hurt') { if (h.t > 0.4 && h.y === 0) setState(h, 'idle'); return; }
  if (h.state === 'attack') {
    if (!h.hitDone && h.t >= 0.12) { h.hitDone = true; heroStrike(); }
    if (h.t >= 0.36) setState(h, 'idle');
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
    if (target) {
      const dx = target.x - h.x;
      const reach = 14 + target.size * 6;
      h.face = dx >= 0 ? 1 : -1;
      if (Math.abs(dx) <= reach) {
        if (h.atkCd <= 0 && h.y === 0) {
          setState(h, 'attack');
          h.hitDone = false;
          h.atkCd = 0.75;
          return;
        }
      } else {
        tx = target.x - Math.sign(dx) * (reach - 4);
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
    h.x = clamp(h.x + dir * HERO_SPEED * dt, bx0, bx1);
    h.walking = true;
  }
}

function updateSlimes(dt) {
  const h = game.hero;
  const [bx0, bx1] = bounds();
  for (const s of game.slimes) {
    s.t += dt;
    s.flash = Math.max(0, s.flash - dt);
    if (s.dead) { s.deadT += dt; continue; }
    s.vy -= GRAVITY * dt;
    s.y += s.vy * dt;
    s.x += s.vx * dt;
    if (s.y <= 0) {
      if (!s.onGround) {
        s.onGround = true;
        s.squash = 0.12;
        if (s.kind === 'king') { game.shake = Math.max(game.shake, 2); dust(s.x, 6); }
      }
      s.y = 0;
      s.vy = 0;
      s.vx *= Math.exp(-12 * dt);
    } else {
      s.onGround = false;
    }
    s.squash = Math.max(0, s.squash - dt);
    s.stretch = Math.max(0, s.stretch - dt);
    if (s.entered) s.x = clamp(s.x, bx0 - 2, bx1 + 2);
    else if (s.x > bx0 && s.x < bx1) s.entered = true;

    s.hopT -= dt;
    if (s.onGround && s.hopT <= 0 && game.time - s.lastHurt > 0.35) {
      let dir = Math.sign(h.x - s.x) || 1;
      if (!s.entered) dir = s.x < bx0 ? 1 : -1;
      else if (s.kind === 'metal') dir = -dir; // 메탈은 도망
      else if (h.state === 'faint') dir = Math.random() < 0.5 ? -1 : 1; // 기절하면 신나서 통통
      s.face = dir;
      const king = s.kind === 'king';
      s.vx = dir * rand(28, 46) * (king ? 0.75 : 1);
      s.vy = rand(95, 130) * (king ? 0.9 : 1);
      s.onGround = false;
      s.stretch = 0.15;
      s.hopT = king ? rand(1.6, 2.4) : rand(0.8, 1.5);
    }

    if (game.scene === 'field' && !game.seq && h.state !== 'faint' && h.invuln <= 0 && s.entered
      && Math.abs(s.x - h.x) < 5 + s.size * 6 && Math.abs(s.y - h.y) < 9 * s.size) {
      hitHero(s);
    }
  }
  game.slimes = game.slimes.filter((s) => !(s.dead && s.deadT > 0.25));
}

function capLeft() {
  const used = (game.state.daily && game.state.daily.day === todayKey() ? game.state.daily.coins : 0) + game.pending.coins;
  return BATTLE.coinDailyCap - used;
}

function updateCoins(dt) {
  const h = game.hero;
  for (const c of game.coins) {
    c.t += dt;
    const dx = h.x - c.x;
    const dy = h.y + 10 - c.y;
    if (c.t > 0.7 && (Math.abs(dx) < 40 || c.t > 4)) c.magnet = true;
    if (c.magnet) {
      const d = Math.hypot(dx, dy) || 1;
      const sp = 120 + c.t * 50;
      c.x += (dx / d) * sp * dt;
      c.y += (dy / d) * sp * dt;
      if (d < 5) {
        c.done = true;
        if (capLeft() > 0) {
          game.pending.coins += c.value;
          addText(`+${c.value}G`, h.x + rand(-4, 4), h.y + 22, '#ffd447', 1, { vy: 18, life: 0.8 });
        }
        sfx('coin');
      }
    } else {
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
    addText('LEGENDARY!', c.x, 36, '#ffb52e', 2, { life: 2.2, vy: 4 });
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
  const rate = BATTLE.spawnRates[game.state.settings.spawnRate] || BATTLE.spawnRates.normal;
  game.spawnT -= dt;
  if (game.spawnT > 0 || game.hero.state === 'faint' || game.seq) return;
  if (game.scene === 'dungeon') {
    if (game.place && !game.place.boss && game.slimes.filter((s) => !s.dead).length < 2) spawnSlime();
    game.spawnT = rand(1.2, 2.2);
    return;
  }
  if (game.scene !== 'field') return;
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

function reportLogic(dt) {
  game.reportT -= dt;
  if (game.reportT > 0) return;
  // 던전에서는 던전 탭의 처치 기록이 바로 따라오도록 자주
  game.reportT = game.scene === 'dungeon' ? 1 : 5;
  flushReport();
}

function flushReport() {
  const p = game.pending;
  if (!p.kills && !p.kings && !p.coins && !p.faints && !p.dgKills) return;
  game.api.battleReport({ ...p });
  game.pending = { kills: 0, kings: 0, coins: 0, faints: 0, dgKills: 0 };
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
    case 'attack': return h.t < 0.12 ? 'atk0' : h.t < 0.24 ? 'atk1' : 'atk2';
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

function shadow(x, y, w) {
  const a = clamp(0.28 - y * 0.006, 0.06, 0.28);
  ctx.fillStyle = `rgba(0,0,0,${a.toFixed(3)})`;
  const ww = Math.max(2, Math.round(w * (1 - Math.min(0.5, y / 60))));
  ctx.fillRect(Math.round(x - ww / 2), H - 1, ww, 1);
}

function drawBar(x, y, w, ratio, color, h = 1) {
  ctx.fillStyle = INK;
  ctx.fillRect(Math.round(x - w / 2) - 1, y - 1, w + 2, h + 2);
  ctx.fillStyle = '#3a2340';
  ctx.fillRect(Math.round(x - w / 2), y, w, h);
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x - w / 2), y, Math.max(0, Math.round(w * ratio)), h);
}

function render() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const sx = game.shake > 0.3 ? Math.round(rand(-1, 1) * Math.min(2, game.shake / 2)) : 0;
  const sy = game.shake > 0.3 ? Math.round(rand(-1, 1) * Math.min(1, game.shake / 3)) : 0;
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
  if (h.state !== 'sleep' && !h.sit) shadow(h.x, h.y, h.state === 'faint' ? 14 : 10);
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
      ctx.drawImage(itemSprite(c.item), Math.round(c.x) - 6, iy);
    }
    ctx.globalAlpha = 1;
  }

  // 동전
  for (const c of inField ? game.coins : []) {
    const spr = coinSprite(Math.floor((c.t + c.f) * 8) % 2);
    ctx.drawImage(spr, Math.round(c.x) - 2, H - 5 - Math.round(c.y));
  }

  // 슬라임
  for (const s of game.slimes) {
    let frame = 'idle';
    if (s.flash > 0) frame = 'hurt';
    else if (s.squash > 0) frame = 'squash';
    else if (!s.onGround || s.stretch > 0) frame = 'stretch';
    const flip = s.face < 0;
    const spr = slimeSprite(s.color, frame, flip, s.flash > 0.06);
    const w = spr.width * s.size;
    const hh = spr.height * s.size;
    if (s.dead) {
      ctx.globalAlpha = Math.max(0, 1 - s.deadT / 0.25);
    }
    ctx.drawImage(spr, Math.round(s.x - w / 2), H - hh - Math.round(s.y), w, hh);
    if (s.kind === 'king') {
      const cr = crownSprite();
      const topOff = frame === 'squash' ? 8 : frame === 'stretch' ? 0 : 4;
      ctx.drawImage(cr, Math.round(s.x - cr.width / 2), H - hh - Math.round(s.y) + topOff - 2);
    }
    ctx.globalAlpha = 1;
    if (!s.dead && game.time - s.lastHurt < 4 && s.hp < s.maxHp) {
      drawBar(s.x, H - hh - Math.round(s.y) - 3, 10 * s.size, s.hp / s.maxHp, '#ff6d6d');
    }
  }

  // 함께 싸우는 파티원 (보스전)
  drawAllies();

  // 용사
  const blinkHide = h.invuln > 0 && h.state !== 'hurt' && Math.floor(h.invuln * 14) % 2 === 0;
  const lift = h.state === 'sleep' ? 9 : h.sit ? 4 : 0;
  if (!blinkHide && !h.hidden) {
    const pose = heroPose(h);
    const spr = heroSprite(pose, h.face < 0, h.hitFlash > 0);
    const fx = h.face < 0 ? 15 : 16;
    ctx.drawImage(spr, Math.round(h.x) - fx, H - 24 - Math.round(h.y) - lift);
    if (game.bandage) drawBandage(h, fx, lift);
  }
  if (h.state === 'sleep') drawBlanket(h);
  if (h.state !== 'faint' && h.state !== 'sleep' && !h.hidden) {
    // 용사 체력바는 항상 머리 위에 표시
    const ratio = h.hp / game.stats.maxHp;
    drawBar(h.x, H - 27 - Math.round(h.y) - lift, 16, ratio, ratio > 0.5 ? '#6fdc8c' : ratio > 0.25 ? '#ffd447' : '#ff4d6d');
  }
  drawPlaceFront();
  drawBossFx();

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
    const pop = t.t < 0.08 ? 1 : 0;
    const spr = textSprite(t.text, t.color, t.scale);
    ctx.globalAlpha = Math.max(0, a);
    const tx = clamp(Math.round(t.x - spr.width / 2), 1, W - spr.width - 1);
    const ty = Math.max(1, H - Math.round(t.y) - spr.height - pop);
    ctx.drawImage(spr, tx, ty);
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
    drawBubble(text, dx, dy, k);
  }
  for (const sg of game.signs) {
    const [dx, dy] = toDev(sg.x, sg.y);
    drawKoText(sg.text, dx, dy, sg.color || '#2a1c12', Math.round((sg.px || 9) * k), 1, sg.stroke);
  }
  if (game.flash > 0) {
    ctx.globalAlpha = Math.min(0.5, game.flash);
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

function drawBubble(text, x, y, k) {
  const px = 12 * k;
  ctx.font = `${px}px Galmuri11, sans-serif`;
  const tw = Math.ceil(ctx.measureText(text).width);
  const pad = 6 * k;
  const bw = tw + pad * 2;
  const bh = px + pad * 1.4;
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
  ctx.fillStyle = '#2a2633';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, bx + pad, by + bh / 2 + k);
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
  game.gear = game.stats.gear;
  const key = gearSig(game.gear);
  if (key !== game.gearKey) game.gearKey = key;
  if (game.hero) game.hero.hp = Math.min(game.hero.hp, game.stats.maxHp);
  setSoundEnabled(s.settings.sound);
  if (!s.settings.battleInteractive) setIgnore(true);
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
      if (ev.source === 'perfect') say('퍼펙트 데이! 보너스 상자다!', 4);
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
    } else if (ev.type === 'replaced') {
      game.hero = makeHero();
      game.slimes = [];
      game.chests = [];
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
  for (const s of game.slimes) if (!s.dead) burst(s.x, s.y + 5, slimePal(s.color).g, 4, { speed: 40, up: 50, life: 0.4 });
  game.slimes = [];
  game.coins = [];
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
    p.bossX = game.panel.x1 - 24;
    p.spot = p.bossX - 30;
    p.lastSec = -1;
    p.moveSec = -1;
    p.move = null;
    p.left = p.hp;
    p.dead = false;
    p.hurt = 0;
    // 이미 싸우는 중(늦게 들어옴)이면 보스 앞에서, 아니면 무대 왼쪽에서 달려간다
    const late = (Date.now() - p.startAt) / 1000 >= (p.fromSec || 0) - 0.3;
    h.x = late ? p.spot : game.panel.x0 + 14;
    game.allies = (p.allies || []).map((m, i) => {
      const tx = p.spot - 14 - i * 12;
      return { ...m, x: late ? tx : game.panel.x0 + 8, tx, delay: late ? 0 : 0.15 + i * 0.2, phase: rand(0, 2), atkT: rand(0, 1), swing: 0, hit: 0, walk: false };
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
  const bx = p.bossX;
  if (!p.dead && p.left <= 0) {
    p.dead = true;
    p.deadT = 0;
    p.move = null;
    burst(bx, 18, '#ffd447', 26, { speed: 110, up: 140, life: 0.9, size: 2 });
    burst(bx, 18, '#ffffff', 14, { speed: 80, up: 120, life: 0.7 });
    game.shake = Math.max(game.shake, 6);
    addText('BOSS DOWN!', bx, 40, '#ffd447', 2, { life: 2 });
  }
  if (p.dead) p.deadT += dt;
  const sec = Math.floor(tt);
  if (sec !== p.lastSec && t >= 0 && t < p.T && !p.dead) {
    p.lastSec = sec;
    const hits = p.series.map((arr, i) => ({ i, d: arr[sec] || 0 })).filter((x) => x.d > 0).sort((a, b) => b.d - a.d).slice(0, 2);
    hits.forEach((x, k) => addText(Math.round(x.d).toLocaleString('en-US'), bx + rand(-8, 8), 34 + k * 7, x.i === 0 ? '#ffffff' : '#c9c3dd', 1, { life: 0.9, delay: k * 0.15 }));
  }
  bossMoves(p, t);
  // 용사
  if (h.state === 'attack') {
    if (!h.hitDone && h.t >= 0.12) {
      h.hitDone = true;
      if (!p.dead) { p.hurt = 0.12; burst(bx - 12, 14, '#ffffff', 4, { speed: 40, up: 50, life: 0.3 }); sfx('hit'); }
    }
    if (h.t >= 0.36) setState(h, 'idle');
  } else if (h.state === 'cheer') {
    if (h.t >= 0.7 && h.y === 0) setState(h, 'idle');
  } else if (!p.dead && t < from) {
    // 0초에 맞춰 보스 앞으로 달려간다
    const d = Math.abs(p.spot - h.x);
    h.run = d > 1;
    if (walkTo(h, p.spot, Math.max(RUN_SPEED, d / Math.max(0.15, from - t - 0.2)), dt)) { h.run = false; h.face = 1; }
  } else if (!p.dead) {
    h.run = false;
    if (walkTo(h, p.spot, HERO_SPEED, dt)) {
      h.face = 1;
      h.atkCd = Math.max(0, h.atkCd - dt);
      if (h.atkCd <= 0) { setState(h, 'attack'); h.hitDone = false; h.atkCd = 0.8; }
    }
  } else if (p.dead && h.state === 'idle' && h.y === 0 && Math.random() < dt) {
    setState(h, 'cheer');
    h.vy = 100;
  }
  // 파티원: 뒤따라 들어와 자리를 잡고 함께 때린다
  for (const a of game.allies) {
    a.hit = Math.max(0, (a.hit || 0) - dt);
    a.swing = Math.max(0, a.swing - dt);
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
    if (!p.dead && t >= from && a.atkT > 0.9 + (a.phase % 0.6)) { a.atkT = 0; a.swing = 0.36; }
  }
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
  const spec = m.kind === 'skill' ? BOSS_MOVE.skill : BOSS_MOVE.attack;
  if (m.def && (m.def.fx === 'slam' || m.def.fx === 'dash') && !m.landed && mt >= 1.0) {
    m.landed = true;
    const x = p.bossX + bossPose(p, t).dx;
    game.shake = Math.max(game.shake, 5);
    for (const dir of [-1, 1]) dustCloud(x + dir * 6, -dir, 3);
  }
  if (!m.hitDone && mt >= spec.hit) {
    m.hitDone = true;
    partyHit(m, spec.pct);
  }
  if (mt >= spec.dur) p.move = null;
}

function startMove(p, m, sec) {
  const def = m.kind === 'skill' && p.boss.skills ? p.boss.skills[m.idx] : null;
  if (m.kind === 'skill' && !def) return;
  p.move = { kind: m.kind, idx: m.idx, sec, def, hitDone: false, landed: false };
  if (def) addLabel(`「${def.name}」`, p.bossX - 6, 46, def.color === 'rainbow' ? '#ffffff' : def.color, { life: 1.8 });
}

/** 보스 공격이 닿는다: 용사 체력이 조금 깎이고(최대의 30% 아래로는 막아 냄) 파티원도 번쩍 */
function partyHit(m, pct) {
  const h = game.hero;
  const color = m.def ? fxColor(m.def) : '#ffffff';
  const skill = m.kind === 'skill';
  game.shake = Math.max(game.shake, skill ? 4 : 2);
  burst(h.x, 10, color, skill ? 8 : 4, { speed: 50, up: 60, life: 0.4 });
  const max = game.stats.maxHp;
  const dmg = Math.max(1, Math.round(max * pct));
  if (h.hp - dmg < max * BOSS_MOVE.floor) addText('GUARD', h.x, h.y + 28, '#9fd8ff', 1, { life: 0.8 });
  else {
    h.hp -= dmg;
    h.lastHit = game.time;
    addText(`-${dmg}`, h.x, h.y + 28, '#ff6d6d', 1, { life: 0.9 });
  }
  h.hitFlash = 0.12;
  if (h.state !== 'attack') h.x -= 2;
  for (const a of game.allies) {
    a.hit = 0.15;
    if (skill) burst(a.x, 10, color, 4, { speed: 40, up: 50, life: 0.35 });
  }
  sfx(skill ? 'hurt' : 'hit');
}

const RAINBOW = ['#ff4d6d', '#ff9f43', '#ffd447', '#6fdc8c', '#4aa8ff', '#c07bff'];
function fxColor(def, i = 0) {
  return def.color === 'rainbow' ? RAINBOW[(i + Math.floor(game.time * 12)) % RAINBOW.length] : def.color;
}

/** 보스 그림의 위치 · 모양: 공격은 움츠렸다 앞으로 들이받고, 스킬은 기를 모은다 (내려찍기 · 돌진은 몸이 움직인다) */
function bossPose(p, t) {
  const m = p.move;
  let frame = p.hurt > 0 ? 'hurt' : Math.floor(game.time * 2) % 2 ? 'squash' : 'idle';
  if (!m) return { dx: 0, dy: 0, frame };
  const mt = t - m.sec;
  if (m.kind === 'attack') {
    if (mt < 0.25) return { dx: 2, dy: 0, frame: 'squash' };
    if (mt < 0.45) return { dx: Math.round(-14 * ((mt - 0.25) / 0.2)), dy: 0, frame: 'stretch' };
    return { dx: Math.round(-14 * Math.max(0, 1 - (mt - 0.45) / 0.35)), dy: 0, frame: 'idle' };
  }
  const fx = m.def.fx;
  if (fx === 'slam') {
    if (mt < 0.5) return { dx: 0, dy: 0, frame: 'squash' };
    if (mt < 1.0) {
      const u = (mt - 0.5) / 0.5;
      return { dx: -Math.round(u * 10), dy: Math.round(Math.sin(u * Math.PI) * 24), frame: 'stretch' };
    }
    if (mt < 1.2) return { dx: -10, dy: 0, frame: 'squash' };
    return { dx: -Math.round(10 * Math.max(0, 1 - (mt - 1.2) / 0.6)), dy: 0, frame: 'idle' };
  }
  if (fx === 'dash') {
    const reach = Math.max(0, p.bossX - (game.hero.x + 18));
    if (mt < 0.7) return { dx: 0, dy: 0, frame: 'squash' };
    if (mt < 0.95) return { dx: -Math.round(reach * ((mt - 0.7) / 0.25)), dy: 0, frame: 'stretch' };
    if (mt < 1.15) return { dx: -Math.round(reach), dy: 0, frame: 'squash' };
    return { dx: -Math.round(reach * Math.max(0, 1 - (mt - 1.15) / 0.55)), dy: 0, frame: 'idle' };
  }
  if (mt < BOSS_MOVE.skill.cast) frame = Math.floor(mt * 10) % 2 ? 'squash' : 'idle';
  return { dx: 0, dy: 0, frame };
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
  if (prev.kind === 'day') text = res && res.count ? `보석 ${res.count}개 획득!` : '사냥 끝!';
  const p = game.place;
  if (win && p && p.boss && !p.dead) { p.left = 0; p.dead = true; p.deadT = 0; burst(p.bossX, 18, '#ffd447', 26, { speed: 110, up: 140, life: 0.9, size: 2 }); }
  game.slimes = [];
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
    const spr = bossSprite(p.boss.color, { crown: p.boss.crown, horns: p.boss.horns, frame: pose.frame, tick: Math.floor(t * 10) });
    const bh = Math.min(36, (r.h - 10));
    const k = bh / 18;
    const size = Math.round(18 * k);
    const x = Math.round(p.bossX + pose.dx - 9 * k);
    const y = H - 4 - size + Math.round(2 * k) - pose.dy;
    if (pose.dy > 2) shadow(p.bossX + pose.dx, pose.dy, 22);
    ctx.globalAlpha = p.dead ? Math.max(0, 1 - p.deadT / 0.8) : 1;
    ctx.drawImage(p.hurt > 0.06 ? silhouette(spr) : spr, x, y, size, size);
    ctx.globalAlpha = 1;
  }
  drawBar(r.x0 + r.w / 2, H - r.h + 3, Math.round(r.w * 0.55), p.left / p.hp, '#ff4d6d', 2);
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

function softGlow(x, y, r, color, a) {
  if (a <= 0) return;
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.globalAlpha = Math.min(1, a);
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
  ctx.globalAlpha = 1;
}

/** 땅을 타고 왼쪽으로 밀려가는 충격파 (u = 0~1) */
function shockFront(bx, gy, lo, u, c) {
  if (u <= 0 || u >= 1) return;
  const front = bx - 8 - (bx - 8 - (lo - 10)) * u;
  const a = 1 - u * 0.7;
  for (let j = 0; j < 10; j++) px(front + Math.round(j * j * 0.05), gy - 1 - j, 2, 1, c, a * (1 - j / 12));
  px(front, gy - 1, bx - 8 - front, 1, c, a * 0.5);
}

function rainDrop(shape, x, y, c) {
  switch (shape) {
    case 'snow': px(x, y, 1, 1, '#ffffff'); px(x - 1, y + 1, 3, 1, c, 0.7); px(x, y + 2, 1, 1, '#ffffff', 0.8); break;
    case 'blade': px(x, y - 5, 1, 5, '#eef3fa'); px(x - 1, y - 6, 3, 1, '#8a5a33'); px(x, y - 7, 1, 1, '#ffd447'); break;
    case 'coin': px(x - 1, y - 1, 3, 3, '#ffd447'); px(x, y, 1, 1, '#fff3a8'); px(x - 1, y + 1, 3, 1, '#c28a14'); break;
    case 'star': px(x - 1, y, 3, 1, c); px(x, y - 1, 1, 3, c); px(x, y - 5, 1, 3, c, 0.35); break;
    default: px(x, y - 2, 1, 3, c); px(x, y - 3, 1, 1, c, 0.5);
  }
}

function pillarShape(shape, x, gy, hgt, c, mt) {
  if (shape === 'spike') {
    for (let j = 0; j < hgt; j++) {
      const w = Math.max(1, Math.round(5 * (1 - j / (hgt + 1))));
      px(x - Math.floor(w / 2), gy - 1 - j, w, 1, c);
    }
    px(x, gy - hgt + 2, 1, Math.max(1, hgt - 4), '#ffffff', 0.45);
  } else if (shape === 'flame') {
    px(x - 2, gy - hgt, 5, hgt, c);
    px(x - 1, gy - hgt + 2, 3, Math.max(1, hgt - 2), '#ffd447');
    px(x - 1 + (Math.floor(mt * 20) % 2), gy - hgt - 2, 2, 2, '#ffd447');
    softGlow(x, gy - hgt / 2, 8, c, 0.4);
  } else if (shape === 'tentacle') {
    for (let j = 0; j < hgt; j++) {
      const xo = Math.round(Math.sin(j * 0.45 + mt * 14) * 1.5);
      const w = j > hgt - 3 ? 1 : 3;
      px(x - Math.floor(w / 2) + xo, gy - 1 - j, w, 1, c);
    }
  } else if (shape === 'hand') {
    px(x - 1, gy - hgt, 3, hgt, c);
    px(x - 3, gy - hgt, 7, 2, c);
    for (const [fx, fh] of [[-3, 3], [-1, 4], [1, 4], [3, 3]]) px(x + fx, gy - hgt - fh, 1, fh, c);
    px(x, gy - hgt + 3, 1, 1, '#ff4d6d');
  } else {
    px(x - 2, gy - hgt, 5, hgt, c);
  }
}

/** 보스 스킬 효과 (용사 · 파티원 앞에) */
function drawBossFx() {
  const p = game.place;
  if (game.scene !== 'dungeon' || !p || !p.boss || !p.move || p.move.kind !== 'skill' || !game.panel) return;
  const t = (Date.now() - p.startAt) / 1000;
  const m = p.move;
  const def = m.def;
  const mt = t - m.sec;
  const c = fxColor(def);
  const gy = H - 4;
  const top = H - game.panel.h + 2;
  const pose = bossPose(p, t);
  const bx = p.bossX + pose.dx;
  const xs = [game.hero.x, ...game.allies.map((a) => a.x)];
  const lo = Math.min(...xs) - 8;
  const hi = Math.max(...xs) + 8;
  if (mt < 0.75) softGlow(bx, gy - 9 - pose.dy, 16, c, 0.35 + 0.25 * Math.sin(mt * 28));
  switch (def.fx) {
    case 'orb': {
      const n = def.n || 1;
      for (let i = 0; i < n; i++) {
        const u = (mt - 0.7 - i * 0.06) / 0.4;
        if (u < 0 || u >= 1) continue;
        const tx = xs[i % xs.length];
        const x = bx - 9 + (tx - (bx - 9)) * u;
        const y = gy - 10 + 2 * u - Math.sin(u * Math.PI) * 10;
        if (def.shape === 'spear') {
          px(x - 3, y, 7, 1, c);
          px(x - 4, y, 1, 1, '#ffffff');
          px(x + 3, y - 1, 2, 3, c, 0.6);
        } else {
          const r = def.big ? 3 : 2;
          softGlow(x, y, r * 3, c, 0.6);
          px(x - r, y - r, r * 2, r * 2, c);
          px(x - r + 1, y - r + 1, 1, 1, '#ffffff');
        }
      }
      break;
    }
    case 'rain': {
      if (mt > 0.3 && mt < 1.3) px(lo - 6, top, hi - lo + 12, 2, c, 0.3);
      for (let i = 0; i < 14; i++) {
        const u = (mt - 0.7 - ((i * 7) % 10) * 0.035) / 0.38;
        if (u < 0 || u > 1) continue;
        rainDrop(def.shape, Math.round(lo + (((i * 53) % 97) / 97) * (hi - lo)), top + (gy - top) * u, c);
      }
      break;
    }
    case 'pillar': {
      const rise = mt < 0.85 ? 0 : mt < 1.0 ? (mt - 0.85) / 0.15 : mt < 1.35 ? 1 : mt < 1.5 ? 1 - (mt - 1.35) / 0.15 : 0;
      for (const x0 of xs) {
        const x = Math.round(x0);
        if (mt > 0.35 && mt < 0.9 && Math.floor(mt * 12) % 2) px(x - 4, gy - 1, 9, 1, c);
        const hgt = Math.round(20 * rise);
        if (hgt > 0) pillarShape(def.shape, x, gy, hgt, c, mt);
      }
      break;
    }
    case 'bolt': {
      if (mt > 0.2 && mt < 1.4) px(lo - 4, top, hi - lo + 8, 3, '#2a2a40', 0.75);
      if (mt >= 0.95 && mt < 1.3 && Math.floor(mt * 30) % 3 !== 2) {
        xs.forEach((xx, i) => {
          const x0 = Math.round(xx);
          let cx = x0;
          for (let y = top + 3; y < gy; y += 3) {
            const nx = x0 + (((y * 7 + i * 3 + Math.floor(mt * 20)) % 5) - 2);
            px(Math.min(cx, nx), y, Math.abs(nx - cx) + 1, 1, c);
            px(nx, y, 1, 3, c);
            cx = nx;
          }
          softGlow(x0, gy - 2, 7, c, 0.6);
        });
      }
      break;
    }
    case 'beam': {
      if (mt < 0.8 || mt >= 1.4) break;
      const u = clamp((mt - 0.8) / 0.12, 0, 1);
      const x1 = bx - 10;
      const end = x1 - (x1 - (lo - 4)) * u;
      const y = gy - 9 - pose.dy;
      if (def.shape === 'zigzag') {
        let yy = y;
        for (let x = Math.round(end); x < x1; x += 2) {
          const ny = y + (((x * 5 + Math.floor(mt * 25)) % 5) - 2);
          px(x, Math.min(yy, ny), 2, Math.abs(ny - yy) + 1, c);
          yy = ny;
        }
        softGlow(end, y, 6, c, 0.6);
      } else {
        for (let x = Math.round(end), k = 0; x < x1; x += 4, k++) px(x, y - 1, Math.min(4, x1 - x), 3, fxColor(def, k));
        px(end, y, x1 - end, 1, '#ffffff');
      }
      break;
    }
    case 'wave': {
      if (mt < 0.7 || mt >= 1.55) break;
      const u = clamp((mt - 0.7) / 0.7, 0, 1);
      const x1 = bx - 10;
      const front = x1 - (x1 - (lo - 14)) * u;
      const a = mt > 1.4 ? 1 - (mt - 1.4) / 0.15 : 1;
      for (let x = Math.round(front); x < x1; x++) {
        const d = x - front;
        const hgt = Math.max(2, Math.round((d < 8 ? 9 - d * 0.6 : 4) + Math.sin((x + mt * 40) * 0.35) * 1.5));
        px(x, gy - hgt, 1, hgt, c, a);
      }
      px(front, gy - 10, 3, 1, '#ffffff', a);
      px(front + 1, gy - 9, 2, 1, '#ffffff', a);
      break;
    }
    case 'cloud': {
      if (mt < 0.6 || mt >= 1.8) break;
      const a = (mt < 0.85 ? (mt - 0.6) / 0.25 : mt > 1.55 ? (1.8 - mt) / 0.25 : 1) * 0.6;
      for (let i = 0; i < 5; i++) {
        const x = lo + (hi - lo) * (i / 4) + Math.sin(mt * 3 + i) * 3;
        const y = gy - 20 + (i % 2) * 3;
        px(x - 4, y - 1, 9, 3, c, a);
        px(x - 2, y - 3, 5, 7, c, a);
      }
      for (let j = 0; j < 10; j++) px(lo + ((j * 29) % Math.max(1, Math.round(hi - lo))), gy - 16 + ((mt * 22 + j * 5) % 14), 1, 1, c, a + 0.3);
      break;
    }
    case 'shock': {
      if (mt > 0.5 && mt < 1.3) for (let k = 0; k < 7; k++) px(bx - 12 + k * 4, top, 1, gy - top - 6, c, 0.2 + 0.15 * Math.sin(mt * 20 + k));
      shockFront(bx, gy, lo, (mt - 0.9) / 0.45, c);
      break;
    }
    case 'pool': {
      if (mt < 0.8 || mt >= 1.8) break;
      const u = clamp((mt - 0.8) / 0.25, 0, 1);
      const a = mt > 1.6 ? (1.8 - mt) / 0.2 : 1;
      const w = (hi - lo + 8) * u;
      const cx = (lo + hi) / 2;
      px(cx - w / 2, gy - 1, w, 2, c, a);
      px(cx - w / 2 + 2, gy - 2, w - 4, 1, c, a * 0.7);
      for (let j = 0; j < 6; j++) {
        if ((Math.floor(mt * 6) + j) % 3 === 0) px(cx - w / 2 + ((j * 31) % Math.max(1, Math.round(w))), gy - 3 - ((Math.floor(mt * 8) + j) % 3), 1, 1, '#ffffff', a);
      }
      break;
    }
    case 'slam': shockFront(bx, gy, lo, (mt - 1.0) / 0.45, c); break;
    case 'dash': shockFront(bx, gy, lo, (mt - 0.95) / 0.4, c); break;
    default:
  }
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
    const spr = allyHeroSprite(pose, gearFrom(a.gear || {}), 1, false);
    ctx.globalAlpha = 0.95;
    ctx.drawImage(a.hit > 0.06 ? silhouette(spr) : spr, Math.round(a.x) - 16, H - 4 - 24);
    ctx.globalAlpha = 1;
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
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (game.state) {
    game.time += dt;
    updateHero(dt);
    updateSlimes(dt);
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
  game.debug = { spawnSlime, spawnChest, hitHero, startInn, checkActivity, dims: () => ({ W, H, S }) };
  window.__calendarRpgBattle = game; // 디버그·테스트용
  requestAnimationFrame((t) => { last = t; loop(t); });
}

main().catch((err) => console.error('[battle]', err));

export { GEAR_COLORS };
