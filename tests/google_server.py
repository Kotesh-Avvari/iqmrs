"""Browser + server Gmail exercise. Uses only synthetic identities and loopback services.

Run after npm run build. Builds a temporary test binary with loopback Google URLs.
The regular executable has fixed Google endpoints and no endpoint overrides.
"""

import base64
import json
import os
import re
import secrets
import shutil
import sqlite3
import ssl
import subprocess
import tempfile
from email import policy
from email.parser import BytesParser
from http.client import HTTPConnection
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from time import monotonic, sleep, time
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import sync_playwright

SITE = "https://quality.test:18443"
FAKE = "http://127.0.0.1:18192"
OWNER = "manager@example.invalid"
TO = "quality@example.invalid"
CLIENT = "test-only.apps.googleusercontent.com"
SEND = "https://www.googleapis.com/auth/gmail.send"
APP = Path.cwd()
SECRET = secrets.token_urlsafe(32)
MAIL = []
TOKEN = secrets.token_urlsafe(32)


def build(tmp):
    for name in ["src", "cuda", "plc"]:
        shutil.copytree(
            APP / name,
            tmp / name,
            ignore=shutil.ignore_patterns(
                "__pycache__", "*.pem", "*.key", "*.local.json"
            ),
        )
    shutil.copyfile("Cargo.lock", tmp / "Cargo.lock")
    (tmp / "Cargo.toml").write_text(
        Path("Cargo.toml").read_text()
        + '\n[[bin]]\nname="iqmrs-google-fixture"\npath="src/main.rs"\n'
    )
    for filename, domains in [
        ("accounts.rs", ["https://www.googleapis.com/oauth2/v3/certs"]),
        (
            "sender.rs",
            [
                "https://oauth2.googleapis.com/token",
                "https://www.googleapis.com/oauth2/v3/userinfo",
                "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
            ],
        ),
    ]:
        source = tmp / "src" / filename
        text = source.read_text()
        for endpoint in domains:
            assert text.count(endpoint) == 1
            text = text.replace(endpoint, FAKE + urlsplit(endpoint).path)
        source.write_text(text)
    subprocess.run(
        [
            "cargo",
            "build",
            "--locked",
            "--bin",
            "iqmrs-google-fixture",
            "--target-dir",
            str(APP / "target"),
        ],
        cwd=tmp,
        check=True,
    )
    return (
        APP
        / "target/debug"
        / ("iqmrs-google-fixture.exe" if os.name == "nt" else "iqmrs-google-fixture")
    )


def identity():
    # Generate an ephemeral key and sign an ID token, exercising normal signature verification.
    script = """
      const c=require("node:crypto");
      const {privateKey,publicKey}=c.generateKeyPairSync("rsa",{modulusLength:2048});
      const part=x=>Buffer.from(JSON.stringify(x)).toString("base64url");
      const jwt=part({alg:"RS256",kid:"local"})+"."+part(JSON.parse(process.argv[1]));
      console.log(JSON.stringify([{...publicKey.export({format:"jwk"}),kid:"local",alg:"RS256"},
       jwt+"."+c.sign("sha256",Buffer.from(jwt),privateKey).toString("base64url")]));
    """
    return json.loads(
        subprocess.check_output(
            [
                "node",
                "-e",
                script,
                json.dumps(
                    {
                        "aud": CLIENT,
                        "iss": "https://accounts.google.com",
                        "exp": int(time()) + 900,
                        "hd": "example.invalid",
                        "email": OWNER,
                        "email_verified": True,
                        "sub": "training-only",
                    }
                ),
            ]
        )
    )


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass


class Google(Handler):
    revoked = False

    def reply(self, obj, status=200):
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(json.dumps(obj).encode())

    def do_GET(self):
        if self.path.endswith("certs"):
            return self.reply({"keys": [self.server.key]})
        assert self.headers["Authorization"] == "Bearer test-access"
        self.reply({"email_verified": True, "email": OWNER})

    def do_POST(self):
        raw = self.rfile.read(int(self.headers["Content-Length"]))
        if self.path == "/token":
            body = parse_qs(raw.decode())
            assert body["client_secret"] == [SECRET] and body["client_id"] == [CLIENT]
            if body["grant_type"] == ["authorization_code"]:
                assert body["redirect_uri"] == [SITE + "/gmail/callback"]
                assert len(body["code_verifier"][0]) >= 43 and body["code"] == [
                    "localcode"
                ]
                return self.reply(
                    {"refresh_token": TOKEN, "scope": "email openid " + SEND}
                )
            assert body["refresh_token"] == [TOKEN]
            if Google.revoked:
                return self.reply({"error": "invalid_grant"}, 400)
            return self.reply({"access_token": "test-access"})
        assert self.path == "/gmail/v1/users/me/messages/send"
        assert self.headers["Authorization"] == "Bearer test-access"
        msg = BytesParser(policy=policy.default).parsebytes(
            base64.urlsafe_b64decode(json.loads(raw)["raw"] + "===")
        )
        assert msg["From"] == OWNER
        MAIL.append(msg)
        self.reply({"id": "mock-" + str(len(MAIL))})


class Proxy(Handler):
    def do_GET(self):
        conn = HTTPConnection("127.0.0.1", 18191)
        try:
            body = self.rfile.read(int(self.headers.get("Content-Length", "0")))
            conn.request(self.command, self.path, body, dict(self.headers))
            resp = conn.getresponse()
            self.send_response(resp.status)
            for k, v in resp.getheaders():
                if k.lower() not in ["transfer-encoding", "connection"]:
                    self.send_header(k, v)
            self.end_headers()
            self.wfile.write(resp.read())
        except (BrokenPipeError, ConnectionResetError):
            pass
        finally:
            conn.close()

    do_POST = do_GET


def start(root, binary, env):
    p = subprocess.Popen(
        [str(binary)], cwd=root, env=env, stdout=subprocess.PIPE, text=True
    )
    assert any("listening" in msg for msg in p.stdout)
    return p


def run(tmp):
    binary = build(tmp)
    shutil.copytree(APP / "dist", tmp / "dist")
    env = {
        k: v
        for k, v in os.environ.items()
        if not k.startswith("IQMRS_") and not k.lower().endswith("_proxy")
    }
    env.update(
        IQMRS_MAIL_KEY=secrets.token_urlsafe(32),
        IQMRS_SECURE="1",
        IQMRS_PUBLIC_URL=SITE,
        IQMRS_BIND="127.0.0.1:18191",
        IQMRS_GOOGLE_CLIENT_ID=CLIENT,
        IQMRS_GOOGLE_CLIENT_SECRET=SECRET,
        IQMRS_OWNER_EMAIL=OWNER,
        IQMRS_SECONDS="5",
        IQMRS_ADMIN_PASSWORD=secrets.token_urlsafe(32),
        IQMRS_OPERATOR_PASSWORD=secrets.token_urlsafe(32),
    )
    subprocess.run(
        [
            "openssl",
            "req",
            "-x509",
            "-newkey",
            "rsa:2048",
            "-nodes",
            "-keyout",
            "server.key",
            "-out",
            "server.pem",
            "-subj",
            "/CN=quality.test",
            "-days",
            "1",
        ],
        cwd=tmp,
        check=True,
        stderr=subprocess.DEVNULL,
    )
    google = ThreadingHTTPServer(("127.0.0.1", 18192), Google)
    google.key, jwt = identity()
    proxy = ThreadingHTTPServer(("127.0.0.1", 18443), Proxy)
    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    ctx.load_cert_chain(tmp / "server.pem", tmp / "server.key")
    proxy.socket = ctx.wrap_socket(proxy.socket, server_side=True)
    for s in [google, proxy]:
        Thread(target=s.serve_forever, daemon=True).start()
    proc = start(tmp, binary, env)
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(
                executable_path=shutil.which("chromium"),
                args=[
                    "--no-proxy-server",
                    "--host-resolver-rules=MAP quality.test 127.0.0.1",
                ],
            )
            page = browser.new_page(
                ignore_https_errors=True, viewport={"width": 1366, "height": 920}
            )
            page.set_default_timeout(8000)
            page.on("dialog", lambda d: d.accept())

            def click(name):
                page.get_by_role("button", name=name, exact=True).first.click()

            def api(route, data=None, status=200):
                result = page.evaluate(
                    """async ([route,data])=>{
                    const r=await fetch('/api/'+route,{headers:{'x-iqmrs':'1','content-type':'application/json'},
                        method:data?'POST':'GET',body:data?JSON.stringify(data):undefined});
                    return [r.status,await r.text()]
                }""",
                    [route, data],
                )
                assert result[0] == status, (route, result[0], status)
                assert TOKEN not in result[1] and SECRET not in result[1]
                if status == 200:
                    return json.loads(result[1])

            def wait(n):
                end = monotonic() + 8
                while len(MAIL) < n and monotonic() < end:
                    sleep(0.05)
                assert len(MAIL) == n, len(MAIL)
                return MAIL[-1].get_body().get_content()

            def redirect(route):
                params = parse_qs(urlsplit(route.request.url).query)
                assert params["code_challenge_method"] == ["S256"] and params[
                    "access_type"
                ] == ["offline"]
                assert params["login_hint"] == [OWNER]
                route.fulfill(
                    content_type="text/html",
                    body='<a href="'
                    + SITE
                    + "/gmail/callback?code=localcode&state="
                    + params["state"][0]
                    + '">Allow training</a>',
                )

            page.route("https://accounts.google.com/o/oauth2/**", redirect)
            page.route(
                "https://accounts.google.com/gsi/client",
                lambda r: r.fulfill(
                    content_type="text/javascript",
                    body="""window.google={accounts:{id:{initialize:o=>window.cb=o.callback,renderButton:el=>{
              let b=document.createElement('button');b.type='button';b.textContent='Test Google';b.onclick=()=>window.cb({credential:'"""
                    + jwt
                    + """'});el.appendChild(b)}}}}""",
                ),
            )
            page.goto(SITE)
            click("Test Google")
            click("Admin")
            click("Gmail & demo")
            assert not (tmp / "var/admin.txt").exists()
            assert api("state")["user"] == {"email": OWNER, "role": "super"}
            page.get_by_label("Sender email").fill(OWNER)
            page.get_by_label("Approved recipients").fill(
                TO + "\n" + "lead@example.invalid"
            )
            click("Include sender")
            for width in [320, 390, 1366]:
                page.set_viewport_size({"width": width, "height": 920})
                assert page.evaluate(
                    "document.documentElement.scrollWidth<=innerWidth"
                ), width
            if folder := os.getenv("CAPTURES"):
                page.screenshot(
                    path=str(Path(folder) / "gmail-setup.png"), full_page=True
                )
            api(
                "sender",
                {"op": "finish", "code": "never-submit", "state": "unknown"},
                400,
            )
            click("Authorize Gmail")
            page.get_by_text("Allow training").click()
            page.get_by_text("Gmail connected.", exact=False).wait_for()
            assert "code=" not in page.url
            page.get_by_text("Return to Gmail settings").click()
            click("Test to sender")
            wait(1)
            assert MAIL[0]["To"] == OWNER
            page.get_by_text("Gmail accepted the test.", exact=False).wait_for()
            assert api("sender")["revision"] == 1
            api("sender", {"op": "allow", "revision": 0, "allow": OWNER}, 409)
            assert api("providers")["recovery"]
            assert not (tmp / "var/gmail.json").exists()
            assert TOKEN.encode() not in (tmp / "var/quality.sqlite").read_bytes()
            click("People")
            page.fill("[name=name]", "Training user")
            page.fill("[name=email]", TO)
            click("Create & email invitation")
            msg = wait(2)
            assert MAIL[-1]["To"] == TO
            activation = re.search(r"https://\S+", msg)[0]
            assert activation.startswith(SITE + "/#invite=")
            page.goto(activation)
            page.fill("[name=password]", "test-only password")
            click("Activate account")
            page.locator(".dashboard").wait_for()
            api("sender", status=403)
            api("sender", {"op": "disconnect", "revision": 1}, 403)
            click("Sign out")
            page.locator("[name=username]").wait_for()
            assert page.input_value("[name=username]") == "named"
            page.select_option("[name=username]", "email")
            page.fill("[name=email]", TO)
            click("Request code")
            page.fill("[name=code]", re.search(r"\b\d{6}\b", wait(3))[0])
            click("Sign in")
            click("Sign out")
            click("Forgot password?")
            page.fill("[name=email]", TO)
            click("Email reset link")
            reset = re.search(r"https://\S+", wait(4))[0]
            page.goto(reset)
            page.fill("[name=password]", "new test password")
            page.fill("[name=confirm]", "new test password")
            click("Save new password")
            page.get_by_text("Password changed.", exact=False).wait_for()
            api(
                "account",
                {
                    "op": "reset",
                    "token": reset.split("reset=")[1],
                    "password": "another test password",
                },
                401,
            )
            proc.terminate()
            proc.wait(timeout=5)
            # Managed configuration must ignore even a damaged legacy file. Without
            # the original key, fail closed and never fall back to manual invites.
            (tmp / "var/gmail.json").write_text("obsolete")
            locked = {**env, "IQMRS_MAIL_KEY": secrets.token_urlsafe(32)}
            proc = start(tmp, binary, locked)
            page.goto(SITE)
            click("Test Google")
            click("Admin")
            assert api("sender")["locked"]
            assert not api("providers")["mail"]
            assert not api("providers")["recovery"]
            proc.terminate()
            proc.wait(timeout=5)
            proc = start(tmp, binary, env)
            page.goto(SITE)
            click("Test Google")
            click("Admin")
            assert api("sender")["sender"] == OWNER
            api(
                "action",
                {
                    "op": "route",
                    "station": 0,
                    "revision": 0,
                    "rule": {
                        "to": TO,
                        "cc": "",
                        "manager": "lead@example.invalid",
                        "enabled": True,
                    },
                },
            )
            api(
                "action",
                {
                    "op": "sample",
                    "station": 0,
                    "version": 1,
                    "n": 400,
                    "r": 16,
                    "confirm": True,
                },
            )
            wait(5)
            assert list(MAIL[-1].iter_attachments()) and MAIL[-1]["To"] == TO
            wait(6)
            assert "lead@example.invalid" in MAIL[-1]["Cc"]
            Google.revoked = True
            api("sender", {"op": "test", "revision": 1}, 400)
            api("sender", {"op": "allow", "revision": 1, "allow": OWNER})
            response = api(
                "account",
                {
                    "op": "invite",
                    "email": "outside@example.invalid",
                    "name": "Outside",
                    "role": "operator",
                },
            )
            assert "invite" not in response and "Not sent" in response["delivery"]
            assert len(MAIL) == 6
            api("sender", {"op": "disconnect", "revision": 2})
            assert not api("providers")["recovery"]
            assert not api("sender")["sender"]
            proc.terminate()
            proc.wait(timeout=5)
            proc = start(tmp, binary, env)
            page.goto(SITE)
            click("Test Google")
            click("Admin")
            assert api("sender")["managed"] and not api("sender")["sender"]
            assert not api("providers")["mail"]
            with sqlite3.connect(tmp / "var/quality.sqlite") as db:
                assert (
                    db.execute("SELECT secret FROM mail_sender").fetchone()[0] is None
                )
                assert (
                    db.execute(
                        "SELECT count(*) FROM accounts WHERE role='super'"
                    ).fetchone()[0]
                    == 1
                )
            browser.close()
            print(
                "Google owner login, OAuth callback, Gmail test, automatic invitation, OTP, reset, encrypted restart, alert, escalation, roles, revocation and disconnect passed."
            )
    finally:
        proc.terminate()
        proc.wait(timeout=6)
        for s in [proxy, google]:
            s.shutdown()
            s.server_close()


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as temp:
        run(Path(temp))
