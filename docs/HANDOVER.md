# IQMRS project handover

**Intelligent Quality Monitoring and Resolution System** helps an assembly team identify an abnormal rejection rate, reach the right people and test a corrective action. This handover covers the training prototype through version 2.4.0. It is for the next maintainer, the plant Quality lead and the team arranging a management demonstration.

The immediate issue is sign-in. A private preview can demonstrate the whole investigation and a local email exchange. Its built-in Administrator has no email address. A named profile must be activated first. Real email for sign-in requires an approved sender on the installed service. The online team console uses a separate identity service.

### 2.4 update

The full Rust application adds a personal super admin setup path and optional first-owner Google enrollment. The server supports persistent Gmail OAuth or Gmail SMTP from Admin, an editable approved list, test and disconnect. Invitations, login codes, reset links and incident mail use the configured service. See [communication.md](communication.md) for one-time IT requirements. The private test relay and the existing ChatGPT team Worker remain separate. No live mailbox or site rollout is implied by this release.

The selected simulator protocol is **MQTTS**. The [broker simulation](mqtts.md) is implemented for training counters. Keep HTTPS for web requests and activation links. Hardware ingestion remains a separate project.

### Why the project started

The project owner reported two delays. Teams spent too long diagnosing defects and waiting for escalation. The proposed pilot context is automotive assembly at ZF LIFETEC RANE, Singaperumal Koil. The site reference comes from the project owner. Plant connectivity, operating procedures and machine details remain unverified.

- **Detect early.** Show rejection trends by parameter on every line and highlight the exact operation where a failure appeared.
- **Assign ownership.** Include the line owner and failure specialist in an alert and escalate an overdue acknowledgement.
- **Test the explanation.** Give investigators a diagram and written checks. Record evidence, alternative causes and actions, then require a trial and follow-up.
- **Reuse the result.** Let Quality review the response and make the approved lesson searchable for subsequent cases.

### How to use this handover

| Reader | Where to start |
| --- | --- |
| Demonstrator | Sections 1 and 2 explain access. Sections 5 and 6 walk through the line and the incident. |
| Developer | Sections 3, 4, 7 and 9 cover runtime, storage and files. Section 10 reproduces the checks. |
| Quality and sponsor | Sections 8 and 11 identify release gaps and a measurable pilot. Section 12 gives the next conversation its starting brief. |

**Evidence base.** The project conversation, the 2.4 code in `Kotesh-Avvari/iqmrs` based on `7eacf98` and disposable test runs. Earlier messages and screenshots describe several releases. Follow the code for the selected environment. Use synthetic data until a plant release is authorized.

## 1 Choose how to sign in

A menu containing **Administrator** identifies the Rust application. A browser window alone does not tell you where the application runs. A private preview and a PC installation have separate passwords, invitations, messages and cases. Opening the source folder’s `index.html` starts the older offline demonstration.

| Environment | Identity and message delivery |
| --- | --- |
| Private Cloud preview | The owner reaches a Rust server with a private SMTP test inbox. Its messages stay in the Cloud workspace. Inviting someone here gives them no access to the owner’s preview. |
| Installed Rust server | Uses its own built-in and personal accounts. Default incident mail stays on disk. File mode supports manual invitations. Real email codes and reset links need the server sender described in section 2. |
| Online team console | The `/?team=1` route uses ChatGPT identity plus active team membership. The Gmail connector requires consent and a click for each send. Recover sign-in with the identity provider. |
| Public management demo | The site root offers an isolated exercise. With permission, Gmail sends to the connected mailbox only. No shared personal profiles or IQMRS password recovery here. |

### Recover access to the private preview

1. Reload the preview. Select **Administrator**. Use the password from `var/admin.txt` in the IQMRS folder on the host unless the installer supplied it. The Operator file is `var/operator.txt`. Keep both private. A Gmail password will fail here.
2. Open **Admin → People**. Use **Set up my administrator profile** in 2.4 or invite your own training address with the required role. If your profile is already pending and the code is unavailable, choose **Resend**. Copy the private invitation code before signing out. Reissuing cancels the previous code.
3. Choose **Accept invitation**. Enter that email and the latest code within 24 hours. Choose a personal password of at least 12 characters. Sign out again to test **Email and password**, even when the assigned role is Administrator.
4. Select **Email code** and request a code. In the host’s `var/inbox` open the newest matching `*-sign-in-*.eml` privately. Enter the six digits in the requesting tab within five minutes. Allow 60 seconds before resending.

**Earlier 2.3.1 preview observation.** The preview had one pending profile, local test mail and no Google login or mobile verification provider. The 2.3.1 upgrade preserved the pending profile. This observation does not establish the current state of any running preview. Only its intended owner should activate it. To practise using your own email, create a separate training profile.

## 2 Password recovery and real mail

### Recover an existing personal account

Choose **Forgot password? → Email reset link**. IQMRS accepts a valid address and gives the same public acknowledgement for eligible and ineligible accounts. Only an existing, enabled personal profile with a password can receive a reset. This helps prevent staff directory lookups from the sign-in screen. Pending users need their invitation. A disabled account needs an administrator’s decision.

Open the newest link on the same installation within **15 minutes**. On the private training host, find the matching `*-reset-*.eml` under `var/inbox`. Enter and confirm the new password. Save it, then sign in again. Requesting a link leaves the old password in force until the change succeeds. A later issued link replaces the previous one.

### What each method needs

| Method | Requirements and next action |
| --- | --- |
| Built-in password | A host administrator can rotate `IQMRS_ADMIN_PASSWORD` or `IQMRS_OPERATOR_PASSWORD` through a secret manager and restart. Neither account has a personal inbox. |
| Email code | Activated address and server mail. The code lasts five minutes and allows five attempts. A code signs the user in. It cannot change a password. |
| Google sign-in | Set `IQMRS_GOOGLE_CLIENT_ID` for an authorized web origin. Use an activated personal account or the host-nominated first Google owner. |
| Mobile OTP | Configure Twilio Verify. Sign in first, open **My profile** and verify the phone with its country code. Check regional rules, consent and charges. |

### Move from local capture to Gmail

1. IT provides an approved shared HTTPS origin and TLS proxy. Set `IQMRS_SECURE=1` and `IQMRS_PUBLIC_URL` to that origin. Preview and loopback addresses are excluded from real recovery links.
2. Follow [the Gmail guide](communication.md) to connect the dedicated sender under **Admin → Gmail & demo**. Use Google OAuth or approved SMTP. The original setup helper remains for unmanaged installations.
3. Test one consenting profile. In **Admin → People**, select **Refresh** and expand **Sign-in email history**. Check for local capture, unapproved recipient, failed submission or Gmail acceptance. Confirm receipt separately. See `docs/team.md` for details.

## 3 Access controls for maintainers

### Roles on the installed service

| Account | Server authority |
| --- | --- |
| Operator | Read cases, acknowledge, investigate, record containment, actions and trial results. Cannot publish settings, administer access or approve closure. |
| Administrator | Also manages operators, controls routes, publishes line revisions, reviews lessons and runs management rehearsals. |
| Super admin | Also manages personal administrators and other super admins. The built-in Administrator has this role. Prefer a named account so records identify the individual. |

The team Worker has its own owner, administrator and operator roles. All active members can see shared cases. There is no line-level data partition. A reviewer field is required at closure, but the investigator and reviewer can be the same person.

### Authentication and delivery details

- **Sessions.** The installed browser sends an HTTP-only, SameSite Strict cookie and the `X-IQMRS` header set to `1` for protected operations. Sessions last eight hours. A restart clears sessions, pending codes and reset tickets. Disabling an account revokes its access.
- **Email.** The server dispatches work after acknowledging the request. It checks the active account, approved destination and configured sender. The access log records outcomes without codes or links. Sign-in mail has no durable retry queue. Wait 60 seconds between requests per address and purpose. An installation-wide limit allows 20 email requests per minute.
- **Recovery.** A 256-bit random value travels in the link fragment. The browser clears the fragment on entry. The server holds the token digest, expiry and a credential fingerprint in memory. Completion rechecks account state, writes the Argon2 password hash and audit event in one transaction, then revokes sessions, codes and links. There is no new password table or automatic sign-in.

**Provider checks.** Google login checks a signed ID token against the configured audience, issuer, expiry and verified email. Gmail send consent is separate. The public provider flags indicate configuration only. Verify the actual service with an authorized training identity.

### Optional services

Set `IQMRS_TWILIO_SID`, `IQMRS_TWILIO_TOKEN` and `IQMRS_VERIFY_SID` for phone verification. SMS and WhatsApp incident messages require approved senders, consent, a verified profile, checkpoint subscription and an eligible Gmail route. An optional local Ollama model can suggest a reviewed branch or decline to choose. It cannot confirm the cause or sign off a lesson. See `docs/team.md`.

## 4 Architecture and design decisions

The main application is a single Rust process serving a browser interface and a SQLite database. The hosted team application shares interface components and training content but runs its own JavaScript service. Their records, sessions and configuration do not synchronize.

| Component | Implementation and responsibility |
| --- | --- |
| Browser client | React 19, TypeScript 7, Vite 8 and Lucide. Node.js 24 builds the interface. The installed client polls roughly once a second. Server validation protects roles and case progression. |
| Installed service | Rust 2024 edition, Axum 0.8, Tokio, Serde and bundled SQLite via rusqlite. A timer checks simulation and deadlines. A worker submits queued incident messages with Lettre over TLS for Gmail. |
| Online service | A Sites Worker serves the demo and team applications. Trusted gateway identity, the server owner setting, D1 storage and the Gmail connector support team cases. A static web host alone cannot provide these services. |
| Training and integration | Python provides a loopback SMTP relay via aiosmtpd and a separate read-only OPC UA monitor via asyncua. The installed simulator reads a bundled counter scenario. |
| Numeric processing | Rust uses a CPU implementation and optionally loads the NVIDIA driver with libloading. Only measurement comparisons and reject counting are candidates for GPU execution. |

### How a measurement becomes a case

1. The client supplies a parameter slot and current plan version with counts or individual measurements. The service checks the session, role, revision, parameter and input. It requires administrator confirmation for an email-enabled sample.
2. When comparing a batch, the service releases the database lock, computes rejects and rechecks the plan before writing. It evaluates the rate, retains inspection evidence and opens or updates the incident when required.
3. The installed service saves the operational state, evidence and queued incident notification together. The worker contacts the configured transport afterward. This allows recovery after an interruption without assuming a message was delivered.

### Why separate services exist

The Rust service provides a local installation and an unattended timer. The hosted service allows a no-download team demonstration under user consent. The earlier offline application preserves the original rehearsal. Separate sources reduce the chance that demonstration inputs reach an actual line, but changes to shared workflows need tests in each implementation.

### Keep service boundaries clear

Use `python -m plc --simulate` for the standalone monitor. A real station needs a read-only account, approved endpoint, counter tags and a validation exercise under `docs/plc-setup.md`. There is no approved live ingestion path from the standalone reader to the Rust mail worker.

## 5 Assembly monitoring and configuration

The baseline has **45 operations, 18 monitored operations and 19 parameter traces**. SPR4.1 OP2, OP5 and OP7 reflect the supplied sketch. All remaining assignments, measurement meanings, layouts and limits are provisional. Confirm the meanings of WS and VS with Engineering before using them in work instructions.

| Line | OPs | Example inspection points |
| --- | --- | --- |
| SPR4.1 | 12 | OP2 Bending, OP5 VS tilt, OP7 WS, OP9 Torque check and Press fit, OP11 Leak test |
| SPR8 | 10 | OP2 Press fit, OP4 Bending, OP6 Torque check, OP9 Leak test |
| FS1 | 11 | OP2 VS tilt, OP4 Press fit, OP8 Torque check, OP10 Leak test |
| ESA4.0 | 12 | OP2 Bending, OP3 Press fit, OP5 WS, OP8 Torque check, OP11 Leak test |

### Read the dashboard

Each line pairs a time chart with the station layout. Select a parameter or highlighted OP, inspect the counts and time, then open its case. OP9 on SPR4.1 demonstrates independent parameters at one station. A part may pass multiple checks. Adding rejection percentages across checks would misstate the scrap rate.

### Publish a change without redeploying

Open **Admin → Line setup**. Add a line, choose U-shaped, straight or reverse and set the station count. Group parameters by line, OP and checkpoint name. Reorder them, set units and inclusive bounds, baseline, critical percentage and a reference tree. Review the changes, give a reason and publish. Check **Revision history** and assign the new route separately.

Stable IDs and slots preserve history. Archive retired parameters. Use a new ID when the measurement meaning changes. The limits are 32 lines, 1 to 64 stations per line and 256 parameter slots including archived slots. Stop the installed simulator first. Stale drafts and changes affecting an open case are blocked.

### Reproduce one decision

The rate is `100 × rejects / inspected`. A rate at or above the critical threshold triggers a critical alert. Otherwise a warning requires more than `b + 3 × sqrt(b × (100 − b) / n)`, with baseline b in percent and sample size n. At 5 to 6 mm, the readings 5, 5.5, 6 and 6.1 produce one reject in four. That is 25% against an example critical limit of 3%.

### Preserve historical comparisons

Use the 12 or 24 window views to compare checks. Dashed lines show current limits. Hover over an older sample for its original limit. A gap separates different plan versions. CSV covers recent filtered records, up to 144 normal history entries per parameter in the installed view. Keep the database for complete evidence.

## 6 From rejection to an approved lesson

Use the full server and a local inbox for this walkthrough. Select **SPR4.1 → OP11 → Leak test → LT-01** with the original limits and no open case. The visual example from the sketch can instead use SPR4.1 OP7 WS. The displayed cause and checks will follow the selected failure tree.

### Trigger and escalate

In **Admin → Routing**, inspect the owner, specialist and escalation manager. Start the PLC simulator from Overview. It computes changes in cumulative counters over four seconds. The first window is 2 rejects out of 400, or 0.5%. The second is 16 out of 400, or 4%. At the example 2% critical rate this opens a case.

The initial installed alert includes the failure tree. Leave it unacknowledged to see the manager added once. Critical deadlines default to 10 seconds locally or 600 seconds with server Gmail. Warnings allow 50% longer. Keep the server running. The installed route is saved with the case. The hosted team checks current recipients and requires confirmation for each send.

| Stage | Evidence and decision |
| --- | --- |
| 0 and 1 | Acknowledge with a named owner. Record the hold and suspected material. Physical containment remains a plant task. |
| 2 | Use **Diagram**, written **Guide** or **Listen**. Select a diagnostic branch or enter a new cause. Record evidence. A hypothesis alone is insufficient. |
| 3 | Record the suggested or alternative corrective action and how it will be checked. The tree supports a decision. It cannot authorize a process change. |
| 4 | Evaluate four checks and two samples of at least 200 each with zero rejects. A failure retains the attempt and returns to investigation. Criteria are illustrative. |
| 5 and 6 | An administrator returns the case or records the reviewer, lesson and approval. The knowledge base makes a closed lesson available to later investigations. |

Repeat abnormal signals in the installed service join the open case. A warning can become critical. A repeat at validation or review reopens investigation. A normal reading alone cannot close a case. Extra 5 Whys, fishbone, CAPA, error-proofing and PFMEA notes are tab-local. Print the 8D report to retain them.

### Show the result to management

Use **Knowledge base** to retrieve the approved lesson. A later case with the same failure type can display it. Approval does not alter the reviewed tree catalog. For an isolated run use **Admin → Gmail & demo**. Use **Delivery log** for incident mail. Check Sent and the receiving inbox before retrying an unconfirmed job to avoid duplicate messages.

## 7 Data model and relationships

**Installed storage.** The service opens `var/quality.sqlite` relative to its working directory. The current plant is a serialized snapshot surrounded by tables for evidence, identity and activity. Many links are enforced by application logic and embedded IDs. Do not assume every logical relationship has a SQL foreign key.

| SQLite table | Key, content and relationship |
| --- | --- |
| `plant` | Row 1 holds JSON for the active plan, stations, recent samples, cases, current work, failed attempts, simulation and incident mail jobs. The work on a closed case contains its lesson. |
| `revisions` | Version is the key. Time, actor, reason, plan, tree library, prior digest and digest retain each publication. A parameter’s stable ID survives reordering and archival. |
| `inspections` | A record ID links a sample to a parameter ID and plan version. A measurement import retains ordered binary64 values in a BLOB. Counters alone have no original measurements. |
| `quality_events` | Append-only sequence of time, actor, event kind and details. Connect inspection, case and validation evidence through the IDs and trace in the payload. |
| `accounts` and `invitations` | Email identifies an account with role, active flag, password or invite hash, expiry, unique phone and subscription. The invitation row per email records the latest attempt and status. |
| `mail_sender` | One managed row stores the revision, transport flag and encrypted sender, credential and recipients. A disconnected row prevents a legacy file from restoring access. Back up the external key separately. |
| `access_log` and `mobile_log` | Access events store time, actor, action and account. Mobile attempts associate a job and email with channel, acceptance and time. A delivery result cannot prove receipt. |

### Follow a record back to its configuration

Start with the case’s original signal. Match its record ID to the inspection. Compare parameter ID and version to the stored plan, units, bounds, critical rate, OP, tree key and revision. Open the frozen tree on the incident. Later publications apply to new readings. An imported legacy record may have an inferred baseline. Unrecorded history cannot be reconstructed.

### Hosted storage

D1 stores `members`, `routes` by slot, `cases` with a revision, `delivery` and `delivery_claims` for request tracking. The versioned plan is in `plan_versions`. Triggers connect abnormal `readings` to cases and append changes to `case_journal`. A partial unique index permits one open case per slot.

The hosted console loads 24 readings per parameter, up to 306 cases with open cases first, 200 profiles and 100 delivery attempts. Plan for retention and export outside these operational views.

## 8 Quality controls and technical limits

This is an automotive training prototype. The footer describes selected controls supporting ISO 9001:2015 and IATF 16949:2016. Site conformity, customer requirements and intended-use validation remain the responsibility of the organization. Use `docs/qms.md` with licensed standards and approved procedures.

| Reference | Shipped control and remaining decision |
| --- | --- |
| ISO 9001 clauses 7.5 and 8.5.6, IATF 8.5.6.1 | Role checks, version review, reason, timestamp and actor. Define independent approval, effective dates, training and withdrawal of obsolete instructions. |
| ISO 9001 clause 8.5.2, IATF 8.5.2.1 | Stable parameter identity, inspection trace and captured tree. Add verified lot, serial, tool, product and shift links. |
| ISO 9001 clauses 7.1.5 and 9.1, IATF 9.1.1.1 | Bounds and rate monitoring. Validate gauges, sampling, baseline stability, alert burden and the reaction plan. |
| ISO 9001 clauses 8.7 and 10.2, IATF 10.2.3 | Containment record, evidence, trials, return and review. Qualify the effectiveness criteria and enforce independent approval where required. |

### Integrity boundary

SQLite rejects updates and deletes on revisions, inspections, quality events and access logs. D1 protects plan versions, readings and the case journal. SHA-256 links configuration snapshots. The installed service checks the chain and current plan at startup. A privileged host administrator could rewrite or roll back the database. Establish independent retention, protected clocks, integrity checks and tested restoration.

A reviewer name and an OTP do not constitute a regulated electronic signature. Applicability of ISO 13485:2016 and 21 CFR Part 11 has not been established. No system action releases material or writes to equipment.

### CUDA boundary

The installed service attempts GPU counting at 65,536 readings by default. Up to one million values fit the count limit, subject to the 24 MB request limit. PTX 8.8 requires a compatible driver and compute capability 7.5 or later. A failed check, unavailable driver or timeout uses CPU fallback. The team Worker is CPU-only with a 10,000-value cap. No image inspection or measured GPU speedup is claimed.

Set `IQMRS_COMPUTE=cpu` for a baseline. Use `IQMRS_COMPUTE=cuda` and `IQMRS_REQUIRE_CUDA_TEST=1` for the device test in `docs/cuda.md`. Record the actual engine and compare end-to-end time, including data transfer and evidence writes.

## 9 Repository and interfaces

The private repository is `https://github.com/Kotesh-Avvari/iqmrs`. Read `README.md` first and verify the current branch and commit. The source package is MIT licensed. Keep third-party notices with redistributions. Never share the runtime `var/` directory with a coding assistant or include it in a release.

| Location | Maintainer responsibility |
| --- | --- |
| `src/main.rs` and `src/model.rs` | HTTP endpoints, cookies, transaction wrapper, timer, queue worker, simulator, classification, case transitions and validation. |
| `src/accounts.rs` and `src/recovery.rs` | Account schema, roles, invitations, mobile and Google identity, code verification, reset issuance, password change and revocation. |
| `src/sender.rs`, `web/Sender.tsx` and `src/mqtt.rs` | Google consent and renewal, Gmail SMTP setup, sender storage, administrator controls and the simulator’s verified TLS broker exchange. |
| `src/mail.rs` and `demo.py` | SMTP and file delivery, recipient checks, message contents, trusted link origins and local training inbox. `setup_gmail.py` writes private sender configuration. |
| `src/control.rs` and `src/compute.rs` | Plan validation, evidence journals, revision verification and CPU or GPU dispatch. `cuda/inspect.cu` and `cuda/inspect.ptx` contain the kernel and its executable representation. |
| `src/lines.json` and `src/catalog.json` | Initial plan and six reference trees. Preserve IDs, catalog order and historical versions. Edits to the tree library require review and a release. |
| `web/` | `main.tsx`, `Accounts.tsx` and `Admin.tsx` serve installed access. `Lines.tsx`, `Configuration.tsx`, `Investigation.tsx` and `quality.tsx` cover the operational workflow. `Team.tsx` and `site.tsx` support online use. |
| `hosted/` and `plc/` | Worker, team API, packaging and migrations 0000 through 0018. Python station reader, OPC UA adapter, example configuration and shared `scenario.json` live under `plc/`. |
| `app/`, `tests/` and `docs/` | Original offline assets, browser and service checks, operating guides, screenshots, configuration exercise and pilot plan. |

### HTTP entry points

Installed clients use `/api/providers`, `/api/login`, `/api/logout` and `/api/account` for access. Read `/api/state` and `/api/revisions`. Submit `configure`, `measure` and case commands through `/api/action`. Super admins use `/api/sender` for setup. Google returns to `/gmail/callback`. The mail export is `/api/mail/{id}`. The optional local suggestion endpoint is `/api/suggest`. The hosted service uses `/api/team` and `/api/gmail` behind the trusted gateway.

### Hosted release path

Follow `README.md` to build the browser demo and package the Worker with its assets. Apply migrations in filename order. Bind `DB` to D1 and configure `IQMRS_OWNER` privately. Only a trusted gateway may supply user identities. Publishing the installed login changes alone does not change the hosted sign-in system.

## 10 Run and verify the release

### Start a clean installation

Use a private writable directory, a current stable Rust toolchain with native build tools, Node.js 24 and npm. From the project root run `npm ci`, `npm run build` and `cargo build --locked`. Start `cargo run --locked` and open `http://127.0.0.1:3100`. For private mail capture install `aiosmtpd==1.4.6` in a Python environment and launch `python demo.py` instead of the regular service.

On Windows, extract the whole Windows x64 package and launch **Start IQMRS.cmd**. It binds the local server to loopback. An IT-managed service using a trusted HTTPS front end is needed for shared recovery links. The executable is unsigned. Follow the organization’s installation policy.

### Verification recorded for this handover

| Check | Result and scope |
| --- | --- |
| Front end and Rust | TypeScript and Vite production build, Cargo build, eight Rust tests and Clippy with warnings denied passed. Rust coverage includes link expiry, detection, routing and numeric boundaries. |
| Browser and SMTP | The five existing full-server browser and recovery scripts passed. Workflow checked ten messages. Service recovery exercised failed delivery, manual retry and restart. Account tests covered invitation, local OTP, role boundaries and demo isolation. |
| Recovery and changes | The password reset test covered hidden membership, refusal, untrusted origins, single use, prior session and OTP revocation, password replacement and narrow screens. The configuration test used 90,000 readings on CPU fallback and detected altered history. |
| Web and PLC | Sixteen Node tests and eight Python PLC tests passed. Hosted mail uses a test connector. The OPC UA tests use local fixtures. No plant endpoint or live provider was exercised. |
| Release check | Upgrading a disposable 2.3.1 database preserved an active super admin, pending account, open case, filed message, line plan and all inspection and quality evidence. Version 2.4 passed the private Google, personal admin and TLS broker fixtures. The Windows build was cross-compiled. Native execution remains unverified. |

### Repeat the tests or roll back

Follow **Verify the build** in `README.md`. Add `python -m unittest discover -s tests -p 'test_plc*.py'` with `plc/requirements.txt` installed. Before an upgrade, stop the server and protect a full `var/` backup. Upgrade in a separate folder. Verify users, open cases, routes and history. For rollback restore the old binary with its matching backup and reconcile later records.

## 11 Open work and pilot decisions

### Current development status

The installed account changes are implemented and locally tested. Real provider validation and plant integration remain open. These proposed priorities have no committed delivery dates. No separate work in progress was confirmed at handover.

| Priority and status | Risk and next acceptance test |
| --- | --- |
| P0 · Setup outstanding | A private inbox cannot reach staff. Select an approved shared environment. Verify an invitation, OTP, reset, staff receipt and revocation using consenting training identities. Test Google and Twilio separately if required. |
| P0 · Hardening proposed | Global request limits can delay other users. Sessions, pending codes and links disappear on restart. Add per-client limits, secure operational monitoring and a durable identity strategy before scaling. Require stronger authentication for privileged users. |
| P1 · Integration proposed | The PLC model, protocol, tags, reject definitions and reset behavior are unknown. Validate one read-only source against station totals, including downtime, counter resets, duplicates and stale data. Preserve the simulation path. |
| P1 · Quality review required | Approve the map, six trees, acceptance criteria and routing. Confirm reviewer independence, retention and restore exercises. Define an owner for new lessons and a controlled process for promoting them into future trees. |
| P2 · Scale unverified | Measure SQLite snapshot and D1 performance with realistic retention and concurrent writers. Benchmark CPU and GPU on the target hardware. A durable CAPA register and managed PFMEA scoring remain proposals. |

### Decision requested from management

The proposal in `docs/pilot.md` estimates six weeks with 12 staff hours per week. Quality contributes four hours, Production two, Process Engineering two, Maintenance one and IT or Automation three. That is **72 hours** before sponsor review. Approve one family and one read-only station for evaluation.

Weeks 1 and 2 define comparable cases, false alarms and timing boundaries. Weeks 3 and 4 replay de-identified records and rehearse delivery. Weeks 5 and 6 compare matched investigations. The proposed goal is a **20% reduction in median time from qualifying sample to confirmed cause**. Report sample size, misses and outliers. Require no slower median acknowledgement, every agreed critical case detected and every closure reviewed. Stop expansion after a critical miss or approval bypass. No savings have been measured.

## 12 Continue the project in a new conversation

### Release history and working agreements

| Commit | Milestone on the main branch |
| --- | --- |
| `d582ec5` and `f9f28c5` | Read-only station monitor, PLC manual and counter simulator feeding the demonstration. |
| `f0710b8` and `eef439f` | Rust service, authenticated routing, investigation, named accounts, OTP, mobile options and browser Gmail rehearsal. |
| `604fb44` and `92d9f08` | Four-line dashboard, hosted team access, versioned configuration, retained evidence, quality controls and optional CUDA. |
| `9c4cd94` | Installed 2.3.1 sign-in guidance, private mail diagnostics, email recovery and regression tests. |

Version 2.4 adds `src/sender.rs`, `src/mqtt.rs` and `web/Sender.tsx`. The new tests are `tests/personal_admin.py`, `tests/google_server.py` and `tests/mqtts.py`. Keep the existing workflows when upgrading. The owner wants a professional management demonstration, no-download participation where supported, a configurable line model and a reusable investigation process. Preserve both diagram and narrative guidance. Make the limits of the demo clear in the interface and training material.

### Prompt to paste into the next conversation

> Continue IQMRS from the private GitHub repository Kotesh-Avvari/iqmrs. Check the `iqmrs-2.4` branch if the upgrade has not yet reached main. Read docs/HANDOVER.md, README.md, docs/team.md, docs/architecture.md and docs/qms.md. Check git status and recent commits before editing. The 2.4 application adds server Gmail and MQTTS. Read docs/communication.md and docs/mqtts.md and verify the deployed revision. Preserve any newer work and the original offline demonstration.
>
> My immediate concern is reliable access before a manufacturing quality demo. Check which deployment I am using. The private Rust preview uses a local SMTP inbox. The hosted team console uses ChatGPT identity. Prove account activation, email OTP, password reset and operator restrictions with synthetic accounts. Identify any real sender, approved address and HTTPS setup still missing. Do not collect passwords in chat or send a real message without authorization.
>
> Preserve line revisions, historical evidence, failure trees, escalation, failed trials and Quality closure. Run the repository checks and report what was tested locally, what needs a provider and what still needs plant validation. Treat the road map as proposed work.

### Reference addresses

- Management rehearsal at https://iqmrs-assembly-demo.ranegroup-8191.chatgpt.site/
- Shared team at https://iqmrs-assembly-demo.ranegroup-8191.chatgpt.site/?team=1
- For future work, attach this document and the current source archive if private GitHub access is unavailable. Exclude databases, mailbox files and secrets.
