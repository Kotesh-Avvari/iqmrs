"""Isolated end-to-end rehearsal with real SMTP on loopback. Never reads installed credentials."""
from email import policy
from email.parser import BytesParser
from pathlib import Path
import os
import shutil
import subprocess
import sys
import tempfile
import time

from aiosmtpd.controller import Controller
from playwright.sync_api import sync_playwright


class Inbox:
    def __init__(self):
        self.messages = []

    async def handle_DATA(self, server, session, envelope):
        self.messages.append(BytesParser(policy=policy.default).parsebytes(envelope.content))
        return '250 accepted'


def exercise(p, temp, inbox):
    def click(label):
        p.get_by_role('button', name=label, exact=True).first.click()

    def has(value):
        p.get_by_text(value, exact=False).first.wait_for()

    def capture(name, selector=None):
        if folder := os.getenv('CAPTURES'):
            p.mouse.move(0, 0)
            p.evaluate('document.fonts.ready')
            p.add_style_tag(content='.toast{display:none!important}')
            target = p.locator(selector) if selector else p
            target.screenshot(path=str(Path(folder) / (name + '.png')))

    def login(role):
        p.select_option('select[name=username]', role)
        p.fill('input[name=password]', (temp / 'var' / (role + '.txt')).read_text().strip())
        click('Sign in')
        p.locator('.dashboard').wait_for()

    p.set_default_timeout(5500)
    p.goto('http://127.0.0.1:18131/')
    p.locator('.loginbox').wait_for()
    capture('sign-in')
    login('admin')
    assert p.locator('.linepane').count()==4
    assert p.locator('.route>button').count()==18
    assert p.locator('.keys button').count()==19
    click('Expand SPR4.1')
    assert p.locator('.linepane').count()==1
    click('All lines')
    click('Walkthrough')
    click('Close')
    click('Admin')
    p.locator('form input').nth(0).fill('line1.supervisor@example.invalid')
    p.locator('form input').nth(1).fill('leak.quality@example.invalid')
    click('Save route')
    p.get_by_role('button', name='Send test').wait_for()
    capture('routing')
    click('Send test')
    has('Accepted')
    assert len(inbox.messages) == 1
    assert 'quality.manager' in inbox.messages[0]['Cc']
    click('Changes')
    has('line1.supervisor')
    click('Overview')
    click('12 windows')
    click('24 windows')
    click('Explore failure tree')
    click('Guide')
    click('Diagram')
    click('Listen')
    click('Pause')
    click('Close')
    click('Start PLC simulator')
    p.get_by_text('2 rejected of 400', exact=False).first.wait_for(timeout=9000)
    capture('monitor', '.dashboard')
    p.locator('.alert').wait_for(timeout=8000)
    capture('spike', '.dashboard')
    click('Email')
    has('Accepted')
    capture('alert-mail', 'dialog')
    p.get_by_text('Escalation ·', exact=False).first.wait_for(timeout=15000)
    p.locator('dialog .Accepted').wait_for()
    capture('escalation','dialog')
    assert len(inbox.messages) == 3
    a, b = inbox.messages[1:3]
    assert 'line1.supervisor' in a['To'] and 'leak.quality' in a['Cc'] and 'quality.manager' not in a['Cc']
    assert 'quality.manager' in b['Cc'] and b['In-Reply-To'] == a['Message-ID']
    assert '16 of 400' in a.get_body().get_content()
    assert 'O-ring' in next(a.iter_attachments()).get_content()
    for name in ['Failure tree', 'Save email']:
        with p.expect_download():
            click(name)
    click('Close')
    click('Open incident')
    click('Acknowledge')
    click('Use example')
    capture('contain', '.paper')
    click('Start investigation')
    p.locator('.branch').first.click()
    click('Use example')
    capture('cause', '.paper')
    click('Confirm cause')
    click('Alternative action')
    click('Suggested action')
    capture('action', '.paper')
    click('Review validation plan')
    click('Use example')
    capture('validation', '.paper')
    click('Evaluate results')
    p.locator('[name=reviewer]').wait_for()
    click('Use example')
    p.check('input[type=checkbox]')
    click('Approve & close')
    has('Closed incident')
    capture('closure', '.paper')
    with p.expect_download():
        click('Report')
    click('View knowledge base')
    p.fill('input[type=search]', 'KB-0045')
    has('A worn guide')
    with p.expect_download():
        click('Export lessons')
    p.locator('.entry').first.click()
    click('All incidents')
    p.locator('select').first.select_option(label='Closed')
    has('INC-0045')
    click('Overview')
    p.get_by_label('Monitor station').select_option('4')
    click('Add sample')
    click('Record sample')
    has('INC-0046')
    click('Open incident')
    click('Acknowledge')
    click('Use example')
    click('Start investigation')
    click('Record a new cause')
    p.fill('[name=cause]', 'New example')
    p.fill('[name=evidence]', 'Inspection record')
    click('Confirm cause')
    p.fill('[name=action]', 'New correction')
    p.fill('[name=check]', 'Reference comparison')
    click('Review validation plan')
    click('Use example')
    p.fill('[name=r]', '1')
    click('Evaluate results')
    has('Review the previous attempt')
    p.locator('.branch').last.click()
    click('Use example')
    click('Confirm cause')
    click('Review validation plan')
    click('Use example')
    click('Evaluate results')
    click('Return to investigation')
    has('Review the previous attempt')
    click('Overview')
    click('View PF-04')
    p.get_by_label('Filter line').select_option('4')
    p.get_by_label('Filter status').select_option('Normal')
    with p.expect_download():
        click('CSV')
    click('Start PLC simulator')
    click('Stop simulator')
    for v in ('Overview', 'Admin','Incidents','Knowledge base'):
        p.locator('nav button').filter(has_text=v).click()
        for width in [1440,1024,820,390,320]:
            p.set_viewport_size(dict(width=width,height=840))
            assert p.evaluate('document.documentElement.scrollWidth<=innerWidth'), (v,width)
    p.set_viewport_size(dict(width=1400,height=900))
    click('Overview')
    click('SPR4.1 OP7 WS')
    assert p.get_by_label('Monitor station').input_value()=='14'
    click('Add sample')
    click('Record sample')
    p.locator('.route button.fault[aria-label="SPR4.1 OP7 WS alert"]').wait_for()
    capture('ws','.dashboard')
    click('SPR4.1 OP7 WS alert')
    has('WS check outside limits')
    click('Sign out')
    login('operator')
    assert not p.get_by_role('button', name='Admin').count()
    r = p.request.post('http://127.0.0.1:18131/api/action',data={'op':'test','station':0},headers={'x-iqmrs':'1'})
    assert not r.ok
    click('Knowledge base')
    has('KB-0045')
    assert any('torque' in str(m['Cc']) and 'line2' in m['To'] for m in inbox.messages)
    print(len(inbox.messages), 'SMTP messages verified. Browser workflow passed.')


def run():
    inbox = Inbox()
    smtp = Controller(inbox, hostname='127.0.0.1', port=18132)
    app = Path('target/debug/iqmrs.exe' if sys.platform=='win32' else 'target/debug/iqmrs').resolve()
    with tempfile.TemporaryDirectory() as folder:
        temp = Path(folder)
        shutil.copytree('dist',temp / 'dist')
        env = {k:v for k,v in os.environ.items() if not k.startswith('IQMRS_')}
        smtp.start()
        proc = subprocess.Popen([str(app)],cwd=temp,env=dict(env,IQMRS_BIND='127.0.0.1:18131',IQMRS_LOCAL_SMTP_PORT='18132'))
        try:
            with sync_playwright() as pw:
                browser = pw.chromium.launch(executable_path=shutil.which('chromium'))
                page = browser.new_page(viewport=dict(width=1366,height=880))
                errors = []
                page.on('pageerror',lambda err: errors.append(str(err)))
                exercise(page,temp,inbox)
                assert not errors,errors
                browser.close()
        finally:
            proc.terminate()
            proc.wait(timeout=5)
            smtp.stop()


if __name__ == '__main__':
    run()
