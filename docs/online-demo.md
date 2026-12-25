# Demonstrate a real alert from the browser

[Open the IQMRS management demo](https://iqmrs-assembly-demo.ranegroup-8191.chatgpt.site). The rehearsal is publicly accessible with simulated data. Sign in with ChatGPT for Gmail. For shared cases and colleague invitations, follow the [team console guide](phase-1.md).

The public rehearsal keeps the original four lines. To demonstrate a changed layout or new tolerance, use [Team console → Line setup](configuration.md) with administrator access.

## Before the meeting

1. Open **Admin → Connect Gmail**. Allow access if prompted. If the account is missing, open ChatGPT **Settings → Apps → Gmail**, connect the authorized account, return to IQMRS and try again. If prompted to authorize, complete the redirect and press **Connect Gmail** again. Company policy can restrict sending.
2. Check the displayed address before continuing. **Send test to myself** requests a real message with the subject prefix `[IQMRS DEMO]`. This exercise sends to the connected Gmail account only. No app password, downloaded program or Google Cloud project is needed for this site.
3. Read the **Delivery log**. **Accepted** includes the Gmail message ID. Open Gmail and search `in:anywhere "IQMRS DEMO"`. Check Sent as well as Inbox. Inbox placement and phone notifications depend on Gmail.
4. If a send is **Unconfirmed**, check Sent before trying again. An interrupted request can still have reached Google. A missing provider permission or an unavailable connector cannot be fixed by a simulated alert. The simulator and investigation still work offline from Gmail.

## During the meeting

![Simulator after a leak-test spike in the built-in management rehearsal](workflow/rehearsal.png)

1. Select **Open simulator**. Choose SPR4.1 · OP11 · Leak test. Choose **Run normal window**. Two rejects out of 400 give a 0.50% rate. No alert is sent.
2. Select **Send one real alert to** your address and click **Trigger spike & email me**. Sixteen rejects out of 400 give 4.00%, twice the training critical limit. Show the alert, Gmail ID and the written failure tree in the message. If you triggered a spike without arming delivery, use **Email alert to myself**.
3. Leave the incident unacknowledged for ten seconds. The manager role is added to the demo timeline. Click **Email escalation to myself** to demonstrate the follow-up. No manager or colleague receives it. The online site requires a separate click for each write.
4. Click **Open incident → Acknowledge → Use example → Start investigation**. Play **Listen**, read the **Guide** or select **Diagram**. Choose **Pass → Use example → Confirm cause**. The sample evidence links a worn guide to seal damage.
5. Select **Review validation plan → Use failed trial → Evaluate results**. The case reopens. Confirm the evidence again, select **Alternative action** and review the new checks. Choose **Use example → Evaluate results**. Both training samples must pass.
6. At **Quality review**, choose **Use example**, check approval and select **Approve & close**. **Quality tools & 8D → Print / PDF** gives a report. Open **Email thread** for the optional closure email. **Lessons** shows what was approved.
7. **Reset demo** clears the case and visible delivery log. It leaves accepted emails in Gmail and preserves this tab's lesson list until reload. Switching checkpoints starts a fresh case. **Disconnect demo** clears the active sender in this tab. Revoke the integration separately in ChatGPT Settings if needed.

The self-addressed rehearsal uses Gmail profile lookup and sending. The app does not read email messages. It stores a visitor ID, request ID and timestamp to avoid duplicate sends. The separate team console stores shared profiles, routes, cases and delivery receipts. It uses explicit confirmation for invitations and routed messages. Browser email includes the tree inline. The installed service attaches a file.

## Which version to use

| Goal | Entry point | Delivery |
| --- | --- | --- |
| Show real mail without a download | Management simulator | Signed-in visitor’s Gmail, one explicit send per event |
| Invite colleagues and investigate together online | [Team console](phase-1.md) | Confirmed invitations, alerts, overdue and closure messages |
| Manage named accounts and rehearse a team workflow | Full IQMRS server, Admin → People | Local inbox until an approved server sender is configured |
| Send unattended alerts to the responsible team | Full server, Admin → Routing | Gmail SMTP to approved addresses, with an optional mobile channel for opted-in recipients |
| Use your own OAuth project without Sites | Full server, Admin → Gmail & demo → Run management demo here → Admin | Browser-based Google consent and self-addressed demo sends only |

For the last option, enable Gmail API in Google Cloud, configure the consent screen and authorized test users and create a **Web application** OAuth client. Add the exact JavaScript origin shown on screen. Use HTTPS or localhost. Enter only the public client ID. The Google access token stays in memory. The browser retains the public client ID. A refresh or expired token requires reconnecting.

See [team accounts and provider setup](team.md) for deployment details.
