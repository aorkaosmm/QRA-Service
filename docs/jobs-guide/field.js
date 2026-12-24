// 직업 도감 필드: 고른 직업의 용사가 슬라임 앞에서 기본 공격 · 자동 시전 스킬을 쓴다.
// 게임 필드화면(Windows battle.js · 안드로이드 SkillFx.java)과 같은 스킬 코드(skillfx.js) · 스킬 그림(skill-art.js) ·
// 용사 그림(2차 망토 · 등 문양, 3차 발밑 오라)을 그대로 쓴다. build.mjs 가 esbuild 로 묶어 도감 HTML 안에 넣는다.
import * as FX from '../../desktop/src/renderer/battle/skillfx.js';
import { SKILL_ART } from '../../desktop/src/shared/skill-art.js';
import { autoSkillOf, attackOf, PROJ_COLORS } from '../../desktop/src/core/skills.js';
import { WEAPON_ART_ANGLE } from '../../desktop/src/shared/item-art.js';
import { JOBS } from '../../desktop/src/core/jobs.js';
import { spriteCanvas, silhouette, heroSprite, gearFrom, monsterSprite } from '../../desktop/src/renderer/shared/sprite-canvas.js';
import { MONSTER_ARCHS, MONSTER_PALETTES } from '../../desktop/src/shared/monsters.js';
import { jobLook, auraParts, rgba } from '../../desktop/src/shared/job-looks.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rnd = (a, b) => a + Math.random() * (b - a);
const HP = 14; // 몬스터 체력 (용사 공격력 몇 대 몫)
const STATUS_COLOR = { burn: '#ff9f43', bleed: '#ff4d6d', poison: '#9be15d' };
const newSt = () => ({
  slow: 0, slowV: 0, stun: 0, root: 0, rootLook: '', freeze: 0, freezeM: 0, burn: 0, burnM: 0, burnTick: 0, bleed: 0, bleedM: 0, bleedTick: 0,
  poison: 0, poisonM: 0, poisonN: 0, poisonTick: 0, fear: 0, fearX: 0, vuln: 0, vulnV: 0, frog: 0, frogT: 0, lift: 0, liftM: 0, link: 0, mark: 0, markM: 0,
});

/**
 * @param {HTMLCanvasElement} canvas 높이 72 (땅선 62), 폭은 setWidth 로
 * @param {{ onCast?: (a) => void }} opt onCast = 자동 시전 스킬을 쓸 때마다
 */
export function createField(canvas, { onCast } = {}) {
  const ctx = canvas.getContext('2d');
  const GY = 62; // 땅선 (스킬 좌표 y = 0)
  const HX = 26; // 용사 자리
  let W = canvas.width;
  let jobId = 'warrior';
  let gear = null;
  let hero; let mobs; let fxs; let shots; let hitFx; let parts; let walls = []; let taunt = null;
  let shake = 0; let t = 0; let atkT = 0; let castT = 0; let lastCast = -9; let uid = 0; let frame = 0;

  /* ── 그리기 도구 (battle.js 의 G 와 같은 약속: 도트 좌표, y = 땅에서 위로) ── */
  const tints = new Map();
  const G = {
    get H() { return GY; },
    px(x, y, w, h, color, a = 1) {
      if (a <= 0.01 || w <= 0 || h <= 0) return;
      const hh = Math.max(1, Math.round(h));
      ctx.globalAlpha = Math.min(1, a);
      ctx.fillStyle = color;
      ctx.fillRect(Math.round(x), GY - Math.round(y) - hh, Math.max(1, Math.round(w)), hh);
      ctx.globalAlpha = 1;
    },
    glow(x, y, r, color, a = 1) {
      if (a <= 0.01 || r <= 0) return;
      const cx = x + 0.5;
      const cy = GY - 1 - y + 0.5;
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
      ctx.translate(x + 0.5, GY - 1 - y + 0.5);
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
        const u = from + ((to - from) * i) / n;
        G.px(cx + Math.cos(u) * rx, cy + Math.sin(u) * ry, 1, 1, color, a);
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
    sprite(name, fr, x, y, flip = false, a = 1) {
      const art = SKILL_ART[name];
      if (!art || a <= 0.01) return;
      const f = art.frames[fr] ? fr : Object.keys(art.frames)[0];
      const spr = spriteCanvas(art.frames[f], art.pal, { flip, key: `sk:${name}:${f}` });
      const ax = flip ? art.w - art.ax : art.ax;
      ctx.globalAlpha = Math.min(1, a);
      ctx.drawImage(spr, Math.round(x - ax), GY - Math.round(y) - art.h);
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
      ctx.drawImage(spr, Math.round(x - ax * sc), GY - Math.round(y) - Math.round(art.h * sc), Math.round(art.w * sc), Math.round(art.h * sc));
      ctx.globalAlpha = 1;
    },
    /** 거대한 무기: 장비 그림을 px 크기로, 가리키는 각도 ang(도, 앞 = 0 · 위 = 90)로 */
    weapon(key, art, cat, x, y, px, ang, flip = false, a = 1) {
      if (a <= 0.01 || px <= 0) return;
      const spr = spriteCanvas(art.rows, art.palette, { key: `ia:${key}` });
      ctx.save();
      ctx.translate(Math.round(x), GY - Math.round(y));
      if (flip) ctx.scale(-1, 1);
      ctx.rotate((-(ang - (WEAPON_ART_ANGLE[cat] || 0)) * Math.PI) / 180);
      ctx.globalAlpha = Math.min(1, a);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(spr, -px / 2, -px / 2, px, px);
      ctx.restore();
    },
    hero(x, y, flip, color, a = 1, pose = 'idle0') {
      if (a <= 0.01) return;
      let spr = heroSprite(pose, gear, 1, flip);
      if (color) {
        const k = `${pose}|${flip}|${color}|${jobId}`;
        if (!tints.has(k)) tints.set(k, silhouette(spr, color));
        spr = tints.get(k);
      }
      ctx.globalAlpha = Math.min(1, a);
      ctx.drawImage(spr, Math.round(x) - (flip ? 15 : 16), GY - 24 - Math.round(y));
      ctx.globalAlpha = 1;
    },
  };

  /* ── 몬스터 ── */
  const job = () => JOBS[jobId];
  const atk = () => attackOf(job().weapon);
  const skill = () => autoSkillOf(jobId);
  const bounds = () => [4, W - 4];
  const mobHalf = (s) => 3 + s.size * 4;
  const live = (s) => !s.dead && s.entered;
  const view = (s) => ({ id: s.uid, x: s.x, y: s.y, s: s.size, hp: s.hp / s.maxHp, maxHp: s.maxHp });
  /** 몬스터 자리: 기본 공격 사거리 앞, 스킬이 닿는 거리 안 */
  function homeOf(i) {
    const first = HX + clamp(Math.min(atk().range + 4, skill().reach - 2), 12, 90);
    return Math.min(W - 10 - (2 - i) * 6, first + i * 17);
  }
  function spawn(i, fresh) {
    const home = homeOf(i);
    return {
      uid: ++uid, i, home, x: fresh ? home : W + 6 + i * 4, y: 0, vx: 0, vy: 0, size: 1, hp: HP, maxHp: HP,
      kind: i === 2 ? 'mush' : 'slime', st: newSt(), flash: 0, dead: false, deadT: 0, entered: fresh, hop: rnd(0, 1), stagger: 0, phase: rnd(0, 6),
    };
  }
  function burst(x, y, color, n = 6, speed = 50, up = 60, life = 0.45) {
    for (let i = 0; i < n; i++) parts.push({ x, y, vx: rnd(-speed, speed), vy: rnd(up * 0.3, up), t: 0, life: rnd(life * 0.6, life), col: color });
  }
  function kill(s) {
    s.dead = true;
    s.deadT = 0;
    burst(s.x, s.y + 4, s.kind === 'mush' ? '#ff9a8a' : '#7be07b', 10, 60, 70, 0.5);
    if (s.st.mark > 0 && s.st.markM > 0) {
      // 표식: 쓰러지면 터져 주위 적에게 피해
      const m = s.st.markM;
      hitFx.push({ kind: 'magic', x: s.x, y: s.y + 5, color: '#ffd447', t: 0, life: 0.35 });
      burst(s.x, s.y + 5, '#ffd447', 10, 70, 70, 0.4);
      for (const o of mobs) if (o !== s && live(o) && Math.abs(o.x - s.x) <= 16) damage(o, m, '#ffd447');
    }
  }
  function damage(s, amount, color) {
    if (!live(s)) return;
    s.hp -= amount * (s.st.vuln > 0 ? 1 + s.st.vulnV : 1);
    s.flash = 0.15;
    burst(s.x, s.y + 5, color || '#ffffff', 4, 40, 50, 0.35);
    if (s.hp <= 0) kill(s);
  }
  function skillHit(s, m, fx, E) {
    const ex = E.find((e) => e.k === 'exec');
    if (ex && s.hp / s.maxHp <= ex.v) {
      hitFx.push({ kind: 'magic', x: s.x, y: s.y + 6, color: fx.c, t: 0, life: 0.4 });
      damage(s, s.hp + 1, fx.c);
      return;
    }
    damage(s, m, fx.c);
    const origin = E.find((e) => Number.isFinite(e.x));
    if (live(s) && E.length) applyEffects(s, E, fx, origin ? origin.x : fx.ox);
  }
  function applyEffects(s, E, fx, ox) {
    const st = s.st;
    for (const e of E) {
      switch (e.k) {
        case 'slow': st.slowV = st.slow > 0 ? Math.max(st.slowV, e.v) : e.v; st.slow = Math.max(st.slow, e.t); break;
        case 'stun': st.stun = Math.max(st.stun, e.t); break;
        case 'root': st.root = Math.max(st.root, e.t); st.rootLook = e.look || 'vine'; break;
        case 'freeze': st.freeze = Math.max(st.freeze, e.t); st.freezeM = Math.max(st.freezeM, e.m); break;
        case 'burn': st.burn = Math.max(st.burn, e.t); st.burnM = Math.max(st.burnM, e.m); break;
        case 'bleed': st.bleed = Math.max(st.bleed, e.t); st.bleedM = Math.max(st.bleedM, e.m); break;
        case 'poison': st.poison = Math.max(st.poison, e.t); st.poisonM = Math.max(st.poisonM, e.m); st.poisonN = Math.min(e.v || 5, st.poisonN + 1); break;
        case 'fear': st.fear = Math.max(st.fear, e.t); st.fearX = ox; break;
        case 'vuln': st.vulnV = st.vuln > 0 ? Math.max(st.vulnV, e.v) : e.v; st.vuln = Math.max(st.vuln, e.t); break;
        case 'frog': st.frog = Math.max(st.frog, e.t); burst(s.x, s.y + 5, '#d8c8ff', 8, 40, 50, 0.4); break;
        case 'lift': st.lift = Math.max(st.lift, e.t); st.liftM = Math.max(st.liftM, e.m); break;
        case 'link': st.link = Math.max(st.link, e.t); break;
        case 'mark': st.mark = Math.max(st.mark, e.t); st.markM = Math.max(st.markM, e.m); break;
        case 'push': {
          const d = Math.sign(s.x - (Number.isFinite(e.x) ? e.x : ox)) || fx.dir;
          s.vx = d * e.v;
          if (!(st.lift > 0)) s.vy = Math.max(s.vy, 50);
          s.stagger = Math.max(s.stagger, 0.3);
          break;
        }
        case 'up':
          if (st.lift > 0) break;
          s.vy = e.v;
          s.stagger = Math.max(s.stagger, 0.35);
          break;
        default:
      }
    }
  }
  function stepStatus(s, dt) {
    const st = s.st;
    const wasFrozen = st.freeze > 0;
    const wasLifted = st.lift > 0;
    for (const k of ['slow', 'stun', 'root', 'freeze', 'fear', 'vuln', 'frog', 'lift', 'link', 'mark']) if (st[k] > 0) st[k] = Math.max(0, st[k] - dt);
    if (wasFrozen && st.freeze <= 0 && st.freezeM > 0) {
      burst(s.x, s.y + 5, '#bfe8ff', 12, 60, 70, 0.45);
      damage(s, st.freezeM, '#bfe8ff');
      st.freezeM = 0;
      if (!live(s)) return;
    }
    if (wasLifted && st.lift <= 0) {
      s.vy = -260;
      shake = Math.max(shake, 2);
      hitFx.push({ kind: 'magic', x: s.x, y: s.y, color: '#bfe8ff', t: 0, life: 0.3 });
      if (st.liftM > 0) damage(s, st.liftM, '#bfe8ff');
      st.liftM = 0;
      if (!live(s)) return;
    }
    for (const [k, tick, mk] of [['burn', 'burnTick', 'burnM'], ['bleed', 'bleedTick', 'bleedM'], ['poison', 'poisonTick', 'poisonM']]) {
      if (!(st[k] > 0)) continue;
      st[k] = Math.max(0, st[k] - dt);
      st[tick] += dt;
      if (st[tick] >= 0.5) {
        st[tick] -= 0.5;
        damage(s, st[mk] * (k === 'poison' ? st.poisonN : 1), STATUS_COLOR[k]);
        if (!live(s)) return;
      }
      if (st[k] <= 0) { st[tick] = 0; if (k === 'poison') st.poisonN = 0; }
    }
  }

  /* ── 스킬이 닿는 세계 (skillfx.js 의 w) ── */
  const world = {
    foes(x, range) {
      return mobs.filter((s) => live(s) && Math.abs(s.x - x) <= range + 2 * s.size).sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x)).map(view);
    },
    foe(id) { const s = mobs.find((m) => m.uid === id && live(m)); return s ? view(s) : null; },
    hit(x0, x1, m, fx, E) {
      let n = 0;
      for (const s of mobs.slice()) {
        if (!live(s)) continue;
        const half = mobHalf(s);
        if (s.x + half < x0 || s.x - half > x1) continue;
        skillHit(s, m, fx, E);
        n += 1;
      }
      return n;
    },
    hitOne(id, m, fx, E) {
      const s = mobs.find((o) => o.uid === id && live(o));
      if (!s) return 0;
      skillHit(s, m, fx, E);
      return 1;
    },
    pull(x0, x1, cx, speed, dt) {
      for (const s of mobs) {
        if (!live(s) || s.x < x0 || s.x > x1) continue;
        const d = cx - s.x;
        const step = Math.abs(speed) * dt;
        s.x += speed > 0 ? Math.sign(d) * Math.min(Math.abs(d), step) : -(Math.sign(d) || 1) * step;
      }
    },
    move(x0, x1, dx) {
      const [b0, b1] = bounds();
      for (const s of mobs) if (live(s) && s.x >= x0 && s.x <= x1) s.x = clamp(s.x + dx, b0, b1);
    },
    wall(x0, x1) { walls.push([x0, x1]); },
    taunt(x) { taunt = { x, t }; },
    heal() { burst(hero.x, 10, '#7dff9a', 6, 20, 40, 0.6); },
    buff(kind, dur) { if (kind === 'fire') hero.fireT = dur; },
    shake(n) { shake = Math.max(shake, n); },
    bounds: () => bounds(),
    burst(x, y, color, n) { burst(x, y, color, n, 60, 80, 0.5); },
  };

  /* ── 진행 ── */
  function reset() {
    gear = gearFrom({ weapon: { rarity: 'epic', type: job().weapon }, helmet: 'rare', armor: 'epic', cape: 'legendary', job: jobId });
    hero = { x: HX, y: 0, face: 1, pose: null, alpha: 1, mvLock: 0, mvFace: 1, castT: 0, castColor: '#ffffff', swingT: 0, fireT: 0 };
    mobs = [0, 1, 2].map((i) => spawn(i, true));
    fxs = []; shots = []; hitFx = []; parts = []; walls = []; taunt = null; shake = 0;
    atkT = 0.5; castT = 0.7; lastCast = t - 9;
  }
  function cast() {
    const a = skill();
    const near = mobs.filter((s) => live(s) && Math.abs(s.x - hero.x) <= a.reach).sort((p, q) => Math.abs(p.x - hero.x) - Math.abs(q.x - hero.x)).map((s) => s.x);
    if (!near.length) return false;
    const dir = Math.sign(near[0] - hero.x) || 1;
    hero.face = dir;
    hero.castT = 0.35;
    hero.castColor = a.color;
    fxs.push(FX.castFx(a, { x: hero.x, dir, tx: near[0], near, hand: hero.y + 11 }));
    lastCast = t;
    if (onCast) onCast(a);
    return true;
  }
  function basic() {
    const a = atk();
    const target = mobs.filter(live).sort((p, q) => Math.abs(p.x - hero.x) - Math.abs(q.x - hero.x))[0];
    if (!target || Math.abs(target.x - hero.x) > a.range + mobHalf(target) + 2) return false;
    hero.face = Math.sign(target.x - hero.x) || 1;
    hero.swingT = 0.2;
    if (a.kind === 'melee') {
      damage(target, a.mult, '#ffffff');
      if (live(target)) { target.vx = hero.face * 60; target.vy = Math.max(target.vy, 30); target.stagger = Math.max(target.stagger, 0.25); }
      return true;
    }
    const fire = hero.fireT > 0;
    const sh = FX.makeShot(a, { x: hero.x + 7 * hero.face, y: hero.y + 11, dir: hero.face, tx: target.x, ty: target.y + 5, color: PROJ_COLORS[a.proj] || '#ffffff', glow: fire ? '#ff7a3d' : null });
    sh.fire = fire;
    sh.mult = a.mult;
    shots.push(sh);
    return true;
  }
  function stepMobs(dt) {
    const [b0, b1] = bounds();
    if (taunt && t - taunt.t > 0.25) taunt = null;
    for (const s of mobs) {
      if (s.dead) {
        s.deadT += dt;
        if (s.deadT > 0.9) Object.assign(s, spawn(s.i, false));
        continue;
      }
      if (!s.entered) {
        s.x -= 30 * dt;
        if (s.x <= b1) s.entered = true;
        s.hop += dt;
        continue;
      }
      stepStatus(s, dt);
      if (!live(s)) continue;
      const st = s.st;
      s.flash = Math.max(0, s.flash - dt);
      s.stagger = Math.max(0, s.stagger - dt);
      if (st.lift > 0) { s.y += (16 - s.y) * Math.min(1, dt * 6); s.vy = 0; } else {
        s.vy -= 260 * dt;
        s.y = Math.max(0, s.y + s.vy * dt);
        if (s.y === 0) s.vy = Math.max(0, s.vy);
      }
      if (s.vx) {
        s.x += s.vx * dt;
        s.vx *= Math.pow(0.03, dt);
        if (Math.abs(s.vx) < 3) s.vx = 0;
      }
      const held = st.stun > 0 || st.freeze > 0 || st.lift > 0 || st.root > 0 || s.stagger > 0;
      if (!held) {
        let goal = s.home;
        if (st.fear > 0) goal = st.fearX <= s.x ? b1 : b0;
        else if (taunt) goal = taunt.x;
        const speed = 14 * (st.slow > 0 ? 1 - st.slowV : 1) * (st.frog > 0 ? 0.7 : 1);
        const d = goal - s.x;
        const before = s.x;
        if (Math.abs(d) > 0.5) s.x += Math.sign(d) * Math.min(Math.abs(d), speed * dt);
        // 벽: 왼쪽(용사 쪽)으로 지나가지 못한다
        for (const [, w1] of walls) if (before - mobHalf(s) >= w1 && s.x - mobHalf(s) < w1) s.x = w1 + mobHalf(s);
        if (st.frog > 0 && s.y === 0) { st.frogT -= dt; if (st.frogT <= 0) { s.vy = 70; st.frogT = rnd(0.5, 1); } }
      }
      s.x = clamp(s.x, b0, b1 + 8);
      s.hop += dt * (st.slow > 0 ? 0.5 : 1);
    }
  }
  function stepHero(dt) {
    hero.castT = Math.max(0, hero.castT - dt);
    hero.swingT = Math.max(0, hero.swingT - dt);
    hero.fireT = Math.max(0, hero.fireT - dt);
    hero.mvLock = Math.max(0, hero.mvLock - dt);
    let moved = false;
    for (const f of fxs) {
      if (!f.mv) continue;
      // 스킬이 용사를 움직인다 (돌진 · 도약 · 순간이동)
      hero.x = clamp(f.mv.x, 0, W);
      hero.y = Math.max(0, f.mv.y);
      hero.pose = f.mv.pose || null;
      hero.alpha = f.mv.a ?? 1;
      hero.mvFace = f.mv.face || hero.face;
      hero.mvLock = 0.08;
      moved = true;
    }
    if (!moved) {
      hero.pose = null;
      hero.alpha = 1;
      hero.y = Math.max(0, hero.y - 80 * dt);
      if (hero.mvLock <= 0 && Math.abs(hero.x - HX) > 0.5) {
        // 제자리로 걸어 돌아온다
        hero.face = Math.sign(HX - hero.x);
        hero.x += hero.face * Math.min(Math.abs(HX - hero.x), 46 * dt);
        hero.walking = true;
      } else {
        if (hero.walking) hero.face = 1; // 돌아오면 다시 몬스터 쪽을 본다
        hero.walking = false;
      }
    }
  }
  function step(dt) {
    t += dt;
    frame += 1;
    walls = [];
    fxs = fxs.filter((f) => {
      try {
        return FX.stepFx(f, dt, world, hero.x);
      } catch (err) {
        console.error('[skill]', f.mech, err);
        return false;
      }
    });
    stepHero(dt);
    const busy = hero.mvLock > 0 || hero.walking;
    atkT -= dt;
    if (atkT <= 0 && !busy) atkT = basic() ? atk().cd : 0.1;
    castT -= dt;
    const quiet = !fxs.length && t - lastCast > 2.6;
    if (castT <= 0 && quiet && !busy) castT = cast() ? 1 : 0.2;
    for (const sh of shots) {
      if (!FX.stepShot(sh, dt)) { sh.dead = true; continue; }
      for (const m of mobs) {
        if (!live(m)) continue;
        if (Math.abs(m.x - sh.x) <= 2 + m.size * 4 && Math.abs(m.y + 5 * m.size - sh.y) <= 7 * m.size) {
          sh.dead = true;
          damage(m, sh.mult || 1, sh.color);
          hitFx.push({ kind: sh.kind, x: sh.x, y: sh.y, color: sh.glow || sh.color, t: 0, life: 0.25 });
          break;
        }
      }
    }
    shots = shots.filter((s) => !s.dead);
    stepMobs(dt);
    for (const e of hitFx) e.t += dt;
    hitFx = hitFx.filter((e) => e.t < e.life);
    for (const p of parts) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy -= 200 * dt; }
    parts = parts.filter((p) => p.t < p.life && p.y > -2);
    shake = Math.max(0, shake - dt * 8);
  }

  /* ── 그리기 ── */
  const mushFrames = MONSTER_ARCHS.mush.frames;
  function drawBackdrop() {
    const sky = ctx.createLinearGradient(0, 0, 0, GY);
    sky.addColorStop(0, '#1b1540');
    sky.addColorStop(1, '#3b2f6e');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, GY);
    for (let i = 0; i < 26; i++) {
      ctx.globalAlpha = 0.35 + 0.35 * Math.sin(t * 2 + i);
      ctx.fillStyle = i % 3 ? '#ffffff' : '#7fe3ff';
      ctx.fillRect((i * 53) % W, (i * 29) % 40, 1, 1);
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#241d4a';
    for (let x = 0; x < W; x += 2) { const h = 6 + 4 * Math.sin(x * 0.05) + 2 * Math.sin(x * 0.13); ctx.fillRect(x, GY - h - 4, 2, h + 4); }
    ctx.fillStyle = '#2b6d3b'; ctx.fillRect(0, GY, W, 72 - GY);
    ctx.fillStyle = '#3f9b55'; ctx.fillRect(0, GY, W, 1);
    for (let x = 1; x < W; x += 11) ctx.fillRect(x, GY - 1, 1, 1);
    ctx.fillStyle = '#22552f'; ctx.fillRect(0, 71, W, 1);
  }
  /** 3차 발밑 오라 (battle.js drawAura 와 같은 모양): 땅에 깔리고, 스킬로 떠오르면 높이만큼 옅어진다 */
  function drawAura(x, heroY, color, front) {
    if (!color) return;
    const a = clamp(1 - heroY / 30, 0.3, 1);
    const A = auraParts(t);
    if (!front) G.glowFlat(x, A.glow.y, A.glow.rx, A.glow.ry, color, A.glow.a * a, A.glow.mid);
    for (const d of A.dots) if (d.front === front) G.px(x + d.x, d.y, 1, 1, color, d.a * a);
    if (front) for (const m of A.motes) G.px(x + m.x, m.y, 1, 1, color, m.a * a);
  }
  function drawMob(s) {
    if (s.dead) return;
    const st = s.st;
    let spr;
    const beat = Math.floor(s.hop * 2.5) % 2;
    if (st.frog > 0) {
      G.sprite('frog', 'f0', s.x, s.y, false, 1);
    } else {
      if (s.kind === 'mush') {
        const fr = s.flash > 0 && mushFrames.hurt ? 'hurt' : beat ? 'squash' : 'idle';
        spr = spriteCanvas(mushFrames[fr] || mushFrames.idle, MONSTER_PALETTES['little-mush'], { key: `doc:mush:${fr}` });
      } else spr = monsterSprite('green', s.flash > 0 ? 'hurt' : beat ? 'squash' : 'idle');
      const x = Math.round(s.x - spr.width / 2);
      const y = Math.round(GY - spr.height - s.y);
      ctx.drawImage(spr, x, y);
      if (s.flash > 0) { ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.7; ctx.drawImage(spr, x, y); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; }
    }
    const w = spr ? spr.width : 12;
    const h = spr ? spr.height : 10;
    FX.drawStatus({ x: s.x, y: s.y, w: Math.round(w * 0.7), h: Math.round(h * 0.85), st, t: t + s.phase }, G);
    if (s.hp < s.maxHp) {
      G.px(s.x - 5, s.y + h + 2, 10, 1, '#1a1423', 0.8);
      G.px(s.x - 5, s.y + h + 2, Math.max(1, Math.round((10 * s.hp) / s.maxHp)), 1, '#7be07b', 1);
    }
  }
  function draw() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = false;
    const sx = shake > 0 ? Math.round(rnd(-shake, shake)) : 0;
    ctx.translate(sx, 0);
    drawBackdrop();
    const look = jobLook(jobId);
    drawAura(hero.x, hero.y, look.aura, false);
    for (const s of mobs) drawMob(s);
    const flip = (hero.mvLock > 0 ? hero.mvFace : hero.face) < 0;
    const pose = hero.pose || (hero.swingT > 0 ? 'atk1' : hero.walking ? (Math.floor(t * 8) % 2 ? 'walk0' : 'walk1') : Math.floor(t * 2) % 2 ? 'idle0' : 'idle1');
    G.hero(hero.x, hero.y, flip, null, hero.alpha, pose);
    drawAura(hero.x, hero.y, look.aura, true);
    if (hero.swingT > 0 && atk().kind === 'melee') {
      const u = 1 - hero.swingT / 0.2;
      G.ring(hero.x + hero.face * 6, 10, 9, 9, '#ffffff', 1 - u, hero.face > 0 ? -1.1 + u : Math.PI - 0.9 - u, hero.face > 0 ? 0.9 + u : Math.PI + 1.1 - u);
    }
    for (const sh of shots) FX.drawShot(sh, G);
    for (const f of fxs) {
      try { FX.drawFx(f, G); } catch (err) { console.error('[skill draw]', f.mech, err); f.broken = true; }
    }
    if (fxs.some((f) => f.broken)) fxs = fxs.filter((f) => !f.broken);
    for (const e of hitFx) FX.drawShotHit(e.kind, e.x, e.y, e.color, e.t / e.life, G);
    if (hero.castT > 0) G.glow(hero.x, hero.y + 10, 14, hero.castColor, 0.6 * (hero.castT / 0.35));
    for (const p of parts) G.px(p.x, p.y, 1, 1, p.col, 1 - p.t / p.life);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    heroAt = { x: hero.x + sx, y: hero.y, top: GY - 26 - hero.y, a: hero.alpha };
  }
  let heroAt = { x: HX, y: 0, top: GY - 26, a: 1 };

  return {
    get width() { return W; },
    /** 용사 머리 위치 (캔버스 도트 좌표: x, top = 위에서부터, y = 땅에서 뜬 높이) · 투명도 — 이름표를 붙일 자리 */
    get heroAt() { return heroAt; },
    setJob(id) { if (JOBS[id]) { jobId = id; reset(); } },
    setWidth(w) { W = w; canvas.width = w; canvas.height = 72; if (mobs) reset(); },
    step,
    draw,
    /** 움직임 줄이기: 스킬을 한 번 쓰고 한가운데쯤에서 멈춘 장면 */
    still() {
      reset();
      for (let i = 0; i < 60; i++) step(1 / 60);
      castT = 0; lastCast = -9;
      cast();
      for (let i = 0; i < 24; i++) step(1 / 60);
      draw();
    },
  };
}
