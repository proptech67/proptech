# Генерирует seed.sql: ~200 фейковых объектов Киева, дубли на 2–4 порталах, история цен.
import random, datetime as dt
random.seed(42)
streets = {
 'Печерський':   [('вул. Євгена Коновальця',50.428,30.533),('вул. Лескова',50.432,30.540),('бульв. Лесі Українки',50.427,30.540),('вул. Іоанна Павла II',50.426,30.546)],
 'Шевченківський':[('вул. Січових Стрільців',50.455,30.495),('вул. Олеся Гончара',50.446,30.503),('вул. Велика Житомирська',50.454,30.511)],
 'Голосіївський':[('просп. Голосіївський',50.398,30.513),('вул. Ломоносова',50.392,30.495),('вул. Васильківська',50.393,30.512)],
 'Оболонський':  [('просп. Оболонський',50.508,30.498),('вул. Героїв Сталінграду',50.500,30.512),('вул. Йорданська',50.504,30.522)],
 'Дарницький':   [('вул. Ахматової',50.401,30.616),('вул. Срібнокільська',50.398,30.625),('вул. Драгоманова',50.406,30.628)],
 'Дніпровський': [('вул. Гната Юри',50.449,30.380),('просп. Соборності',50.450,30.620),('бульв. Перова',50.459,30.615)],
 'Солом\'янський':[('вул. Митрополита Андрея Шептицького',50.440,30.465),('просп. Повітрофлотський',50.433,30.460)],
 'Подільський':  [('вул. Нижній Вал',50.462,30.514),('вул. Кирилівська',50.476,30.497),('вул. Сагайдачного',50.461,30.522)],
}
sources = ['olx','domria','lun','rieltor']
now = dt.datetime(2026,12,2,12,0)
out = ["-- seed: сгенерировано gen_seed.py. Все данные вымышлены, телефоны тестовые.",
       "insert into public.agencies (name, join_code, daily_reveal_limit) values ('Primes','PRIMES',10), ('Агенція Бета','BETA',10), ('Kyiv Home Realty','GAMMA',10) on conflict do nothing;"]
def q(s): return "'" + s.replace("'","''") + "'"
n = 0; removed = []
for district, sts in streets.items():
    for street, lat, lng in sts:
        for k in range(random.randint(7,10)):
            n += 1
            house = str(random.randint(1,60)) + random.choice(['','','','а','б'])
            floors_total = random.choice([5,9,16,22,25])
            floor = random.randint(1, floors_total)
            rooms = random.choices([1,2,3,4],[35,35,22,8])[0]
            area = round({1:38,2:58,3:82,4:115}[rooms] + random.uniform(-8,12),1)
            ppm = {'Печерський':3200,'Шевченківський':2600,'Подільський':2100,'Голосіївський':1900,
                   'Оболонський':1700,'Солом\'янський':1650,'Дніпровський':1300,'Дарницький':1250}[district]
            price = int(round(area*ppm*random.uniform(.85,1.2), -3))
            phone = f"+38067{random.randint(1000000,9999999)}"
            la, ln = lat+random.uniform(-.004,.004), lng+random.uniform(-.004,.004)
            for i, src in enumerate(random.sample(sources, random.choices([1,2,3,4],[25,40,25,10])[0])):
                # дубль: другой портал пишет улицу/площадь чуть иначе
                st = street if i % 2 == 0 else street.replace('вул. ','').replace('просп. ','проспект ').replace('бульв. ','бульвар ')
                a2 = round(area + random.choice([0,0,0.5,-0.5,1.0]),1)
                url = f"https://example.{src}/kyiv/{n}-{i}"
                seen = now - dt.timedelta(days=random.randint(5,120))
                p0 = int(round(price*random.uniform(1.0,1.08), -3))
                out.append(f"select market.ingest_listing({q(src)},{q(url)},{q(district)},{q(st)},{q(house)},{floor},{floors_total},{rooms},{a2},{p0},{la:.5f},{ln:.5f},{q(phone)},{q(seen.isoformat())}::timestamptz);")
                if p0 != price and random.random() < .6:
                    later = seen + dt.timedelta(days=random.randint(3,30))
                    out.append(f"select market.ingest_listing({q(src)},{q(url)},{q(district)},{q(st)},{q(house)},{floor},{floors_total},{rooms},{a2},{price},{la:.5f},{ln:.5f},{q(phone)},{q(min(later,now).isoformat())}::timestamptz);")
                if random.random() < .12:
                    removed.append((url, now - dt.timedelta(days=random.randint(1,60))))
for url, at in removed:
    out.append(f"select market.mark_removed({q(url)}, {q(at.isoformat())}::timestamptz);")
out.append(f"-- объектов сгенерировано: {n}")
open('seed.sql','w').write("\n".join(out)+"\n")
print(n, len(out))
