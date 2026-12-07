// 전직 모습: 2차 직업은 망토 색 + 등 문양(3×3)이 직업마다 다르고,
// 3차 직업은 2차 망토를 그대로 두르고 발밑에 직업마다 다른 빛깔의 오라(광원)가 깔린다.
// Windows 필드 · 패널(sprites.js 의 composeHero, battle.js 의 drawAura)과
// 안드로이드 네이티브 필드(sprites.json 의 jobs → PixelArt · FieldRenderer)가 같은 표를 쓴다.
import { JOBS, TIER_NAMES, hexToHsl, hslHex } from '../core/jobs.js';

/**
 * 2차 직업 망토: cape = 겉감, shade = 그늘, mark = 문양 색, emblem = 등 문양 (3×3, '#' = 칠한 칸), sign = 문양 이름
 */
export const JOB_CAPES = {
  knight:          { cape: '#3d6fd8', shade: '#24449a', mark: '#e6eaf0', emblem: ['###', '###', '.#.'], sign: '방패' },
  berserker:       { cape: '#c22a2a', shade: '#741717', mark: '#f3e2c0', emblem: ['#.#', '.#.', '#.#'], sign: '엇갈린 도끼' },
  swordmaster:     { cape: '#1f2a44', shade: '#121a2c', mark: '#9fe8ff', emblem: ['.#.', '.#.', '###'], sign: '검' },
  paladin:         { cape: '#eeeae0', shade: '#b9b2a0', mark: '#ffc83a', emblem: ['.#.', '###', '.#.'], sign: '성십자' },
  ranger:          { cape: '#3f8f4a', shade: '#255a2d', mark: '#b6f07a', emblem: ['.##', '###', '##.'], sign: '잎사귀' },
  sniper:          { cape: '#4a4f5a', shade: '#2b2e35', mark: '#ff4d6d', emblem: ['###', '#.#', '###'], sign: '과녁' },
  elementalarcher: { cape: '#1f8f9a', shade: '#135a62', mark: '#ffd447', emblem: ['#.#', '...', '#.#'], sign: '네 정령' },
  trapper:         { cape: '#8a5a2e', shade: '#573618', mark: '#e9d28a', emblem: ['#.#', '#.#', '###'], sign: '덫' },
  gunslinger:      { cape: '#8e2f4f', shade: '#561a2e', mark: '#ffd27a', emblem: ['#.#', '#.#', '#.#'], sign: '쌍총열' },
  cannonshooter:   { cape: '#6b7a2e', shade: '#424b1b', mark: '#c9d1e0', emblem: ['.#.', '###', '###'], sign: '포탄' },
  mechanic:        { cape: '#4f6378', shade: '#2f3c4a', mark: '#ff9f43', emblem: ['#.#', '###', '.#.'], sign: '렌치' },
  blaster:         { cape: '#d4541c', shade: '#8a3410', mark: '#ffe066', emblem: ['###', '.#.', '###'], sign: '폭약' },
  pyromancer:      { cape: '#5e1a1a', shade: '#3a0e0e', mark: '#ff7a3d', emblem: ['.#.', '.##', '###'], sign: '불꽃' },
  cryomancer:      { cape: '#6fb7e8', shade: '#3d7fae', mark: '#f4fbff', emblem: ['.#.', '#.#', '.#.'], sign: '얼음 결정' },
  electromancer:   { cape: '#5a3fb0', shade: '#36246e', mark: '#ffe14d', emblem: ['##.', '.#.', '.##'], sign: '번개' },
  necromancer:     { cape: '#22332a', shade: '#141f19', mark: '#9be15d', emblem: ['##.', '#..', '##.'], sign: '초승달' },
};

// 망토 겉감 · 그늘은 그 2차 직업 색(계열 근원색에서 조금 돈 색)을 천 색으로 어둡게 — 문양 · 문양 색은 직업마다 그대로
for (const [id, c] of Object.entries(JOB_CAPES)) {
  const [h, sat, l] = hexToHsl(JOBS[id].color);
  c.cape = hslHex(h, Math.min(1, sat * 0.85), Math.max(0.3, l - 0.2));
  c.shade = hslHex(h, Math.min(1, sat * 0.8), Math.max(0.16, l - 0.36));
}

/** 3차 직업 발밑 오라 빛깔 (64가지, 같은 2차 갈래 안에서는 확연히 다르게) */
export const JOB_AURAS = {
  guardian: '#8fb3ff', royalguard: '#ffd447', dragonknight: '#ff5a2a', crusader: '#f4f1ff',
  warlord: '#ffa22e', bloodrage: '#ff2a4a', barbarian: '#d9a441', deathbringer: '#9a5ae0',
  swordsaint: '#bff4ff', bladedancer: '#ff8fd0', samurai: '#ff5f6b', spellsword: '#b46cff',
  templar: '#ffb300', inquisitor: '#ff6a3d', holyknight: '#d8e6ff', saint: '#b8ffe0',
  windwalker: '#8affd8', beastmaster: '#ffa64d', pathfinder: '#ffe14d', sylvanguard: '#4cd98a',
  hawkeye: '#ffcc33', shadowsniper: '#7a5ae0', deadeye: '#ff4d6d', stormarrow: '#66e0ff',
  flamearrow: '#ff6a2a', frostarrow: '#9fe0ff', lightarrow: '#fff6a0', spiritweaver: '#d08bff',
  hunter: '#4fd4b0', venomstalker: '#a6f04a', bountyhunter: '#ffc61a', mastertrapper: '#ff8f3d',
  desperado: '#ff6b4a', trickster: '#ff6df0', duelist: '#e6ecff', peacemaker: '#8fffb0',
  artillery: '#ffb347', destroyer: '#ff3b3b', rocketeer: '#66ccff', siegebreaker: '#b0c4de',
  engineer: '#ffe066', mechapilot: '#7fc8ff', dronemaster: '#7fffe3', cyborg: '#ff3d7f',
  pyro: '#ff4a1c', demolisher: '#ffb35c', plasmagunner: '#c07bff', grenadier: '#6fdc8c',
  inferno: '#ff2d2d', phoenixcaller: '#ffc93b', meteormaster: '#ff4da6', lavalord: '#ff8a1f',
  blizzardmage: '#eaf6ff', icelord: '#5fb8ff', frostwitch: '#b9a8ff', glacier: '#7fffe8',
  thunderlord: '#ffd633', tempest: '#5f8bff', sparkwizard: '#e2ff6a', skywarden: '#a8f0ff',
  lich: '#9be15d', bonelord: '#efe6d2', soulreaper: '#7fe3ff', hexcaster: '#c04dff',
};

const NONE = Object.freeze({ tier: 0, cape: null, aura: null });

/** 직업 id → 모습 { tier, cape: 2차 망토(3차는 거쳐 온 2차 것) | null, aura: 3차 오라 빛깔 | null } */
export function jobLook(jobId) {
  const j = jobId ? JOBS[jobId] : null;
  if (!j) return NONE;
  const second = j.tier === 3 ? j.parent : j.tier === 2 ? j.id : null;
  return { tier: j.tier, cape: (second && JOB_CAPES[second]) || null, aura: j.tier === 3 ? JOB_AURAS[j.id] || null : null };
}

/** 오라 고리 점 · 빛 알갱이 개수 */
export const AURA_DOTS = 16;
export const AURA_MOTES = 4;

/**
 * 발밑 오라 모양 (도트 단위, 발밑 가운데 기준 · 위가 +y): 납작한 광원 + 천천히 도는 빛 고리 + 피어오르는 빛 알갱이.
 * 필드는 땅선이 화면 맨 아래라서 광원 · 고리 가운데를 발목 높이(y 2)에 둔다 (아래 반쪽이 잘리지 않게).
 * 광원 · 뒤쪽 고리는 용사 뒤에, 앞쪽 고리 · 빛 알갱이는 용사 앞에 그린다.
 * Windows 필드(battle.js) · 패널 초상(sprite-canvas.js)과 안드로이드 FieldRenderer.drawAura 가 같은 식을 쓴다.
 */
export function auraParts(t) {
  const pulse = 0.5 + 0.5 * Math.sin(t * 3);
  const dots = [];
  for (let k = 0; k < AURA_DOTS; k++) {
    const ang = t * 1.6 + (k * Math.PI * 2) / AURA_DOTS;
    const s = Math.sin(ang);
    dots.push({ x: Math.cos(ang) * 9, y: 2 + s * 2, a: 0.65 + 0.35 * Math.sin(ang * 2 + t * 4), front: s < 0 });
  }
  const motes = [];
  for (let k = 0; k < AURA_MOTES; k++) {
    const ph = (t * 0.7 + k / AURA_MOTES) % 1;
    motes.push({ x: Math.sin(k * 2.3 + t * 1.3) * 7, y: 2 + ph * 14, a: 1 - ph });
  }
  // 광원: 가운데 → 60% 지점(mid 배) → 가장자리 0 으로 옅어지는 타원
  return { glow: { y: 2.5, rx: 14, ry: 4.5, a: 0.8 + 0.2 * pulse, mid: 0.6 }, dots, motes };
}

/** '#rrggbb' + 불투명도 → 'rgba(...)' (광원 그라디언트 중간 색) */
export function rgba(hex, a) {
  const n = parseInt(hex.slice(1, 7), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${Math.max(0, Math.min(1, a))})`;
}

/** 이름 위에 붙이는 작은 직업 글씨 (예: 「3차 가디언」, 초보자는 「초보자」) */
export function jobTitle(jobId) {
  const j = jobId ? JOBS[jobId] : null;
  return j ? `${TIER_NAMES[j.tier]} ${j.name}` : '초보자';
}

/** 직업 글씨 색 (계열 색) */
export function jobTitleColor(jobId) {
  const j = jobId ? JOBS[jobId] : null;
  return j ? j.color : '#c9c3dd';
}
