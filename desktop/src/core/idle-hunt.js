// 화면에 안 보이는 동안의 사냥: 보이는 동안 실제로 잡은 기록으로 분당 처치 수 · 분당 골드를 내고,
// 안 보이던 시간만큼 그 평균으로 사냥한 것으로 친다 (Windows battle.js · 안드로이드 Field.java 가 같은 규칙).
import { ONE_SHOT_SEC } from './field-stages.js';

/** 평균을 내는 최근 사냥 시간 (이보다 오래된 기록은 비율을 유지한 채 줄여 나간다) */
export const IDLE_WINDOW_SEC = 30 * 60;
/** 평균을 믿기 시작하는 사냥 시간. 이보다 짧으면 기본값과 섞는다 */
export const IDLE_MIN_SAMPLE_SEC = 120;
/** 한 번에 쳐 주는 안 보인 시간 상한 */
export const IDLE_CAP_SEC = 12 * 3600;
/** 이보다 짧게 멈췄으면 (화면 전환 등) 따로 셈하지 않는다 */
export const IDLE_GAP_SEC = 3;
/** 기록이 없을 때 쓰는 기본값: 1방컷 평균 간격의 1.5배마다 1마리, 1마리당 동전 1.5닢 */
export const IDLE_DEFAULT_KILL_SEC = ONE_SHOT_SEC * 1.5;
export const IDLE_DEFAULT_COINS_PER_KILL = 1.5;

export const newRate = () => ({ sec: 0, kills: 0, kings: 0, coins: 0 });

/** 보이는 동안 사냥한 dt 초와 그 사이 잡은 수 · 왕 · 주운 골드를 평균에 더한다 */
export function sampleRate(r, dt, d = {}) {
  if (!(dt > 0)) return r;
  r.sec += dt;
  r.kills += d.kills || 0;
  r.kings += d.kings || 0;
  r.coins += d.coins || 0;
  if (r.sec > IDLE_WINDOW_SEC) {
    const k = IDLE_WINDOW_SEC / r.sec;
    r.sec = IDLE_WINDOW_SEC;
    r.kills *= k;
    r.kings *= k;
    r.coins *= k;
  }
  return r;
}

/** 분당 처치 수 · 분당 골드 · 분당 왕 (기록이 짧으면 기본값과 시간 비율로 섞는다) */
export function perMinute(r, coinValue = 1) {
  const sec = Math.max(0, (r && r.sec) || 0);
  const w = Math.min(1, sec / IDLE_MIN_SAMPLE_SEC);
  const defK = 60 / IDLE_DEFAULT_KILL_SEC;
  const defG = defK * IDLE_DEFAULT_COINS_PER_KILL * Math.max(1, coinValue);
  const obsK = sec > 0 ? (r.kills / sec) * 60 : 0;
  const obsG = sec > 0 ? (r.coins / sec) * 60 : 0;
  const obsW = sec > 0 ? (r.kings / sec) * 60 : 0;
  return {
    kills: w * obsK + (1 - w) * defK,
    coins: w * obsG + (1 - w) * defG,
    kings: w * obsW,
  };
}

/**
 * 안 보인 sec 초 동안의 사냥 결과. killsLeft = 단계 보스까지 남은 처치 수, coinsLeft = 오늘 더 주울 수 있는 골드.
 * 소수점은 carry 로 넘겨 다음에 이어 센다.
 */
export function idleGain(r, sec, { coinValue = 1, killsLeft = Infinity, coinsLeft = Infinity, carry } = {}) {
  const s = Math.max(0, Math.min(IDLE_CAP_SEC, sec || 0));
  const c = carry || { kills: 0, kings: 0, coins: 0 };
  if (s < IDLE_GAP_SEC) return { sec: 0, kills: 0, kings: 0, coins: 0, carry: c };
  const pm = perMinute(r, coinValue);
  const m = s / 60;
  const rawK = pm.kills * m + c.kills;
  const rawW = pm.kings * m + c.kings;
  const rawG = pm.coins * m + c.coins;
  const kills = Math.max(0, Math.min(Math.floor(rawK), killsLeft));
  const kings = Math.min(Math.floor(rawW), kills);
  const coins = Math.max(0, Math.min(Math.floor(rawG), coinsLeft));
  const next = {
    kills: kills < Math.floor(rawK) ? 0 : rawK - kills,
    kings: rawW - Math.floor(rawW),
    coins: coins < Math.floor(rawG) ? 0 : rawG - coins,
  };
  return { sec: s, kills, kings, coins, carry: next };
}

/**
 * 1분 동안 평타 + 자동 시전 스킬로 넣는 피해로 잡을 수 있는 몬스터 수.
 * stats = heroStats() 결과, mons = 그 단계 몬스터 능력치(monsterStats) 목록, spawnSec = 몬스터가 나오는 평균 간격.
 *  평타 1분 피해 = (60 / 공격 간격) × max(1, 공격력 × 무기 배율 × 치명 기대값 − 방어 × 0.5)
 *  스킬 1분 피해 = Σ (60 / 재사용 대기) × max(1, 공격력 × 스킬 배율 × (1 + 연속 시전) × 치명 기대값 − 방어 × 0.5)
 *  1분 처치 = 1분 피해 ÷ 몬스터 체력 (단계 몬스터 평균). 나오는 수(60 / spawnSec × 동시에 있을 수 있는 수 고려)보다 많이 잡을 수는 없다
 */
export function killsPerMinuteByDamage(stats, mons, spawnSec = 0) {
  const crit = 1 + (stats.critChance || 0) * ((stats.critMult || 1.8) - 1);
  const cd = (stats.attack ? stats.attack.cd : 0.75) / (1 + (stats.aspd || 0));
  const mult = stats.attack ? stats.attack.mult : 1;
  const per = (m) => {
    const basic = (60 / cd) * Math.max(1, stats.atk * mult * crit - m.def * 0.5);
    const skills = (stats.autos || []).reduce((a, x) => a + (60 / Math.max(1, x.cd)) * Math.max(1, stats.atk * x.mult * (1 + (stats.multicast || 0)) * crit - m.def * 0.5), 0);
    return { basic, skills, dmg: basic + skills, kills: (basic + skills) / m.hp };
  };
  const rows = mons.map(per);
  const n = rows.length || 1;
  const dmg = rows.reduce((a, r) => a + r.dmg, 0) / n;
  const basic = rows.reduce((a, r) => a + r.basic, 0) / n;
  const skills = rows.reduce((a, r) => a + r.skills, 0) / n;
  // 몬스터마다 같은 수씩 나온다고 보고, 1분 피해를 평균 체력으로 나눈다
  const avgHp = mons.reduce((a, m) => a + m.hp, 0) / n;
  const byDamage = dmg / avgHp;
  const spawnCap = spawnSec > 0 ? 60 / spawnSec : Infinity;
  return { dmg, basic, skills, avgHp, byDamage, spawnCap, kills: Math.min(byDamage, spawnCap) };
}
