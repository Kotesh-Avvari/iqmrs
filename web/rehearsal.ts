import { type Plan, traceAt, original, describe, identity } from './plan';
export { original, traceAt, validate, describe, identity } from './plan';
import catalog from '../src/catalog.json';
import recipe from '../plc/scenario.json';
import { type Point, type Case, type RecordData, type Data, layout, line, inc } from './domain';
import { decisionText, type Envelope } from './gmail';
export const modes = catalog;
export const now = () => Math.floor(Date.now() / 1000);
export const limit = (base: number, n: number) =>
  Math.min(100, base + 3 * Math.sqrt((base * (100 - base)) / n));
const point = (r: number, at: number, base: number): Point => ({
  at,
  n: 400,
  r,
  status: r >= 8 ? 'Critical' : r / 4 > limit(base, 400) ? 'Warning' : 'Normal',
  source: 'PLC simulator',
});
export function initial(index: number, plan: Plan = original): Data {
  const end = now();
  const stations = plan.points.map(({ mode, line, op }, i) => {
    const m = catalog[mode];
    return {
      mode,
      line,
      op,
      id: plan.points[i].id,
      trace: traceAt(plan, i),
      rule: { to: 'Line owner', cc: m.name + ' specialist', manager: 'Quality manager', enabled: false },
      samples: Array.from({ length: i < original.points.length ? 24 : 0 }, (_, k) => ({
        trace: traceAt(original, i),
        n: 1000,
        r: Math.min(
          9,
          Math.round(
            6 +
              2.15 * Math.sin(0.62 * k + i * 2.6) +
              1.35 * Math.sin(k * 1.4 + 0.4 * i) +
              0.85 * Math.cos(i * 3.7 + 2.7 * k),
          ),
        ),
        at: end - 300 * (24 - k),
        status: 'Normal',
        source: 'Example history',
      })),
    };
  });
  stations.unshift(...stations.splice(index, 1));
  return {
    plant: { plan, stations, cases: [], jobs: [], audit: [], revision: 0, run: null },
    modes,
    now: now(),
    admin: true,
    delay: 10,
    sandbox: 'Rehearsal',
  };
}
export function note(c: Case, label: string) {
  c.events.push({ at: now(), label });
}
export function windowReading(d: Data, spike: boolean, batch?: { n: number; r: number }) {
  const s = d.plant.stations[0],
    m = modes[s.mode],
    i = spike ? recipe.windowSeconds : 0;
  const p = point(
    recipe.rejectsPerTick.slice(i, i + recipe.windowSeconds).reduce((a, b) => a + b, 0),
    now(),
    m.base,
  );
  const spec = s.trace.point;
  if (batch) {
    p.n = batch.n;
    p.r = batch.r;
    p.source = 'Measurement batch';
    p.engine = 'CPU';
  }
  p.engine ??= 'Counters';
  p.trace = s.trace;
  p.record = crypto.randomUUID();
  const rate = (100 * p.r) / p.n;
  p.status = rate >= spec.critical ? 'Critical' : rate > limit(spec.base, p.n) ? 'Warning' : 'Normal';
  s.samples = [...s.samples.slice(-23), p];
  if (p.status !== 'Normal' && !d.plant.cases.length) {
    const c: Case = {
      id: 45,
      tree: m,
      station: 0,
      stage: 0,
      transport: 'Demo',
      route: s.rule,
      severity: p.status,
      signals: [p],
      events: [],
      work: {} as RecordData,
      attempts: [],
      due: now() + 10,
      escalated: false,
    };
    note(c, 'Alert opened for the line owner and ' + m.name.toLowerCase() + ' specialist');
    d.plant.cases.push(c);
  }
}
export function message(d: Data, event: string): Envelope {
  const s = d.plant.stations[0],
    c = d.plant.cases[0],
    m = c?.tree || modes[s.mode];
  const subject = `[IQMRS DEMO] ${identity(s.trace)} / ${event}`;
  const body = [
    'IQMRS · Management demonstration',
    subject,
    '',
    event === 'Test'
      ? 'Your Gmail connection is working.'
      : [
          inc(c.id) + ' · ' + m.defect,
          c.signals[0].r +
            ' of ' +
            c.signals[0].n +
            ' inspections rejected (' +
            ((100 * c.signals[0].r) / c.signals[0].n).toFixed(2) +
            '%). ' +
            describe(s.trace),
          event === 'Alert'
            ? 'The line owner and ' +
              m.name.toLowerCase() +
              ' specialist should acknowledge and contain the affected lot.'
            : event === 'Escalation'
              ? 'The owner did not respond in 10 seconds. Escalation is due to the quality manager.'
              : 'The quality reviewer approved closure. The lesson is available in the rehearsal library.',
        ].join('\n'),
    '',
    'This simulated PLC event goes only to the connected mailbox. No staff were contacted. No material release is authorized.',
  ].join('\n');
  return {
    event,
    index: d.plant.plan.points.findIndex((p) => p.id === s.id),
    subject,
    body,
    tree: event === 'Test' ? '' : describe(s.trace) + '\n' + decisionText(c.tree || m),
  };
}
export function advance(d: Data, stage: number, v: any) {
  const c = d.plant.cases[0],
    s = d.plant.stations[0],
    m = c.tree || modes[s.mode],
    w = c.work;
  if (!c || stage !== c.stage || stage >= 6) throw Error('This step is already complete.');
  const required = (key: string) => {
    if (!v[key]?.trim()) throw Error('Enter all required information.');
    return v[key].trim();
  };
  let label = [
    'Acknowledged',
    'Contained',
    'Cause confirmed',
    'Action recorded',
    'Validation passed',
    'Lesson approved',
  ][stage];
  let next = stage + 1;
  switch (stage) {
    case 0:
      w.owner = required('owner');
      break;
    case 1:
      w.hold = required('hold');
      break;
    case 2:
      c.work = {
        owner: w.owner,
        hold: w.hold,
        cause: v.branch === 2 ? required('cause') : m.paths[v.branch][2],
        branch: v.branch,
        evidence: required('evidence'),
      } as RecordData;
      break;
    case 3:
      w.action = required('action');
      w.check = required('check');
      break;
    case 4: {
      const { n, r, follow, rejects, checks } = v;
      if (
        ![n, r, follow, rejects].every((x) => Number.isInteger(x) && x >= 0) ||
        !n ||
        !follow ||
        r > n ||
        rejects > follow
      )
        throw Error('Check inspection and rejection counts.');
      w.trial = { n, r, follow, rejects, checks, notes: required('notes') };
      if (n < 200 || follow < 200 || r + rejects !== 0 || checks.length !== 4 || !checks.every(Boolean)) {
        c.attempts.push(structuredClone(w));
        next = 2;
        label = 'Validation failed. Investigation reopened';
      } else
        s.samples.push({
          ...point(0, now(), m.base),
          n: follow,
          trace: c.signals[0].trace,
          record: crypto.randomUUID(),
          source: 'Validation follow-up',
        });
      break;
    }
    case 5:
      if (v.return) {
        c.attempts.push(structuredClone(w));
        next = 2;
        label = 'Review returned to investigation';
      } else {
        if (!v.approved) throw Error('Approve the lesson first.');
        w.lesson = required('lesson');
        w.reviewer = required('reviewer');
      }
  }
  c.stage = next;
  note(c, label);
}
