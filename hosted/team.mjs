// Sites supplies identity and Gmail consent. Only the named owner can grant admin access.
const connector = 'connector_2128aebfecb84f64a069897515042a44';
const reply = (data, status = 200) =>
  Response.json(data, {
    status,
    headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' },
  });
const fail = (message, status = 400) => reply({ message }, status);
const digest = async (token) =>
  Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))), (n) =>
    n.toString(16).padStart(2, '0'),
  ).join('');
const field = (v, k) => (typeof v?.[k] === 'string' ? v[k].trim() : '');
const valid = (s) => s.length <= 254 && /^[A-Za-z0-9._+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(s);
function result(r) {
  if (r?.status !== 'success') return {};
  if (r.result?.structuredContent) return r.result.structuredContent;
  for (const part of r.result?.content || [])
    try {
      return JSON.parse(part.text);
    } catch {}
  return {};
}
export async function team(request, env, ctx, messages, logic) {
  const time = Math.floor(Date.now() / 1000),
    url = new URL(request.url);
  const uid = request.headers.get('oai-authenticated-user-id'),
    me = request.headers.get('oai-authenticated-user-email')?.toLowerCase();
  if (!uid || !me) return fail('Sign in with ChatGPT to open your team workspace.', 401);
  if (!env.IQMRS_OWNER || !env.DB) return fail('Team access has not been configured.', 503);
  const q = (sql, ...args) => (args.length ? env.DB.prepare(sql).bind(...args) : env.DB.prepare(sql));
  const all = async (sql, ...args) => (await q(sql, ...args).all()).results;
  const run = async (sql, ...args) => (await q(sql, ...args).run()).meta.changes;
  try {
    const root = me === env.IQMRS_OWNER;
    const role = root
      ? 'owner'
      : (await q('SELECT role FROM members WHERE uid=? AND enabled=1', uid).first())?.role;
    const admin = root || role === 'admin';
    if (request.method === 'GET') {
      if (!role) return reply({ me, role: 'visitor' });
      const members = admin
        ? await all(
            'SELECT email,name,role,enabled,expiry,uid IS NOT NULL AS joined FROM members ORDER BY invited DESC LIMIT 200',
          )
        : [];
      const routes = admin ? await all('SELECT * FROM routes') : [];
      const log = admin ? await all('SELECT * FROM delivery ORDER BY created DESC,rowid DESC LIMIT 100') : [];
      const cases = await all('SELECT * FROM cases ORDER BY closed,id DESC LIMIT 50');
      return reply({
        me,
        role,
        members,
        routes,
        log,
        cases: cases.map((row) => ({ ...row, state: JSON.parse(row.state) })),
      });
    }
    if (
      request.method !== 'POST' ||
      request.headers.get('origin') !== url.origin ||
      request.headers.get('content-type') !== 'application/json'
    )
      return fail('Invalid request origin.', 403);
    if (Number(request.headers.get('content-length')) > 20000) return fail('Form too large.', 413);
    const raw = await request.text();
    if (raw.length > 20000) return fail('Form too large.', 413);
    const v = JSON.parse(raw),
      { op, slot, id, revision, requestId } = v;
    if (op === 'accept') {
      if (role || !/^[0-9a-f-]{36}$/.test(v.token)) return fail('This invitation is unavailable.', 409);
      const n = await run(
        'UPDATE members SET uid=?, token=NULL, expiry=NULL WHERE email=? AND uid IS NULL AND token=? AND enabled=1 AND expiry>?',
        uid,
        me,
        await digest(v.token),
        time,
      );
      return n
        ? reply({ message: 'Welcome to your team.' })
        : fail('Check the invited address. This link may have expired or been replaced.', 403);
    }
    if (!role || (!admin && op !== 'advance')) return fail('Administrator access required.', 403);
    const email = field(v, 'email').toLowerCase();
    const validSlot = Number.isInteger(slot) && slot >= 0 && slot < messages.length;
    if (!/^[a-f0-9-]{36}$/.test(requestId)) return fail('Missing request ID.');
    const claim = await run(
      'INSERT OR IGNORE INTO delivery_claims(visitor,request_id,created) VALUES(?,?,?)',
      uid,
      requestId,
      Date.now(),
    );
    if (!claim) return fail('Request already handled. Refresh to check its status.', 409);
    if (op === 'disable' || op === 'enable') {
      const n = await run(
        "UPDATE members SET enabled=?,token=NULL,expiry=NULL WHERE email=? AND (role='operator' OR ?=1) AND email!=?",
        Number(op === 'enable'),
        email,
        Number(root),
        me,
      );
      return n ? reply({ message: 'Access updated.' }) : fail('Access cannot be changed.', 403);
    }
    const active = async (email) =>
      email === env.IQMRS_OWNER ||
      !!(await q('SELECT email FROM members WHERE email=? AND enabled=1 AND uid IS NOT NULL', email).first());
    if (op === 'route') {
      if (!validSlot || !(await active(v.owner)) || !(await active(v.manager)))
        return fail('Choose two active team contacts.');
      await run('INSERT OR REPLACE INTO routes VALUES(?,?,?)', slot, v.owner, v.manager);
      return reply({ message: 'Routing saved for this line and parameter.' });
    }
    if (op === 'spike') {
      if (!validSlot) return fail('Unknown check.');
      const d = logic.initial(slot);
      logic.windowReading(d, false);
      logic.windowReading(d, true);
      const c = d.plant.cases[0];
      c.transport = 'Shared training';
      c.events[0].label = 'Simulated 4% spike detected';
      const row = await q(
        'INSERT OR IGNORE INTO cases(slot,state) VALUES(?,?) RETURNING id',
        slot,
        JSON.stringify(c),
      ).first();
      return row
        ? reply({ message: 'Incident recorded. Review the contact before sending.', id: row.id })
        : fail('A case is already open at this checkpoint.', 409);
    }
    if (op === 'advance') {
      const row = await q('SELECT * FROM cases WHERE id=? AND revision=? AND closed=0', id, revision).first();
      if (!row) return fail('This case changed. Refresh before continuing.', 409);
      const d = logic.initial(row.slot),
        c = JSON.parse(row.state);
      if (c.stage === 5 && !admin) return fail('Quality review requires an administrator.', 403);
      d.plant.cases = [c];
      const f = v.fields;
      if (!f || Object.values(f).some((x) => typeof x === 'string' && x.length > 3000))
        return fail('Keep each entry under 3,000 characters.');
      if (c.stage === 2 && ![0, 1, 2].includes(f.branch)) return fail('Select a cause.');
      if (c.stage === 4 && (!Array.isArray(f.checks) || f.checks.some((x) => typeof x !== 'boolean')))
        return fail('Check validation results.');
      if (c.stage === 5 && !f.return && f.approved !== true) return fail('Approve the lesson first.');
      try {
        logic.advance(d, v.stage, f);
      } catch {
        return fail('Review the current step and complete all required fields.');
      }
      c.events.at(-1).label += ' · ' + role;
      const n = await run(
        'UPDATE cases SET state=?,revision=revision+1,closed=? WHERE id=? AND revision=?',
        JSON.stringify(c),
        Number(c.stage === 6),
        id,
        revision,
      );
      return n
        ? reply({ message: 'Incident updated.' })
        : fail('A teammate has updated this case. Refresh first.', 409);
    }
    if (!['invite', 'resend', 'notify'].includes(op)) return fail('Unknown operation.');
    const binding = ctx.props?.CONNECTORS;
    if (!binding) return fail('Gmail is unavailable on this host.', 503);
    const profile = await binding.invoke(connector, 'get_profile', {});
    if (profile.status !== 'success' || !v.sender || result(profile)?.email !== v.sender)
      return reply(
        {
          message: 'Check the connected Gmail account before sending.',
          reauth: profile.status === 'reauthentication_required',
        },
        403,
      );
    let recipient = email,
      subject,
      body,
      kind,
      incident = null;
    if (op === 'notify') {
      const row = await q('SELECT * FROM cases WHERE id=? AND revision=?', id, revision).first();
      if (!row) return fail('Refresh this incident before sending.', 409);
      const c = JSON.parse(row.state);
      kind = v.kind;
      if (
        !['Alert', 'Escalation', 'Closure'].includes(kind) ||
        (kind === 'Closure'
          ? c.stage !== 6
          : kind === 'Escalation'
            ? c.stage !== 0 || time < c.due
            : c.stage !== 0)
      )
        return fail('That notification is not due.');
      const route = await q('SELECT * FROM routes WHERE slot=?', row.slot).first();
      recipient = kind === 'Escalation' ? route?.manager : route?.owner;
      if (!recipient || recipient !== email || !(await active(recipient)))
        return fail('Verify this route and the active recipient before sending.', 409);
      const msg = messages[row.slot][kind];
      incident = id;
      subject = msg.subject + ' / INC-' + id;
      body = [
        'IQMRS team exercise',
        subject,
        'Simulated rejection rate 4.00% (16 of 400). Critical limit 2.00%.',
        kind === 'Closure'
          ? 'Quality review complete.'
          : kind === 'Escalation'
            ? 'Acknowledgement overdue. Please review.'
            : 'Please acknowledge and review containment.',
        url.origin + '/?team=1&case=' + id,
        msg.tree,
        'Training only. No material release is authorized.',
      ].join('\n\n');
    } else {
      if (!valid(email) || email === me || email === env.IQMRS_OWNER)
        return fail('Enter a different valid email address.');
      const token = crypto.randomUUID(),
        hash = await digest(token);
      if (op === 'invite') {
        const name = field(v, 'name');
        if (!name || name.length > 90 || !(v.role === 'operator' || (root && v.role === 'admin')))
          return fail('Check the name and role.', 403);
        if (
          !(await run(
            'INSERT OR IGNORE INTO members(email,name,role,token,expiry,invited) VALUES(?,?,?,?,?,?)',
            email,
            name,
            v.role,
            hash,
            time + 86400,
            time,
          ))
        )
          return fail('Profile exists. Resend a pending invitation instead.', 409);
      } else if (
        !(await run(
          "UPDATE members SET token=?,expiry=?,invited=? WHERE email=? AND uid IS NULL AND enabled=1 AND (role='operator' OR ?=1)",
          hash,
          time + 86400,
          time,
          email,
          Number(root),
        ))
      )
        return fail('Only enabled pending profiles can be reinvited.', 409);
      kind = op === 'invite' ? 'Invitation' : 'New invitation';
      subject = 'Join your IQMRS training team';
      body =
        'Your IQMRS training profile is ready. Sign in with ChatGPT using ' +
        email +
        ' and accept this invitation within 24 hours.\n\n' +
        url.origin +
        '/?team=1#invite=' +
        token +
        '\n\nThis link works once. Do not forward it. Ignore this email if unexpected.';
    }
    await run(
      'INSERT INTO delivery(request_id,created,actor,recipient,kind,incident,status) VALUES(?,?,?,?,?,?,?)',
      requestId,
      time,
      me,
      recipient,
      kind,
      incident,
      'Unconfirmed',
    );
    let status = 'Unconfirmed',
      receipt = null,
      reauth = false;
    try {
      const r = await binding.invoke(connector, 'send_email', {
        to: recipient,
        subject,
        payload: { mime_type: 'text/plain', charset: 'utf-8', body: { content: body } },
        response_fields: ['id', 'thread_id'],
      });
      reauth = r.status === 'reauthentication_required';
      const out = result(r);
      if (r.status === 'success' && out?.id) {
        receipt = String(out.id);
        status = 'Accepted by Gmail';
      } else if (reauth) status = 'Gmail consent required';
      else if (['permission_denied', 'not_connected', 'policy_denied'].includes(r.status)) status = 'Blocked';
    } catch {}
    await run('UPDATE delivery SET status=?,receipt=? WHERE request_id=?', status, receipt, requestId);
    if (receipt && kind === 'Escalation') {
      const row = await q('SELECT state FROM cases WHERE id=? AND revision=?', id, revision).first();
      if (row) {
        const c = JSON.parse(row.state);
        c.escalated = true;
        logic.note(c, 'Manager email accepted by Gmail');
        await run(
          'UPDATE cases SET state=?, revision=revision+1 WHERE id=? AND revision=?',
          JSON.stringify(c),
          id,
          revision,
        );
      }
    }
    return reply({
      message:
        (op === 'notify' ? '' : 'Pending profile saved. ') +
        status +
        (receipt ? ' · ' + receipt : '. Check Sent before resending.'),
      reauth,
    });
  } catch {
    return fail('Unable to confirm the operation. Refresh and check Gmail Sent before retrying.', 502);
  }
}
