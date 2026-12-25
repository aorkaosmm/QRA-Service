// 영어 화면: 빌드할 때 코드 속 한국어 문구마다 i18n/en.json 의 영어를 끼워 넣는다 (한국어 코드는 그대로).
//   '저장'                → (__EN ? 'Save' : '저장')
//   `<b>${n}</b>마리 남음` → `${__EN ? `<b>${n}</b> left` : `<b>${n}</b>마리 남음`}`
// 문구 = 블록 태그 사이의 글 한 토막. 끼워 넣는 값은 {0} {1} … 로 적고, 영어에서 순서를 바꾸거나 빼도 된다 (조사 등).
// 언어(__EN)는 앱을 켤 때 한 번 정해지고, 설정에서 바꾸면 화면을 다시 연다.
// node scripts/i18n.mjs → 아직 영어가 없는 문구를 보여 준다
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as acorn from 'acorn';
import * as walk from 'acorn-walk';

const here = path.dirname(fileURLToPath(import.meta.url));
export const DICT_FILE = path.join(here, '..', 'i18n', 'en.json');
export const loadDict = () => (fs.existsSync(DICT_FILE) ? JSON.parse(fs.readFileSync(DICT_FILE, 'utf8')) : {});

const HAN = /[가-힣]/;
/** 두 언어를 스스로 고르는 파일 · 저장과 서버에 한국어 이름이 그대로 남아야 하는 장비 표 (item-names.mjs 가 화면에서만 바꾼다) */
const SKIP = new Set(['i18n.js', 'item-db.js', 'item-names-en.js']);
/** 저장 · 경매장에 남는 장비 이름의 재료: 영어 화면에서도 한국어로 만들고, 보여 줄 때만 바꾼다 (web/item-names-en.js) */
const RAW_KEYS = new Set(['set', 'maker']);
const RAW_VARS = new Set(['CRAFT_NOUNS']);
const RAW_TEXT = { 'items.js': ['{0}의 {1}'], 'engine.js': ['견습 용사의 목검'], 'constants.js': ['견습 용사의 목검'] };
/** 영어 이름에서 한국어 이름을 되찾아야 하는 파일 (직업 이름 → 직업 무기 이름) */
const PAIR = new Set(['jobs.js']);
/** 글 속에 섞여 있는 태그 (토막을 나누지 않는다) */
const BLOCK = /(<(?!\/?(?:b|i|em|u|br)\b)[^<>]*>|<[^<>]*[가-힣][^<>]*>)/;

/** 글 한 덩이({n} 이 든 문자열)를 토막으로: [앞뒤 그대로인 글, 문구, …]. 홀수 번째가 문구 */
export function pieces(text) {
  const out = [''];
  const plain = (s) => { out[out.length - 1] += s; };
  const phrase = (s) => {
    if (!HAN.test(s)) { plain(s); return; }
    let m = /^([\s·:/|]*)([\s\S]*?)([\s·:/|]*)$/.exec(s);
    let [, a, body, b] = m;
    // 짝이 없는 끝 태그 · 여는 태그는 문구 밖으로
    for (;;) {
      const o = /^(<(?:b|i|em|u)\b[^<>]*>|<\/(?:b|i|em|u)>|<br>|\s+)/.exec(body);
      if (o && (o[0].startsWith('</') || o[0] === '<br>' || !o[0].trim() || !body.includes('</') )) { a += o[0]; body = body.slice(o[0].length); continue; }
      break;
    }
    for (;;) {
      const o = /(<(?:b|i|em|u)\b[^<>]*>|<br>|\s+)$/.exec(body) || (!/<(?:b|i|em|u)\b/.test(body) && /(<\/(?:b|i|em|u)>)$/.exec(body));
      if (o) { b = o[0] + b; body = body.slice(0, -o[0].length); continue; }
      break;
    }
    // 통째로 감싼 태그도 밖으로
    m = /^(<(b|i|em|u)\b[^<>]*>)([^<]*)(<\/\2>)$/.exec(body);
    if (m) { a += m[1]; b = m[4] + b; body = m[3]; }
    plain(a);
    out.push(body, b);
  };
  for (const part of text.split(BLOCK)) {
    if (!HAN.test(part)) plain(part);
    else if (part.startsWith('<') && BLOCK.test(part)) part.split('"').forEach((s, i) => { if (i) plain('"'); phrase(s); });
    else phrase(part);
  }
  return out;
}

/** 문구 속 {12} {13} → {0} {1} (같은 문구는 하나로) */
function normal(s) {
  const ids = [];
  const key = s.replace(/\{(\d+)\}/g, (_, n) => { let i = ids.indexOf(n); if (i < 0) i = ids.push(n) - 1; return `{${i}}`; });
  return { key: key.replace(/\s*\n\s*/g, ' '), ids };
}

const q = (s) => JSON.stringify(s);
const tpl = (s) => s.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${');

/** 코드 한 파일을 바꾼다. miss(문구, 파일) = 영어가 없는 문구 */
export function translate(code, file, dict, miss = () => {}) {
  if (!HAN.test(code) || SKIP.has(path.basename(file))) return code;
  const base = path.basename(file);
  const raw = new Set(RAW_TEXT[base] || []);
  const ast = acorn.parse(code, { ecmaVersion: 'latest', sourceType: 'module' });
  const skip = new Set();
  walk.full(ast, (n) => {
    if (n.type === 'Property' && !n.computed) { skip.add(n.key); if ((n.key.name || n.key.value) === 'ko' || RAW_KEYS.has(n.key.name)) skip.add(n.value); }
    if (n.type === 'VariableDeclarator' && RAW_VARS.has(n.id.name)) skip.add(n.init);
    if (n.type === 'TaggedTemplateExpression') skip.add(n.quasi);
    if (n.type === 'BinaryExpression' && /^[!=]==?$/.test(n.operator)) for (const x of [n.left, n.right]) if (x.type === 'Literal') skip.add(x);
    if (n.type === 'SwitchCase' && n.test) skip.add(n.test);
    if (/^(Import|Export)/.test(n.type) && n.source) skip.add(n.source);
  });
  const dead = [...skip].filter((n) => n.type === 'ObjectExpression' || n.type === 'TemplateLiteral' || n.type === 'ArrayExpression' || n.type === 'CallExpression').map((n) => [n.start, n.end]);
  const nodes = [];
  walk.full(ast, (n) => {
    if (skip.has(n) || dead.some(([a, b]) => n.start >= a && n.end <= b)) return;
    if ((n.type === 'Literal' && typeof n.value === 'string' && HAN.test(n.value)) || (n.type === 'TemplateLiteral' && n.quasis.some((x) => HAN.test(x.value.cooked)))) nodes.push(n);
  });
  nodes.sort((a, b) => a.start - b.start || b.end - a.end);
  /** [a, b) 코드에 안쪽 바꾸기를 적용한 것 */
  const render = (a, b) => {
    let out = '';
    let at = a;
    for (const n of nodes) {
      if (n.start < at || n.end > b) continue;
      out += code.slice(at, n.start) + make(n);
      at = n.end;
    }
    return out + code.slice(at, b);
  };
  const memo = new Map();
  const make = (n) => { if (!memo.has(n)) memo.set(n, build(n)); return memo.get(n); };
  const build = (n) => {
    const lit = n.type === 'Literal';
    const text = lit ? n.value : n.quasis.map((x, i) => x.value.cooked + (i < n.expressions.length ? `{${i}}` : '')).join('');
    if (!lit && n.quasis.some((x) => /\{\d+\}/.test(x.value.cooked))) throw new Error(`${file}: 글 속에 {숫자}`);
    const ex = lit ? [] : n.expressions.map((e) => `\${${render(e.start, e.end)}}`);
    const fill = (s, ids) => tpl(s).replace(/\{(\d+)\}/g, (m, i) => (ids ? ex[ids[i]] : ex[i]) ?? m);
    const ps = pieces(text);
    let hit = false;
    const body = ps.map((s, i) => {
      if (i % 2 === 0) return fill(s);
      const { key, ids } = normal(s);
      if (raw.has(key)) return fill(s);
      const en = dict[key];
      if (en === undefined) { miss(key, file); return fill(s); }
      hit = true;
      if (lit && ps.length === 3 && !ps[0] && !ps[2]) return null;
      return `\${__EN?\`${fill(en, ids)}\`:\`${fill(s)}\`}`;
    });
    if (!hit) return lit ? code.slice(n.start, n.end) : `\`${body.join('')}\``;
    if (body[1] === null && PAIR.has(base)) return `__PAIR(${q(dict[normal(ps[1]).key])},${q(n.value)})`;
    if (body[1] === null) return `(__EN?${q(dict[normal(ps[1]).key])}:${q(n.value)})`;
    return `\`${body.join('')}\``;
  };
  return render(0, code.length);
}

/** esbuild 에 끼우는 부분 */
export function i18nPlugin(dict, miss) {
  return {
    name: 'i18n',
    setup(b) {
      b.onLoad({ filter: /[\\/](desktop[\\/]src|mobile-app[\\/]web)[\\/].*\.js$/ }, (a) => ({ contents: translate(fs.readFileSync(a.path, 'utf8'), a.path, dict, miss), loader: 'js' }));
    },
  };
}
/** 번들 맨 앞: 언어 정하기 (i18n.js getLang 과 같은 규칙) */
export const LANG_BANNER = "var __EN=(function(){var v=null;try{v=localStorage.getItem('calendar_rpg_lang')}catch(e){}if(v==='ko'||v==='en')return v==='en';return !((typeof navigator!=='undefined'&&navigator.language)||'').toLowerCase().startsWith('ko')})(),__KO={},__ENOF={},__PAIR=function(e,k){if(!__EN)return k;__KO[e]=k;__ENOF[k]=e;return e};";

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const esbuild = await import('esbuild');
  const found = new Map();
  await esbuild.build({ entryPoints: [path.join(here, '..', 'web', 'app.js')], bundle: true, write: false, format: 'iife', logLevel: 'error', plugins: [i18nPlugin(loadDict(), (k, f) => { if (!found.has(k)) found.set(k, path.basename(f)); })] });
  if (process.argv[2]) fs.writeFileSync(process.argv[2], JSON.stringify([...found]));
  console.log(`영어가 없는 문구 ${found.size}개`);
  const by = {};
  for (const [k, f] of found) { by[f] ??= [0, 0]; by[f][0] += 1; by[f][1] += k.length; }
  for (const [f, [n, c]] of Object.entries(by).sort((a, b) => b[1][1] - a[1][1])) console.log(f, n, c);
}
