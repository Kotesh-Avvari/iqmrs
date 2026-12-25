import { useState, useEffect } from 'react';
import {
  Plus,
  ArrowUp,
  ArrowDown,
  History as Clock,
  Check,
  Archive,
  GitFork,
  Download,
  RotateCcw,
  ShieldCheck,
  Settings2,
} from 'lucide-react';
import {
  type Plan,
  type History,
  type Parameter,
  type Line,
  validate,
  differences,
  order,
  limits,
} from './plan';
import { type Mode, save } from './domain';
import { Tree, Modal } from './ui';
import './configuration.css';

export function Compliance() {
  return (
    <footer className="compliance">
      <div>
        <ShieldCheck />
        IQMRS 2.3 · Quality controls
      </div>
      <span>
        Supports selected ISO 9001:2015 and IATF 16949:2016 controls for change history and traceability.
        Training only. Plant validation required. No certification claimed. No machine control or material
        release.
      </span>
    </footer>
  );
}

export function Configuration({
  plan,
  modes,
  publish,
  audit,
  installed = false,
}: {
  plan: Plan;
  modes: Mode[];
  publish: (p: Plan, reason: string) => Promise<void>;
  audit: () => Promise<History>;
  installed?: boolean;
}) {
  const [base, baseline] = useState(plan),
    [draft, set] = useState(() => structuredClone(plan)),
    [line, choose] = useState(order(plan)[0].line),
    [selected, pick] = useState(order(plan)[0].i),
    [reason, explain] = useState(''),
    [history, show] = useState<History>(),
    [error, fail] = useState(''),
    [busy, wait] = useState(false),
    [modal, view] = useState(''),
    [message, say] = useState('');
  const changes = differences(draft, base),
    dirty = changes.length > 0;
  const l = draft.lines[line - 1],
    p = draft.points[selected];
  const local = draft.points
    .map((x, i) => ({ ...x, i }))
    .filter((t) => t.line === line)
    .sort((a, b) => a.rank - b.rank || a.i - b.i);
  const shown = local.filter((t) => !t.archived),
    index = shown.findIndex((t) => t.i === selected);
  const [operation, focus] = useState(p?.op || 1);
  const stale = base.version !== plan.version;
  useEffect(() => {
    if (!dirty) return;
    function warn(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = true;
    }
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  function edit(f: (d: Plan) => void) {
    const d = structuredClone(draft);
    f(d);
    set(d);
    fail('');
    say('');
  }
  function setLine(change: Partial<Line>) {
    edit((d) => Object.assign(d.lines[line - 1], change));
  }
  const [whole, groupEdit] = useState(false);
  const siblings = (a: Parameter) =>
    p && a.line === line && a.op === p.op && a.checkpoint === p.checkpoint && !a.archived;
  const multi = p && !p.archived && shown.filter(siblings).length > 1;
  function checkpointChange(change: Partial<Parameter>) {
    if (multi && whole) edit((d) => d.points.filter(siblings).forEach((t) => Object.assign(t, change)));
    else update(change);
  }
  function update(change: Partial<Parameter>) {
    edit((d) => Object.assign(d.points[selected], change));
  }
  function select(i: number) {
    groupEdit(false);
    pick(i);
    focus(draft.points[i]?.op || 1);
  }
  function selectLine(n: number) {
    choose(n);
    select(draft.points.findIndex((t) => t.line === n && !t.archived));
  }
  function addLine() {
    const n = draft.lines.length + 1;
    edit((d) => d.lines.push({ name: 'Line ' + n, count: 10, shape: 'U', archived: false }));
    choose(n);
    pick(-1);
    focus(1);
  }
  function add(same = false) {
    const i = draft.points.length,
      op = same && p ? p.op : operation;
    edit((d) =>
      d.points.push({
        id: 'P-' + crypto.randomUUID().slice(0, 10),
        line,
        op,
        mode: 0,
        name: 'Parameter ' + (i + 1),
        rank: Math.max(0, ...d.points.map((x) => x.rank)) + 1,
        checkpoint: same && p ? p.checkpoint : 'Check ' + (i + 1),
        unit: '',
        low: null,
        high: null,
        base: 0.5,
        critical: 2,
        archived: false,
      }),
    );
    groupEdit(false);
    pick(i);
    focus(op);
  }
  function move(delta: number, group = false) {
    const same = (a: Parameter, b: Parameter) => a.checkpoint === b.checkpoint && a.op === b.op;
    const groups: (typeof shown)[] = [];
    for (const t of shown) {
      const g = group && groups.find((a) => same(a[0], t));
      if (g) g.push(t);
      else groups.push([t]);
    }
    const at = groups.findIndex((g) => g.some((t) => t.i === selected));
    if (at < 0 || !groups[at + delta]) return;
    [groups[at], groups[at + delta]] = [groups[at + delta], groups[at]];
    edit((d) => groups.flat().forEach((t, n) => (d.points[t.i].rank = n)));
  }
  function reset() {
    if (dirty && !confirm('Discard unpublished edits and load the current version?')) return;
    groupEdit(false);
    set(structuredClone(plan));
    baseline(plan);
    choose(order(plan)[0].line);
    pick(order(plan)[0].i);
    focus(order(plan)[0].op);
    fail('');
    say('');
    explain('');
  }
  function review() {
    try {
      validate(draft, base);
      fail('');
      view('Publish configuration');
    } catch (e) {
      fail((e as Error).message);
    }
  }
  async function commit() {
    wait(true);
    fail('');
    try {
      await publish(draft, reason.trim());
      const next = { ...draft, version: base.version + 1 };
      set(next);
      baseline(next);
      explain('');
      say('Published revision ' + next.version + '. New inspections use these settings.');
      view('');
    } catch (e) {
      fail((e as Error).message);
      view('');
    } finally {
      wait(false);
    }
  }
  async function historyView() {
    try {
      show(await audit());
      view('Revision history');
    } catch (e) {
      fail((e as Error).message);
    }
  }
  const groupOrder = shown.filter(
    (t, i) => shown.findIndex((x) => x.checkpoint === t.checkpoint && x.op === t.op) === i,
  );
  const gIndex = groupOrder.findIndex((t) => p && t.op === p.op && t.checkpoint === p.checkpoint);
  const selectedMode = modes[p?.mode];
  return (
    <div className="config">
      <div className="between cfgbar">
        <div>
          <h2>Line configuration</h2>
          <small>
            Revision {plan.version} · {dirty ? changes.length + ' unpublished changes' : 'Published settings'}{' '}
            · {installed ? 'Installed server' : 'Shared training team'}
          </small>
        </div>
        <div className="row">
          <button onClick={historyView}>
            <Clock />
            Revision history
          </button>
          <button onClick={reset} disabled={!dirty && !stale}>
            <RotateCcw />
            Reload
          </button>
          <button className="solid" onClick={review} disabled={!dirty || stale || busy}>
            <Check />
            Review & publish
          </button>
        </div>
      </div>
      {stale && (
        <p className="danger" role="alert">
          A new revision is available. Reload before editing.
        </p>
      )}
      {error && (
        <p className="danger" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p className="note" role="status">
          {message}
        </p>
      )}
      <div className="cfggrid">
        <aside>
          <div className="between">
            <b>Production lines</b>
            <button className="quiet" disabled={draft.lines.length >= 32} onClick={addLine}>
              <Plus />
              Add line
            </button>
          </div>
          {draft.lines.map((a, i) => (
            <button
              key={i}
              className="linechoice"
              aria-pressed={i + 1 === line}
              onClick={() => selectLine(i + 1)}
            >
              <strong>{a.name || 'Untitled'}</strong>
              <small>
                {a.archived
                  ? 'Archived'
                  : a.count +
                    ' stations · ' +
                    draft.points.filter((t) => t.line === i + 1 && !t.archived).length +
                    ' parameters'}
              </small>
            </button>
          ))}
          <p className="fine">
            Published changes apply to new inspections. Archived checks keep their history. Resolve affected
            open cases before publishing.
          </p>
        </aside>
        <section>
          <div className="between">
            <h3>{l.name || 'Untitled line'}</h3>
            <button
              className="quiet"
              onClick={() =>
                edit((d) => {
                  d.lines[line - 1].archived = !l.archived;
                  if (!l.archived) for (const t of d.points) if (t.line === line) t.archived = true;
                })
              }
            >
              <Archive />
              {l.archived ? 'Restore line' : 'Archive line'}
            </button>
          </div>
          <div className="cfgfields">
            <label>
              Line name
              <input maxLength={60} value={l.name} onChange={(e) => setLine({ name: e.target.value })} />
            </label>
            <label>
              Station count
              <input
                type="number"
                min="1"
                max="64"
                value={l.count || ''}
                onChange={(e) => setLine({ count: Math.min(64, Math.max(0, Math.floor(+e.target.value))) })}
              />
            </label>
            <label>
              Layout
              <select
                aria-label="Layout"
                value={l.shape}
                onChange={(e) => setLine({ shape: e.target.value as Line['shape'] })}
              >
                <option value="U">U-shaped</option>
                <option>Straight</option>
                <option>Reverse</option>
              </select>
            </label>
          </div>
          <div className="opselect">
            {Array.from({ length: l.count }, (_, i) => (
              <button
                key={i}
                onClick={() => {
                  groupEdit(false);
                  focus(i + 1);
                  pick(shown.find((t) => t.op === i + 1)?.i ?? -1);
                }}
                aria-pressed={operation === i + 1}
                className={shown.some((t) => t.op === i + 1) ? 'monitored' : ''}
              >
                OP{i + 1}
              </button>
            ))}
          </div>
          <div className="between">
            <b>Inspection sequence</b>
            <button
              className="quiet"
              disabled={l.archived || draft.points.length >= 256 || !l.count}
              onClick={() => add()}
            >
              <Plus />
              Add checkpoint at OP{operation}
            </button>
          </div>
          <div className="sequence">
            {local.map((t) => (
              <button key={t.id} aria-pressed={t.i === selected} onClick={() => select(t.i)}>
                <code>OP{t.op}</code>
                <span>
                  {t.name}
                  <small>
                    {t.checkpoint} · {t.id}
                  </small>
                </span>
                <b>{t.archived ? 'Archived' : t.critical + '%'}</b>
              </button>
            ))}
          </div>
          {!local.length && <p>Choose an operation above, then add a checkpoint and its first parameter.</p>}
        </section>
        <section>
          {p ? (
            <>
              <div className="between">
                <h3>Parameter settings</h3>
                <button
                  className="quiet"
                  disabled={l.archived}
                  onClick={() => update({ archived: !p.archived })}
                >
                  {p.archived ? 'Restore parameter' : 'Archive parameter'}
                </button>
              </div>
              <div className="cfgfields">
                <label>
                  Station
                  <select
                    aria-label="Station"
                    value={p.op}
                    onChange={(e) => {
                      focus(+e.target.value);
                      checkpointChange({ op: +e.target.value });
                    }}
                  >
                    {Array.from({ length: Math.max(p.op, l.count) }, (_, i) => (
                      <option key={i} value={i + 1}>
                        OP{i + 1}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="span2">
                  Checkpoint
                  <input
                    maxLength={60}
                    value={p.checkpoint}
                    onChange={(e) => checkpointChange({ checkpoint: e.target.value })}
                  />
                </label>
              </div>
              {multi && (
                <label className="whole">
                  <input type="checkbox" checked={whole} onChange={(e) => groupEdit(e.target.checked)} />
                  Apply station and checkpoint edits to all {shown.filter(siblings).length} grouped parameters
                </label>
              )}
              <label>
                Parameter name
                <input maxLength={60} value={p.name} onChange={(e) => update({ name: e.target.value })} />
              </label>
              <div className="between">
                <label>
                  Failure tree
                  <select
                    aria-label="Failure tree"
                    value={p.mode}
                    onChange={(e) => update({ mode: +e.target.value })}
                  >
                    {modes.map((m, i) => (
                      <option key={m.key} value={i}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </label>
                <button className="quiet" onClick={() => view('Failure tree')}>
                  <GitFork />
                  View tree
                </button>
              </div>
              <div className="cfgfields">
                {(['low', 'high'] as const).map((k, i) => (
                  <label key={k}>
                    {i ? 'Upper limit' : 'Lower limit'}
                    <input
                      type="number"
                      step="any"
                      placeholder="Optional"
                      value={p[k] ?? ''}
                      onChange={(e) => update({ [k]: e.target.value === '' ? null : +e.target.value })}
                    />
                  </label>
                ))}
                <label>
                  Unit
                  <input
                    value={p.unit}
                    maxLength={24}
                    placeholder="e.g. mm"
                    onChange={(e) => update({ unit: e.target.value })}
                  />
                </label>
              </div>
              <div className="two">
                {(['base', 'critical'] as const).map((k, i) => (
                  <label key={k}>
                    {i ? 'Critical rate (%)' : 'Baseline (%)'}
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="any"
                      value={p[k] || ''}
                      onChange={(e) => update({ [k]: +e.target.value })}
                    />
                  </label>
                ))}
              </div>
              <small>
                Values on either tolerance boundary pass. Aggregate counters already include rejects. Warnings
                use a three-sigma upper limit.
              </small>
              <div className="between">
                <b>Move parameter</b>
                <div className="row">
                  {[-1, 1].map((delta) => (
                    <button
                      key={delta}
                      aria-label={delta < 0 ? 'Move parameter up' : 'Move parameter down'}
                      disabled={index < 0 || !shown[index + delta]}
                      onClick={() => move(delta)}
                    >
                      {delta < 0 ? <ArrowUp /> : <ArrowDown />}
                    </button>
                  ))}
                </div>
              </div>
              <div className="between">
                <b>Move checkpoint</b>
                <div className="row">
                  {[-1, 1].map((delta) => (
                    <button
                      key={delta}
                      aria-label={delta < 0 ? 'Move checkpoint up' : 'Move checkpoint down'}
                      disabled={gIndex < 0 || !groupOrder[gIndex + delta]}
                      onClick={() => move(delta, true)}
                    >
                      {delta < 0 ? <ArrowUp /> : <ArrowDown />}
                    </button>
                  ))}
                </div>
              </div>
              <button
                className="quiet"
                disabled={p.archived || draft.points.length >= 256}
                onClick={() => add(true)}
              >
                <Plus />
                Add parameter to checkpoint
              </button>
              <small>Use the same checkpoint name at the same OP to group parameters.</small>
            </>
          ) : (
            <div className="cfgempty">
              <Settings2 />
              <h3>OP{operation}</h3>
              <p>Select a parameter or add a checkpoint to configure its limits and failure tree.</p>
            </div>
          )}
        </section>
      </div>
      {modal && (
        <Modal
          title={modal}
          close={() => {
            if (!busy) view('');
          }}
        >
          {modal === 'Failure tree' && selectedMode ? (
            <Tree
              mode={{
                ...selectedMode,
                context:
                  l.name +
                  ' OP' +
                  p.op +
                  ' · ' +
                  p.checkpoint +
                  ' · ' +
                  p.name +
                  ' · ' +
                  limits(p) +
                  ' · Draft preview',
              }}
            />
          ) : modal === 'Revision history' && history ? (
            <div>
              <div className="between">
                <b>{history.valid ? 'Revision chain verified' : 'Verification failed'}</b>
                <button onClick={() => save('iqmrs-revisions.json', history)}>
                  <Download />
                  Export history
                </button>
              </div>
              {[...history.entries].reverse().map((v, i) => (
                <details key={v.version} open={!i}>
                  <summary>
                    v{v.version} · {v.actor} ·{' '}
                    {v.at ? new Date(v.at * 1000).toISOString() : 'Initial deployment'}
                  </summary>
                  <p>{v.reason}</p>
                  {differences(v.plan, history.entries[v.version - 2]?.plan).map((d, j) => (
                    <small key={j}>{d}</small>
                  ))}
                  <code style={{ overflowWrap: 'anywhere' }}>{v.digest}</code>
                </details>
              ))}
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                commit();
              }}
            >
              <p>
                Publishing revision {base.version + 1} applies these changes to future inspections. Review
                assigned contacts before running a simulation.
              </p>
              <div className="sequence">
                {changes.map((v, i) => (
                  <p key={i}>{v}</p>
                ))}
              </div>
              <label>
                Reason for change
                <textarea
                  required
                  minLength={5}
                  maxLength={500}
                  value={reason}
                  onChange={(e) => explain(e.target.value)}
                  placeholder="Reference the approved change or training scenario"
                />
              </label>
              <button className="solid" disabled={busy || reason.trim().length < 5 || stale}>
                <Check />
                Publish revision
              </button>
            </form>
          )}
        </Modal>
      )}
    </div>
  );
}
export function Measurements({
  submit,
  max = 1000000,
}: {
  submit: (v: number[]) => Promise<void>;
  max?: number;
}) {
  const [text, set] = useState(''),
    [error, fail] = useState(''),
    [busy, wait] = useState(false);
  return (
    <div>
      <p>
        One reading per inspected part. Paste numbers separated by spaces, commas or newlines, or load a
        single column without a header. Maximum {max.toLocaleString()} values.
      </p>
      <input
        aria-label="Measurement file"
        type="file"
        accept=".txt,.csv"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          if (f.size > 24000000) return fail('File exceeds 24 MB.');
          set(await f.text());
          fail('');
        }}
      />
      <label>
        Measurements
        <textarea value={text} onChange={(e) => set(e.target.value)} rows={5} />
      </label>
      {error && (
        <p role="alert" className="danger">
          {error}
        </p>
      )}
      <button
        className="solid"
        disabled={busy || !text.trim()}
        onClick={async () => {
          const tokens = text.trim().split(/\s*,\s*|\s+/);
          if (
            tokens.length > max ||
            tokens.some(
              (v) =>
                !/^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(v) ||
                !Number.isFinite(Number(v)) ||
                Math.abs(+v) > 1e12,
            )
          )
            return fail('Check the number of readings and remove headings or blank cells.');
          try {
            wait(true);
            fail('');
            await submit(tokens.map(Number));
          } catch (e) {
            fail((e as Error).message);
          } finally {
            wait(false);
          }
        }}
      >
        Inspect batch
      </button>
    </div>
  );
}
