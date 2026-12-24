// 운영 엔진(engine.js) 그대로 하루씩 돌리는 성장 시뮬레이션.
// 가정: 매일 일정(보통 난이도) 6개 모두 체크, 보상형 광고 7회(기획서 설계값), 요일 던전 1시간, 필드 보스(터치 · 스킬 최대), 레이드(이길 수 있는 가장 높은 단계).
// 사냥터는 방치형: 엔진이 1시간마다(system/tick) 1분 피해(평타 + 스킬) ÷ 몬스터 체력으로 24시간 사냥을 정산한다 (화면에서 더 잡는 몫은 넣지 않는다 = 최소 기준).
// 하루 3번(아침 · 점심 · 밤) 앱을 열어 장비 정리 · 전직 · 강화를 한다.
// TUNE='{"hpMult":[..],"target":[..],"xpPer100":[..]}' 로 사냥터 조정값을 바꿔 돌릴 수 있다.
import { appendFileSync } from 'node:fs';
if (process.env.ITEM_POWER) globalThis.__ITEM_POWER__ = Number(process.env.ITEM_POWER);
const R = process.argv[2] || new URL('../src/core', import.meta.url).pathname;
const { createInitialState, applyAction } = await import(`${R}/engine.js`);
const { heroStats, combatPower, powerBand, gearScore, growthScore } = await import(`${R}/progression.js`);
const { fieldStage, applyFieldTuning, FIELD_TUNING } = await import(`${R}/field-stages.js`);
if (process.env.TUNE) applyFieldTuning(JSON.parse(process.env.TUNE));
const { JOBS, JOB_LEVELS, jobCost, CLASS_IDS, classWeapon } = await import(`${R}/jobs.js`);
const { weaponTypeOf } = await import(`${R}/items.js`);
const { xpToNext } = await import(`${R}/constants.js`);
/** 지금까지 얻은 경험치 합 */
const totalXp = () => { let t = s.hero.xp; for (let L = 1; L < s.hero.level; L++) t += xpToNext(L); return t; };
/** 경험치를 어디서 얻었나 (행동 종류별) */
const xpFrom = {};
const { GEM_ORDER } = await import(`${R}/constants.js`);
const { SLOT_ORDER } = await import(`${R}/constants.js`);
const { killsPerMinuteByDamage } = await import(`${R}/idle-hunt.js`);
const SK = await import(`${R}/sockets.js`);
const { craftCost } = process.env.CRAFT ? await import(`${R}/craft.js`) : {};
const SOCKETS = process.env.SOCKETS !== '0';
const SOCK_SHARE = Number(process.env.SOCK_SHARE ?? 0.4);
let sockFund = 0, lastGold = 0;
const RANK = { common: 0, uncommon: 1, rare: 2, epic: 3, legendary: 4 };
/** 다음 전직에 필요한 보석 조각을 아직 못 모았나 (모으는 동안은 보석 조각이 드는 강화 · 돌파 · 각성 · 보석 만들기를 쉰다) */
function saveGemsForJob() {
  const tier = s.job.path.length;
  if (tier >= 3 || s.hero.level < JOB_LEVELS[tier] - 15) return false;
  const cur = s.job.path[tier - 1];
  const next = Object.values(JOBS).find((j) => j.tier === tier + 1 && (tier === 0 ? j.id === CLASS : j.parent === cur));
  if (!next) return false;
  return Object.entries(jobCost(next).gems).some(([g, n]) => (s.gems[g] || 0) < n + 10);
}
const ENHANCE = process.env.ENHANCE !== '0';

const ADS = process.env.ADS !== '0';
const DAYS = Number(process.env.DAYS ?? 600);
const CLASS = process.env.CLASS || CLASS_IDS[0];
const QUIET = process.env.QUIET === '1';
/** 나만의 보상: none · good · great · best (매일 그 단계) · auto (골드의 10% 안에서 가장 높은 단계) */
const MYREW = process.env.MYREW || 'auto';
const MY_COST = { good: 100, great: 1000, best: 5000 };
const myChests = { used: 0, chests: 0, gold: 0 };
function myReward(now) {
  if (MYREW === 'none') return;
  let tier = MYREW;
  if (MYREW === 'auto') tier = ['best', 'great', 'good'].find((t) => MY_COST[t] <= s.hero.gold * 0.1) || (s.hero.gold >= 100 ? 'good' : null);
  const r = tier && s.rewards.find((x) => x.tier === tier);
  if (!r || s.hero.gold < MY_COST[tier]) return;
  const ev = tryAct('reward/buy', { id: r.id }, now);
  if (!ev) return;
  myChests.used += 1; myChests.gold += MY_COST[tier];
  if (ev.some((e) => e.type === 'reward' && e.source === 'reward')) myChests.chests += 1;
  (myChests[tier] ||= 0); myChests[tier] += 1;
}

let rngSeed = 12345;
const rnd = () => ((rngSeed = (rngSeed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);

const T0 = Date.UTC(2027, 0, 4, 0, 0) - 9 * 3600e3; // KST 월요일 0시
let s = createInitialState(T0, { seed: 'sim-1' });
const act = (type, payload, now) => {
  // 시간이 흐른 몫(방치 사냥)은 먼저 tick 으로 떼어 낸다
  if (type !== 'system/tick') act('system/tick', {}, now);
  const x0 = totalXp();
  const r = applyAction(s, { type, payload }, { now });
  s = r.state;
  const k = type.split('/')[0] === 'system' ? 'field' : type.startsWith('ad/') ? type : type.split('/')[0];
  xpFrom[k] = (xpFrom[k] || 0) + totalXp() - x0;
  return r.events;
};
const tryAct = (type, payload, now) => { try { return act(type, payload, now); } catch (e) { if (!e || e.name !== 'ActionError') throw e; return null; } };

// 일정 6개
for (let i = 0; i < 6; i++) act('daily/add', { title: `습관 ${i + 1}`, difficulty: 'normal', days: [0,1,2,3,4,5,6] }, T0 + 1000);

const GEAR = process.env.GEAR !== '0';
const bought = { n: 0, gold: 0 };
/** 상인에게서 전투력이 2% 넘게 오르는 물건을 산다 (가진 골드의 절반까지) */
function shopGear(now) {
  act('system/tick', {}, now);
  const need = classWeapon(s.job.path);
  for (let i = 0; i < s.gearShop.items.length; i++) {
    const g = s.gearShop.items[i];
    if (g.sold || g.price > s.hero.gold * 0.5) continue;
    if (g.item.slot === 'weapon' && need && weaponTypeOf(g.item) !== need) continue;
    const trial = { ...s, inventory: [...s.inventory, g.item], hero: { ...s.hero, equipment: { ...s.hero.equipment, [g.item.slot]: g.item.id } } };
    if (combatPower(trial) < combatPower(s) * 1.02) continue;
    if (tryAct('gearShop/buy', { i, id: g.item.id }, now)) { bought.n += 1; bought.gold += g.price; tryAct('item/equip', { id: g.item.id }, now); }
  }
}

/** CRAFT=1: 희귀 이상은 분해, 일반 · 고급은 판매 (CRAFT=all: 모두 분해). 제작에는 가진 골드의 20%까지만 쓴다 (나머지는 강화) */
function craftGear(now) {
  const worn = Object.values(s.hero.equipment);
  const ids = s.inventory.filter((it) => !it.locked && !worn.includes(it.id) && (process.env.CRAFT === 'all' || RANK[it.rarity] >= RANK.rare)).map((it) => it.id);
  if (ids.length) tryAct('item/dismantle', { ids }, now);
  for (const r of ['common', 'uncommon', 'rare', 'epic', 'legendary']) tryAct('item/sellBulk', { rarity: r }, now);
  let purse = s.hero.gold * 0.2;
  const L = fieldStage(s.field.stage).itemLevel;
  const band = L >= 80 ? 5 : L >= 60 ? 4 : L >= 40 ? 3 : L >= 20 ? 2 : 1;
  const cats = [classWeapon(s.job.path) || 'sword', 'helmet', 'armor', 'cape'];
  for (const rarity of ['legendary', 'epic', 'rare', 'uncommon']) {
    for (let i = 0; i < 20; i++) {
      const g0 = s.hero.gold;
      if (craftCost(rarity, L).gold > purse || !tryAct('item/craft', { cat: cats[(s.stats.crafts || 0) % 4], rarity, band }, now)) break;
      purse -= g0 - s.hero.gold;
    }
  }
}

/** 장착 가장 좋게: 부위마다 전투력이 가장 높아지는 것 */
function equipBest(now) {
  for (const slot of SLOT_ORDER) {
    const RK = ['legendary', 'epic', 'rare', 'uncommon', 'common'];
    const cands = s.inventory.filter((it) => it.slot === slot).sort((a, b) => (b.level || 0) - (a.level || 0) || RK.indexOf(a.rarity) - RK.indexOf(b.rarity)).slice(0, 4);
    let best = combatPower(s), bestId = null;
    const cur = s.hero.equipment[slot];
    const need = classWeapon(s.job.path);
    for (const it of cands) {
      if (it.id === cur) continue;
      if (slot === 'weapon' && need && weaponTypeOf(it) !== need) continue;
      // 장착해 본 상태 (얕은 복사: 장비 칸만 바꾼다)
      const trial = { ...s, hero: { ...s.hero, equipment: { ...s.hero.equipment, [slot]: it.id } } };
      const cp = combatPower(trial);
      if (cp > best) { best = cp; bestId = it.id; }
    }
    if (bestId) act('item/equip', { id: bestId }, now);
  }
  // 가방 정리: 장착 안 한 것 판매 (가방이 차면 보상이 자동 판매되므로 같은 효과)
  const worn = new Set(Object.values(s.hero.equipment));
  // 룬워드 바탕: 부위마다 가장 높은 레벨의 일반 장비 하나는 남긴다
  if (SOCKETS) for (const slot of ['weapon', 'armor', 'cape']) {
    const need = slot === 'weapon' ? classWeapon(s.job.path) : null;
    const b = s.inventory.filter((it) => it.slot === slot && it.rarity === 'common' && !worn.has(it.id) && (!need || weaponTypeOf(it) === need)).sort((a, b) => (b.level || 0) - (a.level || 0))[0];
    if (b) worn.add(b.id);
  }
  // 돌파 재료: 부위마다 장착 장비와 같거나 높은 등급 하나
  for (const slot of SLOT_ORDER) {
    const cur = s.inventory.find((x) => x.id === s.hero.equipment[slot]);
    if (!cur) continue;
    const m = s.inventory.filter((it) => it.slot === slot && !worn.has(it.id) && RANK[it.rarity] >= RANK[cur.rarity]).sort((a, b) => RANK[a.rarity] - RANK[b.rarity])[0];
    if (m) worn.add(m.id);
  }
  // 남길 것(룬워드 바탕)은 잠그고 등급별 일괄 판매 → 다시 풀기
  const keep = s.inventory.filter((it) => worn.has(it.id) && !Object.values(s.hero.equipment).includes(it.id) && !it.locked).map((it) => it.id);
  for (const id of keep) act('item/lock', { id }, now);
  if (process.env.CRAFT) craftGear(now);
  else for (const r of ['common', 'uncommon', 'rare', 'epic', 'legendary']) tryAct('item/sellBulk', { rarity: r }, now);
  for (const id of keep) act('item/lock', { id }, now);
}

/** 1분 처치 수: 평타 + 스킬 1분 피해 ÷ 몬스터 체력 (엔진과 같은 공식) */
function kpm() {
  return killsPerMinuteByDamage(heroStats(s), fieldStage(s.field.stage).monsters);
}

function adRewards(now) {
  if (!ADS) return;
  // 보상형 광고 하루 7번 (엔진 ad/reward: 골드 5번 · 보석 조각 1번 · 달력조각 1번 + 모두 보면 일반 보물 상자)
  for (let i = 0; i < 7; i++) tryAct('ad/reward', {}, now + i * 60e3);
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

/** 남는 골드: 다음 전직 비용은 남기고 장착 장비 강화 */
function spendGold(now, keep = 0) {
  const tier = s.job.path.length;
  const reserve = (tier < 3 ? jobCost(Object.values(JOBS).find((j) => j.tier === tier + 1)).gold : 0) + keep;
  for (let guard = 0; guard < 200; guard++) {
    const free = s.hero.gold - reserve;
    if (free < 200) break;
    let did = false;
    for (const slot of SLOT_ORDER) {
      const id = s.hero.equipment[slot];
      if (!id) continue;
      const before = s.hero.gold;
      const save = saveGemsForJob();
      const cur0 = s.inventory.find((x) => x.id === id);
      if (save && ((cur0.enh && cur0.enh.lv) || 0) >= 9) continue;
      let r = tryAct('item/enhance', { id }, now);
      if (!r && !save) {
        // 강화가 막혔으면 돌파(같은 부위 · 같거나 높은 등급 재료) → 각성
        const it = s.inventory.find((x) => x.id === id);
        const eqIds = new Set(Object.values(s.hero.equipment));
        const mat = s.inventory.find((m) => m.id !== id && m.slot === slot && !m.locked && !eqIds.has(m.id) && RANK[m.rarity] >= RANK[it.rarity] && !(m.sockets || []).some(Boolean));
        if (mat) r = tryAct('item/breakthrough', { id, materialId: mat.id }, now);
        if (!r) r = tryAct('item/awaken', { id }, now);
      }
      if (r && s.hero.gold >= reserve) { did = true; } else if (r) { break; }
      if (s.hero.gold - reserve < 200) break;
      void before;
    }
    if (!did) break;
  }
}

/** 홈 · 보석 · 룬: 보석 만들기 → 룬 합성 → 룬워드 → 장착 장비 홈 뚫기 · 가장 좋은 보석 박기 */
function useSockets(now, reserve) {
  if (!SOCKETS) return;
  const free = () => s.hero.gold - reserve;
  // 룬워드: 가진 룬으로 만들 수 있는 것 중 요구 레벨이 가장 높은 것
  for (const slot of ['weapon', 'armor', 'cape']) {
    const need = slot === 'weapon' ? classWeapon(s.job.path) : null;
    const base = s.inventory.filter((it) => it.slot === slot && it.rarity === 'common' && !it.rw && !(it.sockets || []).some(Boolean) && (!need || weaponTypeOf(it) === need)).sort((a, b) => (b.level || 0) - (a.level || 0))[0];
    if (!base) continue;
    const cur = s.inventory.find((it) => it.id === s.hero.equipment[slot]);
    const ok = SK.RUNEWORDS.filter((rw) => rw.slots.includes(slot) && SK.runewordLevel(rw) <= s.hero.level && (!cur || !cur.rw || SK.runewordLevel(rw) > SK.runewordLevel(SK.runewordById(cur.rw)))
      && Object.entries([...rw.runes].reduce((m, id) => ((m[id] = (m[id] || 0) + 1), m), {})).every(([id, n]) => (s.runes[id] || 0) >= n))
      .sort((a, b) => SK.runewordLevel(b) - SK.runewordLevel(a));
    const rw = ok[0];
    if (!rw) continue;
    const n0 = (base.sockets || []).length;
    if (n0 > rw.runes.length) continue;
    let cost = 0;
    for (let n = n0; n < rw.runes.length; n++) cost += SK.socketCost(base, n);
    if (free() < cost) continue;
    for (let n = n0; n < rw.runes.length; n++) act('socket/add', { id: base.id }, now);
    for (const id of rw.runes) act('socket/insert', { id: base.id, kind: 'rune', rune: id }, now);
  }
  // 장착 장비: 홈 뚫기 (무기 → 갑옷 → 망토 → 투구)
  const eq = () => ['weapon', 'armor', 'cape', 'helmet'].map((sl) => s.inventory.find((x) => x.id === s.hero.equipment[sl])).filter((it) => it && !it.rw);
  for (const it of eq()) {
    if (!SK.cantAddSocket(it) && free() >= SK.socketCost(it)) act('socket/add', { id: it.id }, now);
  }
  // 보석: 빈 홈 수만큼만 만든다 (조각이 가장 많은 색), 남는 골드로 윗 등급
  const empty = eq().reduce((n, it) => n + (it.sockets || []).filter((x) => !x).length, 0);
  const stock = () => GEM_ORDER.reduce((n, g) => n + s.gemStones[g].reduce((a, b) => a + b, 0), 0);
  for (let guard = 0; guard < empty && stock() < empty && !saveGemsForJob(); guard++) {
    const g = [...GEM_ORDER].sort((a, b) => (s.gems[b] || 0) - (s.gems[a] || 0))[0];
    if ((s.gems[g] || 0) < 10 || free() < SK.GEM_TIERS[0].gold) break;
    tryAct('gem/craft', { color: g, tier: 1 }, now);
  }
  for (let t = 2; t <= 3; t++) for (const g of GEM_ORDER) {
    for (let guard = 0; guard < 3; guard++) {
      const T = SK.GEM_TIERS[t - 1];
      if (s.gemStones[g][t - 2] < T.need + 2 || free() < T.gold * 2) break;
      if (!tryAct('gem/craft', { color: g, tier: t }, now)) break;
    }
  }
  // 빈 홈에 가장 높은 등급 보석 (같은 등급이면 전투력이 더 오르는 색)
  for (const it0 of eq()) {
    for (let guard = 0; guard < 4; guard++) {
      const cur = s.inventory.find((x) => x.id === it0.id);
      const idx = (cur.sockets || []).indexOf(null);
      if (idx < 0) break;
      let best = null, bestKey = -1;
      for (const g of GEM_ORDER) for (let t = 3; t >= 1; t--) {
        if (!(s.gemStones[g][t - 1] > 0)) continue;
        const keep = cur.sockets;
        cur.sockets = keep.map((x, i) => (i === idx ? { t: 'gem', color: g, tier: t } : x));
        const key = t * 1e7 + combatPower(s);
        cur.sockets = keep;
        if (key > bestKey) { bestKey = key; best = { color: g, tier: t }; }
        break;
      }
      if (!best) break;
      act('socket/insert', { id: cur.id, kind: 'gem', ...best }, now);
    }
  }
  // 룬 합성: 4개 이상이면 3개를 다음 룬으로 (하나는 룬워드용으로 남긴다)
  for (const id of SK.RUNE_IDS) {
    for (let guard = 0; guard < 20 && (s.runes[id] || 0) >= 4; guard++) {
      if (free() - sockFund < SK.runeUpgradeCost(id).gold) break; // 룬 합성은 홈 저금을 건드리지 않는다
      if (!tryAct('rune/upgrade', { rune: id }, now)) break;
    }
  }
}

const log = [];
const perStage = {};
const stageCp = {};
const milestones = {};
for (let day = 0; day < DAYS; day++) {
  const D = T0 + day * 86400e3;
  // 떠돌이 장비 상인: 하루 두 번 둘러보고, 광고를 보는 쪽은 10번 바꿔 가며 (GEAR=0 이면 끔)
  if (GEAR) { for (const h of [7.2, 19.2]) shopGear(D + h * 3600e3); if (ADS) for (let i = 0; i < 10; i++) { const t = D + 20 * 3600e3 + i * 60e3; if (tryAct('gearShop/reroll', {}, t)) shopGear(t + 5000); } }
  // 아침: 일정 체크
  for (const d of s.dailies) tryAct('daily/toggle', { id: d.id }, D + 8 * 3600e3);
  // 광고: 아침에 연 순간 밤사이 사냥이 정산된다 → 두 배 받기 · 사냥 부스터 2번 (저녁에 2번 더)
  if (ADS) { tryAct('ad/idle', {}, D + 8 * 3600e3); for (let i = 0; i < 2; i++) tryAct('ad/boost', {}, D + 8 * 3600e3); }
  // 광고
  adRewards(D + 9 * 3600e3);
  // 저녁: 나만의 보상
  myReward(D + 21 * 3600e3);
  if (ADS) for (let i = 0; i < 2; i++) tryAct('ad/boost', {}, D + 21 * 3600e3);
  // 요일 던전 1시간
  if (tryAct('dungeon/enter', {}, D + 12 * 3600e3)) act('dungeon/leave', {}, D + 13 * 3600e3 + 1000);
  // 레이드: 이길 수 있는 가장 높은 단계
  // 광고: 레이드 입장권 +1 → 하루 두 번, 이길 때마다 "상자 하나 더"
  if (ADS) tryAct('ad/raidTicket', {}, D + 14 * 3600e3 - 60e3);
  const band = powerBand(combatPower(s));
  for (let run = 0; run < (ADS ? 2 : 1); run++) {
    for (let t = band; t >= 1 && s.raid.tickets > 0; t--) {
      const t1 = D + 14 * 3600e3 + run * 1800e3 + (band - t) * 120e3;
      if (!tryAct('raid/start', { tier: t }, t1)) continue;
      const ev = act('raid/finish', { taps: 300, skills: 4 }, t1 + 70e3) || [];
      if (ev.some((e) => e.type === 'raidResult' && e.win)) { if (ADS) tryAct('ad/chest', {}, t1 + 80e3); break; }
    }
  }
  // 필드 보스 21:00
  const fbOpen = D + 12 * 3600e3; // KST 21:00 = UTC 12:00
  if (tryAct('fieldBoss/enter', {}, fbOpen + 2000)) tryAct('fieldBoss/finish', { taps: 1500, skills: 20 }, fbOpen + 301e3);
  if (ADS) tryAct('ad/chest', {}, fbOpen + 310e3);
  // 하루 24시간: 1시간마다 엔진이 방치 사냥 정산. 아침 · 점심 · 밤에 앱을 열어 정리
  for (let h = 0; h < 24; h++) {
    const now = D + h * 3600e3 + 30 * 60e3;
    act('system/tick', {}, now);
    if (h === 7 || h === 12 || h === 23) {
      equipBest(now);
      const job = tryJob(now);
      if (job) { milestones[`job${job.tier}`] = day + 1; equipBest(now); }
      // 골드 나누기: 번 골드의 SOCK_SHARE는 홈·보석·룬 저금, 나머지는 강화 (한쪽이 다 가져가지 않게)
      const jobRes = s.job.path.length < 3 ? jobCost(Object.values(JOBS).find((j) => j.tier === s.job.path.length + 1)).gold : 0;
      if (SOCKETS) { sockFund += SOCK_SHARE * Math.max(0, s.hero.gold - lastGold); sockFund = Math.min(sockFund, s.hero.gold); }
      if (ENHANCE) spendGold(now, sockFund);
      if (SOCKETS) { const g0 = s.hero.gold; useSockets(now, jobRes); sockFund = Math.max(0, sockFund - (g0 - s.hero.gold)); }
      lastGold = s.hero.gold;
      equipBest(now);
    }
  }
  { const k = kpm(); const ps = perStage[s.field.stage] || (perStage[s.field.stage] = { days: 0, kpm: 0, lv0: s.hero.level }); ps.days += 1; ps.kpm += k.byDamage; ps.lv1 = s.hero.level; }
  for (const lv of [10, 30, 60, 90]) if (!milestones[`lv${lv}`] && s.hero.level >= lv) milestones[`lv${lv}`] = day + 1;
  for (let n = 2; n <= 10; n++) if (!milestones[`st${n}`] && s.field.stage >= n) { milestones[`st${n}`] = day + 1; stageCp[n - 1] = `${gearScore(s)}/${growthScore(s)}`; }
  // SNAP=파일: 하루마다 한 대 피해(평타 · 스킬 1번, 치명타 없이)와 몬스터 체력을 적는다 (몇 대에 죽는지 볼 때)
  if (process.env.SNAP) {
    const h = heroStats(s);
    const st = fieldStage(s.field.stage);
    appendFileSync(process.env.SNAP, `${JSON.stringify({ day: day + 1, st: st.n, lv: s.hero.level, prog: Math.round((s.field.kills / st.target) * 100) / 100, basic: Math.round(h.atk * (h.attack ? h.attack.mult : 1) - st.monsters[0].def / 2), crit: Math.round((h.critChance || 0) * 100) / 100, critM: h.critMult, casts: (h.autos || []).map((x) => Math.round(h.atk * x.mult - st.monsters[0].def / 2)), hp: st.monsters.map((m) => m.hp), xp: s.hero.xp })}\n`);
  }
  if ((day + 1) % 7 === 0) {
    const k = kpm();
    log.push({ week: (day + 1) / 7, lv: s.hero.level, job: s.job.path.length, stage: s.field.stage, kills: s.field.kills, cp: combatPower(s), gs: gearScore(s), grow: growthScore(s), runes: Object.values(s.runes).reduce((a, b) => a + b, 0), rw: Object.values(s.hero.equipment).map((id) => (s.inventory.find((x) => x.id === id) || {}).rw).filter(Boolean).join('+'), so: Object.values(s.hero.equipment).map((id) => ((s.inventory.find((x) => x.id === id) || {}).sockets || []).length).join(''), atk: heroStats(s).atk, dpm: Math.round(k.dmg), hp: Math.round(k.avgHp), kpm: Math.round(k.byDamage * 10) / 10, sk: Math.round(k.skills), gold: s.hero.gold, gems: GEM_ORDER.map((g) => s.gems[g] || 0).join('/') });
  }
  if (process.env.STOP3 === '1' && milestones.job3 && day > milestones.job3 + 7) break;
  if (s.field.stage === 10 && milestones.st10 && day > milestones.st10 + 14) break;
}
globalThis.__SIM_END__ = s;
if (process.env.DUMP) console.log(JSON.stringify(Object.values(s.hero.equipment).map((id) => { const it = s.inventory.find((x) => x.id === id); return it && [it.name, it.rarity, it.level, it.slot, it.sockets, it.rw]; })), s.inventory.length);
if (!QUIET) for (const r of log) console.log(JSON.stringify(r));
const wk = (d) => (d ? Math.round((d / 7) * 10) / 10 : null);
const xt = Object.values(xpFrom).reduce((a, b) => a + b, 0) || 1;
console.log('stage', JSON.stringify(Object.fromEntries(Object.entries(perStage).map(([n, p]) => [n, `${p.days}d kpm${(p.kpm / p.days).toFixed(1)} Lv${p.lv0}-${p.lv1}`]))));
console.log('gear@clear', JSON.stringify(stageCp));
console.log('xp%', JSON.stringify(Object.fromEntries(Object.entries(xpFrom).map(([k, v]) => [k, Math.round((v / xt) * 1000) / 10]))));
console.log('gearShop', JSON.stringify(bought));
console.log('myReward', MYREW, JSON.stringify(myChests));
console.log(JSON.stringify({ ADS, weeks: Object.fromEntries(Object.entries(milestones).map(([k, v]) => [k, wk(v)])), final: { lv: s.hero.level, stage: s.field.stage, job: s.job.path } }));
