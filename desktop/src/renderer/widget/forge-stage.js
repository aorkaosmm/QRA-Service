// 대장간 무대: 화덕 불빛 아래 모루 위 장비를 망치로 내리친다. 결과마다 빛·불꽃·연기.
// 가볍게: 작은 캔버스 하나, 화면에 붙어 있을 때만 그리고(초당 30번), 파티클은 60개까지.
import { spriteCanvas } from '../shared/sprite-canvas.js';
import { ITEM_ICONS, WEAPON_ICONS, itemIconPalette } from '../../shared/sprites.js';

const O = '#1a1423';
const ANVIL = [
  'oooooooooooooooooooo....',
  'oggggggggggggggggggggo..',
  '.oooGGGGGGGGGGGGGGGGGo..',
  '....ooGGGGGGGGGGGGGGo...',
  '......ooGGGGGGGGGGoo....',
  '........oGGGGGGGGo......',
  '........oGGGGGGGGo......',
  '.......oGGGGGGGGGGo.....',
  '......oGGGGGGGGGGGGo....',
  '......oooooooooooooo....',
];
const ANVIL_PAL = { o: O, g: '#cfd6e0', G: '#6a707f' };
const STUMP = ['..oooooooooooo..', '.obbbbbbbbbbbbo.', '.obBbbbbbbbBbbo.', '.obbbbbbbbbbbbo.', '.obbbBbbbbbbbbo.', 'oooooooooooooooo'];
const STUMP_PAL = { o: O, b: '#7a5232', B: '#5a3d26' };
const HAMMER = [
  '.oooooo.',
  'oMmmmmMo',
  'oMMMMMMo',
  '.oooooo.',
  '..oppo..',
  '..oppo..',
  '..oppo..',
  '..oppo..',
  '..oppo..',
  '..oppo..',
  '..oooo..',
];
const HAMMER_PAL = { o: O, M: '#7d8797', m: '#e6ebf2', p: '#8a5a33' };
const CUBE = ['.oooooo.', 'ollllllo', 'olccccCo', 'olccccCo', 'olccccCo', 'olccccCo', 'oCCCCCCo', '.oooooo.'];
const CUBE_PAL = {
  red: { o: O, l: '#ffb3c0', c: '#ff4d6d', C: '#b82a48' },
  black: { o: O, l: '#b46cff', c: '#3a3452', C: '#1c1830' },
};

const rand = (a, b) => a + Math.random() * (b - a);
const ease = (t) => 1 - (1 - t) * (1 - t);

function iconRows(item) {
  if (item.slot === 'weapon' && item.weaponType && item.weaponType !== 'sword') return WEAPON_ICONS[item.weaponType];
  return ITEM_ICONS[item.slot];
}

export class ForgeStage {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'fg-stage';
    this.ctx = this.canvas.getContext('2d');
    this.parts = [];
    this.item = null;
    this.glow = '#ffd447';
    this.t = 0;
    this.swing = null; // { t, hits, resolve }
    this.fx = null; // 결과 연출 { kind, t, color }
    this.shake = 0;
    this.flash = 0;
    this.running = false;
  }

  /** 다시 그린 화면의 자리(host)에 같은 캔버스를 옮겨 붙인다 (애니메이션이 끊기지 않게) */
  attach(host) {
    if (!host) return;
    host.appendChild(this.canvas);
    this.resize();
    this.start();
  }

  setItem(item, glow) {
    this.item = item;
    this.glow = glow || '#ffd447';
  }

  resize() {
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    const r = this.canvas.getBoundingClientRect();
    this.dpr = dpr;
    this.S = Math.max(2, Math.round(2 * dpr));
    this.canvas.width = Math.max(1, Math.round((r.width || 300) * dpr));
    this.canvas.height = Math.max(1, Math.round((r.height || 92) * dpr));
    this.W = this.canvas.width / this.S;
    this.H = this.canvas.height / this.S;
  }

  start() {
    if (this.running) return;
    this.running = true;
    let last = performance.now();
    let acc = 0;
    const loop = (now) => {
      if (!this.canvas.isConnected) { this.running = false; return; }
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      acc += dt;
      // 초당 30번만 그린다 (가볍게)
      if (acc >= 1 / 30) {
        this.update(acc);
        this.render();
        acc = 0;
      }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  /** 망치질: 두 번 내리치고, 두 번째로 맞는 순간 resolve */
  strike(kind = 'enhance') {
    return new Promise((resolve) => {
      if (kind === 'cube') {
        this.swing = { t: 0, kind, resolve, dur: 0.55 };
        return;
      }
      if (kind === 'break') {
        this.swing = { t: 0, kind, resolve, dur: 0.6 };
        return;
      }
      this.swing = { t: 0, kind, resolve, hits: kind === 'awaken' ? 1 : 2, dur: kind === 'awaken' ? 0.5 : 0.62 };
    });
  }

  /** 결과 연출: success · up · fail · drop · awaken · break · cube */
  result(kind, color) {
    this.fx = { kind, t: 0, color: color || this.glow };
    const c = this.anvilTop();
    if (kind === 'success' || kind === 'up' || kind === 'awaken' || kind === 'break') {
      this.flash = kind === 'up' ? 0.9 : 0.6;
      this.burst(c.x, c.y - 4, color || this.glow, kind === 'up' ? 26 : 16, 70);
      this.burst(c.x, c.y - 4, '#ffffff', 8, 50);
    } else if (kind === 'fail') {
      for (let i = 0; i < 10; i++) this.parts.push({ x: c.x + rand(-6, 6), y: c.y - rand(2, 6), vx: rand(-6, 6), vy: rand(-14, -6), life: rand(0.9, 1.4), t: 0, color: 'rgba(170,170,185,0.7)', size: 3, smoke: true });
    } else if (kind === 'drop') {
      this.flash = 0.5;
      this.shake = 0.5;
      this.burst(c.x, c.y - 4, '#ff4d6d', 12, 60);
    }
  }

  anvilTop() {
    return { x: Math.round(this.W * 0.5), y: Math.round(this.H - 16) };
  }

  burst(x, y, color, n, speed) {
    for (let i = 0; i < n; i++) {
      const a = rand(Math.PI * 1.05, Math.PI * 1.95);
      const v = rand(0.35, 1) * speed;
      this.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rand(0.35, 0.75), t: 0, color, size: 1, grav: true });
    }
    if (this.parts.length > 60) this.parts.splice(0, this.parts.length - 60);
  }

  update(dt) {
    this.t += dt;
    this.shake = Math.max(0, this.shake - dt * 2.5);
    this.flash = Math.max(0, this.flash - dt * 2.2);
    const sw = this.swing;
    if (sw) {
      sw.t += dt;
      const c = this.anvilTop();
      if (sw.kind === 'cube' || sw.kind === 'break') {
        if (sw.t >= sw.dur && sw.resolve) {
          sw.resolve();
          sw.resolve = null;
          this.shake = 0.35;
          this.burst(c.x, c.y - 4, sw.kind === 'cube' ? '#e1ccff' : '#7fe3ff', 10, 50);
        }
        if (sw.t >= sw.dur + 0.2) this.swing = null;
      } else {
        const per = sw.dur / sw.hits;
        const k = Math.floor(sw.t / per);
        if (k !== sw.k && k >= 1 && k <= sw.hits) {
          sw.k = k;
          // 내리친 순간: 불꽃 + 흔들림 + 번쩍
          this.burst(c.x + 2, c.y - 3, '#ffd447', 9, 60);
          this.burst(c.x + 2, c.y - 3, '#ff8a3a', 6, 45);
          this.shake = 0.3;
          this.flash = Math.max(this.flash, 0.35);
          if (k === sw.hits && sw.resolve) { sw.resolve(); sw.resolve = null; }
        }
        if (sw.t >= sw.dur + 0.25) this.swing = null;
      }
    }
    if (this.fx) {
      this.fx.t += dt;
      if (this.fx.t > 1.4) this.fx = null;
    }
    for (const p of this.parts) {
      p.t += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.grav) p.vy += 140 * dt;
      if (p.smoke) { p.vx *= 0.97; p.size += dt * 2; }
    }
    this.parts = this.parts.filter((p) => p.t < p.life);
    // 화덕 불티
    if (Math.random() < dt * 6) this.parts.push({ x: 13 + rand(-3, 3), y: this.H - 14, vx: rand(-3, 6), vy: rand(-26, -14), life: rand(0.6, 1.1), t: 0, color: '#ffb35c', size: 1 });
  }

  /** 빛(광원): 부드러운 원형 그라데이션 */
  light(x, y, r, color, alpha) {
    const { ctx, S } = this;
    const g = ctx.createRadialGradient(x * S, y * S, 0, x * S, y * S, r * S);
    g.addColorStop(0, color + Math.round(Math.max(0, Math.min(1, alpha)) * 255).toString(16).padStart(2, '0'));
    g.addColorStop(1, `${color}00`);
    ctx.fillStyle = g;
    ctx.fillRect((x - r) * S, (y - r) * S, r * 2 * S, r * 2 * S);
  }

  render() {
    const { ctx, S, W, H } = this;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = false;
    // 배경: 어두운 대장간 벽 + 돌바닥
    const bg = ctx.createLinearGradient(0, 0, 0, this.canvas.height);
    bg.addColorStop(0, '#1c120e');
    bg.addColorStop(1, '#2e1d14');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    for (let x = 0; x < W; x += 12) ctx.fillRect(x * S, 0, S, (H - 6) * S);
    ctx.fillStyle = '#3a2a20';
    ctx.fillRect(0, (H - 6) * S, this.canvas.width, 6 * S);
    const sx = this.shake ? Math.round(rand(-1, 1) * this.shake * 2) * S : 0;
    ctx.save();
    ctx.translate(sx, 0);

    // 화덕 (왼쪽) + 일렁이는 불빛
    const flick = 0.75 + Math.sin(this.t * 9) * 0.1 + Math.sin(this.t * 23) * 0.06;
    this.light(13, H - 12, 34 * flick, '#ff8a3a', 0.42);
    ctx.fillStyle = O;
    ctx.fillRect(2 * S, (H - 24) * S, 22 * S, 18 * S);
    ctx.fillStyle = '#5a4a44';
    ctx.fillRect(3 * S, (H - 23) * S, 20 * S, 16 * S);
    ctx.fillStyle = '#140a08';
    ctx.fillRect(7 * S, (H - 17) * S, 12 * S, 9 * S);
    for (let i = 0; i < 5; i++) {
      const fh = 3 + Math.round((Math.sin(this.t * 12 + i * 1.7) + 1) * 2);
      ctx.fillStyle = i % 2 ? '#ffd447' : '#ff6a2b';
      ctx.fillRect((8 + i * 2) * S, (H - 8 - fh) * S, 2 * S, fh * S);
    }

    // 모루 받침 + 모루
    const c = this.anvilTop();
    const stump = spriteCanvas(STUMP, STUMP_PAL, { scale: S, key: `fs-stump:${S}` });
    ctx.drawImage(stump, (c.x - 8) * S, (H - 11) * S);
    const anvil = spriteCanvas(ANVIL, ANVIL_PAL, { scale: S, key: `fs-anvil:${S}` });
    ctx.drawImage(anvil, (c.x - 12) * S, (H - 21) * S);

    // 장비 + 등급 빛
    if (this.item) {
      const glowA = 0.28 + Math.sin(this.t * 3) * 0.08 + this.flash * 0.6;
      this.light(c.x, c.y - 8, 16 + this.flash * 10, this.glow, glowA);
      let lift = 0;
      if (this.fx && (this.fx.kind === 'success' || this.fx.kind === 'up' || this.fx.kind === 'awaken')) lift = Math.round(Math.sin(Math.min(1, this.fx.t / 0.6) * Math.PI) * 6);
      const icon = spriteCanvas(iconRows(this.item), itemIconPalette(this.item.rarity), { scale: S, key: `fs-item:${this.item.slot}:${this.item.weaponType || ''}:${this.item.rarity}:${S}` });
      ctx.drawImage(icon, (c.x - 6) * S, (c.y - 13 - lift) * S);
      if (this.fx && this.fx.kind === 'drop') {
        ctx.fillStyle = `rgba(26,20,35,${Math.max(0, 1 - this.fx.t / 1.2)})`;
        ctx.fillRect((c.x - 1) * S, (c.y - 12) * S, S, 4 * S);
        ctx.fillRect(c.x * S, (c.y - 8) * S, S, 3 * S);
        ctx.fillRect((c.x + 1) * S, (c.y - 5) * S, S, 2 * S);
      }
    }

    // 결과 빛: 빛기둥 · 광선
    const f = this.fx;
    if (f && (f.kind === 'success' || f.kind === 'up' || f.kind === 'break')) {
      const a = Math.max(0, 1 - f.t / 1.3);
      const g = ctx.createLinearGradient(0, (c.y - 2) * S, 0, 0);
      g.addColorStop(0, `${f.color}${Math.round(a * 200).toString(16).padStart(2, '0')}`);
      g.addColorStop(1, `${f.color}00`);
      ctx.fillStyle = g;
      const bw = f.kind === 'up' ? 14 : 9;
      ctx.fillRect((c.x - bw / 2) * S, 0, bw * S, (c.y - 2) * S);
    }
    if (f && (f.kind === 'awaken' || f.kind === 'up')) {
      const a = Math.max(0, 1 - f.t / 1.4);
      ctx.save();
      ctx.translate(c.x * S, (c.y - 7) * S);
      ctx.rotate(f.t * 1.6);
      ctx.fillStyle = `${f.color}${Math.round(a * 120).toString(16).padStart(2, '0')}`;
      for (let i = 0; i < 8; i++) {
        ctx.rotate(Math.PI / 4);
        ctx.fillRect(0, -S, 26 * S, 2 * S);
      }
      ctx.restore();
    }

    // 망치 / 큐브 / 돌파 재료
    const sw = this.swing;
    if (sw && sw.kind === 'cube') {
      const p = Math.min(1, sw.t / sw.dur);
      const y = -10 + ease(p) * (c.y - 12 + 10);
      const pal = CUBE_PAL[sw.cubeKind || this.cubeKind || 'red'];
      const cube = spriteCanvas(CUBE, pal, { scale: S, key: `fs-cube:${this.cubeKind || 'red'}:${S}` });
      ctx.drawImage(cube, (c.x - 4) * S, y * S);
      this.light(c.x, y + 4, 10, pal.c, 0.4);
    } else if (sw && sw.kind === 'break') {
      const p = Math.min(1, sw.t / sw.dur);
      const x = 24 + ease(p) * (c.x - 6 - 24);
      if (this.matItem) {
        const icon = spriteCanvas(iconRows(this.matItem), itemIconPalette(this.matItem.rarity), { scale: S, key: `fs-item:${this.matItem.slot}:${this.matItem.weaponType || ''}:${this.matItem.rarity}:${S}` });
        ctx.globalAlpha = 1 - p * 0.6;
        ctx.drawImage(icon, x * S, (c.y - 13 - Math.sin(p * Math.PI) * 10) * S);
        ctx.globalAlpha = 1;
      }
      this.light(x + 6, c.y - 8, 10, '#7fe3ff', 0.5);
    } else {
      // 망치: 쉴 때는 오른쪽에 세워 두고, 내리칠 때 휘둘러 모루를 친다
      let ang = -0.2;
      if (sw) {
        const per = sw.dur / sw.hits;
        const local = (sw.t % per) / per;
        ang = sw.t >= sw.dur ? -0.2 : local < 0.55 ? -0.2 - (local / 0.55) * 0.35 : -0.55 - Math.min(1, (local - 0.55) / 0.15) * 1.1;
        if (sw.t < sw.dur && local >= 0.7) ang = -1.62 + (local - 0.7) / 0.3 * 0.4;
      }
      const ham = spriteCanvas(HAMMER, HAMMER_PAL, { scale: S, key: `fs-ham:${S}` });
      ctx.save();
      ctx.translate((c.x + 13) * S, (c.y - 8) * S);
      ctx.rotate(ang);
      ctx.drawImage(ham, -4 * S, -10 * S);
      ctx.restore();
    }

    // 파티클 (불티 · 불꽃 · 연기)
    for (const p of this.parts) {
      const a = Math.max(0, 1 - p.t / p.life);
      ctx.globalAlpha = p.smoke ? a * 0.6 : a;
      ctx.fillStyle = p.color;
      const sz = Math.max(1, Math.round(p.size));
      ctx.fillRect(Math.round(p.x) * S, Math.round(p.y) * S, sz * S, sz * S);
    }
    ctx.globalAlpha = 1;
    ctx.restore();

    // 내리친 순간 번쩍 (모루 주변만)
    if (this.flash > 0.02) this.light(c.x, c.y - 6, 30, this.fx && this.fx.kind === 'drop' ? '#ff4d6d' : '#fff3c4', this.flash * 0.7);
  }
}
