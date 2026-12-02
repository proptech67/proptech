import os,json,requests,sys
SB=os.environ['SB']; ANON=os.environ['ANON']; T=json.load(open('/tmp/target.json'))[0]
H={'apikey':ANON,'Content-Type':'application/json'}
def signup(email):
    r=requests.post(f'{SB}/auth/v1/signup',headers=H,json={'email':email,'password':'Demo-Pass-2026!'})
    if r.status_code>=400: r=requests.post(f'{SB}/auth/v1/token?grant_type=password',headers=H,json={'email':email,'password':'Demo-Pass-2026!'})
    j=r.json(); assert 'access_token' in j, j; return {**H,'Authorization':'Bearer '+j['access_token']}
def rpc(h,fn,**a):
    r=requests.post(f'{SB}/rest/v1/rpc/{fn}',headers=h,json=a); return r.status_code, (r.json() if r.text else None)
res=[]
def check(name,ok,detail=''): res.append((name,ok)); print(('PASS' if ok else 'FAIL'),name,detail)
A=signup('demo.primes@proptech-demo.test'); B=signup('demo.beta@proptech-demo.test')
print(rpc(A,'join_agency',p_code='PRIMES',p_full_name='Олена (Primes)'))
print(rpc(B,'join_agency',p_code='BETA',p_full_name='Тарас (Бета)'))
s,r=rpc(A,'add_object',p_district=T['district'],p_street=T['street'].replace('вул. ','вулиця '),p_house=T['house'],p_floor=T['floor'],p_floors_total=T['floors_total'],p_rooms=T['rooms'],p_area=float(T['area_m2'])+0.5,p_price=99000,p_exclusive=True,p_owner_name='Ірина',p_owner_phone='+380501112233',p_notes='ключі у консьєржа')
check('A add_object dedups to existing property', s==200 and isinstance(r,dict) and r.get('matched') is True, json.dumps(r,ensure_ascii=False)[:200])
pid=r.get('property_id') if isinstance(r,dict) else None
s,mo=rpc(A,'my_objects'); check('A sees own object', s==200 and len(mo)>=1, f'{len(mo) if isinstance(mo,list) else mo}')
s,d=rpc(A,'object_details',p_property_id=pid); check('A object_details shows portal listings', s==200, json.dumps(d,ensure_ascii=False)[:160])
s,rv=rpc(A,'reveal_phone',p_property_id=pid); check('A reveal_phone works with limit', s==200, json.dumps(rv,ensure_ascii=False)[:160])
s,mb=rpc(B,'my_objects'); check('B does NOT see A objects', s==200 and len(mb)==0, str(mb)[:100])
s,db=rpc(B,'object_details',p_property_id=pid); check('B cannot open A-added property (not added by B)', s>=400 or db in (None,{},[]), f'{s} {str(db)[:120]}')
s,rb=rpc(B,'reveal_phone',p_property_id=pid); check('B cannot reveal phone (E_NOT_VISIBLE)', s>=400 and (rb or {}).get('message')=='E_NOT_VISIBLE', f'{s} {str(rb)[:120]}')
# direct table access to hidden schemas
for path in ['properties','listings','contacts']:
    r=requests.get(f'{SB}/rest/v1/{path}?select=*&limit=1',headers=B); check(f'B no REST access to {path}', r.status_code>=400 or r.json()==[], f'{r.status_code}')
_,meA=rpc(A,'me'); _,meB=rpc(B,'me')
r=requests.post(f'{SB}/rest/v1/clients',headers={**A,'Prefer':'return=representation'},json={'agency_id':meA['agency_id'],'created_by':meA['user_id'],'name':'Клієнт A','phone':'+380631234567','budget_max_usd':500000,'rooms':[T['rooms']],'districts':[T['district']]})
check('A creates client', r.status_code<300, f'{r.status_code} {r.text[:150]}')
cid=r.json()[0]['id'] if r.status_code<300 else None
r2=requests.post(f'{SB}/rest/v1/clients',headers=B,json={'agency_id':meA['agency_id'],'created_by':meB['user_id'],'name':'X'}); check('B cannot insert client into A agency', r2.status_code>=400, f'{r2.status_code}')
r=requests.get(f'{SB}/rest/v1/clients?select=name',headers=B); check('B does NOT see A clients', r.status_code==200 and r.json()==[], r.text[:100])
r=requests.get(f'{SB}/rest/v1/clients?select=name',headers={**H,'Authorization':'Bearer '+ANON}); check('anon sees no clients', r.status_code>=400 or r.json()==[], f'{r.status_code}')
s,nf=rpc(B,'network_feed'); check('B network_feed empty before publish', s==200 and len(nf)==0, str(nf)[:80])
oid=mo[0].get('object_id') if mo else None
s,_=rpc(A,'publish_object',p_object_id=oid,p_published=True); check('A publishes exclusive to network', s<300, str(s))
s,nf=rpc(B,'network_feed'); check('B sees published network object', s==200 and len(nf)==1, json.dumps(nf,ensure_ascii=False)[:200])
if nf and isinstance(nf,list): check('network item hides owner phone', '+38050111' not in json.dumps(nf), '')
s,e=rpc(A,'request_cobroke',p_network_object_id=oid); check('A cobroke on own object -> E_OWN_OBJECT', s>=400 and (e or {}).get('message')=='E_OWN_OBJECT', str(e)[:100])
s,mc=rpc(A,'match_client',p_client_id=cid); check('A match_client finds own object', s==200 and any(m.get('kind')=='own' for m in (mc or [])), str(mc)[:120])
s,tok=rpc(A,'create_selection',p_client_id=cid,p_own=[m['id'] for m in mc if m['kind']=='own'][:3],p_network=[]); check('A create_selection returns token', s==200 and isinstance(tok,str), str(tok)[:80])
AN={**H,'Authorization':'Bearer '+ANON}
s,sel=rpc(AN,'get_selection',p_token=tok); check('anon opens selection, no phones', s==200 and len(sel.get('items',[]))>=1 and '+380' not in json.dumps(sel), json.dumps(sel,ensure_ascii=False)[:120])
s,e=rpc(AN,'get_selection',p_token='nope'); check('bad selection token -> E_LINK_INVALID', s>=400 and (e or {}).get('message')=='E_LINK_INVALID', str(e)[:100])
s,e=rpc(B,'match_client',p_client_id=cid); check('B match_client on A client -> E_CLIENT_NOT_FOUND', s>=400 and (e or {}).get('message')=='E_CLIENT_NOT_FOUND', str(e)[:100])
s,e=rpc(B,'join_agency',p_code='NOSUCH',p_full_name='x'); check('bad join code -> E_BAD_AGENCY_CODE', s>=400 and (e or {}).get('message')=='E_BAD_AGENCY_CODE', str(e)[:100])
s,_=rpc(A,'publish_object',p_object_id=oid,p_published=False)
s,e=rpc(B,'request_cobroke',p_network_object_id=oid); check('cobroke on unpublished -> E_NOT_PUBLISHED', s>=400 and (e or {}).get('message')=='E_NOT_PUBLISHED', str(e)[:100])
print('\nSUMMARY', sum(o for _,o in res),'/',len(res))
