"""Exercise database recovery and mail retries in a disposable, offline installation."""
from pathlib import Path
from http.client import HTTPConnection
import json
import os
import subprocess
import sys
import tempfile
import time

from aiosmtpd.controller import Controller
from workflow import Inbox


def run():
    app = Path('target/debug/iqmrs.exe' if sys.platform == 'win32' else 'target/debug/iqmrs').resolve()
    env = {k: v for k, v in os.environ.items() if not k.startswith('IQMRS_')}
    env.update(IQMRS_BIND='127.0.0.1:18141', IQMRS_LOCAL_SMTP_PORT='18142', IQMRS_SECONDS='5')
    inbox = Inbox()
    smtp = Controller(inbox, hostname='127.0.0.1', port=18142)
    with tempfile.TemporaryDirectory() as folder:
        def start():
            proc = subprocess.Popen([str(app)], cwd=folder, env=env, stdout=subprocess.PIPE, text=True)
            for message in proc.stdout:
                if 'listening' in message:
                    return proc
            raise AssertionError('Server failed to start')

        cookie = ''

        def call(path, data=None, expected=200):
            nonlocal cookie
            http = HTTPConnection('127.0.0.1', 18141, timeout=5)
            headers = {'X-IQMRS': '1', 'Content-Type': 'application/json', 'Cookie': cookie}
            http.request('GET' if data is None else 'POST', '/api/' + path,
                         json.dumps(data) if data is not None else None, headers)
            response = http.getresponse()
            if response.getheader('Set-Cookie'):
                cookie = response.getheader('Set-Cookie').split(';')[0]
            body = response.read()
            http.close()
            assert response.status == expected, response.status
            if expected == 200:
                return json.loads(body)

        def wait_for(index, status):
            for _ in range(100):
                jobs = call('state')['plant']['jobs']
                if len(jobs) > index and jobs[index]['status'] == status:
                    return
                time.sleep(.12)
            raise AssertionError(status)

        proc = start()
        serving = False
        try:
            credentials = {'role': 'admin', 'password': (Path(folder)/'var/admin.txt').read_text().strip()}
            call('state', expected=401)
            call('login', credentials)
            call('action', dict(op='sample', station=2, n=400, r=16, confirm=False))
            wait_for(0, 'Failed')
            proc.terminate()
            proc.wait(timeout=4)
            smtp.start()
            serving = True
            proc = start()
            call('state', expected=401)
            call('login', credentials)
            state = call('state')['plant']
            assert state['cases'][0]['id'] == 45 and state['jobs'][0]['status'] == 'Failed'
            call('action', dict(op='retry', job=0))
            wait_for(0, 'Accepted')
            call('action', dict(op='retry', job=0), expected=400)
            wait_for(1, 'Accepted')
            assert len(inbox.messages) == 2
            assert 'quality.manager' in inbox.messages[-1]['Cc']
            print('Login, persistence, SMTP failure, manual retry and unattended escalation passed.')
        finally:
            proc.terminate()
            proc.wait(timeout=5)
            if serving:
                smtp.stop()


if __name__ == '__main__':
    run()
