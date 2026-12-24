import { useState, useEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import {
  LogOut,
  LayoutDashboard,
  NotebookTabs,
  Settings2,
  BookOpen,
  ArrowRight,
  Eye,
  EyeOff,
  CircleHelp,
} from 'lucide-react';
import { type Data, type Command, request, inc } from './domain';
import { Overview } from './Overview';
import { Admin } from './Admin';
import { Investigation } from './Investigation';
import { CaseList, Modal, MailView } from './ui';
import './style.css';

function Brand() {
  return (
    <div className="brand">
      <img src="/mark.svg" alt="" />
      IQMRS
    </div>
  );
}
function Login({ refresh }: { refresh: () => Promise<void> }) {
  const [role, set] = useState('admin'),
    [visible, view] = useState(false),
    [error, fail] = useState(''),
    [pending, wait] = useState(false);
  return (
    <div className="login">
      <div className="photo">
        <Brand />
        <div>
          <span className="eyebrow">Assembly quality</span>
          <h1>
            From the first reject
            <br />
            to a verified fix.
          </h1>
        </div>
      </div>
      <div className="loginbox">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const password = new FormData(e.currentTarget).get('password');
            wait(true);
            try {
              await request('login', { role, password });
              await refresh();
            } catch {
              fail('Sign-in failed. Check the role and password or try again in a minute.');
            } finally {
              wait(false);
            }
          }}
        >
          <div className="mark">
            <Brand />
          </div>
          <h1>Sign in</h1>
          <p>Quality monitoring and resolution</p>
          <label>
            Account
            <select name="username" value={role} onChange={(e) => set(e.target.value)}>
              <option value="admin">Administrator</option>
              <option value="operator">Operator</option>
            </select>
          </label>
          <label>
            Password
            <span className="password">
              <input
                required
                autoComplete="current-password"
                name="password"
                type={visible ? 'text' : 'password'}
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
          {error && (
            <p role="alert" className="danger">
              {error}
            </p>
          )}
          <button className="solid" disabled={pending}>
            {pending ? 'Signing in…' : 'Sign in'}
            <ArrowRight />
          </button>
          <details>
            <summary>First time signing in?</summary>
            <p>
              Use the private password provided by your administrator. On the host computer, initial passwords
              are in <code>var/{role}.txt</code> unless configured by the installer.
            </p>
          </details>
        </form>
      </div>
    </div>
  );
}
function App() {
  const [data, setData] = useState<Data | null>(),
    [page, setPage] = useState('Overview'),
    [index, setIndex] = useState(0),
    [focus, set] = useState(0);
  const [modal, show] = useState<number | string>(),
    [error, fail] = useState(''),
    [toast, write] = useState('');
  const generation = useRef(0),
    timer = useRef(0);
  const notify = (s: string) => {
    clearTimeout(timer.current);
    write(s);
    timer.current = window.setTimeout(() => write(''), 4000);
  };
  function go(s: string) {
    setPage(s);
    show(undefined);
    window.scrollTo(0, 0);
  }
  const refresh = async () => {
    const id = ++generation.current;
    try {
      const d = await request('state');
      if (id === generation.current) {
        setData(d);
        fail('');
      }
    } catch (e) {
      if (id !== generation.current) return;
      if ((e as { status: number }).status === 401) {
        setData(null);
        go('Overview');
        fail('');
      } else fail('Connection lost. Reconnecting…');
    }
  };
  useEffect(() => {
    refresh();
  }, []);
  useEffect(() => {
    if (!data) return;
    const clock = window.setInterval(refresh, 1000);
    return () => clearInterval(clock);
  }, [!!data]);
  const act: Command = async (body) => {
    try {
      const result = await request('action', body);
      await refresh();
      if (result.label) notify(result.label);
      if (body.op === 'sample') notify(result.id ? inc(result.id) + ' updated' : 'Normal sample recorded');
      return result;
    } catch (e) {
      notify((e as Error).message);
      throw e;
    }
  };
  if (data === undefined)
    return (
      <div className="empty">
        {error || 'Connecting to IQMRS…'}
        {error && <button onClick={refresh}>Retry</button>}
      </div>
    );
  if (!data) return <Login refresh={refresh} />;
  const open = (n: number) => {
      set(n);
      go('Incident');
    },
    c = data.plant.cases.find((a) => a.id === focus),
    count = data.plant.cases.filter((c) => c.stage < 6).length;
  const icons = [LayoutDashboard, NotebookTabs, BookOpen, Settings2];
  return (
    <>
      <header>
        <div className="wrap bar">
          <Brand />
          <nav>
            {['Overview', 'Incidents', 'Knowledge base', 'Admin'].slice(0, data.admin ? 4 : 3).map((n, i) => {
              const Icon = icons[i];
              return (
                <button
                  key={n}
                  aria-current={page === n || (i === 1 && page === 'Incident') ? 'page' : undefined}
                  onClick={() => go(n)}
                >
                  <Icon />
                  {n}
                  {i === 1 && count > 0 && <span>{count}</span>}
                </button>
              );
            })}
          </nav>
          <div className="tools">
            <button aria-label="Walkthrough" title="Walkthrough" onClick={() => show('guide')}>
              <CircleHelp />
            </button>
            <span>{data.admin ? 'Admin' : 'Operator'}</span>
            <button
              title="Sign out"
              aria-label="Sign out"
              onClick={async () => {
                try {
                  await request('logout', {});
                  generation.current++;
                  setData(null);
                  go('Overview');
                } catch {
                  notify('Sign out failed. Check the connection.');
                }
              }}
            >
              <LogOut />
            </button>
          </div>
        </div>
      </header>
      <main className="wrap">
        {error && <div className="danger">{error}</div>}
        {page === 'Overview' ? (
          <Overview data={data} command={act} open={open} mail={show} index={index} setIndex={setIndex} />
        ) : page === 'Incident' && c ? (
          <Investigation key={focus + '-' + c.stage} c={c} data={data} command={act} mail={show} go={go} />
        ) : page === 'Admin' && data.admin ? (
          <Admin data={data} command={act} notify={notify} />
        ) : (
          <CaseList data={data} open={open} library={page === 'Knowledge base'} />
        )}
        <footer>IQMRS 2.0 · Training data only · No machine control or material release</footer>
      </main>
      {modal !== undefined && (
        <Modal
          close={() => show(undefined)}
          title={modal === 'guide' ? 'Run the demonstration' : 'Email thread · ' + inc(+modal)}
        >
          {modal === 'guide' ? (
            <ol>
              <li>
                Choose a line and station, then select Start PLC simulator. It records a normal window and a
                spike in eight seconds.
              </li>
              <li>
                Open Email. Wait for the escalation, then acknowledge the incident and record containment.
              </li>
              <li>
                Choose Pass on the failure tree. Use example to enter evidence. Compare the actions and verify
                both samples.
              </li>
              <li>
                Approve the lesson as an administrator. Find it in Knowledge base. Closed cases remain
                available after sign-out.
              </li>
              <li>
                Gmail-enabled routes send real training emails. Review the admin delivery log before repeating
                the exercise.
              </li>
            </ol>
          ) : (
            <MailView
              jobs={data.plant.jobs.filter((j) => j.case === modal)}
              admin={data.admin}
              command={act}
              notify={notify}
            />
          )}
          {toast && (
            <div role="status" className="toast">
              {toast}
            </div>
          )}
        </Modal>
      )}
      {toast && modal === undefined && (
        <div role="status" className="toast">
          {toast}
        </div>
      )}
    </>
  );
}
createRoot(document.getElementById('root')!).render(<App />);
