"""Disposable installed-server integration, browser, database safeguards and compute parity."""

import json
import os
import shutil
import sqlite3
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright

binary = Path(
    "target/debug/iqmrs.exe" if sys.platform == "win32" else "target/debug/iqmrs"
).resolve()
url = "http://127.0.0.1:18161"
env = dict(
    {k: v for k, v in os.environ.items() if not k.startswith("IQMRS_")},
    IQMRS_BIND="127.0.0.1:18161",
)


def exercise(p, d):
    p.set_default_timeout(8000)
    errors = []
    p.on("pageerror", lambda err: errors.append(str(err)))

    def click(label):
        p.get_by_role("button", name=label, exact=True).first.click()

    def field(name):
        return p.get_by_label(name, exact=True).first

    def api(path, body=None, status=200):
        r = p.request.fetch(
            url + "/api/" + path,
            method="POST" if body else "GET",
            data=body,
            headers={"x-iqmrs": "1"},
        )
        assert r.status == status, (r.status, r.text()[:180])
        if status == 200:
            return r.json()

    def login(role):
        p.goto(url)
        p.select_option("[name=username]", role)
        p.fill("[name=password]", (d / "var" / (role + ".txt")).read_text().strip())
        click("Sign in")
        p.locator(".board").wait_for()

    login("admin")
    original = api("state")["plant"]["plan"]
    assert len(original["points"]) == 19
    click("Admin")
    click("Line setup")
    click("Add line")
    field("Line name").fill("Demo 5")
    field("Station count").fill("14")
    field("Layout").select_option("Straight")
    click("OP13")
    click("Add checkpoint at OP13")
    field("Checkpoint").fill("Final test")
    field("Parameter name").fill("Height")
    field("Failure tree").select_option("3")
    field("Unit").fill("mm")
    field("Lower limit").fill("5")
    field("Upper limit").fill("4")
    field("Critical rate (%)").fill("3")
    click("Review & publish")
    p.get_by_text("Give both tolerance bounds", exact=False).wait_for()
    field("Upper limit").fill("6")
    click("Add parameter to checkpoint")
    field("Parameter name").fill("Leak rate")
    field("Apply station and checkpoint edits to all 2 grouped parameters").check()
    field("Checkpoint").fill("End inspection")
    assert p.locator(".sequence button").filter(has_text="End inspection").count() == 2
    click("Move parameter up")
    p.locator(".sequence button").filter(has_text="Height").click()
    for width in [1440, 1024, 820, 390, 320]:
        p.set_viewport_size({"width": width, "height": 1100})
        assert p.evaluate("document.documentElement.scrollWidth<=innerWidth"), width
    p.set_viewport_size({"width": 1440, "height": 1100})

    def capture(name):
        if path := os.getenv("CAPTURES"):
            p.mouse.move(0, 0)
            p.evaluate("document.fonts.ready")
            shot = p.locator("dialog") if name.startswith("configured") else p
            shot.screenshot(path=str(Path(path) / (name + ".png")))

    capture("line-setup")
    click("Review & publish")
    assert p.get_by_role("button", name="Publish revision").is_disabled()
    field("Reason for change").fill("Training control plan change CP-23")
    click("Publish revision")
    p.get_by_text("Published revision 2", exact=False).wait_for()
    click("Revision history")
    p.get_by_text("Revision chain verified").wait_for()
    capture("revisions")
    with p.expect_download() as result:
        click("Export history")
    history = json.loads(result.value.path().read_text())
    revision = history["entries"][1]
    assert history["valid"] and revision["previous"] == history["entries"][0]["digest"]
    assert revision["plan"]["points"][19]["low"] == 5
    assert revision["trees"][3]["key"] == "bending"
    click("Close")
    plan = api("state")["plant"]["plan"]
    assert plan["points"][20]["rank"] < plan["points"][19]["rank"]
    api(
        "action",
        {"op": "configure", "plan": original, "reason": "obsolete revision"},
        400,
    )
    click("Overview")
    field("Monitor station").select_option("19")
    click("Explore failure tree")
    p.get_by_text("Does the bend angle", exact=False).first.wait_for()
    capture("configured-tree")
    click("Guide")
    p.get_by_text("5 to 6 mm", exact=False).first.wait_for()
    capture("configured-guide")
    click("Close")
    click("Import measurements")
    field("Measurements").fill("5,5.5,6,6.1")
    click("Inspect batch")
    p.locator(".fault").first.wait_for()
    case = api("state")["plant"]["cases"][0]
    assert case["tree"]["key"] == "bending" and case["signals"][0]["r"] == 1
    assert case["signals"][0]["trace"]["version"] == 2
    plan["points"][19]["high"] = 7
    api(
        "action",
        {"op": "configure", "plan": plan, "reason": "attempt during investigation"},
        400,
    )
    plan["points"][19]["high"] = 6
    plan["points"][20].update(low=0, high=2, unit="bar")
    api(
        "action",
        {"op": "configure", "plan": plan, "reason": "Set companion parameter bounds"},
    )
    result = api(
        "action",
        {"op": "measure", "station": 20, "version": 3, "values": [0, 1, 2] * 30000},
    )
    assert result["r"] == 0 and result["engine"] in ("CUDA", "CPU fallback", "CPU")
    print("90,000 readings ·", result["engine"], flush=True)
    api("action", {"op": "sample", "station": 20, "version": 2, "n": 100, "r": 0}, 400)
    api(
        "action",
        {"op": "measure", "station": 20, "version": 3, "values": ["invalid"]},
        400,
    )
    assert case["severity"] == "Critical"
    assert "5.0 to 6.0 mm" in api("state")["plant"]["jobs"][0]["tree"]
    steps = [
        {"owner": "Training engineer"},
        {"hold": "Hold demo batch"},
        {"branch": 0, "evidence": "Training fixture movement"},
        {"action": "Replace fixture", "check": "Verify against gauge"},
        {
            "n": 200,
            "r": 0,
            "follow": 200,
            "rejects": 0,
            "checks": [True] * 4,
            "notes": "Verified",
        },
        {
            "approved": True,
            "lesson": "Inspect fixture before start",
            "reviewer": "Training reviewer",
        },
    ]
    for stage, fields in enumerate(steps):
        api(
            "action",
            {"op": "advance", "id": case["id"], "stage": stage, "fields": fields},
        )
    plan = api("state")["plant"]["plan"]
    plan["points"][19].update(high=7, mode=1, critical=1.5)
    plan["points"][20]["archived"] = True
    api(
        "action",
        {
            "op": "configure",
            "plan": plan,
            "reason": "After closure change bounds and archive companion",
        },
    )
    api("action", {"op": "sample", "station": 20, "version": 4, "n": 400, "r": 2}, 400)
    sample = api(
        "action",
        {"op": "measure", "station": 19, "version": 4, "values": [5, 5.5, 6, 6.1]},
    )
    assert sample["r"] == 0 and sample["id"] is None
    record = api("state")["plant"]["cases"][0]
    assert record["stage"] == 6 and record["tree"]["key"] == "bending"
    assert record["signals"][0]["trace"]["point"]["high"] == 6
    assert record["signals"][0]["trace"]["version"] == 2
    assert api("revisions")["entries"][3]["plan"]["points"][19]["high"] == 7
    assert not errors, errors
    click("Sign out")
    login("operator")
    api("action", {"op": "configure", "plan": plan, "reason": "role test"}, 403)
    api("revisions", status=403)
    with sqlite3.connect(d / "var/quality.sqlite") as db:
        for table in ["revisions", "inspections", "quality_events"]:
            for sql in ["DELETE FROM " + table, "UPDATE " + table + " SET at=0"]:
                try:
                    db.execute(sql)
                except sqlite3.IntegrityError:
                    pass
                else:
                    raise AssertionError(sql)
        assert (
            db.execute("SELECT max(length(raw)) FROM inspections").fetchone()[0]
            == 720000
        )
        assert db.execute("SELECT count(*) FROM revisions").fetchone()[0] == 4
        assert (
            db.execute("SELECT actor FROM revisions WHERE version=2").fetchone()[0]
            == "admin"
        )
    print(
        "Configuration editor, tolerance boundaries, RBAC, stale writes, protected records and trace checks passed.",
        flush=True,
    )


with TemporaryDirectory() as tmp:
    d = Path(tmp)
    shutil.copytree("dist", d / "dist")
    for restart in [False, True]:
        proc = subprocess.Popen(
            [str(binary)], cwd=d, env=env, stdout=subprocess.PIPE, text=True
        )
        try:
            for message in proc.stdout:
                if "listening" in message:
                    break
            assert proc.poll() is None
            if restart:
                with sqlite3.connect(d / "var/quality.sqlite") as db:
                    state = json.loads(
                        db.execute("select data from plant").fetchone()[0]
                    )
                    assert (
                        state["plan"]["version"] == 4
                        and state["cases"][0]["signals"][0]["trace"]["version"] == 2
                    )
                print("Restart retained revision and incident history.")
            else:
                with sync_playwright() as pw:
                    browser = pw.chromium.launch(
                        executable_path=shutil.which("chromium")
                    )
                    exercise(browser.new_page(), d)
                    browser.close()
        finally:
            proc.terminate()
            proc.wait(timeout=5)

    # Corrupt a disposable copy as a database owner, outside the application.
    # Ordinary changes to the revision table were rejected above.
    with sqlite3.connect(d / "var/quality.sqlite") as db:
        db.execute("DROP TRIGGER lock_revisions_UPDATE")
        db.execute("UPDATE revisions SET reason='tampered' WHERE version=2")
    stopped = subprocess.run(
        [str(binary)],
        cwd=d,
        env=env,
        check=False,
        capture_output=True,
        text=True,
        timeout=10,
    )
    assert stopped.returncode != 0 and "history failed verification" in stopped.stderr
    print("Altered revision detected at startup.")
