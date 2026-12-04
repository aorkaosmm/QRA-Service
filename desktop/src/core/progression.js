// 레벨·경험치·능력치 계산.
// 최종 능력치 = 레벨 기본값 + 장비(강화 · 잠재 포함) → 직업 보너스 · 퍼센트 옵션(잠재 · 장비 옵션 · 세트 · 패시브)을 곱한다.

import { xpToNext, SLOT_ORDER, POWER_BANDS } from './constants.js';
import { jobBonus, currentJob, jobSkill, classWeapon } from './jobs.js';
import { effectiveStats, potPercents } from './forge.js';
import { gearMods, activeSets, weaponTypeOf } from './items.js';
import { jobKit, attackOf, tunedAutos, fightKit } from './skills.js';
import { sumMods, capped } from './mods.js';

export function equippedItems(state) {
  const byId = new Map(state.inventory.map((it) => [it.id, it]));
  const out = {};
  for (const slot of SLOT_ORDER) {
    const id = state.hero.equipment[slot];
    out[slot] = id ? byId.get(id) || null : null;
  }
  return out;
}

/** 레벨 + 장비 + 직업 스킬로 계산한 최종 능력치 */
export function heroStats(state) {
  const { level, xp } = state.hero;
  const gear = equippedItems(state);
  const items = Object.values(gear);
  // 장비 능력치는 강화·돌파·각성·잠재(고정 수치)까지 반영
  const sum = { atk: 0, def: 0, hp: 0, luck: 0 };
  for (const it of items) {
    if (!it) continue;
    const e = effectiveStats(it);
    sum.atk += e.atk;
    sum.def += e.def;
    sum.hp += e.hp;
    sum.luck += e.luck;
  }
  // 직업 보너스(전직 경로 합) · 잠재능력 · 장비 옵션 · 세트 효과 · 패시브를 비율로 곱한다
  const path = state.job ? state.job.path : [];
  const jb = jobBonus(path);
  const pp = potPercents(items);
  const kit = jobKit(path);
  const mods = sumMods(gearMods(items), kit.passive, pp);
  const pct = (k) => capped(k, mods[k] || 0) / 100;
  const elem = (mods.fire || 0) + (mods.cold || 0) + (mods.lightning || 0);
  const luck = Math.round((sum.luck * (1 + jb.luck) + jb.luck * 30) * (1 + pct('luckPct')));
  const critChance = Math.min(0.7, 0.05 + luck * 0.006 + pct('crit'));
  const critMult = 1.8 + pct('critDmg');
  const aspd = pct('aspd');
  const cdr = pct('cdr');
  const skillDmg = pct('skillDmg');
  const multicast = pct('multicast');
  const autos = tunedAutos(kit.autos, { cdr, skillDmg });
  const base = attackOf(classWeapon(path) || weaponTypeOf(gear.weapon) || 'sword');
  const range = pct('range');
  const out = {
    level,
    xp,
    xpNext: xpToNext(level),
    maxHp: Math.round((100 + (level - 1) * 15 + sum.hp) * (1 + jb.hp + pct('hpPct'))),
    atk: Math.round((6 + (level - 1) * 2 + sum.atk + elem) * (1 + jb.atk + pct('atkPct'))),
    def: Math.round((2 + (level - 1) + sum.def) * (1 + jb.def + pct('defPct'))),
    luck,
    job: currentJob(path),
    skill: jobSkill(path),
    critChance,
    critMult,
    dropBonus: Math.min(0.45, luck * 0.004 + pct('drop')),
    goldBonus: pct('gold'),
    xpBonus: pct('xp'),
    bossBonus: pct('boss'),
    // 전투 옵션 (필드 · 보스전)
    aspd,
    cdr,
    skillDmg,
    multicast,
    range,
    leech: pct('leech'),
    regen: pct('regen'),
    dodge: pct('dodge'),
    onKill: pct('onKill'),
    move: pct('move'),
    elem: { fire: mods.fire || 0, cold: mods.cold || 0, lightning: mods.lightning || 0 },
    /** 기본 공격: 무기(직업 계열) · 사거리(사거리 옵션 반영) */
    attack: { ...base, range: Math.round(base.range * (1 + (base.kind === 'melee' ? 0 : range))) },
    /** 자동 시전 스킬 (차수 순, 재사용 대기 · 피해 배율에 옵션 반영) */
    autos,
    passives: kit.passives,
    /** 장비 옵션 · 세트 · 패시브를 모두 더한 값 (화면 표시용) */
    mods,
    sets: activeSets(items),
    gear,
  };
  out.kit = fightKit(out);
  return out;
}

/** 경험치 추가. 레벨업 시 onLevel(level) 호출 */
export function addXp(hero, amount, onLevel) {
  hero.xp += amount;
  while (hero.xp >= xpToNext(hero.level)) {
    hero.xp -= xpToNext(hero.level);
    hero.level += 1;
    if (onLevel) onLevel(hero.level);
  }
}

/** 경험치 회수(체크 해제). 필요하면 레벨이 내려간다 */
export function removeXp(hero, amount) {
  hero.xp -= amount;
  while (hero.xp < 0 && hero.level > 1) {
    hero.level -= 1;
    hero.xp += xpToNext(hero.level);
  }
  if (hero.xp < 0) hero.xp = 0;
}

/** 전투력: 능력치를 한 숫자로 (랭킹·던전·레이드 단계 기준) */
export function powerFromStats(st) {
  return Math.round(st.atk * 4 + st.def * 5 + st.maxHp * 0.8 + st.luck * 3 + st.level * 10);
}

export function combatPower(state) {
  return powerFromStats(heroStats(state));
}

/** 전투력 단계 1~10 */
export function powerBand(cp) {
  let band = 1;
  for (let i = 0; i < POWER_BANDS.length; i++) if (cp >= POWER_BANDS[i]) band = i + 1;
  return band;
}

/** 다음 단계까지 진행률 (0~1, 10단계는 1) */
export function bandProgress(cp) {
  const b = powerBand(cp);
  if (b >= POWER_BANDS.length) return { band: b, next: null, ratio: 1 };
  const lo = POWER_BANDS[b - 1];
  const hi = POWER_BANDS[b];
  return { band: b, next: hi, ratio: Math.max(0, Math.min(1, (cp - lo) / (hi - lo))) };
}
