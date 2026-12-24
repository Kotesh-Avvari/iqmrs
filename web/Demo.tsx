import { useRef, useState, useEffect } from 'react';
import {
  Play,
  Settings2,
  RotateCcw,
  Mail,
  Activity,
  BookOpen,
  Send,
  ShieldCheck,
  Radio,
  FileSearch,
} from 'lucide-react';
import { type Data, pct, line, time, last, rate } from './domain';
import { initial, windowReading, advance, message, note, now, modes, limit } from './rehearsal';
import { siteGmail, googleMailbox, type Mailbox, demoSite } from './gmail';
import { Plot } from './Overview';
import { Status, Modal } from './ui';
import { Investigation } from './Investigation';
import './demo.css';
type LogEntry = { event: string; at: number; status: string; detail: string };
const sections = ['Simulator', 'Incident', 'Lessons', 'Admin'];
export function Demo({
  hosted = false,
  close,
  client = '',
}: {
  hosted?: boolean;
  close?: () => void;
  client?: string;
}) {
  const [page, show] = useState(hosted && location.search.includes('admin=1') ? 3 : 0),
    [d, set] = useState<Data>(() => initial(0)),
    [clock, tick] = useState(now()),
    [index, pick] = useState(0),
    [sender, connect] = useState<Mailbox>(),
    [id, change] = useState(client || localStorage.getItem('iqmrs-client') || ''),
    [busy, wait] = useState(false),
    [err, fail] = useState(''),
    [log, record] = useState<LogEntry[]>([]),
    [mail, view] = useState(false),
    [live, arm] = useState(false),
    [lesson, save] = useState<string[]>([]),
    [start, run] = useState(0);
  const lock = useRef(false);
  const s = d.plant.stations[0],
    m = modes[s.mode],
    c = d.plant.cases[0],
    p = last(s),
    critical = !!c && c.stage < 5;
  function go(i: number) {
    show(i);
    view(false);
    window.scrollTo(0, 0);
  }
  function reset(i = index) {
    if (
      (c || log.length) &&
      !confirm('Start a fresh rehearsal? Approved lessons stay in this tab. Sent emails remain in Gmail.')
    )
      return;
    set(initial(i));
    pick(i);
    run(0);
    arm(false);
    record([]);
    fail('');
    go(0);
  }
  useEffect(() => {
    const t = setInterval(() => tick(now()), 250);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (c && c.stage === 0 && !c.escalated && clock >= c.due) {
      set((prev) => {
        const next = structuredClone(prev),
          a = next.plant.cases[0];
        if (a && a.stage === 0 && !a.escalated) {
          a.escalated = true;
          note(a, 'Escalated to the quality manager role');
        }
        return next;
      });
    }
  }, [c, clock]);
  async function perform(f: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    wait(true);
    fail('');
    try {
      await f();
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
      lock.current = false;
    }
  }
  function attach() {
    perform(async () => {
      const a = hosted ? await siteGmail() : await googleMailbox(id.trim());
      if (!hosted) localStorage.setItem('iqmrs-client', id.trim());
      if (sender && sender.email !== a.email) record([]);
      connect(a);
      arm(false);
    });
  }
  function sent(event: string) {
    return log.some((x) => x.event === event && x.status === 'Accepted');
  }
  async function deliver(event: string, data = d) {
    if (!sender || lock.current || sent(event)) return;
    const envelope = message(data, event);
    if (
      log.some((x) => x.event === event) &&
      !confirm('Check Gmail Sent first. The previous result was uncertain. Send another copy?')
    )
      return;
    const at = now();
    await perform(async () => {
      try {
        const receipt = await sender.send(envelope);
        record((prev) => [{ event, at, status: 'Accepted', detail: receipt }, ...prev]);
      } catch (e) {
        record((prev) => [
          { event, at, status: 'Unconfirmed', detail: 'Check Gmail Sent before retrying.' },
          ...prev,
        ]);
        throw e;
      }
    });
  }
  function read(spike: boolean) {
    const a = structuredClone(d);
    windowReading(a, spike);
    set(a);
    run(now());
    if (spike && sender && live) {
      arm(false);
      void deliver('Alert', a);
    }
  }
  const delivery = (
    <>
      {log.map((x, i) => (
        <div key={i} className="job">
          <div className="between">
            <b>
              {x.event} · {time(x.at)}
            </b>
            <Status text={x.status} />
          </div>
          <small>
            {x.status === 'Accepted' ? 'Gmail ID · ' : ''}
            {x.detail}
          </small>
        </div>
      ))}
      {!log.length && <p>No email sent during this rehearsal.</p>}
      {sender && c && (
        <div className="row">
          {['Alert', ...(c.escalated ? ['Escalation'] : []), ...(c.stage === 6 ? ['Closure'] : [])]
            .filter((event) => !sent(event))
            .map((event) => (
              <button disabled={busy} key={event} onClick={() => deliver(event)}>
                <Send />
                Email {event.toLowerCase()} to myself
              </button>
            ))}
        </div>
      )}
      {sender ? (
        <p className="fine">
          Only {sender.email} can receive these emails. Gmail acceptance does not guarantee inbox placement.
        </p>
      ) : null}
    </>
  );
  return (
    <div className="rehearsal">
      <header>
        <div className="wrap bar">
          <div className="brand">
            <img src="/mark.svg" alt="" />
            IQMRS
          </div>
          <nav>
            {sections.map((n, i) => {
              const Icon = [Activity, FileSearch, BookOpen, Settings2][i];
              return (
                <button key={n} aria-current={page === i ? 'page' : undefined} onClick={() => go(i)}>
                  <Icon />
                  {n}
                  {i === 1 && critical && <span>1</span>}
                </button>
              );
            })}
          </nav>
          <div className="tools">
            {close ? (
              <button onClick={close} disabled={busy}>
                Exit demo
              </button>
            ) : (
              <span>Private demo</span>
            )}
          </div>
        </div>
      </header>
      <main className="wrap">
        <div className="between demoStrip">
          <div className="row">
            <Radio />
            <b>Management demo</b>
            <small>Simulated PLC · no machine control</small>
          </div>
          <div className="row">
            {page !== 3 && (
              <button className="quiet" onClick={() => go(3)}>
                <Mail />
                {sender ? sender.email : 'Gmail settings'}
              </button>
            )}
            <button disabled={busy} onClick={() => reset()}>
              <RotateCcw />
              Reset demo
            </button>
          </div>
        </div>
        {busy && <p role="status">Waiting for Gmail…</p>}
        {err && (
          <p className="danger" role="alert">
            {err}{' '}
            {err === 'Gmail consent required' && (
              <a href="/signin-with-chatgpt?return_to=/%3Fadmin%3D1" target="_top">
                Authorize Gmail
              </a>
            )}
          </p>
        )}
        {page === 0 && (
          <>
            <div className="heading between">
              <div>
                <h1>Assembly quality</h1>
                <p>
                  {line(s.line)} · {m.name} · {s.id}
                </p>
              </div>
              <select
                aria-label="Assembly checkpoint"
                disabled={busy}
                value={index}
                onChange={(e) => reset(+e.target.value)}
              >
                {Array.from({ length: 12 }, (_, i) => (
                  <option key={i} value={i}>
                    {line(Math.floor(i / 3) + 1)} · {modes[i % 3].name}
                  </option>
                ))}
              </select>
            </div>
            <div className="dashboard">
              <section className="trend">
                <div className="between">
                  <h2>Rejection rate</h2>
                  <Status text={p.status} />
                </div>
                <div className="reading">
                  <strong className={critical ? 'red' : ''}>{pct(rate(p))}</strong>
                  <span>
                    {p.r} rejects<small>{p.n} inspections</small>
                  </span>
                </div>
                <Plot samples={s.samples.slice(-24)} base={m.base} />
                <p className="fine">
                  SPC p-chart upper limit {pct(limit(m.base, p.n))} for {p.n} parts. At 2% the critical alert
                  takes priority.
                </p>
              </section>
              <aside className={'control ' + (critical ? 'hot' : '')}>
                <div className="between">
                  <b>PLC simulator</b>
                  <code>{s.id}</code>
                </div>
                {!c ? (
                  <>
                    <h2>{start ? 'Normal window recorded' : 'Run a rejection spike'}</h2>
                    <p>
                      Sample 400 parts in four batches. A spike opens a case for the line owner and{' '}
                      {m.name.toLowerCase()} specialist.
                    </p>
                    {sender ? (
                      <label className="check">
                        <input type="checkbox" checked={live} onChange={(e) => arm(e.target.checked)} />
                        Send one real alert to {sender.email}
                      </label>
                    ) : (
                      <button className="quiet" onClick={() => go(3)}>
                        <Mail />
                        Connect Gmail for real alerts
                      </button>
                    )}
                    <button className="solid" disabled={busy} onClick={() => read(true)}>
                      <Play />
                      {sender && live ? 'Trigger spike & email me' : 'Trigger spike'}
                    </button>
                    <button onClick={() => read(false)} disabled={busy}>
                      Run normal window
                    </button>
                  </>
                ) : (
                  <>
                    <h2>{c.stage === 6 ? 'Case closed' : m.defect}</h2>
                    <p>
                      {c.stage === 0
                        ? c.escalated
                          ? 'Manager escalation triggered.'
                          : `Escalates in ${Math.max(0, c.due - clock)} seconds unless acknowledged.`
                        : c.events.at(-1)?.label}
                    </p>
                    <button className="solid" onClick={() => go(1)}>
                      {c.stage === 6 ? 'View 8D and lesson' : 'Open incident'}
                    </button>
                    <div className="timeline">
                      {c.events
                        .slice(-3)
                        .reverse()
                        .map((ev, i) => (
                          <small key={i}>
                            <time>{time(ev.at)}</time>
                            {ev.label}
                          </small>
                        ))}
                    </div>
                  </>
                )}
              </aside>
            </div>
            <div className="between monitorline">
              <h2>Mail activity</h2>
              <button onClick={() => go(3)}>View delivery log</button>
            </div>
            {delivery}
          </>
        )}
        {page === 1 &&
          (c ? (
            <Investigation
              key={c.stage}
              demo
              c={c}
              data={{ ...d, now: clock }}
              command={async (body) => {
                try {
                  const a = structuredClone(d);
                  advance(a, Number(body.stage), body.fields);
                  set(a);
                  fail('');
                  if (a.plant.cases[0].stage === 6) {
                    const w = a.plant.cases[0].work;
                    save((prev) => [s.id + ' · ' + w.cause + ' — ' + w.lesson, ...prev]);
                  }
                  return {};
                } catch (e) {
                  fail((e as Error).message);
                  throw e;
                }
              }}
              mail={() => view(true)}
              go={(t) => go(t === 'Knowledge base' ? 2 : 0)}
            />
          ) : (
            <section className="empty">
              <p>Trigger a PLC spike to open an incident.</p>
              <button onClick={() => go(0)}>Open simulator</button>
            </section>
          ))}
        {page === 2 && (
          <>
            <div className="heading">
              <h1>Approved lessons</h1>
              <p>Rehearsal lessons last until you reload or leave this demo.</p>
            </div>
            {lesson.map((l, i) => (
              <p className="paper" key={i}>
                {l}
              </p>
            ))}
            {!lesson.length && <p>Complete Quality review to save the first lesson.</p>}
            <button onClick={() => go(c ? 1 : 0)}>{c ? 'View case' : 'Open simulator'}</button>
          </>
        )}
        {page === 3 && (
          <>
            <div className="heading">
              <h1>Admin console</h1>
              <p>Gmail delivery for your private demonstration</p>
            </div>
            <div className="work">
              <section className="paper">
                <div className="row">
                  <ShieldCheck />
                  <h2>{sender ? 'Connected mailbox' : 'Connect Gmail'}</h2>
                </div>
                {!sender ? (
                  <>
                    {hosted ? (
                      <p>
                        Use the Gmail account connected to ChatGPT. Allow access when prompted. IQMRS reads
                        your address and sends only the messages you choose to yourself. If access is
                        unavailable, check Gmail in ChatGPT Settings under Apps and return here.
                      </p>
                    ) : (
                      <>
                        <p>
                          <a href={demoSite} target="_blank" rel="noreferrer">
                            Open the private Gmail demo
                          </a>{' '}
                          to use your ChatGPT connection without an OAuth project.
                        </p>
                        <details open>
                          <summary>Connect on this server with Google</summary>
                          <p>
                            Enable Gmail API in{' '}
                            <a
                              target="_blank"
                              rel="noreferrer"
                              href="https://console.cloud.google.com/apis/library/gmail.googleapis.com"
                            >
                              Google Cloud
                            </a>
                            . Configure the consent screen and create a Web application client. Add{' '}
                            <code>{location.origin}</code> to Authorized JavaScript origins and your account
                            as a test user.
                          </p>
                          <input
                            aria-label="Google client ID"
                            placeholder="Public OAuth client ID"
                            value={id}
                            onChange={(e) => change(e.target.value)}
                          />
                        </details>
                      </>
                    )}
                    <button className="solid" disabled={busy} onClick={attach}>
                      <Mail />
                      Connect Gmail
                    </button>
                  </>
                ) : (
                  <>
                    <p>{sender.email}</p>
                    <div className="row">
                      <button
                        className="solid"
                        disabled={busy || sent('Test')}
                        onClick={() => deliver('Test')}
                      >
                        <Send />
                        {sent('Test') ? 'Test accepted' : 'Send test to myself'}
                      </button>
                      <button disabled={busy} onClick={attach}>
                        Refresh
                      </button>
                      <button
                        disabled={busy}
                        onClick={() => {
                          sender.disconnect();
                          connect(undefined);
                          arm(false);
                          fail('');
                        }}
                      >
                        Disconnect demo
                      </button>
                    </div>
                    <p className="fine">
                      Disconnect clears this tab. Manage ongoing permission in{' '}
                      {hosted ? 'ChatGPT Settings under Apps' : 'your Google Account'}.
                    </p>
                  </>
                )}
                <h3>Delivery log</h3>
                {delivery}
              </section>
              <aside className="support">
                <h2>Rehearsal sequence</h2>
                <ol>
                  <li>Connect Gmail and verify the test in Sent.</li>
                  <li>Choose a checkpoint and select “Send one real alert”. Trigger the spike.</li>
                  <li>Wait ten seconds, then email the escalation to yourself.</li>
                  <li>Open the case, follow the failure tree and approve the validated fix.</li>
                </ol>
                <button onClick={() => go(0)}>Open simulator</button>
              </aside>
            </div>
          </>
        )}
        <footer>IQMRS · Training cases only · No release authority</footer>
      </main>
      {mail && (
        <Modal close={() => view(false)} title="Demo mail activity">
          {err && <p className="danger">{err}</p>}
          {delivery}
          {c && (
            <details>
              <summary>Alert and failure tree</summary>
              <pre>{message(d, 'Alert').body + '\n\n' + message(d, 'Alert').tree}</pre>
            </details>
          )}
        </Modal>
      )}
    </div>
  );
}
