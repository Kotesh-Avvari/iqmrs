'use strict';
const {
  modes,
  phases,
  colors,
  lines,
  fmtLine,
  fmtClock,
  rate,
  last,
  upper,
  level,
  seed,
  advance,
  simulate,
  criteria,
  progress,
  attachment,
} = Quality;
const el = (id) => document.getElementById(id);
const app = el('app'),
  overlay = el('overlay');
const esc = (v) =>
  String(v ?? '').replace(
    /[<>&'"]/g,
    (ch) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&#39;', '"': '&quot;' })[ch],
  );
const num = (v) => v.toLocaleString('en-US'),
  percent = (n) => n.toFixed(2) + '%';
const icon = (name, size = 17) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;
const button = (action, label, kind = 'plain', ico = '', more = '') =>
  `<button type="button" class="btn ${kind}" data-action="${action}" ${more}>${ico ? icon(ico) : ''}${label}</button>`;
const pill = (status, color = status) =>
  `<span class="pill ${color.toLowerCase()}">${esc(status)}</span>`;
const opts = (entries, selected) =>
  entries
    .map(
      ([key, title]) =>
        `<option value="${esc(key)}" ${key == selected ? 'selected' : ''}>${esc(title)}</option>`,
    )
    .join('');
const chooser = (id, items, selected, ico = '', text = id) =>
  `<div class="select">${ico ? icon(ico) : ''}<select aria-label="${text}" id="${id}">${opts(items, selected)}</select>${icon('ChevronDown', 15)}</div>`;
const storeKey = 'iqmrs-demo-v1';
let data,
  temporary = false;
try {
  data = JSON.parse(localStorage.getItem(storeKey)) || seed();
} catch {
  data = seed();
  temporary = true;
}
let page = 'home',
  line = 0,
  mode = 'leak',
  range = 12,
  filter = 'All',
  cid = '',
  path = '',
  toastId;
const openCases = () => data.cases.filter((c) => c.stage < 6);
const current = () => data.cases.find((c) => c.id === cid);
const station = (id) => data.stations.find((s) => s.id === id);
const count = (items) => items.reduce((sum, x) => ({ n: sum.n + x.n, r: sum.r + x.r }), { n: 0, r: 0 });
const score = (c) =>
  (c.severity === 'Critical' ? 10 : 0) + (c.escalated ? 2 : 0) + (c.stage === 0 ? 1 : 0);
const priority = (items) => items.slice().sort((a, b) => score(b) - score(a) || b.created - a.created);
const checkpointOpts = Object.entries(modes).map(([k, m]) => [k, m.name]);
function toast(s) {
  clearTimeout(toastId);
  el('toast').textContent = s;
  el('toast').classList.add('show');
  toastId = setTimeout(() => el('toast').classList.remove('show'), 3400);
}
function save() {
  if (run) return; // Rehearsals never overwrite the saved manual demo.
  try {
    localStorage.setItem(storeKey, JSON.stringify(data));
  } catch {
    temporary = true;
  }
}
function download(name, body, type = 'text/plain') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([body], { type }));
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}
function header() {
  const nav = [
    ['home', 'LayoutDashboard', 'Overview'],
    ['cases', 'ClipboardList', 'Incidents'],
    ['library', 'BookOpen', 'Knowledge base'],
  ];
  return `<header><div class="wrap top">
  <button class="brand" data-action="home"><svg width="35" height="36" viewBox="0 0 38 38" fill="none"><path d="M5 23V11L19 3L33 11V27L19 35L10 30" stroke="#6ccaff" stroke-width="3.1" stroke-linecap="round" stroke-linejoin="round"/><path d="M2 21H11L16 13L21 26L25 18H35" stroke="white" stroke-width="2.8" stroke-linejoin="round" stroke-linecap="round"/></svg>IQMRS</button>
  <nav>${nav.map(([id, ico, label]) => `<button data-action="${id}" class="${id === (page === 'detail' ? 'cases' : page) ? 'active' : ''}">${icon(ico, 18)}${label}${id === 'cases' ? `<b>${openCases().length}</b>` : ''}</button>`).join('')}</nav>
  <div class="tools"><button class="demo" data-action="guide"><i></i>Offline demo</button>
  ${button('guide', '', 'icon', 'CircleHelp', 'aria-label="Demo guide" title="Demo guide"')}
  ${run ? '' : button('reset', '', 'icon', 'RotateCcw', 'aria-label="Reset demo" title="Reset demo"')}
  <div class="avatar" title="Quality engineer · demo role">QE</div></div></div></header>`;
}
function title(name, sub, buttons = '') {
  return `<div class="title"><div><h1>${name}</h1><div class="subtitle">${sub}</div></div><div class="actions">${buttons}</div></div>`;
}
const clock = () => `${icon('Clock3', 15)} ${fmtClock(data.now)} demo time`;
function spark(values, col, areaId) {
  const hi = Math.max(...values),
    lo = Math.min(...values);
  const points = values.map((n, i) => [
    (i * 100) / (values.length - 1),
    30 - ((n - lo) / (hi - lo || 1)) * 25,
  ]);
  const d = 'M' + points.map((p) => p.join(' ')).join(' L');
  return `<svg class="spark" viewBox="-2 0 105 37" aria-hidden="true"><defs><linearGradient id="${areaId}" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${col}" stop-opacity=".22"/><stop offset="1" stop-color="${col}" stop-opacity=".01"/></linearGradient></defs><path d="${d} V37 H0 Z" fill="url(#${areaId})"/><path d="${d}" stroke-linejoin="round" stroke-linecap="round" stroke="${col}" fill="none" stroke-width="2.1"/></svg>`;
}
function stats(stations, cases) {
  const series = Array.from({ length: 12 }, (_, i) => count(stations.map((s) => s.samples.at(i - 12))));
  const a = series.at(-1);
  const critical = cases.filter((c) => c.severity === 'Critical').length;
  const items = [
    ['Inspections', num(a.n), 'ScanLine', '#265eea', 'Latest sample', series.map((x) => x.n)],
    ['Rejected units', num(a.r), 'PackageX', '#d9464d', 'First pass', series.map((x) => x.r)],
    ['Rejection rate', percent(rate(a)), 'Activity', '#0a9686', 'Across checkpoints', series.map(rate)],
    [
      'Open incidents',
      cases.length,
      'Siren',
      '#8053d3',
      `${critical} critical, ${cases.length - critical} warning`,
    ],
  ];
  return `<div class="stats">${items.map(([name, v, ic, col, label, arr], i) => `<section style="--col:${col}" class="stat"><div><div class="row">${icon(ic, 19)}${name}</div><strong>${v}</strong><small>${label}</small></div>${arr ? spark(arr, col, 'stat' + i) : `<div class="rings" style="--portion:${cases.length ? (100 * critical) / cases.length : 0}%;--rest:${cases.length ? '#eda623' : '#dae3ee'}"></div>`}</section>`).join('')}</div>`;
}
function chart(stations) {
  const ss = stations.filter((s) => s.mode === mode),
    curves = ss.map((s) => s.samples.slice(-range));
  const compact = innerWidth <= 560,
    W = compact ? 360 : 760,
    H = compact ? 188 : 234,
    R = W - 31,
    L = compact ? 36 : 43,
    B = H - 30,
    T = 18;
  const max = Math.max(5, Math.ceil(Math.max(...curves.flat().map(rate)) / 5) * 5);
  const X = (i) => L + ((R - L) * i) / (range - 1),
    Y = (v) => B - ((B - T) * v) / max;
  const axis = Array.from(
    { length: 6 },
    (_, i) =>
      `<line x1="${L}" x2="${R}" y1="${Y((max * i) / 5)}" y2="${Y((max * i) / 5)}" stroke="#e2e9f1"/><text x="${L - 12}" y="${Y((max * i) / 5) + 4}" text-anchor="end">${(max * i) / 5}%</text>`,
  ).join('');
  const times = curves[0]
    .map(
      (p, i) =>
        `<text class="${i % 2 === 0 ? 'even' : 'odd'}" x="${X(i)}" y="${H - 6}" text-anchor="middle">${fmtClock(p.t % 1440)}</text>`,
    )
    .join('');
  const paths = curves
    .map((curve, i) => {
      const color = colors[ss[i].line - 1],
        vals = curve.map(rate),
        pts = vals.map((v, j) => `${X(j)},${Y(v)}`).join(' ');
      return `${!i ? `<polygon points="${L},${B} ${pts} ${R},${B}" fill="url(#wash)"/>` : ''}
      <polyline points="${pts}" fill="none" stroke="${color}" stroke-width="2.8" stroke-linejoin="round" stroke-linecap="round"/>
      ${vals.map((v, j) => `<circle cx="${X(j)}" cy="${Y(v)}" r="${j === range - 1 ? 4.8 : 3.1}" fill="${color}" stroke="white" stroke-width="1.3"/>`).join('')}`;
    })
    .join('');
  return `<section class="chart"><div class="split"><h2>Rejection trend</h2><div class="actions">${chooser('mode', checkpointOpts, mode, '', 'Trend checkpoint')}${chooser(
    'range',
    [
      [12, 'Last 6 hours'],
      [6, 'Last 3 hours'],
    ],
    range,
    '',
    'Time range',
  )}</div></div>
  <div class="legend">${ss.map((s) => `<span style="--dot:${colors[s.line - 1]}">${fmtLine(s.line)}</span>`).join('')}<span class="dash">Critical limit (2%)</span></div>
  <div class="plot" id="plot"><svg role="img" aria-label="${modes[mode].name} rejection rates by line over ${range} samples" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
  <defs><linearGradient id="wash" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#2865fa" stop-opacity=".19"/><stop offset="1" stop-color="#2865fa" stop-opacity=".015"/></linearGradient></defs>
  ${axis}${times}<line x1="${L}" x2="${R}" y1="${Y(2)}" y2="${Y(2)}" stroke="#e85962" stroke-width="1.6" stroke-dasharray="6 5"/>${paths}
  ${curves[0].map((p, j) => `<rect data-pt="${j}" x="${X(j) - (R - L) / (range - 1) / 2}" y="0" height="${H - 24}" width="${(R - L) / (range - 1)}" fill="transparent"/>`).join('')}</svg><aside id="tip" hidden></aside></div></section>`;
}
function featured(c) {
  if (!c && run)
    return `<section class="feature"><h2>Priority incident</h2><div class="blank">${icon('CircleCheck', 40)}<h3>No open incidents${line ? ' on this line' : ''}</h3>${data.cases[0]?.stage === 6 ? 'Quality approved the lesson for reuse.' : 'The simulator monitors Line 01 at LT-01.'}</div></section>`;
  if (!c)
    return `<section class="feature"><h2>Priority incident</h2><div class="blank">${icon('CircleCheck', 40)}<h3>No open incidents</h3>Use a sample to test a new alert.</div>${button('simulate', 'Simulate spike', 'primary wide', 'Activity')}</section>`;
  const m = modes[c.mode],
    x = c.signals.at(-1);
  return `<section class="feature"><div class="split"><h2>Priority incident</h2>${pill(c.severity)}</div>
  <div class="signal"><span class="alerticon ${c.severity.toLowerCase()}">${icon('TriangleAlert', 23)}</span>
  <div><h3>${m.defect}</h3><div class="meta">${fmtLine(c.line)} <b>·</b> ${m.name} <b>·</b> ${c.id}</div></div></div>
  <div class="metrics"><div><small>Rejection rate</small><strong class="red">${percent(rate(x))}</strong></div><div><small>Baseline</small><strong>${percent(m.base)}</strong></div><div><small>Rejected</small><strong>${x.r} <em>/ ${num(x.n)}</em></strong></div></div>
  <div class="deadline">${icon('Clock3', 16)}${c.stage ? phases[c.stage] : c.escalated ? 'Escalated to Quality manager' : 'Acknowledge by ' + fmtClock(c.deadline)}
  ${button('mail:' + c.id, 'Email preview', 'link', 'Mail')}</div>
  ${button('open:' + c.id, 'Open incident ' + icon('ArrowRight', 18), 'primary wide')}</section>`;
}
function monitor(stations) {
  const status = (s) => level(modes[s.mode], last(s)),
    rank = { Normal: 2, Warning: 1, Critical: 0 };
  const rows = stations
    .filter((s) => filter === 'All' || status(s) === filter)
    .sort((a, b) => rank[status(a)] - rank[status(b)]);
  return `<section class="monitor"><div class="split"><h2>Checkpoint monitor <span class="count">${rows.length}</span></h2>
  <div class="actions">${chooser('status', [['All', 'All statuses'], ...['Critical', 'Warning', 'Normal'].map((s) => [s, s])], filter, 'ListFilter', 'Status filter')}${button('csv', 'Export CSV', 'plain', 'Download')}</div></div>
  <div class="scroll"><table><thead><tr>${['Assembly line', 'Checkpoint', 'Inspected', 'Rejected', 'Rejection rate', 'Baseline', 'Trend', 'Status', ''].map((t) => `<th>${t}</th>`).join('')}</tr></thead>
  <tbody>${rows
    .map((s) => {
      const x = last(s),
        m = modes[s.mode],
        st = status(s);
      const color = st === 'Critical' ? '#df434d' : st === 'Warning' ? '#da8b0e' : '#0ba38a';
      return `<tr data-action="station:${s.id}"><td><div class="row"><span class="lineDot" style="background:${colors[s.line - 1]}"></span>${fmtLine(s.line)}</div></td><td>${m.name} <small>${s.id}</small></td><td>${num(x.n)}</td><td>${num(x.r)}</td><td style="color:${st === 'Normal' ? 'inherit' : color}"><b>${percent(rate(x))}</b></td><td>${percent(m.base)}</td><td>${spark(s.samples.slice(-12).map(rate), color, 'sp' + s.id)}</td><td>${pill(st)}</td><td>${button('station:' + s.id, '', 'icon', 'ChevronRight', `aria-label="View ${s.id}"`)}</td></tr>`;
    })
    .join(
      '',
    )}</tbody></table></div>${!rows.length ? '<div class="empty">No checkpoints match this selection.</div>' : ''}</section>`;
}
function home() {
  const stations = data.stations.filter((s) => !line || s.line === line);
  const cases = priority(openCases().filter((c) => !line || c.line === line));
  return (
    title(
      'Quality overview',
      `${icon('Factory', 16)} Plant 01 <i></i> Assembly <i></i> ${clock()}`,
      chooser(
        'line',
        [[0, 'All lines'], ...lines.map((l) => [l, fmtLine(l)])],
        line,
        'Factory',
        'Line filter',
      ) +
        (run
          ? ''
          : button('plc', 'PLC simulator', 'primary', 'CirclePlay') +
            button('simulate', 'Simulate spike', 'plain', 'Activity')),
    ) +
    stats(stations, cases) +
    `<div class="pair">${chart(stations)}${featured(cases[0])}</div>` +
    monitor(stations)
  );
}
function listCases() {
  const rows = [...priority(openCases()), ...data.cases.filter((c) => c.stage === 6).reverse()];
  return (
    title(
      'Incidents',
      `${openCases().length} open <i></i> ${clock()}`,
      run
        ? ''
        : button('tick', 'Advance 10 min', 'plain', 'ClockArrowUp') +
            button('simulate', 'Simulate spike', 'primary', 'Activity'),
    ) +
    `<section class="records">${rows.length ? '' : '<div class="empty">No incidents yet. The first abnormal window will open a case.</div>'}${rows
      .map(
        (c) => `<button data-action="open:${c.id}" class="case">
  <div class="row">${pill(c.stage === 6 ? 'Closed' : c.severity)} <b>${c.id}</b></div>
  <div><h3>${modes[c.mode].defect}</h3><small>${fmtLine(c.line)} · ${modes[c.mode].name} · ${c.station}</small></div>
  <div><small>Stage</small><b>${c.escalated && !c.stage ? 'Escalated' : phases[c.stage]}</b></div><div><small>${c.stage ? 'Owner' : 'Due by'}</small>${esc(c.owner || fmtClock(c.deadline))}</div>${icon('ChevronRight')}</button>`,
      )
      .join('')}</section>`
  );
}
const field = (label, key, value = '', placeholder = '', rows = 2) =>
  `<label>${label}<textarea maxlength="1200" required name="${key}" rows="${rows}" placeholder="${esc(placeholder)}">${esc(value)}</textarea></label>`;
function info(s) {
  return `<div class="info">${icon('Info', 18)}<div>${s}</div></div>`;
}
const check = (key, label) =>
  `<label class="check"><input type="checkbox" name="${key}"><span>${esc(label)}</span></label>`;
function article(a) {
  return `<details class="lesson"><summary><div><span class="tag">${a.id} &nbsp; / &nbsp; ${modes[a.mode].name}</span><h3>${esc(a.cause)}</h3></div>${icon('ChevronDown')}</summary>
  ${facts([
    ['Evidence', a.evidence],
    ['Corrective action', a.action],
    ['Validation', a.checks],
    ['Results', a.result],
    ['Lesson learnt', a.lesson],
    ['Demo approval', a.approver + ' · ' + a.source],
  ])}
  ${a.source.startsWith('INC-') ? button('open:' + a.source, 'View incident', 'link', 'ArrowUpRight') : ''}</details>`;
}
function library() {
  return (
    title(
      'Knowledge base',
      `Approved examples and lessons from closed incidents`,
      button('json', 'Export library', 'plain', 'Download'),
    ) +
    `<section class="records"><div class="split"><h2>Lessons learnt <span class="count">${data.articles.length}</span></h2><label class="search">${icon('Search')}<input type="search" id="find" placeholder="Search lessons" aria-label="Search lessons"></label></div>
  <div id="articles">${data.articles.map(article).join('')}</div></section>`
  );
}
const facts = (pairs) =>
  `<dl>${pairs
    .filter((a) => a[1])
    .map(([label, value]) => `<dt>${esc(label)}</dt><dd>${esc(value)}</dd>`)
    .join('')}</dl>`;
function stageForm(c) {
  const m = modes[c.mode],
    p = m.paths[path];
  const titleBar = (h, fill = false) =>
    `<div class="split"><h2>${h}</h2>${fill ? button('fill', 'Use example', 'link', 'ClipboardPen') : ''}</div>`;
  const next = (label) =>
    `<div class="end"><button class="btn primary" type="submit">${label} ${icon('ArrowRight')}</button></div>`;
  const warning = c.priorAttempts.length
    ? `<p class="red">Review the previous attempt before confirming a cause again.</p>`
    : '';
  switch (c.stage) {
    case 0:
      return (
        titleBar('Acknowledge the alert') +
        `<p>Assign a responder to coordinate containment and document the investigation.</p>` +
        `<label>Incident owner<select name="owner">${opts(['Quality engineer', 'Line supervisor', 'Process engineer', 'Maintenance lead'].map((x) => [x, x]))}</select></label>` +
        info(
          c.escalated
            ? 'The acknowledgement deadline passed. The simulated email thread now includes the Quality manager.'
            : `If the alert is still open at ${fmtClock(c.deadline)}, the Quality manager joins the simulated email thread.`,
        ) +
        `<div class="end split">${button('tick', 'Advance 10 min', 'plain', 'ClockArrowUp')}<button class="btn primary">Acknowledge ${icon('Check')}</button></div>`
      );
    case 1:
      return (
        titleBar('Record containment', true) +
        `<p>Use the site control plan to identify the affected window, isolate suspect material and record the hold reference.</p>` +
        field(
          'Containment record',
          'containment',
          '',
          'Describe the scope of the hold and who verified it.',
          3,
        ) +
        next('Start investigation')
      );
    case 2:
      return (
        titleBar('Failure tree', !!p) +
        warning +
        `<p>${m.instruction}</p>
      <div class="question">${icon('GitFork', 20)}${m.question}</div><div class="paths">${m.paths.map((v, i) => `<button type="button" data-action="branch:${i}" aria-pressed="${i == path && path !== ''}" class="branch"><b>${v[0]}</b>${v[1]} ${icon('ChevronRight')}</button>`).join('')}</div>
      ${button('branch:new', 'Record a new cause', 'link', 'Plus')}` +
        (path === 'new'
          ? field('New cause', 'cause') +
            field('Proposed corrective action', 'action') +
            field('Specific validation check and acceptance criteria', 'checks')
          : p
            ? `<div class="hypothesis"><small>Possible cause</small><h3>${p[2]}</h3><p>${p[3]}</p></div>`
            : '') +
        (path !== ''
          ? field(
              'Evidence supporting this cause',
              'evidence',
              '',
              'Record what confirmed the mechanism and ruled out alternatives.',
              3,
            ) + next('Confirm cause')
          : '')
      );
    case 3:
      return (
        titleBar('Corrective action tree') +
        facts([
          ['Confirmed cause', c.cause],
          ['Evidence', c.evidence],
        ]) +
        `<p>Choose an action and its validation check, or record a different solution. Follow the approved site procedure.</p>
      <div class="question">${icon('GitFork', 20)}Which action did the team take?</div>
      <div class="paths"><button type="button" data-action="option:primary" aria-pressed="true" class="branch"><b>Suggested action</b></button>
      <button type="button" data-action="option:other" aria-pressed="false" class="branch"><b>${c.option ? 'Alternative action' : 'New action'}</b></button></div>` +
        field('Corrective action taken', 'action', c.proposal, '', 3) +
        field('Action-specific validation check', 'checks', c.checks) +
        next('Review validation plan')
      );
    case 4:
      return (
        titleBar('Validation plan', true) +
        facts([['Action taken', c.action]]) +
        info(
          'Example acceptance rule only. Verify all four checks. Both trial and follow-up samples require at least 200 inspections and zero rejects. A failed check sends the incident back for investigation. A pass adds the follow-up sample to the dashboard and advances the demo by 30 minutes.',
        ) +
        criteria(c)
          .map((item, i) => check('ok' + i, item))
          .join('') +
        `<div class="inputs"><label>Trial inspections<input name="n" min="1" max="1000000" type="number" required></label><label>Trial rejects<input name="r" type="number" min="0" max="1000000" required></label></div>` +
        `<div class="inputs"><label>Follow-up inspections<input name="follow" type="number" min="1" max="1000000" required></label><label>Follow-up rejects<input name="followRejects" type="number" min="0" max="1000000" required></label></div>` +
        field('Test results and follow-up evidence', 'results') +
        next('Evaluate results')
      );
    case 5:
      return (
        titleBar('Quality review', true) +
        summary(c) +
        field(
          'Lesson for the next investigation',
          'lesson',
          '',
          'What should another shift check first?',
        ) +
        `<label>Quality reviewer<input type="text" name="approver" maxlength="90" required placeholder="Reviewer name or role"></label>` +
        check(
          'approved',
          'I approve this simulated case and its lesson for reuse. This action does not release material.',
        ) +
        `<div class="end split">${button('return', 'Return to investigation', 'plain', 'Undo2')}<button class="btn primary">Approve &amp; close ${icon('Check')}</button></div>`
      );
    default:
      return (
        titleBar('Closed incident') +
        summary(c) +
        facts([
          ['Lesson learnt', c.lesson],
          ['Reviewed by', c.approver],
        ]) +
        button('library', 'View knowledge base', 'primary', 'BookOpen')
      );
  }
}
function summary(c) {
  return facts([
    ['Containment', c.containment],
    ['Confirmed cause', c.cause],
    ['Evidence', c.evidence],
    ['Action', c.action],
    [
      'Validation',
      c.result &&
        `${c.result.r} of ${c.result.n} trial rejects and 0 of ${c.result.follow} follow-up rejects. ${c.result.results}`,
    ],
  ]);
}
function detail() {
  const c = current(),
    m = modes[c.mode],
    x = c.signals[0];
  const refs = data.articles.filter((a) => a.mode === c.mode && a.source !== c.id);
  return (
    button('cases', 'All incidents', 'link back', 'ArrowLeft') +
    title(
      m.defect,
      `${pill(c.stage === 6 ? 'Closed' : c.severity)} ${c.id} <i></i>${fmtLine(c.line)} <i></i>${m.name} ${c.station}`,
      button('report', 'Export report', 'plain', 'Download') +
        button('mail:' + c.id, 'Email thread', 'plain', 'Mail'),
    ) +
    `<section class="steps">${phases
      .slice(0, 6)
      .map(
        (v, i) =>
          `<div class="${i === c.stage ? 'here' : c.stage > i ? 'past' : ''}"><span>${c.stage > i ? icon('Check', 14) : i + 1}</span>${v}</div>`,
      )
      .join('')}</section>
    <div class="pair work"><div><section class="form"><form id="record">${stageForm(c)}</form></section>
    <section class="records mini"><h2>Related lessons</h2>${refs.map(article).join('')}</section></div>
    <div><section class="side"><h2>Alert details</h2>${facts([
      ['Signal source', c.plc?.source],
      ['First signal', `${fmtClock(c.created)} · ${x.r} of ${num(x.n)} rejected`],
      ['Rate at alert', `${percent(rate(x))} vs ${percent(m.base)} baseline`],
      ['Signals', String(c.signals.length)],
      ['Owner', c.owner || 'Awaiting acknowledgement'],
      ['Response due', !c.stage ? fmtClock(c.deadline) : ''],
    ])}${button('tree:' + c.id, 'Download failure tree', 'link', 'GitBranch')}</section>
    <section class="side"><h2>Incident history</h2><div class="history">${c.events
      .slice()
      .reverse()
      .map(
        (e) =>
          `<div>${icon(e.mail ? 'Mail' : 'CircleCheck', 16)}<span>${esc(e.title)}</span><small>${fmtClock(e.time)}</small></div>`,
      )
      .join('')}</div></section>
    ${c.priorAttempts
      .map(
        (a) =>
          `<section class="side"><h2>${a.reason}</h2>${facts([
            ['Cause', a.cause],
            ['Action', a.action],
            ['Trial', a.n && a.r + ' rejects in ' + a.n],
            ['Follow-up', a.follow && a.followRejects + ' rejects in ' + a.follow],
            ['Unmet checks', a.missed?.join(' ')],
            ['Result', a.results || a.result?.results],
          ])}</section>`,
      )
      .join('')}</div></div>`
  );
}
function render(scroll = false) {
  el('toast').classList.remove('show');
  app.innerHTML =
    header() +
    `<main class="wrap">${simulatorPanel()}${{ home, cases: listCases, detail, library }[page]()}<footer>${icon('FlaskConical', 15)} Offline edition. For sign-in, saved cases and Gmail, launch IQMRS 2.0 from the README. This file sends no email. ${temporary ? 'Session storage unavailable.' : ''}</footer></main>`;
  document.title = app.querySelector('h1').innerText + ' · IQMRS';
  if (scroll) window.scrollTo(0, 0);
}
function modal(title, body) {
  overlay.innerHTML = `<div class="split"><h2>${title}</h2>${button('dismiss', '', 'icon', 'X', 'aria-label="Close"')}</div>${body}`;
  if (!overlay.open) overlay.showModal();
}
function mail(c) {
  const x = c.signals[0],
    m = modes[c.mode];
  const to = `Quality engineer, ${fmtLine(c.line)} supervisor`;
  const cc = `Process engineering, Maintenance${c.escalated ? ', Quality manager' : ''}`;
  const subject = `[DEMO] ${c.id} / ${fmtLine(c.line)} / ${m.defect}`;
  let request = `Please acknowledge by ${fmtClock(c.deadline)}, follow the site containment plan and review the attached failure tree.`;
  if (c.stage === 6) request = 'Quality approved the lesson and closed the simulated incident.';
  else if (c.stage)
    request =
      'The owner acknowledged the alert. See the latest incident record for the investigation status.';
  else if (c.escalated)
    request =
      'Acknowledgement is overdue. Please confirm ownership now, follow the site containment plan and review the attached failure tree.';
  const content = `${c.plc ? c.plc.source + ' · ' : ''}${m.name} (${c.station}) recorded ${x.r} rejects in ${num(x.n)} inspections at ${fmtClock(c.created)}. The rejection rate was ${percent(rate(x))} against a ${percent(m.base)} baseline.\n\n${request}`;
  return { to, cc, subject, content };
}
function thread(c) {
  const { to, cc, subject, content } = mail(c);
  modal(
    'Email preview',
    `<div class="preview"><small>Simulation only. No mail has been sent.</small><h3>${subject}</h3>${facts(
      [
        ['To', to],
        ['Cc', cc],
      ],
    )}
  ${c.plc && !c.stage ? `<div class="info${c.escalated ? ' overdue' : ''}">${icon('BellRing')}<span>${c.escalated ? 'Deadline missed. The Quality manager has joined the thread.' : simulatorGuide(c)}</span></div>` : ''}
  <p>${content}</p>${button('tree:' + c.id, c.station + '-failure-tree.txt', 'plain', 'Paperclip')}
  <div class="history">${c.events
    .filter((e) => e.mail)
    .map(
      (e) => `<div>${icon('Mail', 16)}<span>${e.title}</span><small>${fmtClock(e.time)}</small></div>`,
    )
    .join('')}</div></div>
  <div class="end">${button('eml:' + c.id, 'Save email with attachment', 'primary', 'Download')}</div>`,
  );
}
function exportMail(c) {
  const { to, cc, subject, content } = mail(c),
    sep = 'iqmrs-example-' + c.id;
  const roles = (s) =>
    s
      .split(', ')
      .map((v) => v.toLowerCase().replaceAll(' ', '.') + '@example.invalid')
      .join(', ');
  const encode = (s) =>
    btoa(unescape(encodeURIComponent(s)))
      .match(/.{1,76}/g)
      .join('\r\n');
  const message = [
    'From: IQMRS Demo <quality@example.invalid>',
    'To: ' + roles(to),
    'Cc: ' + roles(cc),
    'Subject: ' + subject,
    'MIME-Version: 1.0',
    `Content-Type: multipart/mixed; boundary="${sep}"`,
    '',
    '--' + sep,
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: base64',
    '',
    encode(
      content +
        '\n\n' +
        c.events
          .filter((e) => e.mail)
          .map((e) => fmtClock(e.time) + ' ' + e.title)
          .join('\n'),
    ),
    '--' + sep,
    'Content-Type: text/plain; charset=utf-8',
    `Content-Disposition: attachment; filename="${c.station}-failure-tree.txt"`,
    'Content-Transfer-Encoding: base64',
    '',
    encode(attachment(c)),
    '--' + sep + '--',
    '',
  ].join('\r\n');
  download(c.id + '.eml', message, 'message/rfc822');
}
function sampleDialog(id) {
  const target =
    id ||
    data.stations.find(
      (s) =>
        s.mode === mode && (!line || s.line === line) && !openCases().some((c) => c.station === s.id),
    )?.id ||
    data.stations.find((s) => s.mode === mode && (!line || s.line === line)).id;
  modal(
    'Simulate a new sample',
    `<form id="sample"><p>Advance the clock 30 minutes. The other checkpoints will receive typical samples. An overdue incident will escalate once.</p>
    <label>Checkpoint<select name="station">${opts(
      data.stations.map((s) => [s.id, fmtLine(s.line) + ' / ' + modes[s.mode].name + ' / ' + s.id]),
      target,
    )}</select></label>
    <div class="inputs"><label>Inspections<input name="n" type="number" value="1200" min="1" max="1000000" required></label>
    <label>Rejected units<input name="r" type="number" value="48" min="0" max="1000000" required></label></div>
    <div id="outcome"></div><div class="end"><button class="btn primary">Run simulation ${icon('Play')}</button></div></form>`,
  );
  forecast();
}
function forecast() {
  const f = el('sample'),
    m = modes[station(f.elements.station.value).mode];
  const x = { n: +f.elements.n.value, r: +f.elements.r.value };
  try {
    const st = level(m, x);
    el('outcome').innerHTML =
      `<div class="split"><b>${percent(rate(x))} rejection rate</b>${pill(st)}</div><p>Warning above ${percent(upper(m, x.n))}. Critical at 2.00% or more.</p>`;
  } catch (e) {
    el('outcome').textContent = e.message;
  }
}
function examples(c) {
  const f = el('record');
  const map = {
    1: {
      containment: `Production isolated the output from ${c.station} since the last verified check. Quality verified the hold under demo record H-024.`,
    },
    2: { evidence: modes[c.mode].paths[path]?.[4] },
    4: {
      n: 200,
      r: 0,
      follow: 200,
      followRejects: 0,
      results:
        'All reference checks met the demo plan. Quality reviewed the held stock. The next sample of 200 showed no recurrence.',
    },
    5: {
      lesson: `Check for this mechanism on similar stations. ${c.checks}`,
      approver: 'Quality lead (demo)',
    },
  };
  for (const [k, v] of Object.entries(map[c.stage])) f.elements[k].value = v;
  if (c.stage === 4) f.querySelectorAll('[type=checkbox]').forEach((el) => (el.checked = true));
}
function stationDetail(id) {
  const s = station(id),
    m = modes[s.mode],
    x = last(s),
    c = openCases().find((c) => c.station === id);
  modal(
    `${fmtLine(s.line)} / ${m.name}`,
    `<p>${id} · Latest inspection window ending ${fmtClock(x.t)}</p>
  ${facts([
    ['Rate', percent(rate(x))],
    ['Inspection count', num(x.n)],
    ['First-pass rejects', num(x.r)],
    ['Baseline', percent(m.base)],
    ['Warning above', percent(upper(m, x.n))],
    ['Critical at', '2.00%'],
  ])}
  <div class="end split">${run ? '' : button('simulate:' + id, 'Add sample', 'plain', 'Plus')}${c ? button('open:' + c.id, 'Open ' + c.id, 'primary', 'ArrowRight') : button('focus:' + id, 'View trend', 'primary', 'Activity')}</div>`,
  );
}
function navigate(dest) {
  page = dest;
  path = '';
  overlay.close();
  render(true);
}
document.addEventListener('click', (e) => {
  const target = e.target.closest('[data-action]');
  if (!target) return;
  el('toast').classList.remove('show');
  const [action, id] = target.dataset.action.split(':');
  const c = id ? data.cases.find((c) => c.id === id) : current();
  switch (action) {
    case 'home':
    case 'cases':
    case 'library':
      navigate(action);
      break;
    case 'open':
      cid = id;
      navigate('detail');
      break;
    case 'dismiss':
      overlay.close();
      break;
    case 'station':
      stationDetail(id);
      break;
    case 'focus':
      line = station(id).line;
      mode = station(id).mode;
      navigate('home');
      break;
    case 'plc':
      enterSimulator();
      break;
    case 'plc-start':
      enterSimulator(true);
      break;
    case 'plc-replay':
    case 'plc-exit':
      if (data.cases.length) {
        const restart = action === 'plc-replay';
        modal(
          restart ? 'Restart the simulator?' : 'Exit the simulator?',
          `<p>This clears the rehearsal and its lessons. Your saved manual demo stays intact.</p><div class="end">${button('dismiss', 'Cancel')}${restart ? button('plc-start', 'Restart simulator', 'primary') : button('plc-close', 'Exit simulator', 'primary')}</div>`,
        );
      } else if (action === 'plc-exit') exitSimulator();
      else enterSimulator(true);
      break;
    case 'plc-close':
      exitSimulator();
      break;
    case 'simulate':
      sampleDialog(id);
      break;
    case 'mail':
      thread(c);
      break;
    case 'eml':
      exportMail(c);
      break;
    case 'tree':
      download(c.station + '-failure-tree.txt', attachment(c));
      break;
    case 'report':
      download(c.id + '.json', JSON.stringify({ simulation: true, ...c }, null, 2), 'application/json');
      break;
    case 'json':
      download('lessons.json', JSON.stringify(data.articles, null, 2), 'application/json');
      break;
    case 'csv': {
      const rows = [
        'line,station,checkpoint,sample_end,inspected,rejected,rejection_percent,baseline_percent,status',
      ];
      data.stations
        .filter(
          (s) =>
            (!line || line === s.line) && (filter === 'All' || filter === level(modes[s.mode], last(s))),
        )
        .forEach((s) => {
          const m = modes[s.mode];
          for (const x of s.samples)
            rows.push(
              [
                fmtLine(s.line),
                s.id,
                m.name,
                fmtClock(x.t),
                x.n,
                x.r,
                rate(x).toFixed(3),
                m.base,
                level(m, x),
              ].join(','),
            );
        });
      download('checkpoint-history.csv', rows.join('\r\n'), 'text/csv');
      break;
    }
    case 'branch':
      path = id;
      el('record').innerHTML = stageForm(current());
      break;
    case 'option': {
      const item = current();
      const [actionText, checkText] =
        id === 'primary'
          ? [item.proposal, modes[item.mode].paths.find((v) => v[0] === item.path)?.[6] || item.checks]
          : item.option || ['', ''];
      el('record').elements.action.value = actionText;
      el('record').elements.checks.value = checkText;
      el('record')
        .querySelectorAll('.branch')
        .forEach((item) => item.setAttribute('aria-pressed', item === target));
      break;
    }
    case 'fill':
      examples(c);
      break;
    case 'tick': {
      const owner = document.querySelector('#record [name=owner]')?.value;
      advance(data, 10);
      save();
      render();
      if (owner) el('record').elements.owner.value = owner;
      toast('Demo time advanced to ' + fmtClock(data.now));
      break;
    }
    case 'return':
      c.priorAttempts.push({
        cause: c.cause,
        action: c.action,
        result: c.result,
        reason: 'Quality requested further review',
      });
      c.events.push({ time: data.now, title: 'Quality returned the case for investigation' });
      c.stage = 2;
      c.result = null;
      save();
      path = '';
      render(true);
      break;
    case 'reset':
      modal(
        'Reset the demo?',
        `<p>This replaces all local demo activity and saved lessons with the original sample data.</p><div class="end">${button('dismiss', 'Cancel')}${button('restart', 'Reset demo', 'primary', 'RotateCcw')}</div>`,
      );
      break;
    case 'restart':
      data = seed();
      line = 0;
      mode = 'leak';
      filter = 'All';
      range = 12;
      save();
      navigate('home');
      break;
    case 'guide':
      modal(
        'How to run the demo',
        `<p>${run ? 'Start the simulator and wait for the leak-test spike. Each four-second window represents 30 demo minutes. After the alert, ten seconds stand in for ten minutes. The dashboard pauses the feed during investigation.' : 'IQMRS monitors first-pass rejection rates at 12 simulated checkpoints. Select PLC simulator for an automatic run, or use the sample incidents for manual practice.'}</p>
      <ol><li>Open the priority incident. Preview the email and its failure tree. ${run ? 'Wait for the countdown to see the Quality manager added.' : 'Advance 10 minutes to show the escalation.'}</li>
      <li>Acknowledge and record containment. Choose <b>Pass</b> on the reference check to investigate seal damage.</li>
      <li>Use the example evidence, review the action and test the validation plan. Try one reject to show a failed trial.</li>
      <li>Approve the successful case, then find it in the knowledge base. Reset to rehearse again.</li></ol>
      ${info('A critical signal starts at 2%. Below that, a warning uses the upper three-sigma limit for the sample size. The limits, timings and checks are illustrative.')}
      <p>Use synthetic data only. ${run ? 'Export any results before you restart, reload or exit the simulator.' : 'Records stay in this browser when local storage is available.'}</p>
      <div class="end">${button('dismiss', 'Got it', 'primary', 'Check')}</div>`,
      );
      break;
  }
});
document.addEventListener('change', (e) => {
  const { id, value } = e.target;
  if (id === 'mode') mode = value;
  else if (id === 'range') range = +value;
  else if (id === 'line') {
    line = +value;
    filter = 'All';
  } else if (id === 'status') filter = value;
  else return;
  render();
});
document.addEventListener('input', (e) => {
  if (e.target.id === 'find') {
    const q = e.target.value.toLowerCase().trim();
    const a = data.articles.filter((a) =>
      (Object.values(a).join(' ') + ' ' + modes[a.mode].name).toLowerCase().includes(q),
    );
    el('articles').innerHTML =
      a.map(article).join('') || '<div class="empty">No matching lessons.</div>';
  } else if (e.target.closest('#sample')) forecast();
});
document.addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target,
    o = Object.fromEntries(new FormData(f));
  if ('follow' in o) {
    o.follow = Number(o.follow);
    o.followRejects = Number(o.followRejects);
  }
  if ('n' in o) {
    o.n = Number(o.n);
    o.r = Number(o.r);
  }
  f.querySelector('.error')?.remove();
  try {
    if (f.id === 'sample') {
      const c = simulate(data, o.station, o.n, o.r);
      mode = station(o.station).mode;
      line = 0;
      filter = 'All';
      save();
      navigate('home');
      toast(
        c
          ? `${c.id} ${c.signals.length > 1 ? 'updated' : 'opened'} · ${c.severity}`
          : 'Normal sample. No new incident.',
      );
    } else {
      const c = current(),
        prev = c.stage;
      progress(data, c, { ...o, path });
      path = '';
      save();
      render(true);
      if (c.stage === 6) toast('Lesson published to the knowledge base');
      if (prev === 4 && c.stage === 2) toast('Validation failed. Investigation reopened.');
    }
  } catch (err) {
    const error = document.createElement('p');
    error.className = 'error red';
    error.setAttribute('role', 'alert');
    error.textContent = err.message;
    f.querySelector('.end').before(error);
    error.scrollIntoView({ block: 'nearest' });
  }
});
document.addEventListener('pointermove', (e) => {
  const tip = el('tip');
  if (!tip) return;
  const j = e.target.dataset.pt;
  if (j === undefined) {
    tip.hidden = true;
    return;
  }
  const ss = data.stations.filter((s) => s.mode === mode && (!line || s.line === line));
  const pt = (s) => s.samples.at(Number(j) - range);
  tip.innerHTML =
    '<b>' +
    fmtClock(pt(ss[0]).t) +
    '</b>' +
    ss
      .map(
        (s) => `<div class="split"><span>${fmtLine(s.line)}</span><b>${percent(rate(pt(s)))}</b></div>`,
      )
      .join('');
  tip.hidden = false;
  const left = e.clientX - el('plot').getBoundingClientRect().left;
  tip.style.left = Math.max(0, left + (left + 175 < el('plot').clientWidth ? 14 : -158)) + 'px';
});
if (pythonFeed || location.hash === '#plc') enterSimulator();
else render();

matchMedia('(max-width:560px)').addEventListener('change', () => {
  if (page === 'home') render();
});
