// 달력 위젯 = 앱 안의 달력 그대로: 앱의 달력 화면(calendarView)을 화면 밖에 그려 꾸미기(테마 · 글꼴 · 글색 · 싸인펜)까지
// 입힌 채 그림으로 떠서 네이티브 위젯에 넘긴다. 위젯 크기(dp)에 맞춰 같은 비율로 그린다.
import { toCanvas } from 'html-to-image';
import { calendarView } from '../../desktop/src/renderer/widget/views/calendar.js';
import { paintDeco } from '../../desktop/src/renderer/widget/deco-look.js';
import { parseKey } from '../../desktop/src/core/dates.js';
import { tasksForDay } from '../../desktop/src/core/selectors.js';

const fontData = new Map(); // 글꼴 주소 → data URL (한 번만 읽는다)

const toDataUrl = (blob) => new Promise((res, rej) => {
  const r = new FileReader();
  r.onload = () => res(r.result);
  r.onerror = rej;
  r.readAsDataURL(blob);
});

const unq = (f) => f.trim().replace(/^['"]|['"]$/g, '');
const heavy = (w) => (Number(w) || (w === 'bold' ? 700 : 400)) >= 600;

/** 문서의 @font-face (가족 → [{ weight, url }]) */
function fontFaces() {
  const faces = new Map();
  for (const sheet of document.styleSheets) {
    let rules;
    try { rules = sheet.cssRules; } catch { continue; }
    for (const r of rules) {
      if (!(r instanceof CSSFontFaceRule)) continue;
      const m = r.style.getPropertyValue('src').match(/url\(\s*['"]?([^'")]+)['"]?\s*\)/);
      if (!m) continue;
      const fam = unq(r.style.getPropertyValue('font-family'));
      if (!faces.has(fam)) faces.set(fam, []);
      faces.get(fam).push({ weight: r.style.getPropertyValue('font-weight') || '400', range: r.style.getPropertyValue('unicode-range'), url: new URL(m[1], sheet.href || location.href).href });
    }
  }
  return faces;
}

/**
 * 그림 안 글자에 실제로 쓰인 글꼴 · 굵기만 골라 @font-face 를 data URL 로 넣는다.
 * (글꼴 파일이 커서 모두 넣으면 그림이 너무 커져 일부 글꼴이 빠진다)
 */
async function usedFontCss(root) {
  const faces = fontFaces();
  const want = new Set();
  for (const el of [root, ...root.querySelectorAll('*')]) {
    const hasText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (!hasText) continue;
    const cs = getComputedStyle(el);
    const fam = cs.fontFamily.split(',').map(unq).find((f) => faces.has(f));
    if (fam) want.add(`${fam}|${heavy(cs.fontWeight) ? 'b' : 'r'}`);
  }
  const out = [];
  for (const key of want) {
    const [fam, w] = key.split('|');
    const list = faces.get(fam);
    const same = list.filter((f) => heavy(f.weight) === (w === 'b'));
    for (const f of same.length ? same : list.slice(0, 1)) {
      let data = fontData.get(f.url);
      if (!data) {
        try { data = await toDataUrl(await (await fetch(f.url)).blob()); } catch { continue; }
        fontData.set(f.url, data);
      }
      out.push(`@font-face{font-family:'${fam}';src:url(${data}) format('woff2');font-weight:${f.weight};${f.range ? `unicode-range:${f.range};` : ''}}`);
    }
  }
  return out.join('\n');
}

/** 달력 화면이 쓰는 만큼만 갖춘 ctx (이번 달 · 오늘 선택) */
function shotCtx(state, today, compact) {
  const t = parseKey(today);
  return {
    state, today, ui: { month: { y: t.getFullYear(), m: t.getMonth() }, selected: today, compact },
    tasksFor: (day) => tasksForDay(state, day),
  };
}

/** 앱 화면 뒤 바탕색 (꾸미기 테마가 없을 때) */
function appBackground() {
  for (let el = document.querySelector('#view'); el; el = el.parentElement) {
    const c = getComputedStyle(el).backgroundColor;
    if (c && c !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(c)) return c;
  }
  return getComputedStyle(document.documentElement).getPropertyValue('--panel') || '#191626';
}

/**
 * @param {{ state, today, compact, wDp, hDp, px }} o  wDp · hDp = 위젯 크기(dp), px = 1dp 의 픽셀 수
 * @returns {Promise<string>} PNG base64 (머리말 없음)
 */
export async function calendarShot({ state, today, compact = false, wDp, hDp, px = 2 }) {
  const ctx = shotCtx(state, today, compact);
  const host = document.createElement('div');
  host.className = 'cal-shot';
  host.innerHTML = calendarView.render(ctx);
  host.querySelectorAll('.cal-head button').forEach((b) => b.remove());
  const grid = host.querySelector('.cal-grid');
  while (grid && grid.nextSibling) grid.nextSibling.remove(); // 아래 날짜 목록은 빼고 달력만
  paintDeco(host, state.deco && state.deco.use);
  if (!host.classList.contains('deco-theme')) host.style.background = appBackground();
  const W = Math.max(200, wDp);
  Object.assign(host.style, { position: 'fixed', left: '-10000px', top: '0', width: `${W}px`, height: 'auto' });
  (document.querySelector('#app') || document.body).appendChild(host);
  try {
    if (document.fonts && document.fonts.ready) await document.fonts.ready;
    // 앱과 같은 크기로 그려서 위젯 높이가 남으면 주마다 아래로 늘리고, 모자라면 같은 비율로 넓게 그려 줄인다
    const aspect = W / Math.max(120, hDp);
    let w = W;
    let h = Math.round(W / aspect);
    const natural = Math.ceil(host.getBoundingClientRect().height);
    if (natural > h) {
      // 칸 높이는 고정이라 넓혀도 높이는 거의 그대로: 높이를 앱 그대로 두고 위젯 비율만큼 넓힌다
      h = natural;
      w = Math.round(h * aspect);
      host.style.width = `${w}px`;
      h = Math.max(h, Math.ceil(host.getBoundingClientRect().height));
      w = Math.round(h * aspect);
      host.style.width = `${w}px`;
    }
    host.style.height = `${h}px`;
    host.classList.add('fill');
    const fontEmbedCSS = await usedFontCss(host);
    const opts = {
      width: w, height: h, pixelRatio: (W * px) / w, fontEmbedCSS, skipAutoScale: true,
      style: { position: 'static', left: '0', top: '0' },
    };
    // 그림(SVG) 안 글꼴은 늦게 읽혀 기본 글꼴로 그려질 수 있다: 그림이 더 바뀌지 않을 때까지 다시 그린다 (최대 5번)
    let prev = '';
    let url = '';
    for (let i = 0; i < 5; i++) {
      url = (await toCanvas(host, opts)).toDataURL('image/png');
      if (url === prev) break;
      prev = url;
      await new Promise((r) => setTimeout(r, 120));
    }
    return url.replace(/^data:image\/png;base64,/, '');
  } finally {
    host.remove();
  }
}

/** 다시 그릴지 가르는 서명 (달력 화면과 같은 기준 + 크기 · 밝기 테마) */
export function shotSignature({ state, today, compact, wDp, hDp }) {
  const ctx = shotCtx(state, today, compact);
  return `${calendarView.signature(ctx)}|${wDp}x${hDp}|${document.documentElement.dataset.theme || ''}`;
}
