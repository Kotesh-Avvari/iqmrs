# IQMRS 2.4 • Sign-in and Gmail setup

**For a management demonstration, start with one approved training mailbox.** Everyone can use a browser once IT hosts the full Rust service at a shared HTTPS address. Only the host needs the application. The separate ChatGPT team site still uses ChatGPT identity and confirmed Gmail sends. The private test preview captures messages locally.

## 1. Get a personal administrator account

- **If Google sign-in has been provisioned**, use the verified Google account nominated by IT as the first owner. IQMRS creates the first personal super admin when the email matches and no personal super admin exists. This cannot activate, promote or restore an existing account. Remove the nomination after enrollment. New colleagues must accept their invitations.
- **If you have an existing installation**, sign in once with its built-in Administrator. Open **Admin → People → Set up my administrator profile**. Enter your own name and email and check that the access level is **Super admin**. Create the invitation. In local mode click **Activate my profile** and choose a password of at least 12 characters. In Gmail mode open the private invitation link. For an existing profile, use the latest invitation or sign in if active.
- Sign out and sign in again. **Email and password** works for every personal role. After a personal login this browser remembers that choice without saving your email or password. An active profile can also use a matching verified Google account when enabled. The built-in options remain available for emergencies. An authorized host administrator can rotate the two built-in passwords using the server environment and a restart.

## 2. One-time setup for IT

1. Back up the stopped service's private `var/` folder and retain the previous build. Use the normal Rust service, the matching `dist/` and a persistent working directory. Serve it through a trusted HTTPS reverse proxy at one stable address accessible to the intended users. Keep the backend on loopback and expose only the proxy. Never publish the repository or `var/`. Use a dedicated private OS account.
2. In [Google Cloud](https://console.cloud.google.com/), choose a project, enable **Gmail API**, and configure Google Auth Platform branding, audience and test users as required. For Workspace, have the administrator approve the app and its scopes. Select **Clients → Create client → Web application**. Under **Authorized JavaScript origins** enter your actual origin, for example `https://quality.example.org`. Under **Authorized redirect URIs** enter `https://quality.example.org/gmail/callback`, replacing the example domain. Match scheme, host, port and path exactly. Exclude callback query strings and request bodies from proxy logs.
3. For Google authorization request `openid`, `email` and `https://www.googleapis.com/auth/gmail.send`. See [Google's server authorization guide](https://developers.google.com/identity/protocols/oauth2/web-server). The sender needs a mailbox and consent. Google can require verification before broader use. External projects in Testing may lose refresh access after seven days. Review [token expiry](https://developers.google.com/identity/protocols/oauth2#expiration).
4. Inject the following environment settings privately before startup. Keep secrets out of chat, source, slides, browser storage and public logs. Do not reuse the Google client secret as the encryption key.

| Setting | Value |
| --- | --- |
| `IQMRS_PUBLIC_URL` | The shared HTTPS origin without a path, credentials, query or fragment. Use the same address in the browser. |
| `IQMRS_SECURE` | `1` enables Secure session cookies. |
| `IQMRS_MAIL_KEY` | Generate once with `python -c "import secrets; print(secrets.token_urlsafe(32))"` in a private terminal. Save the resulting 32 random bytes encoded as unpadded URL-safe Base64 in a secret manager. Restore the same value after every restart. Back it up separately from the database. |
| `IQMRS_GOOGLE_CLIENT_ID` | Web client ID for Google sign-in and Gmail authorization. |
| `IQMRS_GOOGLE_CLIENT_SECRET` | Server-side OAuth client secret. Needed for renewable Gmail authorization. |
| `IQMRS_OWNER_EMAIL` | Optional exact verified Gmail or Workspace address of the first super admin. Remove it once enrollment succeeds. |
| `IQMRS_ADMIN_PASSWORD` and `IQMRS_OPERATOR_PASSWORD` | Optional, distinct emergency secrets of at least 14 characters. When set, IQMRS does not need the corresponding password files. Keep them available through an authorized recovery process. |
| `IQMRS_SECONDS` | Optional escalation deadline for a supervised exercise. Use `10` for ten seconds. Default is 600 seconds with Gmail, 10 otherwise. Warnings allow 50% longer. |

5. Start the service and check **Admin → Gmail & demo → Server Gmail connection**. If setup details appear, resolve them on the server. Leave `IQMRS_LOCAL_SMTP_PORT` unset for a real sender. The private Cloud preview and loopback links are deliberately excluded from real password recovery. Running the Windows launcher alone starts a local installation.
6. For shared use, provision individual accounts, rate limiting at the proxy, access restrictions and log retention. The application has global throttles. Pending sign-in codes, OAuth authorizations and sessions clear on restart. The connected sender and personal accounts survive.

## 3. Connect Gmail in Admin

Only a **super admin** can change a server sender or its recipient list. Google sign-in authorizes identity separately from permission to send messages.

![Gmail configuration in a test tenant with fictitious addresses](workflow/gmail-setup.png)

1. Select **Admin → Gmail & demo → Server Gmail connection** at the shared HTTPS address. The management rehearsal below it uses a separate connection.
2. Select **Sign in with Google**. Enter the exact primary sender address. Add approved email addresses on separate lines, including your own account. Choose **Include sender** to enable a test to that mailbox. Up to 200 individual addresses are accepted.
3. Click **Authorize Gmail**. Review the confirmation. Choose the matching Google account, grant access and return in the same browser within ten minutes. Click **Return to Gmail settings**. A cancelled or failed authorization leaves the prior configuration intact.
4. If Google OAuth is unavailable and IT permits it, choose **Google app password · SMTP**. Enable two-step verification, generate a dedicated [Google app password](https://myaccount.google.com/apppasswords) and use **Verify and connect**. Enter only the generated app password over the approved HTTPS connection. IQMRS checks authenticated SMTP over TLS on port 465. Never use the normal Google password.
5. With the mailbox owner's permission, choose **Test to sender** and confirm. Check Gmail Sent, Inbox, Spam and corporate quarantine. A provider acceptance confirms submission only. Use **Recent sender changes** to review changes and tests.
6. For new recipients use **Save approved recipients**. Changes apply immediately. Approve the person before inviting them. An address alone does not grant a role. Removing a recipient stops future mail to that destination but does not disable the account. **People → Disable** revokes access.
7. The encrypted configuration takes precedence over `var/gmail.json`, including after disconnect. Retire any superseded plaintext credential securely. **Disconnect** clears the application's saved connection. Revoke the authorization or app password in Google as well. Check outstanding submissions and open cases before switching senders. An in-flight message can finish. Use **Reconnect or replace** after a provider revocation. A lost encryption key locks the saved sender. Restore the original key and configuration before restarting.

## 4. Prove the complete workflow

| Action | Expected evidence |
| --- | --- |
| Invite a consenting training user in **Admin → People** | **Create & email invitation** creates the profile and submits an activation email immediately. Pending describes the account. Check the separate delivery result. Use **Resend** after correcting a failure. The newest link works once for 24 hours. |
| Activate and sign out | **Email code → Request code** sends a six-digit code for an active personal account. Use it in the requesting tab within five minutes. Wait 60 seconds before requesting another. |
| Choose **Forgot password?** | Eligible active personal accounts receive a single-use link valid for 15 minutes. Unknown, pending and disabled profiles get the same public acknowledgement. A completed reset revokes prior sessions and codes. |
| Verify automatic incident mail | Under **Routing**, choose an operation. Use a separate owner and manager address, optionally add specialists, enable Gmail and confirm. Start the simulator and confirm real delivery. Leave the case unacknowledged until the deadline. Inspect the initial failure-tree attachment, escalation and delivery log. Stop the exercise by acknowledging the case and continue to validation and closure. |
| Verify restart | Restart the service with the same database, encryption key, client and HTTPS settings. Sign in again and repeat the authorized test. |

**If a message is missing**, check **People → Refresh → Sign-in email history** for login and reset attempts, the profile row for invitations and **Delivery log** for incident notifications. Resolve the recipient approval, email spelling, provider policy, trusted origin or expired authorization. Check Sent before retrying. Unknown accounts do not produce mail. The service does not automatically replay old invitations or login codes.

## 5. Repeat the developer checks

After the [normal build](../README.md#verify-the-build), run `python tests/personal_admin.py` and `python tests/google_server.py`. The second test requires OpenSSL, Node, Rust and Chromium. It builds a separate temporary binary pointing to loopback identity, token and Gmail fixtures. The normal binary has fixed Google endpoints. The test exercises signed identity, a browser callback, authorization renewal, a test message, actual MIME content, invite activation, OTP, reset, role denial, restart, alert, escalation, grant refusal and disconnect. No external email is sent.

For a production decision, qualify receipt, recovery, consent policy, data handling, backups, independent approvals, delivery limits and availability separately. This remains a training prototype.
