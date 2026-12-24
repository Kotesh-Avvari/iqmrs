'use strict';
const el = (id) => document.getElementById(id);
const put = (id, v) => {
  el(id).textContent = v;
};
const fmt = (v) => v.toLocaleString('en-US');
const stamp = (s) => new Date(s).toISOString().slice(0, 19).replace('T', ' ');
const rate = (x) => (x?.n ? Quality.rate(x).toFixed(2) + '%' : '—');

function label(data, x) {
  if (!x.n) return 'Idle';
  if (x.n < data.minimum) return 'Low volume';
  return Quality.level({ base: data.baseline }, x, data.critical);
}

function setStatus(state, message) {
  const names = {
    baseline: 'Baseline captured',
    waiting: 'Connecting',
    reading: 'Reading counters',
    gap: 'Data gap',
  };
  put('status', names[state]);
  el('status').className =
    'pill ' + (state === 'gap' ? 'critical' : state === 'reading' ? 'normal' : 'warning');
  put('message', message);
  el('message').className = 'notice ' + state;
  if (state === 'gap') {
    for (const id of ['total', 'rejected', 'window', 'rate']) put(id, '—');
    put('progress', 'No current data');
    put('counts', 'History only');
  }
}

function render(data) {
  el('demo-link').hidden = !data.simulated;
  put('station', data.station);
  put('source', data.simulated ? 'Simulated counters' : 'OPC UA · Read only');
  put(
    'last',
    data.last_good ? 'Last valid read ' + stamp(data.last_good) + ' UTC' : 'No valid reads yet',
  );
  put('gaps', 'Data gaps  ' + data.gaps);
  put(
    'rule',
    'Window ' +
      data.window +
      ' s. Baseline ' +
      data.baseline +
      '%. Critical at ' +
      data.critical +
      '% or higher. Below ' +
      fmt(data.minimum) +
      ' inspections, the monitor shows the rate without classifying it.',
  );
  const x = data.current;
  const last = data.rows[0];
  if (x) {
    put('total', fmt(x.inspected));
    put('rejected', fmt(x.rejected));
    put('window', fmt(x.r) + ' / ' + fmt(x.n));
    put('progress', 'Rejected / inspected · ' + x.elapsed + ' s');
    put('rate', rate(last));
    put(
      'counts',
      last ? stamp(last.end).slice(11) + ' UTC · ' + label(data, last) : 'Awaiting a full window',
    );
  }
  setStatus(
    data.status,
    data.message + (data.simulated ? ' This practice run uses generated counts.' : ''),
  );
  const rows = data.rows.map((item) => {
    const tr = document.createElement('tr');
    const cell = (text) => {
      const td = tr.insertCell();
      td.textContent = text;
      return td;
    };
    cell(stamp(item.end));
    cell(Math.round((Date.parse(item.end) - Date.parse(item.start)) / 1000) + ' s');
    cell(fmt(item.n));
    cell(fmt(item.r));
    cell(rate(item));
    const bar = cell('');
    if (item.n) {
      const meter = document.createElement('meter');
      meter.max = data.critical * 2;
      meter.high = data.critical;
      meter.optimum = 0;
      meter.value = Quality.rate(item);
      meter.setAttribute('aria-label', 'Rate relative to twice the critical limit');
      bar.append(meter);
    }
    const result = label(data, item);
    const badge = document.createElement('span');
    badge.textContent = result;
    badge.className =
      'pill ' + (result === 'Low volume' || result === 'Idle' ? '' : result.toLowerCase());
    cell('').append(badge);
    return tr;
  });
  el('empty').hidden = Boolean(rows.length);
  el('history').replaceChildren(...rows);
}

async function update() {
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), 4000);
  try {
    const response = await fetch('/api/station', { cache: 'no-store', signal: timeout.signal });
    if (!response.ok) throw Error('Unavailable');
    render(await response.json());
  } catch {
    setStatus('gap', 'Cannot reach the local reader. Check its terminal and restart it if necessary.');
  } finally {
    clearTimeout(timer);
    setTimeout(update, 1000);
  }
}
update();
