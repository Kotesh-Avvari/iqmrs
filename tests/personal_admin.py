"""Initial personal admin enrollment and named access after sign out, on a clean installation."""

import os
import shutil
import subprocess
import tempfile
from pathlib import Path

from playwright.sync_api import sync_playwright

app = Path(
    "target/debug/iqmrs.exe" if os.name == "nt" else "target/debug/iqmrs"
).resolve()
url = "http://127.0.0.1:18193"
env = {key: value for key, value in os.environ.items() if not key.startswith("IQMRS_")}
env["IQMRS_BIND"] = "127.0.0.1:18193"
with tempfile.TemporaryDirectory() as folder:
    root = Path(folder)
    shutil.copytree("dist", root / "dist")
    server = subprocess.Popen(
        [str(app)], env=env, cwd=root, stdout=subprocess.PIPE, text=True
    )
    try:
        assert any("listening" in msg for msg in server.stdout)
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
            page = browser.new_page()
            page.set_default_timeout(6000)

            def click(label):
                page.get_by_role("button", name=label, exact=True).click()

            def widths():
                for w in [320, 390, 1366]:
                    page.set_viewport_size({"width": w, "height": 920})
                    assert page.evaluate(
                        "document.documentElement.scrollWidth<=innerWidth"
                    ), w

            page.goto(url)
            page.fill("[name=password]", (root / "var/admin.txt").read_text().strip())
            click("Sign in")
            click("Admin")
            click("Gmail & demo")
            page.get_by_text("Server setup", exact=True).wait_for()
            widths()
            assert not page.get_by_label("Sender email").count()
            click("People")
            click("Set up my administrator profile")
            widths()
            email = "training+admin@example.invalid"
            page.fill("[name=name]", "Training owner")
            page.fill("[name=email]", email)
            assert page.input_value("[name=role]") == "super"
            click("Create invitation")
            click("Activate my profile")
            page.locator("[name=code]").wait_for()
            assert page.input_value("[name=email]") == email and "#" not in page.url
            page.fill("[name=password]", "local test admin")
            click("Activate account")
            click("Sign out")
            assert page.input_value("[name=username]") == "named"
            page.fill("[name=email]", email)
            page.fill("[name=password]", "local test admin")
            click("Sign in")
            click("Admin")
            assert page.request.get(
                url + "/api/state", headers={"x-iqmrs": "1"}
            ).json()["user"] == {"email": email, "role": "super"}
            assert (
                page.request.post(
                    url + "/api/sender",
                    headers={"x-iqmrs": "1"},
                    data={"op": "begin", "revision": 0},
                ).status
                == 503
            )
            browser.close()
            print(
                "Personal super admin activation, daily named login and protected local defaults passed."
            )
    finally:
        server.terminate()
        server.wait(timeout=5)
