# IQMRS

**Intelligent Quality Monitoring and Resolution System** includes an offline investigation demo and an optional read-only PLC monitor for one assembly checkpoint. Start with a rejection spike, review the alert, follow the failure tree and publish a lesson after a successful trial and simulated Quality review.

[Three-minute walkthrough](docs/demo.md) · [Pilot proposal](docs/pilot.md) · [Detection rules and limits](docs/design.md)

![IQMRS showing a 4.00% leak-test rejection rate on Line 01](docs/overview.png)

## Connect a PLC

**[PLC setup manual](docs/plc-setup.md)** · **[Station trial checklist](docs/plc-checklist.md)** · [Example settings](plc/station.example.json)

The optional Python reader connects to an approved OPC UA server on a PLC or plant gateway. It checks two cumulative first-pass counters and displays the change in counts, rejection rate and data gaps on the same PC. The reader uses an encrypted session and a read-only account. It keeps the last 24 windows in memory. It does not send emails or write to the machine.

Try the station monitor with generated counts first. From the repository root, run `py -3.12 -m plc --simulate` on Windows or `python3.12 -m plc --simulate` on Linux or macOS. Open [the local monitor](http://127.0.0.1:8765/) and look for **Simulated counters**. Press Ctrl+C to stop.

The standalone HTML below remains a simulation. The PLC monitor runs separately so machine readings cannot mix with practice cases. The secure connection has been tested on a local OPC UA server. Each plant must verify the actual interface and counter definitions before use.

## Run the demo

Download **index.html** and open it in a modern browser with JavaScript enabled. All application code, icons and the font are inside the file. Nothing needs to connect to a factory network. If local files are blocked by your browser, serve the repository locally with Python 3.

```sh
python3 -m http.server 3000 --bind 127.0.0.1
```

Open [the local dashboard](http://127.0.0.1:3000). Choose **Demo mode** for the on-screen guide. The circular arrow resets the sample state after confirmation.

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
```

Both browser tests use fresh profiles and simulated data. Set `DEMO_URL` for a different offline demo address. The station test starts its own loopback simulator on port 18765.

| Path | Purpose |
|---|---|
| `app/engine.js` | Simulated inspections, alert rules, case transitions, diagnostic paths and lessons |
| `app/ui.js` | Dashboard, guided investigation, browser persistence and exports |
| `app/style.css` | Layout and responsive presentation |
| `app/assets/` | Local font and icon data with their licenses |
| `build.cjs` | Reproducible single-file build |
| `index.html` | Generated standalone demo, committed for easy download |
| `plc/` | Read-only OPC UA reader, configuration example and local station view |
| `tests/` | Engine, browser, counter and encrypted OPC UA tests |

## License

IQMRS uses the [MIT License](LICENSE). Inter uses the [SIL Open Font License](app/assets/inter-license.txt). The selected Lucide icons use the [included licenses](app/assets/lucide-license.txt). The standalone HTML includes all three notices.
