# IQMRS offline edition

For accounts, saved cases and Gmail, use [IQMRS 2.0](../README.md). Never serve the repository root or the private var folder with a static file server.

**Intelligent Quality Monitoring and Resolution System** tracks rejection rates at assembly checkpoints and guides a team from a quality alert to a verified corrective action. The PLC simulator feeds the main dashboard so you can demonstrate the whole sequence without factory access.

[Three-minute presentation script](offline-demo.md) · [Pilot proposal](pilot.md) · [Detection rules and limits](design.md) · [PLC setup manual](plc-setup.md)

## Run the PLC simulator

**For a management meeting**, download [index.html](../index.html) using GitHub’s **Download raw file** button. Open the saved file in Chrome or Edge. On **Overview**, select **PLC simulator**, then **Start simulator**. The file includes the simulator and dashboard. It works offline without installing Python.

You start with **zero open incidents**. The top strip shows the Line 01 leak-test counters at **LT-01**. The dashboard calculates the rejection rate from changes in the counters during each four-second window. The overview cards combine all 12 checkpoints. Watch the blue Line 01 trace and the priority incident for the local spike.

![Main dashboard showing one critical case after the simulator recorded 16 rejects in 400 inspections](plc-dashboard.png)

### Present the incident

| Step | What to do and what to show |
|---|---|
| 1. Detect | Wait about eight seconds. The first window has **2 rejects in 400 inspections (0.50%)**. The next has **16 in 400 (4.00%)**. The rate crosses the **2.00%** critical limit and IQMRS opens **INC-0045**. The dashboard pauses the feed at the alert. |
| 2. Escalate | Open **Email preview** on the priority incident. Show the responsible roles and the attached **LT-01-failure-tree.txt**. Leave the preview open. After **10 seconds** without acknowledgement, the Quality manager joins Cc and the history records the escalation. This represents ten demo minutes. |
| 3. Contain | Close the preview, select **Open incident**, choose an owner and **Acknowledge**. Under containment, select **Use example** and **Start investigation** to record the hold. |
| 4. Investigate | On the failure tree choose **Pass** for the known-good reference. Select **Use example** to show the evidence linking a worn guide to a cut O-ring. Choose **Confirm cause**. The operator confirms the evidence. The rejection rate alone cannot identify a cause. |
| 5. Correct and verify | Compare **Alternative action** with **Suggested action**. Return to **Suggested action** and choose **Review validation plan**. Select **Use example** to complete four checks and two samples of 200 with zero rejects. Select **Evaluate results**. |
| 6. Record the lesson | At **Quality review**, select **Use example**, review the lesson, tick the approval box and choose **Approve & close**. Open **Knowledge base** and expand **KB-0045**. The incident report includes the simulator source and inspection windows. |

**For a second run**, use the circular arrow in the simulator strip and confirm **Restart simulator**. Acknowledge within ten seconds to prevent escalation, or change **Trial rejects** to 1 before evaluating to show a failed trial returning to investigation. You can also choose **Record a new cause** to document an unfamiliar failure.

**Save anything you want to keep** with **Export report** on the incident or **Export library** in the knowledge base. Restarting, refreshing or exiting clears rehearsal records. **Exit** restores the manual demo. Simulator messages are previews only. All counts and approvals are examples. No email is sent, no machine is controlled and no material is released.

### Use the Python simulator with the main dashboard

Use this option to show the running counter source and dashboard side by side. Both versions use [the same counter sequence](../plc/scenario.json). This option needs Python 3.12 and the repository files. It needs no OPC UA package, credentials or PLC.

1. Select **Code → Download ZIP** on GitHub and extract it. Open a terminal inside the folder containing `README.md`, `index.html` and `plc`. On Windows you can type `powershell` in the folder’s address bar and press Enter.
2. Run `py -3.12 -m plc --simulate` on Windows or `python3.12 -m plc --simulate` on Linux or macOS. Leave the terminal open.
3. Open [the main dashboard](http://127.0.0.1:8765/iqmrs) on the same PC. Check for **Python PLC simulator**, then choose **Start simulator**. You can also open [the counter monitor](http://127.0.0.1:8765/) in another tab. Opening `index.html` directly always uses the built-in simulator.
4. Follow the [presentation steps](#present-the-incident). Allow up to about 16 seconds for a fresh normal window followed by a spike. The Python monitor continues cycling while IQMRS holds the first incident for investigation.
5. Press **Ctrl+C** in the terminal to stop. If the dashboard reports a disconnected feed during collection, restart the command and choose **Retry**. If the port is busy, append `--port 8766` and use the printed address ending in `/iqmrs`.

## Connect a PLC

**[PLC setup manual](plc-setup.md)** · **[Station trial checklist](plc-checklist.md)** · [Example settings](../plc/station.example.json)

The optional Python reader connects to an approved OPC UA server on a PLC or plant gateway. It checks two cumulative first-pass counters and displays the change in counts, rejection rate and data gaps on the same PC. The reader uses an encrypted session and a read-only account. It keeps the last 24 windows in memory. It does not send emails or write to the machine.

The `--config` mode keeps real readings in the read-only station monitor. The rehearsal dashboard and its simulator endpoint are available from the Python server only with `--simulate`. The secure reader has been tested with a local OPC UA server. Each site must verify the actual interface and counter definitions before use.

## Run the manual demo

Download **index.html** and open it in a modern browser with JavaScript enabled. All application code, icons and the font are inside the file. Nothing needs to connect to a factory network. If local files are blocked by your browser, serve the repository locally with Python 3.

```sh
mkdir offline-preview
cp index.html offline-preview/
python3 -m http.server 3200 --bind 127.0.0.1 --directory offline-preview
```

Open [the local dashboard](http://127.0.0.1:3200). Choose **Demo mode** for the on-screen guide. The circular arrow resets the sample state after confirmation.

**Use synthetic data only.** This is a single-browser simulation. Email messages, shift roles, trial results and approvals are examples. It cannot send mail, change equipment, issue a material release or enforce real access control.

## What to try

| Capability | Demo action |
|---|---|
| Station-level monitoring | Compare leak tests across four lines, filter the 12 checkpoints, then export sample history as CSV. |
| Spike detection | Select **Simulate spike**. Change the counts to see how severity responds to sample size. Choose an open station to see repeat signals grouped in one case. |
| Escalation | Open INC-0045 and advance time by ten minutes. Inspect the new recipient and download a sample email with the failure tree attached. |
| Diagnosis | Choose a passing or failing reference test. Record evidence for the suggested mechanism, or document a new cause. |
| Corrective action | Compare the suggested and alternate action. Both the action and its validation check are editable. |
| Verification | Record trial and follow-up results. The demo returns failed attempts to investigation and keeps the earlier evidence. |
| Learning | Approve a successful case and find its lesson in a later incident of the same type. Export the case or library as JSON. |

## Development

Node.js 20 or newer is sufficient to build and run the engine tests. The HTML build has no npm dependencies. The optional PLC reader uses Python as described in the manual. Run commands from the repository root.

```sh
node build.cjs
node --test tests/engine.test.cjs
```

The optional end-to-end test uses Python Playwright with Chromium. Start the local server above, install Playwright in your own virtual environment if needed, then run the following in a second terminal.

```sh
python3 -m pip install playwright
python3 -m playwright install chromium
python3 tests/demo.py
python3 tests/plc_browser.py
python3 tests/simulator.py
```

All browser tests use fresh profiles and simulated data. Set `DEMO_URL` for a different offline demo address. The station test starts its own loopback simulator on port 18765. The rehearsal test uses port 18766 and also checks the standalone HTML with networking disabled.

| Path | Purpose |
|---|---|
| `app/engine.js` | Simulated inspections, alert rules, case transitions, diagnostic paths and lessons |
| `app/simulator.js` | Offline and Python counter feeds, rehearsal controls and escalation countdown |
| `app/ui.js` | Dashboard, guided investigation, browser persistence and exports |
| `app/style.css` | Layout and responsive presentation |
| `app/assets/` | Local font and icon data with their licenses |
| `build.cjs` | Reproducible single-file build |
| `index.html` | Generated standalone demo, committed for easy download |
| `plc/` | Python counter simulator, shared scenario, read-only OPC UA reader and station view |
| `tests/` | Engine, browser, counter and encrypted OPC UA tests |

## License

IQMRS uses the [MIT License](../LICENSE). Inter uses the [SIL Open Font License](../app/assets/inter-license.txt). The selected Lucide icons use the [included licenses](../app/assets/lucide-license.txt). The standalone HTML includes all three notices.
