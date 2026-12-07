-- CalendaRPG 라이브 서버: 용사 카드(랭킹 · 찾기) · 길드 · 파티 · 친구 · 공용 스케쥴 · 채팅(실시간)
-- 여러 번 실행해도 괜찮다 (if not exists / or replace). Supabase › SQL Editor 에 통째로 붙여 넣고 Run.
-- 쓰기는 모두 SECURITY DEFINER 함수로만 (검사 · 개수 제한을 서버에서), 읽기는 RLS 로 필요한 것만.

/* ── 용사 카드: 다른 용사에게 보이는 내 정보 ─────────────── */
create table if not exists public.players (
  id          uuid primary key references auth.users (id) on delete cascade,
  name        text not null default '용사' check (char_length(name) between 1 and 24),
  level       int not null default 1 check (level between 1 and 999),
  cp          bigint not null default 0 check (cp >= 0),
  job         text,
  job_path    text[] not null default '{}',
  gear        jsonb not null default '{}'::jsonb check (pg_column_size(gear) <= 4000),
  guild_id    uuid,
  party_id    uuid,
  updated_at  timestamptz not null default now(),
  seen_at     timestamptz not null default now()
);
create index if not exists players_cp_idx on public.players (cp desc);
create index if not exists players_guild_idx on public.players (guild_id);
create index if not exists players_party_idx on public.players (party_id);
create index if not exists players_seen_idx on public.players (seen_at desc);
alter table public.players enable row level security;
drop policy if exists "players: 모두 읽기" on public.players;
create policy "players: 모두 읽기" on public.players for select to authenticated using (true);

/* ── 길드 ─────────────── */
create table if not exists public.guilds (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 2 and 16),
  color       text not null default '#ffd447' check (color ~ '^#[0-9a-fA-F]{6}$'),
  notice      text not null default '' check (char_length(notice) <= 200),
  leader      uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now()
);
create unique index if not exists guilds_name_uq on public.guilds (lower(name));
alter table public.guilds enable row level security;
drop policy if exists "guilds: 모두 읽기" on public.guilds;
create policy "guilds: 모두 읽기" on public.guilds for select to authenticated using (true);

/* ── 파티 (최대 4명) · 초대 ─────────────── */
create table if not exists public.parties (
  id          uuid primary key default gen_random_uuid(),
  leader      uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now()
);
alter table public.parties enable row level security;
drop policy if exists "parties: 모두 읽기" on public.parties;
create policy "parties: 모두 읽기" on public.parties for select to authenticated using (true);

create table if not exists public.party_invites (
  id          uuid primary key default gen_random_uuid(),
  party_id    uuid not null references public.parties (id) on delete cascade,
  from_id     uuid not null references auth.users (id) on delete cascade,
  to_id       uuid not null references auth.users (id) on delete cascade,
  created_at  timestamptz not null default now(),
  unique (party_id, to_id)
);
alter table public.party_invites enable row level security;
drop policy if exists "party_invites: 나에게 · 내가" on public.party_invites;
create policy "party_invites: 나에게 · 내가" on public.party_invites for select to authenticated
  using (to_id = (select auth.uid()) or from_id = (select auth.uid()));

/* ── 친구 (요청 → 수락) ─────────────── */
create table if not exists public.friendships (
  a           uuid not null references auth.users (id) on delete cascade,  -- 요청한 쪽
  b           uuid not null references auth.users (id) on delete cascade,  -- 받은 쪽
  status      text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at  timestamptz not null default now(),
  primary key (a, b),
  check (a <> b)
);
create index if not exists friendships_b_idx on public.friendships (b);
alter table public.friendships enable row level security;
drop policy if exists "friendships: 내 것" on public.friendships;
create policy "friendships: 내 것" on public.friendships for select to authenticated
  using (a = (select auth.uid()) or b = (select auth.uid()));

/* ── 내 길드 · 파티 · 친구인지 (RLS 에서 쓰는 도우미) ─────────────── */
create or replace function public.my_guild() returns uuid
language sql stable security definer set search_path = '' as $$
  select guild_id from public.players where id = auth.uid()
$$;
create or replace function public.my_party() returns uuid
language sql stable security definer set search_path = '' as $$
  select party_id from public.players where id = auth.uid()
$$;
create or replace function public.is_friend(p_other uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.friendships
     where status = 'accepted'
       and ((a = auth.uid() and b = p_other) or (b = auth.uid() and a = p_other))
  )
$$;

/* ── 공용 스케쥴: 내가 올린 일정 (모임별) ─────────────── */
create table if not exists public.shared_events (
  owner       uuid not null references auth.users (id) on delete cascade,
  id          text not null check (char_length(id) <= 40),
  circle      text not null check (circle in ('guild', 'party', 'friends')),
  scope       uuid,   -- 길드 · 파티 id (친구는 없음)
  data        jsonb not null check (pg_column_size(data) <= 4000),
  updated_at  timestamptz not null default now(),
  primary key (owner, id)
);
create index if not exists shared_scope_idx on public.shared_events (circle, scope);
alter table public.shared_events enable row level security;
drop policy if exists "shared: 내 모임" on public.shared_events;
create policy "shared: 내 모임" on public.shared_events for select to authenticated
  using (
    owner = (select auth.uid())
    or (circle = 'guild' and scope is not null and scope = (select public.my_guild()))
    or (circle = 'party' and scope is not null and scope = (select public.my_party()))
    or (circle = 'friends' and public.is_friend(owner))
  );

/* ── 채팅 (전체 · 길드 · 파티) ─────────────── */
create table if not exists public.chat_messages (
  id          bigint generated always as identity primary key,
  channel     text not null check (channel in ('world', 'guild', 'party')),
  scope       uuid,
  user_id     uuid not null references auth.users (id) on delete cascade,
  name        text not null,
  job         text,
  text        text not null check (char_length(text) between 1 and 200),
  created_at  timestamptz not null default now()
);
create index if not exists chat_channel_idx on public.chat_messages (channel, scope, id desc);
create index if not exists chat_user_idx on public.chat_messages (user_id, created_at desc);
alter table public.chat_messages enable row level security;
drop policy if exists "chat: 내 채널" on public.chat_messages;
create policy "chat: 내 채널" on public.chat_messages for select to authenticated
  using (
    channel = 'world'
    or (channel = 'guild' and scope = (select public.my_guild()))
    or (channel = 'party' and scope = (select public.my_party()))
  );

grant select on public.players, public.guilds, public.parties, public.party_invites,
  public.friendships, public.shared_events, public.chat_messages to authenticated;

/* ── 실시간: 채팅 · 초대 · 친구 요청이 오면 바로 ─────────────── */
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'chat_messages') then
      alter publication supabase_realtime add table public.chat_messages;
    end if;
  end if;
end $$;

/* ── 함수: 용사 카드 ─────────────── */
create or replace function public.player_upsert(p_name text, p_level int, p_cp bigint, p_job text, p_path text[], p_gear jsonb)
returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not signed in'; end if;
  insert into public.players (id, name, level, cp, job, job_path, gear, updated_at, seen_at)
  values (me, left(coalesce(nullif(trim(p_name), ''), '용사'), 24), greatest(1, least(999, coalesce(p_level, 1))),
          greatest(0, coalesce(p_cp, 0)), left(p_job, 40), coalesce(p_path[1:3], '{}'),
          case when pg_column_size(coalesce(p_gear, '{}'::jsonb)) <= 4000 then coalesce(p_gear, '{}'::jsonb) else '{}'::jsonb end,
          now(), now())
  on conflict (id) do update set
    name = excluded.name, level = excluded.level, cp = excluded.cp, job = excluded.job,
    job_path = excluded.job_path, gear = excluded.gear, updated_at = now(), seen_at = now();
end $$;

/** 접속 표시만 (1분마다) */
create or replace function public.player_seen() returns void
language sql security definer set search_path = '' as $$
  update public.players set seen_at = now() where id = auth.uid()
$$;

/** 내 전투력 순위 (나보다 높은 사람 수 + 1) · 전체 수 */
create or replace function public.my_rank() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'rank', (select count(*) + 1 from public.players p where p.cp > coalesce((select cp from public.players where id = auth.uid()), 0)),
    'total', (select count(*) from public.players)
  )
$$;

/* ── 함수: 길드 (최대 30명) ─────────────── */
create or replace function public._guild_leave(me uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare g uuid; nxt uuid;
begin
  select guild_id into g from public.players where id = me;
  if g is null then return; end if;
  update public.players set guild_id = null where id = me;
  if (select leader from public.guilds where id = g) = me then
    select id into nxt from public.players where guild_id = g order by updated_at desc limit 1;
    if nxt is null then delete from public.guilds where id = g;
    else update public.guilds set leader = nxt where id = g; end if;
  end if;
end $$;

create or replace function public.guild_create(p_name text, p_color text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); gid uuid; nm text := trim(coalesce(p_name, ''));
begin
  if me is null then raise exception 'not signed in'; end if;
  if not exists (select 1 from public.players where id = me) then raise exception 'no player'; end if;
  if char_length(nm) < 2 or char_length(nm) > 16 then raise exception 'bad name'; end if;
  if exists (select 1 from public.guilds where lower(name) = lower(nm)) then raise exception 'name taken'; end if;
  perform public._guild_leave(me);
  insert into public.guilds (name, color, leader)
  values (nm, case when p_color ~ '^#[0-9a-fA-F]{6}$' then p_color else '#ffd447' end, me)
  returning id into gid;
  update public.players set guild_id = gid where id = me;
  return gid;
end $$;

create or replace function public.guild_join(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not signed in'; end if;
  perform 1 from public.guilds where id = p_id for update;
  if not found then raise exception 'no guild'; end if;
  if (select guild_id from public.players where id = me) = p_id then return; end if;
  if (select count(*) from public.players where guild_id = p_id) >= 30 then raise exception 'guild full'; end if;
  perform public._guild_leave(me);
  update public.players set guild_id = p_id where id = me;
end $$;

create or replace function public.guild_leave() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  perform public._guild_leave(auth.uid());
end $$;

create or replace function public.guild_notice(p_text text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.guilds set notice = left(coalesce(p_text, ''), 200)
   where id = (select guild_id from public.players where id = auth.uid()) and leader = auth.uid();
  if not found then raise exception 'not leader'; end if;
end $$;

/* ── 함수: 파티 (나 포함 4명) ─────────────── */
create or replace function public._party_leave(me uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare pid uuid; nxt uuid;
begin
  select party_id into pid from public.players where id = me;
  if pid is null then return; end if;
  update public.players set party_id = null where id = me;
  select id into nxt from public.players where party_id = pid order by updated_at desc limit 1;
  if nxt is null then delete from public.parties where id = pid;
  elsif (select leader from public.parties where id = pid) = me then update public.parties set leader = nxt where id = pid;
  end if;
end $$;

create or replace function public.party_invite(p_to uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); pid uuid;
begin
  if me is null then raise exception 'not signed in'; end if;
  if p_to = me then raise exception 'self'; end if;
  if not exists (select 1 from public.players where id = p_to) then raise exception 'no player'; end if;
  select party_id into pid from public.players where id = me;
  if pid is null then
    insert into public.parties (leader) values (me) returning id into pid;
    update public.players set party_id = pid where id = me;
  end if;
  if (select party_id from public.players where id = p_to) = pid then raise exception 'already member'; end if;
  if (select count(*) from public.players where party_id = pid) >= 4 then raise exception 'party full'; end if;
  insert into public.party_invites (party_id, from_id, to_id) values (pid, me, p_to)
  on conflict (party_id, to_id) do update set created_at = now(), from_id = me;
end $$;

create or replace function public.party_accept(p_invite uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); inv public.party_invites%rowtype;
begin
  select * into inv from public.party_invites where id = p_invite and to_id = me;
  if not found then raise exception 'no invite'; end if;
  delete from public.party_invites where id = p_invite;
  perform 1 from public.parties where id = inv.party_id for update;
  if not found then raise exception 'party gone'; end if;
  if (select count(*) from public.players where party_id = inv.party_id) >= 4 then raise exception 'party full'; end if;
  if (select party_id from public.players where id = me) is distinct from inv.party_id then
    perform public._party_leave(me);
    update public.players set party_id = inv.party_id where id = me;
  end if;
  return inv.party_id;
end $$;

create or replace function public.party_decline(p_invite uuid) returns void
language sql security definer set search_path = '' as $$
  delete from public.party_invites where id = p_invite and (to_id = auth.uid() or from_id = auth.uid())
$$;

create or replace function public.party_leave() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  perform public._party_leave(auth.uid());
end $$;

create or replace function public.party_kick(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare pid uuid;
begin
  select party_id into pid from public.players where id = auth.uid();
  if pid is null or (select leader from public.parties where id = pid) <> auth.uid() then raise exception 'not leader'; end if;
  if (select party_id from public.players where id = p_user) is distinct from pid then raise exception 'not member'; end if;
  perform public._party_leave(p_user);
end $$;

/* ── 함수: 친구 (최대 30명) ─────────────── */
create or replace function public.friend_request(p_to uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not signed in'; end if;
  if p_to = me then raise exception 'self'; end if;
  if not exists (select 1 from public.players where id = p_to) then raise exception 'no player'; end if;
  -- 상대가 먼저 요청했으면 바로 친구
  update public.friendships set status = 'accepted' where a = p_to and b = me and status = 'pending';
  if found then return 'accepted'; end if;
  if exists (select 1 from public.friendships where (a = me and b = p_to) or (a = p_to and b = me)) then return 'exists'; end if;
  if (select count(*) from public.friendships where (a = me or b = me) and status = 'accepted') >= 30 then raise exception 'too many friends'; end if;
  insert into public.friendships (a, b) values (me, p_to);
  return 'pending';
end $$;

create or replace function public.friend_accept(p_from uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.friendships where (a = auth.uid() or b = auth.uid()) and status = 'accepted') >= 30 then raise exception 'too many friends'; end if;
  update public.friendships set status = 'accepted' where a = p_from and b = auth.uid() and status = 'pending';
  if not found then raise exception 'no request'; end if;
end $$;

/** 친구 삭제 · 요청 거절 · 보낸 요청 취소 */
create or replace function public.friend_remove(p_other uuid) returns void
language sql security definer set search_path = '' as $$
  delete from public.friendships where (a = auth.uid() and b = p_other) or (a = p_other and b = auth.uid())
$$;

/* ── 함수: 공용 스케쥴 (내 일정 전체를 한 번에 바꿔 올림, 200개까지) ─────────────── */
create or replace function public.shared_replace(p_items jsonb) returns int
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); g uuid; pid uuid; n int := 0; it jsonb;
begin
  if me is null then raise exception 'not signed in'; end if;
  if jsonb_typeof(p_items) <> 'array' then raise exception 'bad items'; end if;
  select guild_id, party_id into g, pid from public.players where id = me;
  delete from public.shared_events where owner = me;
  for it in select * from jsonb_array_elements(p_items) limit 200 loop
    if it ->> 'circle' not in ('guild', 'party', 'friends') or pg_column_size(it) > 4000 then continue; end if;
    -- 길드 일정은 지금 길드에 올린 것만
    if it ->> 'circle' = 'guild' and (g is null or coalesce(it ->> 'guild', '') <> g::text) then continue; end if;
    insert into public.shared_events (owner, id, circle, scope, data)
    values (me, left(it ->> 'id', 40), it ->> 'circle',
            case it ->> 'circle' when 'guild' then g when 'party' then pid else null end, it)
    on conflict (owner, id) do nothing;
    n := n + 1;
  end loop;
  return n;
end $$;

/* ── 함수: 채팅 (200자, 1초에 1번) ─────────────── */
create or replace function public.chat_send(p_channel text, p_text text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); pl public.players%rowtype; sc uuid; t text := trim(coalesce(p_text, '')); nid bigint;
begin
  if me is null then raise exception 'not signed in'; end if;
  select * into pl from public.players where id = me;
  if not found then raise exception 'no player'; end if;
  if char_length(t) < 1 then raise exception 'empty'; end if;
  t := left(t, 200);
  if p_channel = 'guild' then sc := pl.guild_id; if sc is null then raise exception 'no guild'; end if;
  elsif p_channel = 'party' then sc := pl.party_id; if sc is null then raise exception 'no party'; end if;
  elsif p_channel <> 'world' then raise exception 'bad channel';
  end if;
  if exists (select 1 from public.chat_messages where user_id = me and created_at > now() - interval '1 second') then
    raise exception 'too fast';
  end if;
  insert into public.chat_messages (channel, scope, user_id, name, job, text)
  values (p_channel, sc, me, pl.name, pl.job, t) returning id into nid;
  return nid;
end $$;

/* ── 실행 권한: 로그인한 사람만 ─────────────── */
do $$
declare f text;
begin
  foreach f in array array[
    'player_upsert(text, int, bigint, text, text[], jsonb)', 'player_seen()', 'my_rank()',
    'guild_create(text, text)', 'guild_join(uuid)', 'guild_leave()', 'guild_notice(text)',
    'party_invite(uuid)', 'party_accept(uuid)', 'party_decline(uuid)', 'party_leave()', 'party_kick(uuid)',
    'friend_request(uuid)', 'friend_accept(uuid)', 'friend_remove(uuid)',
    'shared_replace(jsonb)', 'chat_send(text, text)', 'my_guild()', 'my_party()', 'is_friend(uuid)'
  ] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  foreach f in array array['_guild_leave(uuid)', '_party_leave(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
end $$;
