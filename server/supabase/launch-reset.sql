-- CalendaRPG 정식 출시 초기화 (출시하는 날 한 번만). 되돌릴 수 없다.
-- Supabase › SQL Editor 에 통째로 붙여 넣고 Run.
-- 지우는 것: 경매장 매물 · 정산, 길드 주간 광고 기록. 처음으로: 랭킹의 레벨 · 전투력 · 직업 · 장비 모습.
-- 남는 것: 계정, 저장(일정 포함), 이름, 길드, 파티, 친구, 공용 일정, 채팅.
-- 저장 속 게임 진행은 앱 새 버전이 불러올 때 스스로 초기화한다 (engine.js launchReset).
begin;
delete from public.market_listings;
delete from public.guild_ad_claims;
delete from public.guild_ad_week;
delete from public.guild_ad_days;
update public.players set level = 1, cp = 0, job = null, job_path = '{}', gear = '{}'::jsonb;
commit;
select (select count(*) from public.market_listings) as "남은 매물",
       (select count(*) from public.players) as "용사 수",
       (select max(level) from public.players) as "최고 레벨";
