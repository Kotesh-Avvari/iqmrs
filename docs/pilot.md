# Management proposal for a six-week pilot

The decision is whether to assign staff time and authorize read-only access to one station's records. A production deployment would require a separate decision.

## Readiness before the pilot

Complete the [QMS gap assessment](qms.md), document the approved [line revision](configuration.md) and qualify [CPU and optional GPU results](cuda.md) on the proposed hardware. Review the [example station map](line-monitoring.md) with Production and Quality. Confirm actual OP counts, WS and VS terminology, the two example OP9 checks, parameter-specific limits and ownership. Test [Phase 1 invitations and email](phase-1.md) with consenting training accounts. Record receipt, acknowledgement and closure times separately. The public simulator and the team database must contain training records only.

## Why run it

Teams report delays in escalating issues and confirming their causes. A common incident record would give a shift owner the latest inspection counts, the failure-specific checks and prior resolutions. The pilot will establish whether this reduces time to diagnosis without weakening validation.

## Proposed support

| Function | Hours per week | Contribution |
|---|---:|---|
| Quality | 4 | Lead the pilot, classify critical cases, review limits and approve checks. |
| Production | 2 | Identify shift owners, rehearse handovers and verify containment. |
| Process Engineering | 2 | Turn prior investigations into failure trees and corrective actions. |
| Maintenance | 1 | Verify fixture checks and simulate equipment faults. |
| IT / Automation | 3 | Provide an approved data extract, review access and support a test mailbox. |
| **Total** | **12** | **72 staff hours over six weeks, excluding sponsor review time.** |

This estimate assumes the station can export usable records. Reassess time and costs if a new interface is necessary.

## Work plan

1. **Weeks 1–2.** Choose a representative leak-test station, one product family and comparable historical cases. Agree which cases are critical, how to define a false alert and how many drills are sufficient. Document timing, escalation and validation rules before testing.
2. **Weeks 3–4.** In an approved environment, replay de-identified station records against the agreed case list. Compare with the existing log. Review misses, duplicate cases, false alerts per shift and timing. Test escalation delivery only in an isolated test mailbox. These integrations are pilot work.
3. **Weeks 5–6.** Run matched drills with and without guided investigation. Change the order across teams to reduce practice effects. Keep real production approvals and material disposition under the existing process.

## Decide whether to continue

For each drill, record the time of the first qualifying sample, acknowledgement, verified containment, evidence-backed cause confirmation and Quality decision. Compare like cases by failure mode and difficulty. Report counts, medians, outliers and unresolved cases for both methods. Do not use the prototype's simulated clock as evidence of real time saved.

- **Proposed primary target** is at least a 20% reduction in median minutes from the qualifying sample to cause confirmation. Divide the difference between the current and guided medians by the current median. A zero or missing baseline cannot support this calculation.
- **Safeguards** include no slower median acknowledgement, detection of every critical case in the agreed replay set and Quality review of every closure.
- **Review** the false alert burden, trial failures and evidence completeness. Flag small or unrepresentative samples. Stop expansion for a critical miss or an approval bypass. Revise and repeat if performance is inconclusive.

Approval at week six would authorize planning the next controlled trial. Any savings estimate needs actual incident volume and verified time or scrap costs.
