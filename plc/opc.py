"""One signed and encrypted OPC UA session, with an explicitly pinned peer."""
from contextlib import asynccontextmanager
from pathlib import Path

from asyncua import Client, ua
from asyncua.crypto.security_policies import SecurityPolicyBasic256Sha256
from asyncua.crypto.validator import CertificateValidator, CertificateValidatorOptions as Checks

from .monitor import InvalidSample, Reading


@asynccontextmanager
async def reader(cfg, password, key_password=None):
    if not password:
        raise ValueError("A read-only user password is required.")
    if not all(Path(p).is_file() for p in (cfg.client_cert, cfg.client_key, cfg.server_cert)):
        raise ValueError("Check the client certificate, key and pinned server certificate paths.")
    client = Client(cfg.endpoint, timeout=5, auto_reconnect=False)
    client.application_uri = cfg.client_uri
    client.certificate_validator = CertificateValidator(
        Checks.TIME_RANGE | Checks.URI | Checks.PEER_SERVER | Checks.EXT_KEY_USAGE
    ).validate
    await client.set_security(
        SecurityPolicyBasic256Sha256,
        certificate=cfg.client_cert,
        private_key=cfg.client_key,
        private_key_password=key_password,
        server_certificate=cfg.server_cert,
        mode=ua.MessageSecurityMode.SignAndEncrypt,
    )
    client.set_user(cfg.username)
    client.set_password(password)
    nodes = [client.get_node(ua.NodeId.from_string(t)) for t in (cfg.inspected_node, cfg.rejected_node)]
    if nodes[0].nodeid == nodes[1].nodeid:
        raise ValueError("Use two different counters.")

    async def read_pair():
        values = await client.read_attributes(nodes, ua.AttributeIds.Value)
        if len(values) != 2 or any(v.StatusCode is None or not v.StatusCode.is_good() or
                                   v.Value is None for v in values):
            raise InvalidSample("Bad or uncertain OPC UA data. Check tag mapping and permissions.")
        total, rejects = values
        return Reading(total.Value.Value, rejects.Value.Value,
                       total.SourceTimestamp, rejects.SourceTimestamp)

    async with client:
        yield read_pair
