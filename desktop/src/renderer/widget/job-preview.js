// 직업 창 그림: 직업마다 다른 전설 장비(투구 · 갑옷 · 망토 · 무기 — 모양은 갈래마다, 색은 그 직업 색)를 입은 초상과
// 마우스를 올리면(상세 화면은 늘) 그 직업의 자동 시전 스킬을 실제 필드와 같은 스킬 연출(skillfx.js)로 쓰는 작은 무대.
import { JOBS, CLASS_IDS } from '../../core/jobs.js';
import { autoSkillOf } from '../../core/skills.js';
import * as FX from '../battle/skillfx.js';
import { SKILL_ART } from '../../shared/skill-art.js';
import { WEAPON_ART_ANGLE } from '../../shared/item-art.js';
import { jobLook, auraParts, rgba } from '../../shared/job-looks.js';
import { heroImg, heroSprite, spriteCanvas, silhouette, monsterSprite, gearFrom } from '../shared/sprite-canvas.js';

/** 직업 경로 안 자리: [계열 번호, 2차 번호, 3차 번호] (없으면 0) */
function pathIndex(job) {
  const chain = [];
  for (let j = job; j; j = j.parent ? JOBS[j.parent] : null) chain.unshift(j);
  const idx = chain.map((j, i) => (i === 0 ? CLASS_IDS.indexOf(j.id) : JOBS[chain[i - 1].id].children.indexOf(j.id)));
  return [idx[0] || 0, idx[1] || 0, idx[2] || 0];
}

/**
 * 직업 장비 한 벌 (초상 · 무대용): 같은 부모의 형제끼리는 투구 · 갑옷 모양이 모두 다르고,
 * 차수가 오를수록 재질이 화려해진다(1차 0 · 2차 1 · 3차 2단계). 색은 직업 무기 색(item-art.js jw — 직업 색 · 망토 색 · 오라 빛)
 */
export function jobGear(job) {
  const [c, s, t] = pathIndex(job);
  const grade = Math.max(0, Math.min(2, job.tier - 1));
  const jw = `J-${job.id}`;
  const helmet = (c * 7 + s * 3 + t + job.tier * 5) % 10;
  const armor = (c * 3 + s * 7 + t * 3 + job.tier * 2 + 4) % 10;
  const cape = (c * 5 + s + t * 7 + job.tier) % 10;
  const weapon = (c + s * 3 + t * 7 + job.tier * 4) % 10;
  const it = (slot, cat, arch) => ({ slot, base: `${cat}-${arch}-${grade}`, rarity: 'legendary', jw, ...(slot === 'weapon' ? { weaponType: job.weapon } : {}) });
  return {
    weapon: it('weapon', job.weapon, weapon),
    helmet: it('helmet', 'helmet', helmet),
    armor: it('armor', 'armor', armor),
    cape: it('cape', 'cape', cape),
    weaponType: job.weapon,
    job: job.id,
  };
}

/** 전설 장비를 입은 그 직업 초상 HTML (3차는 발밑 오라까지) */
export function jobPortrait(job, scale = 3, pose = 'atk1') {
  return heroImg(jobGear(job), scale, pose);
}

/* ───────────── 스킬 무대 ───────────── */

const W = 120;
const H = 46;
const HERO_X = 20;
const FOES_AT = [62, 80, 98];

function makePainter(ctx, state) {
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
    hero(x, y, flip, color, a = 1, pose = 'idle0') {
      if (a <= 0.01) return;
      const spr = heroSprite(pose, state.gear, 1, flip);
      ctx.globalAlpha = Math.min(1, a);
      ctx.drawImage(color ? tintOf(spr, color) : spr, Math.round(x) - (flip ? 15 : 16), H - 24 - Math.round(y));
      ctx.globalAlpha = 1;
    },
  };
  return G;
}

const tints = new WeakMap();
function tintOf(spr, color) {
  let m = tints.get(spr);
  if (!m) { m = new Map(); tints.set(spr, m); }
  if (!m.has(color)) m.set(color, silhouette(spr, color));
  return m.get(color);
}

function drawAura(G, x, y, color, t, front) {
  if (!color) return;
  const A = auraParts(t);
  if (!front) G.glowFlat(x, y + A.glow.y, A.glow.rx, A.glow.ry, color, A.glow.a, A.glow.mid);
  for (const d of A.dots) if (d.front === front) G.px(x + d.x, y + d.y, 1, 1, color, d.a);
  if (front) for (const m of A.motes) G.px(x + m.x, y + m.y, 1, 1, color, m.a);
}

/**
 * 캔버스에 그 직업 스킬 무대를 돌린다 (허수아비 슬라임 셋에게 자동 시전 스킬을 되풀이). 멈추는 함수를 돌려준다.
 * over = { auto, gear } 면 그 장비를 들고 그 스킬(전설 무기 고유 스킬)을 쓴다.
 * 캔버스가 화면에서 빠지면 저절로 멈춘다.
 */
export function startSkillStage(canvas, job, over = null) {
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  const a = over ? over.auto : autoSkillOf(job.id);
  const look = jobLook(job.id);
  const state = { gear: gearFrom(over ? over.gear : jobGear(job)) };
  const G = makePainter(ctx, state);
  const hero = { x: HERO_X, y: 0, castT: 0, pose: null, alpha: 1, flip: false };
  let foes = [];
  let parts = [];
  let fx = null;
  let wait = 0.5;
  let time = 0;
  let last = 0;
  let raf = 0;
  let stopped = false;

  const reset = () => {
    foes = FOES_AT.map((x, i) => ({ id: i + 1, x, y: 0, hp: 1, hurt: 0, vy: 0, phase: i * 0.7 }));
    hero.x = HERO_X;
  };
  const burst = (x, y, color, n) => {
    for (let i = 0; i < n; i++) parts.push({ x, y, vx: (Math.random() - 0.5) * 70, vy: 20 + Math.random() * 60, color, t: 0, life: 0.45 });
  };
  const view = (f) => ({ id: f.id, x: f.x, y: f.y, s: 1, hp: f.hp, maxHp: 100 });
  const hitFoe = (f, m) => {
    f.hurt = 0.18;
    f.hp = Math.max(0.15, f.hp - 0.08 * m);
    burst(f.x, f.y + 5, fx ? fx.c : '#fff', 3);
  };
  const clampX = (x) => Math.max(34, Math.min(W - 6, x));
  const world = {
    foes(x, r) { return foes.filter((f) => Math.abs(f.x - x) <= r + 2).sort((p, q) => Math.abs(p.x - x) - Math.abs(q.x - x)).map(view); },
    foe(id) { const f = foes.find((q) => q.id === id); return f ? view(f) : null; },
    hit(x0, x1, m) { let n = 0; for (const f of foes) if (f.x + 7 >= x0 && f.x - 7 <= x1) { hitFoe(f, m); n++; } return n; },
    hitOne(id, m) { const f = foes.find((q) => q.id === id); if (!f) return 0; hitFoe(f, m); return 1; },
    pull(x0, x1, cx, speed, dt) {
      for (const f of foes) {
        if (f.x < x0 || f.x > x1) continue;
        const d = cx - f.x;
        const step = Math.abs(speed) * dt;
        f.x = clampX(speed > 0 ? f.x + Math.sign(d) * Math.min(Math.abs(d), step) : f.x - (Math.sign(d) || 1) * step);
      }
    },
    move(x0, x1, dx) { for (const f of foes) if (f.x >= x0 && f.x <= x1) f.x = clampX(f.x + dx); },
    wall() {},
    taunt() {},
    heal() {},
    buff() {},
    shake() {},
    bounds: () => [4, W - 4],
    burst(x, y, color, n) { burst(x, y, color, Math.min(n, 8)); },
  };

  const cast = () => {
    const near = foes.map((f) => f.x).sort((p, q) => p - q);
    fx = FX.castFx(a, { x: hero.x, dir: 1, tx: near[0], near, hand: 11 });
    hero.castT = 0.35;
    burst(hero.x, 8, a.color, 4);
  };

  reset();
  const frame = (now) => {
    if (stopped) return;
    if (!canvas.isConnected) { stopped = true; return; }
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016;
    last = now;
    time += dt;
    // 진행
    hero.castT = Math.max(0, hero.castT - dt);
    if (fx) {
      let alive = false;
      try {
        alive = FX.stepFx(fx, dt, world, hero.x);
      } catch {
        alive = false;
      }
      if (fx.mv) {
        hero.x = Math.max(4, Math.min(W - 4, fx.mv.x));
        hero.y = Math.max(0, fx.mv.y);
        hero.pose = fx.mv.pose;
        hero.alpha = fx.mv.a;
        hero.flip = fx.mv.face < 0;
      } else {
        hero.y = Math.max(0, hero.y - 90 * dt);
        hero.pose = null;
        hero.alpha = 1;
        hero.flip = false;
      }
      if (!alive) { fx = null; wait = 0.9; }
    } else {
      wait -= dt;
      // 제자리로 걸어 돌아간 뒤 다시 시전
      if (Math.abs(hero.x - HERO_X) > 1) hero.x += Math.sign(HERO_X - hero.x) * Math.min(Math.abs(HERO_X - hero.x), 60 * dt);
      if (wait <= 0 && Math.abs(hero.x - HERO_X) <= 1) {
        if (foes.some((f) => f.hp < 0.5) || foes.some((f, i) => Math.abs(f.x - FOES_AT[i]) > 2)) reset();
        cast();
      }
    }
    for (const f of foes) {
      f.hurt = Math.max(0, f.hurt - dt);
      f.x += (FOES_AT[f.id - 1] - f.x) * Math.min(1, dt * (fx ? 0 : 1.5));
    }
    parts = parts.filter((p) => {
      p.t += dt;
      p.x += p.vx * dt;
      p.y = Math.max(0, p.y + p.vy * dt);
      p.vy -= 200 * dt;
      return p.t < p.life;
    });

    // 그리기
    ctx.clearRect(0, 0, W, H);
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#14121f');
    sky.addColorStop(1, rgba(job.color, 0.28));
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = rgba(job.color, 0.5);
    ctx.fillRect(0, H - 1, W, 1);
    const hx = hero.x;
    drawAura(G, hx, 0, look.aura, time, false);
    for (const f of foes) {
      const spr = monsterSprite('green', f.hurt > 0 ? 'hurt' : Math.sin(time * 4 + f.phase) > 0.6 ? 'squash' : 'idle', 0);
      ctx.drawImage(f.hurt > 0 ? tintOf(spr, '#ffffff') : spr, Math.round(f.x - spr.width / 2), H - spr.height - Math.round(f.y));
      // 체력 줄
      ctx.fillStyle = '#00000088';
      ctx.fillRect(Math.round(f.x - 5), H - spr.height - 3, 10, 1);
      ctx.fillStyle = '#ff5a5a';
      ctx.fillRect(Math.round(f.x - 5), H - spr.height - 3, Math.round(10 * f.hp), 1);
    }
    const pose = hero.pose || (hero.castT > 0 ? (hero.castT > 0.2 ? 'atk0' : 'atk1') : (Math.floor(time * 2) % 2 ? 'idle1' : 'idle0'));
    G.hero(hx, hero.y, hero.flip, null, hero.alpha, pose);
    drawAura(G, hx, 0, look.aura, time, true);
    if (fx) {
      try { FX.drawFx(fx, G); } catch { fx = null; }
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    for (const p of parts) G.px(p.x, p.y, 1, 1, p.color, 1 - p.t / p.life);
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  return () => { stopped = true; cancelAnimationFrame(raf); };
}
