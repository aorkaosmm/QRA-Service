// 스킬 도감: 직업 스킬 84개 + 전설 무기 고유 스킬 760개를 게임과 같은 코드로 재생한다.
import { JOBS, CLASS_IDS, WEAPON_LABELS } from '../../desktop/src/core/jobs.js';
import { allJobSkills, autoDesc, passiveDesc } from '../../desktop/src/core/skills.js';
import { allLegendSkills, LEGEND_THEMES, VOLUME_LABELS } from '../../desktop/src/core/legend-skills.js';
import { APPROACH, ATTACK, FINISH } from '../../desktop/src/core/legend-moves.js';
import { jobGear, startSkillStage } from '../../desktop/src/renderer/widget/job-preview.js';

const $ = (q) => document.querySelector(q);
const pct = (v) => `${Math.round(v * 100)}%`;
const CLASS_OF = Object.fromEntries(CLASS_IDS.map((id) => [JOBS[id].weapon, JOBS[id]]));
const kindOf = (id) => (id.startsWith('R') ? '레이드 세트' : id.startsWith('U') ? '유니크' : '세트');
const LVS = [[1, 19], [20, 39], [40, 59], [60, 79], [80, 200]];

const DATA = {
  job: allJobSkills().map(({ job, auto, passive }) => ({
    id: `job-${job.id}`, cat: job.weapon, tier: job.tier, name: auto.name, owner: job.name, sub: `${job.tier}차 직업 · ${auto.label}`,
    auto, desc: autoDesc(auto), stage: [job],
    facts: [['쿨다운', `${auto.cd}초`], ['데미지', `공격력의 ${pct(auto.mult)}`], ['초당 환산', `${pct(auto.mult / auto.cd)}`], ['시전 거리', `${auto.reach}도트`]],
    more: `패시브 「${passive.name}」 ${passiveDesc(passive)}`,
  })),
  weapon: allLegendSkills().map((x) => {
    const a = x.auto;
    const job = CLASS_OF[x.cat];
    const fx = LEGEND_THEMES[x.theme].fxLabel;
    return {
      id: `weapon-${x.id}`, cat: x.cat, lv: x.lv, fx, name: x.name, owner: x.weapon.name, sub: `Lv${x.lv} ${kindOf(x.id)} · 이펙트 ${VOLUME_LABELS[a.vol]}`,
      auto: a, desc: autoDesc(a), stage: [{ id: job.id, color: a.color }, { auto: a, gear: { ...jobGear(job), weapon: x.weapon, weaponType: x.cat } }],
      facts: [['쿨다운', `${a.cd}초`], ['데미지', `공격력의 ${pct(a.mult)}`], ['초당 환산', `${pct(a.mult / a.cd)}`], ['추가 효과', fx]],
      parts: [['다가가기', APPROACH[x.cat][x.parts[0]]], ['공격', ATTACK[x.cat][x.parts[1]]], ['마무리', FINISH[x.parts[2]]]],
    };
  }).sort((p, q) => p.lv - q.lv),
};
const FXS = [...new Set(DATA.weapon.map((x) => x.fx))].sort();
const byId = new Map([...DATA.job, ...DATA.weapon].map((x) => [x.id, x]));

const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const S = { kind: 'job', cat: 'sword', q: '', f: '', fx: '', cur: 'job-warrior', speed: still ? 0 : 1, n: 24 };
let marks = new Set();
try { marks = new Set(JSON.parse(localStorage.getItem('skill-marks') || '[]').filter((id) => byId.has(id))); } catch { /* 저장 없이도 된다 */ }
const saveMarks = () => { try { localStorage.setItem('skill-marks', JSON.stringify([...marks])); } catch { /* 없어도 된다 */ } };

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const VIEW = { w: 176, h: 62, heroX: 48 };

/* ── 큰 무대 ── */
let stop = null;
let head = null;
function play() {
  if (stop) stop();
  const x = byId.get(S.cur);
  const c = el('canvas');
  c.setAttribute('role', 'img');
  c.setAttribute('aria-label', `${x.owner} 「${x.name}」 스킬 애니메이션`);
  $('#screen').replaceChildren(c);
  const T = x.auto.seq ? x.auto.seq.T : 0;
  stop = startSkillStage(c, x.stage[0], x.stage[1] || null, { ...VIEW, speed: () => S.speed, onFrame: (fx) => { if (head && T) head.style.left = `${fx ? Math.min(100, (fx.t / T) * 100) : 0}%`; } });
}
function detail() {
  const x = byId.get(S.cur);
  const st = document.documentElement.style;
  st.setProperty('--cls', `var(--${x.cat})`);
  $('#name').textContent = x.name;
  $('#owner').textContent = `${x.owner} · ${x.sub}`;
  $('#desc').textContent = x.desc;
  $('#facts').replaceChildren(...x.facts.map(([k, v]) => { const d = el('div'); d.append(el('dt', '', k), el('dd', '', v)); return d; }));
  $('#more').textContent = x.more || '';
  $('#more').hidden = !x.more;
  const line = $('#line');
  line.hidden = !x.parts;
  head = null;
  if (x.parts) {
    const { T, h } = x.auto.seq;
    const bar = el('div', 'bar');
    for (const [k, p] of x.parts) { const d = el('div', 'part'); d.style.flexGrow = p.T; d.append(el('b', '', k), el('span', '', p.nm)); bar.append(d); }
    const hits = el('div', 'hits');
    for (const q of h) { const i = el('i'); i.style.left = `${(q[2] / T) * 100}%`; i.style.height = `${8 + q[6] * 34}px`; i.title = `${q[2]}초 · 피해의 ${Math.round(q[6] * 100)}%`; hits.append(i); }
    head = el('u');
    hits.append(head);
    const last = h.at(-1);
    line.replaceChildren(bar, hits, el('p', '', `${T.toFixed(1)}초 동안 ${h.length}번 타격, 마지막 한 방이 피해의 ${Math.round(last[6] * 100)}%`));
  }
  const m = $('#mark');
  m.setAttribute('aria-pressed', marks.has(x.id));
  m.textContent = marks.has(x.id) ? '표시함: 이름과 동작이 안 맞음' : '이름과 동작이 안 맞아요';
  for (const b of document.querySelectorAll('.card')) b.setAttribute('aria-current', b.dataset.id === x.id);
}
function choose(id, scroll) {
  S.cur = id;
  detail();
  play();
  if (scroll) $('#stage').scrollIntoView({ block: 'start', behavior: still ? 'auto' : 'smooth' });
}

/* ── 목록 ── */
const stops = new Map();
const io = new IntersectionObserver((list) => {
  for (const e of list) {
    const c = e.target;
    if (e.isIntersecting && !stops.has(c)) {
      const x = byId.get(c.dataset.id);
      stops.set(c, startSkillStage(c, x.stage[0], x.stage[1] || null, { ...VIEW, speed: () => (still ? 0 : 1) }));
    } else if (!e.isIntersecting && stops.has(c)) { stops.get(c)(); stops.delete(c); }
  }
}, { rootMargin: '40px' });
function found() {
  const q = S.q.trim().toLowerCase();
  return DATA[S.kind].filter((x) => {
    if (S.cat && x.cat !== S.cat) return false;
    if (S.kind === 'job' && S.f && x.tier !== Number(S.f)) return false;
    if (S.kind === 'weapon' && S.f) { const [a, b] = LVS[Number(S.f) - 1]; if (x.lv < a || x.lv > b) return false; }
    if (S.kind === 'weapon' && S.fx && x.fx !== S.fx) return false;
    return !q || `${x.name} ${x.owner} ${x.desc}`.toLowerCase().includes(q);
  });
}
function list() {
  for (const [c, f] of stops) { f(); io.unobserve(c); }
  stops.clear();
  const all = found();
  $('#count').textContent = `${all.length}개`;
  $('#cards').replaceChildren(...all.slice(0, S.n).map((x) => {
    const b = el('button', 'card');
    b.type = 'button';
    b.dataset.id = x.id;
    b.style.setProperty('--cls', `var(--${x.cat})`);
    const c = el('canvas');
    c.dataset.id = x.id;
    c.width = VIEW.w;
    c.height = VIEW.h;
    b.append(c, el('strong', '', x.name), el('span', '', `${x.owner}${x.lv ? ` · Lv${x.lv}` : ''}`), el('em', '', `${x.auto.cd}초 · ${pct(x.auto.mult)}`));
    b.setAttribute('aria-current', x.id === S.cur);
    b.onclick = () => choose(x.id, true);
    io.observe(c);
    return b;
  }));
  $('#none').hidden = all.length > 0;
  $('#moreBtn').hidden = all.length <= S.n;
  $('#moreBtn').textContent = `더 보기 (${Math.max(0, all.length - S.n)}개 남음)`;
}
function filters() {
  for (const b of document.querySelectorAll('[data-kind]')) b.setAttribute('aria-pressed', b.dataset.kind === S.kind);
  for (const b of document.querySelectorAll('[data-cat]')) b.setAttribute('aria-pressed', b.dataset.cat === S.cat);
  const opts = S.kind === 'job' ? [['', '모든 차수'], ['1', '1차'], ['2', '2차'], ['3', '3차']] : [['', '모든 레벨'], ...LVS.map(([a, b], i) => [String(i + 1), b > 100 ? `Lv${a} 이상` : `Lv${a}~${b}`])];
  $('#level').replaceChildren(...opts.map(([v, t]) => new Option(t, v)));
  $('#level').value = S.f;
  $('#effect').hidden = S.kind === 'job';
  $('#effect').value = S.fx;
  $('#search').value = S.q;
}
function marked() {
  $('#marks').hidden = !marks.size;
  $('#markCount').textContent = `안 맞는다고 표시한 스킬 ${marks.size}개`;
  $('#markList').textContent = [...marks].map((id) => { const x = byId.get(id); return `${x.owner} 「${x.name}」`; }).join(', ');
}

/* ── 조작 ── */
const refresh = () => { S.n = 24; filters(); list(); };
for (const b of document.querySelectorAll('[data-kind]')) b.onclick = () => { S.kind = b.dataset.kind; S.f = ''; S.fx = ''; refresh(); const f = found()[0]; if (f) choose(f.id); };
$('#cats').replaceChildren(...['sword', 'bow', 'gun', 'staff'].map((c) => { const b = el('button', '', `${CLASS_OF[c].name} · ${WEAPON_LABELS[c]}`); b.type = 'button'; b.dataset.cat = c; b.style.setProperty('--cls', `var(--${c})`); b.onclick = () => { S.cat = c; refresh(); const f = found()[0]; if (f) choose(f.id); }; return b; }));
$('#effect').replaceChildren(new Option('모든 추가 효과', ''), ...FXS.map((f) => new Option(f, f)));
$('#level').onchange = (e) => { S.f = e.target.value; refresh(); };
$('#effect').onchange = (e) => { S.fx = e.target.value; refresh(); };
$('#search').oninput = (e) => { S.q = e.target.value; S.n = 24; list(); };
$('#moreBtn').onclick = () => { S.n += 24; list(); };
const setSpeed = (v) => { S.speed = v; for (const b of document.querySelectorAll('[data-speed]')) b.setAttribute('aria-pressed', Number(b.dataset.speed) === v); };
for (const b of document.querySelectorAll('[data-speed]')) b.onclick = () => setSpeed(Number(b.dataset.speed));
$('#again').onclick = () => { if (!S.speed) setSpeed(1); play(); };
const step = (d) => { const l = found(); if (!l.length) return; const i = l.findIndex((x) => x.id === S.cur); choose(l[(i + d + l.length) % l.length].id); };
$('#prev').onclick = () => step(-1);
$('#next').onclick = () => step(1);
$('#mark').onclick = () => { if (marks.has(S.cur)) marks.delete(S.cur); else marks.add(S.cur); saveMarks(); detail(); marked(); };
$('#copy').onclick = async () => {
  try { await navigator.clipboard.writeText($('#markList').textContent); $('#copy').textContent = '복사했어요'; } catch { $('#copy').textContent = '복사가 안 돼요. 목록을 길게 눌러 주세요'; }
  setTimeout(() => { $('#copy').textContent = '목록 복사'; }, 2000);
};
const start = (d) => {
  if (d && d.S && byId.has(d.S.cur)) Object.assign(S, d.S);
  const h = location.hash.slice(1);
  if (byId.has(h)) { S.cur = h; S.kind = h.startsWith('job-') ? 'job' : 'weapon'; S.cat = byId.get(h).cat; }
  filters();
  setSpeed(S.speed);
  list();
  choose(S.cur);
  marked();
};
window.claude?.hot?.snapshot(() => ({ S }));
if (window.claude?.hot?.ready) window.claude.hot.ready(start); else start(window.claude?.hot?.data);
