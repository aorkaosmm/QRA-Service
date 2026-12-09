-- CalendaRPG 길드 주간 광고 상자: 길드원이 이번 주(월~일, 서울 시간)에 본 광고를 모두 더해
-- 30 · 100 · 250번에 닿으면 상자 3단계가 열린다. 받으려면 나도 이번 주에 3번 이상 봤어야 한다.
-- 여러 번 실행해도 괜찮다. Supabase › SQL Editor 에 통째로 붙여 넣고 Run.

/* ── 하루에 셀 수 있는 광고 (한 사람 하루 최대 15번) ─────────────── */
create table if not exists public.guild_ad_days (
  user_id  uuid not null references auth.users (id) on delete cascade,
  day      date not null,
  n        int  not null default 0 check (n between 0 and 15),
  primary key (user_id, day)
);
alter table public.guild_ad_days enable row level security;  -- 읽기 정책 없음: 함수로만

/* ── 길드 · 주 · 사람별 광고 수 ─────────────── */
create table if not exists public.guild_ad_week (
  guild_id uuid not null references public.guilds (id) on delete cascade,
  week     date not null,
  user_id  uuid not null references auth.users (id) on delete cascade,
  n        int  not null default 0 check (n >= 0),
  primary key (guild_id, week, user_id)
);
alter table public.guild_ad_week enable row level security;
drop policy if exists "guild_ad_week: 내 길드" on public.guild_ad_week;
create policy "guild_ad_week: 내 길드" on public.guild_ad_week for select to authenticated
  using (guild_id = public.my_guild());

/* ── 받은 상자 (주 · 단계마다 한 번) ─────────────── */
create table if not exists public.guild_ad_claims (
  guild_id uuid not null references public.guilds (id) on delete cascade,
  week     date not null,
  user_id  uuid not null references auth.users (id) on delete cascade,
  tier     int  not null check (tier between 1 and 3),
  created_at timestamptz not null default now(),
  primary key (guild_id, week, user_id, tier)
);
alter table public.guild_ad_claims enable row level security;
drop policy if exists "guild_ad_claims: 내 것" on public.guild_ad_claims;
create policy "guild_ad_claims: 내 것" on public.guild_ad_claims for select to authenticated
  using (user_id = (select auth.uid()));

/* ── 도우미: 서울 기준 오늘 · 이번 주 월요일 ─────────────── */
create or replace function public._seoul_day() returns date
language sql stable set search_path = '' as $$
  select (now() at time zone 'Asia/Seoul')::date
$$;
create or replace function public._seoul_week() returns date
language sql stable set search_path = '' as $$
  select date_trunc('week', (now() at time zone 'Asia/Seoul'))::date
$$;

/* ── 단계 기준 (클라이언트 constants.js GUILD_AD_TIERS 와 같아야 한다) ─────────────── */
create or replace function public._guild_ad_need(p_tier int) returns int
language sql immutable set search_path = '' as $$
  select case p_tier when 1 then 30 when 2 then 100 when 3 then 250 else null end
$$;

/* ── 이번 주 상태 ─────────────── */
create or replace function public.guild_ad_status() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := auth.uid(); g uuid; wk date := public._seoul_week();
begin
  if me is null then raise exception 'not signed in'; end if;
  select guild_id into g from public.players where id = me;
  if g is null then return null; end if;
  return jsonb_build_object(
    'week', wk,
    'total', coalesce((select sum(n) from public.guild_ad_week where guild_id = g and week = wk), 0),
    'mine', coalesce((select n from public.guild_ad_week where guild_id = g and week = wk and user_id = me), 0),
    'claimed', coalesce((select jsonb_agg(tier order by tier) from public.guild_ad_claims where guild_id = g and week = wk and user_id = me), '[]'::jsonb),
    'top', coalesce((select jsonb_agg(jsonb_build_object('id', user_id, 'n', n) order by n desc)
                       from (select user_id, n from public.guild_ad_week where guild_id = g and week = wk order by n desc limit 30) t), '[]'::jsonb)
  );
end $$;

/* ── 광고 한 번 봤다: 길드 주간 합계 +1 (하루 15번까지만 센다) ─────────────── */
create or replace function public.guild_ad_add() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); g uuid; d date := public._seoul_day(); wk date := public._seoul_week(); cur int;
begin
  if me is null then raise exception 'not signed in'; end if;
  select guild_id into g from public.players where id = me;
  if g is null then return null; end if;
  insert into public.guild_ad_days (user_id, day, n) values (me, d, 0) on conflict do nothing;
  select n into cur from public.guild_ad_days where user_id = me and day = d for update;
  if cur >= 15 then return public.guild_ad_status(); end if;
  update public.guild_ad_days set n = n + 1 where user_id = me and day = d;
  insert into public.guild_ad_week (guild_id, week, user_id, n) values (g, wk, me, 1)
  on conflict (guild_id, week, user_id) do update set n = public.guild_ad_week.n + 1;
  delete from public.guild_ad_days where day < d - 14;
  return public.guild_ad_status();
end $$;

/* ── 상자 받기: 길드 합계가 단계에 닿았고, 나도 이번 주 3번 이상 봤고, 아직 안 받았을 때 ─────────────── */
create or replace function public.guild_ad_claim(p_tier int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); g uuid; wk date := public._seoul_week(); total int; mine int; need int := public._guild_ad_need(p_tier);
begin
  if me is null then raise exception 'not signed in'; end if;
  if need is null then raise exception 'bad tier'; end if;
  select guild_id into g from public.players where id = me;
  if g is null then raise exception 'no guild'; end if;
  select coalesce(sum(n), 0) into total from public.guild_ad_week where guild_id = g and week = wk;
  select coalesce(max(n), 0) into mine from public.guild_ad_week where guild_id = g and week = wk and user_id = me;
  if total < need then raise exception 'not yet'; end if;
  if mine < 3 then raise exception 'watch more'; end if;
  insert into public.guild_ad_claims (guild_id, week, user_id, tier) values (g, wk, me, p_tier);
  return jsonb_build_object('tier', p_tier, 'week', wk);
exception when unique_violation then
  raise exception 'already claimed';
end $$;

/* ── 실행 권한: 로그인한 사람만 ─────────────── */
do $$
declare f text;
begin
  foreach f in array array['guild_ad_status()', 'guild_ad_add()', 'guild_ad_claim(int)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  foreach f in array array['_seoul_day()', '_seoul_week()', '_guild_ad_need(int)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
end $$;
