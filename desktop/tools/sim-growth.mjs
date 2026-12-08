// 운영 엔진(engine.js) 그대로 하루씩 돌리는 성장 시뮬레이션.
// 가정: 매일 일정(보통 난이도) 6개 모두 체크, 보상형 광고 7회(기획서 설계값), 요일 던전 1시간, 필드 보스(터치 · 스킬 최대), 레이드(이길 수 있는 가장 높은 단계).
// 필드 사냥은 실시간 전투 대신 같은 공식(공격력 · 방어 · 공격 간격 · 생성 간격)으로 1시간씩 처치 수를 내서 battle/report 로 넣는다.
const R = process.argv[2] || new URL('../src/core', import.meta.url).pathname;
const { createInitialState, applyAction } = await import(`${R}/engine.js`);
const { heroStats, combatPower, powerBand } = await import(`${R}/progression.js`);
const { fieldStage, monsterStats, bossStats, FIELD_KILL_TARGET } = await import(`${R}/field-stages.js`);
const { JOBS, JOB_LEVELS, jobCost, CLASS_IDS } = await import(`${R}/jobs.js`);
const { SHOP, GEM_ORDER, BATTLE } = await import(`${R}/constants.js`);
const { SLOT_ORDER } = await import(`${R}/constants.js`);
const { killsPerMinuteByDamage } = await import(`${R}/idle-hunt.js`);

const HUNT_H = Number(process.env.HUNT_H ?? 24); // 하루 사냥 시간 (방치 포함). 12 = 하루 한 번 열기, 24 = 두 번 이상
const ADS = process.env.ADS !== '0';
const DAYS = Number(process.env.DAYS ?? 400);
const CLASS = process.env.CLASS || CLASS_IDS[0];
const QUIET = process.env.QUIET === '1';

let rngSeed = 12345;
const rnd = () => ((rngSeed = (rngSeed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);

const T0 = Date.UTC(2027, 0, 4, 0, 0) - 9 * 3600e3; // KST 월요일 0시
let s = createInitialState(T0, { seed: 'sim-1' });
const act = (type, payload, now) => {
  const r = applyAction(s, { type, payload }, { now });
  s = r.state;
  return r.events;
};
const tryAct = (type, payload, now) => { try { return act(type, payload, now); } catch (e) { return null; } };

// 일정 6개
for (let i = 0; i < 6; i++) act('daily/add', { title: `습관 ${i + 1}`, difficulty: 'normal', days: [0,1,2,3,4,5,6] }, T0 + 1000);

/** 장착 가장 좋게: 부위마다 전투력이 가장 높아지는 것 */
function equipBest(now) {
  for (const slot of SLOT_ORDER) {
    const cands = s.inventory.filter((it) => it.slot === slot).sort((a, b) => (b.level || 0) - (a.level || 0) || ['legendary','epic','rare','common'].indexOf(a.rarity) - ['legendary','epic','rare','common'].indexOf(b.rarity)).slice(0, 4);
    let best = combatPower(s), bestId = null;
    const cur = s.hero.equipment[slot];
    for (const it of cands) {
      if (it.id === cur) continue;
      const trial = structuredClone(s);
      try {
        const r = applyAction(trial, { type: 'item/equip', payload: { id: it.id } }, { now });
        const cp = combatPower(r.state);
        if (cp > best) { best = cp; bestId = it.id; }
      } catch { /* 레벨 제한 등 */ }
    }
    if (bestId) act('item/equip', { id: bestId }, now);
  }
  // 가방 정리: 장착 안 한 것 판매 (가방이 차면 보상이 자동 판매되므로 같은 효과)
  const worn = new Set(Object.values(s.hero.equipment));
  const sell = s.inventory.filter((it) => !worn.has(it.id) && !it.locked).map((it) => it.id);
  if (sell.length > 0) tryAct('item/sellBulk', { ids: sell }, now);
}

/** 1분 처치 수: 평타 + 스킬 1분 피해 ÷ 몬스터 체력 (나오는 수 이상은 못 잡는다) */
function kpm() {
  const st = heroStats(s);
  const stage = fieldStage(s.field.stage);
  const mons = stage.monsters;
  const spawn = (BATTLE.spawnRates.high.interval[0] + BATTLE.spawnRates.high.interval[1]) / 2;
  return killsPerMinuteByDamage(st, mons, spawn);
}

/** 보스를 90초 안에 잡을 수 있나 */
function canBeatBoss() {
  const st = heroStats(s);
  const stage = fieldStage(s.field.stage);
  const b = stage.boss;
  const crit = 1 + st.critChance * (st.critMult - 1);
  const dmg = Math.max(1, st.atk * st.attack.mult * crit - b.def * 0.5) * (1 + (st.bossBonus || 0));
  const cd = st.attack.cd / (1 + (st.aspd || 0));
  return b.hp / (dmg / cd) <= 90;
}

function adRewards(now) {
  if (!ADS) return;
  const n = s.field.stage;
  for (let i = 0; i < 5; i++) {
    s.hero.gold += 25 + 25 * n;
    const r = rnd();
    if (r < 0.01) { s.hero.gold += SHOP.goldChest.price; act('shop/buy', { key: 'goldChest' }, now); }
    else if (r < 0.09) { s.hero.gold += SHOP.chest.price; act('shop/buy', { key: 'chest' }, now); }
  }
  const g = GEM_ORDER[Math.floor(rnd() * 6)];
  s.gems[g] = (s.gems[g] || 0) + 15;
}

function tryJob(now) {
  const tier = s.job.path.length;
  if (tier >= 3 || s.hero.level < JOB_LEVELS[tier]) return null;
  const cur = s.job.path[tier - 1];
  const opts = Object.values(JOBS).filter((j) => j.tier === tier + 1 && (tier === 0 ? j.id === CLASS : j.parent === cur));
  for (const j of opts) {
    const r = tryAct('job/advance', { id: j.id }, now);
    if (r) return j;
  }
  return null;
}

/** 남는 골드: 다음 전직 비용은 남기고 장착 장비 강화 → 그래도 남으면 황금 상자 */
function spendGold(now) {
  const tier = s.job.path.length;
  const reserve = tier < 3 ? jobCost(Object.values(JOBS).find((j) => j.tier === tier + 1)).gold : 0;
  for (let guard = 0; guard < 200; guard++) {
    const free = s.hero.gold - reserve;
    if (free < 200) break;
    let did = false;
    for (const slot of SLOT_ORDER) {
      const id = s.hero.equipment[slot];
      if (!id) continue;
      const before = s.hero.gold;
      const r = tryAct('item/enhance', { id }, now);
      if (r && s.hero.gold >= reserve) { did = true; } else if (r) { break; }
      if (s.hero.gold - reserve < 200) break;
      void before;
    }
    if (!did) {
      if (free >= SHOP.goldChest.price) { act('shop/buy', { key: 'goldChest' }, now); did = true; }
      else break;
    }
  }
}

const log = [];
const milestones = {};
let stuckBossDays = 0;
for (let day = 0; day < DAYS; day++) {
  const D = T0 + day * 86400e3;
  // 아침: 일정 체크
  for (const d of s.dailies) tryAct('daily/toggle', { id: d.id }, D + 8 * 3600e3);
  // 광고
  adRewards(D + 9 * 3600e3);
  // 요일 던전 1시간
  if (tryAct('dungeon/enter', {}, D + 12 * 3600e3)) act('dungeon/leave', {}, D + 13 * 3600e3 + 1000);
  // 레이드: 이길 수 있는 가장 높은 단계
  const band = powerBand(combatPower(s));
  for (let t = band; t >= 1 && s.raid.tickets > 0; t--) {
    const t1 = D + 14 * 3600e3 + (band - t) * 120e3;
    if (!tryAct('raid/start', { tier: t }, t1)) continue;
    const ev = act('raid/finish', { taps: 300, skills: 4 }, t1 + 70e3) || [];
    if (ev.some((e) => e.type === 'raidResult' && e.win)) break;
  }
  // 필드 보스 21:00
  const fbOpen = D + 12 * 3600e3; // KST 21:00 = UTC 12:00
  if (tryAct('fieldBoss/enter', {}, fbOpen + 2000)) tryAct('fieldBoss/finish', { taps: 1500, skills: 20 }, fbOpen + 301e3);
  // 사냥: 1시간씩
  const huntStart = D + 15 * 3600e3;
  const stage0 = s.field.stage;
  for (let h = 0; h < HUNT_H; h++) {
    const now = huntStart + h * 3600e3;
    const k = kpm();
    const stage = fieldStage(s.field.stage);
    let kills = Math.floor((process.env.NOCAP ? k.byDamage : k.kills) * 60);
    const left = FIELD_KILL_TARGET - s.field.kills;
    kills = Math.min(kills, left);
    const kings = Math.floor(kills / 20);
    if (kills > 0) act('battle/report', { kills, fieldKills: kills, kings, coins: Math.round(kills * 1.5 * stage.coin), stage: s.field.stage }, now);
    if (s.field.kills >= FIELD_KILL_TARGET) {
      if (canBeatBoss()) act('battle/report', { kills: 1, fieldKills: 0, boss: s.field.stage, stage: s.field.stage }, now + 60e3);
    }
  }
  if (s.field.kills >= FIELD_KILL_TARGET && s.field.stage === stage0) stuckBossDays++;
  const end = D + 23.5 * 3600e3;
  equipBest(end);
  const job = tryJob(end);
  if (job) { milestones[`job${job.tier}`] = day + 1; equipBest(end); }
  spendGold(end);
  equipBest(end);
  for (const lv of [10, 30, 60]) if (!milestones[`lv${lv}`] && s.hero.level >= lv) milestones[`lv${lv}`] = day + 1;
  for (let n = 2; n <= 10; n++) if (!milestones[`st${n}`] && s.field.stage >= n) milestones[`st${n}`] = day + 1;
  if ((day + 1) % 7 === 0) {
    const k = kpm();
    log.push({ week: (day + 1) / 7, lv: s.hero.level, job: s.job.path.length, stage: s.field.stage, kills: s.field.kills, cp: combatPower(s), atk: heroStats(s).atk, dpm: Math.round(k.dmg), hp: Math.round(k.avgHp), kpm: Math.round(k.byDamage * 10) / 10, kpmCap: Math.round(k.kills * 10) / 10, gold: s.hero.gold, gems: GEM_ORDER.map((g) => s.gems[g] || 0).join('/') });
  }
  if (milestones.job3 && day > milestones.job3 + 7 && process.env.STOP3 !== '0') break;
}
if (!QUIET) for (const r of log) console.log(JSON.stringify(r));
console.log(JSON.stringify({ HUNT_H, ADS, milestones, stuckBossDays, final: { lv: s.hero.level, stage: s.field.stage, job: s.job.path } }));
