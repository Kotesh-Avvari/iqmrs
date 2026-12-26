# PLC simulator over MQTTS

The full IQMRS server can run the existing PLC scenario through an MQTT 3.1.1 broker over TLS. **Local simulator** remains the default. The hosted ChatGPT demo and offline browser rehearsal use their existing simulators. This integration exercises the broker and dashboard with training counters. It never subscribes to plant topics, issues controller commands or replaces the [OPC UA station reader](plc-setup.md).

## IT setup

1. Use a dedicated test broker with a server certificate valid for its DNS name. Enable a TLS listener, usually port 8883. Disable anonymous and unauthenticated access. Give a dedicated account permission to publish and subscribe to `iqmrs/simulator/+/counters` only. Allow the client to receive its own publications, QoS 1 and non-retained messages. Keep the private key and broker password outside the repository.
2. Provide the following variables to the **regular IQMRS server process**. Use absolute paths. Changes to host settings require a restart. Workstation users only need browser access.

| Setting | Example or purpose |
| --- | --- |
| `IQMRS_MQTT_HOST` | Broker DNS name such as `broker.example.org`. No scheme or path. |
| `IQMRS_MQTT_PORT` | Optional TLS port, default `8883`. |
| `IQMRS_MQTT_CA` | Path to a PEM file containing the trusted broker CA. The server name must match the certificate. |
| `IQMRS_MQTT_USER` and `IQMRS_MQTT_PASSWORD` | Dedicated broker credentials supplied together by IT. |
| `IQMRS_MQTT_CERT` and `IQMRS_MQTT_KEY` | Optional client certificate chain and matching unencrypted private key in protected PEM files for mutual TLS. Can replace the username and password when the broker authenticates client certificates. |

3. Provide a user/password pair or a client certificate/key pair. Both may be used together. Restrict read access to the service account. Do not disable server verification. Confirm site time, TLS trust and firewall policy with IT.

## Demonstrate a rejection

1. Sign in as an administrator. For a private run leave Gmail disabled on the chosen route. If demonstrating external email, verify authorized recipients and the test result first. Check that no previous case for the parameter remains open.
2. Under **Overview** select **MQTTS · broker** and **SPR4.1 · OP7 · WS**. Click **Start PLC simulator**. Approve any external-mail prompt only for a planned test. **Stop simulator** cancels the run. A later run gets a new identifier.
3. The client subscribes first. After the broker grants QoS 1, IQMRS publishes the next cumulative inspection and rejection counters, waits for the matching echo, then advances one tick. The first four ticks produce 2/400 (0.5%). The next four produce 16/400 (4%). Against the example 2% limit this opens a critical incident. Network latency adds to the eight nominal seconds.
4. Confirm the source **PLC simulator · MQTTS**, the OP highlight, rate and case. Review the diagram, guide, escalation, evidence, validation and approval as usual. An enabled route can send real alerts. The server timer continues escalation even if the browser closes.
5. For a separate local exercise select **Local simulator**. A broker failure never synthesizes the missing reading or silently switches modes.

## Transport and audit details

The topic is `iqmrs/simulator/<unique run ID>/counters`. The payload includes the run, sequence, parameter ID, plan version, source and cumulative counters. No recipient information is published. For example, the first frame has this shape.

```json
{
  "source": "IQMRS simulator",
  "run": "illustrative-run-id",
  "sequence": 1,
  "parameter": "WS-01",
  "version": 1,
  "inspected": 10100,
  "rejected": 50
}
```

Only an exact byte-for-byte match to the pending non-retained QoS 1 frame on the active topic advances the simulation. Duplicates, altered values and stale run IDs cannot add a sample. An accepted echo advances the existing scenario within a database transaction. Inspect `quality_events` for the authenticated start and the sequence of echoes. Every completed window links to its inspection record. Existing plan and route locks remain in force while running.

A connection failure or missing echo stops the run. Check the hostname, CA file, paired credentials, broker ACL, and whether self-delivery is supported. Timeout is 12 seconds for setup and 10 seconds per published frame, with an independent stale-run guard. Server restart pauses simulations. Review prior samples and open cases before starting again.

## Repeat the private test

After the [build and browser setup](../README.md#verify-the-build), use Node.js 24, OpenSSL and an isolated test-only broker dependency. These commands use a POSIX shell.

```sh
broker_dir="$(mktemp -d)"
npm install --prefix "$broker_dir" --ignore-scripts --no-audit --no-fund aedes@0.51.3
NODE_PATH="$broker_dir/node_modules" python tests/mqtts.py
```

The test uses localhost ports 18181 and 18884, a disposable CA, a password-protected TLS broker and a fresh database. It replays frames and sends altered counters. It checks that the dashboard still records two correct windows and one case, that invalid trust stops the run and that local mode still starts. The broker fixture is outside the runtime application. Mutual TLS, broker policies and target-network latency require separate checks at the site.
