"""Run the PLC rehearsal against a real local simulator and an offline HTML build."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys

from playwright.sync_api import sync_playwright


def click(page, action):
    page.locator(f'[data-action="{action}"]').first.click()


def submit(page):
    page.locator("#record .end button:not([type=button])").click()


def check_layout(page):
    for width in (320, 390, 540, 800, 1024, 1366):
        page.set_viewport_size({"width": width, "height": 768})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), width


def resolve(page):
    click(page, "open:INC-0045")
    submit(page)
    click(page, "fill")
    submit(page)
    click(page, "branch:0")
    click(page, "fill")
    submit(page)
    assert "worn guide" in page.locator(".form").inner_text()
    submit(page)
    click(page, "fill")
    submit(page)
    click(page, "fill")
    page.check("[name=approved]")
    submit(page)
    assert "Closed incident" in page.locator(".form").inner_text()
    with page.expect_download() as report:
        click(page, "report")
    case = json.loads(report.value.path().read_bytes())
    assert case["plc"]["source"] == "Python PLC simulator"
    assert case["escalated"] and case["stage"] == 6
    assert len(case["signals"]) == 1
    assert case["plc"]["windows"][-1]["r"] == 16
    assert case["plc"]["windows"][-2]["r"] == 2
    click(page, "library")
    page.fill("#find", "KB-0045")
    assert page.locator(".lesson").count() == 1
    assert "worn guide" in page.locator(".lesson").text_content()


def run(browser):
    process = subprocess.Popen(
        [sys.executable, "-m", "plc", "--simulate", "--port", "18766"],
        stdout=subprocess.PIPE, text=True,
    )
    try:
        assert "127.0.0.1:18766" in process.stdout.readline()
        page = browser.new_page(viewport={"width": 1366, "height": 768})
        offline = browser.new_page(offline=True)
        errors = []
        for tab in (page, offline):
            tab.on("pageerror", lambda e: errors.append(str(e)))
            tab.set_default_timeout(4000)
        offline.on("request", lambda req: errors.append(req.url))
        offline.set_content(Path("index.html").read_text(encoding="utf-8"))
        click(offline, "plc")
        assert "No open incidents" in offline.locator(".feature").inner_text()
        click(offline, "plc-start")
        page.goto("http://127.0.0.1:18766/")
        page.locator("#demo-link a").click()
        assert "Python PLC simulator" in page.locator("#plc-panel").inner_text()
        assert "No open incidents" in page.locator(".feature").inner_text()
        click(page, "plc-start")
        page.get_by_text("2 / 400 rejected · 0.50%", exact=True).wait_for(timeout=12000)
        assert "No open incidents" in page.locator(".feature").inner_text()
        page.locator("#plc-panel.alert").wait_for(timeout=14000)
        assert "16 / 400 rejected · 4.00%" in page.locator("#plc-panel").inner_text()
        if "CAPTURES" in os.environ:
            page.screenshot(path=str(Path(os.environ["CAPTURES"]) / "plc-dashboard.png"))
        click(page, "mail:INC-0045")
        assert "Quality manager" not in page.locator("dialog dd").last.inner_text()
        assert "LT-01-failure-tree.txt" in page.locator("dialog").inner_text()
        offline.locator("#plc-panel.alert").wait_for(timeout=10000)
        assert "4.00%" in offline.locator(".feature").inner_text()
        click(offline, "open:INC-0045")
        submit(offline)  # Early response must cancel automatic escalation.
        page.locator("dialog .overdue").wait_for(timeout=13000)
        assert "Maintenance, Quality manager" in page.locator("dialog").inner_text()
        if "CAPTURES" in os.environ:
            page.locator("dialog").screenshot(path=str(Path(os.environ["CAPTURES"]) / "plc-escalation.png"))
        click(page, "dismiss")
        check_layout(page)
        resolve(page)
        assert "Acknowledgement overdue" not in offline.locator(".history").inner_text()
        click(offline, "plc-exit")
        click(offline, "plc-close")
        assert "13,560" in offline.locator(".stats").inner_text()
        assert "1 critical, 1 warning" in offline.locator(".stats").inner_text()
        # The station now holds critical history. A restart cannot replay that alert.
        click(page, "plc-replay")
        click(page, "plc-start")
        page.locator(".plc-counts small").get_by_text("inspected").wait_for()
        assert "No open incidents" in page.locator(".feature").inner_text()
        process.terminate()
        process.wait(timeout=5)
        page.locator("#plc-panel.error").wait_for(timeout=6500)
        assert "No open incidents" in page.locator(".feature").inner_text()
        assert not errors, errors
    finally:
        if process.poll() is None:
            process.terminate()
            process.wait(timeout=5)


if __name__ == "__main__":
    with sync_playwright() as pw:
        chromium = pw.chromium.launch(executable_path=shutil.which("chromium"))
        run(chromium)
        chromium.close()
    print("Offline and Python simulator workflows passed")
