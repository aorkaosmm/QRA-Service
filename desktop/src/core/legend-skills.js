// 전설 무기 고유 스킬: 전설 무기(유니크 · 세트 무기)마다 하나. 용사가 직접 움직이며 공격한다 (와이어 · 탱크 · 순간이동 · 빗자루 …).
// 무기 종류마다 동작 6가지 × 테마 16가지. 이름은 모두 다르고, 장비 레벨이 높을수록 이펙트가 커진다 (legendScale).
//
// 동작은 '동작표'(자료)이고, Windows(skillfx.js)와 안드로이드(LegendFx.java)가 같은 표를 재생한다.
// 줄 하나 = [종류, 이름, 숫자들...]. 자리는 (u, o, y): u = 시전한 자리 0 → 목표 1, o = 앞으로 몇 도트, y = 높이 (o · y 는 크기 배율을 곱한다)
//   m 용사 길  [자세, '', t0, t1, u0, o0, y0, u1, o1, y1, 빠르기(0 고르게 · 1 끝에서 느리게 · 2 끝에서 빠르게), 휨, 방향(1 앞 · -1 뒤 · 2 돌기), 투명도]
//   d 그림     [종류, 그림 이름, t0, t1, ...] (skillfx.js 의 LG_DRAW)
//   h 피해     [터지는 모양(theme = 무기 테마), '', t, u, o, 반지름, 몫]. 몫의 합 = 1

import { UNIQUES, SETS, RAID_SETS, BASES, uniqueById, setById, WEAPON_CATS } from './item-db.js';
import { hashString } from './rng.js';

/** 용사 길: 첫 자리에서 차례로. 걸음 = [t, u, o, y, 자세, 빠르기, 휨, 방향, 투명도] */
function path(...steps) {
  const out = [];
  let [t, u, o, y] = [0, 0, 0, 0];
  for (const [t1, u1, o1, y1, pose = 'idle0', ease = 0, arc = 0, face = 1, a = 1] of steps) {
    out.push([pose, '', t, t1, u, o, y, u1, o1, y1, ease, arc, face, a]);
    [t, u, o, y] = [t1, u1, o1, y1];
  }
  return out;
}

/** 동작 24가지. names = 스킬 이름 뒷말 4개, desc = 설명 ({p} = 공격력의 몇 %) */
export const LEGEND_MECHS = {
  /* ── 검 ── */
  wire: {
    cat: 'sword', label: '입체 기동', reach: 62, names: ['입체 기동참', '와이어 회전참', '나무 가르기', '공중 기동 강하'],
    desc: '앞에 나무가 솟고, 와이어를 걸어 나무 사이를 날아간 뒤 빙글빙글 회전베기로 내려찍어 {p} 피해',
    T: 2, m: path([0.2, 0, 0, 0, 'atk0'], [0.62, 0.4, 0, 14, 'walk1', 2, -4], [0.95, 0.85, 0, 19, 'walk1', 1, 4], [1.3, 1, 0, 18, 'atk1', 0, 3, 2], [1.44, 1, 0, 0, 'atk2', 2], [2, 1, 0, 0, 'atk2']),
    d: [['spr', 'lgtree', 0, 1.25, 0.35, 0, 0], ['spr', 'lgtree', 0.12, 1.75, 1, 14, 0], ['rope', '', 0.18, 0.62, 0.35, 0, 19], ['rope', '', 0.62, 1, 1, 14, 21], ['trail', '', 0.2, 1.5], ['spin', '', 0.95, 1.46, 13], ['arc', '', 1.4, 1.75, 1, 2, 6, 17]],
    h: [['slash', '', 0.55, 0.4, 0, 9, 0.12], ['slash', '', 1.12, 1, 0, 13, 0.18], ['theme', '', 1.44, 1, 0, 19, 0.7]],
  },
  surf: {
    cat: 'sword', label: '검 타기', reach: 64, names: ['비검 서핑', '검 위의 질주', '어검 비행', '칼날 파도'],
    desc: '거대해진 무기에 올라타 적 무리를 꿰뚫고 날아간 뒤, 뛰어내리며 무기를 내리꽂아 {p} 피해',
    T: 1.9, m: path([0.25, 0, 0, 9, 'idle1', 1], [0.9, 1, 12, 8, 'idle1', 2, 3], [1.15, 1, 4, 20, 'atk0', 1], [1.35, 1, -4, 0, 'atk2', 2], [1.9, 1, -4, 0, 'atk2']),
    d: [['wpnh', '', 0.1, 0.92, 1, -2, 0, 0, 1.5], ['ground', 'wave', 0.25, 1.1, 0, 0, 1, 12], ['trail', '', 0.25, 1.35], ['wpn', '', 0.95, 1.75, 1, 6, 30, -90, 1, 6, 9, -90, 1.9], ['rune', '', 0.95, 1.7, 1, 6, 15]],
    h: [['slash', '', 0.55, 0.5, 0, 11, 0.12], ['slash', '', 0.85, 1, 0, 13, 0.28], ['theme', '', 1.3, 1, 5, 19, 0.6]],
  },
  bounce: {
    cat: 'sword', label: '벽차기 연참', reach: 58, names: ['벽차기 난무', '기둥 사이 연참', '지그재그 참', '도약 번개참'],
    desc: '적의 앞뒤에 돌기둥이 솟고, 기둥을 번갈아 박차며 지그재그로 4번 벤 뒤 내려찍어 {p} 피해',
    T: 2, m: path([0.25, 1, -15, 6, 'walk0', 2, 6], [0.5, 1, 13, 11, 'atk1', 0], [0.75, 1, -13, 15, 'atk1', 0, 0, -1], [1, 1, 13, 19, 'atk1', 0], [1.2, 1, 0, 23, 'atk0', 1], [1.36, 1, 0, 0, 'atk2', 2], [2, 1, 0, 0, 'atk2']),
    d: [['spr', 'lgpillar', 0, 1.6, 1, -18, 0], ['spr', 'lgpillar', 0, 1.6, 1, 18, 0], ['trail', '', 0.1, 1.4], ['cut', '', 0.35, 0.7, 1, -14, 6, 1, 14, 11], ['cut', '', 0.6, 0.95, 1, 14, 11, 1, -14, 15], ['cut', '', 0.85, 1.2, 1, -14, 15, 1, 14, 19], ['arc', '', 1.34, 1.7, 1, 0, 7, 17]],
    h: [['slash', '', 0.4, 1, 0, 13, 0.14], ['slash', '', 0.65, 1, 0, 13, 0.14], ['slash', '', 0.9, 1, 0, 13, 0.14], ['theme', '', 1.36, 1, 0, 19, 0.58]],
  },
  horse: {
    cat: 'sword', label: '군마 돌격', reach: 66, names: ['군마 돌격', '기마 돌진참', '말발굽 진격', '최후의 기병'],
    desc: '군마를 불러 올라타고 적을 짓밟으며 달린 뒤, 말이 뛰어오를 때 무기를 크게 휘둘러 {p} 피해',
    T: 2.1, m: path([0.3, 0, 0, 9, 'cheer', 1], [1, 0.9, 0, 9, 'atk1', 2], [1.35, 1, 16, 9, 'atk0', 0, 12], [1.6, 1, 16, 9, 'atk2'], [1.8, 1, 10, 0, 'idle0', 0, 4], [2.1, 1, 10, 0, 'idle0']),
    d: [['ride', 'lghorse', 0, 1.62, 0, -9], ['ground', 'dust', 0.3, 1.2, 0, 0, 1, 0], ['wpnh', '', 0.35, 1.05, 11, 7, 0, 0, 1.2], ['wpnh', '', 1.05, 1.5, 8, 8, 110, -60, 1.7], ['arc', '', 1.2, 1.6, 1, 8, 9, 17]],
    h: [['smoke', '', 0.7, 0.6, 0, 11, 0.15], ['slash', '', 1, 1, 0, 13, 0.25], ['theme', '', 1.35, 1, 5, 20, 0.6]],
  },
  rift: {
    cat: 'sword', label: '차원 강하', reach: 68, names: ['차원 강하', '균열 낙하참', '허공 가르기', '하늘문 처단'],
    desc: '공간을 베어 균열로 뛰어들고, 적의 머리 위 하늘문에서 거대한 무기와 함께 떨어져 {p} 피해',
    T: 1.95, m: path([0.25, 0, 0, 0, 'atk1'], [0.45, 0, 12, 2, 'walk1', 2], [0.5, 0, 14, 2, 'walk1', 0, 0, 1, 0], [0.8, 1, 0, 27, 'atk0', 0, 0, 1, 0], [0.95, 1, 0, 26, 'atk0'], [1.15, 1, 0, 0, 'atk2', 2], [1.95, 1, 0, 0, 'atk2']),
    d: [['portal', '', 0.1, 0.8, 0, 14, 9, 9], ['portal', '', 0.6, 1.3, 1, 0, 30, 10], ['wpn', '', 0.85, 1.7, 1, 3, 32, -90, 1, 3, 10, -90, 2.2], ['trail', '', 0.9, 1.2], ['rune', '', 0.6, 1.6, 1, 0, 17]],
    h: [['slash', '', 0.22, 0, 12, 11, 0.12], ['theme', '', 1.15, 1, 0, 21, 0.88]],
  },
  chain: {
    cat: 'sword', label: '사슬 끌기', reach: 66, names: ['사슬 인력참', '닻 던지기', '쇠사슬 비상', '끌려가는 칼날'],
    desc: '사슬 달린 거대한 무기를 적에게 던져 꽂고, 사슬을 감아 날아가 걷어찬 뒤 공중 회전베기로 {p} 피해',
    T: 1.95, m: path([0.45, 0, 0, 0, 'atk0'], [0.7, 1, -5, 7, 'walk1', 2], [1.1, 1, 6, 22, 'atk0', 1, 2, 2], [1.3, 1, 10, 0, 'atk2', 2], [1.95, 1, 10, 0, 'atk2']),
    d: [['wpn', '', 0.1, 0.35, 0, 8, 10, 0, 1, 2, 7, -30, 1.6], ['wpn', '', 0.35, 1.7, 1, 2, 7, -30, 1, 2, 7, -30, 1.6], ['rope', 'chain', 0.15, 0.72, 1, -3, 9], ['trail', '', 0.45, 1.3], ['spin', '', 0.8, 1.3, 13], ['arc', '', 1.27, 1.65, 1, 6, 7, 17]],
    h: [['hitspark', '', 0.35, 1, 0, 10, 0.2], ['slash', '', 0.72, 1, 0, 11, 0.2], ['theme', '', 1.3, 1, 5, 19, 0.6]],
  },

  /* ── 활 ── */
  vine: {
    cat: 'bow', label: '덩굴 타기', reach: 72, names: ['덩굴 그네 사격', '밀림의 비행', '나무 사이 사냥', '덩굴 곡예'],
    desc: '큰 나무가 솟고, 덩굴을 잡아 적의 머리 위로 그네 타듯 날아가며 화살을 쏟고 뒤에서 마무리 사격, {p} 피해',
    T: 2.1, m: path([0.25, 0, 0, 13, 'atk0', 1], [1.05, 1, 16, 14, 'walk1', 0, -8], [1.25, 1, 18, 0, 'idle0', 2, 0, -1], [1.7, 1, 18, 0, 'atk1', 0, 0, -1], [2.1, 1, 18, 0, 'atk2', 0, 0, -1]),
    d: [['spr', 'lgtree', 0, 1.6, 0.6, 0, 0], ['rope', 'vine', 0.15, 1.08, 0.6, 0, 27], ['trail', '', 0.25, 1.2], ['shoth', 'arrow', 0.45, 0.65, 1, -4, 3], ['shoth', 'arrow', 0.6, 0.8, 1, 0, 3], ['shoth', 'arrow', 0.75, 0.95, 1, 4, 3], ['shoth', 'big', 1.45, 1.6, 1, 0, 6]],
    h: [['spark', '', 0.65, 1, -4, 9, 0.12], ['spark', '', 0.8, 1, 0, 9, 0.12], ['spark', '', 0.95, 1, 4, 9, 0.12], ['theme', '', 1.6, 1, 0, 18, 0.64]],
  },
  hawkride: {
    cat: 'bow', label: '매 타기', reach: 76, names: ['창공의 기수', '매 등 위의 폭격', '하늘 사냥', '맹금의 강습'],
    desc: '거대한 매를 타고 날아올라 적 위로 화살비를 퍼붓고, 매가 급강하하며 {p} 피해',
    T: 2.2, m: path([0.4, 0.2, 0, 22, 'cheer', 1], [1.2, 1, 8, 22, 'atk1', 0, 3], [1.5, 1, 0, 6, 'atk0', 2], [1.75, 1, 14, 5, 'cheer', 1], [1.9, 1, 16, 0, 'idle0', 0, 3], [2.2, 1, 16, 0, 'idle0']),
    d: [['ride', 'lghawk', 0.05, 1.78, 0, -6], ['trail', '', 1.2, 1.7], ['shoth', 'arrow', 0.55, 0.75, 1, -10, 1], ['shoth', 'arrow', 0.68, 0.88, 1, -5, 1], ['shoth', 'arrow', 0.8, 1, 1, 0, 1], ['shoth', 'arrow', 0.92, 1.1, 1, 5, 1], ['shoth', 'arrow', 1.04, 1.2, 1, 9, 1]],
    h: [['spark', '', 0.75, 1, -8, 9, 0.1], ['spark', '', 0.95, 1, -2, 9, 0.12], ['spark', '', 1.18, 1, 5, 10, 0.12], ['theme', '', 1.5, 1, 0, 20, 0.66]],
  },
  arrowride: {
    cat: 'bow', label: '화살 타기', reach: 76, names: ['화살 위의 질주', '관통 활강', '유성 화살 타기', '바람 탄 화살'],
    desc: '거대한 화살을 쏘고 그 위에 뛰어올라 날아가다가, 부딪히기 직전 뒤로 공중제비해 폭발시키며 {p} 피해',
    T: 1.9, m: path([0.3, 0, 0, 0, 'atk0'], [0.45, 0.1, 0, 10, 'walk1', 1], [0.85, 0.9, 0, 10, 'idle1', 2], [1.3, 0.3, 0, 0, 'walk1', 0, 17, 2], [1.9, 0.3, 0, 0, 'atk1']),
    d: [['bigarrow', '', 0.25, 0.9, 0, 6, 8, 1, 0, 7, 17], ['trail', '', 0.4, 1.3], ['ground', 'wave', 0.4, 1, 0, 0, 1, 0], ['shoth', 'arrow', 1, 1.2, 1, 0, 5], ['shoth', 'arrow', 1.1, 1.3, 1, 3, 5]],
    h: [['wind', '', 0.6, 0.5, 0, 9, 0.12], ['theme', '', 0.9, 1, 0, 20, 0.64], ['spark', '', 1.2, 1, 0, 9, 0.12], ['spark', '', 1.3, 1, 3, 9, 0.12]],
  },
  treetop: {
    cat: 'bow', label: '나무 꼭대기', reach: 72, names: ['세계수의 저격', '우듬지 난사', '가지 위의 파수꾼', '숲의 심판'],
    desc: '발밑에서 나무가 자라 하늘로 솟고, 꼭대기에서 난사한 뒤 뛰어내리며 거대한 화살을 꽂아 {p} 피해',
    T: 2.2, m: path([0.35, 0, 0, 23, 'cheer', 1], [1.15, 0, 0, 23, 'atk1'], [1.5, 0.7, 0, 24, 'atk0', 0, 5, 2], [1.7, 0.8, 0, 0, 'atk2', 2], [2.2, 0.8, 0, 0, 'atk2']),
    d: [['spr', 'lgtree', 0, 1.5, 0, 0, 0], ['shoth', 'arrow', 0.45, 0.65, 1, -6, 2], ['shoth', 'arrow', 0.6, 0.8, 1, 0, 2], ['shoth', 'arrow', 0.75, 0.95, 1, 6, 2], ['shoth', 'arrow', 0.9, 1.1, 1, 0, 2], ['trail', '', 1.15, 1.7], ['bigarrow', '', 1.4, 1.7, 0.75, 0, 26, 1, 0, 3, 15], ['rune', '', 1.2, 1.9, 1, 0, 17]],
    h: [['spark', '', 0.65, 1, -5, 9, 0.1], ['spark', '', 0.8, 1, 0, 9, 0.1], ['spark', '', 0.95, 1, 5, 9, 0.1], ['spark', '', 1.1, 1, 0, 9, 0.1], ['theme', '', 1.7, 1, 0, 20, 0.6]],
  },
  deer: {
    cat: 'bow', label: '사슴 타기', reach: 70, names: ['달리는 뿔', '숲길 질주 사격', '수사슴 돌파', '설원의 기수'],
    desc: '빛나는 수사슴을 타고 달리며 연달아 쏘고, 뿔로 들이받으며 뛰어넘어 {p} 피해',
    T: 2.1, m: path([0.3, 0, 0, 9, 'cheer', 1], [0.95, 0.75, 0, 9, 'atk1', 0], [1.5, 1, 18, 9, 'atk0', 0, 16], [1.75, 1, 20, 0, 'idle0', 0, 3], [2.1, 1, 20, 0, 'idle0', 0, 0, -1]),
    d: [['ride', 'lgdeer', 0, 1.6, 0, -9], ['ground', 'dust', 0.3, 1.3, 0, 0, 1, 0], ['shoth', 'arrow', 0.4, 0.55, 1, 0, 5], ['shoth', 'arrow', 0.6, 0.75, 1, 0, 5], ['shoth', 'arrow', 0.8, 0.95, 1, 0, 5], ['trail', '', 0.9, 1.6]],
    h: [['spark', '', 0.55, 1, 0, 9, 0.12], ['spark', '', 0.75, 1, 0, 9, 0.12], ['spark', '', 0.95, 1, 0, 9, 0.12], ['theme', '', 1.12, 1, 0, 19, 0.64]],
  },
  slide: {
    cat: 'bow', label: '미끄럼 사격', reach: 68, names: ['바람길 슬라이딩', '발밑 파고들기', '활주 곡사', '질풍 미끄럼'],
    desc: '바람을 타고 미끄러져 적의 발밑을 지나 뒤로 빠지고, 솟구쳐 올라 부채꼴로 쏘아 {p} 피해',
    T: 1.9, m: path([0.2, 0, 0, 0, 'atk0'], [0.65, 1, 16, 0, 'hurt', 1], [0.95, 1, 18, 18, 'atk0', 1, 0, -1], [1.35, 1, 18, 19, 'atk1', 0, 1, -1], [1.5, 1, 18, 0, 'atk2', 2, 0, -1], [1.9, 1, 18, 0, 'atk2', 0, 0, -1]),
    d: [['ground', 'wave', 0.2, 1, 0, 0, 1, 16], ['trail', '', 0.2, 1], ['shoth', 'arrow', 1, 1.15, 1, -7, 3], ['shoth', 'big', 1.05, 1.2, 1, 0, 3], ['shoth', 'arrow', 1.1, 1.25, 1, 7, 3], ['swirl', '', 0.65, 1.05, 1, 16, 12]],
    h: [['wind', '', 0.45, 1, 0, 12, 0.25], ['theme', '', 1.2, 1, 0, 19, 0.75]],
  },

  /* ── 총 ── */
  tank: {
    cat: 'gun', label: '탱크 돌진', reach: 70, names: ['전차 돌격', '강철 궤도 진격', '포탑 돌파', '중전차 유린'],
    desc: '갑자기 나타난 탱크에 올라타 적을 깔아뭉개며 돌진하고, 코앞에서 주포를 쏘아 {p} 피해',
    T: 2.3, m: path([0.35, 0, 0, 12, 'cheer', 1, 4], [1.25, 0.95, -6, 12, 'idle1', 2], [1.5, 0.95, -11, 12, 'atk1', 1], [1.85, 0.95, -11, 12, 'cheer'], [2.05, 0.95, -14, 0, 'idle0', 0, 4], [2.3, 0.95, -14, 0, 'idle0']),
    d: [['ride', 'lgtank', 0, 1.9, 0, -12], ['ground', 'dust', 0.35, 1.5, 0, 0, 1, -6], ['shot', 'shell', 1.28, 1.42, 0.95, 10, 9, 1, 6, 6], ['muzzle', '', 1.25, 1.5, 0.95, 9, 9, 9]],
    h: [['smoke', '', 0.7, 0.45, 0, 12, 0.12], ['smoke', '', 1.1, 0.9, 0, 14, 0.24], ['theme', '', 1.42, 1, 3, 21, 0.64]],
  },
  jetpack: {
    cat: 'gun', label: '제트팩 폭격', reach: 74, names: ['제트팩 융단 폭격', '하늘의 불청객', '분사 강습', '로켓 비상'],
    desc: '제트팩으로 솟아올라 적의 머리 위를 지나며 폭탄을 떨어뜨리고, 분사 불꽃으로 내려앉으며 {p} 피해',
    T: 2.1, m: path([0.35, 0, 0, 22, 'cheer', 2], [1.2, 1, 12, 24, 'atk1', 0, 2], [1.55, 1, 3, 0, 'atk2', 2], [2.1, 1, 3, 0, 'atk2']),
    d: [['ride', 'lgjet', 0, 1.7, -4, 2], ['trail', '', 0.2, 1.6], ['shoth', 'bomb', 0.55, 0.8, 1, -9, 1], ['shoth', 'bomb', 0.75, 1, 1, -2, 1], ['shoth', 'bomb', 0.95, 1.2, 1, 6, 1]],
    h: [['fire', '', 0.8, 1, -9, 11, 0.15], ['fire', '', 1, 1, -2, 11, 0.15], ['fire', '', 1.2, 1, 6, 11, 0.15], ['theme', '', 1.55, 1, 3, 19, 0.55]],
  },
  bike: {
    cat: 'gun', label: '오토바이 도약', reach: 72, names: ['폭주 도약', '무법자의 질주', '앞바퀴 들이받기', '굉음의 라이더'],
    desc: '오토바이를 몰고 연사하며 달려가 적을 뛰어넘고, 뒤에 버린 오토바이가 폭발하며 {p} 피해',
    T: 2.1, m: path([0.25, 0, 0, 7, 'cheer', 1], [0.8, 0.7, 0, 7, 'atk1', 2], [1.25, 1, 6, 10, 'atk0', 0, 15], [1.6, 1, 24, 0, 'walk1', 0, 9, 2], [2.1, 1, 24, 0, 'atk1', 0, 0, -1]),
    d: [['ride', 'lgbike', 0, 1.25, 0, -7], ['spr', 'lgbike', 1.25, 1.42, 1, 4, 1], ['ground', 'fire', 0.25, 1.3, 0, 0, 0.8, 0], ['shoth', 'bullet', 0.35, 0.45, 1, 0, 5], ['shoth', 'bullet', 0.5, 0.6, 1, 0, 5], ['shoth', 'bullet', 0.65, 0.75, 1, 0, 5], ['shoth', 'bullet', 1.75, 1.82, 1, 4, 5]],
    h: [['spark', '', 0.45, 1, 0, 8, 0.08], ['spark', '', 0.6, 1, 0, 8, 0.08], ['spark', '', 0.75, 1, 0, 8, 0.08], ['theme', '', 1.42, 1, 3, 21, 0.68], ['spark', '', 1.82, 1, 4, 8, 0.08]],
  },
  rocketjump: {
    cat: 'gun', label: '로켓 점프', reach: 66, names: ['로켓 점프 난사', '반동 비상탄', '폭발 도약', '거꾸로 난사'],
    desc: '발밑을 쏜 폭발로 솟구쳐 적의 머리 위에서 빙글빙글 돌며 난사하고, 총을 내리찍어 {p} 피해',
    T: 2, m: path([0.25, 0, 0, 0, 'atk2'], [0.7, 0.9, 0, 23, 'walk1', 1], [1.2, 1, 2, 23, 'atk1', 0, 3, 2], [1.4, 1, 0, 0, 'atk2', 2], [2, 1, 0, 0, 'atk2']),
    d: [['trail', '', 0.25, 1.45], ['spin', '', 0.7, 1.2, 9], ['shoth', 'bullet', 0.72, 0.82, 1, -10, 1], ['shoth', 'bullet', 0.82, 0.92, 1, 8, 1], ['shoth', 'bullet', 0.92, 1.02, 1, -3, 1], ['shoth', 'bullet', 1.02, 1.12, 1, 4, 1], ['wpn', '', 1.2, 1.75, 1, 4, 30, -90, 1, 4, 10, -90, 1.9]],
    h: [['fire', '', 0.25, 0, 0, 12, 0.12], ['spark', '', 0.84, 1, -4, 11, 0.12], ['spark', '', 1.02, 1, 2, 11, 0.14], ['theme', '', 1.4, 1, 2, 19, 0.62]],
  },
  cart: {
    cat: 'gun', label: '광차 질주', reach: 74, names: ['폭주 광차', '갱도 질주포', '레일 위의 난사', '황금 광맥 돌파'],
    desc: '땅에 레일이 깔리고 광차를 타고 달려가며 난사한 뒤, 광차를 들이받아 뒤집으며 {p} 피해',
    T: 2.1, m: path([0.3, 0, 0, 6, 'cheer', 1, 4], [1.05, 0.95, 0, 6, 'atk1', 2, 3], [1.5, 1, 20, 0, 'walk1', 0, 20, 2], [2.1, 1, 20, 0, 'atk1', 0, 0, -1]),
    d: [['ground', 'rail', 0, 1.7, 0, -10, 1, 10], ['ride', 'lgcart', 0.05, 1.05, 0, -6], ['spr', 'lgcart', 1.05, 1.2, 1, 2, 0], ['shoth', 'bullet', 0.4, 0.5, 1, 0, 5], ['shoth', 'bullet', 0.55, 0.65, 1, 0, 5], ['shoth', 'bullet', 0.7, 0.8, 1, 0, 5], ['shoth', 'bullet', 1.7, 1.78, 1, 2, 5]],
    h: [['spark', '', 0.5, 1, 0, 8, 0.1], ['spark', '', 0.65, 1, 0, 8, 0.1], ['spark', '', 0.8, 1, 0, 8, 0.1], ['theme', '', 1.12, 1, 2, 20, 0.6], ['spark', '', 1.78, 1, 2, 8, 0.1]],
  },
  heli: {
    cat: 'gun', label: '헬기 강습', reach: 78, names: ['헬기 강습 사격', '줄사다리 난사', '회전익 소탕', '공중 침투'],
    desc: '헬기 줄에 매달려 적 위를 훑으며 기총을 퍼붓고, 줄을 놓아 떨어지며 로켓과 함께 {p} 피해',
    T: 2.2, m: path([0.35, 0, 0, 5, 'cheer', 1], [1.25, 1, 4, 6, 'atk1', 0, -3], [1.5, 1, 12, 0, 'atk2', 2], [2.2, 1, 12, 0, 'atk1', 0, 0, -1]),
    d: [['ride', 'lgheli', 0, 1.3, 0, 15], ['ropeh', '', 0.05, 1.27, 0, 16], ['shoth', 'bullet', 0.45, 0.55, 1, -12, 1], ['shoth', 'bullet', 0.6, 0.7, 1, -7, 1], ['shoth', 'bullet', 0.75, 0.85, 1, -2, 1], ['shoth', 'bullet', 0.9, 1, 1, 3, 1], ['shot', 'shell', 1.3, 1.52, 1, 0, 30, 1, 0, 3]],
    h: [['spark', '', 0.55, 1, -9, 9, 0.09], ['spark', '', 0.7, 1, -5, 9, 0.09], ['spark', '', 0.85, 1, 0, 9, 0.09], ['spark', '', 1, 1, 4, 9, 0.09], ['theme', '', 1.52, 1, 0, 20, 0.64]],
  },

  /* ── 지팡이 ── */
  blink2: {
    cat: 'staff', label: '앞뒤 순간이동', reach: 68, names: ['앞뒤 점멸', '이중 공간 도약', '환영 교차', '시공 협공'],
    desc: '적의 앞으로, 다시 뒤로 순간이동하며 마법을 터뜨리고, 자기 무기를 닮은 거대한 환영을 내리쳐 {p} 피해',
    T: 2, m: path([0.2, 0, 0, 0, 'atk0'], [0.3, 0, 0, 0, 'atk0', 0, 0, 1, 0], [0.31, 1, -14, 0, 'atk1', 0, 0, 1, 0], [0.65, 1, -14, 0, 'atk1'], [0.75, 1, -14, 0, 'atk0', 0, 0, 1, 0], [0.76, 1, 15, 0, 'atk1', 0, 0, -1, 0], [2, 1, 15, 0, 'atk0', 0, 0, -1]),
    d: [['portal', '', 0.1, 0.45, 0, 0, 8, 7], ['portal', '', 0.25, 0.8, 1, -14, 8, 7], ['portal', '', 0.68, 1.15, 1, 15, 8, 7], ['wpn', '', 0.9, 1.25, 1, 0, 24, 90, 1, 0, 24, 90, 2.4], ['wpn', '', 1.25, 1.42, 1, 0, 24, 90, 1, 0, 9, -80, 2.4], ['wpn', '', 1.42, 1.85, 1, 0, 9, -80, 1, 0, 9, -80, 2.4], ['rune', '', 0.8, 1.75, 1, 0, 18]],
    h: [['arcane', '', 0.4, 1, -4, 12, 0.18], ['arcane', '', 0.85, 1, 4, 12, 0.18], ['theme', '', 1.42, 1, 0, 21, 0.64]],
  },
  broom: {
    cat: 'staff', label: '빗자루 비행', reach: 76, names: ['빗자루 야간 비행', '마녀의 폭격', '별가루 비행', '달밤의 곡예'],
    desc: '빗자루를 타고 적의 머리 위를 날며 마법 폭탄을 떨어뜨리고, 크게 돌아 내려오며 별가루를 터뜨려 {p} 피해',
    T: 2.2, m: path([0.35, 0, 0, 18, 'cheer', 1], [1.05, 1, 14, 20, 'idle1', 0, 3], [1.3, 1, 8, 25, 'idle1', 0, 0, -1], [1.6, 1, -10, 4, 'atk1', 2, 0, -1], [1.75, 1, -14, 0, 'idle0', 1], [2.2, 1, -14, 0, 'atk0']),
    d: [['ride', 'lgbroom', 0.05, 1.68, 0, -2], ['trail', '', 1, 1.65], ['sparkle', '', 0.2, 1.7], ['shoth', 'orb', 0.5, 0.72, 1, -8, 1], ['shoth', 'orb', 0.68, 0.9, 1, 0, 1], ['shoth', 'orb', 0.86, 1.08, 1, 8, 1]],
    h: [['arcane', '', 0.72, 1, -8, 10, 0.14], ['arcane', '', 0.9, 1, 0, 10, 0.14], ['arcane', '', 1.08, 1, 8, 10, 0.14], ['theme', '', 1.58, 1, -2, 20, 0.58]],
  },
  carpet: {
    cat: 'staff', label: '양탄자 광선', reach: 74, names: ['양탄자 광선', '사막의 비행술', '구름 위의 주문', '천일야화 섬광'],
    desc: '하늘을 나는 양탄자에 올라 적 위를 천천히 지나며 광선으로 땅을 훑고, 뛰어내려 {p} 피해',
    T: 2.2, m: path([0.35, 0, 0, 18, 'cheer', 1], [0.6, 0.5, 0, 20, 'atk0', 0], [1.35, 1, 10, 20, 'atk1', 0, 2], [1.6, 1, 2, 0, 'atk2', 2], [2.2, 1, 2, 0, 'atk2']),
    d: [['ride', 'lgcarpet', 0, 1.42, 0, -4], ['beamh', '', 0.6, 1.32, 1, -14, 1, 12], ['sparkle', '', 0.2, 1.4], ['rune', '', 1.2, 1.9, 1, 2, 17]],
    h: [['plasma', '', 0.75, 1, -9, 10, 0.12], ['plasma', '', 0.95, 1, -2, 10, 0.12], ['plasma', '', 1.15, 1, 5, 10, 0.14], ['theme', '', 1.6, 1, 2, 20, 0.62]],
  },
  sphere: {
    cat: 'staff', label: '마력구 굴리기', reach: 70, names: ['마력구 질주', '구르는 별', '수정 구체 돌진', '봉인구 굴리기'],
    desc: '거대한 마력 구슬 안에 들어가 데굴데굴 굴러 적을 짓이기고 튀어 오른 뒤, 떨어지며 깨뜨려 {p} 피해',
    T: 2.1, m: path([0.35, 0, 0, 5, 'atk0', 1], [1, 1, 6, 5, 'walk1', 2, 0, 2], [1.25, 1, 10, 20, 'walk1', 1, 0, 2], [1.5, 1, 0, 3, 'walk1', 2, 0, 2], [1.6, 1, 0, 0, 'atk2'], [2.1, 1, 0, 0, 'atk0']),
    d: [['orbh', '', 0.05, 1.5, 0, 8, 13], ['ground', 'fire', 0.35, 1.3, 0, 0, 1, 6], ['trail', '', 1, 1.5], ['rune', '', 1.2, 1.9, 1, 0, 17]],
    h: [['arcane', '', 0.75, 0.55, 0, 12, 0.14], ['arcane', '', 0.98, 1, 2, 14, 0.24], ['theme', '', 1.5, 1, 0, 21, 0.62]],
  },
  dragon: {
    cat: 'staff', label: '용 타기', reach: 78, names: ['정령룡의 숨결', '용기사 주문', '비늘 위의 현자', '용의 강림'],
    desc: '정령 용을 불러 올라타고 숨결을 뿜으며 적 위를 지나고, 용과 함께 내리꽂혀 {p} 피해',
    T: 2.3, m: path([0.4, 0, 0, 17, 'cheer', 1], [1.15, 0.7, 0, 19, 'atk1', 0, 3], [1.4, 0.9, 0, 26, 'atk0', 1], [1.65, 1, 2, 9, 'atk1', 2], [1.9, 1, 14, 6, 'cheer', 1], [2.3, 1, 16, 0, 'idle0', 1]),
    d: [['ride', 'lgdragon', 0, 1.95, 0, -8], ['breath', '', 0.5, 1.2, 1, 0, 2], ['trail', '', 1.35, 1.8], ['rune', '', 1.2, 2, 1, 0, 18]],
    h: [['theme', '', 0.7, 1, -4, 10, 0.12], ['theme', '', 0.92, 1, 0, 10, 0.12], ['theme', '', 1.14, 1, 4, 10, 0.12], ['theme', '', 1.65, 1, 2, 21, 0.64]],
  },
  comet: {
    cat: 'staff', label: '별똥별 변신', reach: 72, names: ['혜성 변신', '세 번 떨어지는 별', '별의 화신', '은하 충돌'],
    desc: '하늘로 솟아 빛나는 별로 변하고, 적에게 세 번 튀어 떨어져 점점 크게 터지며 {p} 피해',
    T: 2.1, m: path([0.35, 0, 0, 28, 'atk0', 2], [0.62, 1, -4, 0, 'walk1', 2, 0, 1, 0], [1, 1, 5, 0, 'walk1', 0, 20, 1, 0], [1.5, 1, 0, 0, 'walk1', 0, 27, 1, 0], [1.55, 1, 0, 0, 'atk2'], [2.1, 1, 0, 0, 'atk0']),
    d: [['orbh', 'star', 0.3, 1.5, 0, 6, 8], ['comet', '', 0.35, 1.5], ['rune', '', 0.4, 1.8, 1, 0, 18]],
    h: [['holy', '', 0.62, 1, -4, 13, 0.18], ['holy', '', 1, 1, 5, 15, 0.24], ['theme', '', 1.5, 1, 0, 22, 0.58]],
  },
};
export const LEGEND_MECH_IDS = Object.keys(LEGEND_MECHS);

/** 테마 → 스킬 이름 앞말 · 색 3벌 · 터지는 모양 · 마지막 타격 효과 [효과, 초, 값, 피해 몫] */
export const LEGEND_THEMES = {
  berserk: { pre: '광란의', cols: [['#ff5a3a', '#ffe0b0'], ['#ff3b4a', '#ffd0c0'], ['#ff8a3d', '#fff0c0']], look: 'fire', fx: ['bleed', 3, 0, 0.05], fxLabel: '출혈' },
  guard: { pre: '수호의', cols: [['#7fc8ff', '#ffffff'], ['#ffd447', '#fff6d8'], ['#a8c8ff', '#ffffff']], look: 'shield', fx: ['stun', 0.7, 0, 0], fxLabel: '기절' },
  hunter: { pre: '사냥꾼의', cols: [['#9be15d', '#f4ffd8'], ['#ffcc33', '#fff6d0'], ['#5fd08a', '#e8ffe8']], look: 'spark', fx: ['vuln', 3, 0.2, 0], fxLabel: '받는 피해 20% 증가' },
  arcane: { pre: '비전의', cols: [['#c07bff', '#f0d8ff'], ['#7fe3ff', '#ffffff'], ['#ff8af0', '#ffe8fc']], look: 'arcane', fx: ['stun', 0.5, 0, 0], fxLabel: '기절' },
  gold: { pre: '황금빛', cols: [['#ffd447', '#fffbe0'], ['#ffb84a', '#fff4c8'], ['#ffe680', '#ffffff']], look: 'holy', fx: ['slow', 2.5, 0.4, 0], fxLabel: '둔화' },
  giant: { pre: '거인의', cols: [['#ffa060', '#ffe8c8'], ['#b0d080', '#f0ffd8'], ['#e0b070', '#fff0d8']], look: 'smoke', fx: ['stun', 0.8, 0, 0], fxLabel: '기절' },
  wind: { pre: '질풍의', cols: [['#8affd8', '#ffffff'], ['#a8dcff', '#ffffff'], ['#d0ff8a', '#ffffff']], look: 'wind', fx: ['slow', 2, 0.35, 0], fxLabel: '둔화' },
  fire: { pre: '불타는', cols: [['#ff7a2a', '#fff0a8'], ['#ff4a2a', '#ffd070'], ['#ffa02a', '#fff8d0']], look: 'fire', fx: ['burn', 3, 0, 0.06], fxLabel: '화상' },
  frost: { pre: '얼어붙은', cols: [['#8fd8ff', '#ffffff'], ['#b0ecff', '#ffffff'], ['#70b0ff', '#e8f8ff']], look: 'frost', fx: ['slow', 3, 0.55, 0], fxLabel: '강한 둔화' },
  storm: { pre: '뇌전의', cols: [['#ffe95a', '#ffffff'], ['#9fb8ff', '#ffffff'], ['#c8a0ff', '#fff8ff']], look: 'plasma', fx: ['stun', 0.6, 0, 0], fxLabel: '감전 기절' },
  life: { pre: '생명의', cols: [['#6fe08a', '#f0fff0'], ['#ff8aa8', '#fff0f4'], ['#a0e860', '#f8ffe0']], look: 'holy', fx: ['slow', 2, 0.3, 0], heal: 0.03, fxLabel: '체력 3% 회복 · 둔화' },
  shadow: { pre: '그림자', cols: [['#9a7aff', '#e8dcff'], ['#7a6ac8', '#d8d0ff'], ['#c86aff', '#f8e0ff']], look: 'arcane', fx: ['vuln', 3, 0.2, 0], fxLabel: '받는 피해 20% 증가' },
  holy: { pre: '성스러운', cols: [['#fff0a0', '#ffffff'], ['#ffe0b0', '#ffffff'], ['#e8f0ff', '#ffffff']], look: 'holy', fx: ['stun', 0.5, 0, 0], heal: 0.02, fxLabel: '체력 2% 회복 · 기절' },
  scholar: { pre: '현자의', cols: [['#7fb8ff', '#f0f8ff'], ['#70e0c8', '#f0fffa'], ['#c8a8ff', '#f8f0ff']], look: 'arcane', fx: ['slow', 2.5, 0.4, 0], fxLabel: '둔화' },
  blood: { pre: '핏빛', cols: [['#ff4d6d', '#ffd0d8'], ['#e0304a', '#ffb0b8'], ['#ff7a8a', '#ffe8ec']], look: 'blood', fx: ['bleed', 3, 0, 0.06], heal: 0.02, fxLabel: '출혈 · 체력 2% 회복' },
  star: { pre: '별빛', cols: [['#a8c0ff', '#ffffff'], ['#ffe08a', '#ffffff'], ['#ffa8f0', '#ffffff']], look: 'holy', fx: ['vuln', 2.5, 0.15, 0], fxLabel: '받는 피해 15% 증가' },
};

/** 재사용 대기(초) · 이펙트 크기: Lv1 0.75배 → Lv90 이상 1.65배 */
export const LEGEND_CD = 13;
const lvU = (lv) => Math.max(0, Math.min(1, ((Number(lv) || 1) - 1) / 89));
export const legendScale = (lv) => Math.round((0.75 + 0.9 * lvU(lv)) * 100) / 100;
/** 이펙트 단계 (1 작음 · 2 중간 · 3 웅장): 단계마다 충격파 · 빛기둥 · 여진이 더해진다 */
export const legendVolume = (lv) => { const s = legendScale(lv); return s >= 1.35 ? 3 : s >= 1.05 ? 2 : 1; };
export const VOLUME_LABELS = { 1: '작음', 2: '중간', 3: '웅장' };
const multAt = (lv) => Math.round((1.8 + 1.2 * lvU(lv)) * 100) / 100;

/** 레이드 단계마다 무기 테마 (보스에 맞게) */
const RAID_THEMES = ['life', 'blood', 'fire', 'frost', 'guard', 'storm', 'shadow', 'gold', 'berserk', 'star'];

/** 전설 무기 → { mech, name, color, color2 } (이름은 모두 다르다) */
const TABLE = (() => {
  const out = new Map();
  const seen = new Map();
  const add = (id, cat, theme, lv) => {
    const mechs = LEGEND_MECH_IDS.filter((k) => LEGEND_MECHS[k].cat === cat);
    const th = LEGEND_THEMES[theme] || LEGEND_THEMES.arcane;
    const key = `${cat}|${theme}`;
    const n = seen.get(key) || 0;
    seen.set(key, n + 1);
    // 테마마다 시작하는 동작이 달라서, 낮은 레벨에서도 여섯 동작이 고르게 나온다
    const shift = Object.keys(LEGEND_THEMES).indexOf(theme);
    const mech = mechs[(n + shift) % mechs.length];
    const names = LEGEND_MECHS[mech].names;
    const [color, color2] = th.cols[(n + Math.floor(n / mechs.length)) % th.cols.length];
    out.set(id, { id, cat, theme: LEGEND_THEMES[theme] ? theme : 'arcane', lv, mech, name: `${th.pre} ${names[Math.floor(n / mechs.length) % names.length]}`, color, color2 });
  };
  for (const u of UNIQUES) if (WEAPON_CATS.includes(u.cat)) add(u.id, u.cat, u.theme, u.lv);
  for (const s of SETS) add(s.id, s.weapon, s.theme, s.lv);
  for (const r of RAID_SETS) for (const p of r.pieces) if (WEAPON_CATS.includes(p.cat)) add(p.id, p.cat, RAID_THEMES[r.tier - 1], p.lv);
  return out;
})();

/** 'lg:U0001:34' = 전설 무기 열쇠 : 장비 레벨 (자동 시전 스킬의 job 자리에 들어간다) */
export const isLegendKey = (k) => typeof k === 'string' && k.startsWith('lg:');
export function legendAutoByKey(key) {
  if (!isLegendKey(key)) return null;
  const [, id, l] = key.split(':');
  const d = TABLE.get(id);
  if (!d) return null;
  const lv = Math.max(1, Math.min(200, Number(l) || d.lv));
  const m = LEGEND_MECHS[d.mech];
  const th = LEGEND_THEMES[d.theme];
  return {
    job: `lg:${id}:${lv}`, legend: id, tier: 4, name: d.name, mech: 'legend', lg: d.mech, label: m.label, color: d.color, color2: d.color2,
    cd: LEGEND_CD, mult: multAt(lv), reach: m.reach, scale: legendScale(lv), vol: legendVolume(lv),
    seq: { T: m.T, m: m.m, d: m.d, h: m.h }, look: th.look, fx: th.fx, heal: th.heal || 0,
  };
}

/** 장비 → 고유 스킬 (전설 무기가 아니면 null) */
export function legendSkillOf(item) {
  if (!item || item.slot !== 'weapon' || item.rarity !== 'legendary') return null;
  const cat = item.weaponType || 'sword';
  let id = item.uid || item.set || (item.raid ? `R${item.raid}-${cat}` : null);
  if (!id || !TABLE.has(id)) {
    // 번호가 없는 예전 전설 무기: 이름으로 하나 정한다
    const pool = UNIQUES.filter((u) => u.cat === cat);
    id = pool[hashString(String(item.name || item.id || cat)) % pool.length].id;
  }
  return legendAutoByKey(`lg:${id}:${Math.round(item.level) || 1}`);
}

/** 설명 한 줄 */
export function legendDesc(a) {
  const d = TABLE.get(a.legend);
  return `${a.cd}초마다 ${LEGEND_MECHS[a.lg].desc.replace('{p}', `공격력의 ${Math.round(a.mult * 100)}%`)} + ${LEGEND_THEMES[d.theme].fxLabel}`;
}

/** 그림을 만들 장비 모양 (item-art.js) */
export function legendWeaponStub(id) {
  const u = uniqueById(id);
  if (u) return { slot: 'weapon', weaponType: u.cat, rarity: 'legendary', base: u.base, uid: u.id, level: u.lv, name: u.name };
  const raid = /^R(\d+)-(\w+)$/.exec(id);
  if (raid) {
    const r = RAID_SETS[Number(raid[1]) - 1];
    const p = r.pieces.find((x) => x.id === id);
    const base = BASES.filter((b) => b.cat === p.cat && b.req <= p.lv).sort((a, b) => b.req - a.req)[0];
    return { slot: 'weapon', weaponType: p.cat, rarity: 'legendary', base: base.id, raid: r.tier, level: p.lv, name: p.name };
  }
  const s = setById(id);
  const p = s && s.pieces.find((x) => x.slot === 'weapon');
  return p ? { slot: 'weapon', weaponType: p.cat, rarity: 'legendary', base: p.base, set: s.id, level: p.lv, name: p.name } : null;
}

/** 전설 무기 전부 (목록 · 엑셀) */
export const allLegendSkills = () => [...TABLE.values()].map((d) => ({ ...d, weapon: legendWeaponStub(d.id), auto: legendAutoByKey(`lg:${d.id}:${d.lv}`) }));
