// 능력치 옵션(모드) 사전: 장비 옵션 · 직업 패시브 · 세트 효과가 같은 열쇠를 쓴다.
// pct = 퍼센트 표시, flat = 고정 수치. cap = 합칠 때의 상한(없으면 무제한).

export const MOD_DEFS = {
  atk: { label: '공격력', unit: '', group: 'offense' },
  def: { label: '방어력', unit: '', group: 'defense' },
  hp: { label: '최대 체력', unit: '', group: 'defense' },
  luck: { label: '행운', unit: '', group: 'utility' },
  atkLocal: { label: '공격력 증가 (이 장비)', unit: '%', group: 'offense', local: 'atk' },
  defLocal: { label: '방어력 증가 (이 장비)', unit: '%', group: 'defense', local: 'def' },
  hpLocal: { label: '최대 체력 증가 (이 장비)', unit: '%', group: 'defense', local: 'hp' },
  fire: { label: '화염 피해', unit: '', group: 'offense', elem: '#ff7a3d' },
  cold: { label: '냉기 피해', unit: '', group: 'offense', elem: '#9fd8ff' },
  lightning: { label: '번개 피해', unit: '', group: 'offense', elem: '#ffe066' },
  atkPct: { label: '공격력', unit: '%', group: 'offense' },
  defPct: { label: '방어력', unit: '%', group: 'defense' },
  hpPct: { label: '최대 체력', unit: '%', group: 'defense' },
  luckPct: { label: '행운', unit: '%', group: 'utility' },
  crit: { label: '치명타 확률', unit: '%', group: 'offense' },
  critDmg: { label: '치명타 피해', unit: '%', group: 'offense' },
  aspd: { label: '공격 속도', unit: '%', group: 'offense', cap: 100 },
  skillDmg: { label: '스킬 피해', unit: '%', group: 'offense' },
  cdr: { label: '스킬 재사용 대기시간 감소', unit: '%', group: 'offense', cap: 50 },
  multicast: { label: '자동 시전 스킬 연속 시전 확률', unit: '%', group: 'offense', cap: 60 },
  boss: { label: '보스 피해', unit: '%', group: 'offense' },
  range: { label: '사거리', unit: '%', group: 'offense', cap: 60 },
  leech: { label: '피해 흡수(체력)', unit: '%', group: 'defense', cap: 20 },
  regen: { label: '초당 체력 회복', unit: '%', group: 'defense', cap: 10 },
  dodge: { label: '회피', unit: '%', group: 'defense', cap: 50 },
  onKill: { label: '처치 시 체력 회복', unit: '%', group: 'defense', cap: 30 },
  move: { label: '이동 속도', unit: '%', group: 'utility', cap: 60 },
  drop: { label: '장비 드롭률', unit: '%', group: 'utility' },
  gold: { label: '골드 획득', unit: '%', group: 'utility' },
  xp: { label: '경험치 획득', unit: '%', group: 'utility' },
};

/** 옵션 한 줄 글자 (예: 공격력 +12%, 재사용 대기시간 감소 8%) */
export function modText(k, v) {
  const d = MOD_DEFS[k];
  if (!d) return `${k} ${v}`;
  const n = Math.abs(v) >= 100 || Number.isInteger(v) ? Math.round(v) : Math.round(v * 10) / 10;
  if (k === 'cdr') return `${d.label} ${n}%`;
  return `${d.label} ${v < 0 ? '-' : '+'}${Math.abs(n)}${d.unit}`;
}

/** 여러 옵션 묶음을 더한다 ([{k, v}] 또는 {k: v}) */
export function sumMods(...lists) {
  const out = {};
  for (const list of lists) {
    if (!list) continue;
    const entries = Array.isArray(list) ? list.map((m) => [m.k, m.v]) : Object.entries(list);
    for (const [k, v] of entries) if (MOD_DEFS[k] && Number.isFinite(v)) out[k] = (out[k] || 0) + v;
  }
  return out;
}

/** 합친 값에 상한 적용 */
export function capped(k, v) {
  const d = MOD_DEFS[k];
  return d && d.cap !== undefined ? Math.min(d.cap, v) : v;
}
