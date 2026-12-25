import { frozen, modeFor } from './plan';
import { createPortal } from 'react-dom';
import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  AudioLines,
  Pause,
  GitFork,
  FileText,
  Check,
  ChevronRight,
  Mail,
  Download,
  RefreshCw,
} from 'lucide-react';
import {
  type Mode,
  type Data,
  type Command,
  type Job,
  type Case,
  inc,
  time,
  request,
  save,
  line,
  stages,
  kb,
} from './domain';
export function Status({ text }: { text: string }) {
  return (
    <span className={'status ' + text.split(' ')[0]}>
      <i />
      {text}
    </span>
  );
}
export function Heading({ name, sub, actions }: { name: string; sub: string; actions?: React.ReactNode }) {
  return (
    <div className="heading between">
      <div>
        <h1>{name}</h1>
        <p>{sub}</p>
      </div>
      <div className="row">{actions}</div>
    </div>
  );
}
export function Modal({
  title,
  children,
  close,
}: {
  title: string;
  children: React.ReactNode;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return createPortal(
    <dialog ref={ref} onCancel={close} aria-label={title}>
      <div className="between dialogtop">
        <h2>{title}</h2>
        <button aria-label="Close" className="quiet" onClick={close}>
          <X />
        </button>
      </div>
      <div className="dialogbody">{children}</div>
    </dialog>,
    document.body,
  );
}
export function Tree({
  mode,
  branch,
  onPick,
}: {
  mode: Mode;
  branch?: number;
  onPick?: (i: number) => void;
}) {
  const [visual, set] = useState(true),
    [playing, play] = useState(false),
    [err, error] = useState(false),
    a = useRef<HTMLAudioElement>(null);
  const [view, select] = useState<number>();
  const b = onPick ? branch : view;
  const pick = onPick || select;
  const i = ['leak', 'torque', 'press'].indexOf(mode.key);
  useEffect(
    () => () => {
      if (i < 0) window.speechSynthesis?.cancel();
    },
    [i],
  );
  function speak() {
    if (i >= 0) return playing ? a.current?.pause() : a.current?.play().catch(() => error(true));
    if (!window.speechSynthesis) return error(true);
    window.speechSynthesis.cancel();
    if (playing) return play(false);
    const voice = new SpeechSynthesisUtterance(
      [mode.context, mode.question, mode.instruction, ...mode.paths.flatMap((p) => [p[0], p[2], p[3]])].join(
        '. ',
      ),
    );
    voice.onend = () => play(false);
    voice.onerror = () => {
      play(false);
      error(true);
    };
    play(true);
    window.speechSynthesis.speak(voice);
  }
  return (
    <section className="tree">
      {mode.context && <p className="note">{mode.context}</p>}
      <div className="between">
        <div className="switch">
          <button type="button" aria-pressed={visual} onClick={() => set(true)}>
            <GitFork />
            Diagram
          </button>
          <button type="button" aria-pressed={!visual} onClick={() => set(false)}>
            <FileText />
            Guide
          </button>
        </div>
        <button type="button" className="quiet" onClick={speak}>
          {playing ? <Pause /> : <AudioLines />}
          {playing ? (i < 0 ? 'Stop' : 'Pause') : 'Listen'}
        </button>
        <audio
          src={i >= 0 ? '/' + i + '.mp3' : undefined}
          preload="none"
          ref={a}
          onPlay={() => play(true)}
          onPause={() => play(false)}
          onEnded={() => play(false)}
        />
      </div>
      {err && <p>Audio unavailable. Select Guide for the written instructions.</p>}
      {visual ? (
        <>
          <div className="rootnode">{mode.question}</div>
          <div className="branches">
            {mode.paths.map((p, j) => (
              <button className="branch" type="button" key={j} aria-pressed={j === b} onClick={() => pick(j)}>
                <strong>
                  {p[0]} · {p[1]} {b === j && <Check />}
                </strong>
                {p[2]}
              </button>
            ))}
          </div>
        </>
      ) : (
        <div className="guide">
          <h3>{mode.question}</h3>
          <p>{mode.instruction}</p>
          {mode.paths.map((p, j) => (
            <button key={j} className="branch" type="button" aria-pressed={j === b} onClick={() => pick(j)}>
              <strong>
                {p[0]} · {p[1]}
              </strong>
              {p[2]}. {p[3]}
            </button>
          ))}
        </div>
      )}
      {onPick && (
        <button type="button" className="quiet" aria-pressed={b === 2} onClick={() => pick(2)}>
          Record a new cause <ChevronRight />
        </button>
      )}
      {b !== undefined && b < 2 && (
        <div className="note">
          <b>Evidence to collect</b>
          <p>{mode.paths[b][3]}</p>
          {!onPick && (
            <>
              <b>Suggested action</b>
              <p>{mode.paths[b][5]}</p>
              <b>Verification</b>
              <p>{mode.paths[b][6]}</p>
            </>
          )}
        </div>
      )}
    </section>
  );
}
export function MailView({
  jobs,
  admin,
  command,
  notify,
}: {
  jobs: Job[];
  admin: boolean;
  command: Command;
  notify: (s: string) => void;
}) {
  const [focus, set] = useState<number>();
  const j = jobs.find((x) => x.id === focus) || jobs.at(-1);
  if (!j) return <p>No messages yet. Run a simulation or test a saved route.</p>;
  return (
    <>
      <div className="mailnav">
        {[...jobs].reverse().map((x) => (
          <button className="quiet" key={x.id} aria-pressed={j === x} onClick={() => set(x.id)}>
            {x.event} · {time(x.at)}
          </button>
        ))}
      </div>
      <div className="between">
        <Status text={j.status} />
        <small>
          {j.transport} · {j.attempts} attempt{j.attempts !== 1 ? 's' : ''}
        </small>
      </div>
      <h3 className="subject">{j.subject}</h3>
      <dl>
        <dt>To</dt>
        <dd>{j.to}</dd>
        <dt>Cc</dt>
        <dd>{j.cc || '—'}</dd>
      </dl>
      <p className="pre">{j.body}</p>
      {j.error && <p className="danger">{j.error}</p>}
      <div className="row">
        <button onClick={() => save(j.station + '-failure-tree.txt', j.tree)}>
          <Download />
          Failure tree
        </button>
        {admin && (
          <button
            onClick={async () => {
              try {
                save('message.eml', await request('mail/' + j.id));
              } catch {
                notify('Cannot download message.');
              }
            }}
          >
            <Mail />
            Save email
          </button>
        )}
        {admin && ['Failed', 'Unconfirmed'].includes(j.status) && (
          <button
            onClick={() => {
              if (confirm('Check the Sent folder first. This could deliver a duplicate. Retry this message?'))
                void command({ op: 'retry', job: j.id }).catch(() => {});
            }}
          >
            <RefreshCw />
            Retry delivery
          </button>
        )}
      </div>
      <p className="fine">
        {j.transport === 'Gmail'
          ? 'Gmail acceptance does not confirm delivery to a recipient.'
          : j.transport === 'Local SMTP'
            ? 'Private SMTP test inbox. No external delivery.'
            : 'Saved on this computer. No external delivery.'}
      </p>
    </>
  );
}
export function CaseList({
  data,
  open,
  library = false,
}: {
  data: Data;
  open: (n: number) => void;
  library?: boolean;
}) {
  const [q, find] = useState(''),
    [filter, set] = useState('All');
  const rows = [...data.plant.cases]
    .reverse()
    .filter((c) =>
      library ? c.stage === 6 : filter === 'All' || (filter === 'Closed' ? c.stage === 6 : c.stage < 6),
    )
    .filter((c) => {
      const s = frozen(data.plant.stations[c.station], c);
      return [
        s.id,
        s.trace.lineName,
        inc(c.id),
        kb(c.id),
        modeFor(s, data.modes, c).defect,
        JSON.stringify(c.work),
      ]
        .join(' ')
        .toLowerCase()
        .includes(q.toLowerCase());
    });
  return (
    <>
      <Heading
        name={library ? 'Knowledge base' : 'Incidents'}
        sub={
          library
            ? 'Quality-approved lessons, evidence and checks.'
            : 'Review the response and resume investigations.'
        }
        actions={
          library ? (
            <button onClick={() => save('lessons.json', rows)}>
              <Download />
              Export lessons
            </button>
          ) : undefined
        }
      />
      <div className="row filters">
        <input
          type="search"
          placeholder="Search station, case or cause"
          value={q}
          onChange={(e) => find(e.target.value)}
        />
        {!library && (
          <select value={filter} aria-label="Case status" onChange={(e) => set(e.target.value)}>
            {['All', 'Open', 'Closed'].map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        )}
      </div>
      {rows.map((c) => {
        const s = frozen(data.plant.stations[c.station], c);
        return (
          <button className="entry" key={c.id} onClick={() => open(c.id)}>
            <code>{library ? kb(c.id) : inc(c.id)}</code>
            <span>
              <b>{library ? c.work.cause : modeFor(s, data.modes, c).defect}</b>
              <small>
                {s.trace.lineName} · OP{s.op} · {s.id} · {time(c.events[0].at)}
              </small>
            </span>
            <span>{library ? c.work.lesson : stages[c.stage]}</span>
            <Status text={c.stage === 6 ? 'Closed' : c.escalated && !c.stage ? 'Overdue' : c.severity} />
            <ChevronRight />
          </button>
        );
      })}
      {!rows.length && (
        <div className="empty">
          {q
            ? 'No matching records.'
            : library
              ? 'Approved lessons will appear here after closure.'
              : 'No cases in this view. Use the PLC simulator to create an alert.'}
        </div>
      )}
    </>
  );
}
export const messages = (data: Data, c: Case) => data.plant.jobs.filter((j) => j.case === c.id);
