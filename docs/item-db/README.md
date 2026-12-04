# 아이템 DB 엑셀

`docs/CalendarRPG_아이템DB.xlsx` 는 게임 코드(`desktop/src/core`)의 표를 그대로 옮긴 자료예요.
장비 · 옵션 · 사냥터 표를 바꾼 뒤에는 아래 두 줄로 다시 만들어요.

```bash
node docs/item-db/export-db.mjs /tmp/calendar-rpg-db.json
python3 docs/item-db/make_xlsx.py /tmp/calendar-rpg-db.json docs/CalendarRPG_아이템DB.xlsx
```

- `export-db.mjs`: 장비 바탕 · 접두/접미 옵션 · 유니크 · 세트 · 레이드 장비 · 직업 무기 · 사냥터 단계/몬스터를 JSON 으로
- `make_xlsx.py`: 그 JSON 으로 엑셀 (openpyxl). 개수 · 확률 · 1주일 기대값은 엑셀 수식이라 표 값을 고치면 같이 바뀌어요

| 시트 | 내용 |
| --- | --- |
| 개요 | 시트별 개수(수식), 옵션 체계 설명 |
| 등급·티어 | 등급 확률 · 티어 요구 레벨 · 옵션 사전 · 유니크 테마 |
| 바탕 장비 | 210종 (분류 7 × 30단계) |
| 접두·접미 옵션 | 27묶음 × 8티어 = 216줄 |
| 유니크 | 1,050종 |
| 세트 / 세트 장비 | 40세트 / 160부위 |
| 레이드 장비 | 10단계 × 7부위 = 70종 |
| 직업 무기 | 84종 |
| 사냥터 드롭 | 10단계 드롭 확률 · 등급 확률 · 보스 보상, 1주일 기대 장비 수 |
| 사냥터 몬스터 | 단계마다 근거리 2 · 원거리 1 · 필드 보스 1 |
