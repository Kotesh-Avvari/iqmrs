const test = require('node:test');
const assert = require('node:assert/strict');
const q = require('../app/engine.js');

function act(d, c, inputs) {
  for (const values of inputs) q.progress(d, c, values);
}
const start = [{ owner: 'Quality engineer' }, { containment: 'Demo lot isolated' }];
const plan = [
  { path: '0', evidence: 'Comparison recorded' },
  { action: 'Service completed', checks: 'Trial meets sample plan' },
];
const trial = {
  n: 200,
  r: 0,
  ok0: true,
  ok1: true,
  ok2: true,
  ok3: true,
  follow: 200,
  followRejects: 0,
  results: 'Verified sample',
};
const signoff = { approved: true, approver: 'Quality lead', lesson: 'Add to changeover check' };

test('dashboard and slide counts agree', () => {
  const d = q.seed();
  assert.equal(d.stations.length, 12);
  assert.deepEqual(
    d.cases.map((c) => [c.id, c.station, c.severity]),
    [
      ['INC-0045', 'LT-01', 'Critical'],
      ['INC-0046', 'TQ-03', 'Warning'],
    ],
  );
  assert.equal(
    d.stations.reduce((sum, s) => sum + q.last(s).n, 0),
    13560,
  );
  assert.equal(
    d.stations.reduce((sum, s) => sum + q.last(s).r, 0),
    123,
  );
  for (const s of d.stations)
    for (const x of s.samples.slice(0, -1)) assert.equal(q.level(q.modes[s.mode], x), 'Normal');
});
test('critical includes the limit and statistical warning uses the sample size', () => {
  const m = q.modes.leak;
  assert.equal(q.level(m, { n: 1000, r: 20 }), 'Critical');
  assert.equal(q.level(m, { n: 1000, r: 15 }), 'Warning');
  assert.equal(q.level(m, { n: 200, r: 3 }), 'Normal');
});
test('invalid samples cannot advance time or modify a case', () => {
  const d = q.seed(),
    before = JSON.stringify(d);
  for (const pair of [
    [0, 0],
    [100, 101],
    [100, -1],
    [99, 1.2],
    [NaN, 2],
  ])
    assert.throws(() => q.simulate(d, 'LT-01', ...pair));
  assert.equal(JSON.stringify(d), before);
});
test('overdue alerts escalate only once, acknowledged alerts stay with their owner', () => {
  const d = q.seed(),
    [c, w] = d.cases;
  q.advance(d, 9);
  assert.equal(c.escalated, false);
  q.progress(d, w, start[0]);
  q.advance(d, 1);
  q.advance(d, 100);
  assert.equal(c.escalated, true);
  assert.equal(w.escalated, false);
  assert.equal(c.events.length, 2);
});
test('repeated warning and critical signals share an open case', () => {
  const d = q.seed(),
    w = d.cases[1];
  q.simulate(d, w.station, 1000, 30);
  q.simulate(d, w.station, 1000, 40);
  assert.equal(w.severity, 'Critical');
  assert.equal(w.signals.length, 3);
  assert.equal(d.cases.length, 2);
});
test('every failure mode has two paths with different checks', () => {
  for (const [key, m] of Object.entries(q.modes)) {
    for (const path of [0, 1]) {
      const d = q.seed(),
        c = q.simulate(d, m.code + '-04', 1200, 48);
      assert.equal(c.mode, key);
      act(d, c, [...start, { path, evidence: 'Demo measurements' }]);
      assert.match(q.attachment(c), new RegExp(c.station));
      assert.ok(q.attachment(c).includes(c.cause));
      assert.notEqual(c.checks, c.option[1]);
    }
  }
});
test('failed checks, short samples and a single rejection each reopen investigation', () => {
  for (const override of [{ ok1: false }, { n: 199 }, { r: 1 }, { follow: 199 }, { followRejects: 1 }]) {
    const d = q.seed(),
      c = d.cases[0];
    act(d, c, [...start, ...plan, { ...trial, ...override }]);
    assert.equal(c.stage, 2);
    assert.equal(c.priorAttempts.length, 1);
    assert.ok(c.containment);
    assert.equal(d.articles.length, 3);
  }
});
test('a new signal before sign-off invalidates a passed trial', () => {
  const d = q.seed(),
    c = d.cases[0];
  act(d, c, [...start, ...plan, trial]);
  q.simulate(d, c.station, 1200, 37);
  assert.equal(c.stage, 2);
  assert.equal(c.result, null);
  assert.throws(() => q.progress(d, c, signoff));
});
test('verified alternative creates one reusable record after explicit sign-off', () => {
  const d = q.seed(),
    c = d.cases[0];
  act(d, c, [
    ...start,
    {
      path: 'new',
      cause: 'New failure',
      action: 'First proposal',
      checks: 'Confirm outcome',
      evidence: 'Trial A',
    },
    plan[1],
    trial,
  ]);
  assert.equal(c.alternative, true);
  assert.throws(() => q.progress(d, c, { ...signoff, approved: false }));
  assert.equal(d.articles.length, 3);
  q.progress(d, c, signoff);
  assert.equal(d.articles[0].action, plan[1].action);
  assert.equal(d.articles[0].cause, 'New failure');
  assert.equal(d.articles[0].source, c.id);
  assert.throws(() => q.progress(d, c, signoff));
  assert.notEqual(q.simulate(d, c.station, 100, 9).id, c.id);
});

test('the station monitor can use a site threshold without changing the offline demo', () => {
  const sample = { n: 1000, r: 20 };
  assert.equal(q.level(q.modes.leak, sample, 3), 'Warning');
  assert.equal(q.level(q.modes.leak, sample, 2), 'Critical');
  assert.equal(q.level(q.modes.leak, sample), 'Critical');
});

test('clean PLC rehearsal opens one case at the first abnormal window', () => {
  const d = q.seed({ rehearsal: true });
  const recipe = require('../plc/scenario.json');
  assert.equal(d.cases.length, 0);
  const n = recipe.inspectionsPerTick * recipe.windowSeconds;
  const rejects = (i) =>
    recipe.rejectsPerTick
      .slice(i * recipe.windowSeconds, (i + 1) * recipe.windowSeconds)
      .reduce((total, r) => total + r, 0);
  assert.equal(q.simulate(d, recipe.checkpoint, n, rejects(0)), undefined);
  const c = q.simulate(d, recipe.checkpoint, n, rejects(1));
  assert.equal(d.cases.length, 1);
  assert.equal(c.station, 'LT-01');
  assert.equal(c.severity, 'Critical');
  assert.equal(q.rate(c.signals[0]), 4);
  assert.equal(c.deadline - d.now, 10);
});
