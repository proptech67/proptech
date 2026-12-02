-- Тест изоляции агентств. Запуск: psql -v ON_ERROR_STOP=1 -f 10_isolation_test.sql
-- В Supabase: SQL Editor (выполняется как postgres, роли переключаем вручную).
\set ON_ERROR_STOP 1
\set A '11111111-1111-1111-1111-111111111111'
\set B '22222222-2222-2222-2222-222222222222'

create or replace function pg_temp.as_user(u uuid) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', u::text, false); end $$;

-- Агент A → Primes, агент B → Бета
set role authenticated;
select pg_temp.as_user(:'A'); select public.join_agency('primes', 'Олена (Primes)');
select pg_temp.as_user(:'B'); select public.join_agency('BETA',   'Тарас (Бета)');

-- A добавляет объект, который уже есть на порталах (берём первый из seed)
reset role;
create temp table t_target as
  select p.street, p.house, p.rooms, p.area_m2, p.floor, p.floors_total, p.district, p.id
  from market.properties p
  where exists (select 1 from pii.contacts c where c.property_id = p.id)
    and (select count(*) from market.listings l where l.property_id = p.id) >= 2
  order by p.created_at limit 1;
create temp table t_ag as select id from public.agencies where join_code = 'PRIMES';
grant select on t_target, t_ag to authenticated;

set role authenticated;
select pg_temp.as_user(:'A');
select public.add_object(t.district, replace(t.street,'вул. ','вулиця '), t.house, t.floor, t.floors_total,
                         t.rooms, t.area_m2 + 0.5, 99000, true, 'Ірина', '+380501112233', 'ключі у консьєржа')
       as add_result from t_target t;
select 'A objects' as check, count(*) from public.my_objects();
select public.object_details(id)->'portal_contacts_available' as contacts_available from t_target;
select public.reveal_phone(id)->'reveals_left_today' as reveals_left from t_target;
insert into public.clients (agency_id, name, phone, budget_max_usd, rooms, districts, created_by)
  select public.current_agency(), 'Клієнт A', '+380631234567', 500000, array[rooms], array[district], :'A' from t_target;

-- B не видит ничего из A
select pg_temp.as_user(:'B');
do $$ begin
  if (select count(*) from public.my_objects()) <> 0 then raise exception 'LEAK: B sees A objects'; end if;
  if (select count(*) from public.clients) <> 0 then raise exception 'LEAK: B sees A clients'; end if;
  if (select count(*) from public.agency_objects) <> 0 then raise exception 'LEAK: B reads agency_objects'; end if;
  if (select count(*) from public.visibility_grants) <> 0 then raise exception 'LEAK: B sees A grants'; end if;
  if (select count(*) from public.events where type='object_added') <> 0 then raise exception 'LEAK: B sees A events'; end if;
  raise notice 'OK: B sees nothing of A';
end $$;

-- B не может открыть карточку объекта вне своего поля видимости
do $$ begin
  perform public.object_details((select id from t_target));
  raise exception 'LEAK: B opened property outside visibility';
exception when others then
  if sqlerrm like 'LEAK%' then raise; end if;
  raise notice 'OK: object_details blocked for B (%)', sqlerrm;
end $$;

-- B не может читать зону A и PII напрямую
do $$ begin
  perform 1 from market.properties limit 1;
  raise exception 'LEAK: direct market access';
exception when insufficient_privilege then raise notice 'OK: market schema closed';
end $$;
do $$ begin
  perform 1 from pii.contacts limit 1;
  raise exception 'LEAK: direct pii access';
exception when insufficient_privilege then raise notice 'OK: pii schema closed';
end $$;

-- B не может вставить клиента в чужое агентство
do $$ begin
  insert into public.clients (agency_id, name, created_by)
    values ((select id from t_ag), 'x', '22222222-2222-2222-2222-222222222222');
  raise exception 'LEAK: insert succeeded';
exception when others then
  if sqlerrm like 'LEAK%' then raise; end if;
  raise notice 'OK: cross-agency insert blocked';
end $$;

-- B добавляет тот же объект: видит историю с порталов, но НЕ контакт собственника от A и НЕ факт, что A его добавил
select public.add_object(t.district, t.street, t.house, t.floor, t.floors_total, t.rooms, t.area_m2, 101000)
       ->> 'matched' as b_matched from t_target t;
do $$ declare r record; begin
  select * into r from public.my_objects() limit 1;
  if r.owner_phone is not null then raise exception 'LEAK: B got A owner phone'; end if;
  if exists (select 1 from json_array_elements(public.reveal_phone(r.property_id)->'phones') e
             where e->>'phone' = '+380501112233') then raise exception 'LEAK: A agent phone revealed to B'; end if;
  raise notice 'OK: B sees portal data only, no A private contact';
end $$;

-- Зона В: A публикует экслюзив, B видит его без номера дома
select pg_temp.as_user(:'A');
select public.publish_object((select object_id from public.my_objects() limit 1), true);
select pg_temp.as_user(:'B');
select 'network for B' as check, agency_name, district, street, rooms, price_usd, is_mine from public.network_feed();

-- Подборка по ссылке видна анониму, но без контактов
select pg_temp.as_user(:'A');
create temp table t_tok as
  select public.create_selection((select id from public.clients limit 1),
                                 array(select object_id from public.my_objects())) as token;
reset role; grant select on t_tok to anon; set role anon;
select public.get_selection((select token from t_tok)) as public_selection;
do $$ begin
  perform 1 from public.clients limit 1;
  raise exception 'LEAK: anon reads clients';
exception when insufficient_privilege then raise notice 'OK: anon cannot read clients';
end $$;

-- Журнал событий неизменяем
reset role;
do $$ begin
  update public.events set type = 'x';
  raise exception 'LEAK: events mutable';
exception when others then
  if sqlerrm like 'LEAK%' then raise; end if;
  raise notice 'OK: events append-only';
end $$;

-- Сроки хранения
select public.run_retention() as retention;
select 'ALL TESTS PASSED' as result;
