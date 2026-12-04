// 상자 개봉 무대: 상자가 떨어져 흔들리고(틈새로 등급 빛이 새어 나옴) 뚜껑이 열리면
// 번쩍임 · 빛기둥(영웅/전설) · 회전 광선 · 불꽃 속에서 장비가 떠오른다.
// 도트 그림(정수 배율) + 더하기 합성 광원. 화면에 붙어 있을 때만 초당 30번 그린다.
import { spriteCanvas } from '../shared/sprite-canvas.js';
import {
  ITEM_ICONS, WEAPON_ICONS, itemIconPalette, CHEST_CLOSED, CHEST_OPEN_TALL, CHEST_PALETTE, CHEST_GOLD_PALETTE, CHEST_RAID_PALETTE,
} from '../../shared/sprites.js';

export const RARITY_GLOW = { common: '#d6dbe4', rare: '#4aa8ff', epic: '#c07bff', legendary: '#ffb52e' };
const RANK = { common: 0, rare: 1, epic: 2, legendary: 3 };
const CHEST_PALS = { wood: CHEST_PALETTE, gold: CHEST_GOLD_PALETTE, raid: CHEST_RAID_PALETTE };
/** 등급이 높을수록 오래 흔들린다 (기대감) */
const SHAKE_SEC = { common: 0.55, rare: 0.7, epic: 0.9, legendary: 1.1 };
const DROP_SEC = 0.32;

const rand = (a, b) => a + Math.random() * (b - a);
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const hexA = (hex, a) => `${hex}${Math.round(clamp01(a) * 255).toString(16).padStart(2, '0')}`;

/** 가장 높은 등급 */
export function bestRarity(items) {
  let best = 'common';
  for (const it of items) if (it && RANK[it.rarity] > RANK[best]) best = it.rarity;
  return best;
}

function iconRows(item) {
  if (item.slot === 'weapon' && item.weaponType && item.weaponType !== 'sword') return WEAPON_ICONS[item.weaponType];
  return ITEM_ICONS[item.slot];
}

export class ChestStage {
  /**
   * @param {{ kind?: 'wood'|'gold'|'raid', items: object[], gold?: number, reduced?: boolean, onOpen?: Function, onReveal?: Function }} o
   */
  constructor({ kind = 'wood', items = [], gold = 0, reduced = false, onOpen = null, onReveal = null } = {}) {
    this.kind = CHEST_PALS[kind] ? kind : 'wood';
    this.items = items.filter(Boolean).slice(0, 4);
    this.best = bestRarity(this.items);
    this.color = RARITY_GLOW[this.best];
    this.gold = gold;
    this.onOpen = onOpen;
    this.onReveal = onReveal;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'co-canvas';
    this.ctx = this.canvas.getContext('2d');
    this.parts = [];
    this.t = 0;
    this.openAt = DROP_SEC + SHAKE_SEC[this.best];
    this.opened = false;
    this.revealed = false;
    this.flash = 0;
    this.running = false;
    // 움직임 줄이기: 바로 열린 모습
    if (reduced) this.t = this.openAt + 0.8;
  }

  attach(host) {
    host.appendChild(this.canvas);
    this.resize();
    if (this.t >= this.openAt) this.doOpen(true);
    this.start();
  }

  /** 화면 크기 그대로 (창이 커지는 연출 중에도 늘어나 흐려지지 않게 배치 크기 clientWidth 를 쓴다) */
  size() {
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    return { dpr, w: Math.max(1, Math.round((this.canvas.clientWidth || 280) * dpr)), h: Math.max(1, Math.round((this.canvas.clientHeight || 150) * dpr)) };
  }

  resize() {
    const { dpr, w, h } = this.size();
    // 도트 하나 = 화면 2px (불꽃 · 빛 조각은 잘게), 상자 · 장비 그림은 정수 배로 키운다
    this.P = Math.max(2, Math.round(2 * dpr));
    this.canvas.width = w;
    this.canvas.height = h;
    this.W = w / this.P;
    this.H = h / this.P;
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
      if (acc >= 1 / 30) {
        const z = this.size();
        if (z.w !== this.canvas.width || z.h !== this.canvas.height) this.resize();
        this.update(acc);
        this.render();
        acc = 0;
      }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  /** 눌러서 바로 열기 */
  skip() {
    if (this.opened) return;
    this.t = this.openAt;
    this.doOpen(false);
  }

  /** 상자 바닥 가운데 (도트 좌표, y 는 위에서 아래로) */
  base() {
    return { x: Math.round(this.W / 2), y: Math.round(this.H - 7) };
  }

  /** 상자 그림 배율 · 높이 (닫힘 11줄, 열림 14줄 · 아래 맞춤), 열린 상자 안쪽(빛) 줄, 장비가 떠 있는 높이 */
  layout() {
    const b = this.base();
    const k = this.H >= 60 ? 3 : 2;
    const closedTop = b.y - CHEST_CLOSED.length * k + 1;
    const openTop = b.y - CHEST_OPEN_TALL.length * k + 1;
    const mouth = openTop + 5 * k; // 열린 상자 안쪽 (빛나는 두 줄)
    const ik = this.H >= 60 ? 2 : 1;
    const size = 12 * ik;
    // 장비는 안쪽에서 솟아 젖혀진 뚜껑 앞에 뜬다 (아래쪽이 입구 바로 위)
    const restY = Math.max(size / 2 + 2, mouth - 2 - size / 2);
    return { b, k, closedTop, openTop, mouth, ik, size, restY };
  }

  doOpen(quiet) {
    if (this.opened) return;
    this.opened = true;
    const { b, mouth } = this.layout();
    if (!quiet) {
      this.flash = 1;
      const n = 18 + RANK[this.best] * 12;
      this.burst(b.x, mouth, this.color, n, 70);
      this.burst(b.x, mouth, '#ffffff', 10, 50);
      if (this.gold) this.burst(b.x, mouth, '#ffd447', 12, 60);
    }
    if (this.onOpen) this.onOpen(quiet);
  }

  burst(x, y, color, n, speed) {
    for (let i = 0; i < n; i++) {
      const a = rand(Math.PI * 1.05, Math.PI * 1.95);
      const v = rand(0.3, 1) * speed;
      this.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rand(0.5, 1.1), t: 0, color, size: Math.random() < 0.25 ? 2 : 1, grav: 70, add: true });
    }
    if (this.parts.length > 140) this.parts.splice(0, this.parts.length - 140);
  }

  update(dt) {
    this.t += dt;
    this.flash = Math.max(0, this.flash - dt * 2.6);
    const b = this.base();
    if (!this.opened && this.t >= this.openAt) this.doOpen(false);
    // 착지 먼지
    if (!this.landed && this.t >= DROP_SEC) {
      this.landed = true;
      if (this.t < DROP_SEC + 0.2) {
        for (let i = 0; i < 8; i++) this.parts.push({ x: b.x + rand(-12, 12), y: b.y, vx: rand(-14, 14), vy: rand(-8, -2), life: rand(0.35, 0.6), t: 0, color: 'rgba(200,190,210,0.55)', size: 2, smoke: true });
      }
    }
    const L = this.layout();
    // 흔들리는 동안 틈새에서 빛 조각이 샌다 (높은 등급일수록 많이)
    if (!this.opened && this.t > DROP_SEC && Math.random() < dt * (4 + RANK[this.best] * 6)) {
      this.parts.push({ x: b.x + rand(-5, 5) * L.k, y: L.closedTop + 4 * L.k, vx: rand(-6, 6), vy: rand(-26, -12), life: rand(0.4, 0.8), t: 0, color: this.color, size: 1, add: true });
    }
    // 열린 뒤: 장비 주변 반짝임 · 안쪽에서 피어오르는 빛 알갱이
    if (this.opened && Math.random() < dt * 12) {
      const spread = Math.max(14, (this.items.length - 1) * 16 + 14);
      this.parts.push({ x: b.x + rand(-spread, spread), y: L.restY + rand(-L.size * 0.7, L.size * 0.7), vx: 0, vy: rand(-7, -3), life: rand(0.5, 0.9), t: 0, color: Math.random() < 0.5 ? '#ffffff' : this.color, size: 1, add: true, twinkle: true });
    }
    if (this.opened && Math.random() < dt * 10) {
      this.parts.push({ x: b.x + rand(-4.5, 4.5) * L.k, y: L.mouth, vx: rand(-3, 3), vy: rand(-30, -16), life: rand(0.5, 1), t: 0, color: this.color, size: 1, add: true });
    }
    if (this.opened && !this.revealed && this.t >= this.openAt + 0.45) {
      this.revealed = true;
      if (this.onReveal) this.onReveal();
    }
    for (const p of this.parts) {
      p.t += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.grav) p.vy += p.grav * dt;
      if (p.smoke) { p.vx *= 0.92; p.size += dt * 3; }
    }
    this.parts = this.parts.filter((p) => p.t < p.life);
  }

  /** 광원: 더하기 합성 원형 그라데이션 */
  light(x, y, r, color, alpha) {
    if (alpha <= 0.01 || r <= 0) return;
    const { ctx, P } = this;
    const g = ctx.createRadialGradient(x * P, y * P, 0, x * P, y * P, r * P);
    g.addColorStop(0, hexA(color, alpha));
    g.addColorStop(1, hexA(color, 0));
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = g;
    ctx.fillRect((x - r) * P, (y - r) * P, r * 2 * P, r * 2 * P);
    ctx.globalCompositeOperation = 'source-over';
  }

  sprite(rows, pal, k, key) {
    return spriteCanvas(rows, pal, { scale: this.P * k, key: `cs:${key}:${this.P * k}` });
  }

  render() {
    const { ctx, P, W, H } = this;
    const cw = this.canvas.width;
    const ch = this.canvas.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = false;
    // 배경: 어두운 보물 창고 + 바닥
    const bg = ctx.createLinearGradient(0, 0, 0, ch);
    bg.addColorStop(0, '#120d1d');
    bg.addColorStop(1, '#251a36');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, cw, ch);
    const b = this.base();
    ctx.fillStyle = '#1a1328';
    ctx.fillRect(0, (b.y + 1) * P, cw, ch);
    ctx.fillStyle = '#3a2d52';
    ctx.fillRect(0, (b.y + 1) * P, cw, P);

    const t = this.t;
    const pal = CHEST_PALS[this.kind];
    const { k, closedTop, openTop, mouth, ik, size, restY } = this.layout();
    const cwArt = 12 * k;
    const since = t - this.openAt;

    // 상자 위치: 떨어지기 → 흔들리기 → 열림 (열리는 순간 살짝 튀어 오른다)
    let dx = 0;
    let dy = 0;
    if (t < DROP_SEC) {
      const u = t / DROP_SEC;
      dy = -Math.round((1 - u * u) * (b.y + 4));
    } else if (!this.opened) {
      const u = clamp01((t - DROP_SEC) / (this.openAt - DROP_SEC));
      const amp = 0.4 + u * 1.6;
      dx = Math.round(Math.sin(t * 42) * amp);
      if (u > 0.7) dy = -Math.round(Math.abs(Math.sin(t * 18)) * (u - 0.7) * 10);
    } else if (since < 0.14) {
      dy = -Math.round(Math.sin((since / 0.14) * Math.PI) * k);
    }
    const x0 = b.x - cwArt / 2 + dx;
    const top = (this.opened ? openTop : closedTop) + dy;

    // 바닥 그림자
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    const sw = Math.max(6, cwArt + 4 - Math.round(Math.abs(dy) * 0.4));
    ctx.fillRect((b.x - sw / 2) * P, (b.y + 1) * P, sw * P, P);

    // 열린 뒤: 빛기둥(영웅 · 전설) · 회전 광선 · 안쪽에서 솟는 빛
    if (this.opened) {
      const fade = clamp01(since / 0.25);
      const pulse = 0.8 + Math.sin(t * 5) * 0.12;
      if (RANK[this.best] >= 2) {
        const bw = (this.best === 'legendary' ? 5 : 3.5) * k;
        const g = ctx.createLinearGradient(0, mouth * P, 0, 0);
        g.addColorStop(0, hexA(this.color, 0.55 * fade * pulse));
        g.addColorStop(1, hexA(this.color, 0));
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = g;
        ctx.fillRect((b.x - bw / 2) * P, 0, bw * P, mouth * P);
        ctx.fillRect((b.x - bw / 4) * P, 0, (bw / 2) * P, mouth * P);
        ctx.globalCompositeOperation = 'source-over';
      }
      // 회전 광선 (장비 뒤)
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.translate(b.x * P, restY * P);
      ctx.rotate(t * 0.9);
      const rays = 10;
      for (let i = 0; i < rays; i++) {
        ctx.rotate((Math.PI * 2) / rays);
        const len = (size * 1.5 + 10 + RANK[this.best] * 8) * P;
        const g = ctx.createLinearGradient(0, 0, len, 0);
        g.addColorStop(0, hexA(this.color, 0.3 * fade));
        g.addColorStop(1, hexA(this.color, 0));
        ctx.fillStyle = g;
        ctx.fillRect(0, -1.5 * P, len, 3 * P);
      }
      ctx.restore();
      ctx.globalCompositeOperation = 'source-over';
      // 상자 안쪽에서 위로 퍼지는 빛
      this.light(b.x, mouth, 9 * k, this.color, 0.6 * fade * pulse);
    }

    // 상자 (열리면 뚜껑이 뒤로 젖혀진 그림)
    const squash = this.landed && t - DROP_SEC < 0.1 && t >= DROP_SEC;
    const chest = this.sprite(this.opened ? CHEST_OPEN_TALL : CHEST_CLOSED, pal, k, `${this.kind}:${this.opened ? 1 : 0}`);
    if (squash) ctx.drawImage(chest, (x0 - k / 2) * P, (top + k) * P, chest.width + k * P, chest.height - k * P);
    else ctx.drawImage(chest, x0 * P, top * P);

    // 흔들리는 동안: 뚜껑 틈새로 새는 빛 (점점 밝게)
    if (!this.opened && t > DROP_SEC) {
      const u = clamp01((t - DROP_SEC) / (this.openAt - DROP_SEC));
      const seamY = top + 4 * k;
      const flick = 0.75 + Math.sin(t * 30) * 0.25;
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = hexA(this.color, (0.3 + u * 0.7) * flick);
      ctx.fillRect((x0 + 1) * P, seamY * P, (cwArt - 2) * P, P);
      ctx.globalCompositeOperation = 'source-over';
      this.light(b.x + dx, seamY, 4 * k + u * 10, this.color, (0.15 + u * 0.45) * flick);
    }
    // 열린 상자 안쪽: 빛으로 가득
    if (this.opened) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = hexA(this.color, 0.85);
      ctx.fillRect((x0 + k) * P, (top + 5 * k) * P, (cwArt - 2 * k) * P, 2 * k * P);
      ctx.fillStyle = hexA('#ffffff', 0.35);
      ctx.fillRect((x0 + 2 * k) * P, (top + 5 * k + 1) * P, (cwArt - 4 * k) * P, k * P);
      ctx.globalCompositeOperation = 'source-over';
    }

    // 장비: 상자 안에서 솟아올라 뚜껑 앞에 둥실 (여러 개면 부채꼴, 입구 아래는 가려 안에서 나오는 것처럼)
    if (this.opened) {
      const n = this.items.length;
      const gap = n > 1 ? Math.min(size + 6, Math.floor((this.W - size - 8) / (n - 1))) : 0;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, cw, (top + 6 * k) * P);
      ctx.clip();
      this.items.forEach((it, i) => {
        const rise = clamp01((since - i * 0.12) / 0.5);
        if (rise <= 0) return;
        const ease = 1 - (1 - rise) * (1 - rise);
        const off = i - (n - 1) / 2;
        const tx = b.x + off * gap;
        const ty = restY + Math.abs(off) * 2;
        const fromY = mouth + size / 2;
        const bob = rise >= 1 ? Math.round(Math.sin(t * 3 + i) * 1.5) : 0;
        const cx = Math.round(b.x + (tx - b.x) * ease);
        const cy = Math.round(fromY + (ty - fromY) * ease) + bob;
        const glow = RARITY_GLOW[it.rarity] || this.color;
        this.light(cx, cy, size * 0.95, glow, 0.55 * ease);
        const icon = this.sprite(iconRows(it), itemIconPalette(it.rarity), ik, `it:${it.slot}:${it.weaponType || ''}:${it.rarity}`);
        ctx.globalAlpha = Math.max(0.35, ease);
        ctx.drawImage(icon, Math.round(cx - size / 2) * P, Math.round(cy - size / 2) * P);
        ctx.globalAlpha = 1;
      });
      ctx.restore();
    }

    // 파티클 (빛 조각 · 불꽃 · 먼지)
    for (const p of this.parts) {
      const a = Math.max(0, 1 - p.t / p.life);
      if (p.twinkle && Math.floor(p.t * 14) % 2 === 1) continue;
      ctx.globalAlpha = p.smoke ? a * 0.6 : a;
      if (p.add) ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = p.color;
      const sz = Math.max(1, Math.round(p.size));
      ctx.fillRect(Math.round(p.x) * P, Math.round(p.y) * P, sz * P, sz * P);
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.globalAlpha = 1;

    // 열리는 순간 번쩍
    if (this.flash > 0.02) {
      this.light(b.x, mouth, Math.max(W, H), '#ffffff', this.flash * 0.75);
      this.light(b.x, mouth, 14 * k, this.color, this.flash);
    }
  }
}
