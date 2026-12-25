# Design of the legacy offline demonstration

For IQMRS 2.2 see [the line monitor](line-monitoring.md), [team access and delivery](phase-1.md) and [the Rust service overview](../README.md#design-and-boundaries).

## Scope

This page describes the offline incident demonstration. See the [PLC manual](plc-setup.md) for the separate single-station reader and its configurable sample limits.

The offline app models four lines with three checkpoints each. Each station has one example failure mode. A station ID maps to a line, failure mode and baseline. Each observation records a sample end time, first-pass inspection count and rejection count. The seed includes 12 samples per station at 30-minute intervals. Rates use the count of inspections at that checkpoint. The overall rate weights each checkpoint by inspection volume. It does not estimate the share of unique products scrapped.

In manual mode, the simulation clock advances on demand, including 30 minutes when a new sample runs or a validation passes. Other stations receive ordinary synthetic samples during those updates. A successful validation records the follow-up count at the affected station. The timeline records the simulated time at each step. It does not measure actual meeting or investigation duration.

## Simulator input

A rehearsal starts with normal history and no open cases. The browser and Python sources both use [scenario.json](../plc/scenario.json). They start at 10,000 inspections and 50 rejects, adding 100 inspections per tick. The first four seconds add 2 rejects and the next four add 16. Each complete window represents one 30-minute dashboard sample. IQMRS applies the standard station rule to the changes in counts, using LT-01 for the leak test and synthetic background readings for the other 11 checkpoints.

With `python -m plc --simulate`, the `/iqmrs` page polls `/api/simulator` on the same loopback server. It ignores past windows, waits for a fresh normal window and processes successive completed windows in time order. This initial wait makes the demonstration repeatable when the Python cycle is already running. A lost connection, stale reading, changed server session or gap interrupts collection. The user can restart the rehearsal. Real reader mode exposes neither of these routes. The standalone HTML generates counters in memory and makes no requests.

The dashboard freezes the captured readings at the first alert. One second represents one minute of the acknowledgement deadline. Acknowledging early stops the countdown. The case report records the window counts and timestamps, in elapsed seconds for the standalone version or UTC for the Python feed. Validation uses the entered trial and follow-up samples. A rehearsal is held in memory and never replaces the manual demo in browser storage.

## Detection

Let `n` be the inspected count, `r` the reject count and `p` the configured baseline fraction. The engine uses the following order.

1. Reject impossible counts. Require integers, a positive denominator and `0 <= r <= n`.
2. At `r/n >= 0.02`, open or update a critical incident.
3. Otherwise, when `r/n > p + 3 * sqrt(p * (1 - p) / n)`, open or update a warning.
4. Record all other samples as normal. A normal observation alone cannot close an incident.

The warning rule uses the upper limit of a three-sigma p-chart. Baselines and the fixed critical limit are illustrative. The app stores baseline and calculated rates as percentages. It uses unrounded values for comparison.

| Scenario | Input | Result |
|---|---|---|
| Line 01 leak test | 48 / 1,200, baseline 0.50% | 4.00% exceeds the 2.00% critical limit. |
| Line 03 torque check | 16 / 1,120, baseline 0.60% | 1.43% exceeds the 1.29% warning limit. |
| Line 02 leak test | 6 / 1,200, baseline 0.50% | 0.50% is below the 1.11% warning limit. |

For real use, split stable baseline groups by station and product family. Review sample sizes, rare defects, process changes, missing data, retests and false alarm rates across simultaneous checks. Consider exact count-based limits for rare events. A serious defect can require immediate action under a site rule regardless of the aggregate rate. This prototype implements no safety interlock.

## Escalation and review

The first critical signal starts a 10-minute acknowledgement clock. A warning allows 15 minutes. A repeated signal at an open checkpoint adds evidence to that case. Escalation adds the Quality manager once on the first clock update at or beyond the deadline. A warning can become critical, but a later lower rate cannot downgrade an unresolved incident. The email thread and .eml file use roles and reserved .invalid addresses. No network request sends mail.

The user selects a simulated owner, records containment and follows a reference check. Each branch provides a hypothesis, inspection guidance, a suggested action and a corresponding validation check. Alternative actions have separate checks. A new cause can include its own action and criteria. Engineers must enter supporting evidence. The software does not independently prove causality.

The example validation requires all four checks and at least 200 inspections with zero rejects in each of the trial and follow-up samples. A failure or renewed abnormal signal during validation or final review returns the case to investigation. After a pass, a reviewer must give a name or role, provide a lesson and confirm approval. A closed case adds a searchable knowledge record. Related lessons appear by failure mode. New lessons do not automatically change standard operating procedures or retrain a model.

## Boundaries and next engineering work

- **Data and privacy.** Use only examples here. Browser storage is local, unencrypted and editable. Reset removes demo changes from this browser. The downloaded CSV contains sample history. JSON reports and the library also include typed text. Do not commit exports with sensitive data.
- **Pilot ingestion.** IT should first supply a read-only extract with event time, sample boundaries, line, station, product variant, failure code, first-pass quantities, retest status and a unique source key. Validate late and repeated events. Reconcile counts to the plant report.
- **Production workflow.** Use authenticated roles, a durable database, server-side state transitions and tamper-evident audit records. Require separate authority for approval. Test backups and rollbacks. Use an approved roster, test mailbox, delivery tracking and duplicate protection before activating a mail integration.
- **Knowledge governance.** Quality should link each branch to controlled instructions, a revision, an owner and a review date. Publish new branches only after technical review and approval. Preserve superseded versions.
- **Statistical limits.** Evaluate detection through replay before live alerts. A fixed limit or a statistical signal should never replace the site's approved reaction plan.
