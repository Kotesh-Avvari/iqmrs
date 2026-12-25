import { useState, useEffect, useRef } from 'react';
import { Eye, EyeOff, UserPlus, Copy, Mail, Smartphone } from 'lucide-react';
import { type Data, request, time, line } from './domain';
import { googleScript, demoSite } from './gmail';
type Providers = {
  google?: string;
  sms: boolean;
  mail: boolean;
  sandbox?: boolean;
  mobile: boolean;
  whatsapp: boolean;
};
type User = {
  name: string;
  email: string;
  role: string;
  joined: boolean;
  active: boolean;
  delivery?: string;
  sentAt?: number;
  expires?: number;
};
type Profile = { name: string; phone?: string; station?: number; channel?: string };
const roles: Record<string, string> = { operator: 'Operator', admin: 'Administrator', super: 'Super admin' };
function useProviders() {
  const [settings, set] = useState<Providers>();
  useEffect(() => {
    request('providers')
      .then(set)
      .catch(() => set(undefined));
  }, []);
  return settings;
}
function Google({
  id,
  refresh,
  error,
}: {
  id: string;
  refresh: () => Promise<void>;
  error: (msg: string) => void;
}) {
  const button = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let mounted = true;
    googleScript()
      .then(() => {
        if (!mounted || !button.current) return;
        window.google.accounts.id.initialize({
          client_id: id,
          callback: async (v: { credential: string }) => {
            try {
              await request('account', { op: 'google', credential: v.credential });
              await refresh();
            } catch {
              error('Sign in with the Google account for your active invitation.');
            }
          },
        });
        window.google.accounts.id.renderButton(button.current, { theme: 'outline', size: 'large' });
      })
      .catch((e) => error(e.message));
    return () => {
      mounted = false;
    };
  }, [id]);
  return <div ref={button} />;
}
export function Credentials({ refresh }: { refresh: () => Promise<void> }) {
  const [link] = useState(() => new URLSearchParams(location.hash.slice(1)));
  useEffect(() => {
    if (link.has('invite')) history.replaceState(null, '', location.pathname);
  }, [link]);
  const [role, set] = useState(link.has('invite') ? 'activate' : 'admin'),
    [visible, view] = useState(false),
    [error, fail] = useState(''),
    [pending, wait] = useState(false),
    [challenge, key] = useState(''),
    settings = useProviders();
  const otp = role === 'sms' || role === 'email',
    activate = role === 'activate',
    builtin = ['admin', 'operator'].includes(role);
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        fail('');
        wait(true);
        const fields = Object.fromEntries(new FormData(e.currentTarget));
        try {
          if (otp && !challenge) {
            const r = await request('account', { ...fields, op: 'challenge', purpose: role });
            key(r.challenge);
            return;
          }
          if (activate || otp)
            await request('account', { ...fields, op: activate ? 'activate' : 'verify', challenge });
          else await request('login', { ...fields, role });
          await refresh();
        } catch (e) {
          fail((e as Error).message || 'Sign in failed. Try again in a minute.');
        } finally {
          wait(false);
        }
      }}
    >
      <div className="mark">
        <div className="brand">
          <img src="/mark.svg" alt="" />
          IQMRS
        </div>
      </div>
      <h1>{activate ? 'Activate account' : 'Sign in'}</h1>
      <p>Quality monitoring and resolution</p>
      <label>
        Account
        <select
          name="username"
          value={role}
          onChange={(e) => {
            set(e.target.value);
            key('');
            fail('');
            view(false);
          }}
        >
          <option value="admin">Administrator</option>
          <option value="operator">Operator</option>
          <option value="named">Email and password</option>
          <option value="activate">Accept invitation</option>
          <option value="email" disabled={!settings?.mail}>
            Email code{!settings?.mail ? ' · setup needed' : settings.sandbox ? ' · local inbox only' : ''}
          </option>
          <option value="sms" disabled={!settings?.sms}>
            Mobile OTP{!settings?.sms ? ' · setup needed' : ''}
          </option>
        </select>
      </label>
      <div key={role}>
        {!builtin &&
          !challenge &&
          (role === 'sms' ? (
            <label>
              Verified mobile
              <input type="tel" placeholder="+91…" name="phone" required />
            </label>
          ) : (
            <label>
              Email address
              <input
                type="email"
                name="email"
                defaultValue={activate ? link.get('email') || '' : ''}
                autoComplete="username"
                required
              />
            </label>
          ))}
        {(activate || challenge) && (
          <label>
            {challenge ? 'One-time code' : 'Private invitation code'}
            <input
              name="code"
              defaultValue={activate ? link.get('invite') || '' : ''}
              required
              autoComplete="one-time-code"
            />
          </label>
        )}
        {challenge && (
          <p>
            If the account is active, use the code within five minutes.{' '}
            <button className="quiet" type="button" onClick={() => key('')}>
              Start again
            </button>
          </p>
        )}
        {!otp && (
          <label>
            {activate ? 'Create a password · 12+ characters' : 'Password'}
            <span className="password">
              <input
                required
                name="password"
                minLength={activate ? 12 : undefined}
                type={visible ? 'text' : 'password'}
                autoComplete={activate ? 'new-password' : 'current-password'}
              />
              <button
                type="button"
                className="quiet"
                aria-label={visible ? 'Hide password' : 'Show password'}
                onClick={() => view(!visible)}
              >
                {visible ? <EyeOff /> : <Eye />}
              </button>
            </span>
          </label>
        )}
      </div>
      {error && (
        <p role="alert" className="danger">
          {error}
        </p>
      )}
      <button className="solid" disabled={pending}>
        {pending
          ? 'Please wait…'
          : activate
            ? 'Activate account'
            : otp && !challenge
              ? 'Request code'
              : 'Sign in'}
      </button>
      {settings?.google && <Google id={settings.google} refresh={refresh} error={fail} />}
      <details>
        <summary>First time signing in?</summary>
        <p>
          Choose Accept invitation with the email and private code from your admin. For initial setup, the
          host stores built-in passwords in <code>var/admin.txt</code> and <code>var/operator.txt</code>{' '}
          unless the installer set them.
        </p>
      </details>
      <p className="fine">
        <a target="_blank" rel="noreferrer" href={demoSite}>
          Open the online Gmail demo
        </a>{' '}
        with ChatGPT sign-in.
      </p>
    </form>
  );
}
export function Accounts({ data, profile = false }: { data: Data; profile?: boolean }) {
  const [users, set] = useState<User[]>([]),
    [me, own] = useState<Profile | null>(),
    [error, fail] = useState(''),
    [code, invite] = useState(''),
    [challenge, key] = useState(''),
    [busy, wait] = useState(false),
    [info, say] = useState(''),
    p = useProviders();
  const root = data.user?.role === 'super';
  async function refresh() {
    const response = await request('account');
    set(response.users);
    own(response.profile);
  }
  useEffect(() => {
    refresh().catch((e) => fail(e.message));
  }, []);
  async function send(fields: object, op: string) {
    wait(true);
    say('');
    fail('');
    invite('');
    try {
      const r = await request('account', { op, ...fields });
      if (r.delivery) {
        say(r.delivery);
        if (r.invite) invite(r.invite);
      } else if (r.challenge) key(r.challenge);
      else {
        key('');
        say(op === 'verify' ? 'Mobile verified. Use Mobile OTP on your next sign-in.' : 'Saved.');
      }
      await refresh();
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <div className="members">
      {error && (
        <p className="danger" role="alert">
          {error}
        </p>
      )}
      {info && <p role="status">{info}</p>}
      {profile ? (
        <>
          <h3>
            {me?.name || 'Built-in account'} · {roles[data.user!.role]}
          </h3>
          {me ? (
            <>
              <p>
                {data.user!.email} · {me.phone || 'No verified mobile'}
              </p>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  send(
                    { ...Object.fromEntries(new FormData(e.currentTarget)), purpose: 'bind', challenge },
                    challenge ? 'verify' : 'challenge',
                  );
                }}
              >
                {challenge ? (
                  <label>
                    SMS code
                    <input required name="code" autoComplete="one-time-code" />
                  </label>
                ) : (
                  <label>
                    Mobile with country code
                    <input
                      required
                      name="phone"
                      type="tel"
                      placeholder="+91…"
                      pattern="\+[1-9][0-9]{7,14}"
                      disabled={!p?.sms}
                    />
                  </label>
                )}
                <button className="solid" disabled={busy || !p?.sms}>
                  <Smartphone />
                  {challenge ? 'Verify number' : 'Send verification code'}
                </button>
                {challenge && (
                  <button type="button" onClick={() => key('')}>
                    Cancel
                  </button>
                )}
                {!p?.sms && <p>Mobile verification needs Twilio Verify credentials on the server.</p>}
              </form>
              {me.phone && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const form = new FormData(e.currentTarget);
                    send({ station: Number(form.get('station')), channel: form.get('channel') }, 'subscribe');
                  }}
                >
                  <label>
                    My alert checkpoint
                    <select name="station" defaultValue={me.station ?? 0}>
                      {data.plant.stations.map((s, i) => (
                        <option disabled={s.trace.point.archived} key={i} value={i}>
                          {s.trace.lineName} · OP{s.op} · {s.id} · {s.trace.point.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Mobile alerts
                    <select name="channel" defaultValue={me.channel || 'off'}>
                      <option value="off">Off</option>
                      <option value="sms" disabled={!p?.mobile}>
                        SMS
                      </option>
                      <option value="whatsapp" disabled={!p?.whatsapp}>
                        WhatsApp
                      </option>
                    </select>
                  </label>
                  <p className="fine">
                    Only new email-enabled incidents can send real mobile updates. Provider charges may apply.
                  </p>
                  <button disabled={busy}>Save my preference</button>
                </form>
              )}
            </>
          ) : (
            me === null && (
              <p>
                Use a named account for a personal mobile number. The first administrator can invite
                themselves under Admin → People, sign out, and choose Accept invitation.
              </p>
            )
          )}
        </>
      ) : (
        <div className="work">
          <section>
            <div className="between">
              <h2>Team access</h2>
              <button onClick={() => refresh().catch((e) => fail(e.message))}>Refresh</button>
            </div>
            <p>
              These profiles belong to this server.{' '}
              <a href={demoSite + '/?team=1'} target="_blank" rel="noreferrer">
                Open the separate online team console
              </a>{' '}
              to invite colleagues through connected Gmail.
            </p>
            {users.length === 0 && <p>No named accounts yet. Create a private invitation to get started.</p>}
            {users.map((u) => (
              <div className="between member" key={u.email}>
                <div>
                  <b>{u.name}</b>
                  <small>
                    {u.email} · {roles[u.role]} ·{' '}
                    {!u.active
                      ? 'Disabled'
                      : u.joined
                        ? 'Active'
                        : (u.expires || 0) < data.now
                          ? 'Expired'
                          : 'Pending activation'}
                  </small>
                  {!u.joined && (
                    <small>
                      {u.delivery || 'No email recorded'}{' '}
                      {u.sentAt && ' · ' + new Date(u.sentAt * 1000).toLocaleString()}
                    </small>
                  )}
                </div>
                {!u.joined && u.active && (root || u.role === 'operator') && (
                  <button
                    disabled={busy}
                    onClick={() => {
                      if (
                        confirm(
                          'Replace the previous activation code for ' +
                            u.email +
                            (data.sender ? ' and send an invitation by Gmail?' : '?'),
                        )
                      )
                        send({ email: u.email }, 'resend');
                    }}
                  >
                    Resend
                  </button>
                )}
                {data.user?.email !== u.email && (root || u.role === 'operator') && (
                  <button
                    disabled={busy}
                    onClick={() => {
                      if (!u.active || confirm('Disable this account and end all its sessions?'))
                        send({ email: u.email }, u.active ? 'disable' : 'enable');
                    }}
                  >
                    {u.active ? 'Disable' : 'Enable'}
                  </button>
                )}
              </div>
            ))}
            <h3>Sign-in services</h3>
            <p>
              Email codes ·{' '}
              {p?.mail ? (data.sender ? 'Gmail' : 'Private SMTP inbox only') : 'No sender configured'}
              <br />
              Google sign-in · {p?.google ? 'Enabled' : 'Needs a web client ID'}
              <br />
              Mobile OTP · {p?.sms ? 'Configured' : 'Twilio Verify required'}
            </p>
          </section>
          <form
            className="paper"
            onSubmit={(e) => {
              e.preventDefault();
              send(Object.fromEntries(new FormData(e.currentTarget)), 'invite');
            }}
          >
            <h2>Invite someone</h2>
            <label>
              Name
              <input name="name" maxLength={90} required />
            </label>
            <label>
              Email address
              <input type="email" name="email" required />
            </label>
            <label>
              Access
              <select name="role">
                {Object.entries(roles)
                  .filter(([id]) => root || id === 'operator')
                  .map(([id, label]) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
              </select>
            </label>
            <button className="solid" disabled={busy}>
              <UserPlus />
              {data.sender ? 'Create & email invitation' : 'Create invitation'}
            </button>
            <p className="fine">
              {data.sender
                ? 'Approved addresses receive a link when the shared server URL is configured.'
                : p?.sandbox
                  ? 'Test inbox only. No email will reach a colleague.'
                  : 'Manual code only. No email will be sent.'}{' '}
              Invitations expire in 24 hours. Resending replaces the earlier code.
            </p>
            {code && (
              <div className="note">
                <b>Single-use invitation</b>
                <p>
                  <code>{code}</code>
                </p>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(code);
                      say('Copied.');
                    } catch {
                      fail('Select and copy the invitation code manually.');
                    }
                  }}
                >
                  <Copy />
                  Copy code
                </button>
              </div>
            )}
          </form>
        </div>
      )}
    </div>
  );
}
export function Inbox({ data, open }: { data: Data; open: (id: number) => void }) {
  const key = 'iqmrs-read-' + data.user?.email;
  const [seen, mark] = useState(Number(localStorage.getItem(key) || 0));
  const jobs = data.plant.jobs.filter((j) => j.case);
  return (
    <>
      <div className="between">
        <p>{jobs.filter((j) => j.id >= seen).length} unread in this browser</p>
        <button
          onClick={() => {
            const n = data.plant.jobs.length;
            mark(n);
            localStorage.setItem(key, String(n));
          }}
        >
          Mark all read
        </button>
      </div>
      {[...jobs].reverse().map((j) => (
        <div className="between member" key={j.id}>
          <span>
            <b>
              {j.id >= seen ? 'New · ' : ''}
              {j.event}
            </b>
            <small>
              {time(j.at)} · {j.station}
            </small>
          </span>
          <button onClick={() => open(j.case)}>
            <Mail />
            Open case
          </button>
        </div>
      ))}
    </>
  );
}
