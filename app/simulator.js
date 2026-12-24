'use strict';

// Both sources expose cumulative counters and completed windows. Only the
// simulator-enabled server adds the feed marker to the dashboard.
const pythonFeed = document.body.dataset.plcFeed === 'python';
const feedName = pythonFeed ? 'Python PLC simulator' : 'Built-in PLC simulator';
let run = null;

function builtInFeed() {
  const { initialInspected, initialRejected, inspectionsPerTick, rejectsPerTick, windowSeconds } =
    plcScenario;
  let inspected = initialInspected,
    rejected = initialRejected,
    tick = 0;
  let baseN = inspected,
    baseR = rejected;
  return () => {
    const rows = [];
    if (tick) {
      inspected += inspectionsPerTick;
      rejected += rejectsPerTick[(tick - 1) % rejectsPerTick.length];
      if (tick % windowSeconds === 0) {
        rows.push({ start: tick - windowSeconds, end: tick, n: inspected - baseN, r: rejected - baseR });
        baseN = inspected;
        baseR = rejected;
      }
    }
    tick++;
    return { current: { inspected, rejected }, rows };
  };
}

function pythonSimulator() {
  let session, cursor, gaps;
  return async (signal) => {
    const response = await fetch('/api/simulator', { cache: 'no-store', mode: 'same-origin', signal });
    if (!response.ok) throw Error('Simulator unavailable');
    const sample = await response.json();
    const age = Date.now() - Date.parse(sample.last_good);
    const { inspected, rejected } = sample.current ?? {};
    if (
      sample.simulated !== true ||
      sample.station !== plcScenario.station ||
      sample.window !== plcScenario.windowSeconds ||
      !sample.session ||
      !['reading', 'baseline'].includes(sample.status) ||
      !Number.isSafeInteger(inspected) ||
      !Number.isSafeInteger(rejected) ||
      rejected < 0 ||
      rejected > inspected ||
      !Number.isFinite(age) ||
      Math.abs(age) > 3500
    )
      throw Error('Missing or stale reading');
    // Remember the latest completed window on Start to ignore old alerts.
    if (!session) {
      session = sample.session;
      gaps = sample.gaps;
      cursor = sample.rows[0]?.end;
      return { current: sample.current, rows: [] };
    }
    if (session !== sample.session || gaps !== sample.gaps) throw Error('Data gap');
    const rows = [];
    for (const row of sample.rows.slice().reverse()) {
      if (cursor && Date.parse(row.end) <= Date.parse(cursor)) continue;
      if (
        (cursor && row.start !== cursor) ||
        !(Date.parse(row.end) > Date.parse(row.start)) ||
        Date.parse(row.end) > Date.parse(sample.last_good) ||
        row.n < sample.minimum
      )
        throw Error('Incomplete window');
      rows.push(row);
      cursor = row.end;
    }
    return { current: sample.current, rows };
  };
}

function stopFeed() {
  clearTimeout(run?.timer);
  run?.controller?.abort();
}

function enterSimulator(start = false) {
  stopFeed();
  run = {
    original: run?.original ?? data,
    status: start ? 'reading' : 'ready',
    read: pythonFeed ? pythonSimulator() : builtInFeed(),
    windows: [],
  };
  data = seed({ rehearsal: true });
  line = 0;
  mode = 'leak';
  range = 12;
  filter = 'All';
  cid = '';
  navigate('home');
  if (start) readSimulator(run);
}

function exitSimulator() {
  stopFeed();
  data = run.original;
  run = null;
  line = 0;
  mode = 'leak';
  filter = 'All';
  range = 12;
  cid = '';
  navigate('home');
}

// The receiver stops at the first alert so later cycles cannot interrupt RCA.
async function readSimulator(active) {
  active.controller = new AbortController();
  const timeout = setTimeout(() => active.controller.abort(), 3000);
  try {
    const { current, rows } = await active.read(active.controller.signal);
    if (run !== active) return;
    active.counters = current;
    for (const row of rows) {
      const severity = level(modes.leak, row);
      // The Python source runs continuously. Start the story on a fresh normal window.
      if (active.windows.length === 0 && severity !== 'Normal') continue;
      active.windows.push(row);
      const c = simulate(data, plcScenario.checkpoint, row.n, row.r);
      if (c) {
        active.status = 'alert';
        c.plc = {
          source: feedName,
          timeUnits: pythonFeed ? 'UTC' : 'elapsed seconds',
          windows: active.windows,
        };
        c.events.unshift({
          time: c.created,
          title: `${feedName} · ${row.r} rejects in ${row.n} inspections`,
        });
        active.due = Date.now() + (c.deadline - c.created) * 1000;
        line = 0;
        mode = 'leak';
        filter = 'All';
        render();
        countdown(active, c);
        return;
      }
    }
    if (rows.length && page === 'home') render();
    else refreshFeed();
    active.timer = setTimeout(() => readSimulator(active), pythonFeed ? 500 : 1000);
  } catch {
    if (run !== active) return;
    active.status = 'error';
    active.counters = null;
    refreshFeed();
  } finally {
    clearTimeout(timeout);
  }
}

function countdown(active, c) {
  if (run !== active || c.stage || c.escalated) return;
  if (Date.now() >= active.due) {
    const owner = document.querySelector('#record [name=owner]')?.value;
    advance(data, c.deadline - data.now);
    render();
    if (owner) el('record').elements.owner.value = owner;
    if (overlay.open && overlay.querySelector('.preview')) thread(c);
    toast('Acknowledgement overdue · Quality manager added to the email preview');
    return;
  }
  for (const seconds of document.querySelectorAll('.plc-seconds'))
    seconds.textContent = Math.ceil((active.due - Date.now()) / 1000);
  active.timer = setTimeout(() => countdown(active, c), 250);
}

function simulatorGuide(c) {
  if (run.status === 'ready')
    return 'Start a clean run. Watch the leak test cross the 2.00% critical limit.';
  if (run.status === 'error')
    return 'Feed interrupted. Check the local simulator, then retry. No alert was generated.';
  if (!c)
    return run.windows.length
      ? 'Normal window received. Watching the 2.00% critical limit.'
      : 'Waiting for a normal window. Critical limit 2.00%.';
  if (!c.stage && !c.escalated) {
    const seconds = Math.max(0, Math.ceil((run.due - Date.now()) / 1000));
    return `Quality manager joins in <b class="plc-seconds">${seconds}</b>s unless acknowledged.`;
  }
  return [
    'Escalated to the Quality manager. Review the email and acknowledge.',
    'Record the hold and identify the affected material.',
    'Choose a failure tree branch and record the evidence.',
    'Review the corrective action and its specific check.',
    'Evaluate the trial and follow-up results.',
    'Record the lesson and complete the simulated Quality review.',
    'Case closed. Find the approved lesson in the knowledge base.',
  ][c.stage];
}

function simulatorPanel() {
  if (!run) return '';
  const c = data.cases[0],
    x = run.windows.at(-1);
  const text = { ready: 'Ready', reading: 'Reading', alert: 'Captured', error: 'Disconnected' }[
    run.status
  ];
  let control = '';
  if (run.status === 'ready' || run.status === 'error')
    control = button(
      'plc-start',
      run.status === 'ready' ? 'Start simulator' : 'Retry',
      'primary',
      'Play',
    );
  else if (c && page !== 'detail' && c.stage !== 6)
    control = button('open:' + c.id, 'Open incident', 'primary', 'ArrowRight');
  else if (c?.stage === 6 && page !== 'library')
    control = button('library', 'View lessons', 'primary', 'BookOpen');
  const counts = run.counters
    ? `Totals · ${num(run.counters.inspected)} inspected · ${num(run.counters.rejected)} rejected`
    : 'Cumulative counters';
  return `<div id="plc-panel" class="plc-panel ${run.status}">
    <div class="plc-source">${icon('Radio', 23)}<div><b>${feedName}</b><small>${plcScenario.checkpoint} · Leak test · ${text}</small></div></div>
    <div class="plc-counts"><b>${x ? `${x.r} / ${x.n} rejected · ${percent(rate(x))}` : `${plcScenario.windowSeconds}-second windows`}</b><small>${counts}</small></div>
    <div class="plc-guide">${simulatorGuide(c)}</div>
    <div class="actions">${control}${run.status !== 'ready' ? button('plc-replay', '', 'plain', 'RotateCcw', 'aria-label="Restart simulator" title="Restart simulator"') : ''}${button('plc-exit', 'Exit', 'plain')}</div></div>`;
}

function refreshFeed() {
  el('plc-panel').outerHTML = simulatorPanel();
}
