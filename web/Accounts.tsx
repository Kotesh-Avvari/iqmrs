import { useState, useEffect, useRef } from 'react';
import { Eye, EyeOff, UserPlus, Copy, Mail, Smartphone } from 'lucide-react';
import { type Data, request, time, line } from './domain';
import { googleScript, demoSite } from './gmail';
type Providers = {
  google?: string;
  sms: boolean;
  mail: boolean;
  recovery: boolean;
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
              error(
                'Use the verified Google account for an active profile or the designated first owner. Pending invitations require activation.',
              );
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
function preferredLogin() {
  try {
    return localStorage.getItem('iqmrs.personal') === 'yes' ? 'named' : 'admin';
  } catch {
    return 'admin';
  }
}
export function Credentials({ refresh }: { refresh: () => Promise<void> }) {
  const [link] = useState(() => new URLSearchParams(location.hash.slice(1)));
  const [role, set] = useState(
    link.has('reset') ? 'reset' : link.has('invite') ? 'activate' : preferredLogin(),
  );
  const [visible, view] = useState(false),
    [pending, wait] = useState(false),
    [error, fail] = useState(''),
    [notice, inform] = useState('');
  const [challenge, key] = useState(''),
    [destination, remember] = useState(''),
    [cooldown, delay] = useState(0);
  const settings = useProviders();
  const reset = role === 'reset',
    forgot = role === 'forgot',
    requested = role === 'requested',
    recovering = reset || forgot || requested;
  const activate = role === 'activate',
    otp = role === 'email' || role === 'sms',
    builtin = ['admin', 'operator'].includes(role);
  useEffect(() => {
    if (link.has('invite') || link.has('reset')) history.replaceState(null, '', location.pathname);
  }, [link]);
  useEffect(() => {
    if (!cooldown) return;
    const t = setTimeout(() => delay(cooldown - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);
  function changeRole(next: string) {
    set(next);
    key('');
    remember('');
    delay(0);
    fail('');
    inform('');
    view(false);
    if (role === 'reset') link.delete('reset');
  }
  async function requestCode(address: string) {
    const r = await request('account', {
      op: 'challenge',
      purpose: role,
      [role === 'email' ? 'email' : 'phone']: address,
    });
    remember(address);
    key(r.challenge);
    delay(60);
  }
  async function run(action: () => Promise<void>) {
    if (pending) return;
    wait(true);
    fail('');
    inform('');
    try {
      await action();
    } catch (e) {
      fail((e as Error).message || 'Retry in a minute.');
    } finally {
      wait(false);
    }
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const fields = Object.fromEntries(new FormData(e.currentTarget));
        void run(async () => {
          if (requested) return;
          if (forgot) {
            await request('account', { op: 'forgot', email: fields.email });
            changeRole('requested');
            return;
          }
          if (reset) {
            if (fields.password !== fields.confirm) throw Error('Passwords do not match.');
            await request('account', { op: 'reset', token: link.get('reset'), password: fields.password });
            changeRole('named');
            inform('Password changed. Your previous sessions have ended. Sign in with your new password.');
            return;
          }
          if (otp && !challenge) return requestCode(String(fields.email || fields.phone));
          if (activate || otp)
            await request('account', { ...fields, op: activate ? 'activate' : 'verify', challenge });
          else await request('login', { ...fields, role });
          await refresh();
        });
      }}
    >
      <div className="mark">
        <div className="brand">
          <img src="/mark.svg" alt="" />
          IQMRS
        </div>
      </div>
      <h1>
        {reset
          ? 'Set a new password'
          : forgot
            ? 'Forgot password'
            : requested
              ? 'Check your email'
              : activate
                ? 'Activate account'
                : 'Sign in'}
      </h1>
      <p className="loginintro">
        {reset
          ? 'Use a unique password of at least 12 characters. The link expires in 15 minutes.'
          : forgot
            ? 'Enter the address you used to activate a personal profile on this server.'
            : requested
              ? 'If an active profile matches, a one-time link will be sent. Use the newest link within 15 minutes.'
              : 'Quality monitoring and resolution'}
      </p>
      {notice && (
        <p role="status" className="note">
          {notice}
        </p>
      )}
      {!recovering && (
        <label>
          Account
          <select
            name="username"
            value={role}
            disabled={pending}
            onChange={(e) => changeRole(e.target.value)}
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
      )}
      {builtin && (
        <p className="loginhint">
          Built-in account · For emergency or first access only. For daily access, choose{' '}
          <button type="button" className="quiet" onClick={() => changeRole('named')}>
            Email and password
          </button>{' '}
          {settings?.google ? 'or use Google sign-in.' : 'with your personal profile.'}
        </p>
      )}
      {(role === 'email' || forgot || requested) && settings?.sandbox && (
        <p className="loginhint">
          Private test inbox only. On the host, open the latest{' '}
          <code>{role === 'email' ? 'sign-in' : 'reset'}</code> message in <code>var/inbox</code>. Nothing
          goes to Gmail.
        </p>
      )}
      {forgot && (
        <p className="loginhint">
          {settings &&
            !settings.recovery &&
            (!settings.mail ? 'A server sender is required. ' : 'A trusted link address is required. ')}
          For built-in Administrator or Operator access, contact the host administrator. Personal profiles
          must already be active.
        </p>
      )}
      {role === 'email' && !challenge && (
        <p className="loginhint">
          Use an activated email on this server. For a pending profile, choose Accept invitation first.
        </p>
      )}
      {role === 'sms' && !challenge && (
        <p className="loginhint">Use the mobile number verified in My profile, including the country code.</p>
      )}
      {role === 'named' && (
        <p className="loginhint">
          Use your personal IQMRS password. For first access, choose Accept invitation.
        </p>
      )}
      {requested && (
        <p className="loginhint">
          Pending invitations need activation. If nothing arrives, check spam and ask an administrator to
          check Sign-in email history.
        </p>
      )}
      <div key={role}>
        {!builtin &&
          !reset &&
          !requested &&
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
              key={challenge || 'invite'}
              defaultValue={activate ? link.get('invite') || '' : ''}
              required
              inputMode={challenge ? 'numeric' : 'text'}
              autoComplete="one-time-code"
            />
          </label>
        )}
        {challenge && (
          <div className="loginhint">
            If {destination} is active, enter the latest code within five minutes.
            <div className="row">
              <button type="button" className="quiet" disabled={pending} onClick={() => changeRole(role)}>
                Start again
              </button>
              <button
                type="button"
                className="quiet"
                disabled={pending || cooldown > 0}
                onClick={() => run(() => requestCode(destination))}
              >
                {cooldown ? 'Resend in ' + cooldown + 's' : 'Resend code'}
              </button>
            </div>
          </div>
        )}
        {!otp && !forgot && !requested && (
          <label>
            {reset ? 'New password' : activate ? 'Create a password · 12+ characters' : 'Password'}
            <span className="password">
              <input
                required
                name="password"
                minLength={activate || reset ? 12 : undefined}
                type={visible ? 'text' : 'password'}
                autoComplete={activate || reset ? 'new-password' : 'current-password'}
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
        {reset && (
          <label>
            Confirm new password
            <input
              name="confirm"
              type={visible ? 'text' : 'password'}
              minLength={12}
              autoComplete="new-password"
              required
            />
          </label>
        )}
      </div>
      {error && (
        <p role="alert" className="danger">
          {error}
        </p>
      )}
      {!requested && (
        <button className="solid" disabled={pending || (forgot && !settings?.recovery)}>
          {pending
            ? 'Please wait…'
            : reset
              ? 'Save new password'
              : forgot
                ? 'Email reset link'
                : activate
                  ? 'Activate account'
                  : otp && !challenge
                    ? 'Request code'
                    : 'Sign in'}
        </button>
      )}
      <div className="loginlinks">
        {recovering ? (
          <button type="button" className="quiet" disabled={pending} onClick={() => changeRole('named')}>
            Back to sign in
          </button>
        ) : (
          <button type="button" className="quiet" disabled={pending} onClick={() => changeRole('forgot')}>
            Forgot password?
          </button>
        )}
        {reset && (
          <button type="button" className="quiet" disabled={pending} onClick={() => changeRole('forgot')}>
            Request another link
          </button>
        )}
        {!recovering && !activate && (
          <button type="button" className="quiet" disabled={pending} onClick={() => changeRole('activate')}>
            Accept invitation
          </button>
        )}
      </div>
      {!recovering && !activate && settings?.google && (
        <Google id={settings.google} refresh={refresh} error={fail} />
      )}
      {!recovering && (
        <details>
          <summary>First time signing in?</summary>
          <p>
            If IT has nominated your Google email as the first owner, sign in with Google. Otherwise, use the
            built-in password from the host administrator once, then set up a personal account in Admin →
            People. The initial host files are var/admin.txt and var/operator.txt unless the installer
            supplied passwords.
          </p>
          <p>
            Choose Accept invitation with the email and private code from your administrator. Activate your
            profile before using a password, email code or Google sign-in. A mobile number must be verified
            under My profile first.
          </p>
          <p>
            Google sign-in needs a configured web client. Mobile OTP needs Twilio Verify. Connecting Gmail in
            the demo only affects demonstration emails.
          </p>
        </details>
      )}
      {!recovering && (
        <p className="fine">
          <a target="_blank" rel="noreferrer" href={demoSite}>
            Open the online Gmail demo
          </a>{' '}
          or{' '}
          <a target="_blank" rel="noreferrer" href={demoSite + '/?team=1'}>
            sign in to the online team
          </a>{' '}
          with ChatGPT.
        </p>
      )}
    </form>
  );
}
export function Accounts({ data, profile = false }: { data: Data; profile?: boolean }) {
  const [personal, wizard] = useState(false);
  const [destination, setDestination] = useState('');
  const [delivery, log] = useState<{ at: number; email: string; status: string }[]>([]);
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
    log(response.delivery || []);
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
        if (r.invite) {
          invite(r.invite);
          setDestination((fields as { email: string }).email);
        }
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
              These profiles belong to this server. Use Gmail & demo for automatic delivery here.{' '}
              <a href={demoSite + '/?team=1'} target="_blank" rel="noreferrer">
                Open the separate online team console
              </a>{' '}
              for separate ChatGPT accounts and manually confirmed sends.
            </p>
            {root && data.user?.email === 'admin' && (
              <div className="note setupAccess">
                <h3>Use your own administrator account</h3>
                <p>
                  Keep the built-in login for emergencies. Activate a personal super admin profile to use an
                  email and password, Google sign-in or an email code.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    wizard(!personal);
                    invite('');
                    say('');
                  }}
                >
                  {personal ? 'Invite a colleague' : 'Set up my administrator profile'}
                </button>
              </div>
            )}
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
              Reset links ·{' '}
              {p?.recovery
                ? p.sandbox
                  ? 'Private test inbox only'
                  : 'Gmail with configured HTTPS link'
                : 'Configure a sender and trusted link address'}
              <br />
              Google sign-in · {p?.google ? 'Enabled' : 'Needs a web client ID'}
              <br />
              Mobile OTP · {p?.sms ? 'Configured' : 'Twilio Verify required'}
            </p>
            <details>
              <summary>Sign-in email history</summary>
              <p>
                Last 20 attempts for activated accounts. Refresh to check the result. Only approved recipients
                can receive Gmail. A pending account needs its invitation first.
              </p>
              {delivery.length === 0 && <small>No sign-in emails recorded.</small>}
              {delivery.map((item, i) => (
                <div className="member" key={i}>
                  <b>{item.email}</b>
                  <small>
                    {item.status} · {new Date(item.at * 1000).toLocaleString()}
                  </small>
                </div>
              ))}
            </details>
          </section>
          <form
            key={String(personal)}
            className="paper"
            onSubmit={(e) => {
              e.preventDefault();
              send(Object.fromEntries(new FormData(e.currentTarget)), 'invite');
            }}
          >
            <h2>{personal ? 'My administrator profile' : 'Invite someone'}</h2>
            {personal && (
              <p>
                Use your own email. You will have super admin access after activation. If you already have a
                profile, sign in with that address.
              </p>
            )}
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
              <select key={String(personal)} name="role" defaultValue={personal ? 'super' : 'operator'}>
                {Object.entries(roles)
                  .filter(([id]) => (personal ? id === 'super' : root || id === 'operator'))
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
                {personal && (
                  <p>
                    <button
                      type="button"
                      onClick={() => {
                        location.hash = new URLSearchParams({ invite: code, email: destination }).toString();
                      }}
                    >
                      Activate my profile
                    </button>
                  </p>
                )}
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
