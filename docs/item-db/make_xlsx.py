"""export-db.mjs 가 뽑은 JSON 으로 아이템 DB 엑셀을 만든다.

    python3 docs/item-db/make_xlsx.py <db.json> <out.xlsx>

시트: 개요 · 등급·티어 · 아이템 레벨·티어 확률 · 바탕 장비 · 접두·접미 옵션 · 유니크 · 세트 · 세트 장비 · 레이드 장비 · 직업 무기 · 사냥터 드롭 · 사냥터 몬스터
개수 · 확률 · 기대값은 엑셀 수식으로 넣어서, 표 값을 고치면 같이 바뀐다.
"""
import json
import sys

from openpyxl import Workbook
from openpyxl.comments import Comment
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

FONT = 'Arial'
F_BASE = Font(name=FONT, size=10)
F_BOLD = Font(name=FONT, size=10, bold=True)
F_HEAD = Font(name=FONT, size=10, bold=True, color='FFFFFF')
F_TITLE = Font(name=FONT, size=15, bold=True, color='2F3B52')
F_SUB = Font(name=FONT, size=10, color='5A6375')
F_INPUT = Font(name=FONT, size=10, color='0000FF', bold=True)
FILL_HEAD = PatternFill('solid', fgColor='2F3B52')
FILL_SECTION = PatternFill('solid', fgColor='E8EDF5')
FILL_INPUT = PatternFill('solid', fgColor='FFF7CC')
THIN = Side(style='thin', color='C9CFDA')
BORDER = Border(bottom=THIN)
WRAP = Alignment(wrap_text=True, vertical='top')
TOP = Alignment(vertical='top')
CENTER = Alignment(horizontal='center', vertical='top')

# 흰 바탕에서 읽히는 등급 글자색
RARITY_COLOR = {'일반': '6B7280', '고급': '2E8B57', '희귀': '1F6FD1', '영웅': '8E44D8', '전설': 'C77700'}


def header(ws, row, names, widths=None):
    for i, name in enumerate(names, start=1):
        c = ws.cell(row=row, column=i, value=name)
        c.font = F_HEAD
        c.fill = FILL_HEAD
        c.alignment = Alignment(horizontal='center', vertical='center', wrap_text=True)
    ws.row_dimensions[row].height = 30
    if widths:
        for i, w in enumerate(widths, start=1):
            ws.column_dimensions[get_column_letter(i)].width = w


def table(ws, names, widths, rows, *, wrap_cols=(), center_cols=(), fmt=None, start=1):
    """머리줄 + 자료. 첫 줄 고정 · 거르기. 반환: 마지막 줄 번호"""
    header(ws, start, names, widths)
    r = start
    for row in rows:
        r += 1
        for i, v in enumerate(row, start=1):
            c = ws.cell(row=r, column=i, value=v)
            c.font = F_BASE
            c.border = BORDER
            c.alignment = WRAP if i in wrap_cols else CENTER if i in center_cols else TOP
            if fmt and i in fmt:
                c.number_format = fmt[i]
    ws.freeze_panes = ws.cell(row=start + 1, column=3 if len(names) > 6 else 2)
    ws.auto_filter.ref = f'A{start}:{get_column_letter(len(names))}{r}'
    return r


def rarity_font(cell):
    col = RARITY_COLOR.get(str(cell.value))
    if col:
        cell.font = Font(name=FONT, size=10, bold=True, color=col)


def pad(lst, n):
    return list(lst) + [''] * (n - len(lst))


def main(src, out):
    d = json.load(open(src, encoding='utf-8'))
    wb = Workbook()

    # ── 개요 ─────────────────────────────
    ws = wb.active
    ws.title = '개요'
    ws.sheet_view.showGridLines = False
    ws.column_dimensions['A'].width = 22
    ws.column_dimensions['B'].width = 64
    ws.column_dimensions['C'].width = 12
    ws['A1'] = 'Calendar RPG 아이템 DB'
    ws['A1'].font = F_TITLE
    ws['A2'] = '게임 코드(desktop/src/core)의 장비 · 옵션 · 사냥터 표를 그대로 옮겼어요. 다시 만드는 방법: docs/item-db/README.md'
    ws['A2'].font = F_SUB
    header(ws, 4, ['시트', '내용', '개수'])
    sheets = [
        ('바탕 장비', '장비의 바탕 (분류 7종 × 30단계). 기본 능력치 배율과 기본 옵션', "=COUNTA('바탕 장비'!A:A)-1"),
        ('유니크', '정해진 옵션과 ★ 고유 옵션을 가진 전설 장비', "=COUNTA('유니크'!A:A)-1"),
        ('세트 장비', '4부위 세트 (2세트 · 4세트 효과)', "=COUNTA('세트 장비'!A:A)-1"),
        ('레이드 장비', '레이드 보스 10단계의 전용 장비 (능력치 ×1.35)', "=COUNTA('레이드 장비'!A:A)-1"),
        ('직업 무기', '전직할 때 받는 그 직업만의 무기', "=COUNTA('직업 무기'!A:A)-1"),
    ]
    r = 4
    for name, desc, f in sheets:
        r += 1
        ws.cell(row=r, column=1, value=name).font = F_BOLD
        ws.cell(row=r, column=2, value=desc).font = F_BASE
        c = ws.cell(row=r, column=3, value=f)
        c.font = F_BASE
        c.number_format = '#,##0'
    r += 1
    ws.cell(row=r, column=1, value='장비 합계').font = F_BOLD
    ws.cell(row=r, column=2, value='이름이 정해진 장비 종류 (일반 · 희귀 · 영웅은 바탕 + 무작위 옵션으로 더 다양하게 나와요)').font = F_SUB
    c = ws.cell(row=r, column=3, value=f'=SUM(C5:C{r - 1})')
    c.font = F_BOLD
    c.number_format = '#,##0'
    for cc in range(1, 4):
        ws.cell(row=r, column=cc).fill = FILL_SECTION
    extra = [
        ('접두·접미 옵션', '무작위 옵션 27묶음 × 8티어', "=COUNTA('접두·접미 옵션'!A:A)-1"),
        ('세트', '세트 40종의 효과', "=COUNTA('세트'!A:A)-1"),
        ('사냥터 드롭', '사냥터 10단계의 드롭 확률 · 등급 확률 · 보스 보상 (1주일 기대값 수식)', "=COUNTA('사냥터 드롭'!A7:A100)"),
        ('사냥터 몬스터', '단계마다 근거리 2 · 원거리 1 · 필드 보스 1', "=COUNTA('사냥터 몬스터'!A:A)-1"),
        ('등급·티어', '등급 확률 · 티어 최소 아이템 레벨 · 옵션 사전 · 유니크 테마', ''),
        ('아이템 레벨·티어 확률', '숨은 아이템 레벨 보너스(등급 · 얻은 곳) · 아이템 레벨별 티어 확률', ''),
    ]
    for name, desc, f in extra:
        r += 1
        ws.cell(row=r, column=1, value=name).font = F_BOLD
        ws.cell(row=r, column=2, value=desc).font = F_BASE
        if f:
            c = ws.cell(row=r, column=3, value=f)
            c.font = F_BASE
            c.number_format = '#,##0'
    r += 2
    ws.cell(row=r, column=1, value='옵션 체계 (패스 오브 엑자일 2 방식 참고)').font = Font(name=FONT, size=11, bold=True, color='2F3B52')
    notes = [
        '장비 = 바탕(기본 능력치 + 기본 옵션 1줄) + 등급에 따라 붙는 접두 · 접미 옵션. 등급의 힘은 바탕보다 옵션에서 나와요.',
        f'장비마다 숨은 아이템 레벨이 있어요: 떨어진 레벨 + 등급 보너스(희귀 +{d["ilvl"]["rarity"][1]["bonus"]} · 영웅 +{d["ilvl"]["rarity"][2]["bonus"]} · 전설 +{d["ilvl"]["rarity"][3]["bonus"]}) + 얻은 곳 보너스 + 흔들림({d["ilvl"]["jitter"][0]}~+{d["ilvl"]["jitter"][1]}), 최대 {d["ilvl"]["max"]}.',
        f'무작위 옵션은 27묶음 × 8티어 = {len(d["affixes"])}줄. 티어 1이 가장 강하고, 아이템 레벨이 그 티어의 최소 아이템 레벨 이상일 때만 붙어요 (T1 {d["tiers"][0]["req"]} · T2 {d["tiers"][1]["req"]} · … · T8 1).',
        '어떤 티어가 붙을지는 아이템 레벨로 정해져요: 막 열린 티어는 드물고(10~20%), 한 단계 아래가 가장 흔하고, 세 단계 넘게 아래 티어는 붙지 않아요 (등급·티어 시트의 확률 표).',
        '같은 묶음은 한 장비에 한 번만 붙어요. 바탕도 아이템 레벨 이하의 바탕 중 최근 4종에서 골라요.',
        '일반: 옵션 없음 · 희귀: 1~2개 · 영웅: 3~6개 · 전설: 유니크(정해진 옵션) 또는 세트 장비(25%).',
        '★ = 유니크 고유 옵션 (테마마다 다른 특수 옵션).',
        '"(레벨 비례)" 고정 수치는 장비 레벨이 오를수록 커져요. 표의 값은 그 장비 요구 레벨 기준.',
        f'레이드 장비는 능력치 ×{d["raidGearMult"]}, 전설 등급이면 옵션 4~6개.',
        f'천장: 영웅 {d["pity"]["epic"]}번 · 전설 {d["pity"]["legendary"]}번 동안 안 나오면 다음 드롭에서 보장.',
        f'사냥터: 1방컷 기준 1주일({d["killTarget"]:,}마리)을 잡으면 필드 보스가 나오고, 쓰러뜨리면 다음 단계(최대 10단계).',
    ]
    for t in notes:
        r += 1
        c = ws.cell(row=r, column=1, value='•')
        c.font = F_BASE
        c.alignment = Alignment(horizontal='right', vertical='top')
        c = ws.cell(row=r, column=2, value=t)
        c.font = F_BASE
        c.alignment = WRAP
        ws.merge_cells(start_row=r, start_column=2, end_row=r, end_column=3)
        ws.row_dimensions[r].height = 27 if len(t) > 60 else 15

    # ── 등급 · 티어 ─────────────────────────────
    ws = wb.create_sheet('등급·티어')
    ws.sheet_view.showGridLines = False
    ws['A1'] = '등급'
    ws['A1'].font = Font(name=FONT, size=12, bold=True, color='2F3B52')
    names = ['등급', '기본 드롭 가중치', '확률', '능력치 배율 (옵션 포함 평균)', '바탕 힘 배율', '판매가 (G)', '붙는 옵션']
    header(ws, 2, names, [12, 14, 10, 12, 12, 11, 60])
    for i, rr in enumerate(d['rarities']):
        r = 3 + i
        vals = [rr['label'], rr['weight'], f'=B{r}/SUM($B$3:$B${2 + len(d['rarities'])})', rr['statMult'], rr['baseMult'], rr['sell'], rr['affixes']]
        for j, v in enumerate(vals, start=1):
            c = ws.cell(row=r, column=j, value=v)
            c.font = F_BASE
            c.border = BORDER
            c.alignment = WRAP if j == 7 else TOP
        ws.cell(row=r, column=3).number_format = '0.0%'
        ws.cell(row=r, column=4).number_format = '0.0"×"'
        ws.cell(row=r, column=5).number_format = '0.0"×"'
        rarity_font(ws.cell(row=r, column=1))
    ws.cell(row=3, column=2).comment = Comment('퀘스트 · 상점 상자 등 기본 드롭 가중치 (constants.js RARITIES). 사냥터는 단계별 확률을 따로 써요 (사냥터 드롭 시트).', 'Calendar RPG')

    r0 = 5 + len(d['rarities'])
    ws.cell(row=r0 - 1, column=1, value='옵션 티어').font = Font(name=FONT, size=12, bold=True, color='2F3B52')
    header(ws, r0, ['티어', '최소 아이템 레벨', '고정 수치 기준 레벨', '그 레벨 아이템 힘'])
    for i, t in enumerate(d['tiers']):
        r = r0 + 1 + i
        for j, v in enumerate([f'T{t["tier"]}', t['req'], t['flatLv'], t['flatPower']], start=1):
            c = ws.cell(row=r, column=j, value=v)
            c.font = F_BASE
            c.border = BORDER
    ws.cell(row=r0, column=3).comment = Comment('공격력 · 방어력 · 체력 · 행운 · 원소 피해 같은 고정 수치 옵션 = 이 레벨의 아이템 힘(3 + 1.2 × 레벨) × 옵션 배율', 'Calendar RPG')

    r0 = r0 + len(d['tiers']) + 3
    ws.cell(row=r0 - 1, column=1, value='옵션 사전').font = Font(name=FONT, size=12, bold=True, color='2F3B52')
    header(ws, r0, ['열쇠', '옵션', '단위', '분류', '합계 상한', '비고'])
    for i, m in enumerate(d['mods']):
        r = r0 + 1 + i
        for j, v in enumerate([m['k'], m['label'], m['unit'], m['group'], m['cap'], m['local']], start=1):
            c = ws.cell(row=r, column=j, value=v)
            c.font = F_BASE
            c.border = BORDER

    r0 = r0 + len(d['mods']) + 3
    ws.cell(row=r0 - 1, column=1, value='유니크 테마').font = Font(name=FONT, size=12, bold=True, color='2F3B52')
    header(ws, r0, ['테마', '주로 붙는 옵션', '★ 고유 옵션'])
    for i, t in enumerate(d['themes']):
        r = r0 + 1 + i
        for j, v in enumerate([t['label'], t['keys'], t['special']], start=1):
            c = ws.cell(row=r, column=j, value=v)
            c.font = F_BASE
            c.border = BORDER
            c.alignment = WRAP if j == 2 else TOP
    ws.column_dimensions['B'].width = 30

    # ── 아이템 레벨 · 티어 확률 ─────────────────────────────
    ws = wb.create_sheet('아이템 레벨·티어 확률')
    ws.sheet_view.showGridLines = False
    for col, w in zip('ABCDEFGHIJ', [14, 9, 9, 9, 9, 9, 9, 9, 9, 11]):
        ws.column_dimensions[col].width = w
    ws['A1'] = '숨은 아이템 레벨'
    ws['A1'].font = Font(name=FONT, size=12, bold=True, color='2F3B52')
    ws['A2'] = f'아이템 레벨 = 떨어진 레벨 + 등급 보너스 + 얻은 곳 보너스 + 흔들림({d["ilvl"]["jitter"][0]}~+{d["ilvl"]["jitter"][1]}), 1~{d["ilvl"]["max"]}. 화면에는 보이지 않아요 (관리자 편집기에서만).'
    ws['A2'].font = F_SUB
    r0 = 4
    header(ws, r0, ['등급', '보너스', '', '얻은 곳', '', '보너스'])
    rows_r = d['ilvl']['rarity']
    rows_s = d['ilvl']['source']
    for i in range(max(len(rows_r), len(rows_s))):
        r = r0 + 1 + i
        if i < len(rows_r):
            c = ws.cell(row=r, column=1, value=rows_r[i]['label'])
            c.font = F_BASE
            c.border = BORDER
            rarity_font(c)
            c = ws.cell(row=r, column=2, value=rows_r[i]['bonus'])
            c.font = F_BASE
            c.border = BORDER
            c.number_format = '+0;-0;0'
        if i < len(rows_s):
            c = ws.cell(row=r, column=4, value=rows_s[i]['label'])
            c.font = F_BASE
            c.border = BORDER
            ws.merge_cells(start_row=r, start_column=4, end_row=r, end_column=5)
            c = ws.cell(row=r, column=6, value=rows_s[i]['bonus'])
            c.font = F_BASE
            c.border = BORDER
            c.number_format = '+0;-0;0'

    r0 = r0 + max(len(rows_r), len(rows_s)) + 3
    ws.cell(row=r0 - 1, column=1, value='아이템 레벨별 티어 확률 (옵션 한 줄마다)').font = Font(name=FONT, size=12, bold=True, color='2F3B52')
    header(ws, r0, ['아이템 레벨'] + [f'T{i}' for i in range(1, 9)] + ['평균 티어'])
    for i, row in enumerate(d['tierOdds']):
        r = r0 + 1 + i
        c = ws.cell(row=r, column=1, value=row['ilvl'])
        c.font = F_BOLD
        c.border = BORDER
        c.alignment = CENTER
        for j, pr in enumerate(row['odds'], start=2):
            c = ws.cell(row=r, column=j, value=pr)
            c.font = F_BASE
            c.border = BORDER
            c.alignment = CENTER
            c.number_format = '0%;-0%;"·"'
        c = ws.cell(row=r, column=10, value='=' + '+'.join(f'{col}{r}*{t}' for t, col in enumerate('BCDEFGHI', start=1)))
        c.font = F_BASE
        c.border = BORDER
        c.alignment = CENTER
        c.number_format = '"T"0.0'
    ws.cell(row=r0, column=1).comment = Comment('막 열린 티어는 드물고, 한 단계 아래가 가장 흔하고, 세 단계 넘게 아래 티어는 붙지 않아요 (item-db.js tierOdds)', 'Calendar RPG')
    ws.freeze_panes = ws.cell(row=r0 + 1, column=2)

    # ── 바탕 장비 ─────────────────────────────
    ws = wb.create_sheet('바탕 장비')
    rows = [[b['id'], b['cat'], b['slot'], b['name'], b['arch'], b['grade'], b['req'], b['implicit'], b['atk'], b['def'], b['hp'], b['luck'], b['mat']] for b in d['bases']]
    table(ws, ['ID', '분류', '부위', '이름', '계열', '단계', '요구 레벨', '기본 옵션', '공격 배율', '방어 배율', '체력 배율', '행운 배율', '재질 배율'],
          [12, 8, 8, 18, 12, 7, 9, 22, 10, 10, 10, 10, 10], rows, center_cols=(2, 3, 6, 7),
          fmt={9: '0.00', 10: '0.00', 11: '0.00', 12: '0.00', 13: '0.00'})
    ws['I1'].comment = Comment('능력치 배율: 같은 레벨 · 등급에서 이 바탕이 받는 공격 · 방어 · 체력 · 행운의 비율 (1 = 보통)', 'Calendar RPG')
    ws['M1'].comment = Comment('재질 배율: 높은 단계 바탕일수록 커지는 전체 힘 배율', 'Calendar RPG')

    # ── 접두 · 접미 옵션 ─────────────────────────────
    ws = wb.create_sheet('접두·접미 옵션')
    n = len(d['affixes'])
    rows = []
    for i, a in enumerate(d['affixes']):
        r = i + 2
        rows.append([a['id'], a['fam'], a['kind'], a['stat'], a['name'], a['tier'], a['req'], a['lo'], a['hi'], a['unit'] or '고정', a['text'], a['cats']])
    table(ws, ['ID', '묶음', '종류', '능력치', '옵션 이름', '티어', '최소 아이템 레벨', '최소', '최대', '단위', '표시', '붙는 장비'],
          [10, 9, 6, 22, 12, 6, 10, 8, 8, 6, 30, 30], rows, center_cols=(3, 6, 7, 10))
    ws['G1'].comment = Comment('아이템 레벨이 이 값 이상이어야 붙어요. 어떤 티어가 뽑힐지는 등급·티어 시트의 "아이템 레벨별 티어 확률"', 'Calendar RPG')

    # ── 유니크 ─────────────────────────────
    ws = wb.create_sheet('유니크')
    rows = [[u['id'], u['name'], u['cat'], u['slot'], u['base'], u['lv'], u['theme'], *pad(u['mods'], 5), u['flavor']] for u in d['uniques']]
    table(ws, ['ID', '이름', '분류', '부위', '바탕', '요구 레벨', '테마', '옵션 1', '옵션 2', '옵션 3', '옵션 4', '옵션 5', '설명'],
          [8, 20, 7, 7, 16, 9, 8, 28, 28, 28, 28, 28, 44], rows, center_cols=(3, 4, 6, 7), wrap_cols=(13,))

    # ── 전설 무기 고유 스킬 ─────────────────────────────
    ws = wb.create_sheet('전설 무기 스킬')
    rows = [[k['id'], k['weapon'], k['kind'], k['cat'], k['lv'], k['theme'], k['name'], k['move'], k['desc'], k['mult'], k['cd'], k['effect'], k['scale'], k['vol']]
            for k in sorted(d['legendSkills'], key=lambda k: (k['cat'], k['lv']))]
    table(ws, ['ID', '전설 무기', '구분', '무기', '레벨', '테마', '고유 스킬', '동작', '움직임', '피해 (공격력 대비)', '재사용(초)', '마지막 타격 효과', '이펙트 크기(배)', '이펙트 단계'],
          [10, 20, 8, 8, 7, 9, 24, 14, 70, 12, 10, 22, 11, 10], rows, center_cols=(3, 4, 5, 6, 11, 14), wrap_cols=(9,), fmt={10: '0%', 13: '0.00'})

    # ── 세트 ─────────────────────────────
    ws = wb.create_sheet('세트')
    rows = [[s['id'], s['name'], s['cls'], s['weapon'], s['theme'], s['lv'], s['bonus2'], s['bonus4'], s['pieces']] for s in d['sets']]
    table(ws, ['ID', '세트', '직업 계열', '무기', '테마', '요구 레벨', '2세트 효과', '4세트 효과', '구성'],
          [6, 16, 9, 7, 8, 9, 24, 34, 60], rows, center_cols=(3, 4, 5, 6), wrap_cols=(8, 9))

    ws = wb.create_sheet('세트 장비')
    rows = [[p['id'], p['set'], p['slot'], p['cat'], p['name'], p['base'], p['lv'], *pad(p['mods'], 3)] for p in d['setPieces']]
    table(ws, ['ID', '세트', '부위', '분류', '이름', '바탕', '요구 레벨', '옵션 1', '옵션 2', '옵션 3'],
          [12, 16, 7, 7, 22, 16, 9, 30, 30, 30], rows, center_cols=(3, 4, 7))

    # ── 레이드 장비 ─────────────────────────────
    ws = wb.create_sheet('레이드 장비')
    bonus = {s['tier']: s for s in d['raidSets']}
    rows = [[p['id'], p['tier'], p['set'], p['boss'], p['slot'], p['cat'], p['name'], p['lv'], bonus[p['tier']]['bonus2'], bonus[p['tier']]['bonus4']] for p in d['raidPieces']]
    table(ws, ['ID', '레이드 단계', '세트', '보스', '부위', '분류', '이름', '레벨', '2세트 효과', '4세트 효과'],
          [10, 10, 10, 20, 7, 7, 18, 7, 22, 32], rows, center_cols=(2, 5, 6, 8))
    ws['H1'].comment = Comment('레이드 장비는 그 레이드 단계 레벨로 나오고, 옵션은 등급대로 무작위 (전설이면 4~6개). 능력치 ×1.35', 'Calendar RPG')

    # ── 직업 무기 ─────────────────────────────
    ws = wb.create_sheet('직업 무기')
    rows = [[w['id'], w['job'], w['path'], w['tier'], w['cat'], w['name'], w['lv'], w['rarity'], *pad(w['mods'], 3)] for w in d['jobWeapons']]
    last = table(ws, ['ID', '직업', '전직 경로', '차수', '분류', '이름', '레벨', '등급', '옵션 1', '옵션 2', '옵션 3'],
                 [16, 12, 30, 6, 7, 20, 7, 7, 24, 24, 24], rows, center_cols=(4, 5, 7, 8))
    for r in range(2, last + 1):
        rarity_font(ws.cell(row=r, column=8))

    # ── 사냥터 드롭 ─────────────────────────────
    ws = wb.create_sheet('사냥터 드롭')
    ws.sheet_view.showGridLines = False
    ws['A1'] = '사냥터 10단계 드롭표'
    ws['A1'].font = Font(name=FONT, size=12, bold=True, color='2F3B52')
    ws['A2'] = '노란 칸(파란 글자)은 바꿀 수 있는 가정이에요. 1주일 기대값은 수식으로 계산돼요.'
    ws['A2'].font = F_SUB
    # 가정: 라벨은 A:C 를 합친 칸, 값은 D 칸
    ws['A3'] = '평균 처치 간격 (초)'
    ws['A3'].font = F_BOLD
    ws.merge_cells('A3:C3')
    ws['D3'] = d['oneShotSec']
    ws['D3'].font = F_INPUT
    ws['D3'].fill = FILL_INPUT
    ws['D3'].comment = Comment('1방컷 기준: 몬스터가 나오는 평균 간격 (게임 설정 BATTLE.spawnRates.normal 의 가운데 값)', 'Calendar RPG')
    ws['A4'] = '1주일 처치 수 (보스 조건)'
    ws['A4'].font = F_BOLD
    ws.merge_cells('A4:C4')
    ws['D4'] = '=ROUND(7*24*3600/D3,0)'
    ws['D4'].font = F_BOLD
    ws['D4'].number_format = '#,##0'
    ws['E4'] = f'게임 값: {d["killTarget"]:,}마리'
    ws['E4'].font = F_SUB
    names = ['단계', '사냥터', '몬스터 Lv', '장비 Lv', '드롭 확률 (마리당)', '일반', '고급', '희귀', '영웅', '전설',
             '1주 기대 장비 수', '그중 전설 기대 수', '100마리당 EXP', '1주 처치 EXP', '동전 1닢 (G)', '하루 동전 한도 (G)',
             '보스', '보스 장비 Lv', '보스 영웅', '보스 전설', '보스 EXP', '보스 골드 (G)']
    hr = 6
    header(ws, hr, names, [6, 12, 9, 8, 11, 8, 8, 8, 8, 8, 11, 11, 10, 11, 10, 11, 18, 10, 9, 9, 9, 11])
    for i, st in enumerate(d['stages']):
        r = hr + 1 + i
        w = st['weights']
        bw = st['bossWeights']
        vals = [st['n'], st['name'], st['level'], st['itemLevel'], st['dropChance'],
                w.get('common', 0) / 100, w.get('uncommon', 0) / 100, w.get('rare', 0) / 100, w.get('epic', 0) / 100, w.get('legendary', 0) / 100,
                f'=$D$4*E{r}', f'=K{r}*J{r}', st['xpPer100'], f'=$D$4/100*M{r}', st['coin'], st['coinCap'],
                st['boss'], st['bossItemLevel'], bw.get('epic', 0) / 100, bw.get('legendary', 0) / 100, st['bossXp'], st['bossGold']]
        for j, v in enumerate(vals, start=1):
            c = ws.cell(row=r, column=j, value=v)
            c.font = F_BASE
            c.border = BORDER
            c.alignment = CENTER if j not in (2, 17) else TOP
        ws.cell(row=r, column=5).number_format = '0.00%'
        for j in (6, 7, 8, 9, 10, 19, 20):
            ws.cell(row=r, column=j).number_format = '0.00%'
        ws.cell(row=r, column=11).number_format = '#,##0.0'
        ws.cell(row=r, column=12).number_format = '0.00'
        ws.cell(row=r, column=14).number_format = '#,##0'
        for j in (16, 21, 22):
            ws.cell(row=r, column=j).number_format = '#,##0'
    for j, nm in ((6, '일반'), (7, '고급'), (8, '희귀'), (9, '영웅'), (10, '전설'), (19, '영웅'), (20, '전설')):
        ws.cell(row=hr, column=j).font = Font(name=FONT, size=10, bold=True, color={'일반': 'D7DBE2', '고급': 'A9E5B8', '희귀': '9CC9FF', '영웅': 'D9B3FF', '전설': 'FFD27A'}[nm])
    ws.freeze_panes = ws.cell(row=hr + 1, column=3)
    ws.cell(row=hr, column=11).comment = Comment('1주일 처치 수 × 마리당 드롭 확률 (한 번에 3개까지만 나오는 제한은 빼고 계산)', 'Calendar RPG')
    ws.cell(row=hr, column=13).comment = Comment('왕관 쓴 왕 몬스터는 경험치 10마리 몫', 'Calendar RPG')

    # ── 사냥터 몬스터 ─────────────────────────────
    ws = wb.create_sheet('사냥터 몬스터')
    rows = [[m['stage'], m['stageName'], m['kind'], m['name'], m['arch'], m['hp'], m['atk'], m['def'], m['speed'], m['range'], m['shotCd'], m['proj'], m['skill'], m['skillDesc']] for m in d['monsters']]
    last = table(ws, ['단계', '사냥터', '구분', '이름', '체형', '체력', '공격', '방어', '이동 속도', '사거리', '공격 간격 (초)', '투사체', '보스 스킬', '스킬 설명'],
                 [6, 12, 9, 16, 9, 9, 8, 7, 9, 8, 10, 10, 28, 56], rows, center_cols=(1, 3, 5, 9, 10, 11, 12), wrap_cols=(13, 14),
                 fmt={6: '#,##0', 7: '#,##0.0', 8: '#,##0.0'})
    for r in range(2, last + 1):
        if ws.cell(row=r, column=3).value == '필드 보스':
            for j in range(1, 15):
                ws.cell(row=r, column=j).fill = PatternFill('solid', fgColor='FCEDEE')
            ws.cell(row=r, column=4).font = F_BOLD

    # 인쇄: 가로 방향, 폭은 한 장에 맞춤 (길이는 여러 장)
    for sh in wb.worksheets:
        sh.page_setup.orientation = 'landscape'
        sh.page_setup.paperSize = sh.PAPERSIZE_A4
        sh.sheet_properties.pageSetUpPr.fitToPage = True
        sh.page_setup.fitToWidth = 1
        sh.page_setup.fitToHeight = 0
        if sh.title not in ('개요', '등급·티어', '사냥터 드롭'):
            sh.print_title_rows = '1:1'
    wb.save(out)
    print('saved', out)


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
