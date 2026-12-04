# 직업 · 스킬 도감

`docs/CalendarRPG_직업도감.html` 은 브라우저로 바로 여는 한 장짜리 도감이에요.
4계열 84직업의 기본 공격 사거리, 자동 시전 스킬, 패시브, 필살기, 능력치 보너스를 보여 주고,
고른 직업이 게임과 같은 도트 필드에서 슬라임에게 스킬을 쓰는 모습을 그려요.

직업 · 스킬 표(`desktop/src/core/jobs.js`, `skills.js`)나 스프라이트를 바꾼 뒤에는 다시 만들어요.

```bash
node docs/jobs-guide/build.mjs docs/CalendarRPG_직업도감.html
```

- `page.src.html`: 화면 틀 (스타일 · 필드 그리기 · 직업 나무 · 카드)
- `build.mjs`: 게임 코드에서 직업 · 스킬 데이터와 용사/몬스터 스프라이트(PNG)를 뽑아 `/*DATA*/` 자리에 넣어요
- 주소 끝에 `#직업id`(예: `#destroyer`)를 붙이면 그 직업을 고른 채로 열려요
