import { useState } from 'react';
import {
  Play,
  Square,
  Plus,
  Download,
  ChevronRight,
  ArrowUpRight,
  Mail,
  Radio,
  ArrowRight,
  GitFork,
  Activity,
} from 'lucide-react';
import {
  type Data,
  type Command,
  type Station,
  type Point,
  fmt,
  time,
  line,
  inc,
  rate,
  last,
  pct,
  exportCSV,
  stages,
} from './domain';
import { Heading, Status, Modal, Tree } from './ui';
const width = 840,
  H = 240,
  L = 44,
  R = 809,
  B = 200,
  T = 20;
export function Plot({ samples, base }: { samples: Point[]; base: number }) {
  const [hover, set] = useState<number | null>(null);
  const n = samples.length,
    top = Math.max(5, Math.ceil(Math.max(...samples.map(rate)) / 5) * 5);
  const x = (i: number) => L + ((R - L) * i) / (n - 1),
    y = (p: number) => B - ((B - T) * p) / top;
  const path = samples.map((s, i) => x(i) + ',' + y(rate(s))).join(' ');
  const index = Math.min(hover ?? n - 1, n - 1),
    pt = samples[index];
  const end = samples.at(-1)!;
  return (
    <div className="plot">
      <svg
        viewBox={'0 0 ' + width + ' ' + H}
        preserveAspectRatio="none"
        role="img"
        aria-label="Rejection rate by inspection window"
      >
        <defs>
          <linearGradient id="tint" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#20a488" stopOpacity=".28" />
            <stop offset="100%" stopColor="#20a488" stopOpacity=".025" />
          </linearGradient>
        </defs>
        {Array.from({ length: 6 }, (_, i) => {
          const v = (i * top) / 5;
          return (
            <g key={i}>
              <line x1={L} x2={R} y1={y(v)} y2={y(v)} stroke="#e1e8e5" />
              <text x={L - 12} y={y(v) + 4} textAnchor="end">
                {v}%
              </text>
            </g>
          );
        })}
        <polygon points={L + ',' + B + ' ' + path + ' ' + R + ',' + B} fill="url(#tint)" />
        <line x1={L} x2={R} y1={y(2)} y2={y(2)} stroke="#d36549" strokeDasharray="5 4" strokeWidth="1.6" />
        <line x1={L} x2={R} y1={y(base)} y2={y(base)} stroke="#989fbb" strokeDasharray="3 4" />
        <polyline
          points={path}
          fill="none"
          stroke="#007b69"
          strokeWidth="2.8"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        {samples.map((p, i) => (
          <g key={i}>
            {(i === 0 || i === n - 1 || (i % 4 === 0 && i < n - 3)) && (
              <text textAnchor="middle" x={x(i)} y={B + 25}>
                {i === n - 1 ? 'Latest' : '−' + (n - i - 1)}
              </text>
            )}
            {p.status !== 'Normal' && <circle cx={x(i)} cy={y(rate(p))} r={10} fill="#ffdfd1" />}
            <circle
              cx={x(i)}
              cy={y(rate(p))}
              r={index === i ? 5 : 3.2}
              fill={p.status === 'Normal' ? '#007b69' : '#cf4827'}
              stroke="white"
              strokeWidth="1.5"
            />
            <rect
              x={x(i) - (R - L) / (n - 1) / 2}
              width={(R - L) / (n - 1)}
              y={0}
              height={B}
              fill="transparent"
              onMouseEnter={() => set(i)}
              onMouseLeave={() => set(null)}
            />
          </g>
        ))}
      </svg>
      {hover !== null && (
        <div className="tip" style={{ left: Math.min(70, (x(index) / width) * 100) + '%', top: '6%' }}>
          {time(pt.at)} · {pt.r} / {pt.n} · {pct(rate(pt))}
        </div>
      )}
      <div className="legend">
        <span>Rejection rate</span>
        <span>Baseline {pct(base)}</span>
        <span>Critical 2.00%</span>
        <small>
          Last {n} windows · {end.source}
        </small>
      </div>
    </div>
  );
}
export function Overview({
  data,
  command,
  open,
  mail,
  index,
  setIndex,
}: {
  data: Data;
  command: Command;
  open: (id: number) => void;
  mail: (id: number) => void;
  index: number;
  setIndex: (i: number) => void;
}) {
  const { stations, cases, run } = data.plant;
  const [range, setRange] = useState(24),
    [filter, setFilter] = useState(0),
    [status, setStatus] = useState('All'),
    [modal, show] = useState(''),
    [n, N] = useState('400'),
    [r, Rej] = useState('16');
  const s = stations[index],
    mode = data.modes[s.mode],
    x = last(s),
    incident = cases.find((c) => c.stage < 6 && c.station === index);
  const rows = stations
    .filter((t) => (!filter || t.line === filter) && (status === 'All' || last(t).status === status))
    .sort((a, b) => rate(last(b)) - rate(last(a)));
  const openCount = cases.filter((c) => c.stage < 6).length;
  const confirmMail = s.rule.enabled || incident?.route.enabled;
  const running = run?.running;
  const begin = async (op: string) => {
    if (
      confirmMail &&
      op !== 'stop' &&
      !confirm('This route can send real Gmail alerts to approved recipients. Proceed with the demo?')
    )
      return;
    try {
      await command({ op, station: index, n: +n, r: +r, confirm: !!confirmMail });
      show('');
    } catch {}
  };
  const pick = (i: number) => {
    setIndex(i);
    window.scrollTo(0, 0);
  };
  const current = run?.station === index ? run : null;
  return (
    <>
      <Heading
        name="Assembly quality"
        sub="First-pass inspections across four assembly lines"
        actions={
          <>
            <button onClick={() => show('sample')} disabled={running}>
              <Plus />
              Add sample
            </button>
            <button className="solid" onClick={() => begin(running ? 'stop' : 'start')}>
              {running ? (
                <>
                  <Square />
                  Stop simulator
                </>
              ) : (
                <>
                  <Play />
                  Start PLC simulator
                </>
              )}
            </button>
          </>
        }
      />
      <div className="monitorline between">
        <div className="row">
          <Radio />
          <select aria-label="Monitor station" value={index} onChange={(e) => setIndex(+e.target.value)}>
            {stations.map((t, i) => (
              <option key={i} value={i}>
                {line(t.line)} · {data.modes[t.mode].name} · {t.id}
              </option>
            ))}
          </select>
        </div>
        {running ? (
          <button className="quiet" onClick={() => pick(run.station)}>
            <span className="pulse" />
            {stations[run.station].id} · {fmt(run.n)} inspected · {fmt(run.r)} rejected · {run.step}/8 s
          </button>
        ) : (
          <small>
            {current?.incident ? 'Simulator paused at ' + inc(current.incident) : 'Simulated data'} ·{' '}
            {s.rule.enabled ? 'Gmail enabled' : data.sandbox}
          </small>
        )}
      </div>
      <section className="dashboard">
        <div className="trend">
          <div className="between">
            <h2>Rejection trend</h2>
            <div className="switch">
              {[12, 24].map((v) => (
                <button key={v} aria-pressed={range === v} onClick={() => setRange(v)}>
                  {v} windows
                </button>
              ))}
            </div>
          </div>
          <div className="reading">
            <strong className={x.status === 'Normal' ? '' : 'red'}>{pct(rate(x))}</strong>
            <span>
              {x.r} rejected out of {fmt(x.n)}{' '}
              <small>
                {s.id} · {time(x.at)}
              </small>
            </span>
            <Status text={x.status} />
          </div>
          <Plot samples={s.samples.slice(-range)} base={mode.base} />
        </div>
        <aside className={'priority ' + (incident ? 'alert' : '')}>
          <div className="between">
            <span className="eyebrow">{incident ? 'Active incident' : 'Station response'}</span>
            {incident ? (
              <Status text={incident.escalated && !incident.stage ? 'Overdue' : incident.severity} />
            ) : (
              <Activity />
            )}
          </div>
          {incident ? (
            <>
              <div>
                <code>
                  {inc(incident.id)} · {s.id}
                </code>
                <h2>{mode.defect}</h2>
                <p>
                  {incident.signals.length} signal{incident.signals.length === 1 ? '' : 's'} ·{' '}
                  {stages[incident.stage]}
                </p>
              </div>
              <div className="timeline">
                {incident.events.slice(-3).map((a, i) => (
                  <small key={i}>
                    {time(a.at)} &nbsp; {a.label}
                  </small>
                ))}
              </div>
              <p>
                {incident.stage
                  ? 'Assigned to ' + incident.work.owner
                  : incident.escalated
                    ? 'Manager included in escalation'
                    : 'Escalates in ' + Math.max(0, incident.due - data.now) + ' seconds'}
              </p>
              <div className="row">
                <button className="solid" onClick={() => open(incident.id)}>
                  Open incident <ArrowRight />
                </button>
                <button onClick={() => mail(incident.id)}>
                  <Mail />
                  Email
                </button>
              </div>
            </>
          ) : (
            <>
              <div>
                <code>
                  {s.id} · {line(s.line)}
                </code>
                <h2>{current?.running ? 'Reading PLC counters' : 'No open incident'}</h2>
                <p>
                  {current?.running
                    ? 'Each four-second window compares the change in reject and inspection counters.'
                    : 'Start the simulator to watch this station move from 2 to 16 rejects in 400 inspections.'}
                </p>
              </div>
              <div className="ticks">
                {Array.from({ length: 8 }, (_, i) => (
                  <i className={current && current.step > i ? 'on' : ''} key={i} />
                ))}
              </div>
              <div>
                <small>Failure mode</small>
                <b>{mode.defect}</b>
              </div>
              <button onClick={() => show('tree')}>
                <GitFork />
                Explore failure tree <ArrowUpRight />
              </button>
            </>
          )}
        </aside>
      </section>
      <div className="between sectiontitle">
        <div className="row">
          <h2>Checkpoints</h2>
          <small>
            {rows.length} stations · {openCount} open across all lines
          </small>
        </div>
        <div className="row">
          <select aria-label="Filter line" value={filter} onChange={(e) => setFilter(+e.target.value)}>
            {[0, 1, 2, 3, 4].map((i) => (
              <option key={i} value={i}>
                {i ? line(i) : 'All lines'}
              </option>
            ))}
          </select>
          <select aria-label="Filter status" value={status} onChange={(e) => setStatus(e.target.value)}>
            {['All', 'Normal', 'Warning', 'Critical'].map((t) => (
              <option value={t} key={t}>
                {t === 'All' ? 'All statuses' : t}
              </option>
            ))}
          </select>
          <button onClick={() => exportCSV(rows)}>
            <Download />
            CSV
          </button>
        </div>
      </div>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              {['Line', 'Checkpoint', 'Inspected', 'Rejected', 'Rate', 'Last 12 windows', 'Status', ''].map(
                (k) => (
                  <th key={k}>{k}</th>
                ),
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map((t) => {
              const v = last(t);
              return (
                <tr key={t.id} aria-selected={s === t} onClick={() => pick(stations.indexOf(t))}>
                  <td>{line(t.line)}</td>
                  <td>
                    <b>{data.modes[t.mode].name}</b> <code>{t.id}</code>
                  </td>
                  <td>{fmt(v.n)}</td>
                  <td>{v.r}</td>
                  <td>
                    <b>{pct(rate(v))}</b>
                  </td>
                  <td>
                    <div className="spark">
                      {t.samples.slice(-12).map((a, i) => (
                        <i
                          key={i}
                          className={a.status}
                          style={{ height: Math.min(100, rate(a) * 52 + 5) + '%' }}
                        />
                      ))}
                    </div>
                  </td>
                  <td>
                    <Status text={v.status} />
                  </td>
                  <td>
                    <button className="quiet" aria-label={'View ' + t.id}>
                      <ChevronRight />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {!rows.length && <p>No checkpoints match these filters.</p>}
      {modal && (
        <Modal
          close={() => show('')}
          title={s.id + ' · ' + (modal === 'tree' ? 'Failure tree' : 'Manual sample')}
        >
          {modal === 'tree' ? (
            <Tree mode={mode} />
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                begin('sample');
              }}
            >
              <p>
                {line(s.line)} · {mode.name}
              </p>
              <div className="two">
                <label>
                  Inspections
                  <input
                    type="number"
                    required
                    min={1}
                    max={1000000}
                    value={n}
                    onChange={(e) => N(e.target.value)}
                  />
                </label>
                <label>
                  Rejects
                  <input
                    type="number"
                    required
                    min={0}
                    max={+n}
                    value={r}
                    onChange={(e) => Rej(e.target.value)}
                  />
                </label>
              </div>
              <p>
                Sample rate <b>{+n ? pct((+r * 100) / +n) : '—'}</b> · Critical limit 2.00%
              </p>
              <button className="solid">Record sample</button>
            </form>
          )}
        </Modal>
      )}
    </>
  );
}
