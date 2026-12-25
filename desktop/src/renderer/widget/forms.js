// 입력 폼·상세 모달: 일정/할 일, 일일임무, 장비 상세, 전리품
import { dismantleTotal, isInvested } from '../../core/dismantle.js';
import { gotText } from './dismantle-ui.js';
import {
  CATEGORIES, CATEGORY_ORDER, DIFFICULTIES, RARITIES, SLOTS, WEEKDAYS_KO, GROUP_COLORS, DEFAULT_GROUP_ID, questDropChance,
} from '../../core/constants.js';
import { heroStats } from '../../core/progression.js';
import {
  sellPrice, itemScore, weaponTypeOf, modLines, itemKindLabel, baseName, uniqueInfo, activeSets,
} from '../../core/items.js';
import { modText } from '../../core/mods.js';
import { socketsOf, socketMods, socketLabel, runewordById } from '../../core/sockets.js';
import { classWeapon, WEAPON_LABELS } from '../../core/jobs.js';
import { effectiveStats, enhOf, enhLabel, enhanceCap } from '../../core/forge.js';
import { CIRCLES, sharedCirclesOf } from '../../core/social.js';
import { normalizeUrl } from '../../core/links.js';
import { legendSkillOf, VOLUME_LABELS } from '../../core/legend-skills.js';
import { autoDesc } from '../../core/skills.js';
import { startSkillStage } from './job-preview.js';
import { potHtml, openForgeFor } from './views/forge.js';
import { uiIcon, catIcon, itemIcon } from '../shared/sprite-canvas.js';
import { esc, stars, openModal, confirmDialog, toast, openLink } from './ui.js';

export const STAT_LABELS = { atk: '공격력', def: '방어력', hp: '체력', luck: '행운' };
export const SOURCE_LABELS = { quest: '임무 보상', daily: '임무 보상', task: '임무 보상', perfect: '퍼펙트 데이', levelup: '레벨 달성 보상', shop: '상점', starter: '기본 지급', fieldBoss: '필드 보스', raid: '레이드', job: '전직 기념', auction: '경매장', craft: '직접 제작', field: '사냥터 드랍', fieldStage: '사냥터 보스', admin: '관리자' };

const seg = (name, options, value) => `<div class="seg" data-name="${name}">${options
  .map((o) => `<button type="button" data-v="${o.v}" class="${String(o.v) === String(value) ? 'on' : ''}">${o.html}</button>`)
  .join('')}</div>`;

function bindSeg(el, onChange, { multi = false } = {}) {
  const values = {};
  el.querySelectorAll('.seg').forEach((g) => {
    const name = g.dataset.name;
    const read = () => (multi && g.dataset.multi
      ? [...g.querySelectorAll('button.on')].map((b) => b.dataset.v)
      : (g.querySelector('button.on') || {}).dataset?.v);
    values[name] = read();
    g.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-v]');
      if (!b) return;
      if (g.dataset.multi) b.classList.toggle('on');
      else g.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
      values[name] = read();
      onChange && onChange(name, values[name]);
    });
  });
  return values;
}

function rewardPreview(ctx, difficulty) {
  const d = DIFFICULTIES[difficulty] || DIFFICULTIES.normal;
  const st = heroStats(ctx.state);
  const drop = Math.round(questDropChance(difficulty, st.dropBonus) * 100);
  return `예상 보상 · <b>${d.xp.toLocaleString('ko-KR')} EXP</b> · <b>${d.gold[0]}~${d.gold[1]}G</b> · 장비 드롭 <b>${drop}%</b>`;
}

const catOptions = () => CATEGORY_ORDER.map((k) => ({ v: k, html: `${catIcon(k, 1)} ${CATEGORIES[k].label}` }));
const diffOptions = () => Object.values(DIFFICULTIES).map((d) => ({ v: d.key, html: `${d.label} <span class="stars">${stars(d.stars)}</span>` }));

/* ── 일정 그룹 선택 상자 ─────────────────── */

export const groupDot = (g) => (g && g.color
  ? `<i class="gdot" style="--c:${g.color}"></i>`
  : '<i class="gdot auto" title="분류 색을 따름"></i>');

/** 그룹 선택 상자를 holder 안에 그리고 이벤트를 연결한다. 선택값은 holder.dataset.group */
export function mountGroupPicker(holder, ctx, selectedId) {
  const groups = ctx.state.groups || [];
  const cur = groups.find((g) => g.id === selectedId) || groups.find((g) => g.id === DEFAULT_GROUP_ID) || groups[0];
  holder.dataset.group = cur ? cur.id : DEFAULT_GROUP_ID;
  holder.classList.add('group-pick');
  holder.innerHTML = `
    <button type="button" class="group-btn" data-gp="toggle" title="일정 그룹">${groupDot(cur)}<span>${esc(cur ? cur.name : '기본')}</span><b>▾</b></button>
    <div class="group-menu" hidden>
      ${groups.map((g) => `<button type="button" data-gp="pick" data-id="${g.id}" class="${cur && g.id === cur.id ? 'on' : ''}">${groupDot(g)}<span>${esc(g.name)}</span>${g.id === DEFAULT_GROUP_ID ? '<em>분류 색</em>' : ''}</button>`).join('')}
      <div class="group-new">
        <input type="text" maxlength="12" placeholder="새 그룹 이름" data-gp="name">
        <div class="swatches">${GROUP_COLORS.map((c, i) => `<button type="button" data-gp="color" data-c="${c}" class="${i === groups.length % GROUP_COLORS.length ? 'on' : ''}" style="--c:${c}" title="${c}"></button>`).join('')}</div>
        <button type="button" class="btn small primary block" data-gp="add">+ 그룹 추가</button>
      </div>
    </div>`;
  const menu = holder.querySelector('.group-menu');
  const close = () => { menu.hidden = true; };
  const addGroup = async () => {
    const name = holder.querySelector('[data-gp=name]').value;
    const color = (holder.querySelector('[data-gp=color].on') || {}).dataset?.c;
    const res = await ctx.act('group/add', { name, color });
    if (res.ok) {
      const ev = res.events.find((e) => e.what === 'group');
      mountGroupPicker(holder, ctx, ev ? ev.id : holder.dataset.group);
    }
  };
  holder.onclick = (e) => {
    const b = e.target.closest('[data-gp]');
    if (!b) return;
    const kind = b.dataset.gp;
    if (kind === 'toggle') menu.hidden = !menu.hidden;
    if (kind === 'pick') { mountGroupPicker(holder, ctx, b.dataset.id); }
    if (kind === 'color') holder.querySelectorAll('[data-gp=color]').forEach((x) => x.classList.toggle('on', x === b));
    if (kind === 'add') addGroup();
  };
  holder.querySelector('[data-gp=name]').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); e.stopPropagation(); addGroup(); }
  });
  if (!holder.dataset.outsideBound) {
    holder.dataset.outsideBound = '1';
    // 칸이 화면에서 사라지면 문서 리스너도 뗀다 (다시 그릴 때마다 리스너 · 지난 칸이 남지 않게)
    const outside = (e) => {
      if (!holder.isConnected) { document.removeEventListener('mousedown', outside); return; }
      if (!holder.contains(e.target)) close();
    };
    document.addEventListener('mousedown', outside);
  }
}

/* ── 링크 · 공유 칸 ─────────────────────────── */

/** 링크 칸 (일정 · 일일임무 · 공용 일정): 저장하면 일정 줄 오른쪽에 링크 단추가 생기고, 누르면 사이트가 열린다 */
export const linkField = (name, value) => `
    <div class="field"><label>${uiIcon('link', 1)} 링크 (선택 · 누르면 사이트가 열려요)</label>
      <div class="url-row"><input type="url" name="${name}" maxlength="500" value="${esc(value || '')}" placeholder="https://… 또는 naver.com" inputmode="url" autocomplete="off" spellcheck="false"><button type="button" class="btn small ghost" data-a="try-url">열어 보기</button></div></div>`;

/** '열어 보기': 저장 전에 넣은 주소가 맞는지 열어 본다 */
export function bindLinkTry(el, ctx, name) {
  const b = el.querySelector('[data-a=try-url]');
  if (!b) return;
  b.addEventListener('click', () => {
    const raw = el.querySelector(`[name=${name}]`).value.trim();
    if (!raw) { toast('링크를 먼저 넣어 주세요.'); return; }
    const url = normalizeUrl(raw);
    if (!url) { toast('웹 주소(http · https)만 넣을 수 있어요.'); return; }
    openLink(ctx.api, url);
  });
}

/** 공용 스케쥴에 공유 (길드 · 파티 · 친구, 여러 곳 가능). 길드는 가입해야 고를 수 있다 */
function shareField(ctx, selected) {
  const hasGuild = Boolean(ctx.state.social.guild);
  const btns = CIRCLES.map((c) => {
    const off = c.key === 'guild' && !hasGuild;
    return `<button type="button" data-v="${c.key}" class="${selected.includes(c.key) && !off ? 'on' : ''}" ${off ? 'disabled title="길드에 가입하면 공유할 수 있어요"' : ''}>${uiIcon(c.icon, 1)} ${c.label}</button>`;
  }).join('');
  return `
    <div class="field"><label>${uiIcon('party', 1)} 공용 스케쥴에 공유 (선택 · 여러 곳 가능)</label>
      <div class="seg share-seg" data-name="share" data-multi="1">${btns}</div>
      <div class="muted small share-note">공유하면 소셜 › 길드 · 파티 · 친구의 공용 스케쥴에 올라가요. 이 일정을 고치면 같이 바뀌어요.</div></div>`;
}
const readShare = (el) => [...el.querySelectorAll('[data-name=share] button.on')].map((b) => b.dataset.v);

/* ── 일정 / 할 일 ─────────────────────────── */

/**
 * onClose: 창이 닫힌 뒤 불린다 (저장 · 취소 · 삭제 · 바깥을 눌러 닫음). 날짜 목록 창으로 돌아갈 때 쓴다
 * share: 새 일정을 처음부터 공유할 모임 (공용 스케쥴의 '새 일정 만들고 공유')
 */
export function openTaskForm(ctx, { task = null, date = null, type = 'event', onClose = null, share = [] } = {}) {
  const t = task || {
    type, title: '', date: date || ctx.today, endDate: date || ctx.today, time: '', endTime: '',
    category: type === 'todo' ? 'todo' : 'life', difficulty: 'normal', repeat: 'none', memo: '', url: '', groupId: DEFAULT_GROUP_ID,
  };
  const edit = Boolean(task);
  const sharedNow = edit ? sharedCirclesOf(ctx.state, task.id) : share;
  const html = `
    <h3>${uiIcon('calendar', 1)} ${edit ? '일정 수정' : '새 일정 · 할 일'}</h3>
    <div class="field">${seg('type', [{ v: 'event', html: '일정 (날짜·시간)' }, { v: 'todo', html: '할 일 (끝낼 때까지)' }], t.type)}</div>
    <div class="field"><label>제목 · 일정 그룹</label>
      <div class="title-row">
        <input type="text" name="title" maxlength="60" value="${esc(t.title)}" placeholder="예: 팀 회의, 보고서 제출" autofocus>
        <div data-group-holder></div>
      </div>
    </div>
    <div class="field-row">
      <div class="field"><label>시작 날짜</label><input type="date" name="date" value="${esc(t.date)}"></div>
      <div class="field"><label>시작 시간 (선택)</label><input type="time" name="time" value="${esc(t.time || '')}"></div>
    </div>
    <div class="field-row">
      <div class="field"><label data-end-label>종료 날짜</label><input type="date" name="endDate" value="${esc(t.endDate || t.date)}" min="${esc(t.date)}"></div>
      <div class="field only-event"><label>종료 시간 (선택)</label><input type="time" name="endTime" value="${esc(t.endTime || '')}"></div>
    </div>
    <div class="field"><label>분류</label>${seg('category', catOptions(), t.category)}</div>
    <div class="field"><label>난이도</label>${seg('difficulty', diffOptions(), t.difficulty)}</div>
    <div class="reward-preview" data-preview>${rewardPreview(ctx, t.difficulty)}</div>
    <div class="field only-event" style="margin-top:9px"><label>반복</label>${seg('repeat', [
      { v: 'none', html: '없음' }, { v: 'weekly', html: '매주' }, { v: 'monthly', html: '매월' }, { v: 'yearly', html: '매년' },
    ], t.repeat || 'none')}</div>
    ${linkField('url', t.url)}
    <div class="field"><label>메모</label><textarea name="memo" maxlength="500" placeholder="자세한 내용 (선택)">${esc(t.memo || '')}</textarea></div>
    ${shareField(ctx, sharedNow)}
    <div class="modal-actions">
      ${edit ? `<button class="btn danger small" data-a="delete">${uiIcon('trash', 1)} 삭제</button>` : ''}
      <span class="spacer"></span>
      <button class="btn ghost" data-a="cancel">취소</button>
      <button class="btn primary" data-a="save">저장</button>
    </div>`;

  // 삭제 확인창이 이 창을 대신 열면('replaced') 아직 끝난 게 아니다: 확인창이 닫힌 뒤 부른다
  const done = (reason) => { if (reason !== 'replaced' && onClose) onClose(); };
  openModal(html, (el, close) => {
    const groupHolder = el.querySelector('[data-group-holder]');
    mountGroupPicker(groupHolder, ctx, t.groupId);
    // 시작 날짜를 고르면 종료 날짜도 같은 날로 (종료를 따로 바꿨고 시작보다 늦으면 유지)
    const startInput = el.querySelector('[name=date]');
    const endInput = el.querySelector('[name=endDate]');
    let lastStart = startInput.value;
    startInput.addEventListener('change', () => {
      const v = startInput.value;
      if (!v) return;
      if (!endInput.value || endInput.value === lastStart || endInput.value < v) endInput.value = v;
      endInput.min = v;
      lastStart = v;
    });
    const syncType = (v) => {
      el.querySelectorAll('.only-event').forEach((n) => { n.style.display = v === 'todo' ? 'none' : ''; });
      el.querySelector('[data-end-label]').textContent = v === 'todo' ? '마감 날짜' : '종료 날짜';
    };
    const values = bindSeg(el, (name, v) => {
      if (name === 'difficulty') el.querySelector('[data-preview]').innerHTML = rewardPreview(ctx, v);
      if (name === 'type') syncType(v);
    });
    syncType(values.type);
    bindLinkTry(el, ctx, 'url');
    const save = async () => {
      const payload = {
        type: values.type,
        title: el.querySelector('[name=title]').value,
        date: startInput.value || ctx.today,
        endDate: endInput.value || startInput.value || ctx.today,
        groupId: groupHolder.dataset.group,
        time: el.querySelector('[name=time]').value || null,
        endTime: values.type === 'event' ? el.querySelector('[name=endTime]').value || null : null,
        category: values.category,
        difficulty: values.difficulty,
        repeat: values.type === 'event' ? values.repeat : 'none',
        url: el.querySelector('[name=url]').value,
        memo: el.querySelector('[name=memo]').value,
        share: readShare(el),
      };
      const res = edit
        ? await ctx.act('task/update', { id: task.id, patch: payload })
        : await ctx.act('task/add', payload);
      if (res.ok) {
        close();
        ctx.ui.selected = payload.date;
        ctx.rerender(true);
      }
    };
    el.querySelector('[name=title]').addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); });
    el.querySelector('[name=url]').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) save(); });
    el.querySelector('[data-a=save]').addEventListener('click', save);
    el.querySelector('[data-a=cancel]').addEventListener('click', close);
    const del = el.querySelector('[data-a=delete]');
    if (del) {
      del.addEventListener('click', async () => {
        const msg = task.repeat && task.repeat !== 'none' ? `반복 일정 「${esc(task.title)}」 전체를 삭제할까요?` : `「${esc(task.title)}」을(를) 삭제할까요?`;
        if (await confirmDialog(msg, { ok: '삭제', danger: true })) await ctx.act('task/delete', { id: task.id });
        done('closed');
      });
    }
  }, { onClose: done });
}

/* ── 일일임무 ─────────────────────────────── */

export function openDailyForm(ctx, { daily = null, category = 'study', onClose = null } = {}) {
  const d = daily || { title: '', category, difficulty: 'normal', days: [0, 1, 2, 3, 4, 5, 6], time: '', note: '', url: '' };
  const edit = Boolean(daily);
  const dayBtns = WEEKDAYS_KO.map((label, i) => `<button type="button" data-v="${i}" class="${d.days.includes(i) ? 'on' : ''}">${label}</button>`).join('');
  const html = `
    <h3>${uiIcon('sword', 1)} ${edit ? '일일임무 수정' : '새 일일임무'}</h3>
    <div class="field"><label>제목</label><input type="text" name="title" maxlength="60" value="${esc(d.title)}" placeholder="예: 영어 단어 30개, 점심 식사" autofocus></div>
    <div class="field"><label>분류</label>${seg('category', catOptions(), d.category)}</div>
    <div class="field"><label>반복 요일</label>
      <div class="seg" data-name="days" data-multi="1">${dayBtns}</div>
      <div class="seg" style="margin-top:4px">
        <button type="button" data-preset="all">매일</button>
        <button type="button" data-preset="week">평일</button>
        <button type="button" data-preset="weekend">주말</button>
      </div>
    </div>
    <div class="field-row">
      <div class="field"><label>시간 (선택 · 알림)</label><input type="time" name="time" value="${esc(d.time || '')}"></div>
    </div>
    <div class="field"><label>난이도</label>${seg('difficulty', diffOptions(), d.difficulty)}</div>
    <div class="reward-preview" data-preview>${rewardPreview(ctx, d.difficulty)}</div>
    <div style="margin-top:9px">${linkField('url', d.url)}</div>
    <div class="field"><label>메모</label><textarea name="note" maxlength="500">${esc(d.note || '')}</textarea></div>
    <div class="modal-actions">
      ${edit ? `<button class="btn danger small" data-a="delete">${uiIcon('trash', 1)} 삭제</button>` : ''}
      <span class="spacer"></span>
      <button class="btn ghost" data-a="cancel">취소</button>
      <button class="btn primary" data-a="save">저장</button>
    </div>`;

  const done = (reason) => { if (reason !== 'replaced' && onClose) onClose(); };
  openModal(html, (el, close) => {
    const values = bindSeg(el, (name, v) => {
      if (name === 'difficulty') el.querySelector('[data-preview]').innerHTML = rewardPreview(ctx, v);
    }, { multi: true });
    const dayGroup = el.querySelector('[data-name=days]');
    el.querySelectorAll('[data-preset]').forEach((b) => b.addEventListener('click', () => {
      const set = { all: [0, 1, 2, 3, 4, 5, 6], week: [1, 2, 3, 4, 5], weekend: [0, 6] }[b.dataset.preset];
      dayGroup.querySelectorAll('button').forEach((x) => x.classList.toggle('on', set.includes(Number(x.dataset.v))));
      values.days = set.map(String);
    }));
    bindLinkTry(el, ctx, 'url');
    const save = async () => {
      const payload = {
        title: el.querySelector('[name=title]').value,
        category: values.category,
        difficulty: values.difficulty,
        days: [...dayGroup.querySelectorAll('button.on')].map((b) => Number(b.dataset.v)),
        time: el.querySelector('[name=time]').value || null,
        url: el.querySelector('[name=url]').value,
        note: el.querySelector('[name=note]').value,
      };
      const res = edit ? await ctx.act('daily/update', { id: daily.id, patch: payload }) : await ctx.act('daily/add', payload);
      if (res.ok) close();
    };
    el.querySelector('[name=title]').addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); });
    el.querySelector('[data-a=save]').addEventListener('click', save);
    el.querySelector('[data-a=cancel]').addEventListener('click', close);
    const del = el.querySelector('[data-a=delete]');
    if (del) {
      del.addEventListener('click', async () => {
        if (await confirmDialog(`일일임무 「${esc(daily.title)}」을(를) 삭제할까요?<br><span style="color:var(--muted)">지난 기록도 함께 사라져요.</span>`, { ok: '삭제', danger: true })) {
          await ctx.act('daily/delete', { id: daily.id });
        }
        done('closed');
      });
    }
  }, { onClose: done });
}

/* ── 장비 상세 ─────────────────────────────── */

function statRows(item, compare) {
  // 강화·돌파·각성·잠재(고정 수치)까지 반영한 능력치로 비교
  const a = effectiveStats(item);
  const b = compare ? effectiveStats(compare) : null;
  return ['atk', 'def', 'hp', 'luck']
    .filter((k) => a[k] || (b && b[k]))
    .map((k) => {
      const diff = b ? a[k] - b[k] : 0;
      const d = diff ? `<em class="${diff > 0 ? 'up' : 'down'}">${diff > 0 ? '▲' : '▼'}${Math.abs(diff)}</em>` : '';
      return `<div><span>${STAT_LABELS[k]}</span><b>+${a[k]} ${d}</b></div>`;
    })
    .join('');
}

export function itemSubline(item) {
  const slot = item.slot === 'weapon' ? `무기(${WEAPON_LABELS[weaponTypeOf(item)]})` : SLOTS[item.slot].label;
  return `${RARITIES[item.rarity].label} · ${slot} · Lv ${item.level} · ${SOURCE_LABELS[item.source] || ''}${item.raid ? ' · 레이드 전용' : ''}`;
}

/** 옵션 등급 색: T1~T2 금색 · T3~T4 보라 · T5~T6 파랑 · T7~T8 회색 (T1 이 가장 좋음) */
const tierCls = (t) => (t <= 2 ? 'tg' : t <= 4 ? 'te' : t <= 6 ? 'tr' : 'tc');

/** 옵션 줄: 기본 옵션 → 구분선 → 접두 · 접미(등급) · 고유 옵션 · 특수 옵션 */
export function modsHtml(item) {
  const lines = modLines(item);
  if (!lines.length) return '';
  const imp = lines.filter((l) => l.kind === 'implicit');
  const rest = lines.filter((l) => l.kind !== 'implicit');
  const row = (l) => {
    const affix = l.kind === 'prefix' || l.kind === 'suffix';
    const tip = affix ? `${l.name || ''} · T${l.tier}${l.range ? ` (티어 범위 ${l.range})` : ''}` : '';
    const tag = affix ? `<span class="mod-tag ${tierCls(l.tier)}" title="${esc(tip)}">${l.kind === 'prefix' ? '접두' : '접미'} T${l.tier}</span>` : '';
    const range = affix && l.range ? `<span class="mod-range" title="T${l.tier} 범위">${esc(l.range)}</span>` : '';
    return `<div class="mod mod-${l.kind}"><span>${l.kind === 'special' ? '✦ ' : ''}${esc(l.text)}</span>${range}${tag}</div>`;
  };
  return `<div class="mods">${imp.map(row).join('')}${imp.length && rest.length ? '<div class="mod-sep"></div>' : ''}${rest.map(row).join('')}</div>`;
}

/** 세트 효과: 지금 장비에 이 장비를 더했을 때 몇 개가 모이는지, 2 · 4세트 효과 */
function setHtml(ctx, item) {
  if (!item.set && !item.raid) return '';
  const st = heroStats(ctx.state);
  const gear = { ...st.gear, [item.slot]: item };
  const id = item.set || `R${item.raid}`;
  const set = activeSets(Object.values(gear)).find((x) => x.id === id);
  if (!set) return '';
  const worn = st.gear[item.slot] && st.gear[item.slot].id === item.id;
  return `<div class="set-box">
    <div class="set-name">${uiIcon('crown', 1)} ${esc(set.name)} <small>${set.count}/${set.total}${worn ? '' : ' · 장착하면'}</small></div>
    ${set.bonus.map((b) => `<div class="set-bonus ${b.on ? 'on' : ''}">${b.need}세트 · ${Object.entries(b.mods).map(([k, v]) => esc(modText(k, v))).join(' · ')}</div>`).join('')}
  </div>`;
}

/**
 * 장비 카드 (상세 창 · 상자 개봉 결과가 같이 쓴다): 이름 · 종류 · 바탕 · 능력치(비교) · 옵션(등급) · 유니크 설명 · 세트 효과 · 잠재능력
 */
/** 홈 · 룬워드 줄 */
function socketHtml(item) {
  const so = socketsOf(item);
  if (!so.length) return '';
  const rw = item.rw ? runewordById(item.rw) : null;
  const mods = socketMods(item);
  return `<div class="item-sockets">
    <div class="sub">${rw ? `<b class="rw-name">룬워드 「${esc(rw.name)}」</b> · ` : ''}홈 ${so.length}개: ${so.map((x) => esc(socketLabel(x))).join(' · ')}</div>
    ${Object.keys(mods).length ? `<div class="sub sock-mods">${esc(Object.entries(mods).map(([k, v]) => modText(k, v)).join(' · '))}</div>` : ''}
  </div>`;
}

/** 전설 무기 고유 스킬 줄 (stage = 움직이는 미리보기 자리까지) */
function legendHtml(item, compact) {
  const a = legendSkillOf(item);
  if (!a) return '';
  return `<div class="legend-skill" style="--sc:${a.color}">
    <b>고유 스킬 「${esc(a.name)}」</b> <small>${esc(a.label)} · 이펙트 ${VOLUME_LABELS[a.vol]}</small>
    ${compact ? '' : '<canvas class="job-stage" data-legend-stage></canvas>'}
    <span>${esc(autoDesc(a))}</span></div>`;
}

/** 장비 상세의 고유 스킬 미리보기를 돌린다 (창이 닫히면 저절로 멈춘다) */
function mountLegendStage(el, ctx, item, gear) {
  const c = el.querySelector('[data-legend-stage]');
  if (!c) return;
  const path = ctx.state.job ? ctx.state.job.path : [];
  const job = path.length ? path[path.length - 1] : null;
  const auto = legendSkillOf(item);
  startSkillStage(c, { id: job, color: auto.color }, { auto, gear: { ...gear, weapon: item, weaponType: weaponTypeOf(item), job } });
}

export function itemCardHtml(ctx, item, { compare = null, compact = false } = {}) {
  const kind = itemKindLabel(item);
  const base = baseName(item);
  const u = uniqueInfo(item);
  const slot = item.slot === 'weapon' ? `무기(${WEAPON_LABELS[weaponTypeOf(item)]})` : SLOTS[item.slot].label;
  const e = enhOf(item);
  const tags = [kind !== RARITIES[item.rarity].label ? kind : '', base && base !== item.name ? base : '', slot, `Lv ${item.level}`].filter(Boolean).join(' · ');
  return `
    <div class="icard rc-${item.rarity} ${item.uid ? 'is-unique' : ''} ${item.set || item.raid ? 'is-set' : ''} ${compact ? 'compact' : ''}">
      <div class="item-head">
        <div class="frame-ico">${itemIcon(item, compact ? 2 : 3)}</div>
        <div>
          <div class="nm t-${item.rarity}">${esc(enhLabel(item) + item.name)}</div>
          <div class="sub"><b class="t-${item.rarity}">${RARITIES[item.rarity].label}</b> · ${esc(tags)}</div>
          <div class="sub">${esc(SOURCE_LABELS[item.source] || '')}${item.raid ? ' · 레이드 전용' : ''}${e.lv || e.breaks || e.awaken ? ` · 강화 +${e.lv}/${enhanceCap(item)} · 돌파 ${e.breaks} · 각성 ${e.awaken}` : ''}</div>
        </div>
      </div>
      <div class="item-stats">${statRows(item, compare)}</div>
      ${modsHtml(item)}
      ${legendHtml(item, compact)}
      ${socketHtml(item)}
      ${u ? `<div class="flavor">“${esc(u.flavor)}”${u.theme ? ` <small>· ${esc(u.theme)}</small>` : ''}</div>` : ''}
      ${setHtml(ctx, item)}
      ${item.pot ? potHtml(item) : ''}
    </div>`;
}

export function openItemDetail(ctx, item, { preview = false, buy = null } = {}) {
  const st = heroStats(ctx.state);
  const current = st.gear[item.slot];
  const equipped = current && current.id === item.id;
  // 직업이 있으면 계열 무기만
  const need = classWeapon(ctx.state.job ? ctx.state.job.path : []);
  const wrongWeapon = item.slot === 'weapon' && need && weaponTypeOf(item) !== need;
  const compare = current && !equipped ? current : null;
  const better = compare ? itemScore(item) - itemScore(compare) : 0;
  const html = `
    ${itemCardHtml(ctx, item, { compare })}
    ${equipped ? '<div class="sub" style="color:var(--accent);margin-top:6px">장착 중</div>' : ''}
    ${compare ? `<div class="sub" style="margin-top:6px">현재 장착: <span class="t-${compare.rarity}">${esc(compare.name)}</span> ${better > 0 ? '<b class="up">더 좋아요</b>' : better < 0 ? '<b class="down">더 약해요</b>' : ''}</div>` : ''}
    ${wrongWeapon ? `<div class="sub" style="color:var(--warn);margin-top:6px">${esc(st.job.name)} 직업은 ${WEAPON_LABELS[need]}만 장착할 수 있어요 (경매장에 팔 수 있어요)</div>` : ''}
    ${buy ? `<div class="modal-actions"><button class="btn" data-a="close">닫기</button><span class="spacer"></span><button class="btn gold" data-a="buy" ${buy.can ? '' : 'disabled'}>${uiIcon('coin', 1)} ${buy.price.toLocaleString('ko-KR')} 구매</button></div>` : preview ? `<div class="modal-actions"><span class="muted small">경매장 매물 미리보기</span><span class="spacer"></span><button class="btn primary" data-a="close">닫기</button></div>` : `
    <div class="modal-actions">
      <button class="btn small ghost" data-a="lock">${uiIcon('lock', 1)} ${item.locked ? '잠금 해제' : '잠금'}</button>
      <button class="btn small" data-a="sell" ${item.locked || equipped ? 'disabled' : ''}>판매 <span class="price">${sellPrice(item)}G</span></button>
      <button class="btn small" data-a="dismantle" ${item.locked || equipped ? 'disabled' : ''}>분해</button>
      <button class="btn small" data-a="forge">${uiIcon('star', 1)} 강화</button>
      <span class="spacer"></span>
      ${equipped ? '<button class="btn" data-a="unequip">해제</button>' : `<button class="btn primary" data-a="equip" ${wrongWeapon ? 'disabled' : ''}>장착</button>`}
    </div>`}`;
  openModal(html, (el, close) => {
    mountLegendStage(el, ctx, item, st.gear);
    const on = (a, fn) => { const b = el.querySelector(`[data-a=${a}]`); if (b) b.addEventListener('click', fn); };
    on('close', close);
    on('buy', async () => { if (await buy.run()) close(); });
    on('forge', () => { close(); openForgeFor(ctx, item.id); });
    on('equip', async () => { if ((await ctx.act('item/equip', { id: item.id })).ok) close(); });
    on('unequip', async () => { if ((await ctx.act('item/unequip', { slot: item.slot })).ok) close(); });
    on('lock', async () => { if ((await ctx.act('item/lock', { id: item.id })).ok) close(); });
    on('dismantle', async () => {
      if (!(await confirmDialog(`「${esc(item.name)}」을(를) 분해할까요?<br>받는 것: <b>${gotText(dismantleTotal([item]))}</b>${isInvested(item) ? '<br><small>강화 · 돌파 · 각성에 쓴 보석과 홈에 박은 보석은 돌려받아요. 골드 · 룬 · 잠재능력은 돌려받지 못해요.</small>' : ''}`, { ok: '분해', danger: true }))) return;
      if ((await ctx.act('item/dismantle', { ids: [item.id] })).ok) close();
    });
    on('sell', async () => {
      const big = item.rarity === 'epic' || item.rarity === 'legendary';
      if (big && !(await confirmDialog(`${RARITIES[item.rarity].label} 장비 「${esc(item.name)}」을(를) ${sellPrice(item)}G에 판매할까요?`, { ok: '판매', danger: true }))) return;
      if ((await ctx.act('item/sell', { id: item.id })).ok) close();
    });
  });
}
