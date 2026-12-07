-- CalendaRPG 경매장 (실서버 거래소)
-- 매물은 이 표에만 있다. 앱은 표를 직접 고치지 못하고 아래 함수 4개로만 올리기 · 사기 · 취소 · 정산 받기를 한다.
-- 사기는 한 줄을 잠그고 바꾸므로 같은 매물을 두 사람이 동시에 살 수 없다.

create table if not exists public.market_listings (
  id           uuid primary key default gen_random_uuid(),
  seller       uuid not null references auth.users (id) on delete cascade,
  seller_name  text not null default '',
  kind         text not null check (kind in ('item', 'gem')),
  item         jsonb,
  gem          text,
  qty          int,
  name         text not null,
  level        int not null default 0,
  rarity       text,
  slot         text,
  price        int not null check (price between 1 and 9999999),
  value        int not null default 0,
  created_at   timestamptz not null default now(),
  expires_at   timestamptz not null,
  status       text not null default 'open' check (status in ('open', 'sold', 'cancelled')),
  buyer        uuid references auth.users (id) on delete set null,
  buyer_name   text,
  sold_at      timestamptz,
  claimed      boolean not null default false
);
create index if not exists market_open_idx on public.market_listings (status, expires_at);
create index if not exists market_seller_idx on public.market_listings (seller, status);
alter table public.market_listings enable row level security;

-- 보이는 것: 지금 팔고 있는 매물 전체 + 내가 올렸거나 산 매물
drop policy if exists "market: 열린 매물 · 내 것" on public.market_listings;
create policy "market: 열린 매물 · 내 것" on public.market_listings
  for select to authenticated
  using ((status = 'open' and expires_at > now()) or seller = (select auth.uid()) or buyer = (select auth.uid()));
grant select on public.market_listings to authenticated;

-- 올리기: 한 사람당 열린 매물 10개까지, 12 · 24 · 48시간
create or replace function public.market_list(
  p_kind text, p_item jsonb, p_gem text, p_qty int, p_price int, p_hours int, p_name text, p_seller_name text, p_value int
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  n int;
  nid uuid;
begin
  if me is null then raise exception 'not signed in'; end if;
  if p_kind not in ('item', 'gem') then raise exception 'bad kind'; end if;
  if p_price is null or p_price < 1 or p_price > 9999999 then raise exception 'bad price'; end if;
  if p_hours not in (12, 24, 48) then p_hours := 24; end if;
  if p_kind = 'item' and (p_item is null or pg_column_size(p_item) > 20000) then raise exception 'bad item'; end if;
  if p_kind = 'gem' and (p_gem is null or p_qty is null or p_qty < 1) then raise exception 'bad gem'; end if;
  select count(*) into n from public.market_listings where seller = me and status = 'open';
  if n >= 10 then raise exception 'too many listings'; end if;
  insert into public.market_listings (seller, seller_name, kind, item, gem, qty, name, level, rarity, slot, price, value, expires_at)
  values (
    me, left(coalesce(p_seller_name, ''), 24), p_kind,
    case when p_kind = 'item' then p_item end,
    case when p_kind = 'gem' then p_gem end,
    case when p_kind = 'gem' then p_qty end,
    left(coalesce(p_name, ''), 60),
    coalesce((p_item ->> 'level')::int, 0), p_item ->> 'rarity', p_item ->> 'slot',
    p_price, greatest(0, coalesce(p_value, 0)), now() + make_interval(hours => p_hours)
  )
  returning id into nid;
  return nid;
end $$;

-- 사기: 열려 있고 기간 안이고 내 것이 아니면 팔림 표시하고 물건을 돌려준다
create or replace function public.market_buy(p_id uuid, p_buyer_name text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  r public.market_listings;
begin
  if me is null then raise exception 'not signed in'; end if;
  select * into r from public.market_listings where id = p_id for update;
  if not found or r.status <> 'open' or r.expires_at <= now() then
    return jsonb_build_object('ok', false, 'reason', 'gone');
  end if;
  if r.seller = me then return jsonb_build_object('ok', false, 'reason', 'own'); end if;
  update public.market_listings
    set status = 'sold', buyer = me, buyer_name = left(coalesce(p_buyer_name, ''), 24), sold_at = now()
    where id = p_id;
  return jsonb_build_object('ok', true, 'id', r.id, 'kind', r.kind, 'item', r.item, 'gem', r.gem, 'qty', r.qty,
    'price', r.price, 'name', r.name, 'seller_name', r.seller_name);
end $$;

-- 취소(기간이 끝난 것 회수 포함): 내 열린 매물만
create or replace function public.market_cancel(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  r public.market_listings;
begin
  if me is null then raise exception 'not signed in'; end if;
  select * into r from public.market_listings where id = p_id for update;
  if not found or r.seller <> me then return jsonb_build_object('ok', false, 'reason', 'gone'); end if;
  if r.status <> 'open' then return jsonb_build_object('ok', false, 'reason', r.status); end if;
  update public.market_listings set status = 'cancelled' where id = p_id;
  return jsonb_build_object('ok', true, 'id', r.id, 'expired', r.expires_at <= now());
end $$;

-- 정산 받기: 팔렸는데 아직 안 받은 내 매물 (받으면 다시 안 나온다)
create or replace function public.market_claim() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  out jsonb;
begin
  if me is null then raise exception 'not signed in'; end if;
  with c as (
    update public.market_listings set claimed = true
    where seller = me and status = 'sold' and not claimed
    returning id, price, name, buyer_name, sold_at
  )
  select coalesce(jsonb_agg(c), '[]'::jsonb) into out from c;
  return out;
end $$;

revoke execute on function public.market_list(text, jsonb, text, int, int, int, text, text, int) from public, anon;
revoke execute on function public.market_buy(uuid, text) from public, anon;
revoke execute on function public.market_cancel(uuid) from public, anon;
revoke execute on function public.market_claim() from public, anon;
grant execute on function public.market_list(text, jsonb, text, int, int, int, text, text, int) to authenticated;
grant execute on function public.market_buy(uuid, text) to authenticated;
grant execute on function public.market_cancel(uuid) to authenticated;
grant execute on function public.market_claim() to authenticated;
