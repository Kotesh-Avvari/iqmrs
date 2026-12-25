import { useState, useEffect, useRef } from 'react';
import { Maximize2, Minimize2, ChevronRight, TriangleAlert, CircleCheck } from 'lucide-react';
import { type Station, type Data, layout, last, time, pct, rate, line } from './domain';
import './lines.css';

const palette = ['#1269bd', '#8451c7', '#bb6900', '#008374', '#c43d82', '#3651ae'];
const marks = ['●', '◆', '▲', '✱', '+', '◉'];
const symbol = (s: Station) => (
  <span className="tracekey" style={{ color: palette[s.mode] }} aria-hidden>
    {marks[s.mode]}
  </span>
);
export const ordered = layout.points
  .map((s, i) => ({ ...s, i }))
  .sort((a, b) => a.line - b.line || a.op - b.op);

type Props = { data: Data; selected: number; select?: (i: number) => void; open?: (id: number) => void };
export function Lines(props: Props) {
  const [range, change] = useState(24),
    [focus, expand] = useState(0);
  const current = props.data.plant.stations[props.selected].line;
  const previous = useRef(current);
  useEffect(() => {
    if (previous.current !== current) {
      previous.current = current;
      expand((prev) => (prev ? current : 0));
    }
  }, [current]);
  const count = props.data.plant.cases.filter((c) => c.stage < 6).length;
  return (
    <div className="dashboard board">
      <div className="between chartnav">
        <div className="row">
          <h2>Rejection trends</h2>
          <small>
            Local time · <span className="dash" /> 2% critical limit
          </small>
          {count > 0 && <b className="red">{count} open</b>}
        </div>
        <div className="row">
          {focus !== 0 && (
            <button className="quiet" onClick={() => expand(0)}>
              All lines
            </button>
          )}
          <div className="switch">
            {[12, 24].map((n) => (
              <button key={n} aria-pressed={range === n} onClick={() => change(n)}>
                {n} windows
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className={'linegrid ' + (focus ? 'solo' : '')}>
        {layout.lines.map((l, i) =>
          !focus || focus === i + 1 ? (
            <Panel
              key={l.name}
              {...props}
              number={i + 1}
              range={range}
              focus={!!focus}
              toggle={() => expand(focus ? 0 : i + 1)}
            />
          ) : null,
        )}
      </div>
    </div>
  );
}
function Panel({
  data,
  number,
  selected,
  select,
  open,
  range,
  focus,
  toggle,
}: Props & { number: number; range: number; focus: boolean; toggle: () => void }) {
  const [hover, set] = useState<number>(),
    [pin, mark] = useState<string>();
  const { stations, cases } = data.plant;
  const points = stations.filter((s) => s.line === number).sort((a, b) => a.op - b.op);
  const active = (s: Station) => cases.find((c) => c.station === stations.indexOf(s) && c.stage < 6);
  const alerts = points.filter(active);
  const count = layout.lines[number - 1].count,
    cols = Math.ceil(count / 2);
  const series = points.map((s) => ({ s, values: s.samples.slice(-range) }));
  const end = Math.max(...points.map((s) => last(s).at));
  const start = Math.min(end - 1, ...series.map((a) => a.values[0].at));
  const maxRate = Math.max(...stations.flatMap((a) => a.samples.slice(-range).map(rate)));
  const top = maxRate < 2.5 ? 2.5 : Math.ceil(maxRate / 5) * 5;
  const ticks = 5;
  const w = focus && window.innerWidth > 700 ? 920 : 560,
    L = 38,
    R = w - 14,
    B = 144,
    T = 10;
  const x = (at: number) => L + ((R - L) * (at - start)) / (end - start);
  const y = (v: number) => B - ((B - T) * v) / top;
  const stamps = Array.from(new Set(series.flatMap((a) => a.values.map((p) => p.at)))).sort((a, b) => a - b);
  const stamp =
    hover == null ? undefined : stamps.reduce((a, b) => (Math.abs(a - hover) < Math.abs(b - hover) ? a : b));
  const long = new Date(start * 1000).toDateString() !== new Date(end * 1000).toDateString();
  const format = (at: number) =>
    long
      ? new Date(at * 1000).toLocaleString('en-GB', {
          day: 'numeric',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
        })
      : time(at).slice(0, end - start > 360 ? 5 : 8);
  const choose = (s: Station) => {
    mark(pin === s.id || !isSelected(s) ? undefined : s.id);
    if (select && stations[selected] !== s) select(stations.indexOf(s));
  };
  const isSelected = (s: Station) => stations[selected] === s;
  const track = (s: Station) => 'OP' + s.op + ' · ' + data.modes[s.mode].name;
  return (
    <section className={'linepane ' + (alerts.length ? 'issue' : '')} aria-label={line(number) + ' line'}>
      <div className="between linehead">
        <div className="row">
          <h2>{line(number)}</h2>
          <small>
            {count} stations · {new Set(points.map((s) => s.op)).size} monitored
          </small>
        </div>
        <div className="row">
          {alerts.length ? (
            <b className="alarm">
              <TriangleAlert />
              {alerts.length} open
            </b>
          ) : (
            <b className="clear">
              <CircleCheck />
              No open alerts
            </b>
          )}
          <button
            className="quiet"
            aria-label={(focus ? 'Collapse ' : 'Expand ') + line(number)}
            onClick={toggle}
          >
            {focus ? <Minimize2 /> : <Maximize2 />}
          </button>
        </div>
      </div>
      <div className="curves">
        <svg
          viewBox={`0 0 ${w} 171`}
          role="img"
          aria-label={line(number) + ' rejection percentage by time, ' + points.map(track).join(', ')}
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Escape') set(undefined);
            if (['ArrowLeft', 'ArrowRight'].includes(e.key)) {
              e.preventDefault();
              set(
                stamps[
                  Math.min(
                    stamps.length - 1,
                    Math.max(0, stamps.indexOf(stamp ?? end) + (e.key === 'ArrowLeft' ? -1 : 1)),
                  )
                ],
              );
            }
          }}
          onBlur={() => set(undefined)}
          onPointerMove={(e) => {
            const b = e.currentTarget.getBoundingClientRect();
            set(start + ((((e.clientX - b.left) * w) / b.width - L) * (end - start)) / (R - L));
          }}
          onPointerLeave={() => set(undefined)}
        >
          {Array.from({ length: ticks + 1 }, (_, i) => {
            const v = (i * top) / ticks;
            return (
              <g key={i}>
                <path d={`M${L} ${y(v)}H${R}`} stroke="#dde6e5" />
                <text x={L - 6} y={y(v) + 4} textAnchor="end">
                  {Number(v.toFixed(1))}%
                </text>
              </g>
            );
          })}
          {Array.from({ length: long ? 3 : 5 }, (_, i) => {
            const a = start + (i * (end - start)) / (long ? 2 : 4);
            return (
              <text
                key={i}
                x={x(a)}
                y={B + 19}
                textAnchor={a === start ? 'start' : a === end ? 'end' : 'middle'}
              >
                {format(a)}
              </text>
            );
          })}
          <path d={`M${L} ${y(2)}H${R}`} stroke="#d47259" strokeDasharray="5 4" strokeWidth="1.4" />
          {series.map(({ s, values }) => (
            <g
              key={s.id}
              opacity={
                pin && pin !== s.id && points.some((p) => p.id === pin && isSelected(p)) && !active(s)
                  ? 0.23
                  : 1
              }
            >
              <path
                fill="none"
                stroke={palette[s.mode]}
                strokeWidth={pin === s.id || isSelected(s) ? 2.7 : 1.8}
                strokeLinejoin="round"
                strokeLinecap="round"
                d={values
                  .map(
                    (p, i) => (!i || p.at - values[i - 1].at > 900 ? 'M' : 'L') + x(p.at) + ',' + y(rate(p)),
                  )
                  .join(' ')}
              />
              {values.map((p, i) =>
                i === values.length - 1 ||
                values[i + 1]?.at - p.at > 900 ||
                p.at - values[i - 1]?.at > 900 ||
                p.status !== 'Normal' ||
                p.at === stamp ? (
                  <circle
                    key={i}
                    cx={x(p.at)}
                    cy={y(rate(p))}
                    r={p.status === 'Normal' ? 3.6 : 6}
                    fill={p.status === 'Normal' ? palette[s.mode] : '#cf3727'}
                    stroke="#fff"
                    strokeWidth="1.6"
                  />
                ) : null,
              )}
            </g>
          ))}
          {stamp !== undefined && (
            <line x1={x(stamp)} x2={x(stamp)} y1={T} y2={B} stroke="#4f6265" strokeDasharray="2 2" />
          )}
        </svg>
        {stamp !== undefined && (
          <div className="readout" style={stamp < (start + end) / 2 ? { right: '2%' } : { left: '9%' }}>
            <b>{new Date(stamp * 1000).toLocaleString()}</b>
            {series.map(({ s, values }) => {
              const p = values.findLast((p) => p.at === stamp);
              return p ? (
                <div key={s.id}>
                  {track(s)} · {p.r}/{p.n} · {pct(rate(p))}
                </div>
              ) : null;
            })}
          </div>
        )}
      </div>
      <div className="keys">
        {points.map((s) => (
          <button
            key={s.id}
            className={isSelected(s) ? 'chosen' : ''}
            title={track(s) + ' · ' + time(last(s).at) + ' · ' + last(s).source}
            onClick={() => choose(s)}
            aria-pressed={pin === s.id && isSelected(s)}
            aria-label={line(number) + ' ' + track(s) + ' ' + pct(rate(last(s)))}
          >
            {symbol(s)}
            {data.modes[s.mode].name}
            <b>{pct(rate(last(s)))}</b>
          </button>
        ))}
      </div>
      <div className="route" style={{ gridTemplateColumns: `repeat(${cols},minmax(0,1fr))` }}>
        <i
          className="turn"
          style={count % 2 ? { clipPath: 'polygon(0 0,100% 0,100% 100%,17% 100%,17% 50%,0 50%)' } : undefined}
        />
        {Array.from({ length: count }, (_, i) => {
          const here = points.filter((s) => s.op === i + 1);
          const s = here.find(active) || here[0],
            alert = here.some(active);
          const pos = 2 * cols - i;
          const style = { gridRow: i < cols ? 1 : 2, gridColumn: i < cols ? i + 1 : pos };
          const content = (
            <>
              OP{i + 1}
              {here.map((t) => (
                <span key={t.id}>{symbol(t)}</span>
              ))}
              {alert && <strong>!</strong>}
            </>
          );
          return s ? (
            <button
              type="button"
              key={i}
              style={style}
              className={(here.some(isSelected) ? 'target ' : '') + (alert ? 'fault' : '')}
              title={here.map(track).join(' / ')}
              aria-label={
                line(number) +
                ' OP' +
                (i + 1) +
                ' ' +
                here.map((t) => data.modes[t.mode].name).join(' and ') +
                (alert ? ' alert' : '')
              }
              onClick={() => {
                const c = active(s);
                if (c && open) open(c.id);
                else choose(here[(here.findIndex(isSelected) + 1) % here.length]);
              }}
            >
              {content}
            </button>
          ) : (
            <span key={i} style={style}>
              {content}
            </span>
          );
        })}
      </div>
      {alerts.map((s) => {
        const c = active(s)!;
        return (
          <button key={s.id} className="lineflag" onClick={() => (open ? open(c.id) : choose(s))}>
            <TriangleAlert />
            {track(s)} · {c.severity} · {pct(rate(c.signals.at(-1)!))}
            <ChevronRight />
          </button>
        );
      })}
    </section>
  );
}
