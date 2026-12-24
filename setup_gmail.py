"""Configure the Gmail SMTP transport on the machine running IQMRS."""
import getpass
import json
import os
from pathlib import Path
import re
import sys
import tempfile
import warnings


def address(text):
    text = text.strip().lower()
    if not re.fullmatch(r"[^@\s,<>]+@[^@\s,<>]+\.[^@\s,<>]+", text) or text.endswith(".invalid"):
        raise ValueError("Use a complete email address for each contact.")
    return text


def main():
    if not sys.stdin.isatty():
        raise ValueError("Run this helper in a private interactive terminal.")
    folder = Path(__file__).resolve().parent / "var"
    folder.mkdir(exist_ok=True, mode=0o700)
    config = folder / "gmail.json"
    print("Stop IQMRS first. Use a dedicated Google account with two-step verification.")
    print("Use a Google app password, never the password you normally sign in with.")
    print("This writes a private settings file on this computer. Keep the var folder private.")
    if config.exists() and input("Replace the current Google settings? Type YES to proceed. ") != "YES":
        return
    sender = address(input("Gmail or Workspace sender address: "))
    allow = list(dict.fromkeys(address(x) for x in input("Approved recipient addresses, separated by commas: ").split(",")))
    warnings.simplefilter("error", getpass.GetPassWarning)
    password = "".join(getpass.getpass("Google app password (hidden): ").split())
    if not re.fullmatch(r"[a-zA-Z0-9]{16}", password):
        raise ValueError("A Google app password has 16 characters. No changes made.")
    with tempfile.NamedTemporaryFile(mode="w", dir=folder, delete=False, encoding="utf-8") as tmp:
        json.dump(dict(sender=sender, password=password, allow=allow), tmp)
    os.replace(tmp.name, config)
    print("Settings saved. Restart IQMRS. In Admin, save a route and send a test to approved contacts.")


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, getpass.GetPassWarning) as error:
        raise SystemExit(str(error)) from None
