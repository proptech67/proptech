-- =====================================================================
-- Real Estate Network — прототип. Схема с тремя зонами данных.
--   Зона A  (schema market)  — общая база объектов. Через API не видна.
--   PII     (schema pii)     — телефоны, зашифрованы, доступ только через RPC с логом.
--   Зона Б  (schema public)  — рабочее пространство агентства, RLS по agency_id.
--   Зона В  (public.network_*) — то, что агентство само опубликовало для сети.
-- Schemas market и pii НЕ добавляются в "Exposed schemas" Supabase API,
-- поэтому клиент физически не может к ним обратиться — только через функции ниже.
-- =====================================================================

create extension if not exists postgis with schema extensions;
create extension if not exists pgcrypto;

create schema if not exists market;
create schema if not exists pii;

revoke all on schema market from public, anon, authenticated;
revoke all on schema pii    from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Зона A: объекты и объявления
-- ---------------------------------------------------------------------
create table market.properties (
  id            uuid primary key default gen_random_uuid(),
  city          text not null default 'Київ',
  district      text not null,
  street        text not null,
  street_norm   text not null,
  house         text not null,
  floor         int,
  floors_total  int,
  rooms         int not null,
  area_m2       numeric(6,1) not null,
  geom          geography(Point, 4326),
  created_at    timestamptz not null default now()
);
create index on market.properties (street_norm, house);
create index on market.properties using gist (geom);

create table market.listings (
  id           uuid primary key default gen_random_uuid(),
  property_id  uuid not null references market.properties(id) on delete cascade,
  source       text not null check (source in ('olx','domria','lun','rieltor','agent')),
  source_url   text,
  price_usd    int not null,
  status       text not null default 'active' check (status in ('active','removed')),
  first_seen   timestamptz not null default now(),
  last_seen    timestamptz not null default now(),
  removed_at   timestamptz
);
create index on market.listings (property_id);

create table market.price_history (
  listing_id uuid not null references market.listings(id) on delete cascade,
  price_usd  int not null,
  seen_at    timestamptz not null default now()
);
create index on market.price_history (listing_id, seen_at);

-- ---------------------------------------------------------------------
-- PII: контакты собственников
-- ---------------------------------------------------------------------
create table pii.settings (k text primary key, v text not null);
-- Ключ шифрования прототипа. В проде: KMS / Supabase Vault, не таблица.
insert into pii.settings values ('phone_key', encode(gen_random_bytes(32),'hex'));

create table pii.contacts (
  id           uuid primary key default gen_random_uuid(),
  property_id  uuid not null references market.properties(id) on delete cascade,
  phone_enc    bytea,              -- null после истечения срока хранения
  phone_hash   text not null,      -- sha256, остаётся для дедупа и стоп-листа
  source       text not null,
  created_at   timestamptz not null default now(),
  purged_at    timestamptz
);
create index on pii.contacts (property_id);
create index on pii.contacts (phone_hash);

create table pii.suppression (           -- стоп-лист: удалённые по запросу субъекта
  phone_hash text primary key,
  added_at   timestamptz not null default now()
);

create table pii.reveal_log (
  id          bigserial primary key,
  agency_id   uuid not null,
  user_id     uuid not null,
  contact_id  uuid not null,
  property_id uuid not null,
  revealed_at timestamptz not null default now()
);
create index on pii.reveal_log (agency_id, revealed_at);

create or replace function pii.hash_phone(p text) returns text
language sql immutable as $$
  select encode(digest(regexp_replace(coalesce(p,''), '\D', '', 'g'), 'sha256'), 'hex')
$$;

create or replace function pii.enc(p text) returns bytea
language sql security definer set search_path = pii, public, extensions as $$
  select pgp_sym_encrypt(p, (select v from pii.settings where k='phone_key'))
$$;

create or replace function pii.dec(b bytea) returns text
language sql security definer set search_path = pii, public, extensions as $$
  select pgp_sym_decrypt(b, (select v from pii.settings where k='phone_key'))
$$;

-- ---------------------------------------------------------------------
-- Зона Б: агентства (public + RLS)
-- ---------------------------------------------------------------------
create table public.agencies (
  id                 uuid primary key default gen_random_uuid(),
  name               text not null,
  join_code          text unique not null,
  daily_reveal_limit int not null default 10,
  created_at         timestamptz not null default now()
);

create table public.memberships (
  user_id    uuid primary key,           -- auth.users.id; один агент = одно агентство
  agency_id  uuid not null references public.agencies(id) on delete cascade,
  full_name  text not null,
  role       text not null default 'agent' check (role in ('agent','admin')),
  created_at timestamptz not null default now()
);

create or replace function public.current_agency() returns uuid
language sql stable security definer set search_path = public, extensions as $$
  select agency_id from public.memberships where user_id = auth.uid()
$$;

-- Поле видимости: какие объекты зоны A агентство видит
create table public.visibility_grants (
  agency_id   uuid not null references public.agencies(id) on delete cascade,
  property_id uuid not null,
  source      text not null check (source in ('upload','import')),
  granted_by  uuid not null,
  granted_at  timestamptz not null default now(),
  primary key (agency_id, property_id)
);

create table public.agency_objects (
  id           uuid primary key default gen_random_uuid(),
  agency_id    uuid not null references public.agencies(id) on delete cascade,
  property_id  uuid not null,
  price_usd    int not null,
  exclusive    boolean not null default false,
  published    boolean not null default false,   -- опубликован в сеть (зона В)
  notes        text,
  owner_name   text,                             -- контакт собственника от агента: только зона Б
  owner_phone  text,
  created_by   uuid not null,
  created_at   timestamptz not null default now(),
  unique (agency_id, property_id)
);

create table public.clients (
  id             uuid primary key default gen_random_uuid(),
  agency_id      uuid not null references public.agencies(id) on delete cascade,
  name           text not null,
  phone          text,
  budget_max_usd int,
  rooms          int[],
  districts      text[],
  notes          text,
  created_by     uuid not null,
  attached_until timestamptz not null default now() + interval '90 days',
  last_activity  timestamptz not null default now(),
  created_at     timestamptz not null default now()
);

create table public.selections (
  id          uuid primary key default gen_random_uuid(),
  agency_id   uuid not null references public.agencies(id) on delete cascade,
  client_id   uuid not null references public.clients(id) on delete cascade,
  token       text unique not null default encode(gen_random_bytes(16),'hex'),
  created_by  uuid not null,
  expires_at  timestamptz not null default now() + interval '14 days',
  created_at  timestamptz not null default now()
);

create table public.selection_items (
  selection_id     uuid not null references public.selections(id) on delete cascade,
  agency_object_id uuid,               -- свой объект
  network_object_id uuid,              -- экслюзив сети (зона В)
  check (agency_object_id is not null or network_object_id is not null)
);

-- Неизменяемый журнал событий (для споров: кто первым внёс, чей клиент)
create table public.events (
  id         bigserial primary key,
  agency_id  uuid not null,
  actor      uuid,
  type       text not null,
  payload    jsonb not null default '{}',
  at         timestamptz not null default now()   -- серверное время
);
create or replace function public.events_immutable() returns trigger
language plpgsql as $$ begin raise exception 'events are append-only'; end $$;
create trigger events_no_update before update or delete on public.events
  for each row execute function public.events_immutable();

-- ---------------------------------------------------------------------
-- RLS — изоляция агентств на уровне базы
-- ---------------------------------------------------------------------
alter table public.agencies          enable row level security;
alter table public.memberships       enable row level security;
alter table public.visibility_grants enable row level security;
alter table public.agency_objects    enable row level security;
alter table public.clients           enable row level security;
alter table public.selections        enable row level security;
alter table public.selection_items   enable row level security;
alter table public.events            enable row level security;

-- Снимаем привилегии по умолчанию и выдаём только нужное
revoke all on all tables in schema public from anon, authenticated;

grant select on public.agencies, public.memberships, public.visibility_grants,
                public.events to authenticated;
grant select, insert, update, delete on public.clients to authenticated;
grant select, update (price_usd, exclusive, notes, owner_name, owner_phone) on public.agency_objects to authenticated;
grant select on public.selections, public.selection_items to authenticated;

create policy own_agency on public.agencies for select to authenticated
  using (id = public.current_agency());
create policy own_members on public.memberships for select to authenticated
  using (agency_id = public.current_agency());
create policy own_grants on public.visibility_grants for select to authenticated
  using (agency_id = public.current_agency());
create policy own_objects_r on public.agency_objects for select to authenticated
  using (agency_id = public.current_agency());
create policy own_objects_u on public.agency_objects for update to authenticated
  using (agency_id = public.current_agency()) with check (agency_id = public.current_agency());
create policy own_clients on public.clients for all to authenticated
  using (agency_id = public.current_agency())
  with check (agency_id = public.current_agency() and created_by = auth.uid());
create policy own_selections on public.selections for select to authenticated
  using (agency_id = public.current_agency());
create policy own_sel_items on public.selection_items for select to authenticated
  using (exists (select 1 from public.selections s where s.id = selection_id
                 and s.agency_id = public.current_agency()));
create policy own_events on public.events for select to authenticated
  using (agency_id = public.current_agency());

-- Ничего из market/pii не доступно напрямую
revoke all on all tables in schema market from anon, authenticated;
revoke all on all tables in schema pii    from anon, authenticated;
