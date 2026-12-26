# Accounts, access and optional services

For full browser access on an IT-hosted server follow the [2.4 Gmail and account setup](communication.md). For browser-only invitations, use the [Phase 1 team console](phase-1.md). Online profiles use ChatGPT identity and are stored separately. Account invitations work on the server that created them. For several people to use one installation they need access to that same server through an approved private network and HTTPS. A localhost installation serves only that computer. Giving someone an invitation does not give them access to the owner's private preview.

## Troubleshoot sign in

If you see **Administrator** in the sign-in menu, these instructions apply. Your browser can display a private preview, an installation on your own PC, or another server. Each has its own database and passwords. Check the address first.

| What you see | Next step |
| --- | --- |
| Administrator or Operator | Use the corresponding password on this host. These built-in accounts have no personal email or phone. The installer can rotate `IQMRS_ADMIN_PASSWORD` or `IQMRS_OPERATOR_PASSWORD` through a secret manager and restart. |
| Invited or expired | Use the latest invitation within 24 hours. If needed, choose **Admin → People → Resend**. Resending cancels the previous code. Sign out, click **Accept invitation**, enter the invited address and code, then choose a password of at least 12 characters. |
| Active personal account | Choose **Email and password** even when your role is Administrator. Enter the password you set at activation. A named account can also use configured sign-in providers. |
| Email code or reset is unavailable | Check **Admin → People → Sign-in services**. The standard installation in file-only mode has no sign-in sender. Use the private rehearsal or configure an approved server sender. |
| No email after requesting a code or link | Confirm the address was activated on this installation. In **Admin → People**, click **Refresh** and expand **Sign-in email history**. Check the newest result. Public sign-in screens intentionally give no indication of which accounts exist. |
| Google or Mobile OTP unavailable | Complete [provider setup](#optional-providers). Google requires the authorized site origin and matching verified Gmail or Workspace account. First verify the phone from a signed-in personal profile. |
| Too many requests | Wait at least one minute. Excessive requests across the installation can also pause sign-in. Use the latest code in the tab that requested it. |

### Try the private test inbox

For the owner of the Cloud preview, **host** means the private Cloud workspace. Open the project's `var/inbox` there. A downloaded copy of IQMRS has its own folder. In a local development checkout, use `npm ci`, `npm run build`, `cargo build --locked`, then install `aiosmtpd==1.4.6` in a virtual environment and run `python demo.py`. Open `http://127.0.0.1:3100`. The private test host accepts mail on loopback only. It refuses to start with `var/gmail.json` present.

1. Use a synthetic personal profile you control. Create and activate it first. In the rehearsal, copy the **Single-use invitation** from the administrator screen before you sign out.
2. Sign out of the personal profile. Choose **Email code → Request code**. Open the latest `*-sign-in-*.eml` in the host's `var/inbox` privately, check its recipient, then enter the six digits within five minutes. Keep the request tab open. Use **Resend code** after 60 seconds if needed.
3. For recovery choose **Forgot password? → Email reset link**. Open the latest `*-reset-*.eml` in that folder. For the supplied demo relay you can read the entire link as plain text. Open it in a browser that can access the same server. The emailed link alone can start the password change. The previous password stays valid until you save the new one.
4. Enter the new password twice. Choose **Save new password**, then use **Email and password**. Each link works once for 15 minutes. A later request for the account supersedes its previous link when processed. A successful change ends existing sessions and invalidates pending challenges. After a restart, request a fresh link.

Only the host owner should access training messages. Keep the entire `var/` folder private, including backups. Never expose this folder through the web application. Use a mail reader if your SMTP service encodes or wraps links. Never share live codes or links with support.

![Request a password reset from an existing account](workflow/forgot-password.png)
![Choose a new password from the emailed link](workflow/reset-password.png)

### Enable real email for personal profiles

1. Use an IT-approved shared installation with a stable HTTPS origin and access for all invited recipients. Have IT terminate TLS and set `IQMRS_SECURE=1`. Use the [server Gmail setup](../README.md#send-with-gmail-or-google-workspace) with a dedicated sender and each exact recipient approved. A browser Gmail grant for a demo cannot run this service.
2. Set `IQMRS_PUBLIC_URL` on the service to its own HTTPS origin, such as `https://quality.example.org`. The example address is a placeholder. Paths, credentials, localhost, query strings, fragments and private preview domains are unsuitable. Run the regular service from the same installation folder. Restart after changing settings. Email codes need the sender and approved recipient. Invitations and resets need the trusted address too.
3. Confirm **Admin → People → Sign-in services** shows Gmail and a configured HTTPS link. Test one authorized personal address. Check **Sign-in email history** after a refresh. For an unapproved address, ask a super admin to update approved recipients under Gmail & demo. Legacy file edits need a restart. For a failed submission, check SMTP access, Workspace policy and sender credentials. For Gmail acceptance, check inbox, spam and corporate quarantine. Sign-in delivery attempts are separate from the incident **Delivery log**.
4. If policy blocks app passwords, ask IT to review an approved mail integration. The 2.4 server supports Google OAuth directly under Gmail & demo. Do not disable organizational security controls. For a browser-only team with ChatGPT identity and individually confirmed sends, use [Phase 1](phase-1.md).

## Choose an installed invitation mode

- **Real Gmail** requires the [approved server sender and recipient list](../README.md#send-with-gmail-or-google-workspace) and `IQMRS_PUBLIC_URL` set to the shared HTTPS origin of this installation, for example `https://quality.example.org`. Keep paths, query strings and credentials out of the origin. Restart after setting it. A missing origin or unapproved recipient leaves a pending profile with a reason. Correct the configuration, then use **Resend**.
- **Local SMTP** captures invitation mail in a private inbox. The screen shows the code for manual transfer. Nobody receives an external message from the supplied demo server.
- **Local file mode** creates a manual invitation code. Share it only over an approved private channel. The server stores the code as a hash. Disabling an unactivated account invalidates its link. Enable and resend for a new one.

## Create an administrator or operator

1. Use a personal super admin, the nominated Google owner or sign in as **Administrator** using the initial password in `var/admin.txt` on the machine running the server, unless configured by the installer. The built-in Administrator has Super admin access. Personal accounts use **Email and password**.
2. Open **Admin → People**. Enter the name, email and access level. With server Gmail configured, select **Create & email invitation**. In local mode select **Create invitation**. The result beside the profile shows the delivery status. **Resend** replaces the previous code. A new profile remains pending until activation.
3. Have the user open the single-use email link within 24 hours or choose **Accept invitation** on the same installation, enter their invited address and code, and create their own password of at least 12 characters. Close the invitation screen before sharing the display.
4. In **My profile** the named user can verify a mobile number if SMS is configured. Built-in accounts have no personal number. To create your own personal administrator account, use your email in step 2.
5. Use **Disable** to revoke an account and its existing sessions. **Enable** restores access. The original password remains in use. Invitation issuance and disable/enable actions are logged in SQLite.

| Role | Permissions |
| --- | --- |
| Operator | View checkpoints, investigate and record trial results. No approval, routing or user administration. |
| Administrator | Operator capabilities plus approval, delivery controls, demo mode and operator invitations. |
| Super admin | Administrator capabilities plus managing other named administrators, super admins and the server sender. |

The prototype shares case access across the installation. Do not use production records. Before a plant rollout, arrange IT review of scoped access, user lifecycle, authentication recovery, backups, personal data retention, monitoring and rate limits. Never put credentials, phone numbers, invitation codes or tokens in Git, slides, shared screenshots or chat.

## Optional providers

Provide secrets through the server's environment or a protected secret manager before startup. Restart the service after changing settings. Check **Admin → People** for configured providers. A configured provider still needs a live test. SMS and WhatsApp can generate charges.

| Feature | Configuration | Verification |
| --- | --- | --- |
| Email code | Use the [full server Gmail instructions](../README.md#send-with-gmail-or-google-workspace). Approve each activated recipient address. | Choose **Email code**, request it and enter the six digits. The test relay in `demo.py` files messages locally only. |
| Forgot password | Same server sender plus `IQMRS_PUBLIC_URL` on real installations. | Use **Forgot password?** with an activated personal profile. Check the button and delivery separately. |
| Google sign-in | Set `IQMRS_GOOGLE_CLIENT_ID` to a Google Web application client ID authorized for this origin. | Activate the invitation first unless IT nominated this address as the first owner. Use the matching verified Gmail or Workspace account. Server checks the token signature, audience, issuer and expiry. This permission is separate from sending email. |
| Mobile OTP | Set `IQMRS_TWILIO_SID`, `IQMRS_TWILIO_TOKEN` and `IQMRS_VERIFY_SID` for an approved Twilio Verify service. Check destination and local registration requirements. | In **My profile** enter the number with country code, for example the `+91` prefix, request a verification code and verify it. Sign out, select **Mobile OTP** and request a fresh code. |
| SMS incidents | Add `IQMRS_SMS_FROM` for an approved sender. | A verified user selects their checkpoint and **SMS** in **My profile**. Only a real Gmail route that includes this user's approved email can trigger a mobile notification. |
| WhatsApp incidents | Add `IQMRS_WA_FROM` in international format without the WhatsApp prefix, and `IQMRS_WA_TEMPLATE` for an approved Twilio Content SID with template variable 1 for the event subject. | Obtain messaging consent before selecting **WhatsApp** in the profile. The same routing and verification requirements apply. |
| Optional local AI | Set `IQMRS_OLLAMA_MODEL` to an already installed, site-approved model served locally by Ollama on port 11434. | In the investigation failure tree choose **Local AI**, enter an observation and request a branch suggestion. The model may only recommend one of the reviewed branches or an inconclusive result. Evidence and quality sign-off remain mandatory. |

One-time codes expire after five minutes and allow five attempts. Allow 60 seconds between requests to the same destination. The prototype has an installation-wide authentication throttle. Session cookies expire after eight hours. A server restart clears challenges and sessions. Mobile submission results are recorded in `mobile_log`. These are best-effort notifications. Use the provider's delivery records to verify receipt. Automatic contact delivery is disabled in the self-addressed online rehearsal. No real contacts are bundled.

## Quality tools

The dashboard plots the sample reject proportion. The full server flags a warning above the three-sigma binomial limit and a critical alert at the configured percentage, initially 2%. Named administrators can publish [line changes and limits](configuration.md) and export the revision history. Operators cannot publish settings or access that export. These thresholds and sample acceptance criteria are illustrative and require Quality approval before use. The full server stores incident history, hold records, failed trials, evidence, actions and approved lessons. The bell opens the in-app incident feed, with read status on this browser.

Open **Quality tools & 8D** inside a case. The report uses the current case, flags drafts and includes failed trials. The 5 Whys, six-category fishbone, CAPA, error-proofing and PFMEA fields are working notes stored in this tab. Print the report to retain them. These worksheets do not implement a plant-wide CAPA register or an approved PFMEA scoring system. The next deployment phase should confirm responsibility, due-date reviews and PFMEA rules with the plant before automating those decisions.
