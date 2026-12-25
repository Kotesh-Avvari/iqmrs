# Phase 1 · Team access and email

Use the [online team console](https://iqmrs-assembly-demo.ranegroup-8191.chatgpt.site/?team=1) to invite a colleague without installing software. Use the [management demo](https://iqmrs-assembly-demo.ranegroup-8191.chatgpt.site/) for a rehearsal that sends only to your connected mailbox. The installed Rust app has its own profiles, routes and delivery service.

## Invite the first person online

1. Open **Team console** and sign in with ChatGPT using the account that owns the site. The header shows your identity and role. The owner can invite administrators and operators. Other administrators can manage operators. Operators work on investigations. Only administrators and the owner can approve closure, manage routes and send notifications.
2. Select **Connect Gmail**. If prompted, authorize the integration, return and click **Connect Gmail** again. Check the displayed sender before proceeding. If unavailable, review ChatGPT **Settings → Apps → Gmail** and workspace permissions. The site never asks for an app password.
3. Select **People**. Enter the name, the address the teammate uses for ChatGPT, and the access level. Choose **Create & email invitation** and check the recipient in the confirmation. Use a consenting test account for the first exercise.
4. Check both **People** and **Delivery log**. A pending profile means activation is outstanding. A Gmail acceptance includes a provider message ID. The receiving inbox, spam rules and corporate quarantine determine final receipt. If the sender could not be verified before profile creation, reconnect and check People before retrying.
5. The invited person opens the link, signs in with ChatGPT under the invited address in the same tab, and selects **Accept invitation**. The link expires in 24 hours and works once. **Resend** issues a replacement and cancels the prior link. **Disable** removes team access and invalidates a pending link. Re-enable and resend if the person never activated.
6. Select **Refresh** to see the active member. The public simulator remains available independently. Invitations made in the owner's private preview or on another server do not transfer here.

## Configure the online line map

Choose **Line setup** as an owner or administrator. Follow the [configuration exercise](configuration.md) to publish a new checkpoint, check its diagram and guide and inspect a batch of training readings. Confirm **Routing** for that parameter before sending an alert. A newly added parameter has no assigned team contact. The shared view runs on the CPU. Changes stay within this team. Use **Refresh** to pick up a teammate's changes.

## Route a shared training incident

1. In **Routing**, choose **SPR4.1 · OP7 · WS**. Select the responsible line and failure contact and an escalation manager. Save the route. For a management exercise the same approved account can cover both roles.
2. In **Cases**, select that checkpoint and **Simulate spike**. A shared case opens. A second spike for the same open parameter is blocked. Confirm the address on **Send alert**. The training message for the recorded revision contains the failure tree and a link to the case.
3. Leave the case unacknowledged for ten seconds. The escalation action becomes available. Confirm **Send escalation** for the manager. In the browser, each Gmail write needs its own deliberate action. No background process sends on the visitor's behalf.
4. An authorized teammate can refresh, open the case, acknowledge it, record the hold, investigate, propose an action and enter validation results. A second writer with an old version must refresh. An administrator reviews the lesson, returns the case for more evidence or approves closure. Send the optional closure notice from the closed incident.
5. Check the case email view or **Delivery log**. The online route is checked at send time. A disabled recipient cannot receive a new routed notification. Logs show the latest 100 attempts. The team view loads up to 200 profiles and up to 306 cases with open cases first. Use only training data. All active team members can see shared cases. Additional 8D worksheet notes stay in the browser tab.

## If a message is missing

| Observation | Next check |
| --- | --- |
| The screen says **Test inbox only** or **Manual code only** | You are on the installed service or private preview. For a real online invite use **Team console → People**. |
| Pending profile and **Unconfirmed** | Check the connected sender's Sent folder and the address first. An interrupted request can still have reached Google. Resending invalidates the previous invitation. |
| **Gmail consent required** or **Blocked** | Reconnect using the correct account and verify that your organization permits sending. Use Resend only after checking existing attempts. |
| Accepted with a message ID | Check the exact recipient and receiving mail filters, including quarantine. This status confirms provider acceptance. |
| The recipient sees a different account or an expired link | Sign in with the invited ChatGPT email. Open the most recent email in the same browser. Request a replacement if needed. |

## Deployment and verification

The hosted worker uses Sites identity, the Gmail connector and a D1 database. The owner email is supplied through the server secret `IQMRS_OWNER`. Keep it out of source. SQL migrations are in [hosted](../hosted). Pending activation stores a digest of a random token. The URL fragment passes the token to the recipient's browser. The API checks membership, role, exact address, expiry and one-time use. Duplicate request IDs prevent automatic replay. Gmail acceptance requires a returned message ID.

Test with two authorized training accounts before inviting a department. Confirm invitation receipt, wrong-account rejection, one-time activation, access removal, alert contents, timed escalation, failed validation, final closure and email receipts. Automated tests use a mock hosted connector and a real local SMTP test inbox. Production Gmail consent and employee delivery must be verified in the target workspace.

For unattended alerts with a line owner, specialist and manager, use [the installed service](../README.md#send-with-gmail-or-google-workspace). For mobile verification and local passwords, see [team accounts](team.md). For plant integration, start with [the pilot plan](pilot.md).
