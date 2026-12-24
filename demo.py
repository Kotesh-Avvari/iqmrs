"""Private demo host. Accept test mail locally without forwarding it."""
from pathlib import Path
import os
import subprocess
import sys
import uuid

from aiosmtpd.controller import Controller


class LocalInbox:
    async def handle_DATA(self, server, session, envelope):
        target = Path("var/inbox")
        target.mkdir(parents=True, exist_ok=True, mode=0o700)
        (target / (uuid.uuid4().hex + ".eml")).write_bytes(envelope.content)
        return "250 filed locally"


def run():
    if Path("var/gmail.json").exists():
        raise SystemExit("Use the regular launcher for an installation with Gmail settings.")
    inbox = Controller(LocalInbox(), hostname="127.0.0.1", port=18135)
    inbox.start()
    try:
        binary = Path("target/debug/iqmrs.exe" if sys.platform == "win32" else "target/debug/iqmrs")
        env = dict(os.environ, IQMRS_LOCAL_SMTP_PORT="18135")
        if "--cloud-preview" in sys.argv:
            env.update(IQMRS_BIND="0.0.0.0:3000", IQMRS_SECURE="1")
        raise SystemExit(subprocess.call([str(binary)], env=env))
    finally:
        inbox.stop()


if __name__ == "__main__":
    run()
