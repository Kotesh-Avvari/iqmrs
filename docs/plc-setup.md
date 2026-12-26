# Connecting IQMRS to a PLC

For the main dashboard’s training broker path, use the [MQTTS simulator guide](mqtts.md). This manual covers the separate read-only station monitor.


The Rust rehearsal uses its own simulator. These instructions cover the separate Python counter monitor and its optional offline-edition view. Plant readings never trigger rehearsal emails.

See [the current four-line station map](line-monitoring.md) for the 19 example parameter assignments. For the pilot, select one parameter at one OP and verify its denominator independently. The older offline edition uses different station labels. [Line setup](configuration.md) changes the dashboard and simulated checks. It does not configure PLC tags, update a controller or connect the separate Python reader. Counter totals already include rejects. Use measurement import for individual values.

**Pilot scope** — one station, two read-only counters, a local dashboard and no machine commands.

The original `index.html` is a self-contained demonstration. It always shows simulated data. For a machine connection, run the **station monitor** in the [plc folder](../plc) on an approved computer at the plant. It reads the counters through **OPC UA**, an industrial data interface. A PLC can provide that interface directly, or an existing plant gateway can provide it on the PLC's behalf.

| What you want to do | Start here |
|---|---|
| Find out whether your station can connect | [1. Ask Maintenance](#1-ask-maintenance) |
| Try it without a machine or network | [2. Practice run](#2-practice-run) |
| Decide how to obtain the counts | [3. Select the data source](#3-select-the-data-source) |
| Set up an approved station | [4. Configure the reader](#4-configure-the-reader) |
| Compare with the operator display | [5. Verify the counts](#5-verify-the-counts) |
| Run the monitor and interpret flags | [6. Monitor one station](#6-monitor-one-station) |
| Fix a missing or incorrect reading | [7. Troubleshooting](#7-troubleshooting) |
| Stop the trial | [8. Stop and remove access](#8-stop-and-remove-access) |

## 1. Ask Maintenance

Pick one checkpoint where the operator can already see inspection and reject counts on a machine screen, also called the **HMI**. Write down the line, station and product family. The plant name alone cannot identify which controller or interface a machine uses.

**Request you can give the Automation or Maintenance engineer**

> We want to compare IQMRS with the inspection results at one station. Can you confirm the controller make and model, and whether the machine or an existing gateway offers read-only OPC UA? We need two cumulative counts covering the same parts and reset period, total first-pass inspections and total first-pass rejects. Please confirm how the station handles retests, product changes and counter resets. Can we compare the readings with the HMI during a supervised trial, with the existing quality process unchanged?

Ask the team to record the answers in the [station checklist](plc-checklist.md). IT and Automation should exchange the actual endpoint, NodeIds and certificates through the site's approved channels. Keep passwords, private keys, plant addresses and production screenshots out of GitHub and chat.

An operator only needs normal access to the machine display. The controller inventory, electrical documentation or Automation team can identify the PLC. There is no reason to open a panel, edit a PLC program or plug a personal computer into the machine.

## 2. Practice run

For a standalone rehearsal, [use the built-in simulator](original-readme.md#run-the-plc-simulator). To show the Python counter source feeding IQMRS, continue below.

This step needs Python 3.12 and the repository files. The practice run generates both counters on your computer. It never connects to a PLC. It does not require an OPC UA package.

1. On the repository page choose **Code**, then **Download ZIP**. Extract it. Open the folder that contains `README.md`, `app` and `plc`.
2. On Windows, click the File Explorer address bar, enter `powershell` and press Enter. Run the following command.

   ```powershell
   py -3.12 -m plc --simulate
   ```

   On Linux or macOS, open a terminal in the same folder and run `python3.12 -m plc --simulate`.

3. Keep the terminal open. On that same computer, open [http://127.0.0.1:8765/](http://127.0.0.1:8765/). Check for **Simulated counters** at the top.
4. After about four seconds the first completed window shows 2 rejects in 400 inspections, or **0.50%**. The next window shows 16 in 400, or **4.00%**, and turns critical. The exercise repeats.
5. To demonstrate escalation and investigation, select **Open IQMRS dashboard with this simulator** or open [the offline-edition dashboard](http://127.0.0.1:8765/iqmrs). Check for **Python PLC simulator**, then select **Start simulator**. The dashboard waits for a new normal window and a spike before pausing on the incident. Follow [the README walkthrough](original-readme.md#present-the-incident). This route is disabled when using `--config` with the plant reader.
6. Press **Ctrl+C** in the terminal to stop. If the port is occupied, add `--port 8766` and use the address printed by the program.

![Simulated station monitor showing two completed inspection windows](plc-monitor.png)

**What this proves** — the display and calculation work on that computer. The following sections cover the actual data path. A successful practice run cannot establish PLC compatibility.

## 3. Select the data source

Automation and IT should choose the least disruptive existing source.

| What the station has | Connection method |
|---|---|
| An approved OPC UA server in the PLC with the required counters and security profile | Use that server's endpoint. The reader requests only the two configured process values. |
| An approved OPC UA server on a gateway, SCADA or other plant data service | Use its endpoint and NodeIds. Confirm that it preserves the source quality, paired counts and fresh timestamps. |
| Only a vendor protocol, Modbus, OPC DA, a database or an HMI export | This version needs a compatible OPC UA interface. Ask Automation about an approved gateway or plan a separate adapter. |
| Only pass/fail bits, pulses or defect counts | Ask for validated, cumulative unit counters from the machine supplier or plant data service. Polling a pulse can miss a unit. One unit can have multiple defects. |

```mermaid
flowchart LR
  A["PLC with OPC UA"] -->|counter values| D["IQMRS reader on the plant PC"]
  B["PLC with another protocol"] --> C["Approved OPC UA gateway"]
  C -->|counter values| D
  D -->|local HTTP| E["Browser on the same PC"]
```

The arrows show the flow of observations. The reader initiates the OPC UA connection. The browser never needs a PLC address or password.

### Required counter definitions

| Field | Required meaning | Example |
|---|---|---|
| Inspected | Cumulative unique units that completed their first test at this checkpoint, including rejected units | 10,000 |
| Rejected | Cumulative units that failed that first test, counted once per unit | 50 |

Both counters must refer to the same station, variant group, period and reset boundary. A good count alone is not the total. If the station exposes only mutually exclusive first-pass OK and NG counters, have the approved data source supply **total = OK + NG** and **rejected = NG** after confirming those definitions. A successful retest must not erase the original rejection.

The reader expects two scalar non-negative integers within JavaScript's exact integer range, Good OPC UA quality and UTC source timestamps on both values. The example requires readings no older than 15 seconds and timestamps within two seconds of each other. Use a source that refreshes the **pair** together, including when rejects stay unchanged. A timestamp assigned only when a value changes will cause gaps. A gateway must preserve loss of upstream communication as bad or stale data.

One multi-node read reduces timing differences but cannot guarantee an atomic PLC snapshot. Compare update semantics with Automation. Two counters cannot identify individual rejected serial numbers or a specific cause. The service cannot detect a reset that occurs and catches up entirely between reads.

## 4. Configure the reader

These steps are for Automation and IT on an approved plant or lab computer. Keep the original station controls, alarms and containment procedures active. Confirm site approval for the specific host, data access, read frequency and test window. Do not enable a new controller service or change network rules just to try the demo.

### 4.1 Prepare the environment

Use an approved Python 3.12 installation. Run commands from the repository root. IT can prepare the environment on a connected staging computer using an approved package mirror or compatible offline wheels. The station computer does not need internet access during operation.

**Windows PowerShell**

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r plc\requirements.txt
.\.venv\Scripts\python.exe -m unittest discover -s tests -p "test_plc*.py" -v
```

**Linux or macOS**

```sh
python3.12 -m venv .venv
.venv/bin/python -m pip install -r plc/requirements.txt
.venv/bin/python -m unittest discover -s tests -p 'test_plc*.py' -v
```

The tests exercise counter faults and an encrypted local OPC UA server with temporary certificates. They use loopback only and require no machine credentials. All tests should pass before a station trial. On Windows, use the virtual environment's Python directly as shown. No PowerShell policy changes are needed.

### 4.2 Prepare identity and access

1. Obtain the exact server endpoint and the two NodeIds from Automation. Use the existing approved tag map. Confirm **Basic256Sha256**, **SignAndEncrypt** and OPC UA username authentication are supported. The reader does not downgrade to plaintext.
2. Request a dedicated account that can read the two values. Have the administrator confirm it cannot write process values, invoke methods or change configuration. Do not test permissions by writing to the PLC.
3. Have IT provision a compatible client application certificate in DER format and the matching PEM private key. The certificate's application URI must equal `client_uri`. The server administrator must trust the client certificate. Keep the private key on the protected PC, preferably encrypted.
4. Obtain the exact server leaf certificate in DER format from IT. Verify its fingerprint for this endpoint through an independent approved channel. The reader pins this certificate and checks the server's validity period, application URI and server usage. IT manages trust, revocation checks and certificate renewal. A changed certificate needs verification before replacing the pin.
5. Restrict local configuration and key files to the operator or service account. Synchronize the computer and data source clocks. Use a controlled, single-user PC. Other local users could access the loopback display because it has no login.

### 4.3 Create a local configuration

Keep the configuration **outside the checkout**. Follow site rules for protected storage. The example below uses a folder in the user's home directory. Put the three certificate files there alongside the JSON file. Keep these files out of synchronized folders and the demo web server's directory.

**Windows PowerShell**

```powershell
$folder = Join-Path $HOME "iqmrs-station"
New-Item -ItemType Directory -Force -Path $folder
$config = Join-Path $folder "station.local.json"
Copy-Item -Path .\plc\station.example.json -Destination $config -Confirm
notepad.exe $config
```

**Linux or macOS**

```sh
mkdir -m 700 -p "$HOME/iqmrs-station"
config="$HOME/iqmrs-station/station.local.json"
cp -n plc/station.example.json "$config"
```

Use the approved local editor to update the copy of [station.example.json](../plc/station.example.json). The placeholder endpoint ends in `.invalid` and cannot be used to start a station session. Certificate paths resolve relative to the configuration file. Use exactly the listed fields. The program rejects extra fields, including a password.

| Field | What to enter |
|---|---|
| `station` | A display label identifying the line and checkpoint |
| `endpoint` | Approved `opc.tcp://host:port/path` without embedded credentials |
| `inspected_node`, `rejected_node` | Two distinct NodeIds. Use the server's actual namespace index and identifier. Examples are `ns=2;s=Quality.LT01.FirstPassTotal` and `ns=4;i=102`. An HMI label alone is insufficient. |
| `username` | Dedicated read-only user. The terminal prompts separately for its password. |
| `client_uri`, `client_cert`, `client_key`, `server_cert` | Client application URI, client certificate, client private key and verified server certificate |
| `poll_seconds`, `window_seconds` | Seconds between read attempts and target length of a rate window. Example values are 5 and 300. Polling plus network delay determines the actual duration. |
| `max_age_seconds`, `max_skew_seconds` | Maximum source age and difference between timestamps. Skew also limits future clock tolerance. |
| `max_delta` | Largest physically plausible change in total inspections between two polls, including expected variation in read timing. Example value is 100. Validate against cycle time and parallel nests. |
| `minimum_inspections` | Minimum count for classifying one completed window. Choose this with Quality based on throughput. |
| `baseline_percent`, `critical_percent` | Approved historical rate and critical threshold in percent. Enter `0.5` for half a percent. The example uses `0.5` and `2.0`. |

The example limits are for demonstration. They have no authority over line stops, safety checks, critical defect handling or product disposition.

## 5. Verify the counts

Run the two-read check in the same terminal. It opens no web dashboard. Enter the account password at the hidden prompt and the key passphrase at the second prompt. Press Enter for the second prompt only when IT has provisioned an unencrypted key. Never pass passwords on the command line.

**Windows PowerShell**

```powershell
.\.venv\Scripts\python.exe -m plc --config "$config" --check
```

**Linux or macOS**

```sh
.venv/bin/python -m plc --config "$config" --check
```

The terminal prints two time-stamped readings and the change between them, then exits. Compare both readings against the HMI or historian over matching boundaries. During idle time a zero change is valid if timestamps stay fresh. For moving lines, use a synchronized historian extract when manual observations would be ambiguous.

**Worked example for a complete monitoring window**

| Value | Start | End | Change |
|---|---:|---:|---:|
| First-pass inspections | 10,000 | 10,200 | 200 |
| First-pass rejects | 50 | 54 | 4 |

The rejection rate for that window is **4 ÷ 200 × 100 = 2.00%**. Dividing 54 by 10,200 would describe the cumulative history instead. Verify rates over several comparable windows, including known rejects from approved historical or lab data. Never introduce a defective part or force a production counter to test an alarm.

Before relying on any reading, use the [acceptance checklist](plc-checklist.md). Treat unexplained count mismatches as a reason to pause the trial.

## 6. Monitor one station

Run the same command without `--check`.

**Windows PowerShell**

```powershell
.\.venv\Scripts\python.exe -m plc --config "$config"
```

**Linux or macOS**

```sh
.venv/bin/python -m plc --config "$config"
```

Open [the station monitor](http://127.0.0.1:8765/) on the same computer. Check **OPC UA · Read only**, then **Reading counters** and the last valid read time. The source label identifies the selected mode. It does not establish that data is healthy.

The first valid pair establishes a starting point. The current window reports changes so far. The first poll at or after the target duration closes a window. With the example settings, wait about five minutes. The dashboard shows the most recent 24 completed windows. UTC times refer to the local reader's observation time. The browser refreshes the local display every second. Additional tabs do not create more PLC reads.

| Display | Meaning |
|---|---|
| Baseline captured | A valid pair arrived. There is no completed rate yet. |
| Idle | No inspections took place. The rate is undefined. |
| Low volume | An interval contains too few inspections to classify. Follow the site reaction plan regardless of the displayed rate. |
| Critical | The unrounded rejection rate reaches or exceeds the configured critical percentage and the volume minimum is met. |
| Warning | Below the critical threshold, the rate exceeds the upper three-sigma p-chart limit for the configured baseline and sample size. |
| Normal | No configured rate rule fired. This is not a product release decision. |
| Data gap | The reader cannot establish a reliable current rate. Earlier rows remain historical. |

The pilot shares the [demo rate rules](design.md) with configurable thresholds and a volume check. It keeps records in memory only. There is no email delivery, electronic sign-off, persistent incident history, machine control or automatic transfer to the demonstration library. Always use the existing escalation process. A failure code or traceability feed would be needed to select the correct failure tree automatically.

## 7. Troubleshooting

| Symptom | Check with the responsible team |
|---|---|
| Python or `asyncua` missing | Use the virtual environment's executable and have IT verify the pinned dependency installation. |
| Browser cannot connect | Check the terminal, exact printed address and port. Open it on the PC running the program. Do not expose the local web server to the plant network. |
| Endpoint, session or certificate error | Have IT check the approved endpoint, policy, certificates, application URIs, trust and clocks. Keep signing, encryption and certificate checks enabled. |
| User access denied | Confirm the dedicated identity and two read permissions with the server administrator. Do not substitute an administrator account. |
| Bad, uncertain or stale data | Check source quality, timestamp refresh on unchanged counts, namespace mapping and upstream gateway health. |
| Counter reset, rollover or implausible change | Verify reset boundaries, tag definitions, cycle rate and paired updates. The reader discards the incomplete interval and establishes a fresh baseline on the next valid pair. |
| Long gap or disconnected session | A gap longer than twice the polling interval plus one second discards the partial window. A session failure stops collection. Correct the issue and restart manually. There is no backfill. |
| HMI rate differs | Check for retests, OK-only counts, mixed variants, defect counts, different interval boundaries or independent counter resets. |
| All windows show low volume | Have Quality review the window length against throughput. A low-volume result provides no classification. |

## 8. Stop and remove access

Press **Ctrl+C** in the terminal. Confirm the browser reports a lost connection and the server administrator sees the session close. Stopping clears the in-memory history. Keep any required trial records in the approved plant system. Ask IT to remove temporary access, trust entries and local files according to site policy when the trial ends.

The prototype has no control output to restore. Production controls, existing quality alerts and release decisions remain with plant staff throughout the trial.
