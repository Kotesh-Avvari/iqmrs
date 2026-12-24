# IQMRS 2.1

IQMRS tracks first-pass rejects across four assembly lines. A Rust service detects abnormal inspection windows, routes the incident to the line owner and failure specialist, and escalates missed acknowledgements. Investigators can read, view or listen to a failure tree. Quality review turns the evidence and corrective action into a searchable lesson.

[Management walkthrough](docs/demo.md) · [Gmail setup](#send-with-gmail-or-google-workspace) · [PLC connection manual](docs/plc-setup.md) · [Pilot plan](docs/pilot.md) · [Original offline demo](docs/original-readme.md)

![The PLC simulator detects a 4 percent leak-test rejection rate](docs/workflow/spike.png)

## Browser-only Gmail rehearsal

[Open the private management demo](https://iqmrs-assembly-demo.ranegroup-8191.chatgpt.site) with the owning ChatGPT account. Open **Admin → Connect Gmail**, verify the mailbox and choose **Send test to myself**. In **Simulator**, tick **Send one real alert** and select **Trigger spike & email me**. Wait ten seconds, then select **Email escalation to myself**. Look for the Gmail message ID and verify the message in Sent. The private demo sends only to your own connected mailbox. No download or app password is needed for this flow.

[Step-by-step Gmail and PLC demonstration](docs/online-demo.md) · [Create users, set up OTP and enable optional services](docs/team.md)

The full app also has **Admin → Gmail & demo**. It links to the private site and offers a separate on-server rehearsal with your own Google web client. Use **Admin → People** for invitations. The regular simulator and the team's background delivery queue are separate from the management rehearsal.

## Start the application

**Windows package** — Extract the entire IQMRS Windows ZIP into a private, writable folder. Double-click **Start IQMRS.cmd**. Keep the terminal open. If the browser does not launch, visit [http://127.0.0.1:3100](http://127.0.0.1:3100). The package includes the server and interface. It is unsigned. Follow your organization's software approval process. The source ZIP uses the build steps below.

**From source** — Use current stable Rust and Cargo with native build tools, Node.js 24 and npm. On Windows, install the Microsoft C++ Build Tools for the MSVC Rust toolchain. From the repository root, run the following.

```sh
npm ci
npm run build
cargo run --locked
```

1. Open [http://127.0.0.1:3100](http://127.0.0.1:3100). Launching the root `index.html` opens the earlier offline demo, which has no login or email server.
2. On first start the server generates separate random passwords in `var/admin.txt` and `var/operator.txt`. Open the appropriate file locally, select **Administrator** or **Operator**, and paste the password. The operator can investigate cases. Only an administrator can edit routes, export raw emails, retry deliveries and approve lessons.
3. Select the checkpoint, then **Start PLC simulator**. After approximately eight seconds, choose **Email**. Wait ten seconds without acknowledging to watch the escalation. Continue with [the walkthrough](docs/demo.md).
4. **Sign out** ends the browser session. **Ctrl+C** stops the service. The SQLite database survives restarts. The next run groups signals into any open incident for that station. Close it first to demonstrate a new incident.

The normal installation saves MIME messages privately in `var/inbox` by default. For a private SMTP rehearsal, install `aiosmtpd==1.4.6` in a Python virtual environment, build the debug executable with `cargo build --locked`, then run `python demo.py` in place of `cargo run`. This starts a loopback SMTP inbox on port 18135 and refuses an installation containing Gmail credentials. The private full-server preview uses this mode. Its email sign-in codes also stay local. No example address routes to a staff mailbox.

## Send with Gmail or Google Workspace

These steps cover unattended team delivery on the installed server. For self-addressed email from your browser see [the online guide](docs/online-demo.md). Use a dedicated, authorized training account. Each route can send real email, including when a simulator triggers a case. Use test addresses first. The built-in examples carry a demo label.

1. Enable Google two-step verification. Create a [Google app password](https://support.google.com/accounts/answer/185833) for IQMRS. Some Workspace policies block app passwords. If the option is unavailable, consult your administrator. The background worker uses authenticated SMTP over TLS on `smtp.gmail.com:465`. The private demo uses an interactive Gmail connection.
2. Stop the regular server. With Python 3 installed, run `py setup_gmail.py` on Windows or `python3 setup_gmail.py` on Linux/macOS from the application folder. Enter the sender, the exact approved recipient addresses separated by commas and the 16-character app password at the hidden prompt. Never use your normal Google password. The helper writes `var/gmail.json` locally. Keep this folder outside shared, synced or publicly served directories.
3. Restart the regular server. Sign in as **Administrator**, then select **Admin → Routing**. Pick a checkpoint, for example **LT-01** for a Line 01 leak or **TQ-02** for Line 02 torque. Each of the twelve combinations has an independent route.
4. Replace the example addresses with approved contacts. Enter the line owner under **To**, specialists under **Cc**, and a distinct escalation manager. Use commas for multiple addresses. Check **Send real notifications with Gmail**, save the route and confirm.
5. Choose **Send test**. This includes the manager. Check **Delivery log** and the recipient inboxes before running the simulator. **Accepted** means the indicated SMTP server accepted the message. It cannot confirm inbox placement. **Filed** means local storage only. For **Failed** or **Unconfirmed**, check Sent and the receiving mailbox before manually retrying to avoid duplicates.
6. Start the simulator at that checkpoint and confirm the email warning. The initial alert goes to the owner and specialists with the failure tree attached. The service adds the manager once if nobody acknowledges by the deadline. It sends updates for acknowledgement, a critical upgrade, a failed validation or return to investigation, and closure. The incident keeps its initial recipients for the thread. Route changes apply to new incidents. The service rechecks its approved addresses before each external submission.

With Gmail configured the critical deadline defaults to **600 seconds**. Warnings allow 50% longer. For a supervised timed exercise set `IQMRS_SECONDS` before starting the server, between 5 and 86400. To stop external delivery, shut down the service, revoke the Google app password, remove the local Gmail settings and restart. Old Gmail jobs will fail closed. Close outstanding cases before changing the sender.

![Admin console showing separate recipients for an excessive leakage incident](docs/workflow/routing.png)

## Design and boundaries

- `src/` contains the Axum API, Argon2 login verification, eight-hour HTTP-only sessions, a Tokio clock, SQLite persistence and the Lettre mail worker. Each change stores the current application state and queued messages in one transaction. Interrupted submissions become unconfirmed. The UI polls once per second. Keep the service running for timed escalation.
- `web/` contains the React and TypeScript client, built with Vite. The failure tree uses `src/catalog.json`. Three English recordings explain the reference checks. **Guide** shows written instructions. The **Diagram** branches select hypotheses, which still require evidence.
- The simulator uses the shared `plc/scenario.json` sequence. It computes changes in cumulative counters, first 2/400 then 16/400. Critical starts at 2%. A lower rate can trigger a warning above the station baseline plus three binomial standard deviations. Rates and trial criteria are illustrative. **Add sample** supports additional counts. **CSV** exports history for filtered checkpoints.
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
node --test tests/hosted.test.mjs tests/engine.test.cjs
```

The browser test uses a fresh temporary database and a loopback SMTP inbox on ports 18131 and 18132. It checks actual recipient headers and attachments, failure handling, review, exports, roles and smaller screens. It never loads installed sender credentials. The [offline edition](docs/original-readme.md) has separate browser and counter tests.

The account test uses temporary ports 18151 and 18152. It checks invitation expiry and reuse, an actual loopback OTP, revoked sessions, demo isolation, rework, the 8D print view and simulated Google OAuth and Gmail endpoints. Hosted tests use a mock connector and SQLite for the delivery claims. A passing test does not establish a live Gmail grant, SMS delivery or WhatsApp acceptance.

`npm run demo:build` builds the separate demo front end. Hosted writes require the private Sites Worker in `hosted/worker.mjs` with the Gmail connector permitted for writes and D1 bound as `DB`. Apply `hosted/0000_claims.sql` through the site's migration mechanism. The Worker serves embedded assets assembled by `hosted/package.mjs`. Static files alone cannot invoke Gmail. The deployment uses site-specific identity and connector permissions. Keep the deployed audience private.

## License

[MIT](LICENSE). See [Inter](app/assets/inter-license.txt) and [Lucide](app/assets/lucide-license.txt). The training photo and narration are generated examples.
