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
export function initial(index: number): Data {
  const end = now();
  const stations = layout.points.map(({ mode, line, op }, i) => {
    const m = catalog[mode];
    return {
      mode,
      line,
      op,
      id: m.code + '-0' + line,
      rule: { to: 'Line owner', cc: m.name + ' specialist', manager: 'Quality manager', enabled: false },
      samples: Array.from({ length: 24 }, (_, k) => ({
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
    plant: { stations, cases: [], jobs: [], audit: [], revision: 0, run: null },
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
export function windowReading(d: Data, spike: boolean) {
  const s = d.plant.stations[0],
    m = modes[s.mode],
    i = spike ? recipe.windowSeconds : 0;
  const p = point(
    recipe.rejectsPerTick.slice(i, i + recipe.windowSeconds).reduce((a, b) => a + b, 0),
    now(),
    m.base,
  );
  s.samples = [...s.samples.slice(-23), p];
  if (p.status === 'Critical' && !d.plant.cases.length) {
    const c: Case = {
      id: 45,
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
    m = modes[s.mode],
    c = d.plant.cases[0];
  const subject = `[IQMRS DEMO] ${line(s.line)} OP${s.op} / ${s.id} / ${event}`;
  const body = [
    'IQMRS · Management demonstration',
    subject,
    '',
    event === 'Test'
      ? 'Your Gmail connection is working.'
      : [
          inc(c.id) + ' · ' + m.defect,
          '16 of 400 inspections rejected (4.00%). Critical limit 2.00%.',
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
    index: layout.points.findIndex((p) => p.line === s.line && p.mode === s.mode),
    subject,
    body,
    tree: event === 'Test' ? '' : decisionText(m),
  };
}
export function advance(d: Data, stage: number, v: any) {
  const c = d.plant.cases[0],
    s = d.plant.stations[0],
    m = modes[s.mode],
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
      } else s.samples.push({ ...point(0, now(), m.base), n: follow, source: 'Validation follow-up' });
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
