import layout from '../src/lines.json';
export { layout };
import type { Plan, Trace } from './plan';
export type Mode = {
  context?: string;
  name: string;
  key: string;
  defect: string;
  base: number;
  paths: string[][];
  options: string[][];
  question: string;
  instruction: string;
};
export type Point = {
  trace?: Trace;
  record?: string;
  engine?: string;
  at: number;
  n: number;
  r: number;
  status: string;
  source: string;
};
export type Rule = { to: string; cc: string; manager: string; enabled: boolean };
export type Station = {
  trace: Trace;
  id: string;
  line: number;
  op: number;
  mode: number;
  rule: Rule;
  samples: Point[];
};
export type Job = {
  id: number;
  case: number;
  event: string;
  at: number;
  station: string;
  to: string;
  cc: string;
  subject: string;
  body: string;
  tree: string;
  transport: string;
  status: string;
  error: string;
  attempts: number;
};
export type RecordData = {
  owner: string;
  hold: string;
  cause: string;
  branch: number;
  evidence: string;
  action: string;
  check: string;
  lesson: string;
  reviewer: string;
  trial?: { n: number; r: number; follow: number; rejects: number; notes: string; checks: boolean[] };
};
export type Case = {
  tree?: Mode;
  id: number;
  station: number;
  severity: string;
  due: number;
  escalated: boolean;
  work: RecordData;
  stage: number;
  attempts: RecordData[];
  events: { at: number; label: string }[];
  signals: Point[];
  transport: string;
  route: Rule;
};
export type Data = {
  mqtt?: boolean;
  user?: { email: string; role: string };
  plant: {
    plan: Plan;
    cases: Case[];
    stations: Station[];
    jobs: Job[];
    revision: number;
    audit: { at: number; station: string; rule: Rule }[];
    run: null | {
      mqtt?: string | null;
      problem?: string | null;
      station: number;
      step: number;
      n: number;
      r: number;
      incident: number | null;
      running: boolean;
    };
  };
  modes: Mode[];
  admin: boolean;
  sender?: string;
  now: number;
  delay: number;
  sandbox: string;
};
export type Command = (body: Record<string, unknown>) => Promise<{ id?: number; label?: string }>;
export const stages = [
  'Acknowledge',
  'Containment',
  'Investigation',
  'Corrective action',
  'Validation',
  'Quality review',
  'Closed',
];
export const line = (n: number) => layout.lines[n - 1].name;
export const inc = (n: number) => 'INC-' + String(n).padStart(4, '0');
export const kb = (n: number) => inc(n).replace('INC', 'KB');
export const fmt = (n: number) => n.toLocaleString('en-US');
export const rate = (p: Pick<Point, 'n' | 'r'>) => (p.n ? (100 * p.r) / p.n : NaN);
export const pct = (n: number) => (Number.isFinite(n) ? n.toFixed(2) + '%' : '—');
export const time = (s: number) => new Date(1000 * s).toLocaleTimeString('en-GB', { hour12: false });
export const last = (s: Station) =>
  s.samples.at(-1) ?? ({ at: 0, n: 0, r: 0, status: 'No data', source: 'Awaiting inspection' } as Point);
export function save(name: string, value: unknown) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(
    value instanceof Blob
      ? value
      : new Blob([typeof value === 'string' ? value : JSON.stringify(value, null, 2)], {
          type: name.endsWith('json') ? 'application/json' : 'text/plain',
        }),
  );
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
export function exportCSV(stations: Station[]) {
  save(
    'inspections.csv',
    [
      'line,operation,station,utc,inspections,rejects,percent,status,source,checkpoint,parameter,revision,critical_percent,baseline_percent,lower,upper,unit,tree,tree_version,record,engine',
      ...stations.flatMap((s) =>
        s.samples.map((x) =>
          [
            x.trace?.lineName ?? s.trace.lineName,
            'OP' + (x.trace?.point.op ?? s.op),
            s.id,
            new Date(x.at * 1000).toISOString(),
            x.n,
            x.r,
            rate(x).toFixed(3),
            x.status,
            x.source,
            x.trace?.point.checkpoint,
            x.trace?.point.name,
            x.trace?.version,
            x.trace?.point.critical,
            x.trace?.point.base,
            x.trace?.point.low,
            x.trace?.point.high,
            x.trace?.point.unit,
            x.trace?.treeKey,
            x.trace?.treeVersion,
            x.record,
            x.engine,
          ]
            .map((v) => '"' + String(v ?? '').replaceAll('"', '""') + '"')
            .join(','),
        ),
      ),
    ].join('\r\n'),
  );
}
export async function request(url: string, body?: unknown) {
  const r = await fetch('/api/' + url, {
    method: body ? 'POST' : 'GET',
    headers: { 'x-iqmrs': '1', 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!r.ok) throw Object.assign(new Error((await r.text()) || 'Service unavailable.'), { status: r.status });
  return url.startsWith('mail/') ? r.blob() : r.json();
}
