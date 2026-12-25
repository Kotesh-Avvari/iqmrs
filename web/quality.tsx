import { useState } from 'react';
import { Printer, ClipboardList } from 'lucide-react';
import { type Case, type Mode, type Station, inc, pct, rate, line } from './domain';
import { Modal } from './ui';
const bones = ['People', 'Machine', 'Method', 'Material', 'Measurement', 'Environment'];
export function Quality({
  c,
  m,
  s,
  demo = false,
  user,
}: {
  c: Case;
  m: Mode;
  s: Station;
  demo?: boolean;
  user?: string;
}) {
  const [open, show] = useState(false);
  const key =
    'iqmrs-tools-' +
    (user || 'private') +
    '-' +
    (demo ? 'demo' : 'work') +
    '-' +
    c.id +
    '-' +
    c.signals[0].at;
  const [notes, write] = useState<Record<string, string>>(() => {
    try {
      return JSON.parse(sessionStorage.getItem(key) || '{}');
    } catch {
      return {};
    }
  });
  function field(name: string, placeholder = '') {
    return (
      <label key={name}>
        {name}
        <input
          value={notes[name] || ''}
          placeholder={placeholder}
          maxLength={500}
          onChange={(e) => {
            const next = { ...notes, [name]: e.target.value };
            write(next);
            try {
              sessionStorage.setItem(key, JSON.stringify(next));
            } catch {}
          }}
        />
      </label>
    );
  }
  const w = c.work,
    trial = w.trial;
  const docs = [
    ['D1 · Team', w.owner],
    [
      'D2 · Problem',
      m.defect +
        ' at ' +
        s.trace.lineName +
        ' OP' +
        s.op +
        ' / ' +
        s.id +
        ' · ' +
        pct(rate(c.signals[0])) +
        ' rejected · ' +
        m.context,
    ],
    ['D3 · Containment', w.hold],
    ['D4 · Cause and evidence', [w.cause, w.evidence].filter(Boolean).join('. ')],
    ['D5 · Corrective action', w.action],
    [
      'D6 · Verification',
      trial
        ? `${trial.r}/${trial.n} trial rejects, ${trial.rejects}/${trial.follow} follow-up rejects. ${trial.notes}`
        : w.check,
    ],
    ['D7 · Prevention', w.lesson || notes['Error-proofing measure']],
    ['D8 · Review', w.reviewer && 'Approved by ' + w.reviewer],
  ];
  return (
    <>
      <button onClick={() => show(true)}>
        <ClipboardList />
        Quality tools & 8D
      </button>
      {open && (
        <Modal title={'Quality tools · ' + inc(c.id)} close={() => show(false)}>
          <div className="worksheet">
            <div className="between">
              <h2>8D report</h2>
              <button onClick={() => window.print()}>
                <Printer />
                Print / PDF
              </button>
            </div>
            <p>
              {c.stage === 6 ? 'Approved training case' : 'Draft · investigation in progress'} ·{' '}
              {s.trace.lineName} OP{s.op} · {s.id} · {inc(c.id)}
            </p>
            <dl>
              {docs.map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v || 'Pending'}</dd>
                </div>
              ))}
            </dl>
            {c.attempts.length > 0 && (
              <p>
                {c.attempts.length} prior attempts. {c.attempts.map((a) => a.trial?.notes).join(' ')}
              </p>
            )}
            <form onSubmit={(e) => e.preventDefault()}>
              <p className="fine">
                Optional working notes stay in this browser tab. Print to keep them with your report.
              </p>
              <details>
                <summary>5 Whys</summary>
                {[1, 2, 3, 4, 5].map((i) =>
                  field('Why ' + i, i === 1 ? m.defect : 'Why did the previous condition occur?'),
                )}
              </details>
              <details>
                <summary>Fishbone · six possible sources</summary>
                <div className="bones">{bones.map((b) => field(b))}</div>
              </details>
              <details>
                <summary>CAPA & error proofing</summary>
                {field('Action owner', w.owner)}
                {field('Due date')}
                {field('Error-proofing measure', 'Poka-yoke to prevent recurrence')}
                {field('Effectiveness review', w.check)}
              </details>
              <details>
                <summary>PFMEA review</summary>
                {field('Failure effect')}
                {field('Potential cause', w.cause)}
                {field('Prevention control')}
                {field('Detection control')}
                {field('Review priority and rationale')}
              </details>
            </form>
            <dl className="printnotes">
              {Object.entries(notes).map(([k, v]) =>
                v ? (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ) : null,
              )}
            </dl>
          </div>
        </Modal>
      )}
    </>
  );
}
