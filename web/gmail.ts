import type { Mode } from './domain';
export type Envelope = { subject: string; body: string; tree: string; event: string; index: number };
export type Mailbox = { email: string; send: (letter: Envelope) => Promise<string>; disconnect: () => void };
let retryAt = 0;
async function siteCall(body: object) {
  if (retryAt > Date.now())
    throw new Error(
      'Gmail requested a pause. Try again in ' + Math.ceil((retryAt - Date.now()) / 1000) + ' seconds.',
    );
  const response = await fetch('/api/gmail', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(95000),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || result?.status !== 'success') {
    if (result?.retryAfterMs) retryAt = Date.now() + result.retryAfterMs;
    if (response.status === 401 || result?.status === 'reauthentication_required')
      throw new Error('Gmail consent required');
    throw Error(
      [
        result?.message ||
          'Gmail unavailable. Check your Gmail connection and permissions in ChatGPT Settings.',
        result?.status,
        result?.requestId,
      ]
        .filter(Boolean)
        .join(' · '),
    );
  }
  const value = result.result;
  if (value?.structuredContent) return value.structuredContent;
  for (const item of value?.content ?? []) {
    if (item.type === 'text') {
      try {
        return JSON.parse(item.text);
      } catch {
        continue;
      }
    }
  }
  return {};
}
export async function siteGmail(): Promise<Mailbox> {
  const { email } = await siteCall({ event: 'Profile' });
  if (!email?.includes('@'))
    throw new Error('No connected address was returned. Check your Gmail connection.');
  return {
    email,
    disconnect() {},
    async send({ event, index }) {
      const result = await siteCall({ event, index, email, requestId: crypto.randomUUID() });
      if (!result.id) throw new Error('No Gmail message ID was returned.');
      return String(result.id);
    },
  };
}
export function decisionText(m: Mode) {
  return [
    'Failure tree',
    m.question,
    m.instruction,
    ...m.paths.map((p) => ['', p[0] + ' / ' + p[1], p[2], p[3], p[5], p[6]].join('\n')),
    '',
    'If neither branch fits, document the new cause and supporting evidence.',
  ].join('\n');
}
export const demoSite = 'https://iqmrs-assembly-demo.ranegroup-8191.chatgpt.site';
declare global {
  interface Window {
    google?: any;
  }
}
export function googleScript() {
  if (window.google?.accounts) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.onload = () => resolve();
    script.onerror = () =>
      reject(new Error('Google sign-in could not load. Allow accounts.google.com and retry.'));
    document.head.append(script);
  });
}
const encode = (s: string) =>
  btoa(Array.from(new TextEncoder().encode(s), (x) => String.fromCharCode(x)).join(''));
// Installed and development servers can use their own OAuth web client.
// Browser tokens stay in this closure, never in a URL, storage or the IQMRS database.
export async function googleMailbox(client: string): Promise<Mailbox> {
  if (!/^[\w-]+\.apps\.googleusercontent\.com$/.test(client))
    throw new Error('Enter a Google web client ID for this origin.');
  await googleScript();
  const response: any = await new Promise((resolve, reject) => {
    const error = () =>
      reject(
        new Error(
          'Google did not grant access. Check the authorized origin, popup setting and consent screen.',
        ),
      );
    window.google.accounts.oauth2
      .initTokenClient({
        client_id: client,
        scope: 'openid email https://www.googleapis.com/auth/gmail.send',
        include_granted_scopes: false,
        callback: (r: any) => (r.error ? error() : resolve(r)),
        error_callback: error,
      })
      .requestAccessToken({ prompt: 'select_account' });
  });
  const expires = Date.now() + (response.expires_in - 30) * 1000;
  let token = response.access_token;
  const headers = () => ({ Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' });
  const profile = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', { headers: headers() }).then(
    (r) => r.json(),
  );
  const email = profile.email;
  if (!profile.email_verified || !email || /[\r\n,;]/.test(email))
    throw new Error('Google did not verify this address.');
  return {
    email,
    disconnect() {
      token = '';
    },
    async send({ subject, body, tree }) {
      if (!token || Date.now() >= expires)
        throw new Error('Your Google session expired. Connect Gmail again.');
      const mime = [
        'From: ' + email,
        'To: ' + email,
        'Subject: =?utf-8?B?' + encode(subject) + '?=',
        'MIME-Version: 1.0',
        'Content-Type: text/plain; charset=utf-8',
        'Content-Transfer-Encoding: base64',
        '',
        encode(body + '\n\n' + tree)
          .match(/.{1,76}/g)
          ?.join('\r\n'),
      ].join('\r\n');
      const request = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
        method: 'POST',
        headers: headers(),
        body: JSON.stringify({
          raw: encode(mime).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, ''),
        }),
        signal: AbortSignal.timeout(30000),
      });
      const result = await request.json();
      if (!request.ok || !result.id)
        throw new Error(result.error?.message || 'No Gmail message ID was returned.');
      return result.id;
    },
  };
}
