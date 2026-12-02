-- =====================================================================
-- 006: client ↔ object links with a per-client status
--      (offered / interested / viewing / rejected), client overview with
--      "new matches" counts, object → matching clients, portal count on cards.
-- Run after 005_owner_confirmation.sql. Safe to re-run. If you re-run 005,
-- run 006 again afterwards (it redefines my_objects and match_client).
-- The links table is agency-isolated by RLS; writes go through functions.
-- =====================================================================

create table if not exists public.client_objects (
  agency_id  uuid not null references public.agencies(id) on delete cascade,
  client_id  uuid not null references public.clients(id) on delete cascade,
  object_id  uuid not null references public.agency_objects(id) on delete cascade,  -- own object or network exclusive
  status     text not null default 'offered' check (status in ('offered','interested','viewing','rejected')),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (client_id, object_id)
);
create index if not exists client_objects_agency on public.client_objects (agency_id);
create index if not exists client_objects_object on public.client_objects (object_id);

-- Integrity: the link always belongs to the client's agency; updated_at is server time
create or replace function public.client_objects_guard() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
begin
  if new.agency_id is distinct from (select c.agency_id from public.clients c where c.id = new.client_id) then
    raise exception 'E_CLIENT_NOT_FOUND';
  end if;
  if tg_op = 'UPDATE' and (new.agency_id <> old.agency_id or new.client_id <> old.client_id or new.object_id <> old.object_id) then
    raise exception 'E_FORBIDDEN';
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists client_objects_guard on public.client_objects;
create trigger client_objects_guard before insert or update on public.client_objects
  for each row execute function public.client_objects_guard();

alter table public.client_objects enable row level security;
revoke all on public.client_objects from anon, authenticated;
grant select, delete on public.client_objects to authenticated;
grant update (status) on public.client_objects to authenticated;
drop policy if exists own_client_objects_r on public.client_objects;
drop policy if exists own_client_objects_u on public.client_objects;
drop policy if exists own_client_objects_d on public.client_objects;
create policy own_client_objects_r on public.client_objects for select to authenticated
  using (agency_id = public.current_agency());
create policy own_client_objects_u on public.client_objects for update to authenticated
  using (agency_id = public.current_agency()) with check (agency_id = public.current_agency());
create policy own_client_objects_d on public.client_objects for delete to authenticated
  using (agency_id = public.current_agency());

-- ---------------------------------------------------------------------
-- Matching core (hidden schema, not callable from the API)
-- own objects of the agency + published exclusives of other agencies; sold excluded
-- ---------------------------------------------------------------------
create or replace function market.client_matches(p_client_id uuid, p_ag uuid)
returns table (kind text, object_id uuid, property_id uuid)
language sql stable security definer set search_path = public, market, extensions as $$
  select case when o.agency_id = p_ag then 'own' else 'network' end, o.id, o.property_id
  from public.clients c
  join public.agency_objects o on (o.agency_id = p_ag or (o.published and o.exclusive and o.agency_id <> p_ag))
  join market.properties p on p.id = o.property_id
  where c.id = p_client_id and c.agency_id = p_ag
    and market.status_of(p.id) <> 'sold'
    and (c.rooms is null or cardinality(c.rooms) = 0 or p.rooms = any(c.rooms))
    and (c.districts is null or cardinality(c.districts) = 0 or p.district = any(c.districts))
    and (c.budget_max_usd is null or o.price_usd <= c.budget_max_usd)
$$;
revoke all on function market.client_matches(uuid, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- my_objects: + number of distinct portals with an active listing
-- ---------------------------------------------------------------------
drop function if exists public.my_objects();
create function public.my_objects()
returns table (
  object_id uuid, property_id uuid, district text, street text, house text, floor int, floors_total int,
  rooms int, area_m2 numeric, my_price int, exclusive boolean, published boolean,
  owner_name text, owner_phone text, notes text, added_at timestamptz,
  portal_listings bigint, active_listings bigint, portal_min_price int, portal_max_price int,
  first_seen timestamptz, days_on_market int, photos text[], owner_status text, freshness text,
  portal_sources int)
language sql stable security definer set search_path = public, market, extensions as $$
  select o.id, p.id, p.district, p.street, p.house, p.floor, p.floors_total, p.rooms, p.area_m2,
         o.price_usd, o.exclusive, o.published, o.owner_name, o.owner_phone, o.notes, o.created_at,
         (select count(*) from market.listings l where l.property_id = p.id),
         (select count(*) from market.listings l where l.property_id = p.id and l.status = 'active'),
         (select min(l.price_usd) from market.listings l where l.property_id = p.id and l.status='active'),
         (select max(l.price_usd) from market.listings l where l.property_id = p.id and l.status='active'),
         (select min(l.first_seen) from market.listings l where l.property_id = p.id),
         (select (extract(day from now() - min(l.first_seen)))::int from market.listings l where l.property_id = p.id),
         o.photos, market.status_of(p.id),
         market.freshness_of(p.id, case when not exists (select 1 from market.listings l where l.property_id = p.id)
                                        then o.created_at end),
         (select count(distinct l.source)::int from market.listings l where l.property_id = p.id and l.status = 'active')
  from public.agency_objects o
  join market.properties p on p.id = o.property_id
  where o.agency_id = public.current_agency()
  order by o.created_at desc
$$;

-- ---------------------------------------------------------------------
-- match_client: matches + objects linked manually, each with its status for this client
-- ---------------------------------------------------------------------
drop function if exists public.match_client(uuid);
create function public.match_client(p_client_id uuid)
returns table (kind text, id uuid, district text, street text, house text, rooms int, area_m2 numeric,
               floor int, price_usd int, agency_name text, photo text, freshness text, property_id uuid,
               link_status text, matches boolean, linked_at timestamptz)
language plpgsql stable security definer set search_path = public, market, extensions as $$
declare v_ag uuid := public._require_agency();
begin
  if not exists (select 1 from public.clients cl where cl.id = p_client_id and cl.agency_id = v_ag) then
    raise exception 'E_CLIENT_NOT_FOUND';
  end if;
  return query
    with m as (select cm.object_id from market.client_matches(p_client_id, v_ag) cm),
    ids as (
      select m.object_id from m
      union
      select co.object_id from public.client_objects co
      join public.agency_objects o on o.id = co.object_id
      where co.client_id = p_client_id and co.agency_id = v_ag
        and (o.agency_id = v_ag or o.published)                 -- unpublished network objects drop out
        and market.status_of(o.property_id) <> 'sold')
    select x.* from (
      select case when o.agency_id = v_ag then 'own' else 'network' end as kind, o.id, p.district, p.street,
             case when o.agency_id = v_ag then p.house end as house,
             p.rooms, p.area_m2, p.floor, o.price_usd,
             case when o.agency_id = v_ag then null else a.name end as agency_name, o.photos[1] as photo,
             market.freshness_of(p.id, case when o.agency_id <> v_ag
                                              or not exists (select 1 from market.listings l where l.property_id = p.id)
                                            then o.created_at end) as freshness,
             case when o.agency_id = v_ag then p.id end as property_id,
             co.status as link_status,
             exists (select 1 from m where m.object_id = o.id) as matches,
             co.created_at as linked_at
      from ids
      join public.agency_objects o on o.id = ids.object_id
      join market.properties p on p.id = o.property_id
      join public.agencies a on a.id = o.agency_id
      left join public.client_objects co on co.client_id = p_client_id and co.object_id = o.id and co.agency_id = v_ag
    ) x
    order by market.fresh_rank(x.freshness), x.price_usd;
end $$;

-- ---------------------------------------------------------------------
-- Client list (main screen): counts of matches and new (not yet offered) matches
-- ---------------------------------------------------------------------
create or replace function public.clients_overview()
returns table (id uuid, name text, phone text, budget_max_usd int, rooms int[], districts text[],
               attached_until timestamptz, created_at timestamptz, matches int, new_matches int,
               offered int, interested int, viewing int, rejected int)
language plpgsql stable security definer set search_path = public, market, extensions as $$
declare v_ag uuid := public._require_agency();
begin
  return query
    select c.id, c.name, c.phone, c.budget_max_usd, c.rooms, c.districts, c.attached_until, c.created_at,
           (select count(*)::int from market.client_matches(c.id, v_ag)),
           (select count(*)::int from market.client_matches(c.id, v_ag) cm
              where not exists (select 1 from public.client_objects co where co.client_id = c.id and co.object_id = cm.object_id)),
           (select count(*)::int from public.client_objects co where co.client_id = c.id and co.status = 'offered'),
           (select count(*)::int from public.client_objects co where co.client_id = c.id and co.status = 'interested'),
           (select count(*)::int from public.client_objects co where co.client_id = c.id and co.status = 'viewing'),
           (select count(*)::int from public.client_objects co where co.client_id = c.id and co.status = 'rejected')
    from public.clients c
    where c.agency_id = v_ag
    order by c.last_activity desc, c.created_at desc;
end $$;

-- ---------------------------------------------------------------------
-- Set / clear one client ↔ object status (p_status 'none' removes the link)
-- ---------------------------------------------------------------------
create or replace function public.set_client_object(p_client_id uuid, p_object_id uuid, p_status text)
returns text language plpgsql security definer set search_path = public, market, extensions as $$
declare v_ag uuid := public._require_agency();
begin
  if not exists (select 1 from public.clients c where c.id = p_client_id and c.agency_id = v_ag) then
    raise exception 'E_CLIENT_NOT_FOUND';
  end if;
  if not exists (select 1 from public.agency_objects o where o.id = p_object_id
                 and (o.agency_id = v_ag or (o.published and o.exclusive))) then
    raise exception 'E_NOT_FOUND';
  end if;
  if p_status = 'none' then
    delete from public.client_objects where client_id = p_client_id and object_id = p_object_id and agency_id = v_ag;
  elsif p_status in ('offered','interested','viewing','rejected') then
    insert into public.client_objects (agency_id, client_id, object_id, status, created_by)
    values (v_ag, p_client_id, p_object_id, p_status, auth.uid())
    on conflict (client_id, object_id) do update set status = excluded.status;
  else
    raise exception 'E_BAD_STATUS';
  end if;
  update public.clients set last_activity = now() where id = p_client_id;
  insert into public.events (agency_id, actor, type, payload)
  values (v_ag, auth.uid(), 'client_object_status',
          json_build_object('client_id', p_client_id, 'object_id', p_object_id, 'status', p_status)::jsonb);
  return p_status;
end $$;

-- ---------------------------------------------------------------------
-- Selection link: also marks the sent objects as "offered" for the client
-- ---------------------------------------------------------------------
create or replace function public.create_selection(p_client_id uuid, p_own uuid[], p_network uuid[] default '{}')
returns text language plpgsql security definer set search_path = public, extensions as $$
declare v_ag uuid := public._require_agency(); v_sel uuid; v_token text;
begin
  if not exists (select 1 from public.clients where id = p_client_id and agency_id = v_ag) then
    raise exception 'E_CLIENT_NOT_FOUND';
  end if;
  insert into public.selections (agency_id, client_id, created_by) values (v_ag, p_client_id, auth.uid())
  returning id, token into v_sel, v_token;
  insert into public.selection_items (selection_id, agency_object_id)
    select v_sel, o.id from public.agency_objects o where o.id = any(coalesce(p_own,'{}')) and o.agency_id = v_ag;
  insert into public.selection_items (selection_id, network_object_id)
    select v_sel, o.id from public.agency_objects o
    where o.id = any(coalesce(p_network,'{}')) and o.published and o.exclusive and o.agency_id <> v_ag;
  insert into public.client_objects (agency_id, client_id, object_id, status, created_by)
    select v_ag, p_client_id, coalesce(i.agency_object_id, i.network_object_id), 'offered', auth.uid()
    from public.selection_items i where i.selection_id = v_sel
  on conflict (client_id, object_id) do nothing;     -- keep a later status (interested / viewing / rejected)
  update public.clients set last_activity = now() where id = p_client_id;
  insert into public.events (agency_id, actor, type, payload)
  values (v_ag, auth.uid(), 'selection_sent', json_build_object('client_id', p_client_id, 'selection_id', v_sel)::jsonb);
  return v_token;
end $$;

-- ---------------------------------------------------------------------
-- Object card → which of my clients it suits, with status per client
-- ---------------------------------------------------------------------
create or replace function public.object_clients(p_property_id uuid)
returns json language plpgsql stable security definer set search_path = public, market, extensions as $$
declare v_ag uuid := public._require_agency(); v_obj uuid;
begin
  if not exists (select 1 from public.visibility_grants g where g.agency_id = v_ag and g.property_id = p_property_id) then
    raise exception 'E_NOT_FOUND';
  end if;
  select o.id into v_obj from public.agency_objects o where o.agency_id = v_ag and o.property_id = p_property_id;
  return json_build_object(
    'object_id', v_obj,
    'clients', coalesce((select json_agg(json_build_object(
                 'id', c.id, 'name', c.name, 'budget_max_usd', c.budget_max_usd, 'rooms', c.rooms, 'districts', c.districts,
                 'matches', exists (select 1 from market.client_matches(c.id, v_ag) cm where cm.object_id = v_obj),
                 'status', (select co.status from public.client_objects co where co.client_id = c.id and co.object_id = v_obj))
                 order by c.name)
               from public.clients c where c.agency_id = v_ag and v_obj is not null), '[]'::json));
end $$;

-- ---------------------------------------------------------------------
-- Grants (Supabase grants EXECUTE on new functions to anon by default: revoke first)
-- ---------------------------------------------------------------------
revoke execute on function public.my_objects(), public.match_client(uuid), public.clients_overview(),
  public.set_client_object(uuid, uuid, text), public.create_selection(uuid, uuid[], uuid[]),
  public.object_clients(uuid), public.client_objects_guard()
from public, anon, authenticated;
grant execute on function public.my_objects(), public.match_client(uuid), public.clients_overview(),
  public.set_client_object(uuid, uuid, text), public.create_selection(uuid, uuid[], uuid[]),
  public.object_clients(uuid)
to authenticated;
