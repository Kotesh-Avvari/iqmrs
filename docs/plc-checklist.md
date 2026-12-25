# IQMRS station trial checklist

Use this sheet with the line supervisor, Quality and Automation. Keep the completed sheet in the approved site record system. Leave credentials and network details off this sheet.

**Station** ____________________  **Line** __________  **Product family** ____________________

**OP number** __________  **Parameter and units** ____________________  **Reject definition** ____________________

**Date / shift** _______________  **Trial owner** ____________________  **Quality reviewer** ____________________

## Before connecting

- [ ] Maintenance confirms the PLC make and model from plant records. Make __________ Model __________
- [ ] Automation confirms the interface. Direct OPC UA ☐   Existing gateway ☐   Other / review needed ☐
- [ ] The HMI shows cumulative first-pass inspections including rejects, and cumulative first-pass rejected units.
- [ ] The team agrees on retests, parallel nests, mixed products, reset boundaries and any counter rollover.
- [ ] Automation confirms that both values represent one coherent snapshot and carry fresh UTC source timestamps even when counts are unchanged.
- [ ] IT confirms the dedicated account has read-only access, approves the computer and connection, and privately supplies the endpoint, NodeIds and certificates.
- [ ] Quality records the acceptable polling interval, window length, minimum volume and thresholds in the trial plan.
- [ ] The team has tested the simulator and verified the encrypted local test. Existing controls stay active.

## Compare readings

Follow the [two-read procedure](plc-setup.md#5-verify-the-counts) first. Then compare changes across matched complete windows. Record actual count differences, not the lifetime totals. Use a lab or historical example for fault cases.

| UTC start and end | HMI inspections | IQMRS inspections | HMI rejects | IQMRS rejects | Result and explanation |
|---|---:|---:|---:|---:|---|
| | | | | | |
| | | | | | |
| | | | | | |

- [ ] Both counts agree over each matched window, or the team has reconciled timing differences and repeated the check.
- [ ] A window with no production shows **Idle**. A known rejection example produces the expected rate.
- [ ] In the lab, a reset or stale reading produces a gap. A lost connection never substitutes simulated counts.
- [ ] The monitor only observes data. No live incident or email is expected from this pilot.
- [ ] The team confirmed how to stop the reader and who removes temporary access after the trial.

**Decision**  Continue observation ☐   Pause and investigate ☐   End trial ☐

**Outstanding items and owner** ________________________________________________________

**Automation** ____________________  **Quality** ____________________  **Production** ____________________

An observation trial does not authorize product release or changes to the machine.
