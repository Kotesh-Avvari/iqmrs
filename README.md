# IQMRS

**Intelligent Quality Monitoring and Resolution System** is an offline prototype for assembly quality teams. Start with a rejection spike, review the alert, follow the failure tree and publish a lesson after a successful trial and simulated Quality review.

[Three-minute walkthrough](docs/demo.md) · [Pilot proposal](docs/pilot.md) · [Detection rules and limits](docs/design.md)

![IQMRS showing a 4.00% leak-test rejection rate on Line 01](docs/overview.png)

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

Node.js 20 or newer is sufficient to build and run the engine tests. There are no npm dependencies. Run commands from the repository root.

```sh
node build.cjs
node --test tests/engine.test.cjs
```

The optional end-to-end test uses Python Playwright with Chromium. Start the local server above, install Playwright in your own virtual environment if needed, then run the following in a second terminal.

```sh
python3 -m pip install playwright
python3 -m playwright install chromium
python3 tests/demo.py
```

The browser test uses a new profile and simulated records. Set the environment variable `DEMO_URL` to use a different local port.

| Path | Purpose |
|---|---|
| `app/engine.js` | Simulated inspections, alert rules, case transitions, diagnostic paths and lessons |
| `app/ui.js` | Dashboard, guided investigation, browser persistence and exports |
| `app/style.css` | Layout and responsive presentation |
| `app/assets/` | Local font and icon data with their licenses |
| `build.cjs` | Reproducible single-file build |
| `index.html` | Generated standalone demo, committed for easy download |
| `tests/` | Engine and browser acceptance tests |

## License

IQMRS uses the [MIT License](LICENSE). Inter uses the [SIL Open Font License](app/assets/inter-license.txt). The selected Lucide icons use the [included licenses](app/assets/lucide-license.txt). The standalone HTML includes all three notices.
