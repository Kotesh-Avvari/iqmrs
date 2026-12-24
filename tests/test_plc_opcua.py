"""Run on the local loopback interface only. No plant endpoint is used."""
import asyncio
import secrets
import socket
import tempfile
import unittest
from dataclasses import replace
from datetime import datetime, timezone
from pathlib import Path

from asyncua import Server, ua
from asyncua.crypto.cert_gen import setup_self_signed_certificate
from asyncua.server.user_managers import User, UserRole
from cryptography.x509.oid import ExtendedKeyUsageOID

from plc.__main__ import EXAMPLE
from plc.monitor import Settings, InvalidSample, Monitor
from plc.opc import reader


class LocalUser:
    def __init__(self):
        self.password = secrets.token_urlsafe()

    def get_user(self, iserver, username=None, password=None, certificate=None):
        if username == "quality_reader" and password == self.password:
            return User(role=UserRole.User, name=username)
        return None


async def run_loopback(directory):
    config = Settings.load(EXAMPLE)
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    uri = "urn:iqmrs:local:test"
    endpoint = f"opc.tcp://127.0.0.1:{port}/test/"
    fixture = LocalUser()
    server = Server(user_manager=fixture)
    await server.init()
    server.set_endpoint(endpoint)
    await server.set_application_uri(uri)
    server.set_security_policy([ua.SecurityPolicyType.Basic256Sha256_SignAndEncrypt])
    server.set_identity_tokens([ua.UserNameIdentityToken])
    for name, use, identity in [
        ("client", ExtendedKeyUsageOID.CLIENT_AUTH, config.client_uri),
        ("server", ExtendedKeyUsageOID.SERVER_AUTH, uri),
    ]:
        await setup_self_signed_certificate(
            directory / (name + ".pem"), directory / (name + ".der"),
            identity, socket.gethostname(), [use], {"commonName": name},
        )
    await server.load_certificate(directory / "server.der")
    await server.load_private_key(directory / "server.pem")
    ns = await server.register_namespace("urn:iqmrs:fixture:counts")
    ids = [f"ns={ns};s=Inspected", f"ns={ns};s=Rejected"]
    cfg = replace(config, endpoint=endpoint, inspected_node=ids[0], rejected_node=ids[1],
                  client_cert=str(directory / "client.der"), client_key=str(directory / "client.pem"),
                  server_cert=str(directory / "server.der"), poll_seconds=1, window_seconds=1)
    counts = [10000, 50]
    bad = False

    def snapshot(nodeid, attr):
        i = ids.index(nodeid.to_string())
        status = ua.StatusCodes.Uncertain if bad and i else ua.StatusCodes.Good
        return ua.DataValue(Value=ua.Variant(counts[i], ua.VariantType.UInt32),
                            SourceTimestamp=datetime.now(timezone.utc), StatusCode=ua.StatusCode(status))

    for name in ids:
        node = await server.nodes.objects.add_variable_with_id(ua.NodeId.from_string(name), ua.QualifiedName(name, ns), ua.Variant(0, ua.VariantType.UInt32))
        server.set_attribute_value_callback(node.nodeid, snapshot)
    monitor = Monitor(cfg)
    async with server:
        async with reader(cfg, fixture.password) as read_pair:
            monitor.accept(await read_pair(), tick=0)
            counts[:] = [10100, 54]
            monitor.accept(await read_pair(), tick=1)
            bad = True
            try:
                await read_pair()
            except InvalidSample:
                return monitor.snapshot()
            raise AssertionError("Uncertain OPC UA data was accepted")


class LoopbackTest(unittest.TestCase):
    def test_encrypted_session_with_read_only_counters(self):
        with tempfile.TemporaryDirectory() as tmp:
            state = asyncio.run(run_loopback(Path(tmp)))
        self.assertFalse(state["simulated"])
        self.assertEqual(state["status"], "reading")
        self.assertEqual(len(state["rows"]), 1)
        self.assertEqual(state["rows"][0]["n"], 100)
        self.assertEqual(state["rows"][0]["r"], 4)
