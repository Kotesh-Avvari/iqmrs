import { Sender } from './Sender';
import { Configuration } from './Configuration';
import { request } from './domain';
import { useEffect, useState } from 'react';
import { Send, ShieldCheck, ChevronRight, Check, Mail, ExternalLink } from 'lucide-react';
import { type Command, type Data, inc, line, time } from './domain';
import { Heading, Status, Modal, MailView } from './ui';
import { Accounts } from './Accounts';
import { demoSite } from './gmail';
export function Admin({
  demo,
  data,
  command,
  notify,
}: {
  demo: () => void;
  data: Data;
  command: Command;
  notify: (s: string) => void;
}) {
  const [index, pick] = useState(0),
    [tab, set] = useState(new URLSearchParams(location.search).has('sender') ? 'Gmail & demo' : 'Routing'),
    [job, show] = useState<number>(),
    [q, search] = useState('');
  useEffect(() => {
    if (new URLSearchParams(location.search).has('sender')) history.replaceState(null, '', '/');
  }, []);
  const { stations, jobs, revision, audit } = data.plant;
  const station = stations[index],
    mode = { ...data.modes[station.mode], name: station.trace.point.name };
  const [rule, change] = useState(station.rule),
    [version, stamp] = useState(revision);
  const dirty = JSON.stringify(rule) !== JSON.stringify(station.rule);
  const [busy, wait] = useState(false);
  function select(i: number) {
    if (dirty && !confirm('Discard unsaved changes to this route?')) return;
    pick(i);
    change(stations[i].rule);
    stamp(revision);
  }
  useEffect(() => {
    if (station.trace.point.archived) select(stations.findIndex((t) => !t.trace.point.archived));
  }, [station.trace.point.archived]);
  const perform = async (op: string) => {
    if (
      rule.enabled &&
      !confirm(
        op === 'test'
          ? 'Email a routing test to all saved contacts, including the manager?'
          : 'Enable real Gmail delivery for new incidents at this checkpoint?',
      )
    )
      return;
    wait(true);
    try {
      await command({ op, station: index, rule, revision: version });
      if (op === 'route') {
        stamp(version + 1);
        notify('Route saved for new incidents at ' + station.id);
      } else set('Delivery log');
    } catch {
    } finally {
      wait(false);
    }
  };
  const filtered = [...jobs]
    .reverse()
    .filter((j) => [j.subject, j.status, j.to, j.cc].join(' ').toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      <Heading
        name="Administration"
        sub="Assign contacts by line and failure mode. Track every notification."
        actions={
          <div className="switch">
            {['Routing', 'Line setup', 'Gmail & demo', 'People', 'Delivery log', 'Changes'].map((t) => (
              <button key={t} aria-pressed={t === tab} onClick={() => set(t)}>
                {t}
              </button>
            ))}
          </div>
        }
      />
      {tab === 'Gmail & demo' &&
        (data.user?.role === 'super' ? (
          <Sender />
        ) : (
          <p className="note">
            Only a super admin can connect the server mailbox or edit approved recipients.
          </p>
        ))}
      {tab === 'Line setup' ? (
        <Configuration
          installed
          plan={data.plant.plan}
          modes={data.modes}
          audit={() => request('revisions')}
          publish={async (plan, reason) => {
            await command({ op: 'configure', plan, reason });
          }}
        />
      ) : tab === 'People' ? (
        <Accounts data={data} />
      ) : tab === 'Gmail & demo' ? (
        <div className="work">
          <section className="paper">
            <h2>Management demo</h2>
            <p>
              Run a separate PLC simulation with a real alert to your own Gmail. Use your ChatGPT connection
              to avoid a download or a Google Cloud project.
            </p>
            <div className="row">
              <a className="siteLink" target="_blank" rel="noreferrer" href={demoSite + '/?admin=1'}>
                <Mail /> Connect Gmail online
              </a>
              <button onClick={demo}>Run management demo here</button>
            </div>
            <p className="fine">
              Online Gmail requires ChatGPT sign-in. In this installation, the demo can use a Google web
              client ID. Only your own mailbox receives these training messages.
            </p>
          </section>
          <aside>
            <h2>Team delivery</h2>
            <p>
              <a href={demoSite + '/?team=1'} target="_blank" rel="noreferrer">
                Open the online team console
              </a>{' '}
              for invitations and confirmed team sends.
            </p>
            <p>
              {data.sender
                ? 'Server sender · ' + data.sender
                : 'Automatic emails to line owners require an approved server sender. Ask a super admin to connect Gmail above.'}
            </p>
            <button onClick={() => set('Routing')}>Manage routes</button>
            <h3>PLC simulator</h3>
            <p>
              {data.mqtt
                ? 'Select MQTTS in Overview to send training counters through the configured TLS broker.'
                : 'Local simulation is available. To enable MQTTS, configure the broker on this server using docs/mqtts.md.'}
            </p>
          </aside>
        </div>
      ) : tab === 'Routing' ? (
        <div className="admin">
          <aside className="directory">
            {stations.map((s, i) =>
              s.trace.point.archived ? null : (
                <button key={i} onClick={() => select(i)} aria-pressed={i === index}>
                  <code>{s.id}</code>
                  <span>
                    {s.trace.lineName} · OP{s.op} · {s.trace.point.name}
                  </span>
                  {s.rule.enabled ? <Mail /> : <ChevronRight />}
                </button>
              ),
            )}
          </aside>
          <div className="paper">
            <div className="between">
              <h2>{mode.defect}</h2>
              <code>{station.id}</code>
            </div>
            <p>
              {station.trace.lineName} · OP{station.op} · {mode.name} · Applies to new incidents
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                perform('route');
              }}
            >
              {(['to', 'cc', 'manager'] as const).map((k, i) => (
                <label key={k}>
                  {
                    [
                      'Line owner · To',
                      'Failure specialists · Cc',
                      'Escalation manager · added when overdue',
                    ][i]
                  }
                  <input
                    type="text"
                    value={rule[k]}
                    onChange={(e) => change({ ...rule, [k]: e.target.value })}
                    required={k !== 'cc'}
                  />
                </label>
              ))}
              <small>
                Separate addresses with commas. Critical alerts escalate after {data.delay} seconds. Warnings
                allow {Math.floor(data.delay * 1.5)} seconds.
              </small>
              <label className="check">
                <input
                  type="checkbox"
                  checked={rule.enabled}
                  disabled={!data.sender && !rule.enabled}
                  onChange={(e) => change({ ...rule, enabled: e.target.checked })}
                />
                Send real notifications with Gmail
              </label>
              <p className="fine">
                {data.sender
                  ? 'Approved sender · ' + data.sender
                  : 'Gmail is not connected. Set up the sender on this server to enable this option.'}
              </p>
              <div className="row end">
                <button type="button" disabled={busy || dirty} onClick={() => perform('test')}>
                  <Send />
                  Send test
                </button>
                <button className="solid" disabled={!dirty || busy}>
                  <Check />
                  Save route
                </button>
              </div>
            </form>
          </div>
          <aside className="support">
            <ShieldCheck />
            <button onClick={() => set('Gmail & demo')}>Connect Gmail online</button>
            <h3>Delivery settings</h3>
            <p>
              {data.sender
                ? 'Only addresses on the approved list can receive Gmail messages.'
                : 'Open Gmail & demo to connect a dedicated Gmail or Google Workspace sender.'}
            </p>
            <details>
              <summary>Legacy SMTP setup</summary>
              <p>
                On the host computer, stop IQMRS and run <code>python setup_gmail.py</code> from the project
                directory. Enter the sender, approved addresses and Google app password. Restart the server.
              </p>
              <a href="https://support.google.com/accounts/answer/185833" target="_blank" rel="noreferrer">
                Google app passwords <ExternalLink />
              </a>
            </details>
            <h3>{data.sandbox}</h3>
            <p>
              Routes with Gmail off stay local. A test includes the escalation manager. Existing cases retain
              the original route.
            </p>
            <p>
              Each case sends an alert, an overdue escalation if needed, an acknowledgement, updates for
              failed checks and closure.
            </p>
          </aside>
        </div>
      ) : tab === 'Delivery log' ? (
        <>
          <input
            className="filter"
            type="search"
            placeholder="Search recipients, event or status"
            value={q}
            onChange={(e) => search(e.target.value)}
          />
          {filtered.map((j) => (
            <button className="entry" key={j.id} onClick={() => show(j.id)}>
              <code>{j.station}</code>
              <span>
                <b>{j.event}</b>
                <small>
                  {j.case ? inc(j.case) : 'Test'} · {time(j.at)} · {j.transport}
                </small>
              </span>
              <span>{j.to}</span>
              <Status text={j.status} />
              <ChevronRight />
            </button>
          ))}
          {!filtered.length && <p>No matching messages. Send a test from Routing.</p>}
        </>
      ) : (
        <>
          {[...audit].reverse().map((a, i) => (
            <div className="entry" key={i}>
              <code>{a.station}</code>
              <span>{new Date(a.at * 1000).toLocaleString()}</span>
              <span>
                {a.rule.to} · {a.rule.cc} · {a.rule.manager}
              </span>
              <b>{a.rule.enabled ? 'Gmail' : 'Local'}</b>
            </div>
          ))}
          {!audit.length && <p>No routes have been changed.</p>}
        </>
      )}
      {job !== undefined && (
        <Modal title="Delivery details" close={() => show(undefined)}>
          <MailView jobs={[jobs[job]]} command={command} admin notify={notify} />
        </Modal>
      )}
    </>
  );
}
