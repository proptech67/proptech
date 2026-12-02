"""Demo data for the live prototype.

- 3 demo agents (one per agency) + 10 own listings with photos (some exclusives published to the network)
- 1 platform admin (admin@proptech-demo.test, separate flag, not an agency member)
- 18 portal-only properties (2-4 portal listings each, different prices) with fake owner phones +38050000xxxx,
  imported by the agencies; owner statuses: unverified / checking / confirmed / sold / do_not_contact / no_answer
- ~8 clients per agency (fake names and phones); a few per-client object statuses (interested / viewing / offered)
- plausible Kyiv coordinates for properties that have none (agent-added objects)

Usage: SB=https://<project>.supabase.co ANON=<anon key> SUPABASE_ACCESS_TOKEN=<pat> SB_REF=<project ref> \
       python3 supabase/seed/demo_listings.py
The access token is used only for the service-side steps (portal ingest, admin flag, coordinates, backdating
one "no answer" request) through the Supabase Management API SQL endpoint.
Idempotent: re-running signs in instead of signing up, add_object dedups, ingest is keyed by listing URL,
status flows only run for objects that are still unverified, clients are added by name once.
Photos: Unsplash (Unsplash License, free to use), direct images.unsplash.com URLs.
"""
import os, requests, random

SB = os.environ['SB']; ANON = os.environ['ANON']
H = {'apikey': ANON, 'Content-Type': 'application/json'}
PASSWORD = 'Demo-Pass-2026!'
USERS = {
    'PRIMES': ('demo.primes@proptech-demo.test', 'Олена (Primes)'),
    'BETA':   ('demo.beta@proptech-demo.test',   'Тарас (Бета)'),
    'GAMMA':  ('demo.gamma@proptech-demo.test',  'Андрій (Kyiv Home)'),
}

def img(i): return f'https://images.unsplash.com/photo-{i}?w=1200&q=80&auto=format&fit=crop'

# (agency, district, street, house, floor, floors_total, rooms, area, price, exclusive, publish, owner, phone, photos)
OBJECTS = [
    ('PRIMES', 'Печерський', 'вул. Михайла Грушевського', '9', 7, 9, 3, 96, 245000, True, True,
     'Марина К.', '+380671230001', ['1564078516393-cf04bd966897', '1484154218962-a197022b5858', '1540518614846-7eded433c457', '1584622650111-993a426fbf0a']),
    ('PRIMES', 'Шевченківський', 'вул. Ярославів Вал', '21', 4, 6, 2, 68, 159000, True, True,
     'Ігор Л.', '+380671230002', ['1501183638710-841dd1904471', '1507089947368-19c1da9775ae', '1600566752355-35792bedcfea', '1552321554-5fefe8c9ef14']),
    ('PRIMES', 'Голосіївський', 'просп. Голосіївський', '58', 12, 25, 1, 42, 72000, False, False,
     None, None, ['1513694203232-719a280e022f', '1556912173-3bb406ef7e77', '1554995207-c18c203602cb']),
    ('PRIMES', 'Подільський', 'вул. Костянтинівська', '18', 3, 5, 2, 61, 118000, True, False,
     'Оксана Т.', '+380671230004', ['1524758631624-e2822e304c36', '1560440021-33f9b867899d', '1560185893-a55cbc8c57e8', '1600489000022-c2086d79f9d4']),
    ('BETA', 'Оболонський', 'Оболонська набережна', '7', 15, 24, 3, 104, 189000, True, True,
     'Віктор П.', '+380671230005', ['1600607687644-c7171b42498f', '1565538810643-b5bdb714032a', '1617806118233-18e1de247200', '1618219908412-a29a1bb7b86e']),
    ('BETA', 'Дарницький', 'вул. Анни Ахматової', '30', 9, 26, 1, 45, 64000, False, False,
     None, None, ['1493809842364-78817add7ffb', '1522708323590-d24dbb6b0267', '1595526114035-0d45ed16cfbf']),
    ('BETA', "Солом'янський", 'просп. Повітрофлотський', '52', 8, 16, 2, 64, 96000, True, False,
     'Наталія Р.', '+380671230007', ['1560448204-e02f11c3d0e2', '1600494603989-9650cf6ddd3d', '1615874959474-d609969a20ed', '1560185007-cde436f6a4d0']),
    ('GAMMA', 'Печерський', 'вул. Велика Васильківська', '72', 10, 12, 4, 142, 395000, True, True,
     'Сергій Д.', '+380671230008', ['1618221195710-dd6b41faaea6', '1600210492486-724fe5c67fb0', '1631049307264-da0ec9d70304', '1600573472592-401b489a3cdc']),
    ('GAMMA', 'Дніпровський', 'Русанівська набережна', '10', 6, 9, 2, 58, 82000, False, False,
     None, None, ['1567767292278-a4f21aa2d36e', '1586023492125-27b2c045efd7', '1616594039964-ae9021a400a0']),
    ('GAMMA', 'Шевченківський', 'вул. Січових Стрільців', '37', 5, 7, 3, 88, 210000, True, False,
     'Юлія М.', '+380671230010', ['1583847268964-b28dc8f51f92', '1598928506311-c55ded91a20c', '1600121848594-d8644e57abab', '1594026112284-02bb6f3352fe']),
]

def session(email):
    r = requests.post(f'{SB}/auth/v1/token?grant_type=password', headers=H, json={'email': email, 'password': PASSWORD})
    if r.status_code >= 400:
        requests.post(f'{SB}/auth/v1/signup', headers=H, json={'email': email, 'password': PASSWORD})
        r = requests.post(f'{SB}/auth/v1/token?grant_type=password', headers=H, json={'email': email, 'password': PASSWORD})
    j = r.json(); assert 'access_token' in j, j
    return {**H, 'Authorization': 'Bearer ' + j['access_token']}

def rpc(h, fn, **a):
    r = requests.post(f'{SB}/rest/v1/rpc/{fn}', headers=h, json=a)
    if r.status_code >= 400: raise RuntimeError(f'{fn}: {r.status_code} {r.text}')
    return r.json() if r.text else None

ADMIN = 'admin@proptech-demo.test'
REF = os.environ.get('SB_REF', 'cnudwqgxzvdwlqswzclb')

def sql(q):
    r = requests.post(f'https://api.supabase.com/v1/projects/{REF}/database/query', json={'query': q},
                      headers={'Authorization': 'Bearer ' + os.environ.get('SUPABASE_ACCESS_TOKEN', '')}, timeout=110)
    if r.status_code >= 300: raise RuntimeError(f'sql: {r.status_code} {r.text[:300]}')
    return r.json()

def q(s): return "'" + str(s).replace("'", "''") + "'"

# Portal-only properties: (key, district, street, house, floor, floors_total, rooms, area, lat, lng,
#   listings [(source, first_price, last_price, first_seen_days_ago, last_seen_days_ago)], phone, agencies, target status)
# target: unverified | checking | allow_all | allow_one:<AGENCY> | sold | do_not_contact | no_answer | call_actual
PORTAL = [
    (1, 'Печерський', 'вул. Лаврська', '6', 5, 9, 2, 62.4, 50.4372, 30.5561,
     [('olx', 168000, 162000, 40, 2), ('domria', 165000, 165000, 35, 3), ('lun', 171000, 164000, 38, 1)], '0001', ['PRIMES'], 'unverified'),
    (2, 'Печерський', 'вул. Кловський узвіз', '12', 11, 16, 1, 44.0, 50.4369, 30.5362,
     [('domria', 98000, 98000, 20, 4), ('rieltor', 102000, 99000, 22, 5)], '0002', ['PRIMES', 'GAMMA'], 'unverified'),
    (3, 'Шевченківський', 'вул. Богдана Хмельницького', '44', 3, 5, 3, 91.5, 50.4462, 30.5092,
     [('olx', 225000, 219000, 60, 30), ('lun', 229000, 229000, 58, 33), ('domria', 221000, 221000, 55, 28), ('rieltor', 235000, 226000, 61, 31)],
     '0003', ['PRIMES'], 'unverified'),
    (4, 'Оболонський', 'вул. Маршала Малиновського', '27', 7, 16, 2, 56.0, 50.5101, 30.4973,
     [('olx', 82000, 79000, 15, 2), ('domria', 80000, 80000, 12, 3)], '0004', ['BETA'], 'unverified'),
    (5, 'Оболонський', 'просп. Володимира Івасюка', '8', 14, 22, 1, 41.3, 50.5192, 30.4981,
     [('lun', 61000, 58000, 90, 70), ('olx', 59000, 59000, 85, 75)], '0005', ['BETA'], 'unverified'),
    (6, 'Дарницький', 'вул. Петра Григоренка', '18', 19, 25, 2, 63.7, 50.3984, 30.6391,
     [('domria', 71000, 69000, 25, 6), ('olx', 72000, 72000, 22, 5), ('rieltor', 69500, 69500, 20, 4)], '0006', ['BETA', 'GAMMA'], 'unverified'),
    (7, 'Подільський', 'вул. Межигірська', '21', 2, 4, 3, 84.0, 50.4664, 30.5103,
     [('olx', 189000, 182000, 30, 3), ('lun', 185000, 185000, 28, 2)], '0007', ['GAMMA'], 'unverified'),
    (8, "Солом'янський", "вул. Солом'янська", '15', 9, 9, 2, 58.2, 50.4331, 30.4782,
     [('domria', 89000, 86000, 50, 20), ('olx', 91000, 88000, 48, 22)], '0008', ['GAMMA'], 'unverified'),
    (9, 'Голосіївський', 'вул. Антоновича', '72', 6, 12, 2, 67.0, 50.4331, 30.5141,
     [('olx', 139000, 135000, 18, 2), ('domria', 137000, 137000, 16, 3), ('lun', 142000, 136000, 17, 1)], '0009', ['PRIMES', 'BETA'], 'checking'),
    (10, 'Дніпровський', 'бульв. Верховної Ради', '14', 4, 9, 1, 36.8, 50.4541, 30.6172,
     [('olx', 52000, 50000, 33, 8), ('rieltor', 51000, 51000, 30, 9)], '0010', ['BETA'], 'checking'),
    (11, 'Шевченківський', 'вул. Тургенєвська', '28', 4, 6, 2, 71.0, 50.4553, 30.4972,
     [('lun', 158000, 154000, 26, 4), ('domria', 156000, 156000, 24, 5)], '0011', ['GAMMA'], 'checking'),
    (12, 'Голосіївський', 'просп. Науки', '30', 8, 9, 3, 78.5, 50.3842, 30.5281,
     [('olx', 108000, 104000, 45, 3), ('domria', 106000, 106000, 40, 2), ('rieltor', 109000, 105000, 42, 4)], '0012', ['PRIMES'], 'allow_all'),
    (13, 'Оболонський', 'просп. Оболонський', '22', 10, 16, 3, 86.0, 50.5088, 30.4991,
     [('domria', 132000, 129000, 21, 2), ('olx', 134000, 134000, 19, 3)], '0013', ['BETA'], 'allow_all'),
    (14, 'Дарницький', 'вул. Княжий Затон', '9', 12, 22, 2, 61.0, 50.4053, 30.6322,
     [('olx', 74000, 72000, 14, 1), ('lun', 73000, 73000, 13, 2), ('domria', 75000, 72500, 12, 2), ('rieltor', 76000, 74000, 15, 3)],
     '0014', ['PRIMES', 'BETA'], 'allow_one:BETA'),
    (15, 'Подільський', 'вул. Новокостянтинівська', '4', 7, 10, 1, 39.5, 50.4772, 30.4891,
     [('olx', 64000, 61000, 70, 10), ('domria', 63000, 63000, 65, 12)], '0015', ['PRIMES'], 'sold'),
    (16, 'Дніпровський', 'вул. Райдужна', '33', 3, 9, 2, 52.0, 50.4712, 30.5903,
     [('lun', 58000, 58000, 40, 15), ('olx', 59500, 57000, 38, 14)], '0016', ['BETA'], 'do_not_contact'),
    (17, 'Печерський', 'вул. Михайла Бойчука', '19', 15, 24, 2, 69.0, 50.4198, 30.5501,
     [('domria', 176000, 171000, 50, 9), ('rieltor', 179000, 179000, 48, 11)], '0017', ['PRIMES'], 'no_answer'),
    (18, "Солом'янський", 'просп. Повітрофлотський', '40', 5, 9, 3, 76.0, 50.4342, 30.4597,
     [('olx', 115000, 109000, 100, 60), ('domria', 112000, 112000, 95, 58)], '0018', ['GAMMA'], 'call_actual'),
]

# ~8 clients per agency: (name, phone suffix, budget, rooms, districts)
CLIENTS = {
    'PRIMES': [('Олександр Коваленко', '9001', 180000, [2], ['Печерський']), ('Марія Шевчук', '9002', 120000, [1, 2], ['Печерський', 'Голосіївський']),
               ('Дмитро Бондаренко', '9003', 260000, [3], ['Печерський', 'Шевченківський']), ('Ірина Ткаченко', '9004', 115000, [3], ['Голосіївський']),
               ('Василь Кравченко', '9005', 90000, [1], ['Печерський', 'Подільський']), ('Наталія Олійник', '9006', 200000, [2, 3], ['Голосіївський']),
               ('Андрій Мельник', '9007', 80000, [2], ['Дарницький']), ('Софія Поліщук', '9008', 300000, [4], ['Шевченківський'])],
    'BETA':   [('Тетяна Лисенко', '9011', 90000, [2], ['Оболонський']), ('Богдан Гончаренко', '9012', 140000, [3], ['Оболонський']),
               ('Оксана Марченко', '9013', 80000, [2], ['Дарницький']), ('Юрій Савченко', '9014', 60000, [1], ['Дніпровський', 'Оболонський']),
               ('Людмила Руденко', '9015', 150000, [2], ['Голосіївський']), ('Максим Карпенко', '9016', 110000, [2], ["Солом'янський"]),
               ('Галина Павленко', '9017', 70000, [2], ['Дніпровський']), ('Роман Захарченко', '9018', 220000, [3, 4], ['Оболонський'])],
    'GAMMA':  [('Віктор Литвиненко', '9021', 420000, [4], ['Печерський']), ('Олена Кузьменко', '9022', 200000, [3], ['Подільський']),
               ('Ігор Сидоренко', '9023', 100000, [2], ["Солом'янський"]), ('Христина Мороз', '9024', 170000, [2], ['Шевченківський']),
               ('Степан Білик', '9025', 120000, [3], ["Солом'янський"]), ('Анна Тимошенко', '9026', 90000, [2], ['Дніпровський']),
               ('Павло Гриценко', '9027', 75000, [2], ['Дарницький']), ('Валентина Ющенко', '9028', 230000, [3], ['Шевченківський'])],
}

def seed_service_side():
    """Portal ingest, admin flag, coordinates (Management API SQL)."""
    stm = []
    for (k, district, street, house, fl, ft, rooms, area, lat, lng, listings, ph, _ags, _t) in PORTAL:
        for (src, p0, p1, d0, d1) in listings:
            url = f'https://example.{src}/kyiv/owner-demo-{k}'
            for price, days in ((p0, d0), (p1, d1)):
                stm.append(f"select market.ingest_listing({q(src)},{q(url)},{q(district)},{q(street)},{q(house)},{fl},{ft},{rooms},"
                           f"{area},{price},{lat},{lng},{q('+38050000' + ph)},now() - interval '{days} days');")
    sql('\n'.join(stm))
    sql(f"insert into platform.admins (user_id) select id from auth.users where email = {q(ADMIN)} on conflict do nothing;")
    # agent-added properties without coordinates: district centre + small deterministic offset
    sql("update market.properties p set geom = extensions.st_setsrid(extensions.st_makepoint(c[2], c[1]), 4326)::extensions.geography "
        "from (select id, market.coords_of(pp) c from market.properties pp where pp.geom is null) x where x.id = p.id;")

def flows(hs):
    anon = {**H, 'Authorization': 'Bearer ' + ANON}
    ids = {c: rpc(h, 'me')['agency_id'] for c, h in hs.items()}
    for (k, district, street, house, fl, ft, rooms, area, lat, lng, listings, ph, ags, target) in PORTAL:
        price = min(l[2] for l in listings)
        pid = None
        for ag in ags:
            r = rpc(hs[ag], 'add_object', p_district=district, p_street=street, p_house=house, p_floor=fl, p_floors_total=ft,
                    p_rooms=rooms, p_area=area, p_price=price, p_source='import')
            pid = r['property_id']
        d = rpc(hs[ags[0]], 'object_details', p_property_id=pid)
        if target == 'unverified' or d['owner_status'] != 'unverified':
            print('portal', k, street, house, d['owner_status']); continue
        for ag in ags: rpc(hs[ag], 'request_contact', p_property_id=pid)
        if target == 'checking':
            pass
        elif target == 'no_answer':
            sql(f"update pii.owner_messages set created_at = now() - interval '8 days', sent_at = now() - interval '8 days' "
                f"where property_id = {q(pid)}; update pii.contact_requests set requested_at = now() - interval '8 days' "
                f"where property_id = {q(pid)};")
        else:
            tok = rpc(hs[ags[0]], 'demo_outbox', p_property_id=pid)[0]['token']
            rpc(anon, 'owner_page', p_token=tok)
            if target.startswith('allow_one:'):
                rpc(anon, 'owner_answer', p_token=tok, p_choice='allow_one', p_agency_id=ids[target.split(':')[1]], p_lang='uk')
            elif target == 'call_actual':
                rpc(anon, 'owner_answer', p_token=tok, p_choice='allow_all', p_lang='uk')
                rpc(hs[ags[0]], 'reveal_phone', p_property_id=pid)
                rpc(hs[ags[0]], 'report_call', p_property_id=pid, p_outcome='actual')
            else:
                rpc(anon, 'owner_answer', p_token=tok, p_choice=target, p_lang='uk')
        print('portal', k, street, house, rpc(hs[ags[0]], 'object_details', p_property_id=pid)['owner_status'])

def clients(hs):
    for code, rows in CLIENTS.items():
        h = hs[code]; me = rpc(h, 'me')
        have = {c['name'] for c in requests.get(f'{SB}/rest/v1/clients?select=name', headers=h).json()}
        for (name, ph, budget, rooms, districts) in rows:
            if name in have: continue
            r = requests.post(f'{SB}/rest/v1/clients', headers=h, json={'agency_id': me['agency_id'], 'created_by': me['user_id'],
                'name': name, 'phone': '+38050000' + ph, 'budget_max_usd': budget, 'rooms': rooms, 'districts': districts})
            if r.status_code >= 300: raise RuntimeError(r.text)
        print(code, 'clients ok')

# Per-client statuses (006): a few links so the client screen shows every state. Only when the client has none yet.
CLIENT_LINKS = {'PRIMES': ('Марія Шевчук', ['interested', 'viewing']), 'BETA': ('Роман Захарченко', ['offered'])}

def client_links(hs):
    for code, (name, statuses) in CLIENT_LINKS.items():
        h = hs[code]
        r = requests.get(f'{SB}/rest/v1/clients?select=id&name=eq.{name}', headers=h).json()
        if not r: continue
        cid = r[0]['id']
        if requests.get(f'{SB}/rest/v1/client_objects?select=object_id&client_id=eq.{cid}', headers=h).json(): continue
        for m, st in zip(rpc(h, 'match_client', p_client_id=cid), statuses):
            rpc(h, 'set_client_object', p_client_id=cid, p_object_id=m['id'], p_status=st)
        print(code, name, 'links ok')

def main():
    hs = {}
    for code, (email, name) in USERS.items():
        h = session(email)
        me = rpc(h, 'me')
        if not me: rpc(h, 'join_agency', p_code=code, p_full_name=name)
        hs[code] = h
    for (ag, district, street, house, fl, ft, rooms, area, price, excl, pub, owner, phone, photos) in OBJECTS:
        h = hs[ag]
        r = rpc(h, 'add_object', p_district=district, p_street=street, p_house=house, p_floor=fl, p_floors_total=ft,
                p_rooms=rooms, p_area=area, p_price=price, p_exclusive=excl, p_owner_name=owner, p_owner_phone=phone)
        rpc(h, 'set_object_photos', p_object_id=r['object_id'], p_photos=[img(p) for p in photos])
        if excl: rpc(h, 'publish_object', p_object_id=r['object_id'], p_published=pub)
        print(ag, street, house, 'matched' if r['matched'] else 'new', 'existing' if r['already_in_my_base'] else 'added',
              'published' if pub else '')
    session(ADMIN)                       # creates the admin auth user (no agency membership)
    seed_service_side()
    flows(hs)
    clients(hs)
    client_links(hs)

if __name__ == '__main__':
    main()
