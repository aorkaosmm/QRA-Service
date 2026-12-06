// 달력 꾸미기를 화면에 입히기: 지금 쓰는 꾸미기(use) → 클래스 + CSS 변수.
// 달력 · 오늘 탭(#view)과 꾸미기 미리보기가 같은 함수를 쓴다. 실제 모양은 widget.css 의 .deco-* 규칙.
import { DECO_DEFAULT_USE, DECO_MARKER_COLORS, MARKER_DARK_MUL, decoItem } from '../../core/deco.js';
import { rgba } from '../../shared/job-looks.js';

const THEME_VARS = {
  panel: '--panel', panel2: '--panel-2', line: '--line', soft: '--line-soft', text: '--text', muted: '--muted', faint: '--faint',
  accent: '--accent', accentInk: '--accent-ink', sun: '--sun', sat: '--sat', select: '--select', ink: '--ink',
};

/** 테마 바탕 (무늬 층 + 바탕색). solid = false 면 패널 투명도(--opacity)를 따른다 */
export function themeBackground(theme, solid = false) {
  if (!theme || !theme.c) return null;
  const base = solid ? theme.bg : `color-mix(in srgb, ${theme.bg} calc(var(--opacity, 1) * 100%), transparent)`;
  return [...theme.pattern, base].join(', ');
}

/**
 * @returns {{ cls: string[], vars: Record<string, string> }}
 *  deco-theme(+deco-light / deco-dark) · deco-font · deco-tx(+deco-glow / deco-grad) · deco-mk(+deco-mk2)
 */
export function decoLook(use) {
  const u = { ...DECO_DEFAULT_USE, ...(use || {}) };
  const cls = ['deco'];
  const vars = {};
  const th = decoItem('theme', u.theme);
  if (th && th.c) {
    cls.push('deco-theme', th.light ? 'deco-light' : 'deco-dark');
    for (const [k, v] of Object.entries(THEME_VARS)) vars[v] = th.c[k];
    vars['--deco-bg'] = themeBackground(th);
    vars['--deco-bg-solid'] = themeBackground(th, true);
  }
  const f = decoItem('font', u.font);
  if (f && f.family) {
    cls.push('deco-font');
    vars['--deco-font'] = `'${f.family}'`;
    vars['--deco-fs'] = String(f.scale);
    vars['--deco-bs'] = String(f.bar || f.scale);
  }
  const t = decoItem('text', u.text);
  if (t && t.dark) {
    cls.push('deco-tx');
    vars['--deco-tx-d'] = t.dark;
    vars['--deco-tx-l'] = t.light;
    if (t.glow) cls.push('deco-glow');
    if (t.grad) {
      cls.push('deco-grad');
      vars['--deco-grad-d'] = t.grad.dark.join(', ');
      vars['--deco-grad-l'] = t.grad.light.join(', ');
    }
  }
  const m = decoItem('marker', u.marker);
  const mc = decoItem('markerColor', u.markerColor) || DECO_MARKER_COLORS[0];
  if (m && m.h > 0) {
    cls.push('deco-mk');
    if (m.twice) cls.push('deco-mk2');
    vars['--mk-h'] = `${m.h}%`;
    vars['--mk-cl'] = rgba(mc.c, m.a);
    vars['--mk-cd'] = rgba(mc.c, m.a * MARKER_DARK_MUL);
  }
  return { cls, vars };
}

/** style 속성 문자열 */
export const styleOf = (vars) => Object.entries(vars).map(([k, v]) => `${k}:${v}`).join(';');

/** 요소에 꾸미기를 입힌다 (use 가 없으면 지운다). 지난번에 넣은 클래스 · 변수만 걷어 낸다 */
export function paintDeco(el, use) {
  const prev = el._deco || { cls: [], vars: {} };
  for (const c of prev.cls) el.classList.remove(c);
  for (const k of Object.keys(prev.vars)) el.style.removeProperty(k);
  if (!use) {
    el._deco = null;
    return;
  }
  const look = decoLook(use);
  el.classList.add(...look.cls);
  for (const [k, v] of Object.entries(look.vars)) el.style.setProperty(k, v);
  el._deco = look;
}

/** #rrggbb + 불투명도 → #AARRGGBB (안드로이드 Color.parseColor 형식) */
export const argbHex = (hex, a) => `#${Math.round(Math.max(0, Math.min(1, a)) * 255).toString(16).padStart(2, '0')}${hex.slice(1, 7)}`;

/**
 * 홈 화면 할 일 위젯(어두운 바탕)에 넘길 꾸미기. 위젯은 글꼴 · 무늬 · 빛을 못 바꾸니 글색 · 무지개 · 싸인펜만.
 * 위젯 싸인펜은 글자 높이 전체를 칠하므로, 앱의 띠 높이(강도)만큼 진하기를 덜어 비슷한 무게로 보이게 한다.
 * @returns {{ tx?: string, grad?: string[], mk?: string }}  mk = #AARRGGBB
 */
export function widgetDeco(use) {
  const u = { ...DECO_DEFAULT_USE, ...(use || {}) };
  const out = {};
  const t = decoItem('text', u.text);
  if (t && t.dark) out.tx = t.dark;
  if (t && t.grad) out.grad = [...t.grad.dark];
  const m = decoItem('marker', u.marker);
  const mc = decoItem('markerColor', u.markerColor) || DECO_MARKER_COLORS[0];
  if (m && m.h > 0) out.mk = argbHex(mc.c, m.a * MARKER_DARK_MUL * (0.5 + m.h / 200));
  return out;
}

/** 일정 제목 글자: 싸인펜(.mk) 안에 글자(.tx) */
export const markText = (html) => `<span class="mk"><span class="tx">${html}</span></span>`;
