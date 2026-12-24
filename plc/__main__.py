"""Run a single-station IQMRS monitor on the local engineering PC."""
import argparse
import asyncio
import getpass
import json
import logging
import threading
import warnings
from dataclasses import replace
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from .monitor import InvalidSample, Monitor, Reading, Settings

HERE = Path(__file__).resolve().parent
APP = HERE.parent / "app"
EXAMPLE = HERE / "station.example.json"


def dashboard(monitor, port):
    # No directory serving, CORS, write endpoints, configuration or keys in HTTP responses.
    assets = {
        "/": ("text/html; charset=utf-8", HERE / "view.html"),
        "/view.js": ("text/javascript; charset=utf-8", HERE / "view.js"),
        "/engine.js": ("text/javascript; charset=utf-8", APP / "engine.js"),
        "/style.css": ("text/css; charset=utf-8", APP / "style.css"),
        "/monitor.css": ("text/css; charset=utf-8", HERE / "monitor.css"),
        "/inter.woff2": ("font/woff2", APP / "assets/inter.woff2"),
    }
    files = {route: (kind, file.read_bytes()) for route, (kind, file) in assets.items()}

    css_type, css = files["/style.css"]
    files["/style.css"] = css_type, css.replace(b"data:font/woff2;base64,INTER_FILE", b"/inter.woff2")

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def do_GET(self):
            if self.headers.get("Host") != f"127.0.0.1:{self.server.server_port}":
                return self.send_error(403)
            if self.path == "/api/station":
                kind = "application/json"
                body = json.dumps(monitor.snapshot(), allow_nan=False).encode()
            elif self.path in files:
                kind, body = files[self.path]
            else:
                return self.send_error(404)
            self.send_response(200)
            self.send_header("Content-Type", kind)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Cross-Origin-Resource-Policy", "same-origin")
            self.send_header("Content-Security-Policy", "default-src 'self'; object-src 'none'; img-src data:; "
                             "frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
            self.end_headers()
            self.wfile.write(body)

    return ThreadingHTTPServer(("127.0.0.1", port), Handler)


async def simulate(monitor):
    """Only in-memory example counts. Never opens an OPC UA connection."""
    n, r, step = 10000, 50, 0
    while True:
        stamp = datetime.now(timezone.utc)
        monitor.accept(Reading(n, r, stamp, stamp))
        await asyncio.sleep(1)
        n += 100
        r += (0, 1, 0, 1, 4, 4, 4, 4, 0, 1, 0, 1)[step % 12]
        step += 1


async def collect(monitor, read_pair, check=False):
    first = None
    while True:
        try:
            reading = await asyncio.wait_for(read_pair(), timeout=6)
            monitor.accept(reading)
        except InvalidSample as error:
            monitor.gap(str(error))
        if check:
            data = monitor.snapshot()
            if data["status"] == "gap":
                raise InvalidSample(data["message"])
            point = data["current"]
            print(f'{data["last_good"]}  Inspected {point["inspected"]}  Rejected {point["rejected"]}')
            if first is not None:
                n = point["inspected"] - first["inspected"]
                r = point["rejected"] - first["rejected"]
                print(f'Valid pair. Changes since first read: {n} inspected, {r} rejected.')
                return
            first = point
        await asyncio.sleep(monitor.cfg.poll_seconds)


async def main(args):
    if args.simulate:
        cfg = replace(Settings.load(EXAMPLE), poll_seconds=1, window_seconds=4)
    else:
        cfg = Settings.load(args.config)
        if ".invalid" in cfg.endpoint:
            raise ValueError("Replace the example endpoint with your approved server in a local copy.")
        from .opc import reader
        warnings.simplefilter("error", getpass.GetPassWarning)
        password = getpass.getpass("OPC UA read-only user password: ")
        key_password = getpass.getpass("Client key passphrase (Enter if unencrypted): ") or None
    monitor = Monitor(cfg, simulated=args.simulate)
    server = None
    try:
        if not args.check:
            server = dashboard(monitor, args.port)
            threading.Thread(target=server.serve_forever, daemon=True).start()
            print(f'Open http://127.0.0.1:{server.server_port}/ on this PC. Stop with Ctrl+C.', flush=True)
        if args.simulate:
            await simulate(monitor)
        else:
            try:
                async with reader(cfg, password, key_password) as read_pair:
                    await collect(monitor, read_pair, args.check)
            except InvalidSample:
                raise
            except Exception as error:
                # Never repeat credentials on failure or leak exception payloads to the browser.
                label = type(error).__name__
                message = f"OPC UA stopped ({label}). Check the manual and restart after correction."
                if args.check:
                    raise SystemExit(message) from None
                print(message, flush=True)
                monitor.gap(message)
                await asyncio.Event().wait()
    finally:
        if server:
            server.shutdown()
            server.server_close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--simulate", action="store_true", help="Use generated counters only.")
    source.add_argument("--config", type=Path, help="Read the OPC UA station named in this JSON file.")
    parser.add_argument("--check", action="store_true", help="Take two reads and exit without a web server.")
    parser.add_argument("--port", type=int, default=8765)
    args = parser.parse_args()
    if args.check and args.simulate:
        parser.error("--check requires --config")
    if not 1024 <= args.port <= 65535:
        parser.error("Use a local port between 1024 and 65535.")
    logging.getLogger("asyncua").setLevel(logging.ERROR)
    try:
        asyncio.run(main(args))
    except getpass.GetPassWarning:
        raise SystemExit("Run in an interactive terminal with hidden password entry.") from None
    except KeyboardInterrupt:
        pass
    except (OSError, ValueError, ImportError) as error:
        raise SystemExit(str(error)) from None
