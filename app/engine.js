'use strict';
// Rejection rates are in percentage points. A window includes first-pass inspections only.
const Quality = (() => {
  const modes = {
    leak: {
      name: 'Leak test',
      defect: 'Excessive leakage',
      base: 0.5,
      code: 'LT',
      question: 'Does the known-good reference pass the leak test?',
      instruction:
        'Check the station record for the controlled reference part. A failed reference points to the test system.',
      paths: [
        [
          'Pass',
          'Product',
          'A worn guide pinches the O-ring during seating',
          'Look for matching cuts on the O-ring and a burr on the guide. Verify the damage mechanism in a controlled trial.',
          'Reference passed. The guide burr lined up with a cut in the seal. A controlled comparison reproduced the cut only with the worn guide.',
          'Replace the worn guide under the approved work instruction. Add a guide condition check at changeover.',
          'Inspect trial seals for cuts and verify seating against the drawing.',
        ],
        [
          'Fail',
          'Equipment',
          'A worn fixture seal causes a false leak reading',
          'Check the fixture integrity report and compare the reference result on a verified fixture.',
          'The reference failed on fixture A and passed on B. A fixture isolation test located leakage at the worn seal.',
          'Service the fixture seal under the approved maintenance procedure. Verify the fixture before reuse.',
          'Repeat the fixture integrity check and confirm the leak reading meets the approved limit.',
        ],
      ],
    },
    torque: {
      name: 'Torque check',
      defect: 'Torque out of range',
      base: 0.6,
      code: 'TQ',
      question: 'Does the driver pass the reference check?',
      instruction: 'Consult the torque master record for this driver and product recipe.',
      paths: [
        [
          'Pass',
          'Assembly',
          'A misaligned nest causes cross-threading',
          'Compare seating and thread marks with the fixture alignment report.',
          'The driver passed. An offset nest reproduced the thread marks in the trial. An aligned nest eliminated the interference.',
          'Correct the nest alignment using the approved setup sheet. Add seating verification.',
          'Inspect for thread damage and compare the torque-angle traces with the approved envelope.',
        ],
        [
          'Fail',
          'Tooling',
          'Driver calibration has drifted',
          'Review the reference analyzer certification and repeatability records.',
          'The certified analyzer confirmed repeatable bias on one driver. A substitute driver measured within tolerance.',
          'Remove the affected driver from use and route it for approved calibration.',
          'Check the calibration record and verify the driver over its approved range.',
        ],
      ],
    },
    press: {
      name: 'Press fit',
      defect: 'Insertion force out of range',
      base: 0.4,
      code: 'PF',
      question: 'Does the reference assembly meet the force profile?',
      instruction: 'Compare the reference trace with the approved force versus displacement envelope.',
      paths: [
        [
          'Pass',
          'Material',
          'Oversized bushings increase insertion force',
          'Review dimensional measurements across the affected and comparison lots.',
          'Reference passed. Dimensional checks found oversized bushings. Controlled trials reproduced high force only with those bushings.',
          'Contain the suspect lot, request supplier action and verify replacement stock against the drawing.',
          'Verify incoming dimensions and insertion depth against the approved drawing.',
        ],
        [
          'Fail',
          'Equipment',
          'A worn locator offsets the press tool',
          'Check alignment and locator wear against the approved fixture criteria.',
          'Reference failed. The fixture report confirmed locator wear beyond tolerance. A controlled swap restored alignment.',
          'Restore the locator under the maintenance procedure. Add a wear check to the setup sheet.',
          'Verify locator alignment and review the reference force profile.',
        ],
      ],
    },
  };
  const alternatives = {
    leak: [
      [
        'Fit a qualified spare guide assembly and add a wear check to changeover.',
        'Compare seal seating on the spare guide with the drawing and inspect the trial seals for cuts.',
      ],
      [
        'Route checks to a qualified spare fixture pending repair and requalification of the suspect fixture.',
        'Verify agreement on the approved reference set before using the spare fixture.',
      ],
    ],
    torque: [
      [
        'Use a qualified spare nest and send the original for realignment.',
        'Verify the spare nest against its datum and compare trial torque traces with the approved envelope.',
      ],
      [
        'Use an approved calibrated spare driver while Maintenance services the original.',
        'Check the spare driver against the certified torque master at the approved settings.',
      ],
    ],
    press: [
      [
        'Use a different approved lot after dimensional review and quarantine the suspect lot.',
        'Verify fit and review force traces against the approved profile.',
      ],
      [
        'Qualify a spare tooling set and schedule locator replacement on the original.',
        'Verify the tooling datum and review the reference assembly trace.',
      ],
    ],
  };
  const phases = [
    'Acknowledge',
    'Containment',
    'Investigation',
    'Corrective action',
    'Validation',
    'Quality review',
    'Closed',
  ];
  const colors = ['#2362ed', '#079c8a', '#e89420', '#8855d9'];
  const lines = [1, 2, 3, 4];
  const fmtLine = (n) => `Line 0${n}`;
  const fmtClock = (t) =>
    `${t >= 1440 ? 'Day ' + (Math.floor(t / 1440) + 1) + ' · ' : ''}${String(Math.floor(t / 60) % 24).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
  const rate = ({ n, r }) => (100 * r) / n;
  const last = (s) => s.samples[s.samples.length - 1];
  const upper = (mode, n) => mode.base + 3 * Math.sqrt((mode.base * (100 - mode.base)) / n);
  function level(mode, x, criticalPercent = 2) {
    if (!Number.isSafeInteger(x.n) || !Number.isSafeInteger(x.r) || x.n < 1 || x.r < 0 || x.r > x.n)
      throw Error('Use whole inspection counts and a valid reject quantity.');
    if (rate(x) >= criticalPercent) return 'Critical';
    if (rate(x) > upper(mode, x.n)) return 'Warning';
    return 'Normal';
  }
  function record(data, c, title, mail = false) {
    c.events.push({ time: data.now, title, mail, escalated: c.escalated });
  }
  function detect(data, s) {
    const x = last(s),
      severity = level(modes[s.mode], x);
    if (severity === 'Normal') return;
    const existing = data.cases.find((c) => c.station === s.id && c.stage < 6);
    if (existing) {
      existing.signals.push({ ...x });
      if (existing.severity === 'Warning' && severity === 'Critical') {
        existing.severity = 'Critical';
        existing.deadline = Math.min(existing.deadline, data.now + 10);
        record(data, existing, 'Severity increased to critical', true);
      } else record(data, existing, 'Additional abnormal sample linked to this incident');
      if (existing.stage >= 4) {
        existing.stage = 2;
        existing.priorAttempts.push({
          cause: existing.cause,
          action: existing.action,
          result: existing.result,
          reason: 'New abnormal sample',
        });
        existing.result = null;
        record(data, existing, 'New signal requires reinvestigation', true);
      }
      return existing;
    }
    const c = {
      id: `INC-${String(45 + data.cases.length).padStart(4, '0')}`,
      station: s.id,
      mode: s.mode,
      line: s.line,
      stage: 0,
      created: data.now,
      deadline: data.now + (severity === 'Critical' ? 10 : 15),
      severity,
      escalated: false,
      signals: [{ ...x }],
      events: [],
      priorAttempts: [],
    };
    data.cases.push(c);
    record(data, c, 'Alert prepared with failure tree', true);
    return c;
  }
  function seed({ rehearsal = false } = {}) {
    const data = { now: rehearsal ? 660 : 720, stations: [], cases: [], articles: [] };
    const leakSeries = [
      [5, 7, 6, 4, 8, 6, 5, 7, 9, 10, 13, 48],
      [8, 5, 6, 8, 7, 5, 8, 4, 6, 7, 4, 6],
      [4, 3, 7, 5, 3, 8, 4, 6, 3, 6, 9, 5],
      [3, 6, 3, 6, 5, 3, 6, 8, 5, 4, 6, 8],
    ];
    // The demo starts on the first alerting interval. Earlier observations remain below the limit.
    for (const l of lines) {
      for (const [idx, [key, m]] of Object.entries(modes).entries()) {
        const s = { line: l, mode: key, id: m.code + '-0' + l, samples: [] };
        for (let j = 0; j < 12; j++) {
          let n = key === 'leak' ? 1200 : 1000 + 20 * ((j * 3 + idx * 7 + l * 2) % 10);
          let r =
            key === 'leak'
              ? leakSeries[l - 1][j]
              : Math.round((m.base * n) / 100) + ((j * 3 + idx * 2 + l) % 7) - 3;
          if (rehearsal && j === 11 && key === 'leak' && l === 1) r = 6;
          if (!rehearsal && j === 11 && key === 'torque' && l === 3) r = 16;
          s.samples.push({ t: data.now - 30 * (11 - j), n, r });
        }
        data.stations.push(s);
        detect(data, s);
      }
    }
    for (const [k, m] of Object.entries(modes)) {
      const p = m.paths[1];
      data.articles.push({
        id: 'KB-' + m.code + '-01',
        mode: k,
        cause: p[2],
        action: p[5],
        evidence: p[4],
        checks: p[6],
        lesson: 'Include this check in the setup review. ' + p[3],
        approver: 'Quality lead',
        result: 'Reference checks passed. Trial and follow-up met the sample plan.',
        source: 'Historical example',
      });
    }
    return data;
  }
  function advance(data, minutes) {
    data.now += minutes;
    for (const c of data.cases) {
      if (!c.stage && !c.escalated && data.now >= c.deadline) {
        c.escalated = true;
        record(data, c, 'Acknowledgement overdue. Quality manager added', true);
      }
    }
  }
  function simulate(data, id, n, r) {
    const target = data.stations.find((s) => s.id === id);
    if (!target) throw Error('Choose a checkpoint.');
    level(modes[target.mode], { n, r });
    advance(data, 30);
    let incident;
    for (const [j, s] of data.stations.entries()) {
      const m = modes[s.mode];
      const size = 1000 + 20 * ((j + data.now) % 12);
      const x =
        s === target
          ? { n, r }
          : { n: size, r: Math.round((size * m.base) / 100) + ((j + data.now) % 5) - 2 };
      s.samples.push({ ...x, t: data.now });
      if (s === target) incident = detect(data, s);
    }
    return incident;
  }
  function criteria(c) {
    return [
      c.checks,
      'Confirm that the station correctly classifies both pass and fail references.',
      'Review all held material against the approved disposition record.',
      'Verify no recurrence in the follow-up sample under the demo plan.',
    ];
  }
  function required(x) {
    if (typeof x !== 'string' || !x.trim()) throw Error('Complete all required fields.');
    return x.trim();
  }
  function progress(data, c, input = {}) {
    if (!c || c.stage === 6) throw Error('This case is closed.');
    const labels = [
      'Owner acknowledged the alert',
      'Containment recorded',
      'Cause confirmed with evidence',
      'Corrective action recorded',
      'Validation passed',
      'Quality approved and published the lesson',
    ];
    const stage = c.stage;
    if (stage === 0) c.owner = required(input.owner);
    if (stage === 1) c.containment = required(input.containment);
    if (stage === 2) {
      const path = modes[c.mode].paths[input.path];
      const values = path
        ? [path[2], path[5], path[6]]
        : [required(input.cause), required(input.action), required(input.checks)];
      const evidence = required(input.evidence);
      [c.cause, c.proposal, c.checks] = values;
      c.option = path ? alternatives[c.mode][input.path] : null;
      c.path = path ? path[0] : 'New cause';
      c.evidence = evidence;
      c.action = null;
      c.result = null;
    }
    if (stage === 3) {
      const action = required(input.action),
        checks = required(input.checks);
      c.action = action;
      c.checks = checks;
      c.alternative = action !== c.proposal;
    }
    if (stage === 4) {
      const { n, r } = input;
      level(modes[c.mode], { n, r });
      const results = required(input.results);
      level(modes[c.mode], { n: input.follow, r: input.followRejects });
      const missed = criteria(c).filter((_, i) => !input['ok' + i]);
      const pass =
        n >= 200 && r === 0 && input.follow >= 200 && input.followRejects === 0 && missed.length === 0;
      if (!pass) {
        c.priorAttempts.push({
          cause: c.cause,
          action: c.action,
          n,
          r,
          follow: input.follow,
          followRejects: input.followRejects,
          missed,
          results,
          reason: 'Validation failed',
        });
        record(data, c, 'Validation failed. Containment remains in place', true);
        c.stage = 2;
        return;
      }
      simulate(data, c.station, input.follow, 0);
      c.result = { n, r, results, follow: input.follow, followRejects: 0, checks: criteria(c) };
    }
    if (stage === 5) {
      const lesson = required(input.lesson),
        approver = required(input.approver);
      if (!input.approved || !c.result) throw Error('Quality sign-off and a passed plan are required.');
      c.approver = approver;
      c.lesson = lesson;
      data.articles.unshift({
        id: 'KB-' + c.id.slice(-4),
        mode: c.mode,
        cause: c.cause,
        action: c.action,
        evidence: c.evidence,
        checks: c.result.checks.join(' '),
        lesson,
        approver,
        source: c.id,
        result: `${c.result.r} / ${c.result.n} trial rejects and 0 / ${c.result.follow} follow-up rejects. ${c.result.results}`,
      });
    }
    c.stage++;
    record(data, c, labels[stage], stage === 0 || stage === 5);
  }
  function attachment(c) {
    const m = modes[c.mode];
    return [
      c.id + '   ' + fmtLine(c.line) + '   ' + c.station,
      'SIMULATION ONLY. Use the site-approved plan for plant decisions.',
      m.defect,
      m.question,
      ...m.paths.map(
        (p) =>
          `\n${p[0]} / ${p[1]}\nPossible cause: ${p[2]}\nCheck: ${p[3]}\nIf confirmed: ${p[5]}\nValidation: ${p[6]}`,
      ),
      '\nIf neither fits, document a new cause and obtain an engineering review.',
    ].join('\n');
  }
  return {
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
  };
})();
if (typeof module !== 'undefined') module.exports = Quality;
