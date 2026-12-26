import recipe from '../plc/scenario.json';
import { order, modeFor, limits } from './plan';
import { Measurements } from './Configuration';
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
} from 'lucide-react';
import {
  type Data,
  type Command,
  layout,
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
import { Lines, ordered } from './Lines';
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
  const { stations, cases, run, plan: layout } = data.plant;
  const ordered = order(layout);
  const lines = layout.lines.filter((l) => !l.archived);
  const [mqtt, setBroker] = useState(false);
  const [filter, setFilter] = useState(0),
    [status, setStatus] = useState('All'),
    [modal, show] = useState(''),
    [n, N] = useState('400'),
    [r, Rej] = useState('16');
  const s = stations[index],
    mode = modeFor(s, data.modes),
    x = last(s),
    incident = cases.find((c) => c.stage < 6 && c.station === index);
  const rows = stations
    .filter(
      (t) =>
        !t.trace.point.archived &&
        (!filter || t.line === filter) &&
        (status === 'All' || last(t).status === status),
    )
    .sort((a, b) => (last(b).n ? rate(last(b)) : -1) - (last(a).n ? rate(last(a)) : -1));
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
      await command({
        op,
        mqtt: op === 'start' && mqtt,
        version: layout.version,
        station: index,
        n: +n,
        r: +r,
        confirm: !!confirmMail,
      });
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
        sub={`${lines.length} lines · ${lines.reduce((sum, l) => sum + l.count, 0)} stations · ${new Set(stations.filter((s) => !s.trace.point.archived).map((s) => s.line + '-' + s.op + '-' + s.trace.point.checkpoint)).size} monitored checkpoints`}
        actions={
          <>
            {s.trace.point.low != null && (
              <button onClick={() => show('measure')} disabled={running}>
                Import measurements
              </button>
            )}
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
          {data.admin && data.mqtt && (
            <select
              aria-label="Simulator transport"
              value={(running ? !!run.mqtt : mqtt) ? 'mqtt' : 'local'}
              disabled={running}
              onChange={(e) => setBroker(e.target.value === 'mqtt')}
            >
              <option value="local">Local simulator</option>
              <option value="mqtt">MQTTS · broker</option>
            </select>
          )}
          <select aria-label="Monitor station" value={index} onChange={(e) => setIndex(+e.target.value)}>
            {ordered.map(({ i }) => {
              const t = stations[i];
              return (
                <option key={i} value={i}>
                  {t.trace.lineName} · OP{t.op} · {t.trace.point.name} · {t.id}
                </option>
              );
            })}
          </select>
        </div>
        {running ? (
          <button className="quiet" onClick={() => pick(run.station)}>
            <span className="pulse" />
            {run.mqtt ? 'MQTTS · ' : ''}
            {stations[run.station].id} · {fmt(run.n)} inspected · {fmt(run.r)} rejected · {run.step} s ·{' '}
            {recipe.windowSeconds} s windows
          </button>
        ) : (
          <small>
            {current?.incident ? 'Simulator paused at ' + inc(current.incident) : 'Simulated data'} ·{' '}
            {s.rule.enabled ? 'Gmail enabled' : data.sandbox}
          </small>
        )}
      </div>
      {run?.problem && (
        <p className="danger" role="alert">
          {run.problem} Select Local simulator to rehearse without a broker.
        </p>
      )}
      <section className={'responsebar between ' + (incident ? 'alert' : '')}>
        <div>
          <b>
            {s.trace.lineName} · OP{s.op} · {mode.name} · {pct(rate(x))}
          </b>
          <small>
            {x.n ? x.r + ' rejected of ' + fmt(x.n) + ' · ' + time(x.at) + ' · ' : ''}
            {x.source} {x.engine && ' · ' + x.engine} {x.trace && ' · v' + x.trace.version} · Current v
            {layout.version} · {limits(s.trace.point)}
            {incident && ' · ' + inc(incident.id) + ' · ' + stages[incident.stage]}
          </small>
        </div>
        {incident ? (
          <div className="row">
            <Status text={incident.severity} />
            <small>
              {incident.stage
                ? 'Owner · ' + incident.work.owner
                : incident.escalated
                  ? 'Manager included in escalation'
                  : 'Escalates in ' + Math.max(0, incident.due - data.now) + ' seconds'}
            </small>
            <button className="solid" onClick={() => open(incident.id)}>
              Open incident <ArrowRight />
            </button>
            <button onClick={() => mail(incident.id)}>
              <Mail />
              Email
            </button>
          </div>
        ) : (
          <button className="quiet" onClick={() => show('tree')}>
            <GitFork />
            Explore failure tree <ArrowUpRight />
          </button>
        )}
      </section>
      <Lines data={data} selected={index} select={setIndex} open={open} />
      <div className="between sectiontitle">
        <div className="row">
          <h2>Checkpoints</h2>
          <small>
            {rows.length} parameters · {openCount} open across all lines
          </small>
        </div>
        <div className="row">
          <select aria-label="Filter line" value={filter} onChange={(e) => setFilter(+e.target.value)}>
            {[0, ...layout.lines.map((l, i) => (l.archived ? 0 : i + 1)).filter(Boolean)].map((i) => (
              <option key={i} value={i}>
                {i ? layout.lines[i - 1].name : 'All lines'}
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
                  <td>
                    {t.trace.lineName} · OP{t.op}
                  </td>
                  <td>
                    <b>{t.trace.point.name}</b> <code>{t.id}</code>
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
          title={
            s.id +
            ' · ' +
            (modal === 'tree' ? 'Failure tree' : modal === 'measure' ? 'Measurement batch' : 'Manual sample')
          }
        >
          {modal === 'measure' ? (
            <>
              <b>{mode.context}</b>
              <Measurements
                submit={async (values) => {
                  if (confirmMail && !confirm('This route can send real Gmail alerts. Inspect and notify?'))
                    return;
                  await command({
                    op: 'measure',
                    values,
                    station: index,
                    version: layout.version,
                    confirm: !!confirmMail,
                  });
                  show('');
                }}
              />
            </>
          ) : modal === 'tree' ? (
            <Tree mode={mode} />
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                begin('sample');
              }}
            >
              <p>
                {s.trace.lineName} · OP{s.op} · {mode.name}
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
                Sample rate <b>{+n ? pct((+r * 100) / +n) : '—'}</b> · Critical limit {s.trace.point.critical}
                %
              </p>
              <button className="solid">Record sample</button>
            </form>
          )}
        </Modal>
      )}
    </>
  );
}
