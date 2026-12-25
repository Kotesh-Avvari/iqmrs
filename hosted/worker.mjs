import { team } from './team.mjs';
// The build embeds the static UI and approved sample messages. No client-provided recipients or MIME.
const connector = 'connector_2128aebfecb84f64a069897515042a44';
const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
function reply(data, status = 200) {
  return Response.json(data, { status, headers });
}
function error(message, status = 400) {
  return reply({ status: 'invalid_request', message }, status);
}
function address(response) {
  const obj = response.result;
  if (obj?.structuredContent?.email) return obj.structuredContent.email;
  for (const part of obj?.content || []) {
    try {
      const value = JSON.parse(part.text);
      if (value.email) return value.email;
    } catch {}
  }
}
export async function gmail(request, env, ctx, messages) {
  const user = request.headers.get('oai-authenticated-user-id');
  if (!user) return error('Sign in with ChatGPT to connect Gmail.', 401);
  if (
    request.method !== 'POST' ||
    request.headers.get('origin') !== new URL(request.url).origin ||
    request.headers.get('content-type') !== 'application/json'
  )
    return error('Invalid origin or method.', 403);
  if (+request.headers.get('content-length') > 2048) return error('Request too large.', 413);
  const input = await request.json().catch(() => null);
  if (!input || Object.keys(input).some((k) => !['event', 'index', 'email', 'requestId'].includes(k)))
    return error('Invalid input.');
  const { event, index, email, requestId } = input;
  const binding = ctx.props?.CONNECTORS;
  if (!binding)
    return reply({ status: 'binding_unavailable', message: 'Gmail is unavailable on this host.' }, 503);
  if (
    event !== 'Profile' &&
    (!Number.isInteger(index) ||
      index < 0 ||
      index >= messages.length ||
      !['Test', 'Alert', 'Escalation', 'Closure'].includes(event) ||
      typeof email !== 'string' ||
      !/^[a-f0-9-]{36}$/.test(requestId))
  )
    return error('Invalid rehearsal event.');
  try {
    const profile = await binding.invoke(connector, 'get_profile', {});
    if (profile.status !== 'success' || event === 'Profile')
      return reply(profile, profile.status === 'success' ? 200 : 403);
    if (!email || address(profile) !== email) return error('Your account changed. Reconnect Gmail.', 409);
    const claim = await env.DB.prepare(
      'INSERT OR IGNORE INTO delivery_claims (visitor,request_id,created) VALUES (?,?,?)',
    )
      .bind(user, requestId, Date.now())
      .run();
    if (claim.meta.changes !== 1) return error('Request already handled. Check Gmail Sent.', 409);
    const { subject, body, tree } = messages[index][event];
    const response = await binding.invoke(connector, 'send_email', {
      to: 'me',
      subject,
      payload: {
        mime_type: 'text/plain',
        charset: 'utf-8',
        body: { content: body + (tree ? '\n\n' + tree : '') },
      },
      response_fields: ['id', 'thread_id'],
    });
    return reply(response, response.status === 'success' ? 200 : 403);
  } catch {
    return reply(
      { status: 'upstream_error', message: 'No confirmation received. Check Gmail Sent before retrying.' },
      502,
    );
  }
}
export default {
  async fetch(request, env, ctx) {
    const path = new URL(request.url).pathname;
    if (path === '/api/team') return team(request, env, ctx, messages, logic);
    if (path === '/api/gmail') return gmail(request, env, ctx, messages);
    const item = assets[path === '/' ? '/index.html' : path];
    if (!item || !['GET', 'HEAD'].includes(request.method)) return new Response('Not found', { status: 404 });
    const [type, base64] = item;
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    return new Response(request.method === 'HEAD' ? null : bytes, {
      headers: { ...headers, 'Content-Type': type },
    });
  },
};
