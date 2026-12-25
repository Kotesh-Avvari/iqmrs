import { frozen, modeFor } from './plan';
import { useState, useEffect } from 'react';
import { ArrowLeft, ArrowRight, Check, Download, ClipboardPenLine, Mail, GitFork } from 'lucide-react';
import {
  type Data,
  type Case,
  type Command,
  type RecordData,
  inc,
  kb,
  line,
  time,
  stages,
  rate,
  pct,
  save,
  request,
} from './domain';
import { Tree, Heading, Modal, Status } from './ui';
import { Quality } from './quality';
function Summary({ work: w }: { work: RecordData }) {
  return (
    <dl>
      {Object.entries({
        Owner: w.owner,
        Containment: w.hold,
        'Root cause': w.cause,
        Evidence: w.evidence,
        Correction: w.action,
        'Action check': w.check,
        Results:
          w.trial &&
          `Trial ${w.trial.r}/${w.trial.n} · Follow-up ${w.trial.rejects}/${w.trial.follow} · ${w.trial.checks.filter(Boolean).length}/4 checks\n${w.trial.notes}`,
        Lesson: w.lesson,
        Reviewer: w.reviewer,
      }).map(
        ([k, v]) =>
          v && (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ),
      )}
    </dl>
  );
}
export function Investigation({
  c,
  data,
  command,
  mail,
  go,
  demo = false,
  shared = false,
}: {
  c: Case;
  data: Data;
  command: Command;
  mail: (n: number) => void;
  go: (s: string) => void;
  demo?: boolean;
  shared?: boolean;
}) {
  const s = frozen(data.plant.stations[c.station], c),
    m = modeFor(s, data.modes, c),
    w = c.work,
    t = c.stage,
    signal = c.signals[0];
  const [branch, pick] = useState<number>(),
    [option, choose] = useState(0),
    [tree, show] = useState(false);
  const [values, set] = useState<Record<string, string>>({
    owner: 'Quality engineer',
    action: m.paths[w.branch]?.[5] || '',
    check: m.paths[w.branch]?.[6] || '',
  });
  const [checks, tick] = useState([false, false, false, false]),
    [ok, approve] = useState(false);
  const [busy, wait] = useState(false);
  const examples: Record<number, Record<string, string>> = {
    1: {
      hold: `Production isolated suspect output from ${s.id} since the last verified check. Quality recorded hold H-024.`,
    },
    2: { evidence: m.paths[branch ?? -1]?.[4] || '' },
    4: {
      n: '200',
      r: '0',
      follow: '200',
      rejects: '0',
      notes:
        'All reference checks passed. Both samples had zero rejects. Quality verified held stock against the disposition record.',
    },
    5: { lesson: `Add this check to the changeover review. ${w.check}`, reviewer: 'Quality lead (demo)' },
  };
  const fill = () => {
    set({ ...values, ...examples[t] });
    if (t === 4) tick(checks.map(() => true));
  };
  const submit = async (back = false) => {
    wait(true);
    try {
      const fields = {
        ...values,
        branch,
        n: +values.n,
        r: +values.r,
        follow: +values.follow,
        rejects: +values.rejects,
        checks,
        approved: ok,
        return: back,
      };
      await command({ op: 'advance', id: c.id, stage: t, fields });
      window.scrollTo(0, 0);
    } catch {
    } finally {
      wait(false);
    }
  };
  const field = (key: string, title: string, type = 'textarea') => {
    const props = {
      required: true,
      value: values[key] || '',
      name: key,
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
        set({ ...values, [key]: e.target.value }),
    };
    return (
      <label>
        {title}
        {type === 'textarea' ? (
          <textarea rows={3} {...props} />
        ) : (
          <input {...props} type={type} min={0} max={1000000} />
        )}
      </label>
    );
  };
  const [ai, enable] = useState(false),
    [suggestion, hint] = useState(''),
    [obs, enter] = useState('');
  useEffect(() => {
    if (t === 2 && !demo)
      request('providers')
        .then((p) => enable(!!p.ai))
        .catch(() => {});
  }, [t, demo]);
  const readonly = !data.admin && t === 5;
  const linked = data.plant.cases.filter(
    (a) => a.stage === 6 && a !== c && frozen(data.plant.stations[a.station], a).mode === s.mode,
  );
  return (
    <>
      <button className="quiet back" onClick={() => go('Incidents')}>
        <ArrowLeft />
        {shared ? 'Team cases' : demo ? 'Simulator' : 'All incidents'}
      </button>
      <Heading
        name={m.defect}
        sub={inc(c.id) + ' · ' + m.context + ' · ' + signal.source}
        actions={
          <>
            <Quality c={c} s={s} m={m} demo={demo} user={data.user?.email} />
            <button
              onClick={() =>
                save(inc(c.id) + '.json', {
                  ...c,
                  checkpoint: s.id,
                  mode: m.defect,
                  mail: data.plant.jobs.filter((j) => j.case === c.id),
                })
              }
            >
              <Download />
              Report
            </button>
            <button onClick={() => mail(c.id)}>
              <Mail />
              Email thread
            </button>
          </>
        }
      />
      <div className="steps">
        {stages.slice(0, 6).map((v, i) => (
          <div className={t === i ? 'active' : t > i ? 'done' : ''} key={i}>
            <span>{t > i ? <Check /> : i + 1}</span>
            {v}
          </div>
        ))}
      </div>
      <div className="work">
        <section className="paper">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            <div className="between">
              <h2>
                {
                  [
                    'Acknowledge the alert',
                    'Record containment',
                    'Failure tree',
                    'Corrective action',
                    'Validation plan',
                    'Quality review',
                    'Closed incident · ' + kb(c.id),
                  ][t]
                }
              </h2>
              {examples[t] && (t !== 2 || branch === 0 || branch === 1) && !readonly && (
                <button type="button" className="quiet" disabled={busy} onClick={fill}>
                  <ClipboardPenLine />
                  Use example
                </button>
              )}
            </div>
            {t === 0 && (
              <>
                <p>Assign responsibility for containment and investigation.</p>
                {field('owner', 'Incident owner', 'text')}
                <div className="note">
                  {c.escalated
                    ? shared
                      ? 'Manager email accepted by Gmail.'
                      : demo
                        ? 'Escalation recorded for the manager role. Only your own inbox can receive demo mail.'
                        : 'The deadline passed. The escalation includes the assigned manager.'
                    : shared
                      ? c.due <= data.now
                        ? 'Escalation due. An administrator can now send the manager email.'
                        : 'Manager email available in ' + (c.due - data.now) + ' seconds unless acknowledged.'
                      : 'Escalation in ' + Math.max(0, c.due - data.now) + ' seconds unless acknowledged.'}
                </div>
              </>
            )}
            {t === 1 && (
              <>
                <p>Identify the affected time window and record the hold from the approved control plan.</p>
                {field('hold', 'Containment record')}
              </>
            )}
            {t === 2 && (
              <>
                {c.attempts.length > 0 && (
                  <p className="danger">Review the previous attempt before confirming the cause again.</p>
                )}
                {ai && (
                  <details>
                    <summary>Local AI · compare hypotheses</summary>
                    <label>
                      Reference result or observation
                      <textarea value={obs} onChange={(e) => enter(e.target.value)} />
                    </label>
                    <button
                      type="button"
                      disabled={!obs.trim() || busy}
                      onClick={async () => {
                        wait(true);
                        try {
                          const { branch } = await request('suggest', { mode: s.mode, observation: obs });
                          hint(
                            branch === 2
                              ? 'Evidence is inconclusive.'
                              : 'Check the ' + m.paths[branch][1] + ' hypothesis. ' + m.paths[branch][3],
                          );
                        } catch {
                          hint('Local model unavailable. Continue with the failure tree.');
                        } finally {
                          wait(false);
                        }
                      }}
                    >
                      Suggest a branch
                    </button>
                    <p>{suggestion} Confirm every cause with independent evidence.</p>
                  </details>
                )}
                <Tree
                  mode={m}
                  branch={branch}
                  onPick={(j) => {
                    if (branch !== j) {
                      pick(j);
                      set({ ...values, evidence: '' });
                    }
                  }}
                />
                {branch === 2 && field('cause', 'New cause')}
                {branch !== undefined && field('evidence', 'Evidence supporting the cause')}
              </>
            )}
            {t === 3 && (
              <>
                <p>
                  <b>{w.cause}</b>
                </p>
                {w.branch < 2 && (
                  <div className="switch">
                    {['Suggested action', 'Alternative action', 'Custom'].map((v, i) => (
                      <button
                        type="button"
                        key={i}
                        aria-pressed={option === i}
                        onClick={() => {
                          choose(i);
                          const [action, check] =
                            i === 0 ? m.paths[w.branch].slice(5) : i === 1 ? m.options[w.branch] : ['', ''];
                          set({ ...values, action, check });
                        }}
                      >
                        {v}
                      </button>
                    ))}
                  </div>
                )}
                {field('action', 'Corrective action taken')}
                {field('check', 'Specific validation check')}
              </>
            )}
            {t === 4 && (
              <>
                <p>
                  Complete all four checks and record at least 200 inspections with zero rejects in each
                  sample. Failed trials reopen the investigation.
                </p>
                {[
                  w.check,
                  'Verify both pass and fail references.',
                  'Reconcile held stock with the disposition record.',
                  'Confirm no recurrence in the follow-up sample.',
                ].map((v, i) => (
                  <label key={i} className="check">
                    <input
                      type="checkbox"
                      checked={checks[i]}
                      onChange={() => tick(checks.map((a, b) => (b === i ? !a : a)))}
                    />
                    {v}
                  </label>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    set({
                      ...values,
                      ...examples[4],
                      r: '1',
                      notes: 'A trial reject recurred. Reopen the investigation.',
                    });
                    tick([true, true, true, false]);
                  }}
                >
                  Use failed trial
                </button>
                <div className="four">
                  {field('n', 'Trial size', 'number')}
                  {field('r', 'Trial rejects', 'number')}
                  {field('follow', 'Follow-up size', 'number')}
                  {field('rejects', 'Follow-up rejects', 'number')}
                </div>
                {field('notes', 'Results and evidence')}
              </>
            )}
            {t >= 5 && (
              <>
                <Summary work={w} />
                {t === 6 ? (
                  <button type="button" onClick={() => go('Knowledge base')}>
                    View knowledge base <ArrowRight />
                  </button>
                ) : readonly ? (
                  <p>Administrator sign-off required.</p>
                ) : (
                  <>
                    {field('lesson', 'Lesson for the next shift')}
                    {field('reviewer', 'Quality reviewer', 'text')}
                    <label className="check">
                      <input
                        type="checkbox"
                        required
                        checked={ok}
                        onChange={(e) => approve(e.target.checked)}
                      />
                      I approve this lesson for reuse. This does not release material.
                    </label>
                  </>
                )}
              </>
            )}
            {t < 6 && !readonly && (
              <div className="row end">
                {t === 5 && (
                  <button disabled={busy} type="button" onClick={() => submit(true)}>
                    Return to investigation
                  </button>
                )}
                <button disabled={busy || (t === 2 && branch === undefined)} className="solid">
                  {
                    [
                      'Acknowledge',
                      'Start investigation',
                      'Confirm cause',
                      'Review validation plan',
                      'Evaluate results',
                      'Approve & close',
                    ][t]
                  }
                  <ArrowRight />
                </button>
              </div>
            )}
          </form>
        </section>
        <aside>
          <div className="between">
            <h3>{s.id} · First signal</h3>
            <small style={{ overflowWrap: 'anywhere' }}>{signal.record}</small>
            <Status text={t === 6 ? 'Closed' : c.severity} />
          </div>
          <div className="reading">
            <strong>{pct(rate(signal))}</strong>
            <span>
              {signal.r} / {signal.n} rejects<small>{pct(m.base)} baseline</small>
            </span>
          </div>
          <button className="quiet" onClick={() => show(true)}>
            <GitFork />
            View failure tree
          </button>
          <h3>Incident history</h3>
          <div className="timeline">
            {[...c.events].reverse().map((e, i) => (
              <small key={i}>
                <time>{time(e.at)}</time>
                {e.label}
              </small>
            ))}
          </div>
          <h3>Mail activity · {c.transport}</h3>
          {data.plant.jobs
            .filter((j) => j.case === c.id)
            .reverse()
            .map((j) => (
              <div key={j.id} className="between job">
                <span>{j.event}</span>
                <Status text={j.status} />
              </div>
            ))}
          {c.attempts.map((a, i) => (
            <details key={i}>
              <summary>Previous attempt {i + 1}</summary>
              <Summary work={a} />
            </details>
          ))}
          {linked.map((l) => (
            <details key={l.id}>
              <summary>Related lesson · {kb(l.id)}</summary>
              <Summary work={l.work} />
            </details>
          ))}
        </aside>
      </div>
      {tree && (
        <Modal close={() => show(false)} title="Failure tree">
          <Tree mode={m} />
        </Modal>
      )}
    </>
  );
}
