import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import { build } from 'vite';
import { team } from '../hosted/team.mjs';
const db = new DatabaseSync(':memory:');
for (const f of readdirSync('hosted').sort())
  if (f.endsWith('.sql')) db.exec(readFileSync('hosted/' + f, 'utf8'));
const result = await build({
  logLevel: 'error',
  build: { write: false, lib: { entry: 'web/rehearsal.ts', formats: ['es'] } },
});
const logic = await import(
  'data:text/javascript;base64,' + Buffer.from(result[0].output[0].code).toString('base64')
);
const messages = Array.from({ length: 19 }, (_, i) => {
  const d = logic.initial(i);
  logic.windowReading(d, true);
  return Object.fromEntries(['Alert', 'Escalation', 'Closure'].map((k) => [k, logic.message(d, k)]));
});
const owner = 'owner@example.invalid',
  email = 'training@example.invalid',
  origin = 'https://training.example.invalid';
const env = {
  IQMRS_OWNER: owner,
  DB: {
    prepare(sql) {
      const stmt = db.prepare(sql);
      function query(...args) {
        return {
          bind: query,
          first: () => stmt.get(...args),
          run: () => ({ meta: stmt.run(...args) }),
          all: () => ({ results: stmt.all(...args) }),
        };
      }
      return query();
    },
  },
};
const sent = [];
let reject = false;
const ctx = {
  props: {
    CONNECTORS: {
      invoke: async (c, a, args) => {
        if (a === 'get_profile')
          return { status: 'success', result: { structuredContent: { email: owner } } };
        assert.equal(a, 'send_email');
        sent.push(args);
        return reject
          ? { status: 'tool_error' }
          : { status: 'success', result: { structuredContent: { id: 'accepted' } } };
      },
    },
  },
};
async function call(data, as = owner, expected = 200, suffix = '') {
  const headers = {
    origin,
    'content-type': 'application/json',
    'oai-authenticated-user-id': as,
    'oai-authenticated-user-email': as,
  };
  const req = new Request(origin + '/api/team' + suffix, {
    headers,
    method: data ? 'POST' : 'GET',
    body: data ? JSON.stringify({ sender: owner, requestId: crypto.randomUUID(), ...data }) : undefined,
  });
  const r = process.env.IQMRS_TEST_WORKER
    ? await (await import(process.env.IQMRS_TEST_WORKER)).default.fetch(req, env, ctx)
    : await team(req, env, ctx, messages, logic);
  const out = await r.json();
  assert.equal(r.status, expected, JSON.stringify(out));
  return out;
}
test('Only authorized profiles can receive, accept and work on team cases', async () => {
  await call(null, '', 401);
  const invite = { op: 'invite', name: 'Worker', email, role: 'operator', requestId: crypto.randomUUID() };
  assert.equal((await call(null, email)).members, undefined);
  await call(invite, email, 403);
  await call(invite);
  await call(invite, owner, 409);
  assert.equal(sent.length, 1);
  const link = () => sent.at(-1).payload.body.content.split('#invite=')[1].split('\n')[0];
  const first = link();
  const pending = await call();
  assert.equal(pending.members[0].joined, 0);
  assert.ok(!JSON.stringify(pending).includes(first));
  await call({ op: 'resend', email });
  await call({ op: 'accept', token: first }, email, 403);
  await call({ op: 'accept', token: link() }, 'other@example.invalid', 403);
  await call({ op: 'accept', token: link() }, email);
  await call({ op: 'accept', token: link() }, email, 409);
  await call({ op: 'resend', email }, owner, 409);
  await call({ op: 'configure' }, email, 403);
  await call(null, email, 403, '?history=1');
  const slot = 14;
  await call({ op: 'route', slot, owner: email, manager: owner });
  await call({ op: 'spike', slot }, email, 403);
  const { id } = await call({ op: 'spike', slot });
  await call({ op: 'spike', slot }, owner, 409);
  const notify = { op: 'notify', id, revision: 0, kind: 'Alert', email };
  await call({ ...notify, email: 'outside@example.invalid' }, owner, 409);
  await call(notify);
  assert.equal(sent.at(-1).to, email);
  assert.ok(sent.at(-1).payload.body.content.includes(logic.modes[5].question));
  await call({ ...notify, kind: 'Escalation', email: owner }, owner, 400);
  db.exec("UPDATE cases SET state=json_set(state,'$.due',0)");
  await call({ ...notify, kind: 'Escalation', email: owner });
  const advance = (revision, stage, fields) => ({ op: 'advance', id, revision, stage, fields });
  await call(advance(1, 0, { owner: 'Worker' }), email);
  await call(advance(1, 0, { owner: 'Another' }), owner, 409);
  await call(advance(2, 1, { hold: 'training hold' }), email);
  await call(advance(3, 2, { branch: 0, evidence: 'check' }), email);
  await call(advance(4, 3, { action: 'restore', check: 'verify' }), email);
  await call(
    advance(5, 4, {
      n: 200,
      r: 0,
      follow: 200,
      rejects: 0,
      checks: [true, true, true, true],
      notes: 'verified',
    }),
    email,
  );
  const review = advance(6, 5, { approved: true, lesson: 'training lesson', reviewer: 'lead' });
  await call(review, email, 403);
  await call(review);
  assert.equal((await call(null, email)).cases[0].state.stage, 6);
  await call({ ...notify, kind: 'Closure', revision: 7 });
  await call({ op: 'disable', email });
  assert.equal((await call(null, email)).cases, undefined);
  await call({ ...notify, kind: 'Closure', revision: 7 }, owner, 409);
  reject = true;
  await call({ ...invite, requestId: crypto.randomUUID(), email: 'failed@example.invalid' });
  assert.equal((await call()).log[0].status, 'Unconfirmed');
});

test('Shared line revisions, historic case evidence and measurement protection', async () => {
  const plan = structuredClone(logic.original);
  plan.lines.push({ name: 'Cell 5', count: 14, shape: 'Reverse', archived: false });
  plan.points.push({
    ...plan.points[14],
    id: 'P-77',
    line: 5,
    op: 13,
    name: 'Bore',
    unit: 'mm',
    low: 5,
    high: 6,
    base: 0.5,
    critical: 3,
  });
  plan.points[14].mode = 1;
  const publish = { op: 'configure', plan, reason: 'Training fixture change' };
  await call({ ...publish, reason: ' ' }, owner, 400);
  plan.points[19].low = 7;
  await call(publish, owner, 400);
  plan.points[19].low = 5;
  assert.equal((await call(publish)).version, 2);
  await call(publish, owner, 409);
  const history = await call(null, owner, 200, '?history=1');
  assert.equal(history.valid, true);
  assert.equal(history.entries[1].plan.points[19].low, 5);
  const batch = { op: 'measure', slot: 19, values: [5, 5.5, 6, 6.1] };
  await call(batch, owner, 409);
  const { id } = await call({ ...batch, version: 2 });
  assert.ok(id);
  const view = await call();
  const point = view.samples.find((x) => x.slot === 19).point;
  assert.equal(point.r, 1);
  assert.equal(point.trace.version, 2);
  assert.equal(view.cases.find((x) => x.id === id).state.signals[0].record, point.record);
  const previous = view.cases.find((x) => x.closed).state;
  assert.equal(previous.signals[0].trace.version, 1);
  assert.equal(previous.tree.key, logic.modes[5].key);
  plan.version = 2;
  plan.points[19].critical = 4;
  await call(publish, owner, 409);
  for (const table of ['readings', 'plan_versions', 'case_journal']) {
    assert.throws(() => db.exec('DELETE FROM ' + table), /protected|immutable|append/i);
    assert.throws(() => db.exec('UPDATE ' + table + ' SET at=1'), /protected|immutable|append/i);
  }
});
