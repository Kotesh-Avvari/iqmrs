# Three-minute management walkthrough

For a screen-share with real email to **your own Gmail**, follow the [browser-only demo](online-demo.md). The steps below show the full server's automated team workflow.

Sign in as Administrator in IQMRS 2.3. Use a private rehearsal installation with **Local SMTP** or **Local file**. Choose an idle LT-01 with the original training limits. For an optional opening exercise, use the [line configuration demo](configuration.md) on a separate parameter. Earlier cases stay in the database, so your new case number may differ.

For the sketch-based walkthrough, follow [SPR4.1 OP7 WS](line-monitoring.md#demonstrate-the-sketch-in-a-minute). For a team exercise with real Gmail, start with [Phase 1](phase-1.md). The demonstration below uses the original leak example at SPR4.1 OP11.

## 0:00–0:30 · Show who responds

In **Admin → Routing**, select LT-01 and point out the owner, specialist and escalation manager. Compare TQ-02 to show how a different failure and line select a different team. If using the private inbox, **Send test** shows the result under **Delivery log**.

![Routing](workflow/routing.png)

## 0:30–1:00 · Run the PLC simulator

In **Overview**, select **SPR4.1 · OP11 · Leak test · LT-01**. Start the simulator. The first window has two rejects in 400. The next has sixteen. Point out that 4% is eight times the 0.50% baseline and twice the critical threshold.

![Normal inspection window](workflow/monitor.png)

![Critical inspection window](workflow/spike.png)

Click **Email** immediately. Show the initial alert addressed to the line supervisor and leak specialist with an attached failure tree. In rehearsal, the test inbox captures this message locally. Leave the thread open until the manager appears on Cc. The ten-second training timer runs on the server.

![Initial alert](workflow/alert-mail.png)

![Escalation](workflow/escalation.png)

## 1:00–1:50 · Establish ownership and investigate

Close the email, select **Open incident**, assign the owner and **Acknowledge**. Select **Use example** to record a hold, then **Start investigation**.

![Containment record](workflow/contain.png)

Select **Listen** for spoken guidance or **Guide** for text. Return to **Diagram**. The known-good reference passed in this example. Choose **Pass** and **Use example**. A matching burr and seal cut suggest a worn guide. A controlled comparison supports the cause. Select **Confirm cause**. For an unfamiliar failure use **Record a new cause**.

![Failure tree](workflow/cause.png)

## 1:50–2:35 · Verify the action

Compare the alternative action with the suggested action. Return to **Suggested action** and select **Review validation plan**. Select **Use example** and show the four checks and both 200-unit samples. **Evaluate results** advances the case. For a second run enter one trial reject to show how the failed attempt returns to investigation.

![Corrective action](workflow/action.png)

![Validation](workflow/validation.png)

## 2:35–3:00 · Close the case

At **Quality review** use the example, read the lesson, tick the approval box and select **Approve & close**. Open **Knowledge base** to retrieve it. A later leak case will display it under related lessons.

![Closure and reusable lesson](workflow/closure.png)

Ask management to sponsor the [six-week pilot](pilot.md) at one checkpoint. Compare acknowledgement time, time to confirm the cause, missed alerts and closure evidence against the current process. This rehearsal establishes workflow behavior. The pilot must establish the operational benefit.
