import os,json,requests,sys,random,time
SB=os.environ['SB']; ANON=os.environ['ANON']; T=json.load(open('/tmp/target.json'))[0]
H={'apikey':ANON,'Content-Type':'application/json'}
def signup(email):
    r=requests.post(f'{SB}/auth/v1/signup',headers=H,json={'email':email,'password':'Demo-Pass-2026!'})
    if r.status_code>=400: r=requests.post(f'{SB}/auth/v1/token?grant_type=password',headers=H,json={'email':email,'password':'Demo-Pass-2026!'})
    j=r.json(); assert 'access_token' in j, j; return {**H,'Authorization':'Bearer '+j['access_token']}
def rpc(h,fn,**a):
    r=requests.post(f'{SB}/rest/v1/rpc/{fn}',headers=h,json=a); return r.status_code, (r.json() if r.text else None)
res=[]
def check(name,ok,detail=''):
    res.append((name,ok))
    if not ok: print('FAIL',name,detail)   # only failures are listed; the summary is one PASS x/y line
A=signup('demo.primes@proptech-demo.test'); B=signup('demo.beta@proptech-demo.test'); C=signup('demo.gamma@proptech-demo.test')
rpc(A,'join_agency',p_code='PRIMES',p_full_name='Олена (Primes)')
rpc(B,'join_agency',p_code='BETA',p_full_name='Тарас (Бета)')
rpc(C,'join_agency',p_code='GAMMA',p_full_name='Андрій (Kyiv Home)')
s,r=rpc(A,'add_object',p_district=T['district'],p_street=T['street'].replace('вул. ','вулиця '),p_house=T['house'],p_floor=T['floor'],p_floors_total=T['floors_total'],p_rooms=T['rooms'],p_area=float(T['area_m2'])+0.5,p_price=99000,p_exclusive=True,p_owner_name='Ірина',p_owner_phone='+380501112233',p_notes='ключі у консьєржа')
check('A add_object dedups to existing property', s==200 and isinstance(r,dict) and r.get('matched') is True, json.dumps(r,ensure_ascii=False)[:200])
pid=r.get('property_id') if isinstance(r,dict) else None
oid=r.get('object_id') if isinstance(r,dict) else None
PH=[f'https://images.unsplash.com/photo-{i}?w=1200&q=80&auto=format&fit=crop' for i in ['1502672260266-1c1ef2d93688','1505691938895-1758d7feb511','1574362848149-11496d93a7c7','1555041469-a586c61ea9bc']]
s,_=rpc(A,'set_object_photos',p_object_id=oid,p_photos=PH+['http://insecure.example/x.jpg']); check('A sets photos on own object', s<300, str(s))
s,e=rpc(B,'set_object_photos',p_object_id=oid,p_photos=PH[:1]); check('B cannot set photos on A object -> E_NOT_FOUND', s>=400 and (e or {}).get('message')=='E_NOT_FOUND', str(e)[:100])
s,mo=rpc(A,'my_objects'); check('A sees own object', s==200 and any(o['object_id']==oid for o in mo), f'{len(mo) if isinstance(mo,list) else mo}')
mine=[o for o in mo if o['object_id']==oid]; check('my_objects returns photos (https only, ordered)', bool(mine) and mine[0].get('photos')==PH, str(mine[0].get('photos') if mine else None)[:120])
s,d=rpc(A,'object_details',p_property_id=pid); check('A object_details shows portal listings + my photos', s==200 and len(d.get('listings',[]))>=2 and (d.get('my_object') or {}).get('photos')==PH, json.dumps(d,ensure_ascii=False)[:160])
s,rv=rpc(A,'reveal_phone',p_property_id=pid); check('A reveal_phone without owner consent -> E_NO_CONSENT', s>=400 and (rv or {}).get('message')=='E_NO_CONSENT', json.dumps(rv,ensure_ascii=False)[:160])
s,mb=rpc(B,'my_objects'); s2,mcC=rpc(C,'my_objects')
ids=lambda l:{o['object_id'] for o in l} if isinstance(l,list) else set()
check('B does NOT see A objects', s==200 and not (ids(mb) & ids(mo)), str(len(mb)))
check('C has own demo objects; B and C do not share any', s2==200 and len(mcC)>=1 and not (ids(mb) & ids(mcC)) and not (ids(mcC) & ids(mo)), f'B={len(mb)} C={len(mcC)}')
cpriv=[o for o in mcC if not o['published']]
if cpriv:
    s,e=rpc(B,'object_details',p_property_id=cpriv[0]['property_id']); check('B cannot open C property -> E_NOT_FOUND', s>=400 and (e or {}).get('message')=='E_NOT_FOUND', str(e)[:100])
if mb:
    s,e=rpc(C,'object_details',p_property_id=mb[0]['property_id']); check('C cannot open B property -> E_NOT_FOUND', s>=400 and (e or {}).get('message')=='E_NOT_FOUND', str(e)[:100])
s,db=rpc(B,'object_details',p_property_id=pid); check('B cannot open A-added property -> E_NOT_FOUND', s>=400 and (db or {}).get('message')=='E_NOT_FOUND', f'{s} {str(db)[:120]}')
s,rb=rpc(B,'reveal_phone',p_property_id=pid); check('B cannot reveal phone -> E_NOT_FOUND', s>=400 and (rb or {}).get('message')=='E_NOT_FOUND', f'{s} {str(rb)[:120]}')
# direct table access to hidden schemas
for path in ['properties','listings','contacts']:
    r=requests.get(f'{SB}/rest/v1/{path}?select=*&limit=1',headers=B); check(f'B no REST access to {path}', r.status_code>=400 or r.json()==[], f'{r.status_code}')
_,meA=rpc(A,'me'); _,meB=rpc(B,'me')
r=requests.post(f'{SB}/rest/v1/clients',headers={**A,'Prefer':'return=representation'},json={'agency_id':meA['agency_id'],'created_by':meA['user_id'],'name':'Клієнт A','phone':'+380631234567','budget_max_usd':500000,'rooms':[T['rooms']],'districts':[T['district']]})
check('A creates client', r.status_code<300, f'{r.status_code} {r.text[:150]}')
cid=r.json()[0]['id'] if r.status_code<300 else None
r2=requests.post(f'{SB}/rest/v1/clients',headers=B,json={'agency_id':meA['agency_id'],'created_by':meB['user_id'],'name':'X'}); check('B cannot insert client into A agency', r2.status_code>=400, f'{r2.status_code}')
r=requests.get(f'{SB}/rest/v1/clients?select=id,agency_id',headers=B); check('B does NOT see A clients', r.status_code==200 and cid not in {c['id'] for c in r.json()} and meA['agency_id'] not in {c['agency_id'] for c in r.json()}, r.text[:100])
r=requests.get(f'{SB}/rest/v1/clients?select=id,agency_id',headers=C); check('C does NOT see A clients', r.status_code==200 and cid not in {c['id'] for c in r.json()} and meA['agency_id'] not in {c['agency_id'] for c in r.json()}, r.text[:100])
r=requests.get(f'{SB}/rest/v1/clients?select=name',headers={**H,'Authorization':'Bearer '+ANON}); check('anon sees no clients', r.status_code>=400 or r.json()==[], f'{r.status_code}')
rpc(A,'publish_object',p_object_id=oid,p_published=False)
s,nf=rpc(B,'network_feed'); check('A object not in network before publish', s==200 and oid not in {n['network_object_id'] for n in nf}, str(len(nf)))
check('network shows only published exclusives (no private C objects)', not ({o['object_id'] for o in cpriv} & {n['network_object_id'] for n in nf}), '')
s,_=rpc(A,'publish_object',p_object_id=oid,p_published=True); check('A publishes exclusive to network', s<300, str(s))
s,nf=rpc(B,'network_feed'); it=[n for n in (nf or []) if n['network_object_id']==oid]
check('B sees published A object with photos', s==200 and bool(it) and it[0].get('photos')==PH, json.dumps(it,ensure_ascii=False)[:160])
s,nfC=rpc(C,'network_feed'); check('C sees the same published A object', s==200 and oid in {n['network_object_id'] for n in nfC}, str(len(nfC)))
if nf and isinstance(nf,list): check('network item hides owner phone', '+38050111' not in json.dumps(nf), '')
s,e=rpc(A,'request_cobroke',p_network_object_id=oid); check('A cobroke on own object -> E_OWN_OBJECT', s>=400 and (e or {}).get('message')=='E_OWN_OBJECT', str(e)[:100])
s,mc=rpc(A,'match_client',p_client_id=cid); check('A match_client finds own object', s==200 and any(m.get('kind')=='own' for m in (mc or [])), str(mc)[:120])
s,tok=rpc(A,'create_selection',p_client_id=cid,p_own=[m['id'] for m in mc if m['kind']=='own'][:3],p_network=[]); check('A create_selection returns token', s==200 and isinstance(tok,str), str(tok)[:80])
AN={**H,'Authorization':'Bearer '+ANON}
# 006: client-object links (status per client) are agency-isolated: B cannot read, change, delete or create A's links
own_ids=[m['id'] for m in mc if m['kind']=='own']
s0,_=rpc(A,'set_client_object',p_client_id=cid,p_object_id=own_ids[0],p_status='interested')
rB=requests.get(f'{SB}/rest/v1/client_objects?select=*&client_id=eq.{cid}',headers=B)
pB=requests.patch(f'{SB}/rest/v1/client_objects?client_id=eq.{cid}',headers={**B,'Prefer':'return=representation'},json={'status':'rejected'})
dB=requests.delete(f'{SB}/rest/v1/client_objects?client_id=eq.{cid}',headers={**B,'Prefer':'return=representation'})
iB=requests.post(f'{SB}/rest/v1/client_objects',headers=B,json={'agency_id':meA['agency_id'],'client_id':cid,'object_id':own_ids[0],'status':'viewing','created_by':meB['user_id']})
sB,eB=rpc(B,'set_client_object',p_client_id=cid,p_object_id=own_ids[0],p_status='rejected')
_,mcA=rpc(A,'match_client',p_client_id=cid); stA={m['id']:m.get('link_status') for m in mcA or []}
check('client-object links: B cannot read/update/delete/insert A links; A sees interested + offered from selection',
      s0<300 and rB.status_code==200 and rB.json()==[] and pB.json()==[] and dB.json()==[] and iB.status_code>=400
      and sB>=400 and (eB or {}).get('message')=='E_CLIENT_NOT_FOUND' and stA.get(own_ids[0])=='interested'
      and all(stA.get(i)=='offered' for i in own_ids[1:3]),
      f'{s0} {rB.text[:60]} {pB.text[:60]} {dB.text[:40]} {iB.status_code} {eB} {stA}')
s,sel=rpc(AN,'get_selection',p_token=tok); check('anon opens selection with photos, no phones', s==200 and len(sel.get('items',[]))>=1 and any(i.get('photos') for i in sel['items']) and '+380' not in json.dumps(sel), json.dumps(sel,ensure_ascii=False)[:120])
s,e=rpc(AN,'get_selection',p_token='nope'); check('bad selection token -> E_LINK_INVALID', s>=400 and (e or {}).get('message')=='E_LINK_INVALID', str(e)[:100])
s,e=rpc(B,'match_client',p_client_id=cid); check('B match_client on A client -> E_CLIENT_NOT_FOUND', s>=400 and (e or {}).get('message')=='E_CLIENT_NOT_FOUND', str(e)[:100])
s,e=rpc(B,'join_agency',p_code='NOSUCH',p_full_name='x'); check('bad join code -> E_BAD_AGENCY_CODE', s>=400 and (e or {}).get('message')=='E_BAD_AGENCY_CODE', str(e)[:100])
s,_=rpc(A,'publish_object',p_object_id=oid,p_published=False)
s,e=rpc(B,'request_cobroke',p_network_object_id=oid); check('cobroke on unpublished -> E_NOT_PUBLISHED', s>=400 and (e or {}).get('message')=='E_NOT_PUBLISHED', str(e)[:100])
# ---------- v5: owner confirmation, consent, sold, admin, duplicates, map ----------
REF=os.environ.get('SB_REF','cnudwqgxzvdwlqswzclb')
def sql(q):
    r=requests.post(f'https://api.supabase.com/v1/projects/{REF}/database/query',json={'query':q},
                    headers={'Authorization':'Bearer '+os.environ['SUPABASE_ACCESS_TOKEN']},timeout=110)
    assert r.status_code<300, r.text[:300]; return r.json()
PH=f'+38050000{random.randint(5000,8999)}'; HOUSE=f'T{int(time.time())%1000000}'; ST='вул. Тестова'
for i,(src,pr) in enumerate([('olx',100000),('domria',103000),('lun',98000)]):
    sql(f"select market.ingest_listing('{src}','https://example.{src}/kyiv/e2e-{HOUSE}','Оболонський','{ST}','{HOUSE}',3,9,2,55.5,{pr},50.507,30.501,'{PH}',now() - interval '{i+1} days')")
obj=dict(p_district='Оболонський',p_street=ST,p_house=HOUSE,p_floor=3,p_floors_total=9,p_rooms=2,p_area=55.5,p_price=99000,p_source='import')
_,ra=rpc(A,'add_object',**obj); _,rb=rpc(B,'add_object',**obj); P=ra.get('property_id')
_,meC=rpc(C,'me')
try:
    s1,x1=rpc(A,'request_contact',p_property_id=P); s2,x2=rpc(B,'request_contact',p_property_id=P); rpc(A,'request_contact',p_property_id=P)
    nmsg=sql(f"select count(*) n from pii.owner_messages where phone_hash = pii.hash_phone('{PH}')")[0]['n']
    check('1 message per owner phone per 30 days (2 agencies, 3 requests)', s1==200 and s2==200 and nmsg==1 and (x2 or {}).get('status')=='checking', f'{nmsg} {x2}')
    s,db=rpc(B,'object_details',p_property_id=P)
    check('pending status is neutral: no agency names, no count', s==200 and db.get('owner_status')=='checking' and 'Primes' not in json.dumps(db,ensure_ascii=False) and meA['agency_id'] not in json.dumps(db), str(db.get('owner_status')))
    s,e=rpc(C,'request_contact',p_property_id=P); check('C cannot request contact on invisible object -> E_NOT_FOUND', s>=400 and (e or {}).get('message')=='E_NOT_FOUND', str(e)[:80])
    _,ob=rpc(A,'demo_outbox',p_property_id=P); tok=ob[0]['token'] if ob else None
    s,op=rpc(AN,'owner_page',p_token=tok); check('owner page opens without login, shows notice, no phone', s==200 and op.get('notice_version') and len(op.get('agencies',[]))==2 and '+380' not in json.dumps(op), json.dumps(op,ensure_ascii=False)[:120])
    s,e=rpc(B,'reveal_phone',p_property_id=P); check('reveal before owner answer -> E_NO_CONSENT', s>=400 and (e or {}).get('message')=='E_NO_CONSENT', str(e)[:80])
    s,_=rpc(AN,'owner_answer',p_token=tok,p_choice='allow_one',p_agency_id=meB['agency_id'],p_lang='uk')
    sa,ea=rpc(A,'reveal_phone',p_property_id=P); sb,eb=rpc(B,'reveal_phone',p_property_id=P)
    check('consent for one agency: B gets phone, A refused', s<300 and sa>=400 and (ea or {}).get('message')=='E_NO_CONSENT' and sb==200 and eb['phones'][0]['phone']==PH, f'{sa} {sb}')
    r=requests.post(f'{SB}/rest/v1/clients',headers={**B,'Prefer':'return=representation'},json={'agency_id':meB['agency_id'],'created_by':meB['user_id'],'name':'E2E клієнт','budget_max_usd':150000,'rooms':[2],'districts':['Оболонський']})
    bcid=r.json()[0]['id']
    _,m1=rpc(B,'match_client',p_client_id=bcid); before=any(m.get('property_id')==P for m in m1 or [])
    s,_=rpc(B,'report_call',p_property_id=P,p_outcome='sold')
    _,m2=rpc(B,'match_client',p_client_id=bcid); after=any(m.get('property_id')==P for m in m2 or [])
    _,da=rpc(A,'object_details',p_property_id=P)
    check('sold (one-tap call outcome) removes object from matches, status sold for all', before and not after and s<300 and da.get('owner_status')=='sold', f'{before} {after} {da.get("owner_status")}')
    requests.delete(f'{SB}/rest/v1/clients?id=eq.{bcid}',headers=B)
    s,e=rpc(A,'admin_dashboard'); check('admin_dashboard denied to agent -> E_FORBIDDEN', s>=400 and (e or {}).get('message')=='E_FORBIDDEN', str(e)[:80])
    ADM=signup('admin@proptech-demo.test'); s,ad=rpc(ADM,'admin_dashboard')
    check('admin_dashboard allowed to platform admin', s==200 and len(ad.get('agencies',[]))>=3 and 'funnel' in ad, str(s))
    txt=json.dumps(ad,ensure_ascii=False)
    names=[r['n'] for r in sql("select name n from public.clients union select owner_name from public.agency_objects where owner_name is not null union select full_name from public.memberships")]
    check('admin output has no PII (phones, emails, client/owner/agent names)', '+380' not in txt and '@' not in txt and not [n for n in names if n and n in txt], str([n for n in names if n and n in txt])[:80])
    s,du=rpc(A,'object_duplicates',p_property_id=P); prices=sorted(l['price_usd'] for l in (du or {}).get('listings',[]))
    s2,e=rpc(C,'object_duplicates',p_property_id=P)
    check('duplicates: 3 portals with price gap for A; C -> E_NOT_FOUND', s==200 and prices==[98000,100000,103000] and s2>=400 and (e or {}).get('message')=='E_NOT_FOUND', str(prices))
    _,mpA=rpc(A,'map_objects'); _,mpC=rpc(C,'map_objects'); _,moC=rpc(C,'my_objects')
    pa={m['property_id'] for m in mpA}; pc={m['property_id'] for m in mpC}
    check('map: A sees P with coords; C sees only own objects', P in pa and all(m['lat'] for m in mpA) and P not in pc and pc <= {o['property_id'] for o in moC}, f'A={len(pa)} C={len(pc)}')
finally:
    if cid: requests.delete(f'{SB}/rest/v1/clients?id=eq.{cid}',headers=A)   # test client of agency A
    sql(f"delete from public.agency_objects where property_id = '{P}'; delete from public.visibility_grants where property_id = '{P}'; "
        f"delete from pii.reveal_log where property_id = '{P}'; delete from pii.consent_grants where property_id = '{P}'; delete from market.properties where id = '{P}';")

print(f'PASS {sum(o for _,o in res)}/{len(res)}')
