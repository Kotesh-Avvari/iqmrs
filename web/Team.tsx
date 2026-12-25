import { type Plan, original, order, identity, traceAt } from './plan';
import { Configuration, Compliance, Measurements } from './Configuration';
import { useEffect, useState, useRef } from 'react';
import { RefreshCw, Mail, UserPlus, ArrowRight, Play } from 'lucide-react';
import { type Case, inc, line, stages } from './domain';
import { initial, now, modes } from './rehearsal';
import { siteGmail } from './gmail';
import { Lines } from './Lines';
import { Investigation } from './Investigation';
import { Modal } from './ui';
type Member = {
  email: string;
  role: string;
  enabled: number;
  name: string;
  joined: number;
  expiry: number | null;
};
type Route = { slot: number; owner: string; manager: string };
type Shared = { id: number; slot: number; revision: number; state: Case };
type Entry = {
  status: string;
  kind: string;
  created: number;
  recipient: string;
  receipt?: string;
  incident?: number;
};
type TeamData = {
  plan: Plan;
  samples: { slot: number; point: import('./domain').Point }[];
  me: string;
  role: string;
  members: Member[];
  routes: Route[];
  cases: Shared[];
  log: Entry[];
};
const inviteKey = 'iqmrs-pending';
const signin = '/signin-with-chatgpt?return_to=/%3Fteam%3D1';
export function Team() {
  const [seed] = useState(now);
  const [measure, showMeasure] = useState(false);
  const [user, set] = useState<TeamData>(),
    [page, tab] = useState('Cases'),
    [busy, wait] = useState(false),
    [info, say] = useState(''),
    [error, fail] = useState(''),
    [sender, connect] = useState(''),
    [auth, need] = useState(false),
    [slot, pick] = useState(14),
    [id, open] = useState(Number(new URLSearchParams(location.search).get('case')) || 0),
    [thread, view] = useState(false),
    [clock, tick] = useState(now());
  const [token, forget] = useState(
    () =>
      new URLSearchParams(location.hash.slice(1)).get('invite') || sessionStorage.getItem(inviteKey) || '',
  );
  const lock = useRef(false);
  async function refresh() {
    const res = await fetch('/api/team', { cache: 'no-store' });
    if (res.status === 401) {
      pick(14);
      need(true);
      set(undefined);
      return;
    }
    if (!res.ok) throw Error('Could not load the team. Refresh to retry.');
    const value = await res.json();
    if (!value.cases?.some((x: Shared) => x.id === id)) {
      open(0);
      view(false);
    }
    if (!value.plan) pick(14);
    if (value.plan && (!value.plan.points[slot] || value.plan.points[slot].archived))
      pick(order(value.plan)[0].i);
    set(value);
    need(false);
  }
  useEffect(() => {
    if (token) {
      sessionStorage.setItem(inviteKey, token);
      history.replaceState(null, '', '/?team=1');
    }
    refresh().catch((e) => fail(e.message));
    const timer = setInterval(() => tick(now()), 1000);
    return () => clearInterval(timer);
  }, []);
  async function run(action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    wait(true);
    fail('');
    say('');
    try {
      await action();
    } catch (e) {
      fail((e as Error).message);
      if ((e as Error).message === 'Gmail consent required') need(true);
    } finally {
      wait(false);
      lock.current = false;
    }
  }
  function send(op: string, values: object = {}) {
    return run(async () => {
      const r = await fetch('/api/team', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...values,
          op,
          version: user?.plan?.version,
          sender,
          requestId: crypto.randomUUID(),
        }),
        signal: AbortSignal.timeout(95000),
      });
      const result = await r.json();
      if (result.reauth || r.status === 401) need(true);
      if (!r.ok) throw Error(result.message);
      say(result.message);
      if (op === 'accept') {
        sessionStorage.removeItem(inviteKey);
        forget('');
      }
      await refresh();
      if (result.id) open(result.id);
      if (result.reauth) need(true);
    });
  }
  function navigate(next: string) {
    open(0);
    tab(next);
    say('');
    fail('');
    view(false);
    window.scrollTo(0, 0);
  }
  const plan = user?.plan || original;
  const ordered = order(plan);
  const slotName = (i: number) => identity(traceAt(plan, i));
  const admin = user?.role === 'owner' || user?.role === 'admin';
  const root = user?.role === 'owner';
  const member = user && user.role !== 'visitor';
  const route = user?.routes?.find((r) => r.slot === slot);
  const contacts = user
    ? [
        user.me,
        ...(user.members || [])
          .filter((x) => x.enabled && x.joined && x.email !== user.me)
          .map((x) => x.email),
      ]
    : [];
  const chosen = user?.cases?.find((c) => c.id === id);
  const data = initial(chosen?.slot ?? slot, plan);
  for (const s of data.plant.stations) for (const a of s.samples) a.at += seed - data.now;
  data.admin = admin;
  if (user) data.user = { email: user.me, role: user.role };
  data.now = clock;
  for (const sample of user?.samples || []) {
    const s = data.plant.stations.find((t) => t.id === plan.points[sample.slot].id)!;
    if (s.samples.at(-1)?.source === 'Example history') {
      const diff = Math.min(0, sample.point.at - s.samples.at(-1)!.at - 300);
      for (const x of s.samples) x.at += diff;
    }
    s.samples.push(sample.point);
  }
  for (const row of user?.cases || []) {
    const p = plan.points[row.slot];
    const station = data.plant.stations.findIndex((s) => s.id === p.id);
    const record = { ...row.state, station, id: row.id };
    data.plant.cases.push(record);
    if (
      record.stage < 6 &&
      !data.plant.stations[station].samples.some((x) => x.record === record.signals[0].record)
    ) {
      const s = data.plant.stations[station];
      const delta = record.signals[0].at - (s.samples.at(-1)?.at ?? 0) - 300;
      s.samples = s.samples.map((a) => ({ ...a, at: a.at + delta })).concat(record.signals);
    }
  }
  const c = data.plant.cases.find((x) => x.id === id);
  const checkpoint = (
    <select aria-label="Team checkpoint" value={slot} onChange={(e) => pick(Number(e.target.value))}>
      {ordered.map((p) => (
        <option key={p.i} value={p.i}>
          {slotName(p.i)}
        </option>
      ))}
    </select>
  );
  const log = (rows: Entry[]) => (
    <>
      {rows.length === 0 && <p>No email attempts yet.</p>}
      {rows.map((row, i) => (
        <div key={i} className="member between">
          <div>
            <b>
              {row.kind} · {row.recipient}
            </b>
            <small>
              {new Date(row.created * 1000).toLocaleString()} {row.incident && inc(row.incident)}
            </small>
          </div>
          <div>
            {row.status}
            <small>{row.receipt}</small>
          </div>
        </div>
      ))}
    </>
  );
  const notifications = () => {
    if (!chosen || !c) return null;
    const r = user?.routes.find((r) => r.slot === chosen.slot);
    if (!admin) return <p>Administrators manage delivery. Contact your administrator to check the log.</p>;
    if (!r)
      return (
        <button
          onClick={() => {
            pick(chosen.slot);
            navigate('Routing');
          }}
        >
          Set recipients for {c?.signals[0]?.trace ? identity(c.signals[0].trace) : slotName(chosen.slot)}
        </button>
      );
    const options =
      c.stage === 6
        ? ['Closure']
        : c.stage === 0
          ? clock >= c.due
            ? ['Alert', 'Escalation']
            : ['Alert']
          : [];
    return (
      <div className="row">
        {options.map((kind) => {
          const email = kind === 'Escalation' ? r.manager : r.owner;
          const done = user?.log.some((x) => x.incident === id && x.kind === kind && x.receipt);
          return (
            <button
              disabled={!sender || busy}
              key={kind}
              onClick={() => {
                if (confirm(`Send a real ${kind.toLowerCase()} email from ${sender} to ${email}?`))
                  send('notify', { kind, email, id, revision: chosen.revision });
              }}
            >
              {done ? 'Resend' : 'Send'} {kind.toLowerCase()} to {email}
            </button>
          );
        })}
      </div>
    );
  };
  return (
    <div className="team">
      <header>
        <div className="wrap bar">
          <div className="brand">
            <img src="/mark.svg" alt="" />
            IQMRS
          </div>
          <a className="teamlink" href="/">
            Management demo ↗
          </a>
        </div>
      </header>
      <main className="wrap">
        <div className="between heading">
          <div>
            <h1>Team console</h1>
            <p>{user ? user.me + ' · ' + user.role : 'Signed-in team access'} · Training only</p>
          </div>
          <div className="row">
            {admin && (
              <button disabled={busy} onClick={() => run(async () => connect((await siteGmail()).email))}>
                <Mail />
                {sender ? 'Gmail · ' + sender : 'Connect Gmail'}
              </button>
            )}
            <button disabled={busy} onClick={() => run(refresh)}>
              <RefreshCw />
              Refresh
            </button>
          </div>
        </div>
        {member && (
          <div className="switch">
            {(admin ? ['Cases', 'Line setup', 'People', 'Routing', 'Delivery log'] : ['Cases']).map(
              (name) => (
                <button key={name} aria-pressed={page === name && !chosen} onClick={() => navigate(name)}>
                  {name}
                </button>
              ),
            )}
          </div>
        )}
        {busy && <p role="status">Waiting for confirmation…</p>}
        {error && (
          <p role="alert" className="danger">
            {error}
          </p>
        )}
        {info && (
          <p className="note" role="status">
            {info}
          </p>
        )}
        {auth && (
          <p>
            <a href={signin} target="_top">
              {member ? 'Authorize Gmail' : 'Sign in with ChatGPT'}
            </a>{' '}
            using your invited address. Return here to continue.
          </p>
        )}
        {user &&
          !member &&
          (token ? (
            <section className="paper">
              <h2>Accept your invitation</h2>
              <p>Confirm that {user.me} is the invited address. You will join the IQMRS training team.</p>
              <button disabled={busy} className="solid" onClick={() => send('accept', { token })}>
                Accept invitation
              </button>
            </section>
          ) : (
            <p>
              Open the invitation from your administrator to join. The management demo is available
              separately.
            </p>
          ))}
        {admin && page === 'Line setup' && (
          <Configuration
            plan={plan}
            modes={modes}
            audit={async () => {
              const r = await fetch('/api/team?history=1', { cache: 'no-store' });
              if (!r.ok) throw Error('Cannot load revisions.');
              return r.json();
            }}
            publish={async (plan, reason) => {
              const r = await fetch('/api/team', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ op: 'configure', requestId: crypto.randomUUID(), plan, reason }),
              });
              const v = await r.json();
              if (!r.ok) throw Error(v.message);
              await refresh();
            }}
          />
        )}
        {admin && page === 'People' && (
          <div className="work">
            <section>
              <h2>Team profiles</h2>
              <p>
                Only active members can work on shared training cases. The site owner can appoint
                administrators.
              </p>
              {user?.members.map((u) => (
                <div className="member between" key={u.email}>
                  <div>
                    <b>
                      {u.name} · {u.role}
                    </b>
                    <small>{u.email}</small>
                    <small>
                      {!u.enabled
                        ? 'Disabled'
                        : u.joined
                          ? 'Active'
                          : !u.expiry || u.expiry < clock
                            ? 'Expired'
                            : 'Pending activation'}{' '}
                      ·{' '}
                      {user.log.find((x) => x.recipient === u.email && !x.incident)?.status ||
                        'No recent invitation receipt'}
                    </small>
                  </div>
                  {(root || u.role === 'operator') && (
                    <div className="row">
                      {!!u.enabled && !u.joined && (
                        <button
                          disabled={busy || !sender}
                          onClick={() => {
                            if (confirm('Replace the link and send a new invitation to ' + u.email + '?'))
                              send('resend', { email: u.email });
                          }}
                        >
                          Resend
                        </button>
                      )}
                      <button
                        disabled={busy}
                        onClick={() => {
                          if (confirm('Change team access for ' + u.email + '?'))
                            send(u.enabled ? 'disable' : 'enable', { email: u.email });
                        }}
                      >
                        {u.enabled ? 'Disable' : 'Enable'}
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </section>
            <form
              className="paper"
              onSubmit={(e) => {
                e.preventDefault();
                const v = Object.fromEntries(new FormData(e.currentTarget));
                if (confirm(`Create a ${v.role} profile and email ${v.email} from ${sender}?`))
                  send('invite', v);
              }}
            >
              <h2>Invite a teammate</h2>
              <label>
                Name
                <input name="name" required maxLength={90} />
              </label>
              <label>
                ChatGPT email address
                <input required type="email" name="email" />
              </label>
              <label>
                Access
                <select name="role">
                  <option value="operator">Operator</option>
                  {root && <option value="admin">Administrator</option>}
                </select>
              </label>
              <button className="solid" disabled={!sender || busy}>
                <UserPlus />
                Create & email invitation
              </button>
              <p className="fine">
                {!sender && 'Connect Gmail above first. '}One-time links expire in 24 hours. Check Delivery
                log for the Gmail receipt.
              </p>
            </form>
          </div>
        )}
        {admin && page === 'Routing' && (
          <div className="work">
            <section>
              <h2>Notification routes</h2>
              <p>
                Choose the contact responsible for each line and parameter. The manager receives overdue
                notices. Each send needs an administrator’s confirmation.
              </p>
              {user?.routes.map((r) => (
                <button key={r.slot} className="member between" onClick={() => pick(r.slot)}>
                  {slotName(r.slot)} · {r.owner}
                  <ArrowRight />
                </button>
              ))}
            </section>
            <form
              key={slot + JSON.stringify(route)}
              className="paper"
              onSubmit={(e) => {
                e.preventDefault();
                send('route', { slot, ...Object.fromEntries(new FormData(e.currentTarget)) });
              }}
            >
              <label>Checkpoint{checkpoint}</label>
              {(['owner', 'manager'] as const).map((k) => (
                <label key={k}>
                  {k === 'owner' ? 'Line and failure contact' : 'Escalation manager'}
                  <select name={k} defaultValue={route?.[k] || ''} required>
                    <option disabled value="">
                      Choose an active member
                    </option>
                    {contacts.map((email) => (
                      <option key={email}>{email}</option>
                    ))}
                  </select>
                </label>
              ))}
              <button disabled={busy} className="solid">
                Save route
              </button>
            </form>
          </div>
        )}
        {admin && page === 'Delivery log' && (
          <section className="paper">
            <h2>Gmail activity</h2>
            <p>
              Gmail acceptance confirms submission. Check Sent and the receiving inbox to verify delivery.
            </p>
            {log(user?.log || [])}
          </section>
        )}
        {member &&
          page === 'Cases' &&
          (chosen && c ? (
            <>
              <div className="responsebar between">
                <b>
                  {c?.signals[0]?.trace ? identity(c.signals[0].trace) : slotName(chosen.slot)} · {inc(id)}
                </b>
                {notifications()}
              </div>
              <Investigation
                demo
                shared
                key={id + '-' + chosen.revision}
                data={data}
                c={c}
                go={() => navigate('Cases')}
                command={async (body) => {
                  await send('advance', {
                    id,
                    revision: chosen.revision,
                    fields: body.fields,
                    stage: body.stage,
                  });
                  return {};
                }}
                mail={() => view(true)}
              />
              {thread && (
                <Modal title="Case email" close={() => view(false)}>
                  {notifications()}
                  {admin && log(user.log.filter((x) => x.incident === id))}
                </Modal>
              )}
            </>
          ) : (
            <>
              <div className="responsebar between">
                <div>
                  <b>Shared training cases</b>
                  <small>
                    Refresh for team changes.{' '}
                    {admin
                      ? 'Select a checkpoint to simulate a case. Email requires confirmation.'
                      : 'Select a case to record your investigation.'}
                  </small>
                </div>
                {admin && (
                  <div className="row">
                    {checkpoint}
                    {plan.points[slot].low != null && (
                      <button disabled={busy} onClick={() => showMeasure(true)}>
                        Import measurements
                      </button>
                    )}
                    {measure && (
                      <Modal close={() => showMeasure(false)} title="Measurement batch">
                        <b>{slotName(slot)}</b>
                        <p>
                          {plan.points[slot].low} to {plan.points[slot].high} {plan.points[slot].unit} · CPU ·
                          training only
                        </p>
                        <Measurements
                          max={10000}
                          submit={async (values) => {
                            await send('measure', { slot, values });
                            showMeasure(false);
                          }}
                        />
                      </Modal>
                    )}
                    <button disabled={busy} className="solid" onClick={() => send('spike', { slot })}>
                      <Play />
                      Simulate spike
                    </button>
                  </div>
                )}
              </div>
              {user.cases.map((row) => (
                <button className="member between" key={row.id} onClick={() => open(row.id)}>
                  <b>
                    {inc(row.id)} ·{' '}
                    {row.state.signals[0]?.trace ? identity(row.state.signals[0].trace) : slotName(row.slot)}
                  </b>
                  {stages[row.state.stage]}
                  <ArrowRight />
                </button>
              ))}
              <Lines
                data={data}
                selected={0}
                select={(i) => {
                  const s = data.plant.stations[i];
                  pick(ordered.find((p) => p.id === s.id)!.i);
                }}
                open={open}
              />
            </>
          ))}
        <Compliance />
        <footer>
          Only use synthetic quality data. Team members share cases. The public rehearsal has separate
          records.
        </footer>
      </main>
    </div>
  );
}
