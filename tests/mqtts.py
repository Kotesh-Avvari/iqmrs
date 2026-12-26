"""Exercise a real MQTT 3.1.1 broker over loopback TLS. See docs/mqtts.md."""

import json
import os
import shutil
import sqlite3
import subprocess
import sys
import tempfile
from pathlib import Path

from playwright.sync_api import sync_playwright

BIN = Path(
    "target/debug/iqmrs.exe" if sys.platform == "win32" else "target/debug/iqmrs"
).resolve()
URL = "http://127.0.0.1:18181"
BROKER = """
const broker = require("aedes")();
const fs = require("node:fs");
broker.authenticate = (_, user, password, done) =>
  done(null, user === 'training' && password.toString() === 'fixture');
broker.on("publish",(p,c)=>{
 if(c && p.topic.startsWith('iqmrs/simulator/')){
   const frame=JSON.parse(p.payload.toString());
   if(p.retain || p.qos!==1 || p.topic!=='iqmrs/simulator/'+frame.run+'/counters')process.exit(5);
   fs.appendFileSync('frames',p.payload.toString()+'\\n');
   // Replay every packet and inject a wrong counter. Neither may advance the run.
   for(const payload of [p.payload, Buffer.from(JSON.stringify({...frame,rejected:9999}))]){
     broker.publish({topic:p.topic, payload, qos:1, retain:false, cmd:'publish'},()=>{});
   }
 }
});
require('node:tls').createServer({key:fs.readFileSync("key.pem"),cert:fs.readFileSync("server.pem")},broker.handle)
  .listen(18884,"127.0.0.1",()=>console.log("ready"));
"""


def run():
    env = {k: v for k, v in os.environ.items() if not k.startswith("IQMRS_")}
    with tempfile.TemporaryDirectory() as folder:
        root = Path(folder)
        shutil.copytree("dist", root / "dist")

        def openssl(*args):
            subprocess.run(
                ["openssl", *args], cwd=root, check=True, stderr=subprocess.DEVNULL
            )

        openssl(
            "req",
            "-x509",
            "-newkey",
            "rsa:2048",
            "-nodes",
            "-keyout",
            "ca.key",
            "-out",
            "ca.pem",
            "-subj",
            "/CN=Test CA",
            "-days",
            "1",
        )
        openssl(
            "req",
            "-newkey",
            "rsa:2048",
            "-nodes",
            "-keyout",
            "key.pem",
            "-out",
            "req",
            "-subj",
            "/CN=localhost",
        )
        (root / "ext").write_text(
            "subjectAltName=IP:127.0.0.1\nextendedKeyUsage=serverAuth\n"
        )
        openssl(
            "x509",
            "-req",
            "-in",
            "req",
            "-CA",
            "ca.pem",
            "-CAkey",
            "ca.key",
            "-CAcreateserial",
            "-out",
            "server.pem",
            "-days",
            "1",
            "-extfile",
            "ext",
        )
        env.update(
            IQMRS_BIND="127.0.0.1:18181",
            IQMRS_MQTT_HOST="127.0.0.1",
            IQMRS_MQTT_PORT="18884",
            IQMRS_MQTT_CA="ca.pem",
            IQMRS_MQTT_USER="training",
            IQMRS_MQTT_PASSWORD="fixture",
            IQMRS_SECONDS="5",
        )
        broker = subprocess.Popen(
            ["node", "-e", BROKER], cwd=root, stdout=subprocess.PIPE, text=True, env=env
        )
        try:
            assert broker.stdout.readline().strip() == "ready"
            proc = subprocess.Popen(
                [str(BIN)], cwd=root, stdout=subprocess.PIPE, text=True, env=env
            )
            try:
                assert any("listening" in msg for msg in proc.stdout)
                with sync_playwright() as pw:
                    b = pw.chromium.launch(executable_path=shutil.which("chromium"))
                    page = b.new_page()
                    page.set_default_timeout(16000)
                    page.goto(URL)
                    page.fill(
                        "[name=password]", (root / "var/admin.txt").read_text().strip()
                    )
                    page.get_by_role("button", name="Sign in", exact=True).click()
                    page.get_by_label("Simulator transport").select_option("mqtt")
                    page.get_by_label("Monitor station").select_option("14")
                    page.get_by_role("button", name="Start PLC simulator").click()
                    page.get_by_text(
                        "Simulator paused at", exact=False
                    ).first.wait_for()
                    frames = [
                        json.loads(row)
                        for row in (root / "frames").read_text().splitlines()
                    ]
                    assert len(frames) == 8 and frames[-1]["parameter"] == "WS-01", (
                        frames
                    )
                    assert [v["sequence"] for v in frames] == list(range(1, 9))

                    def state():
                        return page.request.get(
                            URL + "/api/state", headers={"x-iqmrs": "1"}
                        ).json()["plant"]

                    p = state()
                    assert (
                        len(p["cases"]) == 1 and p["cases"][0]["severity"] == "Critical"
                    )
                    points = p["stations"][14]["samples"][-2:]
                    assert [(pt["n"], pt["r"]) for pt in points] == [
                        (400, 2),
                        (400, 16),
                    ]
                    assert all("MQTTS" in pt["source"] for pt in points)
                    with sqlite3.connect(root / "var/quality.sqlite") as db:
                        assert (
                            db.execute(
                                "SELECT count(*) FROM quality_events WHERE kind='MQTTS echo'"
                            ).fetchone()[0]
                            == 8
                        )
                    # A broken trust store must not produce estimated readings.
                    (root / "ca.pem").write_text("not a certificate")
                    page.get_by_role("button", name="Start PLC simulator").click()
                    page.get_by_role("alert").filter(
                        has_text="MQTTS unavailable"
                    ).wait_for()
                    assert state()["run"]["step"] == 0
                    assert (
                        state()["stations"][14]["samples"][-1]["record"]
                        == points[-1]["record"]
                    )
                    page.get_by_label("Simulator transport").select_option("local")
                    page.get_by_role("button", name="Start PLC simulator").click()
                    page.get_by_role("button", name="Stop simulator").click()
                    print(
                        "MQTTS passed with eight frames, replay protection, rejection alert, TLS refusal and local restart."
                    )
                    b.close()
            finally:
                proc.terminate()
                proc.wait(timeout=8)
        finally:
            broker.terminate()
            broker.wait(timeout=8)


if __name__ == "__main__":
    run()
