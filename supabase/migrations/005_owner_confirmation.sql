-- =====================================================================
-- 005: owner confirmation flow, freshness, map, duplicates, platform admin.
-- Run after 004_photos.sql. Safe to re-run (if not exists / create or replace /
-- drop function if exists). If you re-run 002 or 004, run 005 again afterwards.
-- New tables live in hidden schemas (market, pii, platform): none of them is
-- reachable through the REST API, only through the functions below.
-- =====================================================================

create schema if not exists platform;
revoke all on schema platform from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------
-- Status of a property for the whole platform (owner answer / agent call outcome)
create table if not exists market.property_state (
  property_id  uuid primary key references market.properties(id) on delete cascade,
  status       text not null default 'unverified'
               check (status in ('unverified','checking','confirmed','sold','do_not_contact','no_answer')),
  status_at    timestamptz not null default now(),
  verified_at  timestamptz            -- last time the object was confirmed as current
);

-- Agency asked for the owner's contact (hidden: agencies never see who else asked)
create table if not exists pii.contact_requests (
  property_id  uuid not null references market.properties(id) on delete cascade,
  agency_id    uuid not null,
  user_id      uuid not null,
  requested_at timestamptz not null default now(),
  primary key (property_id, agency_id)
);

-- Outbox: one informational message per owner phone per 30 days. No real SMS is sent.
create table if not exists pii.owner_messages (
  id             uuid primary key default gen_random_uuid(),
  property_id    uuid not null references market.properties(id) on delete cascade,
  phone_hash     text not null,
  token          text unique not null default encode(gen_random_bytes(12), 'hex'),
  channel        text not null default 'sms_simulated',
  notice_version text not null,
  created_at     timestamptz not null default now(),
  sent_at        timestamptz,
  opened_at      timestamptz,
  answered_at    timestamptz,
  expires_at     timestamptz not null default now() + interval '30 days'
);
create index if not exists owner_messages_hash on pii.owner_messages (phone_hash, created_at);
create index if not exists owner_messages_prop on pii.owner_messages (property_id);

-- Proof of the owner's answer (Art. 7(1)): time, notice version, choice
create table if not exists pii.owner_responses (
  id             uuid primary key default gen_random_uuid(),
  message_id     uuid not null references pii.owner_messages(id) on delete cascade,
  property_id    uuid not null,
  phone_hash     text not null,
  choice         text not null check (choice in ('allow_all','allow_one','allow_none','sold','do_not_contact')),
  agency_id      uuid,                 -- for allow_one
  notice_version text not null,
  lang           text,
  answered_at    timestamptz not null default now()
);

-- Per-agency consent to see the phone. agency_id null = all agencies.
create table if not exists pii.consent_grants (
  id          bigserial primary key,
  property_id uuid not null,
  phone_hash  text not null,
  agency_id   uuid,
  response_id uuid not null references pii.owner_responses(id) on delete cascade,
  granted_at  timestamptz not null default now(),
  revoked_at  timestamptz
);
create index if not exists consent_grants_prop on pii.consent_grants (property_id, phone_hash);

-- Agent call outcomes (one tap after a call)
create table if not exists market.call_outcomes (
  id          bigserial primary key,
  property_id uuid not null references market.properties(id) on delete cascade,
  agency_id   uuid not null,
  user_id     uuid not null,
  outcome     text not null check (outcome in ('actual','sold','price_changed')),
  price_usd   int,
  at          timestamptz not null default now()
);

-- Platform team (separate flag, not an agency role)
create table if not exists platform.admins (
  user_id  uuid primary key,
  added_at timestamptz not null default now()
);

insert into pii.settings values ('notice_version', 'v1-2026-12') on conflict (k) do nothing;
insert into pii.settings values ('demo_mode', 'on') on conflict (k) do nothing;   -- shows simulated SMS link in UI

revoke all on all tables in schema market   from anon, authenticated;
revoke all on all tables in schema pii      from anon, authenticated;
revoke all on all tables in schema platform from anon, authenticated;

-- ---------------------------------------------------------------------
-- Helpers (not callable from the API: schemas are not exposed)
-- ---------------------------------------------------------------------
create or replace function market.status_of(p uuid) returns text
language sql stable security definer set search_path = market, pii, public, extensions as $$
  select case
    when s.status = 'checking' and not exists (
           select 1 from pii.owner_messages m
           where m.property_id = p and m.answered_at is null and m.created_at > now() - interval '7 days')
         and not exists (
           select 1 from pii.owner_messages m join pii.contacts c on c.phone_hash = m.phone_hash
           where c.property_id = p and m.answered_at is null and m.created_at > now() - interval '7 days')
      then 'no_answer'
    else coalesce(s.status, 'unverified') end
  from (select (select st.status from market.property_state st where st.property_id = p) as status) s
$$;

-- fresh: confirmed or seen on a portal within 14 days; needs_check: within 45; else stale
create or replace function market.freshness_of(p uuid, p_extra timestamptz default null) returns text
language sql stable security definer set search_path = market, public, extensions as $$
  select case when b is null then 'stale'
              when b > now() - interval '14 days' then 'fresh'
              when b > now() - interval '45 days' then 'needs_check'
              else 'stale' end
  from (select greatest(
          (select st.verified_at from market.property_state st where st.property_id = p),
          (select max(l.last_seen) from market.listings l where l.property_id = p and l.status = 'active'),
          p_extra) as b) x
$$;

create or replace function market.fresh_rank(f text) returns int language sql immutable as $$
  select case f when 'fresh' then 0 when 'needs_check' then 1 else 2 end
$$;

create or replace function market.set_status(p uuid, s text, verified boolean default false) returns void
language sql security definer set search_path = market, public, extensions as $$
  insert into market.property_state (property_id, status, status_at, verified_at)
  values (p, s, now(), case when verified then now() end)
  on conflict (property_id) do update set status = excluded.status, status_at = now(),
    verified_at = case when verified then now() else market.property_state.verified_at end
$$;

-- Plausible coordinates when a property has none (agent-added objects): district centre + small offset
create or replace function market.coords_of(p market.properties) returns double precision[]
language sql stable as $$
  select case when p.geom is not null
    then array[extensions.st_y(p.geom::extensions.geometry), extensions.st_x(p.geom::extensions.geometry)]
    else (select array[c[1] + ((('x' || substr(md5(p.id::text), 1, 4))::bit(16)::int) / 65535.0 - 0.5) * 0.012,
                       c[2] + ((('x' || substr(md5(p.id::text), 5, 4))::bit(16)::int) / 65535.0 - 0.5) * 0.018]
          from (select case p.district
            when 'Печерський' then array[50.427, 30.540] when 'Шевченківський' then array[50.452, 30.500]
            when 'Голосіївський' then array[50.395, 30.508] when 'Оболонський' then array[50.505, 30.505]
            when 'Дарницький' then array[50.401, 30.620] when 'Дніпровський' then array[50.452, 30.610]
            when 'Солом''янський' then array[50.437, 30.462] when 'Подільський' then array[50.466, 30.510]
            else array[50.450, 30.523] end as c) d) end
$$;

create or replace function public.is_platform_admin() returns boolean
language sql stable security definer set search_path = public, platform, extensions as $$
  select exists (select 1 from platform.admins a where a.user_id = auth.uid())
$$;

-- ---------------------------------------------------------------------
-- Agency: request owner contact
-- ---------------------------------------------------------------------
create or replace function public.request_contact(p_property_id uuid)
returns json language plpgsql security definer set search_path = public, market, pii, extensions as $$
declare
  v_ag uuid := public._require_agency(); v_status text; v_c record; v_ver text; v_any boolean := false;
begin
  if not exists (select 1 from public.visibility_grants g where g.agency_id = v_ag and g.property_id = p_property_id) then
    raise exception 'E_NOT_FOUND';
  end if;
  v_status := market.status_of(p_property_id);
  if v_status = 'sold' then raise exception 'E_SOLD'; end if;
  if v_status = 'do_not_contact' then raise exception 'E_DO_NOT_CONTACT'; end if;
  if not exists (select 1 from pii.contacts c where c.property_id = p_property_id and c.phone_enc is not null) then
    raise exception 'E_NO_PORTAL_CONTACTS';
  end if;

  insert into pii.contact_requests (property_id, agency_id, user_id) values (p_property_id, v_ag, auth.uid())
  on conflict do nothing;
  if found then
    insert into public.events (agency_id, actor, type, payload)
    values (v_ag, auth.uid(), 'contact_requested', json_build_object('property_id', p_property_id)::jsonb);
  end if;

  select v into v_ver from pii.settings where k = 'notice_version';
  -- one message per owner phone per 30 days, however many agencies ask
  for v_c in select distinct c.phone_hash from pii.contacts c
             where c.property_id = p_property_id and c.phone_enc is not null loop
    if not exists (select 1 from pii.suppression s where s.phone_hash = v_c.phone_hash)
       and not exists (select 1 from pii.owner_messages m where m.phone_hash = v_c.phone_hash
                       and m.created_at > now() - interval '30 days') then
      insert into pii.owner_messages (property_id, phone_hash, notice_version, sent_at)
      values (p_property_id, v_c.phone_hash, v_ver, now());   -- "sent" by the simulated gateway
      v_any := true;
    end if;
  end loop;

  -- an already confirmed object keeps its status (and consents) until the owner answers again
  if (v_any and v_status <> 'confirmed') or v_status = 'unverified' then
    perform market.set_status(p_property_id, 'checking');
  end if;
  return json_build_object('status', market.status_of(p_property_id));
end $$;

-- Demo only: the simulated SMS for this object, if my agency asked for the contact
create or replace function public.demo_outbox(p_property_id uuid)
returns json language plpgsql stable security definer set search_path = public, pii, extensions as $$
declare v_ag uuid := public._require_agency();
begin
  if coalesce((select v from pii.settings where k = 'demo_mode'), 'off') <> 'on' then return '[]'::json; end if;
  if not exists (select 1 from pii.contact_requests r where r.agency_id = v_ag and r.property_id = p_property_id) then
    return '[]'::json;
  end if;
  return coalesce((select json_agg(json_build_object('token', m.token, 'created_at', m.created_at,
           'answered', m.answered_at is not null) order by m.created_at desc)
         from pii.owner_messages m where m.property_id = p_property_id), '[]'::json);
end $$;

-- ---------------------------------------------------------------------
-- Owner: public page /o/:token (no login)
-- ---------------------------------------------------------------------
create or replace function public.owner_page(p_token text)
returns json language plpgsql security definer set search_path = public, market, pii, extensions as $$
declare m pii.owner_messages; v_last pii.owner_responses;
begin
  select * into m from pii.owner_messages where token = p_token;
  if m.id is null or m.expires_at < now() then raise exception 'E_LINK_INVALID'; end if;
  if m.opened_at is null then update pii.owner_messages set opened_at = now() where id = m.id; end if;
  select * into v_last from pii.owner_responses r where r.message_id = m.id order by r.answered_at desc limit 1;
  return json_build_object(
    'notice_version', m.notice_version,
    'sent_at', m.sent_at,
    'property', (select json_build_object('district', p.district, 'street', p.street, 'house', p.house,
                   'rooms', p.rooms, 'area_m2', p.area_m2, 'floor', p.floor, 'floors_total', p.floors_total)
                 from market.properties p where p.id = m.property_id),
    'sources', coalesce((select json_agg(distinct l.source) from market.listings l where l.property_id = m.property_id), '[]'::json),
    'agencies', coalesce((select json_agg(json_build_object('id', a.id, 'name', a.name) order by a.name)
                 from pii.contact_requests r join public.agencies a on a.id = r.agency_id
                 where r.property_id = m.property_id), '[]'::json),
    'answer', case when v_last.id is null then null
              else json_build_object('choice', v_last.choice, 'agency_id', v_last.agency_id, 'at', v_last.answered_at) end);
end $$;

create or replace function public.owner_answer(p_token text, p_choice text, p_agency_id uuid default null, p_lang text default null)
returns json language plpgsql security definer set search_path = public, market, pii, extensions as $$
declare m pii.owner_messages; v_resp uuid;
begin
  select * into m from pii.owner_messages where token = p_token;
  if m.id is null or m.expires_at < now() then raise exception 'E_LINK_INVALID'; end if;
  if p_choice not in ('allow_all','allow_one','allow_none','sold','do_not_contact') then raise exception 'E_BAD_CHOICE'; end if;
  if p_choice = 'allow_one' and not exists (select 1 from pii.contact_requests r
       where r.property_id = m.property_id and r.agency_id = p_agency_id) then
    raise exception 'E_BAD_CHOICE';
  end if;

  insert into pii.owner_responses (message_id, property_id, phone_hash, choice, agency_id, notice_version, lang)
  values (m.id, m.property_id, m.phone_hash, p_choice, case when p_choice = 'allow_one' then p_agency_id end,
          m.notice_version, left(p_lang, 5))
  returning id into v_resp;
  update pii.owner_messages set answered_at = now(), opened_at = coalesce(opened_at, now()) where id = m.id;

  -- latest answer wins: earlier consents for this phone + object are revoked
  update pii.consent_grants set revoked_at = now()
  where property_id = m.property_id and phone_hash = m.phone_hash and revoked_at is null;

  if p_choice = 'allow_all' then
    insert into pii.consent_grants (property_id, phone_hash, agency_id, response_id) values (m.property_id, m.phone_hash, null, v_resp);
    perform market.set_status(m.property_id, 'confirmed', true);
  elsif p_choice = 'allow_one' then
    insert into pii.consent_grants (property_id, phone_hash, agency_id, response_id) values (m.property_id, m.phone_hash, p_agency_id, v_resp);
    perform market.set_status(m.property_id, 'confirmed', true);
  elsif p_choice = 'allow_none' then
    perform market.set_status(m.property_id, 'confirmed', true);
  elsif p_choice = 'sold' then
    perform market.set_status(m.property_id, 'sold', true);
    update pii.contacts set phone_enc = null, purged_at = now() where property_id = m.property_id and phone_enc is not null;
  else -- do_not_contact: stop-list, phone erased, hash kept so the number is never re-collected
    insert into pii.suppression (phone_hash) values (m.phone_hash) on conflict do nothing;
    update pii.contacts set phone_enc = null, purged_at = now() where phone_hash = m.phone_hash and phone_enc is not null;
    perform market.set_status(m.property_id, 'do_not_contact');
  end if;
  return json_build_object('ok', true, 'choice', p_choice);
end $$;

-- ---------------------------------------------------------------------
-- Reveal phone: only with the owner's consent for my agency (daily limit stays)
-- ---------------------------------------------------------------------
create or replace function public.reveal_phone(p_property_id uuid)
returns json language plpgsql security definer set search_path = public, market, pii, extensions as $$
declare
  v_ag uuid := public._require_agency(); v_lim int; v_used int; v_c record; v_phones json;
begin
  if not exists (select 1 from public.visibility_grants g where g.agency_id = v_ag and g.property_id = p_property_id) then
    raise exception 'E_NOT_FOUND';
  end if;
  select daily_reveal_limit into v_lim from public.agencies where id = v_ag;
  select count(*) into v_used from pii.reveal_log where user_id = auth.uid() and revealed_at > date_trunc('day', now());
  if v_used >= v_lim then raise exception 'E_REVEAL_LIMIT:%', v_lim; end if;
  if market.status_of(p_property_id) <> 'confirmed' then raise exception 'E_NO_CONSENT'; end if;

  select json_agg(json_build_object('phone', pii.dec(c.phone_enc), 'source', c.source)) into v_phones
  from pii.contacts c
  where c.property_id = p_property_id and c.phone_enc is not null
    and exists (select 1 from pii.consent_grants g where g.property_id = p_property_id and g.phone_hash = c.phone_hash
                and g.revoked_at is null and (g.agency_id is null or g.agency_id = v_ag));
  if v_phones is null then raise exception 'E_NO_CONSENT'; end if;

  for v_c in select c.id from pii.contacts c
             where c.property_id = p_property_id and c.phone_enc is not null
               and exists (select 1 from pii.consent_grants g where g.property_id = p_property_id and g.phone_hash = c.phone_hash
                           and g.revoked_at is null and (g.agency_id is null or g.agency_id = v_ag)) loop
    insert into pii.reveal_log (agency_id, user_id, contact_id, property_id) values (v_ag, auth.uid(), v_c.id, p_property_id);
  end loop;
  insert into public.events (agency_id, actor, type, payload)
  values (v_ag, auth.uid(), 'phone_revealed', json_build_object('property_id', p_property_id)::jsonb);
  return json_build_object('phones', v_phones, 'reveals_left_today', v_lim - v_used - 1);
end $$;

-- One-tap outcome after a call (only after my agency had the phone)
create or replace function public.report_call(p_property_id uuid, p_outcome text, p_price int default null)
returns json language plpgsql security definer set search_path = public, market, pii, extensions as $$
declare v_ag uuid := public._require_agency();
begin
  if not exists (select 1 from public.visibility_grants g where g.agency_id = v_ag and g.property_id = p_property_id) then
    raise exception 'E_NOT_FOUND';
  end if;
  if p_outcome not in ('actual','sold','price_changed') then raise exception 'E_BAD_CHOICE'; end if;
  if not exists (select 1 from pii.reveal_log r where r.agency_id = v_ag and r.property_id = p_property_id
                 and r.revealed_at > now() - interval '30 days')
     and not exists (select 1 from public.agency_objects o where o.agency_id = v_ag and o.property_id = p_property_id
                     and o.owner_phone is not null) then
    raise exception 'E_NO_CALL';
  end if;
  insert into market.call_outcomes (property_id, agency_id, user_id, outcome, price_usd)
  values (p_property_id, v_ag, auth.uid(), p_outcome, case when p_outcome = 'price_changed' then p_price end);
  if p_outcome = 'sold' then
    perform market.set_status(p_property_id, 'sold', true);
  else
    update market.property_state set verified_at = now() where property_id = p_property_id;
    if not found then
      insert into market.property_state (property_id, status, verified_at) values (p_property_id, 'unverified', now());
    end if;
  end if;
  if p_outcome = 'price_changed' and p_price is not null then
    update public.agency_objects set price_usd = p_price where agency_id = v_ag and property_id = p_property_id;
  end if;
  insert into public.events (agency_id, actor, type, payload)
  values (v_ag, auth.uid(), 'call_outcome', json_build_object('property_id', p_property_id, 'outcome', p_outcome)::jsonb);
  return json_build_object('status', market.status_of(p_property_id), 'freshness', market.freshness_of(p_property_id));
end $$;

-- ---------------------------------------------------------------------
-- My objects / object card / matching: + owner status + freshness
-- ---------------------------------------------------------------------
drop function if exists public.my_objects();
create function public.my_objects()
returns table (
  object_id uuid, property_id uuid, district text, street text, house text, floor int, floors_total int,
  rooms int, area_m2 numeric, my_price int, exclusive boolean, published boolean,
  owner_name text, owner_phone text, notes text, added_at timestamptz,
  portal_listings bigint, active_listings bigint, portal_min_price int, portal_max_price int,
  first_seen timestamptz, days_on_market int, photos text[], owner_status text, freshness text)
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
                                        then o.created_at end)
  from public.agency_objects o
  join market.properties p on p.id = o.property_id
  where o.agency_id = public.current_agency()
  order by o.created_at desc
$$;

create or replace function public.object_details(p_property_id uuid)
returns json language plpgsql stable security definer set search_path = public, market, pii, extensions as $$
declare v_ag uuid := public._require_agency(); v_lim int; v_status text;
begin
  if not exists (select 1 from public.visibility_grants g where g.agency_id = v_ag and g.property_id = p_property_id) then
    raise exception 'E_NOT_FOUND';
  end if;
  select daily_reveal_limit into v_lim from public.agencies where id = v_ag;
  v_status := market.status_of(p_property_id);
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
                  where r.user_id = auth.uid() and r.revealed_at > date_trunc('day', now())),
    'owner_status', v_status,
    'freshness', market.freshness_of(p_property_id,
                  (select o.created_at from public.agency_objects o where o.agency_id = v_ag and o.property_id = p_property_id
                   and not exists (select 1 from market.listings l where l.property_id = p_property_id))),
    'verified_at', (select st.verified_at from market.property_state st where st.property_id = p_property_id),
    'i_requested', exists (select 1 from pii.contact_requests r where r.agency_id = v_ag and r.property_id = p_property_id),
    'can_reveal', v_status = 'confirmed' and exists (select 1 from pii.consent_grants g join pii.contacts c
                  on c.property_id = g.property_id and c.phone_hash = g.phone_hash and c.phone_enc is not null
                  where g.property_id = p_property_id and g.revoked_at is null and (g.agency_id is null or g.agency_id = v_ag)),
    'i_revealed', exists (select 1 from pii.reveal_log r where r.agency_id = v_ag and r.property_id = p_property_id
                  and r.revealed_at > now() - interval '30 days')
  );
end $$;

drop function if exists public.match_client(uuid);
create function public.match_client(p_client_id uuid)
returns table (kind text, id uuid, district text, street text, house text, rooms int, area_m2 numeric,
               floor int, price_usd int, agency_name text, photo text, freshness text, property_id uuid)
language plpgsql stable security definer set search_path = public, market, extensions as $$
declare v_ag uuid := public._require_agency(); c public.clients;
begin
  select * into c from public.clients cl where cl.id = p_client_id and cl.agency_id = v_ag;
  if c.id is null then raise exception 'E_CLIENT_NOT_FOUND'; end if;
  return query
    select x.* from (
      select 'own'::text as kind, o.id, p.district, p.street, p.house, p.rooms, p.area_m2, p.floor, o.price_usd,
             null::text as agency_name, o.photos[1] as photo,
             market.freshness_of(p.id, case when not exists (select 1 from market.listings l where l.property_id = p.id)
                                            then o.created_at end) as freshness,
             p.id as property_id
      from public.agency_objects o join market.properties p on p.id = o.property_id
      where o.agency_id = v_ag
        and market.status_of(p.id) <> 'sold'
        and (c.rooms is null or p.rooms = any(c.rooms))
        and (c.districts is null or cardinality(c.districts) = 0 or p.district = any(c.districts))
        and (c.budget_max_usd is null or o.price_usd <= c.budget_max_usd)
      union all
      select 'network', o.id, p.district, p.street, null, p.rooms, p.area_m2, p.floor, o.price_usd, a.name, o.photos[1],
             market.freshness_of(p.id, o.created_at), null::uuid
      from public.agency_objects o join market.properties p on p.id = o.property_id
      join public.agencies a on a.id = o.agency_id
      where o.published and o.exclusive and o.agency_id <> v_ag
        and market.status_of(p.id) <> 'sold'
        and (c.rooms is null or p.rooms = any(c.rooms))
        and (c.districts is null or cardinality(c.districts) = 0 or p.district = any(c.districts))
        and (c.budget_max_usd is null or o.price_usd <= c.budget_max_usd)
    ) x
    order by market.fresh_rank(x.freshness), x.price_usd;
end $$;

-- ---------------------------------------------------------------------
-- Map: my visible objects with coordinates
-- ---------------------------------------------------------------------
create or replace function public.map_objects()
returns table (property_id uuid, lat double precision, lng double precision, district text, street text, house text,
               rooms int, area_m2 numeric, price_usd int, exclusive boolean, photo text, owner_status text, freshness text)
language sql stable security definer set search_path = public, market, extensions as $$
  select p.id, (market.coords_of(p))[1], (market.coords_of(p))[2], p.district, p.street, p.house, p.rooms, p.area_m2,
         coalesce(o.price_usd, (select min(l.price_usd) from market.listings l where l.property_id = p.id and l.status = 'active')),
         coalesce(o.exclusive, false), o.photos[1], market.status_of(p.id),
         market.freshness_of(p.id, case when not exists (select 1 from market.listings l where l.property_id = p.id)
                                        then o.created_at end)
  from public.visibility_grants g
  join market.properties p on p.id = g.property_id
  left join public.agency_objects o on o.agency_id = g.agency_id and o.property_id = p.id
  where g.agency_id = public.current_agency()
$$;

-- ---------------------------------------------------------------------
-- Duplicates: one property's listings across portals
-- ---------------------------------------------------------------------
create or replace function public.object_duplicates(p_property_id uuid)
returns json language plpgsql stable security definer set search_path = public, market, extensions as $$
declare v_ag uuid := public._require_agency();
begin
  if not exists (select 1 from public.visibility_grants g where g.agency_id = v_ag and g.property_id = p_property_id) then
    raise exception 'E_NOT_FOUND';
  end if;
  return json_build_object(
    'property', (select json_build_object('id', p.id, 'district', p.district, 'street', p.street, 'house', p.house,
                   'rooms', p.rooms, 'area_m2', p.area_m2, 'floor', p.floor, 'floors_total', p.floors_total)
                 from market.properties p where p.id = p_property_id),
    'my_price', (select o.price_usd from public.agency_objects o where o.agency_id = v_ag and o.property_id = p_property_id),
    'listings', coalesce((select json_agg(json_build_object(
                   'source', l.source, 'url', l.source_url, 'price_usd', l.price_usd, 'status', l.status,
                   'first_seen', l.first_seen, 'last_seen', l.last_seen,
                   'first_price', (select h.price_usd from market.price_history h where h.listing_id = l.id order by h.seen_at limit 1))
                   order by l.price_usd)
                 from market.listings l where l.property_id = p_property_id), '[]'::json),
    'min_price', (select min(price_usd) from market.listings where property_id = p_property_id and status = 'active'),
    'max_price', (select max(price_usd) from market.listings where property_id = p_property_id and status = 'active'));
end $$;

-- ---------------------------------------------------------------------
-- Platform admin dashboard: aggregates only, no client or owner PII
-- ---------------------------------------------------------------------
create or replace function public.admin_dashboard()
returns json language plpgsql stable security definer set search_path = public, market, pii, platform, extensions as $$
begin
  if not public.is_platform_admin() then raise exception 'E_FORBIDDEN'; end if;
  return json_build_object(
    'agencies', coalesce((select json_agg(x order by x.name) from (
        select a.name,
          (select count(*) from public.memberships m where m.agency_id = a.id) as agents,
          (select count(*) from public.agency_objects o where o.agency_id = a.id) as objects,
          (select count(*) from public.agency_objects o where o.agency_id = a.id and o.exclusive) as exclusives,
          (select count(*) from public.agency_objects o where o.agency_id = a.id and o.published) as in_network,
          (select count(*) from public.clients c where c.agency_id = a.id) as clients,
          (select count(*) from public.selections s where s.agency_id = a.id) as selections,
          (select count(*) from pii.reveal_log r where r.agency_id = a.id and r.revealed_at > now() - interval '7 days') as reveals_7d,
          (select count(*) from pii.reveal_log r where r.agency_id = a.id and r.revealed_at > now() - interval '30 days') as reveals_30d,
          (select count(*) from pii.contact_requests r where r.agency_id = a.id) as contact_requests,
          (select count(*) from public.events e where e.agency_id = a.id and e.type = 'cobroke_requested') as cobroke_requests
        from public.agencies a) x), '[]'::json),
    'totals', json_build_object(
        'agencies', (select count(*) from public.agencies),
        'agents', (select count(*) from public.memberships),
        'properties', (select count(*) from market.properties),
        'listings', (select count(*) from market.listings),
        'active_listings', (select count(*) from market.listings where status = 'active'),
        'agency_objects', (select count(*) from public.agency_objects),
        'clients', (select count(*) from public.clients),
        'selections', (select count(*) from public.selections),
        'reveals_30d', (select count(*) from pii.reveal_log where revealed_at > now() - interval '30 days'),
        'stored_phones', (select count(*) from pii.contacts where phone_enc is not null),
        'stop_list', (select count(*) from pii.suppression)),
    'funnel', json_build_object(
        'requested', (select count(*) from pii.contact_requests),
        'sent', (select count(*) from pii.owner_messages where sent_at is not null),
        'opened', (select count(*) from pii.owner_messages where opened_at is not null),
        'confirmed', (select count(*) from pii.owner_messages m where exists (select 1 from pii.owner_responses r
                       where r.message_id = m.id and r.choice in ('allow_all','allow_one','allow_none')
                       and r.answered_at = (select max(r2.answered_at) from pii.owner_responses r2 where r2.message_id = m.id))),
        'sold', (select count(*) from pii.owner_messages m where exists (select 1 from pii.owner_responses r
                       where r.message_id = m.id and r.choice = 'sold'
                       and r.answered_at = (select max(r2.answered_at) from pii.owner_responses r2 where r2.message_id = m.id))),
        'stop', (select count(*) from pii.owner_messages m where exists (select 1 from pii.owner_responses r
                       where r.message_id = m.id and r.choice = 'do_not_contact'
                       and r.answered_at = (select max(r2.answered_at) from pii.owner_responses r2 where r2.message_id = m.id))),
        'no_answer', (select count(*) from pii.owner_messages where answered_at is null and created_at < now() - interval '7 days'),
        'pending', (select count(*) from pii.owner_messages where answered_at is null and created_at >= now() - interval '7 days')),
    'statuses', coalesce((select json_object_agg(s, n) from (
        select market.status_of(p.id) s, count(*) n from market.properties p group by 1) y), '{}'::json),
    'daily', coalesce((select json_agg(z order by z.day) from (
        select d::date as day,
          (select count(*) from public.events e where e.at::date = d::date and e.type = 'phone_revealed') as reveals,
          (select count(*) from public.events e where e.at::date = d::date and e.type = 'contact_requested') as requests,
          (select count(*) from public.events e where e.at::date = d::date and e.type = 'selection_sent') as selections,
          (select count(*) from public.events e where e.at::date = d::date and e.type = 'object_added') as objects
        from generate_series((current_date - 13)::timestamp, current_date::timestamp, interval '1 day') d) z), '[]'::json),
    'events', coalesce((select json_agg(w order by w.at desc) from (
        select * from (
          select e.at, e.type, a.name as agency from public.events e join public.agencies a on a.id = e.agency_id
          union all select m.sent_at, 'owner_message_sent', null from pii.owner_messages m where m.sent_at is not null
          union all select m.opened_at, 'owner_page_opened', null from pii.owner_messages m where m.opened_at is not null
          union all select r.answered_at, 'owner_answered:' || r.choice, null from pii.owner_responses r
        ) u order by u.at desc limit 40) w), '[]'::json)
  );
end $$;

-- ---------------------------------------------------------------------
-- Retention: + no_answer after 7 days, unrequested phones purged after 30 days
-- ---------------------------------------------------------------------
create or replace function public.run_retention()
returns json language plpgsql security definer set search_path = public, market, pii, extensions as $$
declare a int; b int; c int; d int; e int; f int; g int;
begin
  update pii.contacts ct set phone_enc = null, purged_at = now()
  where ct.phone_enc is not null
    and not exists (select 1 from market.listings l where l.property_id = ct.property_id and l.status = 'active')
    and coalesce((select max(l.removed_at) from market.listings l where l.property_id = ct.property_id), now())
        < now() - interval '30 days';
  get diagnostics a = row_count;
  delete from pii.reveal_log where revealed_at < now() - interval '24 months';
  get diagnostics b = row_count;
  delete from public.clients where last_activity < now() - interval '24 months';
  get diagnostics c = row_count;
  delete from public.selections where expires_at < now() - interval '90 days';
  get diagnostics d = row_count;
  -- no reply in 7 days -> no_answer (agencies get the portal link only)
  update market.property_state st set status = 'no_answer', status_at = now()
  where st.status = 'checking' and market.status_of(st.property_id) = 'no_answer';
  get diagnostics e = row_count;
  -- phones nobody asked for: erased 30 days after collection (hash kept for dedup / stop-list)
  update pii.contacts ct set phone_enc = null, purged_at = now()
  where ct.phone_enc is not null and ct.created_at < now() - interval '30 days'
    and not exists (select 1 from pii.contact_requests r where r.property_id = ct.property_id);
  get diagnostics f = row_count;
  -- asked but never answered: erased 30 days after the message
  update pii.contacts ct set phone_enc = null, purged_at = now()
  where ct.phone_enc is not null
    and exists (select 1 from pii.owner_messages m where m.phone_hash = ct.phone_hash and m.answered_at is null
                and m.created_at < now() - interval '30 days')
    and not exists (select 1 from pii.consent_grants gr where gr.phone_hash = ct.phone_hash and gr.revoked_at is null);
  get diagnostics g = row_count;
  -- proof of answers kept 36 months
  delete from pii.owner_responses where answered_at < now() - interval '36 months';
  return json_build_object('phones_purged', a, 'reveal_logs_deleted', b, 'clients_deleted', c, 'selections_deleted', d,
                           'no_answer', e, 'unrequested_phones_purged', f, 'unanswered_phones_purged', g);
end $$;

-- ---------------------------------------------------------------------
-- Grants (Supabase grants EXECUTE on new functions to anon by default: revoke first)
-- ---------------------------------------------------------------------
revoke execute on function
  public.is_platform_admin(), public.request_contact(uuid), public.demo_outbox(uuid),
  public.owner_page(text), public.owner_answer(text, text, uuid, text), public.reveal_phone(uuid),
  public.report_call(uuid, text, int), public.my_objects(), public.object_details(uuid), public.match_client(uuid),
  public.map_objects(), public.object_duplicates(uuid), public.admin_dashboard(), public.run_retention()
from public, anon, authenticated;
grant execute on function
  public.is_platform_admin(), public.request_contact(uuid), public.demo_outbox(uuid), public.reveal_phone(uuid),
  public.report_call(uuid, text, int), public.my_objects(), public.object_details(uuid), public.match_client(uuid),
  public.map_objects(), public.object_duplicates(uuid), public.admin_dashboard()
to authenticated;
grant execute on function public.owner_page(text), public.owner_answer(text, text, uuid, text) to anon, authenticated;
