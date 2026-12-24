"""Optional browser acceptance test. Run against a local build served on port 3000."""
from email import policy
from email.parser import BytesParser
import os
from pathlib import Path
import shutil
from playwright.sync_api import sync_playwright

def run(p):
    p.set_default_timeout(3000)
    p.goto(os.getenv("DEMO_URL", "http://127.0.0.1:3000/"))
    p.evaluate("document.fonts.ready")
    def click(a):
        p.locator(f'[data-action="{a}"]').first.click()
    def submit():
        p.locator("#record .end button:not([type=button])").click()
    def has(s):
        assert s in p.locator("body").inner_text(), s
    def shot(name, selector=None):
        if "CAPTURES" not in os.environ:
            return
        target = p.locator(selector) if selector else p
        target.screenshot(path=str(Path(os.environ["CAPTURES"]) / (name + ".png")))
    has('13,560')
    has('0.91%')
    assert p.locator('tbody tr').count() == 12
    shot('dashboard')
    shot('dashboard-cut','.stats + .pair')
    p.select_option('#line','1')
    assert p.locator('tbody tr').count() == 3
    p.select_option('#status','Critical')
    assert p.locator('tbody tr').count() == 1
    p.select_option('#line','0')
    click("mail:INC-0045")
    shot('mail','dialog')
    with p.expect_download() as download:
        click("eml:INC-0045")
    message=BytesParser(policy=policy.default).parsebytes(download.value.path().read_bytes())
    assert '48 rejects' in message.get_body().get_content()
    assert 'known-good' in next(message.iter_attachments()).get_content()
    click('dismiss')
    click("open:INC-0045")
    click('tick')
    has('Quality manager')
    submit()
    click("fill")
    submit()
    click('branch:0')
    click('fill')
    shot('rca','.form')
    submit()
    click("option:other")
    assert 'spare' in p.locator('textarea[name=action]').input_value()
    click("option:primary")
    shot('action','.form')
    submit()
    click('fill')
    shot('validation','.form')
    p.fill('[name=r]', '1')
    submit()
    has("Validation failed")
    click('branch:0')
    click('fill')
    submit()
    submit()
    click('fill')
    submit()
    click('fill')
    submit()
    has('Quality sign-off')
    p.check('[name=approved]')
    submit()
    has('Closed incident')
    click('library')
    p.fill('#find','KB-0045')
    p.locator('.lesson summary').first.click()
    has('worn guide')
    p.mouse.move(0,0)
    shot('lesson','.lesson')
    p.reload()
    has('0 critical, 1 warning')
    click('simulate')
    p.select_option('[name=station]','LT-01')
    p.locator('#sample button').click()
    has('INC-0047')
    click('open:INC-0047')
    has('KB-0045')
    click('home')
    click('reset')
    click('restart')
    for w in [1440,1280,1100,1024,800,540,390,320]:
        p.set_viewport_size({'width':w, 'height':875})
        assert p.evaluate('document.documentElement.scrollWidth<=innerWidth'),w
        if w in (390,1024):
            shot('viewport'+str(w))
    p.set_viewport_size({'width':390,'height':844})
    click("open:INC-0045")
    submit()
    click("fill")
    submit()
    click("branch:new")
    for name,value in [('cause','New example'),('action','Original action'),('checks','Inspect a sample.'),('evidence','<img src=x onerror=alert(1)>')]:
        p.fill('[name='+name+']',value)
    submit()
    assert not p.locator('img').count()
    p.fill('[name=action]', 'Alternative corrective action')
    submit()
    click('fill')
    submit()
    click('fill')
    p.check('[name=approved]')
    submit()
    click('library')
    p.fill('#find','Alternative corrective action')
    has('New example')
    print('Browser workflow passed')

if __name__ == '__main__':
    with sync_playwright() as pw:
        b=pw.chromium.launch(executable_path=shutil.which("chromium"),headless=True)
        p=b.new_page(viewport={'width':1280,'height':690},device_scale_factor=1.5)
        errors=[]
        p.on('pageerror',lambda e:(print(e),errors.append(e)))
        run(p)
        assert not errors,errors
        b.close()
