"""Optional browser acceptance test. Starts only the in-memory counter simulator."""
import os
import shutil
import signal
import subprocess
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright


def run():
    process = subprocess.Popen(
        [sys.executable, "-m", "plc", "--simulate", "--port", "18765"],
        stdout=subprocess.PIPE, text=True,
    )
    try:
        assert "127.0.0.1:18765" in process.stdout.readline()
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=shutil.which("chromium"))
            page = browser.new_page(viewport={"width": 1250, "height": 825})
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.on("console", lambda msg: errors.append(msg.text) if msg.type == "error" else None)
            page.goto("http://127.0.0.1:18765/")
            page.get_by_text("Simulated counters", exact=True).wait_for()
            page.get_by_text("Critical", exact=True).wait_for(timeout=18000)
            values = page.locator("#history").inner_text()
            assert "4.00%" in values and "0.50%" in values, values
            if "CAPTURES" in os.environ:
                page.screenshot(path=str(Path(os.environ["CAPTURES"]) / "plc-monitor.png"))
            page.set_viewport_size({"width": 390, "height": 844})
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            assert not errors, errors
            if sys.platform == "win32":
                process.terminate()
            else:
                process.send_signal(signal.SIGINT)
            process.wait(timeout=5)
            page.get_by_text("Data gap", exact=True).wait_for(timeout=8000)
            assert page.locator("#total").inner_text() == "—"
            browser.close()
    finally:
        if process.poll() is None:
            process.terminate()
            process.wait(timeout=5)


if __name__ == "__main__":
    run()
    print("Station monitor browser test passed")
