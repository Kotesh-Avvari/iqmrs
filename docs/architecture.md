# IQMRS 2.4.0 architecture and data model

The existing React and TypeScript clients share an editor, validation rules, charts and failure-tree views. The installed Axum service owns plant state in SQLite. The signed-in Worker uses a separate D1 database. The public rehearsal uses a browser session and the supplied four-line layout. No configuration synchronizes between these environments.

## How a change reaches the dashboard

1. The editor makes an in-memory draft from the active version. The server derives the actor from the authenticated session. Only administrators and the installation's top-level owner can publish or read revision history.
2. The server validates IDs, layouts, counts, enabled parameters, rejection rates, measurement bounds and the reason. A stale draft fails. An active incident protects its affected parameter. The installed service also rejects changes while its simulator is running.
3. The installed service commits the new plan, configuration revision and event together. The Worker conditionally inserts the next revision only when the expected version and active-case checks still hold. Installed clients poll and shared clients refresh. The editor keeps a stale draft available for review until the administrator reloads.
4. New readings carry a trace with the version, stable parameter ID, line name, OP, checkpoint, measurement definition, limits, tree key and tree revision. A case stores the original signal and a copy of the tree. Charts break the line between versions. Hover a reading to see its original critical limit. The dashed lines show the current settings.
5. The existing case workflow continues through escalation, containment, investigation, corrective action, trial, follow-up and Quality review. Failed validation returns to investigation. Approval records a lesson. A reviewer is required, though a separate individual is not enforced.

## Schema

| Purpose | Installed SQLite | Shared D1 |
| --- | --- | --- |
| Current state | `plant.data` holds the existing serialized state with an added `plan` field. | Latest `plan_versions.plan` with `cases`, `routes`, `members` and `delivery` stored separately. |
| Configuration history | `revisions(version, at, actor, reason, plan, trees, previous, digest)` | `plan_versions` has the same columns. Version 1 is the supplied baseline. It comes from the bundled layout until the first configuration or inspection request. Its time 0 denotes an unknown effective date. |
| Inspection evidence | `inspections(record, parameter, version, at, sample, raw)`. An imported batch retains ordered little-endian binary64 values in a BLOB. Counter samples have no raw measurements. | `readings(record, slot, version, at, actor, sample, raw, incident)`. Imported values are JSON. A database trigger creates a case for an abnormal sample in the same statement. |
| Event evidence | `quality_events(seq, at, actor, kind, detail)` includes change, measurement, case and validation events. `access_log` retains account activity. | `case_journal(seq, at, incident, revision, state)` records inserts and updates to cases. Actor information for new team steps is stored in the case event. Legacy entries may lack it. |
| Operational views | Up to 144 recent readings per parameter in normal sampling. Inspection rows are retained independently. CSV exports the filtered dashboard data. | The view loads the most recent 24 recorded readings per parameter and up to 306 cases with open cases first. Older database records remain. |

A plan contains a version, a list of lines and a list of parameter slots. Lines have a name, station count, shape and archive status. Each slot has a unique immutable ID, one-based line and OP numbers, checkpoint name, parameter name, rank, archive status, unit, optional lower and upper limits, baseline, critical percentage and a zero-based index into the supplied example tree set. Checkpoints are grouped by OP and checkpoint name on a line. Reordering changes rank. Archive keeps slots intact.

[The seed layout](../src/lines.json) and [six diagnostic trees](../src/catalog.json) remain bundled. A line change needs no build. New tree content is still a reviewed code release. Retain catalog keys and order and version future tree changes. Every plan publication stores a tree library snapshot. Each incident retrieves its own snapshot in both diagram and narrative views. Historical incident messages use the original failure context. Current online recipients are verified at send time.

## Processing and interfaces

- Installed clients read `GET /api/state` and administrators can read `GET /api/revisions`. `POST /api/action` accepts `configure` with a complete current-version plan and a reason or `measure` with station slot, version and numeric values. The existing session and request-header controls apply. Counters and simulator actions include the current version. Once a new revision is published, old clients need a refresh.
- The installed server resolves limits, releases its database lock for batch processing, then checks revision, active simulation and live-mail confirmation again in the writing transaction. [CUDA](cuda.md) can count out-of-range values. The server makes the rate decision, records evidence and queues any notification.
- Shared clients use `/api/team` and administrator history uses `/api/team?history=1`. The Worker uses trusted gateway identity, role checks, origin checks, request IDs and case revisions. It handles batch values on the CPU. Apply [migrations](../hosted) in filename order. Gmail remains a confirmed action.
- Installed and shared revision records form SHA-256 chains over the version, timestamp, actor, reason, stored plan JSON, stored tree JSON and preceding digest. The first preceding digest is empty. The implementations serialize the ordered array of these fields as compact JSON. Verify against the stored strings, as reformatting JSON can change a digest. The installed service verifies the chain and current-plan match at startup. Both history views verify stored revisions on retrieval.
- Database triggers reject direct updates and deletes of the evidence tables listed in the [checklist](qms.md). Protect the host, D1 administration and backups separately. Application state, delivery status and membership are operational records that can change.

## Upgrade boundaries

On first installed startup, IQMRS preserves the original slot order, routes, account data, case work and messages. It assigns the supplied baseline to retained readings without trace metadata and labels them **Legacy import**. Linked historic signals use matching samples where available. Online legacy cases use the original layout and reference tree for display. Old observations cannot prove limits that were never captured. Deleted history, original measurement arrays for counter-only windows and previously unrecorded actor identities cannot be recovered.

The installed architecture still serializes a plant snapshot. Database size, retention, concurrent request load and the Worker query budget need qualification under the target production volume. The training rehearsal does not create controlled records. Neither service writes to a PLC or releases parts.

## Installed identity and recovery

[Sign-in operations](team.md) use `/api/providers` for configuration flags, `/api/login` for a password, `/api/account` for profile operations, and `/api/logout` to end a session. Only authenticated administrators see the last 20 OTP and reset submission results. Personal accounts use lowercased email keys. The built-in accounts use separate host passwords. The team Worker delegates authentication to the trusted gateway.

`src/recovery.rs` processes email challenge and forgot requests outside the immediate HTTP response. It selects only enabled, activated accounts, enforces approved Gmail destinations, stores a short-lived digest and removes the challenge on failed submission. The browser reads reset tokens from the URL fragment and removes that fragment. Reset completion verifies the token, expiry and current credential under the authentication lock, updates the password and appends the access event in one SQLite transaction, then revokes that account's sessions, challenges and reset links. Server restarts clear runtime authentication state. This release adds no password recovery table.

`IQMRS_PUBLIC_URL` supplies the real link origin. Request headers cannot choose it. Only a loopback test sender uses `IQMRS_TRAINING_URL`. The supplied relay defaults to the local service address or derives the Cloud rehearsal origin from the trusted launcher's preview host. Live credentials and user data stay out of source. See the [handover](HANDOVER.md) for open validation work.

## Sender lifecycle and MQTTS in 2.4

`src/sender.rs` exposes authenticated `GET` and `POST /api/sender`. Only a super admin can view or change settings. The server builds a fixed public callback, binds a ten-minute one-use authorization to the login session and current configuration revision, and checks the verified sender before replacement. The browser clears callback query parameters. The user can alternatively authorize Gmail SMTP. Sign-in and sending are separate permissions. `IQMRS_OWNER_EMAIL` is a host-only opt-in for a first verified Google owner. The provisioning transaction cannot overwrite an existing account.

SQLite table `mail_sender` has one row with ID 1, revision, OAuth flag and an AES-256-GCM encrypted blob containing the sender, approved list and refresh credential or app password. The blob has a fresh nonce and binds the revision and transport. The key comes from the server secret store. A null blob marks a disconnected sender. With no row, legacy Gmail configuration remains supported. Sender and recipient changes are committed alongside append-only `access_log` events. On startup, a missing key, OAuth settings or invalid authenticated ciphertext locks a managed sender. No raw credential is returned by the API. The server refreshes Google access per submission. An interrupted request can have uncertain provider status. Verify Sent before retrying.

`src/mqtt.rs` implements the optional simulator transport. The run's optional `mqtt` and `problem` fields default to null for older snapshots. A unique topic, QoS 1 subscription and exact payload match gate each counter step. The single transaction records the echo event and any resulting inspection, incident and delivery job. The local clock handles escalation in both modes. See [deployment](communication.md) and [broker settings](mqtts.md).
