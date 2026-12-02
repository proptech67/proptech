-- 004: photos for agency objects (photos are stored as https URLs, no upload yet).
-- Run after 002_functions.sql. Safe to re-run: all statements are idempotent.
-- Note: my_objects / network_feed / match_client get a new return type here, so they are
-- dropped and recreated. If you re-run 002 later, run 004 again afterwards.

alter table public.agency_objects add column if not exists photos text[] not null default '{}';

-- ---------- Set photos for my own object ----------
create or replace function public.set_object_photos(p_object_id uuid, p_photos text[])
returns void language plpgsql security definer set search_path = public, extensions as $$
declare v_ag uuid := public._require_agency(); v_clean text[];
begin
  select coalesce(array_agg(u order by ord), '{}') into v_clean
  from unnest(coalesce(p_photos, '{}')) with ordinality as x(u, ord)
  where u ~ '^https://' and length(u) < 1000;
  if cardinality(v_clean) > 12 then v_clean := v_clean[1:12]; end if;
  update public.agency_objects set photos = v_clean where id = p_object_id and agency_id = v_ag;
  if not found then raise exception 'E_NOT_FOUND'; end if;
end $$;

-- ---------- My objects (+ photos) ----------
drop function if exists public.my_objects();
create function public.my_objects()
returns table (
  object_id uuid, property_id uuid, district text, street text, house text, floor int, floors_total int,
  rooms int, area_m2 numeric, my_price int, exclusive boolean, published boolean,
  owner_name text, owner_phone text, notes text, added_at timestamptz,
  portal_listings bigint, active_listings bigint, portal_min_price int, portal_max_price int,
  first_seen timestamptz, days_on_market int, photos text[])
language sql stable security definer set search_path = public, market, extensions as $$
  select o.id, p.id, p.district, p.street, p.house, p.floor, p.floors_total, p.rooms, p.area_m2,
         o.price_usd, o.exclusive, o.published, o.owner_name, o.owner_phone, o.notes, o.created_at,
         (select count(*) from market.listings l where l.property_id = p.id),
         (select count(*) from market.listings l where l.property_id = p.id and l.status = 'active'),
         (select min(l.price_usd) from market.listings l where l.property_id = p.id and l.status='active'),
         (select max(l.price_usd) from market.listings l where l.property_id = p.id and l.status='active'),
         (select min(l.first_seen) from market.listings l where l.property_id = p.id),
         (select (extract(day from now() - min(l.first_seen)))::int from market.listings l where l.property_id = p.id),
         o.photos
  from public.agency_objects o
  join market.properties p on p.id = o.property_id
  where o.agency_id = public.current_agency()
  order by o.created_at desc
$$;

-- ---------- Object card (+ my object: price, flags, owner, photos) ----------
create or replace function public.object_details(p_property_id uuid)
returns json language plpgsql stable security definer set search_path = public, market, pii, extensions as $$
declare v_ag uuid := public._require_agency(); v_lim int;
begin
  if not exists (select 1 from public.visibility_grants g where g.agency_id = v_ag and g.property_id = p_property_id) then
    raise exception 'E_NOT_FOUND';
  end if;
  select daily_reveal_limit into v_lim from public.agencies where id = v_ag;
  return json_build_object(
    'property', (select row_to_json(x) from (select id, district, street, house, floor, floors_total, rooms, area_m2
                  from market.properties where id = p_property_id) x),
    'my_object', (select row_to_json(y) from (select o.id, o.price_usd, o.exclusive, o.published, o.owner_name,
                  o.owner_phone, o.notes, o.photos, o.created_at
                  from public.agency_objects o where o.agency_id = v_ag and o.property_id = p_property_id) y),
    'listings', coalesce((select json_agg(json_build_object(
                    'source', l.source, 'url', l.source_url, 'price_usd', l.price_usd, 'status', l.status,
                    'first_seen', l.first_seen, 'last_seen', l.last_seen, 'removed_at', l.removed_at,
                    'history', (select json_agg(json_build_object('price_usd', h.price_usd, 'at', h.seen_at) order by h.seen_at)
                                from market.price_history h where h.listing_id = l.id))
                    order by l.first_seen)
                  from market.listings l where l.property_id = p_property_id), '[]'::json),
    'portal_contacts_available', (select count(*) from pii.contacts c
                  where c.property_id = p_property_id and c.phone_enc is not null),
    'reveals_left_today', v_lim - (select count(*) from pii.reveal_log r
                  where r.user_id = auth.uid() and r.revealed_at > date_trunc('day', now()))
  );
end $$;

-- ---------- Network feed (+ photos) ----------
drop function if exists public.network_feed();
create function public.network_feed()
returns table (network_object_id uuid, agency_name text, district text, street text, rooms int,
               area_m2 numeric, floor int, floors_total int, price_usd int, published_at timestamptz, is_mine boolean,
               photos text[])
language sql stable security definer set search_path = public, market, extensions as $$
  select o.id, a.name, p.district, p.street, p.rooms, p.area_m2, p.floor, p.floors_total, o.price_usd,
         o.created_at, o.agency_id = public.current_agency(), o.photos
  from public.agency_objects o
  join public.agencies a on a.id = o.agency_id
  join market.properties p on p.id = o.property_id
  where o.published and o.exclusive and public.current_agency() is not null
  order by o.created_at desc
$$;

-- ---------- Client matching (+ first photo) ----------
drop function if exists public.match_client(uuid);
create function public.match_client(p_client_id uuid)
returns table (kind text, id uuid, district text, street text, house text, rooms int, area_m2 numeric,
               floor int, price_usd int, agency_name text, photo text)
language plpgsql stable security definer set search_path = public, market, extensions as $$
declare v_ag uuid := public._require_agency(); c public.clients;
begin
  select * into c from public.clients cl where cl.id = p_client_id and cl.agency_id = v_ag;
  if c.id is null then raise exception 'E_CLIENT_NOT_FOUND'; end if;
  return query
    select 'own'::text, o.id, p.district, p.street, p.house, p.rooms, p.area_m2, p.floor, o.price_usd, null::text, o.photos[1]
    from public.agency_objects o join market.properties p on p.id = o.property_id
    where o.agency_id = v_ag
      and (c.rooms is null or p.rooms = any(c.rooms))
      and (c.districts is null or cardinality(c.districts) = 0 or p.district = any(c.districts))
      and (c.budget_max_usd is null or o.price_usd <= c.budget_max_usd)
    union all
    select 'network', o.id, p.district, p.street, null, p.rooms, p.area_m2, p.floor, o.price_usd, a.name, o.photos[1]
    from public.agency_objects o join market.properties p on p.id = o.property_id
    join public.agencies a on a.id = o.agency_id
    where o.published and o.exclusive and o.agency_id <> v_ag
      and (c.rooms is null or p.rooms = any(c.rooms))
      and (c.districts is null or cardinality(c.districts) = 0 or p.district = any(c.districts))
      and (c.budget_max_usd is null or o.price_usd <= c.budget_max_usd)
    order by 9;
end $$;

-- ---------- Public selection page (+ photos) ----------
create or replace function public.get_selection(p_token text)
returns json language plpgsql stable security definer set search_path = public, market, extensions as $$
declare s public.selections;
begin
  select * into s from public.selections where token = p_token;
  if s.id is null or s.expires_at < now() then raise exception 'E_LINK_INVALID'; end if;
  return json_build_object(
    'agency', (select name from public.agencies where id = s.agency_id),
    'agent',  (select full_name from public.memberships where user_id = s.created_by),
    'expires_at', s.expires_at,
    'items', coalesce((select json_agg(json_build_object(
        'district', p.district, 'street', p.street,
        'house', case when i.agency_object_id is not null then p.house else null end,
        'rooms', p.rooms, 'area_m2', p.area_m2, 'floor', p.floor, 'floors_total', p.floors_total,
        'price_usd', o.price_usd, 'photos', o.photos))
      from public.selection_items i
      join public.agency_objects o on o.id = coalesce(i.agency_object_id, i.network_object_id)
      join market.properties p on p.id = o.property_id
      where i.selection_id = s.id), '[]'::json));
end $$;

-- ---------- Grants ----------
revoke execute on function public.my_objects(), public.network_feed(), public.match_client(uuid),
  public.set_object_photos(uuid, text[]) from public, anon;
grant execute on function public.my_objects(), public.network_feed(), public.match_client(uuid),
  public.object_details(uuid), public.set_object_photos(uuid, text[]) to authenticated;
grant execute on function public.get_selection(text) to anon, authenticated;
