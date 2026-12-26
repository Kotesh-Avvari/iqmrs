# IQMRS 2.4.0

IQMRS tracks first-pass rejects across configurable assembly lines. A Rust service detects abnormal inspection windows, routes the incident to the line owner and failure specialist, and escalates missed acknowledgements. Investigators can read, view or listen to a failure tree. Quality review turns the evidence and corrective action into a searchable lesson.

[Management walkthrough](docs/demo.md) · [Gmail setup](#send-with-gmail-or-google-workspace) · [PLC connection manual](docs/plc-setup.md) · [Pilot plan](docs/pilot.md) · [Original offline demo](docs/original-readme.md)

[Project handover](docs/HANDOVER.md) · [Sign in and recover access](docs/team.md#troubleshoot-sign-in) · [Online team accounts](docs/phase-1.md)

## What changed in 2.4

- **Personal access.** Use **Admin → People → Set up my administrator profile** once, or have IT nominate a verified Google identity as the first owner. Sign in with your own account for daily work.
- **Persistent Gmail.** On the full HTTPS service, a super admin can connect Google directly under **Admin → Gmail & demo**, change approved recipients and test or disconnect the sender. A connected server handles invitations, OTP, reset links and enabled incident routes after sign-out or restart. Follow the [IT and browser setup guide](docs/communication.md).
- **MQTTS.** After [broker setup](docs/mqtts.md), administrators can choose a TLS broker in Overview. The original local simulator remains available.

The shared Rust service is the browser-only path for staff who need all three upgrades. IT hosts it once. The separate ChatGPT team console keeps its existing identity and confirmed-send behavior. A private preview has a training inbox. Credentials and records stay with their own installation.

## Sign in or reset a password

Choose **Email and password** for your personal profile or the matching Google identity when configured. Choose **Administrator** or **Operator** for first access or emergency recovery with the host password. These two accounts have no personal email. For email sign-in, create a named profile under **Admin → People**, then sign out and **Accept invitation**. A pending profile must be activated before you request an email code or password reset.

**Forgot password?** sends a single-use link for an existing, active personal profile. Open it within 15 minutes, enter a new password twice and sign in again. **Email code** is a separate five-minute sign-in option. The private preview captures both in its own test inbox. The regular installed server needs an approved mail sender and a trusted HTTPS address for real reset links. See [the setup and troubleshooting guide](docs/team.md). The online team console uses your ChatGPT identity.

## Configure lines without redeploying

Open the [online team console](https://iqmrs-assembly-demo.ranegroup-8191.chatgpt.site/?team=1) as an owner or administrator and choose **Line setup**. On the installed service, choose **Admin → Line setup**. Add a line, select the layout and station count, assign checkpoints and measurement parameters, then set tolerances, critical rejection rates and a failure tree. Review the changes and enter a reason to publish. Existing cases retain their original evidence.

![The IQMRS line configuration editor](docs/workflow/line-setup.png)

Try the [four-reading demonstration](docs/configuration.md) to see exactly how one out-of-range reading triggers a case. For large measurement batches the installed service attempts CUDA and falls back to the CPU. The shared online service uses CPU processing.

[Configuration and upgrade guide](docs/configuration.md) · [Architecture and schema](docs/architecture.md) · [CUDA setup and checks](docs/cuda.md) · [QMS compliance checklist](docs/qms.md)

**Use synthetic data.** The prototype supports selected ISO 9001:2015 and IATF 16949:2016 controls. Production use requires plant validation, authorization and a records policy. There is no certification or electronic-signature claim. Back up the private `var/` folder before an upgrade.

## Four-line example dashboard

[Open the simulator](https://iqmrs-assembly-demo.ranegroup-8191.chatgpt.site/) · [Open the online team console](https://iqmrs-assembly-demo.ranegroup-8191.chatgpt.site/?team=1) · [Review the station map](docs/line-monitoring.md) · [Phase 1 guide](docs/phase-1.md)

SPR4.1, SPR8, FS1 and ESA4.0 each have a time-based rejection chart and a U-shaped operation layout. The example covers **45 stations, 18 monitored OPs and 19 parameter traces**. Select **SPR4.1 · OP7 · WS**, run a normal window, then trigger a spike. Click the red OP7 to investigate. Expand a line, switch between 12 and 24 windows or hover a reading to see inspection counts and timestamps.

![The dashboard highlights SPR4.1 OP7 and SPR8 OP6 with two simultaneous incidents](docs/workflow/ws.png)

The station assignments are provisional. SPR4.1 OP2 Bending, OP5 VS tilt and OP7 WS follow the sketch. The remaining examples and the 2% critical limit need plant review. All four plots use training data.

## Choose the right environment

| Goal | How to start | Who receives email |
| --- | --- | --- |
| Present a single case without installing software | [Management demo](docs/online-demo.md) → Admin → Connect Gmail | Only your connected mailbox, with confirmation |
| Invite teammates and work on shared cases online | [Team console](docs/phase-1.md) → Connect Gmail → People | The invited address and, for incident notifications, the active contact for that line and parameter or the manager. Each send needs a click. |
| Run automatic access and incident email | [Shared Rust service](docs/communication.md) → Admin → Gmail & demo | Approved individuals. Each enabled incident route also requires administrator confirmation before simulation. |
| Demonstrate automatic timed escalation | Installed service → Admin → Routing | Local storage or test inbox by default. Approved contacts when server Gmail is enabled. |

The public rehearsal and signed-in team console share a website. Team profiles and cases require authorization. The installed Rust server has its own records. A pending invitation in the private preview stays there. To invite the same colleague online, create a new invitation in **Team console → People**. Use training accounts and synthetic case data.

[Browser Gmail walkthrough](docs/online-demo.md) · [Installed accounts, OTP and provider setup](docs/team.md)

## Start the application

**Windows package** — Extract the entire IQMRS Windows ZIP into a private, writable folder. Double-click **Start IQMRS.cmd**. Keep the terminal open. If the browser does not launch, visit [http://127.0.0.1:3100](http://127.0.0.1:3100). The package includes the server and interface. It is unsigned. Follow your organization's software approval process. The source ZIP uses the build steps below.

**From source** — Use current stable Rust and Cargo with native build tools, Node.js 24 and npm. On Windows, install the Microsoft C++ Build Tools for the MSVC Rust toolchain. From the repository root, run the following.

```sh
npm ci
npm run build
cargo run --locked
```

1. Open [http://127.0.0.1:3100](http://127.0.0.1:3100). Launching the root `index.html` opens the earlier offline demo, which has no login or email server.
2. For first access, use your [nominated Google owner](docs/communication.md) if configured. Otherwise, by default the server generates separate random passwords in `var/admin.txt` and `var/operator.txt`. Open the appropriate file locally, select **Administrator** or **Operator**, and paste the password. The operator can investigate cases. Only an administrator can publish line changes, export revision history, edit routes, export raw emails, retry deliveries and approve lessons.
3. Select the checkpoint, then **Start PLC simulator**. After approximately eight seconds, choose **Email**. Wait ten seconds without acknowledging to watch the escalation. Continue with [the walkthrough](docs/demo.md).
4. **Sign out** ends the browser session. **Ctrl+C** stops the service. The SQLite database survives restarts. The next run groups signals into any open incident for that station. Close it first to demonstrate a new incident.

The normal installation saves MIME messages privately in `var/inbox` by default. For a private SMTP rehearsal, install `aiosmtpd==1.4.6` in a Python virtual environment, build the debug executable with `cargo build --locked`, then run `python demo.py` in place of `cargo run`. This starts a loopback SMTP inbox on port 18135 and refuses an installation containing Gmail credentials. The private full-server preview uses this mode. Its email sign-in codes also stay local. No example address routes to a staff mailbox.

## Send with Gmail or Google Workspace

**Recommended for a shared service.** Use the [2.4 configuration guide](docs/communication.md). IT provides the trusted HTTPS address, encryption key and Google web client. In **Admin → Gmail & demo**, authorize the dedicated mailbox and save approved recipients. Click **Test to sender** before inviting users. The administrator can update recipients without a restart. Once connected, continue at **Admin → Routing** in step 3 below. A managed connection takes effect immediately.

![Server Gmail configuration using synthetic training addresses](docs/workflow/gmail-setup.png)

### Existing host-file option and route setup

The original SMTP helper remains available for installations that have never saved a managed sender. A managed row, including a disconnected row, takes precedence over the file. For self-addressed email from your browser see [the online guide](docs/online-demo.md). Use a dedicated, authorized training account. Each route can send real email, including when a simulator triggers a case. Use test addresses first. The built-in examples carry a demo label.

1. Enable Google two-step verification. Create a [Google app password](https://support.google.com/accounts/answer/185833) for IQMRS. Some Workspace policies block app passwords. If the option is unavailable, consult your administrator. The background worker uses authenticated SMTP over TLS on `smtp.gmail.com:465`. The online demo uses an interactive Gmail connection.
2. Stop the regular server. With Python 3 installed, run `py setup_gmail.py` on Windows or `python3 setup_gmail.py` on Linux/macOS from the application folder. Enter the sender, the exact approved recipient addresses separated by commas and the 16-character app password at the hidden prompt. Never use your normal Google password. The helper writes `var/gmail.json` locally. Keep this folder outside shared, synced or publicly served directories.
3. If using the host file, restart the regular server. Sign in with administrator access, then select **Admin → Routing**. Pick a checkpoint, for example **LT-01** for SPR4.1 OP11 leakage or **TQ-02** for SPR8 OP6 torque. Each configured parameter has an independent route. New parameters start with external mail disabled.
4. Replace the example addresses with approved contacts. Enter the line owner under **To**, specialists under **Cc**, and a distinct escalation manager. Use commas for multiple addresses. Check **Send real notifications with Gmail**, save the route and confirm.
5. Choose **Send test**. This includes the manager. Check **Delivery log** and the recipient inboxes before running the simulator. **Accepted** means the configured mail provider accepted the message. It cannot confirm inbox placement. **Filed** means local storage only. For **Failed** or **Unconfirmed**, check Sent and the receiving mailbox before manually retrying to avoid duplicates.
6. Start the simulator at that checkpoint and confirm the email warning. The initial alert goes to the owner and specialists with the failure tree attached. The service adds the manager once if nobody acknowledges by the deadline. It sends updates for acknowledgement, a critical upgrade, a failed validation or return to investigation, and closure. The incident keeps its initial recipients for the thread. Route changes apply to new incidents. The service rechecks its approved addresses before each external submission.

For installed account invitations and password reset links, also set `IQMRS_PUBLIC_URL` to the approved HTTPS origin of this same server before startup. Review [invitation setup and fallback modes](docs/team.md).

With Gmail configured the critical deadline defaults to **600 seconds**. Warnings allow 50% longer. For a supervised timed exercise set `IQMRS_SECONDS` before starting the server, between 5 and 86400. For managed connections choose **Disconnect** and revoke the Google access. For file-only setups, stop the service, revoke the app password, remove the local Gmail settings and restart. Old Gmail jobs will fail closed. Close outstanding cases before changing the sender.

![Admin console showing separate recipients for an excessive leakage incident](docs/workflow/routing.png)

## Design and boundaries

- `src/` contains the Axum API, Argon2 login verification, eight-hour HTTP-only sessions, a Tokio clock, SQLite persistence and the Lettre mail worker. Each change stores the current application state and queued messages in one transaction. Interrupted submissions become unconfirmed. The UI polls once per second. Keep the service running for timed escalation.
- `web/` contains the React and TypeScript client, built with Vite. The failure tree uses `src/catalog.json`. Three English recordings explain the original reference checks. Bending, VS tilt and WS use browser speech synthesis where supported. **Guide** shows written instructions. The **Diagram** branches select hypotheses, which still require evidence.
- The simulator uses the shared `plc/scenario.json` sequence. It computes changes in cumulative counters, first 2/400 then 16/400. The initial critical rate is 2% and can be changed by parameter. A lower rate can trigger a warning above the station baseline plus three binomial standard deviations. Rates and trial criteria are illustrative. **Add sample** supports additional counts. **Import measurements** compares individual values with the configured tolerance. **CSV** exports recent history for filtered checks with the recorded revision, limits, tree and engine.
- The [read-only OPC UA reader](docs/plc-setup.md) remains separate. Real equipment does not feed or trigger external messages in the rehearsal. No operation controls a PLC, authorizes material release or substitutes for a plant control plan.
- This is a single-server prototype with named invitations, two bootstrap accounts, one active main simulation at a time and a local database. Use synthetic data. For multi-user deployment, review identity management, site-specific permissions, protected storage, audit retention and recovery procedures. The mailbox, account files, database and Google settings are sensitive. Never publish `var/` or serve the repository root. Use a private OS account and restrict Windows folder permissions. Prefer `IQMRS_ADMIN_PASSWORD` and `IQMRS_OPERATOR_PASSWORD` from your secret manager, at least 14 characters each. Restart after rotation.
- The regular service listens on loopback. `IQMRS_BIND` changes the address. Require HTTPS and set `IQMRS_SECURE=1` behind an approved TLS proxy. Keep external access disabled until site review.

## Verify the build

```sh
npm ci
npm run build
cargo build --locked
cargo test --locked
cargo clippy --locked -- -D warnings
python -m pip install -r tests/requirements.txt
python -m playwright install chromium
python tests/workflow.py
python tests/recovery.py
python tests/accounts.py
python tests/password_reset.py
python tests/personal_admin.py
python tests/google_server.py
python tests/configuration.py
node --test tests/hosted.test.mjs tests/team.test.mjs tests/engine.test.cjs
```

The [Google test](docs/communication.md) uses OpenSSL and temporary loopback endpoints for a signed Google identity and Gmail API. It never accesses a real mailbox. Follow [MQTTS checks](docs/mqtts.md) for the separate TLS broker fixture.

The browser test uses a fresh temporary database and a loopback SMTP inbox on ports 18131 and 18132. It checks actual recipient headers and attachments, failure handling, review, exports, roles and smaller screens. It never loads installed sender credentials. The [offline edition](docs/original-readme.md) has separate browser and counter tests.

The configuration test uses port 18161. It publishes a new line and grouped parameters, checks responsive layouts, verifies the guide and diagram, inspects 90,000 readings, tests blocked changes and database protections, and restarts the server to verify stored history. [CUDA hardware checks](docs/cuda.md) are separate.

The password reset test uses ports 18171 and 18172. It checks activation status, email delivery and refusal, link trust, single use, session and code invalidation, privacy and sign-in with the replacement password. A Rust unit test covers link expiry. The separate `tests/recovery.py` exercises service restarts and incident mail retries.

The account test uses temporary ports 18151 and 18152. It checks invitation expiry and reuse, an actual loopback OTP, revoked sessions, demo isolation, rework, the 8D print view and simulated Google OAuth and Gmail endpoints. Hosted tests use a mock connector and SQLite for the delivery claims. A passing test does not establish a live Gmail grant, SMS delivery or WhatsApp acceptance.

`npm run demo:build` builds the browser front end. The [Sites worker](hosted/worker.mjs) uses the Gmail connector, a D1 binding named `DB`, Sites identity headers and a server-only `IQMRS_OWNER` secret. Apply the numbered [SQL migrations](hosted) in order. The Worker serves embedded assets assembled by `hosted/package.mjs`. For a Sites checkout, run `node build-demo.mjs <checkout>/assets-build` then `node hosted/package.mjs <checkout>`. Only run the worker behind the trusted identity gateway. Static hosting alone cannot provide signed-in team access or invoke Gmail.
