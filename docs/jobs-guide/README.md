# 직업 · 스킬 도감

`docs/CalendarRPG_직업도감.html` 은 브라우저로 바로 여는 한 장짜리 도감이에요.
4계열 84직업의 기본 공격 사거리, 자동 시전 스킬(84개 모두 다른 메커니즘), 패시브, 필살기, 능력치 보너스, 전직 모습(2차 망토 · 등 문양, 3차 발밑 오라)을 보여 주고,
고른 직업이 도트 필드에서 슬라임에게 스킬을 쓰는 모습을 **게임 필드와 같은 코드**(`desktop/src/renderer/battle/skillfx.js` · 스킬 그림 · 용사 그림)로 그려요.

직업 · 스킬 표(`desktop/src/core/jobs.js`, `skills.js`)나 스프라이트를 바꾼 뒤에는 다시 만들어요.

```bash
node docs/jobs-guide/build.mjs docs/CalendarRPG_직업도감.html
```

- `page.src.html`: 화면 틀 (스타일 · 직업 나무 · 카드 · 이름표)
- `field.js`: 도감 필드 — 게임의 스킬 코드 · 스킬 그림 · 용사 그림을 그대로 불러 슬라임 세 마리와 싸우는 작은 세계
- `build.mjs`: 게임 코드에서 직업 · 스킬 데이터를 뽑아 `/*DATA*/` 자리에, `field.js`를 esbuild로 묶어 `/*FIELD*/` 자리에 넣어요 (esbuild는 `mobile-app/`의 개발 도구를 빌려 쓰니 `mobile-app`에서 `npm install`을 먼저)
- 주소 끝에 `#직업id`(예: `#destroyer`)를 붙이면 그 직업을 고른 채로 열려요
