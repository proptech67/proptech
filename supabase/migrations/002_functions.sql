-- =====================================================================
-- Функции (RPC). Всё, что касается зоны A и PII, идёт только через них.
-- =====================================================================

-- ---------- Нормализация и дедуп ----------
create or replace function market.norm_street(s text) returns text
language sql immutable as $$
  select regexp_replace(
           regexp_replace(lower(coalesce(s,'')),
             '\m(вулиця|вул|улица|ул|проспект|просп|пр-т|бульвар|бульв|б-р|провулок|пров|площа|пл)\M\.?', '', 'g'),
           '[^[:alnum:]]', '', 'g')
$$;

create or replace function market.norm_house(h text) returns text
language sql immutable as $$
  select regexp_replace(lower(coalesce(h,'')), '[^[:alnum:]]', '', 'g')
$$;

-- Возвращает лучший кандидат-дубль и уверенность 0..1
create or replace function market.find_match(
  p_street text, p_house text, p_rooms int, p_area numeric, p_floor int, p_phone_hash text default null)
returns table (property_id uuid, confidence numeric)
language sql stable as $$
  select p.id,
         least(1.0,
           0.55                                                   -- улица + дом + комнаты
           + case when p.floor is not null and p.floor = p_floor then 0.25 else 0 end
           + (0.15 * (1 - abs(p.area_m2 - p_area) / 3.0))          -- близость площади
           + case when p_phone_hash is not null and exists (
                    select 1 from pii.contacts c where c.property_id = p.id and c.phone_hash = p_phone_hash)
                  then 0.2 else 0 end
         )::numeric(3,2)
  from market.properties p
  where p.street_norm = market.norm_street(p_street)
    and market.norm_house(p.house) = market.norm_house(p_house)
    and p.rooms = p_rooms
    and abs(p.area_m2 - p_area) <= 3
    and (p.floor is null or p_floor is null or p.floor = p_floor)
  order by abs(p.area_m2 - p_area), p.created_at
  limit 1
$$;

-- ---------- Загрузка с портала (парсер, service_role) ----------
create or replace function market.ingest_listing(
  p_source text, p_source_url text, p_district text, p_street text, p_house text,
  p_floor int, p_floors_total int, p_rooms int, p_area numeric, p_price int,
  p_lat double precision, p_lng double precision, p_phone text,
  p_seen_at timestamptz default now())
returns uuid
language plpgsql security definer set search_path = market, pii, public, extensions as $$
declare
  v_prop uuid; v_listing uuid; v_hash text := case when p_phone is null then null else pii.hash_phone(p_phone) end;
begin
  select m.property_id into v_prop from market.find_match(p_street, p_house, p_rooms, p_area, p_floor, v_hash) m;
  if v_prop is null then
    insert into market.properties (district, street, street_norm, house, floor, floors_total, rooms, area_m2, geom)
    values (p_district, p_street, market.norm_street(p_street), p_house, p_floor, p_floors_total, p_rooms, p_area,
            case when p_lat is null then null else st_setsrid(st_makepoint(p_lng, p_lat),4326)::geography end)
    returning id into v_prop;
  end if;

  select id into v_listing from market.listings where source_url = p_source_url;
  if v_listing is null then
    insert into market.listings (property_id, source, source_url, price_usd, first_seen, last_seen)
    values (v_prop, p_source, p_source_url, p_price, p_seen_at, p_seen_at) returning id into v_listing;
    insert into market.price_history values (v_listing, p_price, p_seen_at);
  else
    update market.listings set last_seen = p_seen_at, status = 'active', removed_at = null,
           price_usd = p_price where id = v_listing;
    if not exists (select 1 from market.price_history h where h.listing_id = v_listing
                   and h.seen_at = (select max(seen_at) from market.price_history where listing_id = v_listing)
                   and h.price_usd = p_price) then
      insert into market.price_history values (v_listing, p_price, p_seen_at);
    end if;
  end if;

  -- телефон: только если не в стоп-листе и ещё не сохранён для объекта
  if v_hash is not null
     and not exists (select 1 from pii.suppression s where s.phone_hash = v_hash)
     and not exists (select 1 from pii.contacts c where c.property_id = v_prop and c.phone_hash = v_hash) then
    insert into pii.contacts (property_id, phone_enc, phone_hash, source)
    values (v_prop, pii.enc(p_phone), v_hash, p_source);
  end if;
  return v_prop;
end $$;

create or replace function market.mark_removed(p_source_url text, p_at timestamptz default now())
returns void language sql security definer set search_path = market, extensions as $$
  update market.listings set status='removed', removed_at = p_at where source_url = p_source_url and status='active'
$$;

-- ---------- Вступление в агентство (демо: по коду) ----------
create or replace function public.join_agency(p_code text, p_full_name text)
returns uuid language plpgsql security definer set search_path = public, extensions as $$
declare v_ag uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select id into v_ag from public.agencies where join_code = upper(trim(p_code));
  if v_ag is null then raise exception 'Неверный код агентства'; end if;
  insert into public.memberships (user_id, agency_id, full_name)
  values (auth.uid(), v_ag, p_full_name)
  on conflict (user_id) do update set agency_id = excluded.agency_id, full_name = excluded.full_name;
  insert into public.events (agency_id, actor, type) values (v_ag, auth.uid(), 'member_joined');
  return v_ag;
end $$;

create or replace function public.me() returns json
language sql stable security definer set search_path = public, extensions as $$
  select json_build_object('user_id', m.user_id, 'full_name', m.full_name, 'role', m.role,
                           'agency_id', a.id, 'agency_name', a.name, 'daily_reveal_limit', a.daily_reveal_limit)
  from public.memberships m join public.agencies a on a.id = m.agency_id
  where m.user_id = auth.uid()
$$;

create or replace function public._require_agency() returns uuid
language plpgsql stable security definer set search_path = public, extensions as $$
declare v uuid := public.current_agency();
begin
  if v is null then raise exception 'Нет агентства'; end if;
  return v;
end $$;

-- ---------- Агент добавляет объект → дедуп → поле видимости ----------
create or replace function public.add_object(
  p_district text, p_street text, p_house text, p_floor int, p_floors_total int,
  p_rooms int, p_area numeric, p_price int, p_exclusive boolean default false,
  p_owner_name text default null, p_owner_phone text default null, p_notes text default null,
  p_source text default 'upload')
returns json language plpgsql security definer set search_path = public, market, pii, extensions as $$
declare
  v_ag uuid := public._require_agency();
  v_prop uuid; v_conf numeric; v_matched boolean := false; v_obj uuid; v_existing boolean := false;
  v_hash text := case when p_owner_phone is null or p_owner_phone = '' then null else pii.hash_phone(p_owner_phone) end;
begin
  select m.property_id, m.confidence into v_prop, v_conf
  from market.find_match(p_street, p_house, p_rooms, p_area, p_floor, v_hash) m;

  if v_prop is not null then
    v_matched := true;
  else
    -- новый факт в зоне A: только параметры объекта, без контактов агентства
    insert into market.properties (district, street, street_norm, house, floor, floors_total, rooms, area_m2)
    values (p_district, p_street, market.norm_street(p_street), p_house, p_floor, p_floors_total, p_rooms, p_area)
    returning id into v_prop;
    v_conf := null;
  end if;

  -- «совпадение» сообщаем только если объект есть на порталах: иначе агентство
  -- могло бы узнать, что такой объект уже внесло другое агентство
  if not exists (select 1 from market.listings l where l.property_id = v_prop) then
    v_matched := false; v_conf := null;
  end if;

  insert into public.visibility_grants (agency_id, property_id, source, granted_by)
  values (v_ag, v_prop, p_source, auth.uid()) on conflict do nothing;

  select id into v_obj from public.agency_objects where agency_id = v_ag and property_id = v_prop;
  if v_obj is not null then
    v_existing := true;
  else
    insert into public.agency_objects (agency_id, property_id, price_usd, exclusive, owner_name, owner_phone, notes, created_by)
    values (v_ag, v_prop, p_price, p_exclusive, p_owner_name, nullif(p_owner_phone,''), p_notes, auth.uid())
    returning id into v_obj;
    insert into public.events (agency_id, actor, type, payload)
    values (v_ag, auth.uid(), 'object_added',
            json_build_object('object_id', v_obj, 'property_id', v_prop, 'exclusive', p_exclusive,
                              'matched', v_matched, 'confidence', v_conf)::jsonb);
  end if;

  return json_build_object(
    'object_id', v_obj, 'property_id', v_prop, 'matched', v_matched, 'confidence', v_conf,
    'already_in_my_base', v_existing,
    'portal_listings', (select count(*) from market.listings l where l.property_id = v_prop),
    'active_listings', (select count(*) from market.listings l where l.property_id = v_prop and l.status='active'));
end $$;

-- ---------- Мои объекты с обогащением из зоны A ----------
create or replace function public.my_objects()
returns table (
  object_id uuid, property_id uuid, district text, street text, house text, floor int, floors_total int,
  rooms int, area_m2 numeric, my_price int, exclusive boolean, published boolean,
  owner_name text, owner_phone text, notes text, added_at timestamptz,
  portal_listings bigint, active_listings bigint, portal_min_price int, portal_max_price int,
  first_seen timestamptz, days_on_market int)
language sql stable security definer set search_path = public, market, extensions as $$
  select o.id, p.id, p.district, p.street, p.house, p.floor, p.floors_total, p.rooms, p.area_m2,
         o.price_usd, o.exclusive, o.published, o.owner_name, o.owner_phone, o.notes, o.created_at,
         (select count(*) from market.listings l where l.property_id = p.id),
         (select count(*) from market.listings l where l.property_id = p.id and l.status = 'active'),
         (select min(l.price_usd) from market.listings l where l.property_id = p.id and l.status='active'),
         (select max(l.price_usd) from market.listings l where l.property_id = p.id and l.status='active'),
         (select min(l.first_seen) from market.listings l where l.property_id = p.id),
         (select (extract(day from now() - min(l.first_seen)))::int from market.listings l where l.property_id = p.id)
  from public.agency_objects o
  join market.properties p on p.id = o.property_id
  where o.agency_id = public.current_agency()
  order by o.created_at desc
$$;

-- ---------- Карточка объекта (только если в поле видимости) ----------
create or replace function public.object_details(p_property_id uuid)
returns json language plpgsql stable security definer set search_path = public, market, pii, extensions as $$
declare v_ag uuid := public._require_agency(); v_lim int;
begin
  if not exists (select 1 from public.visibility_grants g where g.agency_id = v_ag and g.property_id = p_property_id) then
    raise exception 'Объект не в вашем поле видимости';
  end if;
  select daily_reveal_limit into v_lim from public.agencies where id = v_ag;
  return json_build_object(
    'property', (select row_to_json(x) from (select id, district, street, house, floor, floors_total, rooms, area_m2
                  from market.properties where id = p_property_id) x),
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

-- ---------- Открыть телефон с портала: лимит + лог ----------
create or replace function public.reveal_phone(p_property_id uuid)
returns json language plpgsql security definer set search_path = public, market, pii, extensions as $$
declare
  v_ag uuid := public._require_agency(); v_lim int; v_used int; v_c record; v_phones json;
begin
  if not exists (select 1 from public.visibility_grants g where g.agency_id = v_ag and g.property_id = p_property_id) then
    raise exception 'Объект не в вашем поле видимости';
  end if;
  select daily_reveal_limit into v_lim from public.agencies where id = v_ag;
  select count(*) into v_used from pii.reveal_log where user_id = auth.uid() and revealed_at > date_trunc('day', now());
  if v_used >= v_lim then raise exception 'Дневной лимит открытия номеров исчерпан (%)', v_lim; end if;

  select json_agg(json_build_object('phone', pii.dec(c.phone_enc), 'source', c.source)) into v_phones
  from pii.contacts c where c.property_id = p_property_id and c.phone_enc is not null;
  if v_phones is null then raise exception 'Контактов с порталов нет'; end if;

  for v_c in select id from pii.contacts where property_id = p_property_id and phone_enc is not null loop
    insert into pii.reveal_log (agency_id, user_id, contact_id, property_id) values (v_ag, auth.uid(), v_c.id, p_property_id);
  end loop;
  insert into public.events (agency_id, actor, type, payload)
  values (v_ag, auth.uid(), 'phone_revealed', json_build_object('property_id', p_property_id)::jsonb);

  return json_build_object('phones', v_phones, 'reveals_left_today', v_lim - v_used - 1);
end $$;

-- ---------- Зона В: публикация экслюзива в сеть ----------
create or replace function public.publish_object(p_object_id uuid, p_published boolean)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare v_ag uuid := public._require_agency();
begin
  update public.agency_objects set published = p_published
  where id = p_object_id and agency_id = v_ag and exclusive = true;
  if not found then raise exception 'Публиковать в сеть можно только свой экслюзив'; end if;
  insert into public.events (agency_id, actor, type, payload)
  values (v_ag, auth.uid(), case when p_published then 'published' else 'unpublished' end,
          json_build_object('object_id', p_object_id)::jsonb);
end $$;

-- Лента сети: экслюзивы без номера дома и без контактов собственника
create or replace function public.network_feed()
returns table (network_object_id uuid, agency_name text, district text, street text, rooms int,
               area_m2 numeric, floor int, floors_total int, price_usd int, published_at timestamptz, is_mine boolean)
language sql stable security definer set search_path = public, market, extensions as $$
  select o.id, a.name, p.district, p.street, p.rooms, p.area_m2, p.floor, p.floors_total, o.price_usd,
         o.created_at, o.agency_id = public.current_agency()
  from public.agency_objects o
  join public.agencies a on a.id = o.agency_id
  join market.properties p on p.id = o.property_id
  where o.published and o.exclusive and public.current_agency() is not null
  order by o.created_at desc
$$;

create or replace function public.request_cobroke(p_network_object_id uuid, p_message text default null)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare v_ag uuid := public._require_agency(); v_owner uuid;
begin
  select agency_id into v_owner from public.agency_objects where id = p_network_object_id and published;
  if v_owner is null then raise exception 'Объект не опубликован'; end if;
  if v_owner = v_ag then raise exception 'Это ваш объект'; end if;
  -- событие у владельца экслюзива; запрашивающее агентство раскрывает только своё имя
  insert into public.events (agency_id, actor, type, payload)
  values (v_owner, null, 'cobroke_request',
          json_build_object('object_id', p_network_object_id,
                            'from_agency', (select name from public.agencies where id = v_ag),
                            'message', p_message)::jsonb),
         (v_ag, auth.uid(), 'cobroke_requested', json_build_object('object_id', p_network_object_id)::jsonb);
end $$;

-- ---------- Подбор под клиента: свой фонд + экслюзивы сети ----------
create or replace function public.match_client(p_client_id uuid)
returns table (kind text, id uuid, district text, street text, house text, rooms int, area_m2 numeric,
               floor int, price_usd int, agency_name text)
language plpgsql stable security definer set search_path = public, market, extensions as $$
declare v_ag uuid := public._require_agency(); c public.clients;
begin
  select * into c from public.clients cl where cl.id = p_client_id and cl.agency_id = v_ag;
  if c.id is null then raise exception 'Клиент не найден'; end if;
  return query
    select 'own'::text, o.id, p.district, p.street, p.house, p.rooms, p.area_m2, p.floor, o.price_usd, null::text
    from public.agency_objects o join market.properties p on p.id = o.property_id
    where o.agency_id = v_ag
      and (c.rooms is null or p.rooms = any(c.rooms))
      and (c.districts is null or cardinality(c.districts) = 0 or p.district = any(c.districts))
      and (c.budget_max_usd is null or o.price_usd <= c.budget_max_usd)
    union all
    select 'network', o.id, p.district, p.street, null, p.rooms, p.area_m2, p.floor, o.price_usd, a.name
    from public.agency_objects o join market.properties p on p.id = o.property_id
    join public.agencies a on a.id = o.agency_id
    where o.published and o.exclusive and o.agency_id <> v_ag
      and (c.rooms is null or p.rooms = any(c.rooms))
      and (c.districts is null or cardinality(c.districts) = 0 or p.district = any(c.districts))
      and (c.budget_max_usd is null or o.price_usd <= c.budget_max_usd)
    order by 9;
end $$;

-- ---------- Подборка клиенту по ссылке ----------
create or replace function public.create_selection(p_client_id uuid, p_own uuid[], p_network uuid[] default '{}')
returns text language plpgsql security definer set search_path = public, extensions as $$
declare v_ag uuid := public._require_agency(); v_sel uuid; v_token text;
begin
  if not exists (select 1 from public.clients where id = p_client_id and agency_id = v_ag) then
    raise exception 'Клиент не найден';
  end if;
  insert into public.selections (agency_id, client_id, created_by) values (v_ag, p_client_id, auth.uid())
  returning id, token into v_sel, v_token;
  insert into public.selection_items (selection_id, agency_object_id)
    select v_sel, o.id from public.agency_objects o where o.id = any(coalesce(p_own,'{}')) and o.agency_id = v_ag;
  insert into public.selection_items (selection_id, network_object_id)
    select v_sel, o.id from public.agency_objects o where o.id = any(coalesce(p_network,'{}')) and o.published;
  update public.clients set last_activity = now() where id = p_client_id;
  insert into public.events (agency_id, actor, type, payload)
  values (v_ag, auth.uid(), 'selection_sent', json_build_object('client_id', p_client_id, 'selection_id', v_sel)::jsonb);
  return v_token;
end $$;

-- Публичная страница подборки (anon). Без контактов, с именем агента как водяным знаком.
create or replace function public.get_selection(p_token text)
returns json language plpgsql stable security definer set search_path = public, market, extensions as $$
declare s public.selections;
begin
  select * into s from public.selections where token = p_token;
  if s.id is null or s.expires_at < now() then raise exception 'Ссылка недействительна или истекла'; end if;
  return json_build_object(
    'agency', (select name from public.agencies where id = s.agency_id),
    'agent',  (select full_name from public.memberships where user_id = s.created_by),
    'expires_at', s.expires_at,
    'items', coalesce((select json_agg(json_build_object(
        'district', p.district, 'street', p.street,
        'house', case when i.agency_object_id is not null then p.house else null end,
        'rooms', p.rooms, 'area_m2', p.area_m2, 'floor', p.floor, 'floors_total', p.floors_total,
        'price_usd', o.price_usd))
      from public.selection_items i
      join public.agency_objects o on o.id = coalesce(i.agency_object_id, i.network_object_id)
      join market.properties p on p.id = o.property_id
      where i.selection_id = s.id), '[]'::json));
end $$;

-- ---------- GDPR ----------
-- Запрос субъекта на удаление: стоп-лист + стирание. Только service_role (админка).
create or replace function pii.erase_subject(p_phone text)
returns int language plpgsql security definer set search_path = pii, extensions as $$
declare v_hash text := pii.hash_phone(p_phone); n int;
begin
  insert into pii.suppression (phone_hash) values (v_hash) on conflict do nothing;
  delete from pii.contacts where phone_hash = v_hash;
  get diagnostics n = row_count;
  return n;
end $$;

-- Ежедневная очистка по срокам хранения
create or replace function public.run_retention()
returns json language plpgsql security definer set search_path = public, market, pii, extensions as $$
declare a int; b int; c int; d int;
begin
  -- телефоны снятых объявлений: стираем через 30 дней, хэш остаётся
  update pii.contacts ct set phone_enc = null, purged_at = now()
  where ct.phone_enc is not null
    and not exists (select 1 from market.listings l where l.property_id = ct.property_id and l.status = 'active')
    and coalesce((select max(l.removed_at) from market.listings l where l.property_id = ct.property_id), now())
        < now() - interval '30 days';
  get diagnostics a = row_count;
  delete from pii.reveal_log where revealed_at < now() - interval '24 months';
  get diagnostics b = row_count;
  -- клиенты без активности 24 месяца
  delete from public.clients where last_activity < now() - interval '24 months';
  get diagnostics c = row_count;
  delete from public.selections where expires_at < now() - interval '90 days';
  get diagnostics d = row_count;
  return json_build_object('phones_purged', a, 'reveal_logs_deleted', b, 'clients_deleted', c, 'selections_deleted', d);
end $$;

-- ---------- Права на функции ----------
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function
  public.join_agency(text, text), public.me(), public.current_agency(),
  public.add_object(text,text,text,int,int,int,numeric,int,boolean,text,text,text,text),
  public.my_objects(), public.object_details(uuid), public.reveal_phone(uuid),
  public.publish_object(uuid, boolean), public.network_feed(), public.request_cobroke(uuid, text),
  public.match_client(uuid), public.create_selection(uuid, uuid[], uuid[])
to authenticated;
grant execute on function public.get_selection(text) to anon, authenticated;
-- run_retention и pii.erase_subject — только service_role / pg_cron
