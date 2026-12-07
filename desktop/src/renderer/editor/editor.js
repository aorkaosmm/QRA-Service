// 관리자 편집기 (관리자 모드 전용)
// 레벨 · 경험치 · 골드 · 직업 · 장비(부위 · 등급 · 능력치 · 강화 · 잠재능력) · 보석 · 던전/레이드 · 모험 기록 · 저장 데이터(JSON)를
// 조건 · 비용 없이 정한다. 바꾸는 일은 모두 게임 엔진의 admin/* 동작으로 보내고, 엔진이 관리자 모드인지 다시 확인한다.
// Windows: 위젯과 따로 뜨는 창(editor/index.html). 안드로이드 · 웹: 앱 위를 덮는 전체 화면(openEditorOverlay).
import {
  RARITIES, RARITY_ORDER, SLOTS, SLOT_ORDER, GEMS, GEM_ORDER, PITY, RAID, DAY_DUNGEON, xpToNext,
} from '../../core/constants.js';
import { isAdmin, ADMIN_LIMITS } from '../../core/engine.js';
import { FIELD_KILL_TARGET, FIELD_MAX_STAGE, fieldStage, fieldProgress } from '../../core/field-stages.js';
import { heroStats, combatPower } from '../../core/progression.js';
import {
  JOBS, CLASS_IDS, WEAPON_TYPES, WEAPON_LABELS, jobPathName, currentJob, jobBonus, jobSkill,
} from '../../core/jobs.js';
import { baseItemStats, modLines, itemKindLabel } from '../../core/items.js';
import { ILVL_MAX } from '../../core/item-db.js';
import {
  ENHANCE, AWAKEN_MAX, POT_GRADES, POT_ORDER, POT_OPTIONS, enhOf, effectiveStats, potLineText, potLineValue, rollPotLines,
} from '../../core/forge.js';
import { createRng } from '../../core/rng.js';
import { DECO_CATS, DECO_ITEMS, DECO_EXCHANGE, exchangeLeft } from '../../core/deco.js';
import { dayKey } from '../../core/dates.js';
import { itemIcon, gemIcon, uiIcon, drawHero } from '../shared/sprite-canvas.js';
import { jobLook } from '../../shared/job-looks.js';
import { setFxOf } from '../../shared/set-fx.js';
import { esc, toast, confirmDialog } from '../widget/ui.js';

const fmt = (n) => Math.round(Number(n) || 0).toLocaleString('ko-KR');
const STAT_KEYS = ['atk', 'def', 'hp', 'luck'];
const STAT_LABEL = { atk: '공격력', def: '방어력', hp: '체력', luck: '행운' };
const STAT_SHORT = { atk: '공', def: '방', hp: '체', luck: '행' };
const MAX_ENH = ENHANCE.baseMax + ENHANCE.breakStep * ENHANCE.maxBreaks;
const RECORDS = [
  ['questsDone', '완료한 임무'], ['slimesDefeated', '처치한 슬라임'], ['kingsDefeated', '킹 슬라임 토벌'], ['faints', '기절'],
  ['itemsFound', '획득한 장비'], ['legendaryFound', '전설 장비'], ['goldEarned', '누적 골드'], ['chestsOpened', '연 상자'],
  ['rewardsBought', '산 나만의 보상'], ['gemsEarned', '얻은 보석'], ['dungeonSec', '던전 사냥 시간(초)'], ['fieldBossRuns', '필드 보스 참가'],
  ['fieldBossBest', '필드 보스 최고 순위'], ['raidClears', '레이드 토벌'], ['raidBest', '레이드 최고 단계'], ['auctionSold', '경매 판매'],
  ['auctionBought', '경매 구매'], ['piecesEarned', '모은 달력조각'],
];
const SECTIONS = [['hero', '용사'], ['job', '직업'], ['items', '장비'], ['gems', '보석'], ['deco', '꾸미기'], ['play', '사냥터 · 던전'], ['stats', '기록'], ['raw', '고급']];
const LEVEL_PRESETS = [1, 10, 30, 60, 100, 200];
const GOLD_PRESETS = [0, 10000, 1000000];
const FILTERS = [['all', '전체'], ...SLOT_ORDER.map((k) => [k, SLOTS[k].label]), ['equipped', '장착 중']];

/** 상태 → 입력칸 값 (data-f) */
const FIELDS = {
  'hero.name': (s) => s.profile.name,
  'hero.level': (s) => s.hero.level,
  'hero.xp': (s) => s.hero.xp,
  'hero.gold': (s) => s.hero.gold,
  'deco.pieces': (s) => s.deco.pieces,
  'play.tickets': (s) => s.raid.tickets,
  'play.pityE': (s) => s.pity.sinceEpic,
  'play.pityL': (s) => s.pity.sinceLegendary,
  'play.fstage': (s) => fieldProgress(s).stage.n,
  'play.fkills': (s) => fieldProgress(s).kills,
  ...Object.fromEntries(GEM_ORDER.map((g) => [`gem.${g}`, (s) => s.gems[g] || 0])),
  ...Object.fromEntries(RECORDS.map(([k]) => [`stat.${k}`, (s) => s.stats[k] || 0])),
};

/* ── 여는 방법 ─────────────────────────── */

let overlayClose = null;

/** 설정 · 머리말에서 편집기 열기: Windows 는 따로 뜨는 창, 그 밖에는 앱 위 전체 화면 */
export function openEditor(ctx) {
  if (!isAdmin(ctx.state)) return;
  if (ctx.api.openEditor) {
    ctx.api.openEditor();
    return;
  }
  openEditorOverlay(ctx);
}

export function openEditorOverlay(ctx) {
  if (overlayClose) return;
  const host = document.createElement('div');
  host.id = 'editor-overlay';
  host.className = 'editor-overlay';
  (document.getElementById('app') || document.body).appendChild(host);
  document.documentElement.classList.add('editor-open');
  const unmount = mountEditor(host, {
    api: ctx.api,
    state: ctx.state,
    onClose: () => closeEditorOverlay(),
  });
  overlayClose = () => {
    unmount();
    host.remove();
    document.documentElement.classList.remove('editor-open');
    overlayClose = null;
  };
}

/** 앱 위 편집기가 열려 있으면 닫는다 (안드로이드 뒤로 가기) */
export function closeEditorOverlay() {
  if (!overlayClose) return false;
  overlayClose();
  return true;
}

/* ── 편집기 ─────────────────────────── */

/**
 * root 안에 편집기를 그린다. 돌려주는 함수로 정리(구독 해제).
 * standalone = 따로 뜬 창 (닫기 = 창 닫기)
 */
export function mountEditor(root, { api, state, onClose, standalone = false }) {
  let s = state;
  let draft = newDraft(s);
  let filter = 'all';
  let listSig = '';
  let gearKey = '';
  let closed = false;

  root.innerHTML = shellHtml(standalone);
  const $ = (sel) => root.querySelector(sel);
  const $$ = (sel) => [...root.querySelectorAll(sel)];
  const body = $('.ed-body');
  const sec = (k) => $(`[data-sec="${k}"]`);
  sec('hero').innerHTML = heroHtml();
  sec('job').innerHTML = jobHtml();
  sec('items').innerHTML = itemsHtml();
  sec('gems').innerHTML = gemsHtml();
  sec('deco').innerHTML = decoHtml();
  sec('play').innerHTML = playHtml();
  sec('stats').innerHTML = statsHtml();
  sec('raw').innerHTML = rawHtml();

  const close = () => {
    if (closed) return;
    closed = true;
    if (onClose) onClose();
    else if (standalone) window.close();
  };

  async function run(type, payload, okMsg) {
    const res = await api.dispatch(type, payload);
    if (!res || !res.ok) {
      toast(esc((res && res.error) || '실패했어요.'), { kind: 'error' });
      return null;
    }
    if (okMsg) toast(okMsg);
    return res;
  }

  /* 입력칸 ↔ 상태: 고치는 중(dirty)이거나 입력 중인 칸은 건드리지 않는다 */
  function syncFields({ force = false, within = root } = {}) {
    for (const el of within.querySelectorAll('[data-f]')) {
      const get = FIELDS[el.dataset.f];
      if (!get) continue;
      if (!force && (el.dataset.dirty === '1' || el === document.activeElement)) continue;
      el.value = String(get(s));
      delete el.dataset.dirty;
    }
  }

  function clean(k) {
    const box = sec(k);
    box.querySelectorAll('[data-dirty]').forEach((el) => { delete el.dataset.dirty; });
    syncFields({ force: true, within: box });
    if (k === 'job') fillJobs(s.job.path);
  }

  const num = (sel) => {
    const el = $(sel);
    return el ? Number(el.value) : NaN;
  };

  /* ── 직업 선택 상자 (1차 → 2차 → 3차) ── */
  function fillJobs(path) {
    const [a, b, c] = [1, 2, 3].map((t) => $(`[data-f="job.${t}"]`));
    const opt = (id) => `<option value="${id}">${esc(JOBS[id].name)}</option>`;
    a.innerHTML = `<option value="">초보자</option>${CLASS_IDS.map(opt).join('')}`;
    a.value = path[0] || '';
    const kids1 = path[0] ? JOBS[path[0]].children : [];
    b.innerHTML = `<option value="">${path[0] ? '(1차까지)' : '-'}</option>${kids1.map(opt).join('')}`;
    b.value = path[1] || '';
    b.disabled = !path[0];
    const kids2 = path[1] ? JOBS[path[1]].children : [];
    c.innerHTML = `<option value="">${path[1] ? '(2차까지)' : '-'}</option>${kids2.map(opt).join('')}`;
    c.value = path[2] || '';
    c.disabled = !path[1];
    [a, b, c].forEach((el) => { delete el.dataset.dirty; });
    jobInfo();
  }
  function pickedPath() {
    const out = [];
    for (const t of [1, 2, 3]) {
      const v = $(`[data-f="job.${t}"]`).value;
      if (!v) break;
      out.push(v);
    }
    return out;
  }
  function jobInfo() {
    const path = pickedPath();
    const j = currentJob(path);
    const b = jobBonus(path);
    const sk = jobSkill(path);
    const pct = (v) => `+${Math.round(v * 100)}%`;
    $('[data-live="jobinfo"]').innerHTML = `${esc(jobPathName(path))}<br>보너스 공격 ${pct(b.atk)} · 방어 ${pct(b.def)} · 체력 ${pct(b.hp)} · 행운 ${pct(b.luck)}
      · 필살기 「${esc(sk.name)}」 ×${sk.mult}${j ? ` · 무기 ${WEAPON_LABELS[j.weapon]}` : ''}`;
  }

  /* ── 장비 폼 ── */
  const form = () => $('[data-live="iform"]');

  function renderForm() {
    form().innerHTML = itemFormHtml(draft, s);
    renderPreview();
  }

  /** 폼에 적힌 값 → draft */
  function readForm() {
    const f = form();
    const val = (k) => {
      const el = f.querySelector(`[data-i="${k}"]`);
      return el ? el.value : '';
    };
    draft.name = val('name');
    draft.level = val('level');
    draft.ilvl = val('ilvl');
    for (const k of STAT_KEYS) draft[k] = val(k);
    draft.enhLv = val('enhLv');
    draft.breaks = val('breaks');
    draft.awaken = val('awaken');
    draft.raid = Number(val('raid')) || 0;
    const chk = (k) => Boolean(f.querySelector(`[data-i="${k}"]`)?.checked);
    draft.locked = chk('locked');
    draft.equip = chk('equip');
    if (draft.potGrade) {
      draft.lines = [0, 1, 2, 3].map((i) => ({ k: val(`lineK${i}`), v: val(`lineV${i}`) })).filter((l) => l.k);
    }
  }

  function renderPreview() {
    const box = form().querySelector('[data-live="ipreview"]');
    if (box) box.innerHTML = previewHtml(draft, draft.id ? s.inventory.find((x) => x.id === draft.id) : null);
  }

  function setBaseStats() {
    const lv = clampNum(draft.level, 1, ADMIN_LIMITS.level, s.hero.level);
    Object.assign(draft, baseItemStats({ slot: draft.slot, rarity: draft.rarity, level: lv, weaponType: draft.weaponType }));
  }

  function itemPayload(d, { withId = true } = {}) {
    const out = {
      slot: d.slot,
      weaponType: d.weaponType,
      rarity: d.rarity,
      name: String(d.name || '').trim(),
      level: clampNum(d.level, 1, ADMIN_LIMITS.level, s.hero.level),
      ilvl: String(d.ilvl ?? '').trim() === '' ? null : clampNum(d.ilvl, 1, ILVL_MAX, null),
      enh: {
        lv: clampNum(d.enhLv, 0, MAX_ENH, 0),
        breaks: clampNum(d.breaks, 0, ENHANCE.maxBreaks, 0),
        awaken: clampNum(d.awaken, 0, AWAKEN_MAX, 0),
      },
      pot: d.potGrade ? { grade: d.potGrade, lines: d.lines.map((l) => ({ k: l.k, v: Number(l.v) || potLineValue(l.k, d.potGrade, pseudoItem(d)), g: d.potGrade })) } : null,
      locked: Boolean(d.locked),
      raid: Number(d.raid) || 0,
      equip: Boolean(d.equip),
    };
    for (const k of STAT_KEYS) out[k] = clampNum(d[k], 0, ADMIN_LIMITS.stat, 0);
    if (withId && d.id) out.id = d.id;
    return out;
  }

  /* ── 장비 목록 ── */
  function renderList(force = false) {
    const eq = new Set(Object.values(s.hero.equipment).filter(Boolean));
    const sig = JSON.stringify([filter, draft.id, s.hero.equipment, s.inventory.map((it) => [it.id, it.name, it.rarity, it.slot, it.level, it.atk, it.def, it.hp, it.luck, it.enh, it.pot && it.pot.grade, it.locked, it.raid, it.weaponType])]);
    if (!force && sig === listSig) return;
    listSig = sig;
    const items = s.inventory
      .filter((it) => (filter === 'all' ? true : filter === 'equipped' ? eq.has(it.id) : it.slot === filter))
      .sort((a, b) => (eq.has(b.id) - eq.has(a.id)) || RARITIES[b.rarity].rank - RARITIES[a.rarity].rank || b.level - a.level || b.createdAt - a.createdAt);
    $('[data-live="ifilter"]').innerHTML = FILTERS.map(([k, l]) => `<button type="button" data-ifilter="${k}" class="${filter === k ? 'on' : ''}">${l}</button>`).join('');
    $('[data-live="ilist"]').innerHTML = items.length ? items.map((it) => rowHtml(it, eq.has(it.id), it.id === draft.id)).join('') : '<div class="empty">장비가 없어요.</div>';
    $('[data-live="invcount"]').textContent = `가방 ${s.inventory.length}/300`;
  }

  /* ── 상태가 바뀔 때 ── */
  function refresh() {
    if (!isAdmin(s)) {
      close();
      return;
    }
    const st = heroStats(s);
    if (standalone) document.documentElement.dataset.theme = s.settings.theme;
    $('[data-live="sum"]').innerHTML = `${esc(s.profile.name)} · Lv.${st.level} · ${esc(jobPathName(s.job.path))} · 전투력 ${fmt(combatPower(s))} · ${fmt(s.hero.gold)}G`;
    const key = JSON.stringify([s.hero.equipment, s.inventory.length, s.job.path]);
    if (key !== gearKey) {
      gearKey = key;
      const cv = $('.ed-hero');
      const sc = Math.max(1, Math.round(2 * Math.max(1, window.devicePixelRatio || 1)));
      cv.width = 32 * sc;
      cv.height = 24 * sc;
      drawHero(cv, 'idle0', { ...st.gear, job: st.job ? st.job.id : null }, { scale: sc, aura: st.job ? jobLook(st.job.id).aura : null, t: 0.6, setFx: setFxOf(st.gear) });
    }
    $('[data-live="xpmax"]').textContent = `0~${fmt(xpToNext(s.hero.level) - 1)}`;
    $('[data-live="jobnow"]').textContent = `지금: ${jobPathName(s.job.path)}`;
    const jobDirty = $$('[data-f^="job."]').some((el) => el.dataset.dirty === '1');
    if (!jobDirty && pickedPath().join() !== s.job.path.join()) fillJobs(s.job.path);
    syncFields();
    // 고치던 장비가 사라졌으면 새 장비 만들기로
    if (draft.id && !s.inventory.some((it) => it.id === draft.id)) {
      draft = newDraft(s);
      renderForm();
    } else {
      const head = form().querySelector('[data-live="ihead"]');
      if (head) head.innerHTML = itemHeadHtml(draft, s);
    }
    renderList();
    const ses = s.raid.session;
    $('[data-live="raidnow"]').textContent = ses ? `${ses.tier}단계 진행 중` : '없음';
    const d = s.dungeon;
    $('[data-live="dgnow"]').textContent = `${Math.floor((d.usedSec || 0) / 60)}분 / ${DAY_DUNGEON.dailySec / 60}분${d.activeSince ? ' · 지금 사냥 중' : ''}`;
    const fb = s.fieldBoss;
    $('[data-live="fbnow"]').textContent = fb.enteredAt ? (fb.result ? `${fb.result.rank}위로 끝남` : '싸우는 중') : '오늘 아직 안 함';
    const fp = fieldProgress(s);
    const today = dayKey(Date.now(), s.settings.dayStartHour);
    const owned = DECO_CATS.reduce((n, { key }) => n + DECO_ITEMS[key].filter((it) => it.price > 0 && s.deco.owned.includes(`${key}:${it.id}`)).length, 0);
    const paid = DECO_CATS.reduce((n, { key }) => n + DECO_ITEMS[key].length - 1, 0);
    $('[data-live="deconow"]').textContent = `산 꾸미기 ${owned}/${paid} · 오늘 남은 교환 골드 ${exchangeLeft(s, today, 'gold')}/${DECO_EXCHANGE.gold.perDay} · 보석 ${exchangeLeft(s, today, 'gems')}/${DECO_EXCHANGE.gems.perDay}`;
    $('[data-live="coinnow"]').textContent = `${fmt(s.daily.coins || 0)} / ${fmt(fp.stage.coinCap)}G (${fp.stage.n}단계 한도)`;
    $('[data-live="fieldnow"]').textContent = `지금 ${fp.stage.n}단계 「${fp.stage.name}」 · ${fmt(fp.kills)} / ${fmt(FIELD_KILL_TARGET)}마리${fp.bossReady ? ' · 보스 등장' : ''} · 보스 처치 ${fmt(fp.clears)}회`;
  }

  /* ── 누르기 ── */
  const ACTIONS = {
    nav: (el) => {
      const target = sec(el.dataset.k);
      if (target) body.scrollTo({ top: target.offsetTop - 6, behavior: 'smooth' });
    },
    close: () => close(),
    lock: async () => {
      if (!(await confirmDialog('관리자 모드를 끌까요?<br><span style="color:var(--muted)">다시 켜려면 설정 › 계정에서 관리자 키를 넣어요.</span>', { ok: '끄기', danger: true }))) return;
      await run('admin/lock', {}, '관리자 모드를 껐어요');
    },
    revert: (el) => clean(el.dataset.sec),

    // 용사
    'save-hero': async () => {
      const payload = { name: $('[data-f="hero.name"]').value, level: num('[data-f="hero.level"]'), xp: num('[data-f="hero.xp"]'), gold: num('[data-f="hero.gold"]') };
      if (await run('admin/hero', payload, '용사 정보를 저장했어요')) clean('hero');
    },
    lv: async (el) => {
      if (await run('admin/hero', { level: Number(el.dataset.v), xp: 0 }, `레벨 ${el.dataset.v}로 정했어요`)) clean('hero');
    },
    gold: async (el) => {
      if (await run('admin/hero', { gold: Number(el.dataset.v) }, `골드를 ${fmt(el.dataset.v)}G로 정했어요`)) clean('hero');
    },
    heal: () => run('admin/heal', {}, '용사 체력을 모두 채웠어요'),

    // 직업
    'save-job': async () => {
      const path = pickedPath();
      const id = path[path.length - 1] || null;
      if (!(await run('admin/job', { id }, `직업: ${esc(jobPathName(path))}`))) return;
      clean('job');
      if (id && $('[data-x="jobWeapon"]').checked) {
        await run('admin/item', { slot: 'weapon', weaponType: JOBS[id].weapon, rarity: 'legendary', level: s.hero.level, equip: true }, `${WEAPON_LABELS[JOBS[id].weapon]}(전설)을 만들어 장착했어요`);
      }
    },

    // 장비
    'gear-set': async () => {
      const rarity = $('[data-x="setRarity"]').value;
      const lv = Number($('[data-x="setEnh"]').value);
      const awaken = Number($('[data-x="setAwaken"]').value);
      const grade = $('[data-x="setPot"]').value;
      if (s.inventory.length + SLOT_ORDER.length > 300) {
        toast('가방 자리가 모자라요. 장비를 조금 지워 주세요.', { kind: 'error' });
        return;
      }
      const job = currentJob(s.job.path);
      const held = s.inventory.find((it) => it.id === s.hero.equipment.weapon);
      const weaponType = job ? job.weapon : held ? held.weaponType || 'sword' : 'sword';
      const maxHp = heroStats(s).maxHp;
      for (const slot of SLOT_ORDER) {
        const res = await run('admin/item', {
          slot, weaponType, rarity, level: s.hero.level, enh: { lv, breaks: 0, awaken }, pot: grade ? { grade } : null, equip: true, heal: false,
        });
        if (!res) return;
      }
      // 체력 채우기 연출은 한 벌을 다 입은 뒤 한 번
      if (heroStats(s).maxHp > maxHp) await run('admin/heal', {});
      toast(`${RARITIES[rarity].label} 장비 한 벌(+${lv})을 만들어 장착했어요`);
    },
    'new-draft': () => {
      draft = newDraft(s, draft);
      renderForm();
      renderList(true);
    },
    'base-stats': () => {
      readForm();
      setBaseStats();
      draft.statsAuto = true;
      renderForm();
    },
    'pot-roll': () => {
      readForm();
      const it = pseudoItem(draft);
      const rng = createRng(`${Date.now()}|${Math.random()}`);
      draft.lines = rollPotLines(rng, it, draft.potGrade).map((l) => ({ k: l.k, v: l.v }));
      renderForm();
    },
    'item-save': async () => {
      readForm();
      const p = itemPayload(draft);
      const res = await run('admin/item', p);
      if (!res) return;
      const ev = res.events.find((e) => e.type === 'adminSaved' && e.what === 'item');
      toast(p.id ? `「${esc(ev ? ev.name : p.name)}」 저장했어요` : `「${esc(ev ? ev.name : '새 장비')}」 만들었어요`);
      const it = ev && s.inventory.find((x) => x.id === ev.id);
      draft = it ? draftFromItem(it) : newDraft(s, draft);
      renderForm();
      renderList(true);
    },
    'item-copy': async () => {
      readForm();
      const res = await run('admin/item', { ...itemPayload(draft, { withId: false }), equip: false });
      if (!res) return;
      const ev = res.events.find((e) => e.type === 'adminSaved' && e.what === 'item');
      toast('복제했어요');
      const it = ev && s.inventory.find((x) => x.id === ev.id);
      if (it) draft = draftFromItem(it);
      renderForm();
      renderList(true);
    },
    'item-equip': async () => {
      if (draft.id) await run('admin/equip', { id: draft.id }, '장착했어요');
    },
    'item-del': async () => {
      const it = s.inventory.find((x) => x.id === draft.id);
      if (!it) return;
      if (!(await confirmDialog(`「${esc(it.name)}」을(를) 지울까요?`, { ok: '지우기', danger: true }))) return;
      if (await run('admin/itemDelete', { ids: [it.id] }, '지웠어요')) {
        draft = newDraft(s, draft);
        renderForm();
        renderList(true);
      }
    },
    'del-unequipped': async () => {
      const eq = new Set(Object.values(s.hero.equipment).filter(Boolean));
      const ids = s.inventory.filter((it) => !eq.has(it.id) && !it.locked).map((it) => it.id);
      if (!ids.length) {
        toast('지울 장비가 없어요 (장착 · 잠금 장비는 남겨요)');
        return;
      }
      if (!(await confirmDialog(`장착 · 잠금하지 않은 장비 <b>${ids.length}개</b>를 모두 지울까요?`, { ok: '모두 지우기', danger: true }))) return;
      await run('admin/itemDelete', { ids }, `${ids.length}개를 지웠어요`);
    },
    pick: (el) => {
      const it = s.inventory.find((x) => x.id === el.dataset.id);
      if (!it) return;
      draft = draftFromItem(it);
      renderForm();
      renderList(true);
      if (window.matchMedia('(max-width: 759px)').matches) body.scrollTo({ top: sec('items').offsetTop + form().offsetTop - 60, behavior: 'smooth' });
    },

    // 보석
    'save-gems': async () => {
      const gems = Object.fromEntries(GEM_ORDER.map((g) => [g, num(`[data-f="gem.${g}"]`)]));
      if (await run('admin/gems', { gems }, '보석을 저장했어요')) clean('gems');
    },
    'gems-all': async (el) => {
      const n = Number(el.dataset.v);
      if (await run('admin/gems', { gems: Object.fromEntries(GEM_ORDER.map((g) => [g, n])) }, `보석을 모두 ${fmt(n)}개로 정했어요`)) clean('gems');
    },

    // 달력 꾸미기
    'save-deco': async () => {
      if (await run('admin/deco', { pieces: num('[data-f="deco.pieces"]') }, '달력조각을 저장했어요')) clean('deco');
    },
    pieces: async (el) => {
      if (await run('admin/deco', { pieces: Number(el.dataset.v) }, `달력조각을 ${fmt(el.dataset.v)}개로 정했어요`)) clean('deco');
    },
    'deco-all': () => run('admin/deco', { owned: 'all' }, '달력 꾸미기를 모두 가졌어요'),
    'deco-none': async () => {
      if (!(await confirmDialog('산 꾸미기를 모두 비울까요?<br><span style="color:var(--muted)">쓰던 꾸미기는 기본으로 돌아가요.</span>', { ok: '비우기', danger: true }))) return;
      await run('admin/deco', { owned: 'none' }, '산 꾸미기를 비웠어요');
    },
    'deco-ex': () => run('admin/deco', { resetExchange: true }, '오늘 달력조각 교환 횟수를 되돌렸어요'),

    // 던전 · 레이드
    'save-tickets': async () => {
      if (await run('admin/progress', { raidTickets: num('[data-f="play.tickets"]') }, '레이드 입장권을 저장했어요')) clean('play');
    },
    'cancel-raid': () => run('admin/progress', { cancelRaid: true }, '진행 중인 레이드를 지웠어요'),
    'reset-dungeon': () => run('admin/progress', { resetDungeon: true }, '요일 던전을 오늘 다시 1시간 쓸 수 있어요'),
    'reset-fb': () => run('admin/progress', { resetFieldBoss: true }, '필드 보스 오늘 입장 기록을 지웠어요'),
    'reset-coins': () => run('admin/progress', { resetCoins: true }, '오늘 슬라임 동전 한도를 되돌렸어요'),
    // 사냥터: 단계 · 지금 단계 처치 수, 보스 바로 부르기 (처치 수를 채운다)
    'save-field': async () => {
      const stage = num('[data-f="play.fstage"]');
      const kills = num('[data-f="play.fkills"]');
      if (await run('admin/field', { stage, kills }, `사냥터 ${stage}단계 · 처치 ${fmt(kills)}마리로 정했어요`)) clean('play');
    },
    'field-boss': async () => {
      if (await run('admin/field', { boss: true }, '처치 수를 채웠어요 · 필드에 곧 보스가 나와요')) clean('play');
    },
    'save-pity': async () => {
      if (await run('admin/progress', { pity: { sinceEpic: num('[data-f="play.pityE"]'), sinceLegendary: num('[data-f="play.pityL"]') } }, '천장 횟수를 저장했어요')) clean('play');
    },

    // 기록
    'save-stats': async () => {
      const patch = Object.fromEntries(RECORDS.map(([k]) => [k, num(`[data-f="stat.${k}"]`)]));
      if (await run('admin/stats', { patch }, '모험 기록을 저장했어요')) clean('stats');
    },

    // 고급
    'raw-load': () => {
      $('[data-x="raw"]').value = JSON.stringify(s, null, 2);
    },
    'raw-copy': async () => {
      const ta = $('[data-x="raw"]');
      if (!ta.value) ta.value = JSON.stringify(s, null, 2);
      try {
        await navigator.clipboard.writeText(ta.value);
      } catch {
        ta.select();
        document.execCommand('copy');
      }
      toast('저장 데이터를 복사했어요');
    },
    'raw-apply': async () => {
      let data;
      try {
        data = JSON.parse($('[data-x="raw"]').value);
      } catch {
        toast('JSON 형식이 맞지 않아요', { kind: 'error' });
        return;
      }
      if (!(await confirmDialog('적은 데이터로 <b>지금 게임 데이터를 통째로</b> 바꿀까요?', { ok: '적용', danger: true }))) return;
      if (await run('admin/replace', { state: data }, '저장 데이터를 바꿨어요')) {
        for (const k of ['hero', 'gems', 'play', 'stats', 'job']) clean(k);
        draft = newDraft(s);
        renderForm();
        renderList(true);
      }
    },
  };

  const onClick = (e) => {
    const seg = e.target.closest('[data-iseg] button[data-v]');
    if (seg && root.contains(seg)) {
      readForm();
      const name = seg.closest('[data-iseg]').dataset.iseg;
      const v = seg.dataset.v;
      if (name === 'potGrade') {
        draft.potGrade = v;
        if (v) draft.lines = draft.lines.map((l) => ({ k: l.k, v: potLineValue(l.k, v, pseudoItem(draft)) }));
      } else {
        draft[name] = v;
        if (draft.statsAuto) setBaseStats();
      }
      renderForm();
      return;
    }
    const f = e.target.closest('[data-ifilter]');
    if (f && root.contains(f)) {
      filter = f.dataset.ifilter;
      renderList(true);
      return;
    }
    const el = e.target.closest('[data-ed]');
    if (!el || !root.contains(el) || el.disabled) return;
    const fn = ACTIONS[el.dataset.ed];
    if (fn) fn(el, e);
  };

  const onInput = (e) => {
    const el = e.target;
    if (el.dataset.f) {
      el.dataset.dirty = '1';
      return;
    }
    const k = el.dataset.i;
    if (!k) return;
    if (STAT_KEYS.includes(k)) draft.statsAuto = false;
    readForm();
    if (k === 'level' && draft.statsAuto) {
      setBaseStats();
      for (const sk of STAT_KEYS) {
        const inp = form().querySelector(`[data-i="${sk}"]`);
        if (inp) inp.value = draft[sk];
      }
    }
    // +16 이상은 돌파가 있어야 한다 → 돌파 칸도 따라 올린다
    if (k === 'enhLv') {
      const need = Math.ceil(Math.max(0, clampNum(draft.enhLv, 0, MAX_ENH, 0) - ENHANCE.baseMax) / ENHANCE.breakStep);
      const bEl = form().querySelector('[data-i="breaks"]');
      if (bEl && clampNum(bEl.value, 0, ENHANCE.maxBreaks, 0) < need) {
        bEl.value = need;
        draft.breaks = need;
      }
    }
    renderPreview();
  };

  const onChange = (e) => {
    const el = e.target;
    const f = el.dataset.f || '';
    if (f.startsWith('job.')) {
      const t = Number(f.slice(4));
      const path = pickedPath().slice(0, t);
      fillJobs(path);
      $$('[data-f^="job."]').forEach((x) => { x.dataset.dirty = '1'; });
      return;
    }
    const k = el.dataset.i || '';
    if (k.startsWith('lineK')) {
      readForm();
      const i = Number(k.slice(5));
      const vEl = form().querySelector(`[data-i="lineV${i}"]`);
      if (el.value && vEl) {
        vEl.value = potLineValue(el.value, draft.potGrade, pseudoItem(draft));
        readForm();
      }
      renderPreview();
    } else if (k) {
      readForm();
      renderPreview();
    }
  };

  const onKey = (e) => {
    if (e.key === 'Escape' && !document.querySelector('#modal-root .modal-backdrop') && !standalone) close();
  };

  root.addEventListener('click', onClick);
  root.addEventListener('input', onInput);
  root.addEventListener('change', onChange);
  document.addEventListener('keydown', onKey);
  const off = api.onState((next) => {
    s = next;
    refresh();
  });

  fillJobs(s.job.path);
  renderForm();
  syncFields({ force: true });
  refresh();
  $('[data-x="raw"]').value = '';

  return () => {
    closed = true;
    root.removeEventListener('click', onClick);
    root.removeEventListener('input', onInput);
    root.removeEventListener('change', onChange);
    document.removeEventListener('keydown', onKey);
    if (typeof off === 'function') off();
  };
}

/* ── 장비 초안 ─────────────────────────── */

function newDraft(s, prev = null) {
  const job = currentJob(s.job.path);
  const slot = prev ? prev.slot : 'weapon';
  const rarity = prev ? prev.rarity : 'legendary';
  const weaponType = prev ? prev.weaponType : job ? job.weapon : 'sword';
  const level = s.hero.level;
  return {
    id: null, slot, weaponType, rarity, name: '', level, ilvl: '',
    ...baseItemStats({ slot, rarity, level, weaponType }),
    enhLv: 0, breaks: 0, awaken: 0, potGrade: '', lines: [], locked: false, raid: 0, equip: true, statsAuto: true,
  };
}

function draftFromItem(it) {
  const e = enhOf(it);
  return {
    id: it.id, slot: it.slot, weaponType: it.weaponType || 'sword', rarity: it.rarity, name: it.name, level: it.level, ilvl: it.ilvl || '',
    atk: it.atk || 0, def: it.def || 0, hp: it.hp || 0, luck: it.luck || 0,
    enhLv: e.lv, breaks: e.breaks, awaken: e.awaken,
    potGrade: it.pot ? it.pot.grade : '', lines: it.pot ? it.pot.lines.map((l) => ({ k: l.k, v: l.v })) : [],
    locked: Boolean(it.locked), raid: it.raid || 0, equip: false, statsAuto: false,
  };
}

/** 초안 → 능력치 계산용 장비 모양 */
function pseudoItem(d) {
  const lv = clampNum(d.enhLv, 0, MAX_ENH, 0);
  return {
    slot: d.slot, rarity: d.rarity, level: clampNum(d.level, 1, ADMIN_LIMITS.level, 1),
    atk: Number(d.atk) || 0, def: Number(d.def) || 0, hp: Number(d.hp) || 0, luck: Number(d.luck) || 0,
    enh: {
      lv,
      breaks: Math.max(Math.ceil(Math.max(0, lv - ENHANCE.baseMax) / ENHANCE.breakStep), clampNum(d.breaks, 0, ENHANCE.maxBreaks, 0)),
      awaken: clampNum(d.awaken, 0, AWAKEN_MAX, 0),
    },
    pot: d.potGrade ? { grade: d.potGrade, lines: d.lines.filter((l) => l.k && POT_OPTIONS[l.k]).map((l) => ({ k: l.k, v: Number(l.v) || 0 })) } : null,
  };
}

function clampNum(v, min, max, fallback) {
  const n = Math.floor(Number(v));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

/* ── 그리기 ─────────────────────────── */

function shellHtml(standalone) {
  return `
  <div class="ed ${standalone ? 'standalone' : 'overlay'}">
    <header class="ed-head">
      <canvas class="ed-hero" width="64" height="48"></canvas>
      <div class="ed-who">
        <div class="ed-title">${uiIcon('gear', 1)} 관리자 편집기 <span class="admin-badge">ADMIN</span></div>
        <div class="ed-sum" data-live="sum"></div>
      </div>
      <button class="btn small ghost" data-ed="close">${standalone ? '창 닫기' : '닫기'}</button>
    </header>
    <nav class="ed-nav">${SECTIONS.map(([k, l]) => `<button type="button" data-ed="nav" data-k="${k}">${l}</button>`).join('')}</nav>
    <div class="ed-body">
      <p class="ed-lead">여기서 바꾼 값은 보상 · 비용 · 조건 없이 <b>바로</b> 게임에 들어가요. 바꾸기 전 데이터가 필요하면 맨 아래 <b>고급</b>에서 저장 데이터를 복사해 두세요.</p>
      ${SECTIONS.map(([k]) => `<section class="ed-card" data-sec="${k}"></section>`).join('')}
      <div class="ed-foot"><button class="btn danger" data-ed="lock">${uiIcon('lock', 1)} 관리자 모드 끄기</button></div>
    </div>
  </div>`;
}

const actions = (secKey, saveAct, saveLabel = '저장', extra = '') => `
  <div class="ed-actions">${extra}<span class="spacer"></span>
    <button class="btn small ghost" data-ed="revert" data-sec="${secKey}">되돌리기</button>
    <button class="btn small primary" data-ed="${saveAct}">${saveLabel}</button></div>`;

function heroHtml() {
  return `<h2>${uiIcon('star', 1)} 용사</h2>
    <div class="ed-grid">
      <label class="ed-f"><span>이름</span><input type="text" data-f="hero.name" maxlength="12"></label>
      <label class="ed-f"><span>레벨 <em>1~${ADMIN_LIMITS.level}</em></span><input type="number" data-f="hero.level" min="1" max="${ADMIN_LIMITS.level}"></label>
      <label class="ed-f"><span>경험치 <em data-live="xpmax"></em></span><input type="number" data-f="hero.xp" min="0"></label>
      <label class="ed-f"><span>${uiIcon('coin', 1)} 골드</span><input type="number" data-f="hero.gold" min="0" max="${ADMIN_LIMITS.gold}"></label>
    </div>
    <div class="ed-quick"><span>레벨 바로</span>${LEVEL_PRESETS.map((l) => `<button type="button" class="btn small ghost" data-ed="lv" data-v="${l}">${l}</button>`).join('')}</div>
    <div class="ed-quick"><span>골드 바로</span>${GOLD_PRESETS.map((g) => `<button type="button" class="btn small ghost" data-ed="gold" data-v="${g}">${fmt(g)}G</button>`).join('')}</div>
    ${actions('hero', 'save-hero', '저장', `<button type="button" class="btn small ghost" data-ed="heal">${uiIcon('heart', 1)} 체력 모두 회복</button>`)}
    <p class="ed-note">레벨을 정하면 그 레벨까지 올라온 것으로 쳐요(레벨 달성 보상은 다음 레벨부터).</p>`;
}

function jobHtml() {
  return `<h2>${uiIcon('sword', 1)} 직업 <span class="ed-now" data-live="jobnow"></span></h2>
    <div class="ed-grid three keep">
      ${[1, 2, 3].map((t) => `<label class="ed-f"><span>${t}차</span><select data-f="job.${t}"></select></label>`).join('')}
    </div>
    <div class="ed-note" data-live="jobinfo"></div>
    <label class="ed-check"><input type="checkbox" data-x="jobWeapon"> 이 직업 무기(전설 · 지금 레벨)도 만들어 장착</label>
    ${actions('job', 'save-job', '직업 적용')}
    <p class="ed-note">전직 레벨 · 골드 · 보석 없이 바로 바뀌어요.</p>`;
}

function itemsHtml() {
  const sel = (name, opts, v) => `<select data-x="${name}">${opts.map(([k, l]) => `<option value="${k}" ${String(k) === String(v) ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
  return `<h2>${uiIcon('bag', 1)} 장비 <span class="count" data-live="invcount"></span></h2>
    <div class="ed-set">
      <b>한 벌 만들기</b>
      ${sel('setRarity', RARITY_ORDER.map((k) => [k, RARITIES[k].label]), 'legendary')}
      ${sel('setEnh', [0, 10, 15, 20, 25, 30].map((n) => [n, `+${n}`]), 15)}
      ${sel('setAwaken', [0, 1, 2, 3].map((n) => [n, n ? `각성 ${n}` : '각성 없음']), 0)}
      ${sel('setPot', [['', '잠재 없음'], ...POT_ORDER.map((k) => [k, `잠재 ${POT_GRADES[k].label}`])], '')}
      <button type="button" class="btn small primary" data-ed="gear-set">4부위 만들어 장착</button>
    </div>
    <div class="ed-items">
      <div class="ed-iform" data-live="iform"></div>
      <div class="ed-ilist-wrap">
        <div class="ed-ltools"><div class="seg" data-live="ifilter"></div></div>
        <div class="ed-ilist" data-live="ilist"></div>
        <button type="button" class="btn small ghost block" data-ed="del-unequipped">${uiIcon('trash', 1)} 장착 · 잠금 안 한 장비 모두 지우기</button>
      </div>
    </div>`;
}

function itemHeadHtml(d, s) {
  const it = d.id && s.inventory.find((x) => x.id === d.id);
  if (!it) return '<b>새 장비 만들기</b>';
  const eq = Object.values(s.hero.equipment).includes(it.id);
  return `${itemIcon(it, 2)}<span><b class="t-${it.rarity}">${esc(it.name)}</b> 고치는 중${eq ? ' <span class="ed-itag">장착 중</span>' : ''}</span>
    <button type="button" class="btn small ghost" data-ed="new-draft">${uiIcon('plus', 1)} 새로 만들기</button>`;
}

function itemFormHtml(d, s) {
  const editing = Boolean(d.id && s.inventory.some((x) => x.id === d.id));
  const seg = (name, opts, v) => `<div class="seg" data-iseg="${name}">${opts.map(([k, l]) => `<button type="button" data-v="${k}" class="${String(v) === String(k) ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  const numIn = (k, label, min, max, extra = '') => `<label class="ed-f"><span>${label}${extra}</span><input type="number" data-i="${k}" min="${min}" ${max !== null ? `max="${max}"` : ''} value="${esc(d[k])}"></label>`;
  return `
    <div class="ed-ihead" data-live="ihead">${itemHeadHtml(d, s)}</div>
    <div class="ed-f"><span>부위</span>${seg('slot', SLOT_ORDER.map((k) => [k, SLOTS[k].label]), d.slot)}</div>
    ${d.slot === 'weapon' ? `<div class="ed-f"><span>무기 종류</span>${seg('weaponType', WEAPON_TYPES.map((k) => [k, WEAPON_LABELS[k]]), d.weaponType)}</div>` : ''}
    <div class="ed-f"><span>등급</span>${seg('rarity', RARITY_ORDER.map((k) => [k, `<span class="t-${k}">${RARITIES[k].label}</span>`]), d.rarity)}</div>
    <div class="ed-grid name-row">
      <label class="ed-f"><span>이름 <em>비우면 자동</em></span><input type="text" data-i="name" maxlength="30" value="${esc(d.name)}" placeholder="${editing ? '' : '(부위 · 등급에 맞는 이름)'}"></label>
      ${numIn('level', '장비 레벨', 1, ADMIN_LIMITS.level)}
      <label class="ed-f"><span>아이템 레벨 <em>숨김 · 1~${ILVL_MAX}</em></span><input type="number" data-i="ilvl" min="1" max="${ILVL_MAX}" value="${esc(d.ilvl)}" placeholder="자동"></label>
    </div>
    <div class="ed-grid four">${STAT_KEYS.map((k) => numIn(k, STAT_LABEL[k], 0, ADMIN_LIMITS.stat)).join('')}</div>
    <div class="ed-actions tight"><button type="button" class="btn small ghost" data-ed="base-stats">레벨 · 등급 기준 능력치로</button>
      <span class="muted small">${d.statsAuto ? '부위 · 등급 · 레벨을 바꾸면 능력치도 따라가요' : '직접 적은 능력치'}</span></div>
    <div class="ed-grid three keep">
      ${numIn('enhLv', '강화', 0, MAX_ENH, ` <em>+0~+${MAX_ENH}</em>`)}
      ${numIn('breaks', '돌파', 0, ENHANCE.maxBreaks, ` <em>0~${ENHANCE.maxBreaks}</em>`)}
      ${numIn('awaken', '각성', 0, AWAKEN_MAX, ` <em>0~${AWAKEN_MAX}</em>`)}
    </div>
    <div class="ed-f"><span>잠재능력</span>${seg('potGrade', [['', '없음'], ...POT_ORDER.map((k) => [k, `<span style="color:${POT_GRADES[k].color}">${POT_GRADES[k].label}</span>`])], d.potGrade)}</div>
    ${d.potGrade ? `<div class="ed-pot">
      ${[0, 1, 2, 3].map((i) => lineRowHtml(d, i)).join('')}
      <div class="ed-actions tight"><button type="button" class="btn small ghost" data-ed="pot-roll">무작위로 굴리기</button>
        <span class="muted small">줄을 모두 비우면 저장할 때 무작위</span></div>
    </div>` : ''}
    <div class="ed-grid three ed-flags">
      <label class="ed-f"><span>레이드 장비</span><select data-i="raid">${Array.from({ length: 11 }, (_, t) => `<option value="${t}" ${Number(d.raid) === t ? 'selected' : ''}>${t ? `${t}단계` : '아님'}</option>`).join('')}</select></label>
      <label class="ed-check"><input type="checkbox" data-i="locked" ${d.locked ? 'checked' : ''}> 잠금</label>
      <label class="ed-check"><input type="checkbox" data-i="equip" ${d.equip ? 'checked' : ''}> ${editing ? '저장하면' : '만들면'} 장착</label>
    </div>
    <div class="ed-preview" data-live="ipreview"></div>
    <div class="ed-actions">
      ${editing ? `<button type="button" class="btn small danger" data-ed="item-del">${uiIcon('trash', 1)} 지우기</button>
        <button type="button" class="btn small ghost" data-ed="item-equip">장착</button>
        <button type="button" class="btn small ghost" data-ed="item-copy">복제</button>` : ''}
      <span class="spacer"></span>
      <button type="button" class="btn small primary" data-ed="item-save">${editing ? '저장' : `${uiIcon('plus', 1)} 만들기`}</button>
    </div>`;
}

function lineRowHtml(d, i) {
  const l = d.lines[i] || { k: '', v: '' };
  const opts = Object.entries(POT_OPTIONS).map(([k, o]) => `<option value="${k}" ${l.k === k ? 'selected' : ''}>${o.label} ${o.unit === '%' ? '%' : '+'}</option>`).join('');
  return `<div class="ed-line"><select data-i="lineK${i}"><option value="">(빈 줄)</option>${opts}</select>
    <input type="number" data-i="lineV${i}" min="1" max="${ADMIN_LIMITS.potValue}" value="${l.k ? esc(l.v) : ''}"></div>`;
}

const MOD_TAG = { implicit: '기본', prefix: '접두', suffix: '접미', unique: '고유', special: '특수' };

function previewHtml(d, real = null) {
  const it = pseudoItem(d);
  const e = effectiveStats(it);
  const lines = it.pot ? it.pot.lines.map((l) => potLineText(l)).join(' · ') : '';
  // 옵션(기본 · 접두 · 접미 · 고유)은 만들 때 굴려 정해지고, 편집기에서는 그대로 둔다
  const mods = real ? modLines(real) : [];
  return `실제 능력치 (강화 · 돌파 · 각성 · 잠재 반영)<br>
    ${STAT_KEYS.map((k) => `${STAT_LABEL[k]} <b>${fmt(e[k])}</b>`).join(' · ')}
    ${it.enh.lv || it.enh.breaks || it.enh.awaken ? `<br>+${it.enh.lv} · 돌파 ${it.enh.breaks} · 각성 ${it.enh.awaken}` : ''}
    ${lines ? `<br><span style="color:${POT_GRADES[d.potGrade].color}">${POT_GRADES[d.potGrade].label}</span> ${esc(lines)}` : ''}
    ${real ? `<div class="ed-mods"><span>${esc(itemKindLabel(real))} 옵션</span>
      ${mods.length ? mods.map((m) => `<div class="ed-mod ${m.kind}"><em>${MOD_TAG[m.kind] || ''}${m.tier ? ` T${m.tier}` : ''}</em> ${esc(m.text)}</div>`).join('') : '<div class="ed-mod">옵션 없음</div>'}
      <span>${real.ilvl ? `숨은 아이템 레벨 ${real.ilvl} · ` : ''}${reshaped(d, real) ? '부위 · 무기 종류 · 등급 · 아이템 레벨이 바뀌어서 저장하면 바탕 · 옵션을 새로 굴려요' : '옵션은 장비를 만들 때 정해져요 (부위 · 무기 종류 · 등급 · 아이템 레벨을 바꾸면 새로 굴려요)'}</span></div>` : '<br><span>옵션(접두 · 접미)은 만들 때 숨은 아이템 레벨에 맞는 티어로 붙어요 (아이템 레벨을 비우면 장비 레벨 + 등급 보너스로 자동)</span>'}`;
}

/** 저장하면 엔진이 옵션을 다시 굴리는지 (admin/item 과 같은 조건) */
function reshaped(d, it) {
  const wt = (slot, w) => (slot === 'weapon' ? w || 'sword' : null);
  const il = String(d.ilvl ?? '').trim() === '' ? null : clampNum(d.ilvl, 1, ILVL_MAX, null);
  const ilvlMoved = il !== null && il !== (it.ilvl || null) && !(it.uid || it.set || it.jw);
  return d.slot !== it.slot || d.rarity !== it.rarity || wt(d.slot, d.weaponType) !== wt(it.slot, it.weaponType) || ilvlMoved;
}

function rowHtml(it, equipped, on) {
  const e = enhOf(it);
  const st = effectiveStats(it);
  const wt = it.slot === 'weapon' ? ` · ${WEAPON_LABELS[it.weaponType || 'sword']}` : '';
  return `<button type="button" class="ed-irow rc-${it.rarity} ${on ? 'on' : ''}" data-ed="pick" data-id="${it.id}">
    ${itemIcon(it, 2)}
    <span class="ed-iname t-${it.rarity}">${e.lv ? `+${e.lv} ` : ''}${esc(it.name)}</span>
    <span class="ed-itags">${equipped ? '<span class="ed-itag">E</span>' : ''}${it.locked ? uiIcon('lock', 1) : ''}${it.raid ? `<span class="ed-itag raid">R${it.raid}</span>` : ''}${it.pot ? `<i class="ed-pdot" style="background:${POT_GRADES[it.pot.grade].color}"></i>` : ''}</span>
    <span class="ed-imeta">Lv${it.level}${it.ilvl ? ` (iLv${it.ilvl})` : ''} · ${SLOTS[it.slot].label}${wt} · ${STAT_KEYS.filter((k) => st[k]).map((k) => `${STAT_SHORT[k]}${fmt(st[k])}`).join(' ')}</span>
  </button>`;
}

function gemsHtml() {
  return `<h2>보석</h2>
    <div class="ed-grid three">${GEM_ORDER.map((g) => `<label class="ed-f"><span>${gemIcon(g, 1)} ${GEMS[g].label}</span><input type="number" data-f="gem.${g}" min="0" max="${ADMIN_LIMITS.gems}"></label>`).join('')}</div>
    <div class="ed-quick"><span>모두</span>${[0, 100, 999, 9999].map((n) => `<button type="button" class="btn small ghost" data-ed="gems-all" data-v="${n}">${fmt(n)}개</button>`).join('')}</div>
    ${actions('gems', 'save-gems')}`;
}

function decoHtml() {
  return `<h2>${uiIcon('piece', 1)} 달력 꾸미기 <span class="ed-now" data-live="deconow"></span></h2>
    <div class="ed-grid">
      <label class="ed-f"><span>${uiIcon('piece', 1)} 달력조각</span><input type="number" data-f="deco.pieces" min="0" max="${ADMIN_LIMITS.pieces}"></label>
    </div>
    <div class="ed-quick"><span>조각 바로</span>${[0, 100, 1000, 9999].map((n) => `<button type="button" class="btn small ghost" data-ed="pieces" data-v="${n}">${fmt(n)}개</button>`).join('')}</div>
    <div class="ed-quick"><span>꾸미기</span>
      <button type="button" class="btn small ghost" data-ed="deco-all">모두 갖기</button>
      <button type="button" class="btn small ghost" data-ed="deco-none">산 것 비우기</button>
      <button type="button" class="btn small ghost" data-ed="deco-ex">오늘 교환 횟수 되돌리기</button>
    </div>
    ${actions('deco', 'save-deco')}
    <p class="ed-note">테마 · 글꼴 · 글색 · 싸인펜은 일정 › 꾸미기에서 골라 써요.</p>`;
}

function playHtml() {
  const stages = Array.from({ length: FIELD_MAX_STAGE }, (_, i) => i + 1).map((n) => `<option value="${n}">${n}단계 · ${esc(fieldStage(n).name)}</option>`).join('');
  return `<h2>${uiIcon('dungeon', 1)} 사냥터 · 던전 · 레이드 · 필드 보스</h2>
    <div class="ed-rows">
      <div class="ed-row"><div><b>사냥터 단계 · 처치 수</b><div class="desc" data-live="fieldnow"></div></div>
        <div class="ed-pity">
          <label class="mini">단계 <select data-f="play.fstage">${stages}</select></label>
          <label class="mini">처치 <input type="number" class="wide" data-f="play.fkills" min="0" max="${FIELD_KILL_TARGET}"></label>
          <button type="button" class="btn small primary" data-ed="save-field">저장</button>
        </div></div>
      <div class="ed-row"><div><b>사냥터 보스</b><div class="desc">처치 수를 ${fmt(FIELD_KILL_TARGET)}마리로 채워서 필드에 단계 보스를 바로 불러요</div></div>
        <button type="button" class="btn small ghost" data-ed="field-boss">보스 바로 부르기</button></div>
      <div class="ed-row"><div><b>레이드 입장권</b><div class="desc">매일 1개씩 · 평소 최대 ${RAID.ticketMax}개 (여기서는 ${ADMIN_LIMITS.raidTickets}개까지)</div></div>
        <input type="number" data-f="play.tickets" min="0" max="${ADMIN_LIMITS.raidTickets}"><button type="button" class="btn small primary" data-ed="save-tickets">저장</button></div>
      <div class="ed-row"><div><b>진행 중인 레이드</b><div class="desc" data-live="raidnow"></div></div>
        <button type="button" class="btn small ghost" data-ed="cancel-raid">지우기</button></div>
      <div class="ed-row"><div><b>요일 던전 오늘 사용 시간</b><div class="desc" data-live="dgnow"></div></div>
        <button type="button" class="btn small ghost" data-ed="reset-dungeon">다시 1시간</button></div>
      <div class="ed-row"><div><b>필드 보스 오늘 입장</b><div class="desc" data-live="fbnow"></div></div>
        <button type="button" class="btn small ghost" data-ed="reset-fb">기록 지우기</button></div>
      <div class="ed-row"><div><b>사냥터 동전 (오늘)</b><div class="desc" data-live="coinnow"></div></div>
        <button type="button" class="btn small ghost" data-ed="reset-coins">한도 되돌리기</button></div>
      <div class="ed-row"><div><b>장비 천장</b><div class="desc">드롭 n번 동안 안 나오면 보장 (영웅 ${PITY.epic}번 · 전설 ${PITY.legendary}번). 지금까지 센 횟수</div></div>
        <div class="ed-pity">
          <label class="mini">영웅 <input type="number" data-f="play.pityE" min="0" max="${PITY.epic - 1}"></label>
          <label class="mini">전설 <input type="number" data-f="play.pityL" min="0" max="${PITY.legendary - 1}"></label>
          <button type="button" class="btn small primary" data-ed="save-pity">저장</button>
        </div></div>
    </div>`;
}

function statsHtml() {
  return `<h2>${uiIcon('trophy', 1)} 모험 기록</h2>
    <div class="ed-grid three">${RECORDS.map(([k, l]) => `<label class="ed-f"><span>${l}</span><input type="number" data-f="stat.${k}" min="0"></label>`).join('')}</div>
    ${actions('stats', 'save-stats')}`;
}

function rawHtml() {
  return `<h2>고급 · 저장 데이터 (JSON)</h2>
    <p class="ed-note">게임 데이터 전체예요. 고친 뒤 [적용]하면 통째로 바뀌어요 (관리자 모드는 그대로). 형식이 틀리면 바뀌지 않아요.</p>
    <textarea class="ed-raw" data-x="raw" spellcheck="false" rows="12" placeholder="[지금 데이터 불러오기]를 누르세요"></textarea>
    <div class="ed-actions">
      <button type="button" class="btn small ghost" data-ed="raw-load">지금 데이터 불러오기</button>
      <button type="button" class="btn small ghost" data-ed="raw-copy">복사</button>
      <span class="spacer"></span>
      <button type="button" class="btn small danger" data-ed="raw-apply">적용</button>
    </div>`;
}
