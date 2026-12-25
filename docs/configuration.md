# Line configuration and record history

This guide covers IQMRS 2.3. Use synthetic data. For a first demonstration, choose a new training line so the original four examples and their routes stay intact.

## Where to make a change

| Environment | Open | What changes |
| --- | --- | --- |
| [Signed-in team console](https://iqmrs-assembly-demo.ranegroup-8191.chatgpt.site/?team=1) | Owner or administrator → **Line setup** | The shared team database. Other users see the change after **Refresh**. |
| Installed Rust service | Administrator → **Admin → Line setup** | The database on this host. Overview refreshes automatically. Restart a running management rehearsal to pick up a new plan. |
| [Public rehearsal](https://iqmrs-assembly-demo.ranegroup-8191.chatgpt.site/) | **Simulator** | An isolated exercise with the four original lines. No shared data or editing privileges. |

Use a personal administrator identity for accountable changes. The installer account appears in the history as **admin**. Never share an administrator password. See [team access](team.md) and [online invitations](phase-1.md).

## Demonstrate a change from start to finish

1. Choose **Add line**, name it **Demo 5**, set the station count to **14** and select **Straight**. Available layouts are U-shaped, straight in ascending OP order and reverse in descending order.
2. Choose **OP13 → Add checkpoint at OP13**. Set the checkpoint to **End inspection** and the parameter to **Height**. Choose **Bending** for this synthetic example. Select **View tree** and review the branches against the intended failure. Engineering must confirm any real association.
3. Enter lower **5**, upper **6**, unit **mm**, baseline **0.5** and critical rate **3**. Add a second parameter if needed. Each has a separate ID, measurement range, rate threshold, tree and route.
4. Use **Move parameter** for one entry or **Move checkpoint** for the group. A checkpoint consists of parameters with the same name for the checkpoint at the same OP on the same line. To move or rename them together, select the checkbox for all grouped parameters. The arrows reorder the inspection sequence and chart legend. They keep the underlying IDs unchanged.
5. Choose **Review & publish**. Check the changes, enter a reason such as “Training control plan change CP-23” and select **Publish revision**. The server assigns the next version. Drafts stay in this screen until you publish. **Reload** discards unpublished changes after confirmation.
6. Open **Revision history**. Expand the new revision and check the actor, UTC time, reason, changed fields and verification status. **Export history** saves the configuration snapshots and tree library as JSON. Protect the export as a team record.
7. In **Cases** online or **Overview** on the installed server, select **Demo 5 · OP13 · Height**. Choose **Import measurements**, paste `5,5.5,6,6.1` and select **Inspect batch**. The first three pass. The fourth fails. One of four is **25%**, so this example crosses the **3%** critical limit. A new check has no readings until its first inspection.
8. Open the highlighted incident. Compare its recorded revision and limits with the approved change. Use **Diagram** for the branches and **Guide** for the written checks. **Listen** plays the reference recording or uses browser speech synthesis where available. Record the hold, evidence, action, verification and approval as in the [walkthrough](demo.md).
9. To demonstrate notification, review **Routing** first. New installed parameters start with external mail disabled. The online console requires a saved route to active users and confirmation for each Gmail message. Publishing a revision sends no email.
10. After closure, publish a second change to the upper limit. Reopen the closed incident and confirm it still shows the original **5 to 6 mm** setting and the original tree. The current configuration applies to subsequent inspections.

![Line editor with multiple parameters at OP13](workflow/line-setup.png)

![Revision history showing the reason for the change](workflow/revisions.png)

[Configured failure diagram](workflow/configured-tree.png) · [Written guide for the same parameter](workflow/configured-guide.png)

## How the limits work

- **Individual measurements** use inclusive bounds. A measurement fails if it is below the lower limit or above the upper limit. Supply both limits and a unit, or leave the pair blank for counts only. No automatic unit conversion takes place. Enter plain decimal numbers with a decimal point. An optional CSV or text file must have one numeric column with no header.
- **Rejection rate** is `100 × rejects / inspected` for one parameter in one window. Critical applies at or above the configured critical percentage. Otherwise a warning applies above `b + 3 × sqrt(b × (100 − b) / n)`, where `b` is the baseline in percent and `n` is the number inspected. Rates use unrounded values. The illustrated statistical rule requires a validated sampling basis.
- **Counters** in the simulator and **Add sample** already contain reject totals. Only the rate rules run on these inputs. Changing dimensional limits cannot reconstruct individual values from counters. A fixed 4% demonstration spike might produce no alert under a different control plan.
- **Validation** still requires at least 200 trial and 200 follow-up inspections, zero rejects, all four checks and a reviewer decision. Failed validation or return for further evidence reopens the investigation. These remain training criteria.

## Change safeguards and recovery

- Keep at least one active parameter on every active line. The limits are 32 lines, 1–64 stations per line and 256 parameter slots across the installation. Archived slots count. IDs and slots are retained to preserve routes, subscriptions, cases and historical links. For a different physical measurement, create a new parameter and archive the old one.
- To reduce the station count, move or archive every active check beyond the new end. **Archive line** archives all its parameters. Restore the line and individually restore the desired parameters before publishing. Recheck routes and mobile subscriptions after any reassignment or restoration.
- Stop an active installed simulation before publishing. Changes affecting an open case's parameter or line name are refused. Finish the investigation under the agreed configuration. If another administrator publishes first, reload and review the new revision before reapplying changes. Correct mistakes with a new reasoned revision.
- A verification failure needs investigation. Stop using the affected configuration, preserve the database and compare it with independently protected records. Restore a verified backup under the plant recovery procedure. Never edit the history tables.
- Before upgrading an installed server, stop it and back up the entire private `var/` folder with restricted permissions. Extract the new application separately, copy the backed-up `var/` into the new application folder and start only the new server. Preserve the old backup. Check account access, open cases, routes and revision history before proceeding. For rollback use the old program with its matching backup and reconcile subsequent records separately.

See [architecture and schema](architecture.md), [CUDA verification](cuda.md) and [the QMS checklist](qms.md).
