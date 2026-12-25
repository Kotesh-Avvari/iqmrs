# From a rejection spike to the right operation

Open the [browser simulator](https://iqmrs-assembly-demo.ranegroup-8191.chatgpt.site/) or choose **Overview** in the installed application. Each panel combines a trend, a legend with the latest percentage, and a U-shaped station sequence. Read left to right along the top row and right to left along the bottom row.

![Two simultaneous cases on SPR4.1 OP7 and SPR8 OP6](workflow/ws.png)

## Working station map

The four line names come from the project brief. SPR4.1 OP2 Bending, OP5 VS tilt and OP7 WS follow the supplied sketch. The station counts, remaining checks, physical layout, failure hypotheses and limits are examples for review. WS and VS retain the labels in the sketch. Engineering should confirm the exact terms and measurement methods.

| Line | Stations | Monitored OPs | Parameters by station |
| --- | ---: | ---: | --- |
| SPR4.1 | 12 | 5 | OP2 Bending · OP5 VS tilt · OP7 WS · OP9 Torque check and Press fit · OP11 Leak test |
| SPR8 | 10 | 4 | OP2 Press fit · OP4 Bending · OP6 Torque check · OP9 Leak test |
| FS1 | 11 | 4 | OP2 VS tilt · OP4 Press fit · OP8 Torque check · OP10 Leak test |
| ESA4.0 | 12 | 5 | OP2 Bending · OP3 Press fit · OP5 WS · OP8 Torque check · OP11 Leak test |

Together these give 45 stations, 18 monitored operations and 19 parameter histories. SPR4.1 OP9 has two independent denominators, failure trees and routes. A part can be inspected more than once. Adding the percentages would give a misleading scrap rate.

## Demonstrate the sketch in a minute

1. In the simulator select **SPR4.1 → OP7 → WS**. Choose **Run normal window**. The first 400 inspections include two rejects, or 0.50%.
2. Choose **Trigger spike**. The new sample has 16 rejects in 400, or 4.00%. Compare the red point with the dashed 2% critical limit. The affected operation gains a red border, an exclamation mark and a labeled alert. The other operations remain visible.
3. Click the highlighted **OP7** or its alert row. Acknowledge the case, record containment and open **Failure tree**. The example compares the WS result with an independent qualified check. Document actual evidence in a pilot.
4. Record an action and check, evaluate the trial and follow-up, then request quality review. A failed trial returns to investigation. After approval the open-alert highlight clears. A historical red point can remain in the window.
5. To compare multiple open incidents, use **Team console → Cases** or the installed **Overview**. The standalone management rehearsal runs one case at a time. Changing checkpoints there resets the current exercise after confirmation.

## Read the plots

- The vertical axis is rejected first-pass inspections divided by all first-pass inspections for that parameter, multiplied by 100. The horizontal axis is local sample time. Every panel uses the same percentage scale. Time ranges follow the available samples for that line. The legend shows the latest reading per parameter, which may have a different timestamp from its neighbors.
- Use **12 windows** or **24 windows** and the expand icon. Hover a point or focus the plot and use the left and right arrow keys to inspect the nearest recorded time. Escape dismisses the readout. Gaps over 15 minutes break the trace.
- Match each colored symbol to the OP. Gray operations provide layout context. Select a monitored operation to choose it in the simulator. OP9 on SPR4.1 cycles between its two checks. Pick a parameter in the legend to select it and click it again to emphasize its trace. Select it once more for the full comparison.
- An open alert follows the incident until a reviewer closes it. A more recent normal sample alone cannot clear the incident. If two checks at one OP are open, use the individual alert rows to choose the correct case.
- The chart uses synthetic example history plus recorded simulator or manual samples. The installed service can also flag a warning below 2% when the observed rate exceeds the parameter's three-sigma upper control limit. Quality must approve production rules and validate the sampling basis.

## Engineering handover

[Station configuration](../src/lines.json) defines line sizes and OP assignments. Each point has a one-based line and OP plus a zero-based index into the [failure library](../src/catalog.json). A parameter occurs once per line in this prototype. Keep existing positions in both arrays stable. Appending is safe for the current storage model. Moving or reusing a slot needs a reviewed migration because it identifies routes, mobile subscriptions and cases. A new parameter also needs a legend symbol and color in [Lines.tsx](../web/Lines.tsx).

The 2.2 server appends seven tracks to the original twelve. It retains prior checkpoint IDs, cases, real sample records and routing. Review every previous route against its new line name before enabling external sends. On first upgrade, old example history at idle stations can be refreshed. Back up the installation privately before upgrading.

For each monitored OP record the actual parameter, units, eligible inspected count, rejected count, retest handling, window duration, alarm limits, responsible role and fallback. Where one part can fail two tests, maintain separate parameter counts. Verify the numbers against the HMI with [the trial checklist](plc-checklist.md). The [OPC UA reader](plc-setup.md) is a separate read-only single-station tool. The four-line view has no live plant connection.
