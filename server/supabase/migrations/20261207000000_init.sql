-- CalendaRPG 서버 1단계: 계정 프로필 + 게임 저장 데이터 (계정마다 하나)
-- 게임 계산은 기기에서 하고(로컬 우선), 서버에는 저장 데이터 전체(JSON)를 올린다.
-- 모든 표는 RLS 로 "자기 계정 줄만" 읽고 쓸 수 있다.

-- ── 프로필 ─────────────────────────────────────
create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  hero_name   text not null default '용사' check (char_length(hero_name) between 1 and 24),
  lang        text not null default 'ko' check (lang in ('ko', 'en')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
alter table public.profiles enable row level security;

create policy "profiles: 내 것만 읽기" on public.profiles
  for select to authenticated using (id = (select auth.uid()));
create policy "profiles: 내 것만 고치기" on public.profiles
  for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- 가입(게스트 포함)하면 프로필 줄을 자동으로 만든다
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id) values (new.id) on conflict do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ── 저장 데이터 ─────────────────────────────────
create table public.saves (
  user_id            uuid primary key references auth.users (id) on delete cascade,
  data               jsonb not null,
  version            bigint not null default 1,          -- 올릴 때마다 1씩 (동시 수정 감지)
  device_id          text check (char_length(device_id) <= 64),
  client_updated_at  timestamptz,
  updated_at         timestamptz not null default now(),
  constraint saves_size check (pg_column_size(data) <= 2000000)  -- 2MB 넘는 저장은 거절
);
alter table public.saves enable row level security;

create policy "saves: 내 것만 읽기" on public.saves
  for select to authenticated using (user_id = (select auth.uid()));
-- 쓰기는 아래 push_save 함수로만 (버전 확인을 거치게)

-- 저장 올리기: 내가 마지막으로 받은 버전(base_version)과 서버 버전이 같을 때만 덮어쓴다.
-- 다르면(다른 기기가 먼저 올림) 덮어쓰지 않고 conflict 와 서버 쪽 정보를 돌려준다.
-- base_version = 0 : "서버에 아직 없다고 알고 있음"
create function public.push_save(p_data jsonb, p_base_version bigint, p_device text default null,
                                 p_client_updated_at timestamptz default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  cur public.saves%rowtype;
begin
  if uid is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' then raise exception 'bad save' using errcode = '22023'; end if;
  select * into cur from public.saves where user_id = uid for update;
  if not found then
    if p_base_version <> 0 then
      -- 서버 저장이 지워졌는데 기기는 있다고 알고 있음 → 그래도 새로 만든다
      null;
    end if;
    insert into public.saves (user_id, data, version, device_id, client_updated_at)
      values (uid, p_data, 1, p_device, p_client_updated_at);
    return jsonb_build_object('ok', true, 'version', 1);
  end if;
  if cur.version <> p_base_version then
    return jsonb_build_object('ok', false, 'conflict', true, 'version', cur.version,
                              'device_id', cur.device_id, 'updated_at', cur.updated_at);
  end if;
  update public.saves
     set data = p_data, version = cur.version + 1, device_id = p_device,
         client_updated_at = p_client_updated_at, updated_at = now()
   where user_id = uid;
  return jsonb_build_object('ok', true, 'version', cur.version + 1);
end $$;
revoke all on function public.push_save(jsonb, bigint, text, timestamptz) from public, anon;
grant execute on function public.push_save(jsonb, bigint, text, timestamptz) to authenticated;

-- ── 계정 삭제 (스토어 규정: 앱 안에서 계정을 지울 수 있어야 함) ──
-- auth.users 줄을 지우면 프로필 · 저장이 함께 지워진다 (on delete cascade)
create function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '28000'; end if;
  delete from auth.users where id = auth.uid();
end $$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- 표 권한은 직접 준다 (대시보드의 "새 표에 API 권한 자동 부여"를 끈 프로젝트에서도 동작하도록). 행 단위 제한은 위 RLS 정책이 맡는다
grant usage on schema public to anon, authenticated;
grant select, update (hero_name, lang, updated_at) on public.profiles to authenticated;
grant select on public.saves to authenticated;
