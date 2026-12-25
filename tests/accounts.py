"""Temporary accounts, a real loopback email OTP, and a full management rehearsal."""
import os
from pathlib import Path
import re
import sqlite3
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
from aiosmtpd.controller import Controller
from playwright.sync_api import sync_playwright
from workflow import Inbox

url = 'http://127.0.0.1:18151'
app = Path('target/debug/iqmrs.exe' if sys.platform == 'win32' else 'target/debug/iqmrs').resolve()


def exercise(p, folder, inbox):
    def click(label):
        p.get_by_role('button', name=label, exact=True).first.click()

    def post(method, body, expected):
        response=p.request.post(url + '/api/' + method, headers={'x-iqmrs':'1'}, data=body)
        assert response.status == expected, (method, response.status)

    def check_width():
        for w in (1400, 970, 760, 390, 320):
            p.set_viewport_size(dict(width=w,height=820))
            assert p.evaluate("document.documentElement.scrollWidth <= innerWidth"), w
        p.set_viewport_size(dict(width=1400,height=900))

    p.set_default_timeout(6000)
    p.goto(url)
    p.fill('[name=password]',(folder/'var/admin.txt').read_text().strip())
    click('Sign in')
    click('Admin')
    click('People')
    email='rehearsal@example.invalid'
    p.fill('[name=name]','Training Admin')
    p.fill('[name=email]',email)
    p.select_option('[name=role]','admin')
    click('Create invitation')
    code=p.locator('.note code').inner_text()
    assert len(code)==32
    assert inbox.messages[0]['To']==email and code in inbox.messages[0].get_body().get_content()
    p.once("dialog",lambda d:d.accept())
    click("Resend")
    p.wait_for_function("old=>document.querySelector('.note code')?.innerText?.length===32 && document.querySelector('.note code').innerText!==old",arg=code)
    post('account',dict(op='activate',email=email,code=code,password='temporary test password'),401)
    code=p.locator('.note code').inner_text()
    assert code in inbox.messages[-1].get_body().get_content()
    check_width()
    expired = dict(op='invite',email='expired@example.invalid',name='Expired',role='operator')
    stale = p.request.post(url+'/api/account',headers={'x-iqmrs':'1'},data=expired).json()['invite']
    with sqlite3.connect(folder/'var/quality.sqlite') as db:
        db.execute('update accounts set expires=0 where email=?',(expired['email'],))
    post('account',dict(op='activate',email=expired['email'],code=stale,password='temporary test password'),401)
    click('Sign out')
    p.goto(url+'/?activate=1#invite='+code+'&email='+email)
    p.wait_for_selector('[name=code]')
    assert p.input_value('[name=code]')==code and p.input_value('[name=email]')==email
    assert '#' not in p.url
    password='private-example-activated'
    p.fill('[name=password]',password)
    click('Activate account')
    click('My profile')
    p.get_by_text('No verified mobile',exact=False).first.wait_for()
    click('Close')
    post('account',dict(op='invite',name='other',role='super',email='boss@example.invalid'),403)
    post('account',dict(op='activate',email=email,code=code,password=password),401)
    post('account',dict(op='challenge',purpose='bind',phone='not-a-number'),400)
    click('Sign out')
    p.select_option('[name=username]','named')
    p.fill('[name=email]',email)
    p.fill('[name=password]',password)
    click('Sign in')
    click('Sign out')
    p.select_option('[name=username]','email')
    p.fill('[name=email]',email)
    click('Request code')
    p.locator('[name=code]').wait_for()
    for _ in range(100):
        if len(inbox.messages)>=4: break
        p.wait_for_timeout(50)
    assert len(inbox.messages)==4 and inbox.messages[-1]['To']==email
    pin=re.search(r'\b[0-9]{6}\b',inbox.messages[-1].get_body().get_content())[0]
    p.fill('[name=code]',pin)
    click('Sign in')
    click('Management demo')
    check_width()
    if os.getenv('CAPTURES'):
        p.screenshot(path=os.path.join(os.environ['CAPTURES'],'rehearsal.png'))
    click('Run normal window')
    click('Trigger spike')
    p.get_by_text('Manager escalation triggered.',exact=True).wait_for(timeout=13000)
    check_width()
    if os.getenv('CAPTURES'):
        p.mouse.move(0,0)
        p.screenshot(path=str(Path(os.environ['CAPTURES'])/'rehearsal.png'))
    click('Open incident')
    click('Acknowledge')
    click('Use example')
    click('Start investigation')
    for attempt in range(2):
        p.locator('.branch').first.click()
        click('Use example')
        click('Confirm cause')
        if attempt: click('Alternative action')
        click('Review validation plan')
        click('Use example' if attempt else 'Use failed trial')
        click('Evaluate results')
    click('Use example')
    p.check('input[type=checkbox]')
    click('Approve & close')
    p.get_by_text('Closed incident',exact=False).first.wait_for()
    click('Quality tools & 8D')
    p.get_by_text('5 Whys',exact=True).click()
    p.get_by_label('Why 1',exact=True).fill('Guide wear')
    if shutil.which('pdftotext'):
        pdf=folder/'8d.pdf'
        p.pdf(path=str(pdf))
        text=subprocess.check_output(['pdftotext',str(pdf),'-']).decode()
        assert 'Guide wear' in text and 'Verification' in text and 'Approved by' in text, text[:300]
    click('Close')
    click('View knowledge base')
    p.get_by_text('worn guide',exact=False).first.wait_for()
    click('Exit demo')
    click('Notifications')
    p.get_by_text('0 unread',exact=False).first.wait_for()
    click('Close')
    assert len(inbox.messages)==4
    # Test browser OAuth and transmission only with a synthetic provider.
    import json
    import base64
    from email.parser import BytesParser
    calls=[]
    p.route('https://accounts.google.com/gsi/client', lambda route:route.fulfill(
        content_type='text/javascript',
        body='window.google={accounts:{oauth2:{initTokenClient:o=>({requestAccessToken:()=>o.callback({access_token:"only-a-fixture",expires_in:3600})})}}}'))
    cors={'Access-Control-Allow-Origin':url,'Access-Control-Allow-Headers':'authorization, content-type','Access-Control-Allow-Methods':'GET, POST, OPTIONS'}
    def handle(route):
        if route.request.method=='OPTIONS':
            route.fulfill(status=200,headers=cors)
        elif 'userinfo' in route.request.url:
            route.fulfill(json={'email':email,'email_verified':True},headers=cors)
        else:
            assert route.request.method=='POST'
            raw=json.loads(route.request.post_data)['raw']
            calls.append(BytesParser().parsebytes(base64.urlsafe_b64decode(raw+'===')))
            route.fulfill(json={'id':'mock-only-'+str(len(calls))},headers=cors)
    p.route('https://www.googleapis.com/**',handle)
    p.route('https://gmail.googleapis.com/**',handle)
    click('Management demo')
    click('Admin')
    p.get_by_label('Google client ID').fill('fixture.apps.googleusercontent.com')
    click('Connect Gmail')
    click('Send test to myself')
    p.get_by_text('mock-only-1',exact=False).first.wait_for()
    click('Open simulator')
    p.locator('input[type=checkbox]').check()
    click('Run normal window')
    assert len(calls)==1
    click('Trigger spike & email me')
    p.get_by_text('mock-only-2',exact=False).first.wait_for()
    assert len(calls)==2 and calls[1]['To']==email and calls[1]['Cc'] is None
    assert b'Failure tree' in calls[1].get_payload(decode=True)
    assert not p.evaluate("JSON.stringify(localStorage)+JSON.stringify(sessionStorage)").count('only-a-fixture')
    click('Exit demo')
    owner=p.context.browser.new_page()
    r=owner.request.post(url+'/api/login',headers={'x-iqmrs':'1'},data={'role':'admin','password':(folder/'var/admin.txt').read_text().strip()})
    assert r.ok
    assert owner.request.post(url+'/api/account',headers={'x-iqmrs':'1'},data={'op':'disable','email':email}).ok
    assert p.request.get(url+'/api/state',headers={'x-iqmrs':'1'}).status == 401
    post('login',dict(role='named',password=password,email=email),401)
    print('Invites, activation, access boundaries, password and email OTP, demo isolation, escalation, rework, 8D and revocation passed.')


if __name__=='__main__':
    inbox=Inbox()
    relay=Controller(inbox,hostname='127.0.0.1',port=18152)
    with TemporaryDirectory() as d:
        folder=Path(d)
        shutil.copytree('dist',folder/'dist')
        env={k:v for k,v in os.environ.items() if not k.startswith('IQMRS_')}
        relay.start()
        process=subprocess.Popen([str(app)],cwd=d,env=dict(env,IQMRS_BIND='127.0.0.1:18151',IQMRS_LOCAL_SMTP_PORT='18152'))
        try:
            with sync_playwright() as pw:
                browser=pw.chromium.launch(executable_path=shutil.which('chromium'))
                page=browser.new_page()
                errors=[]
                page.on('pageerror',lambda e:errors.append(str(e)))
                exercise(page,folder,inbox)
                assert not errors,errors
                browser.close()
        finally:
            process.terminate()
            process.wait(timeout=5)
            relay.stop()
