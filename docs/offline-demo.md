# Three-minute management demo

Before the meeting, open **index.html**, select **PLC simulator** and leave it on **Ready**. Keep [the alert screenshot](plc-dashboard.png) available as a fallback. The [README](original-readme.md#use-the-python-simulator-with-the-main-dashboard) also explains how to show the Python counter source in a second window.

## 0:00–0:35 · Find the hidden spike

> We lose time deciding who should respond and where the investigation should begin. Watch the leak test on Line 01. What would we miss if we only watched the plant average?

Select **Start simulator**. Show zero open incidents, then 2 rejects in 400 inspections. After about eight seconds the blue trace crosses the 2% critical limit. Open **Email preview** on the priority incident and leave it open.

> This station has just gone from 2 rejects to 16 in the same sample size. That’s 4%, eight times its baseline. IQMRS opened one case and attached the leak-test failure tree.

## 0:35–1:05 · Show accountability

Point out the recipients and failure-tree attachment. Ten seconds after the alert, the Quality manager joins Cc if the team has yet to acknowledge. The history shows the escalation. The demo sends no email.

![Simulated escalation showing the Quality manager on Cc](plc-escalation.png)

Close the preview, select **Open incident**, choose an owner and select **Acknowledge**. Under containment, choose **Use example** and **Start investigation**.

## 1:05–1:55 · Test a possible cause

Choose **Pass** and **Use example**. The known-good reference passed. A cut on the O-ring matches the guide burr. A controlled comparison reproduces it only with that guide. Point out where someone can enter a new cause instead.

![Failure tree with a simulated comparison](failure-tree.png)

Choose **Confirm cause**. Switch between the alternative and suggested actions to show that the check changes too. Select **Suggested action** and **Review validation plan**.

## 1:55–2:35 · Protect the closure decision

Choose **Use example**. Show the four checks, 200 trial inspections and 200 follow-up inspections with zero rejects in both. These values only demonstrate the workflow. Choose **Evaluate results**.

At **Quality review**, choose **Use example**, read the lesson, check the approval box and select **Approve & close**. Explain that a real release still follows the site's controlled process.

If someone asks what happens when a fix fails, change one trial reject count to 1 before evaluation on a second run. The record returns to investigation and retains the failed attempt.

## 2:35–3:00 · Make the decision concrete

Open **Knowledge base** and expand **KB-0045**. Point out the cause, evidence, action, verification and approver. Select **Export library** before leaving the simulator to keep a copy.

![Approved demo lesson](approved-lesson.png)

> Can we name a sponsor and five part-time representatives to test this at one station? We will come back in six weeks with measured response times, missed alerts and the evidence behind each closure.

The proposed staffing and decision criteria are in the [pilot plan](pilot.md).


## Matching the original slides

The original [dashboard screenshot](overview.png) shows the manual example with 48 rejects in 1,200 inspections. Both examples show a 4.00% rate at the same checkpoint. To match those exact counts, open **index.html**, stay in manual mode and use **Reset demo**. Open **INC-0045** and select **Advance 10 min** for escalation. The investigation steps are the same.
