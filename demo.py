"""Private demo host. Accept test mail locally without forwarding it."""

import os
import subprocess
import sys
import uuid
from datetime import datetime, timezone
from email import policy
from email.parser import BytesParser
from pathlib import Path

from aiosmtpd.controller import Controller


class LocalInbox:
    async def handle_DATA(self, server, session, envelope):
        target = Path("var/inbox")
        target.mkdir(parents=True, exist_ok=True, mode=0o700)
        raw = envelope.content
        message = BytesParser(policy=policy.SMTP).parsebytes(raw)
        kind = {
            "IQMRS sign-in code": "sign-in",
            "Reset your IQMRS password": "reset",
        }.get(str(message["Subject"]), "mail")
        # Keep a single private message. A host owner using a text editor
        # should see the full training link without MIME soft line breaks.
        if kind != "mail" and message.get_content_type() == "text/plain":
            body = message.get_content()
            if body.isascii() and all(len(line) <= 998 for line in body.splitlines()):
                message.set_content(body, cte="7bit")
                raw = message.as_bytes()
        stamp = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S-%f")
        filename = target / f"{stamp}-{kind}-{uuid.uuid4().hex}.eml"
        with os.fdopen(
            os.open(
                filename,
                os.O_CREAT | os.O_EXCL | os.O_WRONLY | getattr(os, "O_BINARY", 0),
                0o600,
            ),
            "wb",
        ) as out:
            out.write(raw)
        return "250 filed locally"


def run():
    if Path("var/gmail.json").exists():
        raise SystemExit(
            "Use the regular launcher for an installation with Gmail settings."
        )
    inbox = Controller(LocalInbox(), hostname="127.0.0.1", port=18135)
    inbox.start()
    try:
        binary = Path(
            "target/debug/iqmrs.exe"
            if sys.platform == "win32"
            else "target/debug/iqmrs"
        )
        env = dict(os.environ, IQMRS_LOCAL_SMTP_PORT="18135")
        if "--cloud-preview" not in sys.argv and "IQMRS_BIND" not in env:
            env.setdefault("IQMRS_TRAINING_URL", "http://127.0.0.1:3100")
        if "--cloud-preview" in sys.argv:
            env.update(IQMRS_BIND="0.0.0.0:3000", IQMRS_SECURE="1")
            if host := env.get("CODEX_PREVIEW_HOST"):
                env.setdefault("IQMRS_TRAINING_URL", f"https://{host}")
        raise SystemExit(subprocess.call([str(binary)], env=env))
    finally:
        inbox.stop()


if __name__ == "__main__":
    run()
