#!/usr/bin/env python3
"""글꼴 용량 줄이기: 한글 글꼴을 자주 쓰는 글자만 남긴다.

남기는 글자
- 영문 · 숫자 · 기호(ASCII, 라틴-1, 문장부호, 화살표, 도형, 기타 기호, 전각)
- 한글 자모(ㄱ~ㅣ)와 KS X 1001 완성형 2,350자 (일상 한글 거의 전부)
- 앱 소스(desktop/src)에 들어 있는 모든 글자 (화면 문구가 빠지지 않게)
빠진 드문 글자는 CSS 글꼴 목록의 다음 글꼴(맑은 고딕 · 시스템 글꼴)로 보인다.

사용: python3 desktop/tools/subset-fonts.py  (fonttools · brotli 필요, 원본은 git 기록에 남아 있다)
"""
import os, sys, pathlib
from fontTools import subset

ROOT = pathlib.Path(__file__).resolve().parents[2]
FONTS = [ROOT / 'desktop/assets/fonts', ROOT / 'mobile-app/android/app/src/main/assets/fonts']

def charset():
    cps = set(range(0x20, 0x7F)) | set(range(0xA0, 0x100))
    for a, b in [(0x2000, 0x206F), (0x2100, 0x214F), (0x2190, 0x21FF), (0x2200, 0x22FF), (0x2300, 0x23FF), (0x2460, 0x24FF),
                 (0x2500, 0x25FF), (0x2600, 0x27BF), (0x3000, 0x303F), (0x3130, 0x318F), (0x3200, 0x32FF), (0xFF00, 0xFFEF)]:
        cps |= set(range(a, b + 1))
    for cp in range(0xAC00, 0xD7A4):
        try:
            chr(cp).encode('euc_kr')
            cps.add(cp)
        except UnicodeEncodeError:
            pass
    for p in (ROOT / 'desktop/src').rglob('*'):
        if p.suffix in ('.js', '.html', '.css', '.json'):
            cps |= {ord(ch) for ch in p.read_text('utf-8', errors='ignore') if ord(ch) >= 0x80}
    return cps

def main():
    cps = charset()
    total0 = total1 = 0
    for d in FONTS:
        for f in sorted(d.glob('*')):
            if f.suffix not in ('.woff2', '.ttf') or f.stat().st_size < 60_000:
                continue
            before = f.stat().st_size
            opts = subset.Options()
            opts.flavor = 'woff2' if f.suffix == '.woff2' else None
            opts.layout_features = ['*']
            opts.name_IDs = ['*']
            opts.notdef_outline = True
            opts.glyph_names = False
            opts.hinting = False
            font = subset.load_font(str(f), opts)
            s = subset.Subsetter(opts)
            s.populate(unicodes=cps)
            s.subset(font)
            tmp = f.with_suffix(f.suffix + '.tmp')
            subset.save_font(font, str(tmp), opts)
            after = tmp.stat().st_size
            if after < before:
                os.replace(tmp, f)
            else:
                tmp.unlink(); after = before
            total0 += before; total1 += after
            print(f'{f.relative_to(ROOT)}: {before // 1024}KB -> {after // 1024}KB')
    print(f'합계 {total0 // 1024}KB -> {total1 // 1024}KB')

if __name__ == '__main__':
    sys.exit(main())
