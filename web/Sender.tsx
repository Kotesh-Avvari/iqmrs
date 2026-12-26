import { useEffect, useState } from 'react';
import { Mail, ShieldCheck, Unplug, Send, RefreshCw } from 'lucide-react';
import { request } from './domain';
import './sender.css';

type Settings = {
  revision: number;
  sender: string | null;
  allow: string[] | null;
  origin: string | null;
  managed: boolean;
  oauth: boolean;
  ready: boolean;
  locked: boolean;
  sandbox: boolean;
  secure: boolean;
  key: boolean;
  google: boolean;
  history: { at: number; actor: string; action: string; sender: string }[];
};

export function GoogleReturn() {
  const [message, update] = useState('Verifying Gmail authorization…');
  const [done, setDone] = useState(false);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    history.replaceState(null, '', '/gmail/callback');
    const code = params.get('code'),
      state = params.get('state');
    if (!code || !state) {
      update('Authorization cancelled or incomplete. Your previous settings are unchanged.');
      setDone(true);
      return;
    }
    request('sender', { op: 'finish', state, code })
      .then(() => update('Gmail connected. Return to Admin and send a test to the connected mailbox.'))
      .catch((error: Error) => update(error.message))
      .finally(() => setDone(true));
  }, []);
  return (
    <main className="wrap gmailReturn">
      <section className="paper" role="status">
        <Mail />
        <h2>IQMRS · Gmail</h2>
        <p>{message}</p>
        {done && (
          <a className="siteLink" href="/?sender=1">
            Return to Gmail settings
          </a>
        )}
      </section>
    </main>
  );
}

export function Sender() {
  const [s, set] = useState<Settings>(),
    [busy, wait] = useState(false),
    [error, fail] = useState(''),
    [info, say] = useState('');
  const [sender, name] = useState(''),
    [allow, edit] = useState(''),
    [smtp, method] = useState(false),
    [change, replace] = useState(false);
  async function load() {
    const r: Settings = await request('sender');
    set(r);
    name(r.sender || '');
    edit((r.allow || []).join('\n'));
    method(!r.google);
    replace(false);
  }
  useEffect(() => {
    load().catch((e) => fail(e.message));
  }, []);
  async function act(op: string, password?: string) {
    if (busy || !s) return;
    if (op === 'test' && !confirm('Send one real IQMRS test message to ' + s.sender + '?')) return;
    if (
      op === 'disconnect' &&
      !confirm(
        'Remove this server connection? New Gmail messages, email codes and resets will stop. Messages already in progress may finish.',
      )
    )
      return;
    if (
      (op === 'begin' || op === 'smtp') &&
      !confirm(
        'Authorize ' +
          sender +
          ' for automatic invitations, sign-in emails and enabled quality routes to approved addresses?',
      )
    )
      return;
    wait(true);
    fail('');
    say('');
    try {
      if (op !== 'refresh') {
        const r = await request('sender', { op, revision: s.revision, sender, allow, password });
        if (op === 'begin') {
          location.assign(r.url);
          return;
        }
        say(
          op === 'test'
            ? 'Gmail accepted the test. Check your inbox and Sent.'
            : op === 'disconnect'
              ? 'Disconnected here. Remove the Google grant or app password in your Google account too.'
              : op === 'allow'
                ? 'Approved recipients updated.'
                : 'Gmail connected. Send a test to verify receipt.',
        );
      }
      await load();
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  const addresses = allow
    .split(/[,\n]/)
    .map((x) => x.trim().toLowerCase())
    .filter(Boolean);
  const originOk = s?.origin === location.origin;
  const canEdit = !!(s?.ready && originOk && !s.locked);
  const connected = !!s?.sender;
  return (
    <section className="senderPanel">
      <div className="between">
        <div>
          <span className="eyebrow">Automatic delivery</span>
          <h2>Server Gmail connection</h2>
        </div>
        <button disabled={busy} onClick={() => (s ? act('refresh') : load().catch((e) => fail(e.message)))}>
          <RefreshCw />
          Reload settings
        </button>
      </div>
      {info && (
        <p role="status" className="note">
          {info}
        </p>
      )}
      {error && (
        <p role="alert" className="danger">
          {error}
        </p>
      )}
      {!s && !error && <p>Checking sender…</p>}
      {s && (
        <div className="work">
          <form
            className="paper"
            onSubmit={(e) => {
              e.preventDefault();
              const field = e.currentTarget.querySelector<HTMLInputElement>('[name=appPassword]');
              const password = field?.value;
              if (field) field.value = '';
              void act(connected && !change ? 'allow' : smtp ? 'smtp' : 'begin', password);
            }}
          >
            <div className="row">
              <Mail />
              <h3>
                {s.locked
                  ? 'Sender locked'
                  : s.sender || (s.sandbox ? 'Private test inbox' : 'No Gmail sender')}
              </h3>
            </div>
            <p>
              {connected
                ? s.oauth
                  ? 'Google OAuth · renewable access'
                  : s.managed
                    ? 'Gmail SMTP · encrypted credentials'
                    : 'Gmail SMTP · legacy host file'
                : s.locked
                  ? 'Restore the original mail key and server settings.'
                  : s.sandbox
                    ? 'The rehearsal server captures messages locally. It cannot authorize a real sender.'
                    : 'Connect a dedicated Gmail or Google Workspace mailbox.'}
            </p>
            {connected && (
              <div className="row">
                <button
                  type="button"
                  disabled={
                    busy ||
                    (s.origin !== null && !originOk) ||
                    !s.allow?.some((a) => a.toLowerCase() === s.sender?.toLowerCase())
                  }
                  onClick={() => act('test')}
                >
                  <Send />
                  Test to sender
                </button>
                {canEdit && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      replace(!change);
                      name(s.sender || '');
                    }}
                  >
                    {change ? 'Cancel replacement' : 'Reconnect or replace'}
                  </button>
                )}
                <button
                  type="button"
                  disabled={busy || (s.origin !== null && !originOk)}
                  onClick={() => act('disconnect')}
                >
                  <Unplug />
                  Disconnect
                </button>
              </div>
            )}
            {canEdit && (
              <>
                {(!connected || change) && (
                  <>
                    <label>
                      Authorization method
                      <select
                        value={smtp ? 'smtp' : 'oauth'}
                        onChange={(e) => method(e.target.value === 'smtp')}
                      >
                        <option value="oauth" disabled={!s.google}>
                          Sign in with Google{!s.google ? ' · web client required' : ''}
                        </option>
                        <option value="smtp">Google app password · SMTP</option>
                      </select>
                    </label>
                    <label>
                      Sender email
                      <input
                        type="email"
                        value={sender}
                        required
                        onChange={(e) => name(e.target.value)}
                        placeholder="quality@example.org"
                      />
                    </label>
                    {smtp && (
                      <>
                        <label>
                          Google app password
                          <input
                            name="appPassword"
                            autoComplete="new-password"
                            type="password"
                            required
                            maxLength={32}
                          />
                        </label>
                        <small>
                          Only use a dedicated 16-character Google app password. Never enter your normal
                          Google password.
                        </small>
                      </>
                    )}
                  </>
                )}
                <label>
                  Approved recipients
                  <textarea
                    rows={4}
                    required
                    value={allow}
                    onChange={(e) => edit(e.target.value)}
                    placeholder="One email address per line"
                  />
                </label>
                <small>
                  Approve each recipient before inviting them or enabling their route. Include the sender to
                  test delivery.
                </small>
                <div className="row senderActions">
                  {sender && !addresses.includes(sender.trim().toLowerCase()) && (
                    <button type="button" onClick={() => edit((allow.trim() + '\n' + sender).trim())}>
                      Include sender
                    </button>
                  )}
                  <button className="solid" disabled={busy}>
                    <ShieldCheck />
                    {busy
                      ? 'Checking…'
                      : connected && !change
                        ? 'Save approved recipients'
                        : smtp
                          ? 'Verify and connect'
                          : 'Authorize Gmail'}
                  </button>
                </div>
              </>
            )}
            {!canEdit && connected && <p className="fine">Approved recipients · {s.allow?.join(', ')}</p>}
            {!canEdit && (
              <div className="note">
                <b>Server setup</b>
                {s.sandbox && <p>Use the regular IQMRS server for a real connection.</p>}
                {!s.key && <p>Store a 32-byte encryption key as IQMRS_MAIL_KEY on the host.</p>}
                {!s.secure && <p>Enable secure cookies with IQMRS_SECURE=1 behind HTTPS.</p>}
                {!s.origin ? (
                  <p>Set IQMRS_PUBLIC_URL to your shared HTTPS origin.</p>
                ) : (
                  !originOk && <p>Open the shared site at {s.origin} to edit the sender.</p>
                )}
                <p>See docs/communication.md for the one-time IT setup.</p>
              </div>
            )}
          </form>
          <aside>
            <h3>What uses this sender</h3>
            <p>
              Invitations, email codes and password resets use the server connection automatically. Alerts and
              escalations require a saved Gmail route.
            </p>
            <p className="fine">
              Google sign-in and sending mail use separate permissions.{' '}
              {s.google
                ? 'The Google web client is configured.'
                : 'For Google authorization, IT must set the Google client ID and secret.'}
            </p>
            {s.origin && (
              <small>
                Authorized redirect URI
                <br />
                <code>{s.origin}/gmail/callback</code>
              </small>
            )}
            {s.history.length > 0 && (
              <details>
                <summary>Recent sender changes</summary>
                {s.history.map((item, i) => (
                  <div key={i} className="member">
                    <b>{item.action}</b>
                    <small>
                      {item.sender} · {item.actor} · {new Date(item.at * 1000).toLocaleString()}
                    </small>
                  </div>
                ))}
              </details>
            )}
          </aside>
        </div>
      )}
    </section>
  );
}
