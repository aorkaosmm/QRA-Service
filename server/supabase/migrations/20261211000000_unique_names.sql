-- 용사 이름은 서버 전체에서 하나뿐 (대소문자 · 앞뒤 공백 무시).
-- 기본 이름 '용사'는 "아직 이름을 정하지 않음" 상태라 여러 계정이 함께 가질 수 있고, 이름 정하기에서는 고를 수 없다.
-- 이름은 claim_hero_name 으로만 바꾼다 (표를 직접 고치는 길은 막는다). 랭킹 · 채팅 · 길드에 보이는 이름(players.name)도 여기서 맞춘다.

-- 1) 이미 겹친 이름 정리: 같은 이름의 두 번째 계정부터 '이름(앞 7자)#xxxx' (계정 번호 앞 4자리, 12자 안)
with d as (
  select id, row_number() over (partition by lower(trim(hero_name)) order by created_at, id) as rn
    from public.profiles
   where hero_name <> '용사'
)
update public.profiles p
   set hero_name = left(trim(p.hero_name), 7) || '#' || substr(replace(p.id::text, '-', ''), 1, 4), updated_at = now()
  from d
 where d.id = p.id and d.rn > 1;

create unique index if not exists profiles_hero_name_uq on public.profiles (lower(trim(hero_name))) where hero_name <> '용사';

-- 2) 표를 직접 고쳐 이름을 바꾸는 길은 막는다 (언어 · 시각은 그대로)
revoke update (hero_name) on public.profiles from authenticated;

-- 3) 이름 정하기: { ok } 또는 { ok: false, reason: 'length' | 'reserved' | 'taken' }
create or replace function public.claim_hero_name(p_name text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); nm text := trim(coalesce(p_name, ''));
begin
  if me is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if char_length(nm) < 2 or char_length(nm) > 12 then return jsonb_build_object('ok', false, 'reason', 'length'); end if;
  if nm = '용사' then return jsonb_build_object('ok', false, 'reason', 'reserved'); end if;
  if exists (select 1 from public.profiles where lower(trim(hero_name)) = lower(nm) and id <> me and hero_name <> '용사') then
    return jsonb_build_object('ok', false, 'reason', 'taken');
  end if;
  begin
    update public.profiles set hero_name = nm, updated_at = now() where id = me;
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'reason', 'taken');
  end;
  update public.players set name = nm, updated_at = now() where id = me;
  return jsonb_build_object('ok', true, 'name', nm);
end $$;
revoke all on function public.claim_hero_name(text) from public, anon;
grant execute on function public.claim_hero_name(text) to authenticated;

-- 4) 이름이 비었나 미리 보기 (입력하는 동안)
create or replace function public.hero_name_available(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select char_length(trim(coalesce(p_name, ''))) between 2 and 12
     and trim(p_name) <> '용사'
     and not exists (select 1 from public.profiles
                      where lower(trim(hero_name)) = lower(trim(p_name)) and id <> auth.uid() and hero_name <> '용사')
$$;
revoke all on function public.hero_name_available(text) from public, anon;
grant execute on function public.hero_name_available(text) to authenticated;

-- 5) 용사 카드(랭킹 · 채팅 · 길드)의 이름은 기기가 보낸 값이 아니라 프로필 이름을 쓴다
create or replace function public.player_upsert(p_name text, p_level int, p_cp bigint, p_job text, p_path text[], p_gear jsonb)
returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); nm text;
begin
  if me is null then raise exception 'not signed in'; end if;
  select hero_name into nm from public.profiles where id = me;
  insert into public.players (id, name, level, cp, job, job_path, gear, updated_at, seen_at)
  values (me, left(coalesce(nullif(trim(nm), ''), '용사'), 24), greatest(1, least(999, coalesce(p_level, 1))),
          greatest(0, coalesce(p_cp, 0)), left(p_job, 40), coalesce(p_path[1:3], '{}'),
          case when pg_column_size(coalesce(p_gear, '{}'::jsonb)) <= 4000 then coalesce(p_gear, '{}'::jsonb) else '{}'::jsonb end,
          now(), now())
  on conflict (id) do update set
    name = excluded.name, level = excluded.level, cp = excluded.cp, job = excluded.job,
    job_path = excluded.job_path, gear = excluded.gear, updated_at = now(), seen_at = now();
end $$;
