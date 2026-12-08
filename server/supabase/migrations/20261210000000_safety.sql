-- CalendaRPG 채팅 안전: 신고 · 차단 (Google Play 사용자 제작 콘텐츠 정책)
-- 여러 번 실행해도 괜찮다 (if not exists / or replace). Supabase › SQL Editor 에 통째로 붙여 넣고 Run.
-- 차단: 내가 차단한 용사의 채팅은 서버에서부터 안 보인다(실시간 포함). 친구 신청 · 파티 초대도 막힌다.
-- 신고: 메시지 내용을 그대로 남겨 운영자가 Supabase › Table Editor › chat_reports 에서 본다.
--       서로 다른 3명이 신고한 메시지는 자동으로 모두에게 숨겨진다 (운영자가 hidden 을 false 로 되돌릴 수 있음).

/* ── 차단 ─────────────── */
create table if not exists public.user_blocks (
  blocker     uuid not null references auth.users (id) on delete cascade,
  blocked     uuid not null references auth.users (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (blocker, blocked),
  check (blocker <> blocked)
);
create index if not exists user_blocks_blocked_idx on public.user_blocks (blocked);
alter table public.user_blocks enable row level security;
drop policy if exists "blocks: 내 것만" on public.user_blocks;
create policy "blocks: 내 것만" on public.user_blocks for select to authenticated using (blocker = (select auth.uid()));
grant select on public.user_blocks to authenticated;

/* ── 신고 ─────────────── */
create table if not exists public.chat_reports (
  id            bigint generated always as identity primary key,
  reporter      uuid not null references auth.users (id) on delete cascade,
  message_id    bigint not null,
  reported_user uuid,
  reported_name text,
  channel       text,
  text          text,
  reason        text not null check (reason in ('spam', 'abuse', 'sexual', 'hate', 'scam', 'other')),
  memo          text check (memo is null or char_length(memo) <= 200),
  created_at    timestamptz not null default now(),
  unique (reporter, message_id)
);
create index if not exists chat_reports_msg_idx on public.chat_reports (message_id);
create index if not exists chat_reports_time_idx on public.chat_reports (created_at desc);
alter table public.chat_reports enable row level security;
-- 일반 사용자는 신고 목록을 읽을 수 없다 (정책 없음 = 읽기 금지). 운영자는 대시보드(서비스 권한)에서 본다.

/* ── 채팅: 숨김 표시 + 차단한 사람 메시지는 안 보이게 ─────────────── */
alter table public.chat_messages add column if not exists hidden boolean not null default false;
drop policy if exists "chat: 내 채널" on public.chat_messages;
create policy "chat: 내 채널" on public.chat_messages for select to authenticated
  using (
    not hidden
    and (
      channel = 'world'
      or (channel = 'guild' and scope = (select public.my_guild()))
      or (channel = 'party' and scope = (select public.my_party()))
    )
    and not exists (select 1 from public.user_blocks b where b.blocker = (select auth.uid()) and b.blocked = user_id)
  );

/* ── 함수: 차단 · 차단 풀기 (최대 500명) ─────────────── */
create or replace function public.block_user(p_target uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not signed in'; end if;
  if p_target is null or p_target = me then raise exception 'bad target'; end if;
  if not exists (select 1 from auth.users where id = p_target) then raise exception 'no player'; end if;
  if (select count(*) from public.user_blocks where blocker = me) >= 500 then raise exception 'too many blocks'; end if;
  insert into public.user_blocks (blocker, blocked) values (me, p_target) on conflict do nothing;
  -- 차단하면 친구 관계 · 받은 파티 초대도 정리
  delete from public.friendships where (a = me and b = p_target) or (a = p_target and b = me);
  delete from public.party_invites where (from_id = p_target and to_id = me) or (from_id = me and to_id = p_target);
  return true;
end $$;

create or replace function public.unblock_user(p_target uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not signed in'; end if;
  delete from public.user_blocks where blocker = me and blocked = p_target;
  return true;
end $$;

/** 차단 목록 (이름 · 직업 포함) */
create or replace function public.my_blocks() returns table (id uuid, name text, job text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select b.blocked, coalesce(p.name, '용사'), p.job, b.created_at
  from public.user_blocks b left join public.players p on p.id = b.blocked
  where b.blocker = auth.uid()
  order by b.created_at desc
$$;

/* ── 함수: 채팅 신고 (하루 30건) ─────────────── */
create or replace function public.chat_report(p_message bigint, p_reason text, p_memo text default null) returns int
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); m public.chat_messages%rowtype; n int;
begin
  if me is null then raise exception 'not signed in'; end if;
  if p_reason not in ('spam', 'abuse', 'sexual', 'hate', 'scam', 'other') then raise exception 'bad reason'; end if;
  select * into m from public.chat_messages where id = p_message;
  if not found then raise exception 'no message'; end if;
  if m.user_id = me then raise exception 'own message'; end if;
  -- 내가 볼 수 있는 채널의 메시지만
  if m.channel = 'guild' and m.scope is distinct from public.my_guild() then raise exception 'no message'; end if;
  if m.channel = 'party' and m.scope is distinct from public.my_party() then raise exception 'no message'; end if;
  if (select count(*) from public.chat_reports where reporter = me and created_at > now() - interval '1 day') >= 30 then
    raise exception 'too many reports';
  end if;
  insert into public.chat_reports (reporter, message_id, reported_user, reported_name, channel, text, reason, memo)
  values (me, m.id, m.user_id, m.name, m.channel, m.text, p_reason, nullif(left(trim(coalesce(p_memo, '')), 200), ''))
  on conflict (reporter, message_id) do nothing;
  select count(distinct reporter) into n from public.chat_reports where message_id = m.id;
  if n >= 3 then update public.chat_messages set hidden = true where id = m.id; end if;
  return n;
end $$;

/* ── 차단한 사람은 친구 신청 · 파티 초대를 못 보낸다 ─────────────── */
create or replace function public.is_blocked_between(p_a uuid, p_b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.user_blocks where (blocker = p_a and blocked = p_b) or (blocker = p_b and blocked = p_a))
$$;

-- 친구 신청 · 파티 초대가 저장되기 직전에 검사 (기존 함수는 그대로)
create or replace function public._no_blocked_link() returns trigger
language plpgsql security definer set search_path = '' as $$
declare x uuid; y uuid;
begin
  if tg_table_name = 'friendships' then x := new.a; y := new.b; else x := new.from_id; y := new.to_id; end if;
  if public.is_blocked_between(x, y) then raise exception 'blocked'; end if;
  return new;
end $$;
drop trigger if exists friendships_no_blocked on public.friendships;
create trigger friendships_no_blocked before insert on public.friendships for each row execute function public._no_blocked_link();
drop trigger if exists party_invites_no_blocked on public.party_invites;
create trigger party_invites_no_blocked before insert or update on public.party_invites for each row execute function public._no_blocked_link();
revoke all on function public._no_blocked_link() from public, anon, authenticated;

/* ── 실행 권한: 로그인한 사람만 ─────────────── */
do $$
declare f text;
begin
  foreach f in array array['block_user(uuid)', 'unblock_user(uuid)', 'my_blocks()', 'chat_report(bigint, text, text)', 'is_blocked_between(uuid, uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
