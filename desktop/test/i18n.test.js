import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { UNIQUES, SET_PIECES, RAID_PIECES, BASES } from '../src/core/item-db.js';
import { generateItem, craftItem } from '../src/core/items.js';
import { createRng } from '../src/core/rng.js';
import { usHolidays } from '../src/core/holidays.js';
import { itemNameEn, textEn, searchKo } from '../../mobile-app/web/item-names-en.js';

const HAN = /[가-힣]/;
const dict = JSON.parse(fs.readFileSync(new URL('../../mobile-app/i18n/en.json', import.meta.url), 'utf8'));

test('영어 문구: 한글이 남지 않고, 한국어에 없는 자리를 쓰지 않는다', () => {
  for (const [ko, en] of Object.entries(dict)) {
    assert.ok(ko && !HAN.test(en), `${ko} → ${en}`);
    const a = new Set(ko.match(/\{\w+\}/g));
    for (const x of en.match(/\{\w+\}/g) || []) assert.ok(a.has(x), `${ko} → ${en}`);
    for (const t of ['b', 'small', 'i']) assert.equal((en.match(new RegExp(`<${t}\\b`, 'g')) || []).length, (en.match(new RegExp(`</${t}>`, 'g')) || []).length, en);
  }
});

test('장비 이름 · 설명: 정해진 1,500여 종과 무작위 장비 모두 영어로', () => {
  for (const x of [...UNIQUES, ...SET_PIECES, ...RAID_PIECES, ...BASES]) assert.ok(itemNameEn(x.name) && !HAN.test(itemNameEn(x.name)), x.name);
  for (const u of UNIQUES) assert.ok(!HAN.test(textEn(u.flavor)), u.flavor);
  const r = createRng('i18n');
  for (const rarity of ['uncommon', 'rare', 'epic']) for (let i = 0; i < 500; i++) {
    const it = i % 5 ? generateItem(r, { level: 1 + (i % 100), rarity, source: 'field', now: 0 }) : craftItem(r, { cat: 'bow', rarity, level: 1 + (i % 99), now: 0 });
    assert.ok(!HAN.test(itemNameEn(it.name) || '가'), it.name);
  }
  assert.equal(itemNameEn('정밀함의 예리한 철 롱소드'), 'Keen Iron Longsword of Precision');
  assert.equal(textEn('내 할 일 정리하기'), '내 할 일 정리하기', '사람이 쓴 글은 그대로');
  assert.equal(searchKo('Longsword'), '롱소드');
});

test('영어 화면의 공휴일: 미국', () => {
  const h = usHolidays(2027);
  assert.equal(h['2027-11-25'], 'Thanksgiving');
  assert.equal(h['2027-05-31'], 'Memorial Day');
  assert.equal(h['2027-07-04'], 'Independence Day');
});
