"""Demo data for the live prototype: 3 demo agents (one per agency) + ~10 listings with photos.

Usage: SB=https://<project>.supabase.co ANON=<anon key> python3 supabase/seed/demo_listings.py
Idempotent: re-running signs in instead of signing up, add_object dedups, photos are overwritten.
Photos: Unsplash (Unsplash License, free to use), direct images.unsplash.com URLs.
"""
import os, requests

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

if __name__ == '__main__':
    main()
