// 운영 엔진(engine.js) 그대로 하루씩 돌리는 성장 시뮬레이션.
// 가정: 매일 일정(보통 난이도) 6개 모두 체크, 보상형 광고 7회(기획서 설계값), 요일 던전 1시간, 필드 보스(터치 · 스킬 최대), 레이드(이길 수 있는 가장 높은 단계).
// 사냥터는 방치형: 엔진이 1시간마다(system/tick) 1분 피해(평타 + 스킬) ÷ 몬스터 체력으로 24시간 사냥을 정산한다 (화면에서 더 잡는 몫은 넣지 않는다 = 최소 기준).
// 하루 3번(아침 · 점심 · 밤) 앱을 열어 장비 정리 · 전직 · 강화를 한다.
// TUNE='{"hpMult":[..],"target":[..],"xpPer100":[..]}' 로 사냥터 조정값을 바꿔 돌릴 수 있다.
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
const SOCKETS = process.env.SOCKETS !== '0';
const ENHANCE = process.env.ENHANCE !== '0';

const ADS = process.env.ADS !== '0';
const DAYS = Number(process.env.DAYS ?? 600);
const CLASS = process.env.CLASS || CLASS_IDS[0];
const QUIET = process.env.QUIET === '1';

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
  const k = type.split('/')[0] === 'system' ? 'field' : type.split('/')[0];
  xpFrom[k] = (xpFrom[k] || 0) + totalXp() - x0;
  return r.events;
};
const tryAct = (type, payload, now) => { try { return act(type, payload, now); } catch (e) { if (!e || e.name !== 'ActionError') throw e; return null; } };

// 일정 6개
for (let i = 0; i < 6; i++) act('daily/add', { title: `습관 ${i + 1}`, difficulty: 'normal', days: [0,1,2,3,4,5,6] }, T0 + 1000);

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
  // 남길 것(룬워드 바탕)은 잠그고 등급별 일괄 판매 → 다시 풀기
  const keep = s.inventory.filter((it) => worn.has(it.id) && !Object.values(s.hero.equipment).includes(it.id) && !it.locked).map((it) => it.id);
  for (const id of keep) act('item/lock', { id }, now);
  for (const r of ['common', 'uncommon', 'rare', 'epic', 'legendary']) tryAct('item/sellBulk', { rarity: r }, now);
  for (const id of keep) act('item/lock', { id }, now);
}

/** 1분 처치 수: 평타 + 스킬 1분 피해 ÷ 몬스터 체력 (엔진과 같은 공식) */
function kpm() {
  return killsPerMinuteByDamage(heroStats(s), fieldStage(s.field.stage).monsters);
}

function adRewards(now) {
  if (!ADS) return;
  const n = s.field.stage;
  // 광고 7회: 골드 5번 · 보석 1번 · 달력조각 1번 (상점 장비 상자는 없다)
  for (let i = 0; i < 5; i++) s.hero.gold += 25 + 25 * n;
  void now;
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

/** 남는 골드: 다음 전직 비용은 남기고 장착 장비 강화 */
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
    if (!did) break;
  }
}

/** 홈 · 보석 · 룬: 보석 만들기 → 룬 합성 → 룬워드 → 장착 장비 홈 뚫기 · 가장 좋은 보석 박기 */
function useSockets(now, reserve) {
  if (!SOCKETS) return;
  const free = () => s.hero.gold - reserve;
  // 보석 만들기 (조각 10 → 보석, 보석 10 → 상급, 상급 10 → 완벽한)
  for (const g of GEM_ORDER) for (let t = 1; t <= 3; t++) {
    for (let guard = 0; guard < 50; guard++) {
      const T = SK.GEM_TIERS[t - 1];
      const have = t === 1 ? s.gems[g] || 0 : s.gemStones[g][t - 2];
      if (have < T.need || free() < T.gold) break;
      if (!tryAct('gem/craft', { color: g, tier: t }, now)) break;
    }
  }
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
  // 룬 합성: 4개 이상이면 3개를 다음 룬으로 (하나는 룬워드용으로 남긴다)
  for (const id of SK.RUNE_IDS) {
    for (let guard = 0; guard < 20 && (s.runes[id] || 0) >= 4; guard++) {
      if (free() < SK.runeUpgradeCost(id).gold) break;
      if (!tryAct('rune/upgrade', { rune: id }, now)) break;
    }
  }
  // 장착 장비: 홈 뚫기 · 빈 홈에 전투력이 가장 오르는 보석
  for (const slot of SLOT_ORDER) {
    const it = s.inventory.find((x) => x.id === s.hero.equipment[slot]);
    if (!it || it.rw) continue;
    while (!SK.cantAddSocket(it) && free() >= SK.socketCost(it)) act('socket/add', { id: it.id }, now);
    for (let guard = 0; guard < 4; guard++) {
      const cur = s.inventory.find((x) => x.id === it.id);
      const idx = (cur.sockets || []).indexOf(null);
      if (idx < 0) break;
      let best = null, bestCp = -1;
      for (const g of GEM_ORDER) for (let t = 3; t >= 1; t--) {
        if (!(s.gemStones[g][t - 1] > 0)) continue;
        const keep = cur.sockets;
        cur.sockets = keep.map((x, i) => (i === idx ? { t: 'gem', color: g, tier: t } : x));
        const cp = combatPower(s);
        cur.sockets = keep;
        if (cp > bestCp) { bestCp = cp; best = { color: g, tier: t }; }
        break;
      }
      if (!best) break;
      act('socket/insert', { id: it.id, kind: 'gem', ...best }, now);
    }
  }
}

const log = [];
const perStage = {};
const stageCp = {};
const milestones = {};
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
  // 하루 24시간: 1시간마다 엔진이 방치 사냥 정산. 아침 · 점심 · 밤에 앱을 열어 정리
  for (let h = 0; h < 24; h++) {
    const now = D + h * 3600e3 + 30 * 60e3;
    act('system/tick', {}, now);
    if (h === 7 || h === 12 || h === 23) {
      equipBest(now);
      const job = tryJob(now);
      if (job) { milestones[`job${job.tier}`] = day + 1; equipBest(now); }
      if (ENHANCE) spendGold(now);
      useSockets(now, s.job.path.length < 3 ? jobCost(Object.values(JOBS).find((j) => j.tier === s.job.path.length + 1)).gold : 0);
      equipBest(now);
    }
  }
  { const k = kpm(); const ps = perStage[s.field.stage] || (perStage[s.field.stage] = { days: 0, kpm: 0, lv0: s.hero.level }); ps.days += 1; ps.kpm += k.byDamage; ps.lv1 = s.hero.level; }
  for (const lv of [10, 30, 60, 90]) if (!milestones[`lv${lv}`] && s.hero.level >= lv) milestones[`lv${lv}`] = day + 1;
  for (let n = 2; n <= 10; n++) if (!milestones[`st${n}`] && s.field.stage >= n) { milestones[`st${n}`] = day + 1; stageCp[n - 1] = `${gearScore(s)}/${growthScore(s)}`; }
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
console.log(JSON.stringify({ ADS, weeks: Object.fromEntries(Object.entries(milestones).map(([k, v]) => [k, wk(v)])), final: { lv: s.hero.level, stage: s.field.stage, job: s.job.path } }));
