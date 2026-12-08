// 방치 사냥 속도: 지금 능력치로 1분 동안 가하는 피해(평타 + 스킬) ÷ 몬스터 체력 = 1분 처치 수.
// 엔진(engine.js accrueField)이 화면과 상관없이 24시간 이 속도로 사냥을 정산한다.
// 용사가 화면에 보이는 동안은 실제로 잡은 수가 더 많으면 그 차이만큼 더 친다 (battle/report visSec).

/** 스킬 한 번에 맞히는 적 수 (평균): 범위 30마다 1마리, 1~3마리 */
export function skillTargets(a) {
  return Math.min(3, Math.max(1, (a.reach || 30) / 30));
}

export function killsPerMinuteByDamage(stats, mons, spawnSec = 0) {
  const crit = 1 + (stats.critChance || 0) * ((stats.critMult || 1.8) - 1);
  const cd = (stats.attack ? stats.attack.cd : 0.75) / (1 + (stats.aspd || 0));
  const mult = stats.attack ? stats.attack.mult : 1;
  const per = (m) => {
    const basic = (60 / cd) * Math.max(1, stats.atk * mult * crit - m.def * 0.5);
    // 스킬: 쿨마다 1번 (연속 시전 확률만큼 더) × 한 번에 맞히는 적 수 (범위가 넓을수록 많이)
    const skills = (stats.autos || []).reduce((a, x) => a + (60 / Math.max(1, x.cd)) * (1 + (stats.multicast || 0)) * skillTargets(x) * Math.max(1, stats.atk * x.mult * crit - m.def * 0.5), 0);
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
