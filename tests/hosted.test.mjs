import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gmail } from '../hosted/worker.mjs';
import { build } from 'vite';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
const result = await build({
  logLevel: 'error',
  build: { write: false, lib: { entry: 'web/rehearsal.ts', formats: ['es'] } },
});
const logic = await import(
  'data:text/javascript;base64,' + Buffer.from(result[0].output[0].code).toString('base64')
);
const messages = Array.from({ length: 19 }, (_, i) => {
  const d = logic.initial(i);
  logic.windowReading(d, false);
  assert.equal(d.plant.cases.length, 0);
  logic.windowReading(d, true);
  assert.equal(d.plant.cases.length, 1);
  return Object.fromEntries(
    ['Test', 'Alert', 'Escalation', 'Closure'].map((event) => [event, logic.message(d, event)]),
  );
});
const origin = 'https://example.invalid';
const email = 'user@example.invalid';
const db = new DatabaseSync(':memory:');
db.exec(readFileSync('hosted/0000_claims.sql', 'utf8'));
const env = {
  DB: {
    prepare(sql) {
      return {
        bind(...values) {
          return {
            run() {
              return { meta: db.prepare(sql).run(...values) };
            },
          };
        },
      };
    },
  },
};
let sent = [];
let fail = false;
const ctx = {
  props: {
    CONNECTORS: {
      invoke: async (connector, action, args) => {
        if (action === 'get_profile') return { status: 'success', result: { structuredContent: { email } } };
        if (action !== 'send_email') throw Error('unexpected operation');
        sent.push(args);
        return fail
          ? { status: 'tool_error' }
          : { status: 'success', result: { structuredContent: { id: 'example-id' } } };
      },
    },
  },
};
function call(body, headers = {}) {
  return gmail(
    new Request(origin + '/api/gmail', {
      method: 'POST',
      headers: {
        origin,
        'Content-Type': 'application/json',
        'oai-authenticated-user-id': 'visitor',
        ...headers,
      },
      body: JSON.stringify(body),
    }),
    env,
    ctx,
    messages,
  );
}
test('Real sends require sign-in, a matching mailbox and same-origin POST', async () => {
  const args = { event: 'Alert', index: 0, requestId: crypto.randomUUID(), email };
  assert.equal((await call(args, { 'oai-authenticated-user-id': '' })).status, 401);
  assert.equal((await call(args, { origin: 'https://another.example' })).status, 403);
  assert.equal((await call({ ...args, email: 'other@example.invalid' })).status, 409);
  assert.equal((await call({ ...args, to: 'other@example.invalid' })).status, 400);
  assert.equal((await call({ event: 'Profile' })).status, 200);
  assert.equal(sent.length, 0);
});
test('Mock connector sends the correct tree once to self for every checkpoint', async () => {
  for (let index = 0; index < 19; index++) {
    const args = { event: 'Alert', index, requestId: crypto.randomUUID(), email };
    const r = await call(args);
    assert.equal((await r.json()).status, 'success');
    const m = sent.at(-1);
    assert.equal(m.to, 'me');
    assert.equal(m.cc, undefined);
    assert.match(m.payload.body.content, /16 of 400/);
    assert.ok(
      m.payload.body.content.includes(logic.modes[logic.initial(index).plant.stations[0].mode].question),
    );
    assert.equal((await call(args)).status, 409);
  }
  assert.equal(sent.length, 19);
});
test('A provider failure never becomes a success and the request is never replayed', async () => {
  fail = true;
  const args = { event: 'Escalation', index: 0, requestId: crypto.randomUUID(), email };
  assert.equal((await (await call(args)).json()).status, 'tool_error');
  assert.equal((await call(args)).status, 409);
  assert.equal(sent.length, 20);
});
