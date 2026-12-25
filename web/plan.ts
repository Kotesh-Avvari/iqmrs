import layout from '../src/lines.json';
import catalog from '../src/catalog.json';
import type { Mode, Station, Case } from './domain';
export type Line = { name: string; count: number; shape: 'U' | 'Straight' | 'Reverse'; archived: boolean };
export type Parameter = {
  id: string;
  line: number;
  op: number;
  mode: number;
  name: string;
  checkpoint: string;
  rank: number;
  unit: string;
  low: number | null;
  high: number | null;
  critical: number;
  base: number;
  archived: boolean;
};
export type Plan = { version: number; lines: Line[]; points: Parameter[] };
export type Trace = {
  version: number;
  point: Parameter;
  lineName: string;
  treeKey: string;
  treeVersion: number;
};
export type Revision = {
  version: number;
  actor: string;
  reason: string;
  at: number;
  plan: Plan;
  digest: string;
};
export type History = { entries: Revision[]; valid: boolean };
export const original: Plan = {
  version: 1,
  lines: layout.lines.map((l) => ({ ...l, shape: 'U', archived: false })),
  points: layout.points.map((p, rank) => {
    const m = catalog[p.mode];
    return {
      ...p,
      id: m.code + '-0' + p.line,
      name: m.name,
      checkpoint: 'OP' + p.op,
      unit: '',
      rank: p.op * 256 + rank,
      low: null,
      high: null,
      critical: 2,
      base: m.base,
      archived: false,
    };
  }),
};
export function order(plan: Plan) {
  return plan.points
    .map((s, i) => ({ ...s, i }))
    .filter((p) => !p.archived)
    .sort((a, b) => a.line - b.line || a.rank - b.rank || a.op - b.op || a.i - b.i);
}
export function traceAt(plan: Plan, i: number): Trace {
  const point = plan.points[i];
  return {
    version: plan.version,
    point,
    lineName: plan.lines[point.line - 1].name,
    treeKey: catalog[point.mode].key,
    treeVersion: 1,
  };
}
export const limits = (p: Parameter) =>
  'Critical ≥ ' +
  p.critical +
  '% · baseline ' +
  p.base +
  '%' +
  (p.low == null ? '' : ' · ' + p.low + ' to ' + p.high + ' ' + p.unit);
export const identity = (a: Trace) =>
  a.lineName +
  ' OP' +
  a.point.op +
  (a.point.checkpoint === 'OP' + a.point.op ? '' : ' · ' + a.point.checkpoint) +
  ' · ' +
  a.point.name +
  ' · ' +
  a.point.id;
export function describe(a: Trace) {
  return (
    identity(a) +
    ' · ' +
    limits(a.point) +
    ' · configuration v' +
    a.version +
    ' · ' +
    a.treeKey +
    ' tree v' +
    a.treeVersion
  );
}
export function modeFor(s: Station, modes: Mode[], c?: Case) {
  const m = c?.tree || modes[s.mode];
  return { ...m, name: s.trace.point.name, base: s.trace.point.base, context: describe(s.trace) };
}
export function frozen(s: Station, c: Case): Station {
  const trace = c.signals[0]?.trace || s.trace;
  return { ...s, trace, line: trace.point.line, op: trace.point.op, mode: trace.point.mode };
}
const good = (s: string) =>
  typeof s === 'string' &&
  s.trim() === s &&
  !!s &&
  new TextEncoder().encode(s).length <= 60 &&
  !/[\x00-\x1f\x7f]/.test(s) &&
  !/^[-+=@]/.test(s);
const integer = (v: number, a: number, b: number) => Number.isInteger(v) && v >= a && v <= b;
export function validate(plan: Plan, old: Plan) {
  if (plan?.version !== old.version) throw Error('Configuration changed. Reload the latest revision.');
  const fields = (x: object, model: object) =>
    !!x &&
    Object.keys(x).length === Object.keys(model).length &&
    Object.keys(model).every((k) => Object.hasOwn(x, k));
  if (
    !fields(plan, original) ||
    !Array.isArray(plan.lines) ||
    !Array.isArray(plan.points) ||
    !integer(plan.lines.length, old.lines.length, 32) ||
    !integer(plan.points.length, old.points.length, 256)
  )
    throw Error('Retain all slots. Use up to 32 lines and 256 parameter records.');
  const names = new Set<string>(),
    ids = new Set<string>(),
    keys = new Set<string>();
  for (const l of plan.lines) {
    if (
      !fields(l, original.lines[0]) ||
      !good(l.name) ||
      names.has(l.name.toLowerCase()) ||
      !integer(l.count, 1, 64) ||
      !['U', 'Straight', 'Reverse'].includes(l.shape) ||
      typeof l.archived !== 'boolean'
    )
      throw Error('Check unique line names and station counts from 1 to 64.');
    names.add(l.name.toLowerCase());
  }
  for (const [i, p] of plan.points.entries()) {
    if (
      !fields(p, original.points[0]) ||
      !good(p.id) ||
      !/^[a-z0-9][a-z0-9-]{0,47}$/i.test(p.id) ||
      ids.has(p.id.toLowerCase()) ||
      (old.points[i] && old.points[i].id !== p.id)
    )
      throw Error('Each parameter needs a stable, unique ID.');
    ids.add(p.id.toLowerCase());
    if (
      !good(p.name) ||
      !good(p.checkpoint) ||
      !integer(p.line, 1, plan.lines.length) ||
      !integer(p.mode, 0, catalog.length - 1) ||
      !integer(p.op, 1, 64) ||
      !integer(p.rank, 0, 100000) ||
      typeof p.archived !== 'boolean'
    )
      throw Error('Check the parameter name, checkpoint, station and tree.');
    const l = plan.lines[p.line - 1];
    if (!p.archived && (l.archived || p.op > l.count))
      throw Error('Move or archive checks outside the active layout.');
    if (
      !Number.isFinite(p.base) ||
      !Number.isFinite(p.critical) ||
      !(p.base > 0 && p.base < p.critical && p.critical <= 100)
    )
      throw Error('The baseline must be positive and below the critical rate. The maximum rate is 100%.');
    if (
      typeof p.unit !== 'string' ||
      new TextEncoder().encode(p.unit).length > 24 ||
      /[\x00-\x1f\x7f]/.test(p.unit) ||
      !(
        (p.low === null && p.high === null) ||
        (typeof p.low === 'number' &&
          typeof p.high === 'number' &&
          p.low >= -1e12 &&
          p.low < p.high &&
          p.high <= 1e12 &&
          good(p.unit))
      )
    )
      throw Error('Give both tolerance bounds in ascending order and a unit, or leave both bounds blank.');
    if (!p.archived) {
      const key = JSON.stringify([p.line, p.op, p.checkpoint.toLowerCase(), p.name.toLowerCase()]);
      if (keys.has(key)) throw Error('Choose distinct parameter names for this checkpoint.');
      keys.add(key);
    }
  }
  if (
    !keys.size ||
    plan.lines.some((l, i) => !l.archived && !plan.points.some((p) => !p.archived && p.line === i + 1))
  )
    throw Error('Every active line needs at least one parameter.');
}
export function differences(plan: Plan, base?: Plan) {
  if (!base) return ['Initial controlled layout · ' + plan.points.length + ' parameters'];
  const changes: string[] = [];
  function compare(prefix: string, a: object, b?: object) {
    if (!b) {
      changes.push(
        prefix +
          ' added · ' +
          Object.entries(a)
            .filter(([k, v]) => v !== null && v !== '' && v !== false && k !== 'name' && k !== 'id')
            .map(([k, v]) => k + ' ' + v)
            .join(' · '),
      );
      return;
    }
    for (const [key, v] of Object.entries(a))
      if (v !== b[key as keyof typeof b])
        changes.push(prefix + ' · ' + key + '  ' + (b[key as keyof typeof b] ?? '—') + ' → ' + (v ?? '—'));
  }
  plan.lines.forEach((l, i) => compare('Line ' + (i + 1) + ' · ' + l.name, l, base.lines[i]));
  plan.points.forEach((p, i) => compare(p.id + ' · ' + p.name, p, base.points[i]));
  return changes;
}
