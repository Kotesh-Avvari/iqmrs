"""Disposable browser and SMTP tests of password recovery and credential revocation."""

import json
import os
import re
import shutil
import sqlite3
import subprocess
import sys
from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path
from tempfile import TemporaryDirectory
from time import monotonic, sleep

from aiosmtpd.controller import Controller
from playwright.sync_api import sync_playwright
from workflow import Inbox

URL = "http://127.0.0.1:18171"
BIN = Path(
    "target/debug/iqmrs.exe" if sys.platform == "win32" else "target/debug/iqmrs"
).resolve()
ADDRESS = "demo.member@example.invalid"
OLD = "old-test-fixture"
NEW = "new-test-fixture"


def exercise(browser, root, inbox):
    admin = browser.new_page()
    person = browser.new_page()
    page = browser.new_page()
    errors = []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.set_default_timeout(7000)

    def post(tab, payload, route="account", expected=200):
        r = tab.request.post(
            URL + "/api/" + route, headers={"x-iqmrs": "1"}, data=payload
        )
        assert r.status == expected, (route, r.status)
        if expected == 200:
            return r.json()

    def wait_messages(n):
        end = monotonic() + 6
        while len(inbox.messages) < n and monotonic() < end:
            sleep(0.05)
        assert len(inbox.messages) == n, len(inbox.messages)
        return inbox.messages[-1].get_body().get_content()

    def click(name):
        page.get_by_role("button", name=name, exact=True).first.click()

    def shot(name):
        if where := os.getenv("CAPTURES"):
            page.locator(".loginbox form").screenshot(
                path=str(Path(where) / (name + ".png"))
            )

    def get(tab, route):
        return tab.request.get(URL + "/api/" + route, headers={"x-iqmrs": "1"})

    def responsive():
        for width in [320, 390, 1366]:
            page.set_viewport_size({"width": width, "height": 890})
            assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")

    post(
        admin,
        {"role": "admin", "password": (root / "var/admin.txt").read_text().strip()},
        "login",
    )
    pending = "pending@example.invalid"
    blocked = "inactive@example.invalid"
    for email in [pending, blocked, ADDRESS]:
        code = post(
            admin,
            {"op": "invite", "name": "Demo member", "role": "operator", "email": email},
        )["invite"]
        if email != pending:
            post(
                person,
                {"op": "activate", "email": email, "code": code, "password": OLD},
            )
    post(admin, {"op": "disable", "email": blocked})
    assert get(person, "state").ok
    wait_messages(3)
    for email in [pending, blocked, "missing@example.invalid"]:
        assert post(page, {"op": "forgot", "email": email}) == {"ok": True}
        assert list(
            post(page, {"op": "challenge", "purpose": "email", "email": email})
        ) == ["challenge"]
    post(page, {"op": "forgot", "email": pending}, expected=429)
    otp = post(page, {"op": "challenge", "purpose": "email", "email": ADDRESS})
    pin = re.search(r"\b\d{6}\b", wait_messages(4))[0]
    assert inbox.messages[-1]["To"] == ADDRESS
    page.goto(URL)
    click("Forgot password?")
    page.get_by_role("button", name="Email reset link").wait_for()
    page.get_by_text("Private test inbox only.", exact=False).wait_for()
    responsive()
    shot("forgot-password")
    page.fill("[name=email]", ADDRESS.upper())
    click("Email reset link")
    page.get_by_text("Check your email", exact=True).wait_for()
    body = wait_messages(5)
    assert inbox.messages[-1]["To"] == ADDRESS
    link = re.search(r"http://127\.0\.0\.1:18171/#reset=[0-9a-f]{64}", body)[0]
    token = link.split("=")[1]
    files = root / "var/inbox"
    assert link in next(files.glob("*-reset-*.eml")).read_text()
    assert pin in next(files.glob("*-sign-in-*.eml")).read_text()
    assert token not in page.content()
    assert get(person, "state").ok
    post(page, {"op": "forgot", "email": ADDRESS}, expected=429)
    post(page, {"op": "reset", "token": "0" * 64, "password": NEW}, expected=401)
    post(page, {"op": "reset", "token": token, "password": "short"}, expected=400)
    # A user may already be signed in when the mail link opens in the same browser.
    page.context.add_cookies(person.context.cookies())
    page.goto(link)
    page.locator("[name=confirm]").wait_for()
    assert "#" not in page.url and token not in page.content()
    assert token not in page.evaluate(
        "JSON.stringify(localStorage)+JSON.stringify(sessionStorage)"
    )
    responsive()
    shot("reset-password")
    page.fill("[name=password]", NEW)
    page.fill("[name=confirm]", OLD)
    click("Save new password")
    page.get_by_text("Passwords do not match.", exact=True).wait_for()
    page.fill("[name=confirm]", NEW)
    click("Save new password")
    page.get_by_text("Password changed.", exact=False).wait_for()
    assert get(person, "state").status == 401
    assert get(page, "state").status == 401
    assert get(admin, "state").ok
    post(
        page, {"op": "verify", "challenge": otp["challenge"], "code": pin}, expected=401
    )
    post(page, {"op": "reset", "token": token, "password": OLD}, expected=401)
    post(page, {"role": "named", "email": ADDRESS, "password": OLD}, "login", 401)
    page.fill("[name=email]", ADDRESS)
    page.fill("[name=password]", NEW)
    click("Sign in")
    page.locator(".board").wait_for()
    assert not get(page, "account").json()["delivery"]
    info = get(admin, "account").json()
    assert len(info["delivery"]) == 2 and token not in json.dumps(info)
    assert all(x["email"] == ADDRESS for x in info["delivery"])
    with sqlite3.connect(root / "var/quality.sqlite") as db:
        assert (
            db.execute(
                "SELECT count(*) FROM access_log WHERE action='Password reset by email link' AND account=?",
                [ADDRESS],
            ).fetchone()[0]
            == 1
        )
        assert token not in "\n".join(db.iterdump())
        assert db.execute("SELECT count(*) FROM accounts").fetchone()[0] == 3
    assert len(inbox.messages) == 5 and not errors
    # Trigger a rejected SMTP submission with a distinct, enabled test profile.
    other = "relay-error@example.invalid"
    inbox.reject = False
    code = post(
        admin, {"op": "invite", "name": "Mail test", "role": "operator", "email": other}
    )["invite"]
    post(person, {"op": "activate", "email": other, "code": code, "password": OLD})
    inbox.reject = True
    assert post(page, {"op": "forgot", "email": other}) == {"ok": True}
    end = monotonic() + 6
    while monotonic() < end:
        latest = get(admin, "account").json()["delivery"][0]
        if latest["email"] == other:
            break
        sleep(0.05)
    assert latest["email"] == other and "send failed" in latest["status"]
    assert len(inbox.messages) == 6
    print(
        "Email-only reset, pending/disabled/unknown suppression, SMTP destination, cooldown, token replay, access audit, prior session and OTP revocation, browser sign-in and mobile layout passed."
    )


def run():
    spec = spec_from_file_location("private_relay", Path("demo.py").resolve())
    demo = module_from_spec(spec)
    spec.loader.exec_module(demo)

    class TrainingInbox(Inbox):
        async def handle_DATA(self, server, session, envelope):
            if getattr(self, "reject", False):
                return "550 test refusal"
            await demo.LocalInbox().handle_DATA(server, session, envelope)
            return await super().handle_DATA(server, session, envelope)

    inbox = TrainingInbox()
    relay = Controller(inbox, hostname="127.0.0.1", port=18172)
    env = {k: v for k, v in os.environ.items() if not k.startswith("IQMRS_")}
    env.update(
        IQMRS_BIND="127.0.0.1:18171",
        IQMRS_LOCAL_SMTP_PORT="18172",
        IQMRS_TRAINING_URL=URL,
    )
    with TemporaryDirectory() as tmp:
        root = Path(tmp)
        shutil.copytree("dist", root / "dist")
        previous = Path.cwd()
        os.chdir(root)
        relay.start()
        proc = subprocess.Popen(
            [str(BIN)], cwd=tmp, env=env, stdout=subprocess.PIPE, text=True
        )
        try:
            for message in proc.stdout:
                if "listening" in message:
                    break
            assert proc.poll() is None
            with sync_playwright() as pw:
                browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
                exercise(browser, root, inbox)
                browser.close()
        finally:
            proc.terminate()
            proc.wait(timeout=8)
            relay.stop()
            os.chdir(previous)

        # No request header or unapproved URL may turn on link delivery.
        from http.client import HTTPConnection

        for origin in ["https://untrusted.example/", "http://127.0.0.1:18171/path", ""]:
            env["IQMRS_TRAINING_URL"] = origin
            proc = subprocess.Popen(
                [str(BIN)], cwd=tmp, env=env, stdout=subprocess.PIPE, text=True
            )
            try:
                for message in proc.stdout:
                    if "listening" in message:
                        break
                conn = HTTPConnection("127.0.0.1", 18171, timeout=5)
                headers = {
                    "X-IQMRS": "1",
                    "Content-Type": "application/json",
                    "Host": "untrusted.example",
                }
                conn.request("GET", "/api/providers", headers=headers)
                assert not json.loads(conn.getresponse().read())["recovery"]
                conn.request(
                    "POST",
                    "/api/account",
                    json.dumps({"op": "forgot", "email": ADDRESS}),
                    headers,
                )
                assert conn.getresponse().status == 503
                conn.close()
            finally:
                proc.terminate()
                proc.wait(timeout=8)
        print("SMTP refusal, missing and untrusted recovery origins rejected.")


if __name__ == "__main__":
    run()
