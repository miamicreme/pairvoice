"""Real application smoke tests using only an isolated loopback Supabase fixture.
No production credentials, requests, or writes. Optional Chromium checks use Playwright.
"""
import base64, http.cookiejar, json, os, subprocess, sys, threading, time, urllib.error, urllib.parse, urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

BASE='http://127.0.0.1:18301'
MOCK='http://127.0.0.1:18302'
ROLES=['SUPER_ADMIN','OPERATIONS','QA_REVIEWER','PAYMENTS','SUPPORT','VIEW_ONLY','NONE','OWNER']
USERS={r:f'10000000-0000-4000-8000-{i+1:012d}' for i,r in enumerate(ROLES)}
PAIR='20000000-0000-4000-8000-000000000001'
CAMPAIGN='30000000-0000-4000-8000-000000000001'
NOW='2026-01-01T00:00:00Z'
reviews=[]
def b64(x):return base64.urlsafe_b64encode(json.dumps(x,separators=(',',':')).encode()).decode().rstrip('=')
def user(role):
    return {'id':USERS[role],'email':role.lower()+'@fixture.invalid','aud':'authenticated','role':'authenticated','email_confirmed_at':NOW,'created_at':NOW,'app_metadata':{},'user_metadata':{}}
def token(role):return b64({'alg':'HS256','typ':'JWT'})+'.'+b64({'sub':USERS[role],'exp':int(time.time())+3600,'iat':int(time.time()),'role':'authenticated','aud':'authenticated'})+'.fixture-signature'
def session(role):return {'access_token':token(role),'refresh_token':'fixture-'+role,'expires_in':3600,'expires_at':int(time.time())+3600,'token_type':'bearer','user':user(role)}
controls=[{'subsystem':s,'enabled':s!='PAYOUT','reason':'Isolated test','updated_at':NOW} for s in ['MATCHING','WORK','MESSAGING','REFERRAL','PAYOUT']]
metrics={'approvedPairs':2,'launchTarget':20,'qaApprovedPairs':4,'launchProgress':10,'activePairs':3,'leads':7,'converted':4,'approvalRate':50,'qaPairs':8,'financials':[],'pipeline':[{'state':'READY','count':3}]}
def requester(header):
    try:
        body=header.split()[1].split('.')[1]; uid=json.loads(base64.urlsafe_b64decode(body+'='*(-len(body)%4)))['sub']
        return next(r for r,u in USERS.items() if u==uid)
    except Exception:return None
class Fixture(BaseHTTPRequestHandler):
    def log_message(self,*args):pass
    def reply(self,data,status=200,total=None):
        body=json.dumps(data).encode()
        self.send_response(status);self.send_header('Content-Type','application/json')
        if total is not None:self.send_header('Content-Range',f'0-{max(0,total-1)}/{total}' if total else '*/0')
        self.send_header('Content-Length',str(len(body)));self.end_headers()
        if self.command!='HEAD':self.wfile.write(body)
    def do_GET(self):self.handle_request()
    def do_HEAD(self):self.handle_request()
    def do_POST(self):self.handle_request()
    def handle_request(self):
        url=urllib.parse.urlsplit(self.path);path=url.path;q=urllib.parse.parse_qs(url.query)
        payload=json.loads(self.rfile.read(int(self.headers.get('Content-Length','0'))) or b'{}')
        if path=='/auth/v1/verify':
            r=payload.get('token_hash','')
            return self.reply(session(r)) if r in ROLES else self.reply({'error':'invalid fixture'},400)
        if path=='/auth/v1/logout':return self.reply({})
        if path=='/auth/v1/user':
            r=requester(self.headers.get('Authorization',''))
            return self.reply(user(r)) if r else self.reply({'error':'unauthorized'},401)
        if path.startswith('/rest/v1/rpc/'):
            name=path.split('/')[-1]
            if name=='admin_mission_metrics':return self.reply(metrics)
            if name=='admin_growth_funnel':return self.reply({'uniqueSessions':1,'client':{},'business':{},'sources':[]})
            if name=='subsystem_is_enabled':return self.reply(False)
            if name=='admin_latest_payout_attempts':return self.reply([])
            if name=='admin_claim_verified_owner':return self.reply({'ok':True})
            if name=='record_pair_review':
                if payload.get('p_pair_id')!=PAIR:return self.reply({'message':'Invalid mock pair'},400)
                reviews.append(payload);return self.reply({'ok':True})
            return self.reply({'message':'Unexpected fixture RPC '+name},400)
        if not path.startswith('/rest/v1/'):return self.reply({'error':'fixture route missing'},404)
        table=path.split('/')[-1]
        records=[]
        if table=='admin_memberships':
            uid=q.get('user_id',[''])[0].removeprefix('eq.')
            r=next((r for r,v in USERS.items() if v==uid),None)
            records=([{'role':r,'active':True,'user_id':uid}] if r and r not in ('NONE','OWNER') else []) if uid else [{'role':'SUPER_ADMIN','active':True,'user_id':USERS['SUPER_ADMIN']}]
        elif table=='subsystem_controls':records=controls
        elif table=='pairs':
            records=[{'id':PAIR,'public_code':'QA-FIXTURE','state':'SUBMITTED','campaign_id':CAMPAIGN,'created_at':NOW,'updated_at':NOW,'campaigns':{'name':'Isolated QA'}}]
        elif table=='campaigns':
            records=[{'id':CAMPAIGN,'slug':'qa-fixture','name':'Isolated QA','provider':'QA_MOCK','active':True}]
        elif table=='payouts':
            records=[{'id':'40000000-0000-4000-8000-000000000001','participant_id':USERS['NONE'],'amount_cents':100,'currency':'USD','state':'REQUESTED','provider':'PAYPAL','participants':{'first_name':'Fixture','public_code':'QA-P'}}]
        elif table=='leads':
            records=[{'id':'lead','first_name':'Fixture','email':'fixture@fixture.invalid','market_code':'US','status':'LEAD','marketing_consent':False,'created_at':NOW}]
        if self.command not in ('GET','HEAD'):return self.reply({'message':'Fixture does not permit table mutations'},400)
        total=len(records)
        if 'application/vnd.pgrst.object+json' in self.headers.get('Accept',''):
            return self.reply(records[0] if records else None,total=total)
        return self.reply(records,total=total)
def http_session(role,expected='Mission Control'):
    opener=urllib.request.build_opener(urllib.request.ProxyHandler({}),urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
    post=urllib.parse.urlencode({'token_hash':role,'type':'magiclink','next':'/admin','lang':'en'}).encode()
    # A signed-in nonadmin fixture has no participant record. Test only supported admin roles.
    with opener.open(urllib.request.Request(BASE+'/auth/confirm/complete',data=post),timeout=20) as response:
        assert expected in response.read().decode(),f'{role} did not reach the expected page'
    return opener
def get(opener,path):
    try:
        with opener.open(BASE+path,timeout=20) as r:return r.status,r.read().decode()
    except urllib.error.HTTPError as e:return e.code,e.read().decode()
def run_http():
    allowed={'SUPER_ADMIN':['qa','payments','legal','campaigns','team','leads','participants','funnel','operations','readiness'],
             'OPERATIONS':['qa','campaigns','leads','participants','funnel','operations','readiness'],
             'QA_REVIEWER':['qa','funnel','readiness'],'PAYMENTS':['payments','funnel','operations','readiness'],
             'SUPPORT':['leads','participants','funnel','operations','readiness'],'VIEW_ONLY':['funnel','readiness']}
    for cycle in range(3):
        checks=0
        for role,paths in allowed.items():
            o=http_session(role)
            status,html=get(o,'/admin')
            assert status==200 and 'Mission Control' in html and 'admin-mobile-nav' in html and '<h2>Workspaces</h2>' not in html
            checks+=1
            for path in paths:
                status,html=get(o,'/admin/'+path)
                assert status==200 and 'Access denied' not in html and 'unavailable</h1>' not in html.lower(),(role,path,status)
                checks+=1
            for path in ['qa','payments','legal']:
                if path not in paths:
                    status,html=get(o,'/admin/'+path)
                    assert 'Access denied' in html,(role,path,status)
                    checks+=1
            for path,roles in [('payouts',['SUPER_ADMIN','PAYMENTS']),('catalog',['SUPER_ADMIN','OPERATIONS']),('pairs',['SUPER_ADMIN','OPERATIONS','QA_REVIEWER','SUPPORT'])]:
                status,_=get(o,'/api/admin/'+path)
                assert status==(200 if role in roles else 403),(role,path,status)
                checks+=1
        owner=http_session('OWNER','Complete owner setup')
        status,html=get(owner,'/admin');assert 'Claim configured owner access' in html and 'Mission Control' not in html
        status,_=get(owner,'/api/admin/payouts');assert status==403
        checks+=2
        print(f'Authenticated application cycle {cycle+1}: {checks} page/API checks passed',flush=True)
def run_browser():
    from playwright.sync_api import sync_playwright
    with sync_playwright() as p:
        browser=p.chromium.launch()
        for cycle,width in enumerate([320,390,1280],1):
            ctx=browser.new_context(viewport={'width':width,'height':900})
            page=ctx.new_page()
            page.request.post(BASE+'/auth/confirm/complete',form={'token_hash':'SUPER_ADMIN','type':'magiclink','next':'/admin','lang':'en'})
            for path in ['', '/leads','/participants','/campaigns','/qa','/payments','/funnel','/operations','/readiness','/legal','/team']:
                page.goto(BASE+'/admin'+path)
                page.locator('main h1').wait_for()
                assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'),(width,path,'overflow')
                assert page.evaluate('document.querySelector(".admin-top").getBoundingClientRect().bottom <= document.querySelector("main").getBoundingClientRect().top + 1'),(width,path,'navigation overlap')
            page.goto(BASE+'/admin')
            if width<=800:
                page.get_by_label('Admin workspace').select_option('/admin/qa');page.wait_for_url('**/admin/qa')
            else:
                page.get_by_role('link',name='QA queue').click();page.wait_for_url('**/admin/qa')
            page.get_by_role('button',name='Pass internal QA').click()
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'),(width,'QA form overflow')
            page.get_by_label('Review notes (optional)').fill('Isolated fixture verification')
            page.get_by_label('Confirm this recorded review').check()
            page.get_by_role('button',name='Record decision').click()
            page.get_by_text('Review recorded for QA-FIXTURE.').wait_for()
            page.goto(BASE+'/admin/payments')
            page.get_by_role('button',name='Payouts paused').wait_for(timeout=10000)
            assert page.get_by_role('button',name='Payouts paused').is_disabled()
            print(f'Chromium cycle {cycle}: eleven layouts at {width}px, navigation, QA confirmation and payout pause passed',flush=True)
            ctx.close()
        browser.close()
    assert len(reviews)==3
if __name__=='__main__':
    fixture=ThreadingHTTPServer(('127.0.0.1',18302),Fixture)
    threading.Thread(target=fixture.serve_forever,daemon=True).start()
    env={**os.environ,'NEXT_PUBLIC_SUPABASE_URL':MOCK,'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY':'fixture-public-key','SUPABASE_SERVICE_ROLE_KEY':'fixture-service-key','PAIRVOICE_ENVIRONMENT':'test','PAIRVOICE_OWNER_EMAIL':'owner@fixture.invalid','NEXT_PUBLIC_SITE_URL':BASE,'NO_PROXY':'127.0.0.1,localhost','no_proxy':'127.0.0.1,localhost'}
    with open('/tmp/pairvoice-admin-fixture.log','w') as log:
        server=subprocess.Popen(['node','node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p','18301'],env=env,stdout=log,stderr=log)
        try:
            for _ in range(60):
                try:
                    urllib.request.build_opener(urllib.request.ProxyHandler({})).open(BASE+'/api/health',timeout=1);break
                except urllib.error.HTTPError:break
                except Exception:time.sleep(0.5)
            run_http()
            if '--browser' in sys.argv:run_browser()
        finally:
            server.terminate();server.wait(timeout=10);fixture.shutdown()
