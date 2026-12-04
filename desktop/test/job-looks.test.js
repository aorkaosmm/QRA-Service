import { test } from 'node:test';
import assert from 'node:assert/strict';

import { JOBS, TIER_NAMES } from '../src/core/jobs.js';
import {
  JOB_CAPES, JOB_AURAS, AURA_DOTS, AURA_MOTES, jobLook, jobTitle, jobTitleColor, auraParts,
} from '../src/shared/job-looks.js';
import { composeHero, JOB_CAPE, JOB_CAPE_DY, EMBLEM_CELLS, jobCapePalette } from '../src/shared/sprites.js';

const byTier = (t) => Object.values(JOBS).filter((j) => j.tier === t);
const HEX = /^#[0-9a-f]{6}$/;

test('2차 직업 16개: 망토 색 · 등 문양이 모두 다르다', () => {
  const second = byTier(2);
  assert.equal(second.length, 16);
  assert.deepEqual(Object.keys(JOB_CAPES).sort(), second.map((j) => j.id).sort());
  const capes = new Set();
  const marks = new Set();
  for (const [id, c] of Object.entries(JOB_CAPES)) {
    for (const k of ['cape', 'shade', 'mark']) assert.match(c[k], HEX, `${id}.${k}`);
    assert.notEqual(c.cape, c.mark, `${id}: 문양이 망토 색과 같다`);
    assert.equal(c.emblem.length, 3);
    for (const row of c.emblem) assert.match(row, /^[#.]{3}$/);
    assert.ok(c.emblem.join('').includes('#'), `${id}: 문양이 비었다`);
    assert.ok(c.sign, `${id}: 문양 이름`);
    capes.add(c.cape);
    marks.add(c.emblem.join('/'));
  }
  assert.equal(capes.size, 16, '망토 색이 겹친다');
  assert.equal(marks.size, 16, '등 문양이 겹친다');
});

test('3차 직업 64개: 발밑 오라 빛깔이 모두 다르다', () => {
  const third = byTier(3);
  assert.equal(third.length, 64);
  assert.deepEqual(Object.keys(JOB_AURAS).sort(), third.map((j) => j.id).sort());
  for (const [id, c] of Object.entries(JOB_AURAS)) assert.match(c, HEX, id);
  assert.equal(new Set(Object.values(JOB_AURAS)).size, 64);
});

test('jobLook: 초보자 · 1차는 없음, 2차는 망토, 3차는 거쳐 온 2차 망토 + 오라', () => {
  assert.deepEqual(jobLook(null), { tier: 0, cape: null, aura: null });
  assert.deepEqual(jobLook('없는직업'), { tier: 0, cape: null, aura: null });
  for (const j of byTier(1)) assert.deepEqual(jobLook(j.id), { tier: 1, cape: null, aura: null });
  for (const j of byTier(2)) {
    const l = jobLook(j.id);
    assert.equal(l.cape, JOB_CAPES[j.id]);
    assert.equal(l.aura, null);
  }
  for (const j of byTier(3)) {
    const l = jobLook(j.id);
    assert.equal(l.cape, JOB_CAPES[j.parent], `${j.id}: ${j.parent} 망토`);
    assert.equal(l.aura, JOB_AURAS[j.id]);
  }
});

test('직업 글씨: 「차수 + 직업 이름」, 직업 계열 색', () => {
  assert.deepEqual(TIER_NAMES, ['초보자', '1차', '2차', '3차']);
  assert.equal(jobTitle(null), '초보자');
  assert.match(jobTitleColor(null), HEX);
  for (const j of Object.values(JOBS)) {
    assert.equal(jobTitle(j.id), `${TIER_NAMES[j.tier]} ${j.name}`);
    assert.equal(jobTitleColor(j.id), j.color);
  }
});

test('composeHero: 2차 이상은 큰 망토 + 등 문양 (직업 팔레트), 1차 · 초보자는 그대로', () => {
  const weapon = { rarity: 'common', type: 'sword' };
  const plain = composeHero('idle0', { weapon });
  const first = composeHero('idle0', { weapon, job: byTier(1)[0].id });
  assert.deepEqual(first.rows, plain.rows);
  const cells = EMBLEM_CELLS.join('');
  const count = (rows, set) => rows.join('').split('').filter((ch) => set.includes(ch)).length;
  for (const pose of ['idle0', 'idle1', 'walk0', 'walk1', 'atk0', 'atk1', 'atk2', 'hurt', 'blink']) {
    const c = composeHero(pose, { weapon, job: 'knight' });
    assert.equal(c.rows.length, 24);
    for (const r of c.rows) assert.equal(r.length, 32);
    // 문양 칸 9개가 모두 보인다 (몸 · 무기에 가리지 않음)
    assert.equal(count(c.rows, cells), 9, `${pose}: 문양 칸`);
    assert.ok(count(c.rows, 'cC') >= 7, `${pose}: 망토 겉감`);
  }
  // 쓰러진 자세는 큰 망토 대신 원래 작은 망토 (직업 색)
  assert.equal(count(composeHero('faint', { weapon, job: 'knight' }).rows, cells), 0);
  assert.equal(JOB_CAPE.length, 6);
  for (const pose of Object.keys(JOB_CAPE_DY)) assert.ok(pose in { idle0: 1, idle1: 1, walk0: 1, walk1: 1, hurt: 1, blink: 1 });
  // 같은 모양에 직업마다 다른 팔레트: 문양 칸은 문양 색 또는 망토 색
  for (const [id, cape] of Object.entries(JOB_CAPES)) {
    const p = composeHero('idle0', { weapon, job: id }).palette;
    assert.equal(p.c, cape.cape);
    assert.equal(p.C, cape.shade);
    EMBLEM_CELLS.forEach((row, r) => [...row].forEach((ch, i) => {
      assert.equal(p[ch], cape.emblem[r][i] === '#' ? cape.mark : cape.cape, `${id} ${ch}`);
    }));
    assert.deepEqual(jobCapePalette(cape), Object.fromEntries(Object.entries(p).filter(([k]) => 'cCkPQRTUVWXY'.includes(k))));
  }
  // 3차 직업은 거쳐 온 2차 망토 그대로
  const g = composeHero('idle0', { weapon, job: 'guardian' });
  const k = composeHero('idle0', { weapon, job: 'knight' });
  assert.deepEqual(g.rows, k.rows);
  assert.deepEqual(g.palette, k.palette);
});

test('발밑 오라 모양: 고리 16점 (앞 · 뒤 반원), 빛 알갱이 4개, 숨 쉬는 광원', () => {
  for (const t of [0, 0.37, 1.9, 12.5, 600.25]) {
    const A = auraParts(t);
    assert.equal(A.dots.length, AURA_DOTS);
    assert.equal(A.motes.length, AURA_MOTES);
    assert.ok(A.glow.a >= 0.8 - 1e-9 && A.glow.a <= 1 + 1e-9);
    // 땅선이 화면 맨 아래라서 광원은 발목 높이에 (아래로 잘리지 않게)
    assert.ok(A.glow.y - A.glow.ry >= -2 && A.glow.mid > 0 && A.glow.mid < 1);
    for (const d of A.dots) {
      assert.ok(Math.abs(d.x) <= 9 + 1e-9 && d.y >= -1e-9 && d.y <= 4 + 1e-9);
      assert.ok(d.a >= 0.3 - 1e-9 && d.a <= 1 + 1e-9);
      assert.equal(d.front, d.y < 2);
    }
    for (const m of A.motes) {
      assert.ok(Math.abs(m.x) <= 7 + 1e-9 && m.y >= 2 && m.y <= 16);
      assert.ok(m.a >= 0 && m.a <= 1 + 1e-9);
    }
    const fronts = A.dots.filter((d) => d.front).length;
    assert.ok(fronts >= 7 && fronts <= 9, `앞쪽 고리 ${fronts}점`);
  }
  // 고리는 돈다
  assert.notDeepEqual(auraParts(0).dots.map((d) => Math.round(d.x)), auraParts(0.5).dots.map((d) => Math.round(d.x)));
});
