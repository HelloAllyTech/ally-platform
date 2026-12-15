#!/usr/bin/env node
/**
 * A pretend partner portal, for testing partner sign-on on a laptop
 * (docs/partner-sso.md). Never point it at production.
 *
 *   node scripts/partner-sso/fake-partner.mjs --issuer <org code>
 *
 * Options (or env): --issuer (PARTNER_ISSUER, required), --api (ALLY_API,
 * default http://localhost:8001), --port (PORT, default 4455), --keys
 * (PARTNER_KEYS_DIR, default <tmp>/ally-fake-partner).
 *
 * On first run it makes an RSA key pair in the keys folder and prints the
 * public key: paste it in admin → organization → Partner sign-on. Then set the
 * partner login page to http://localhost:<port>/ally-login and turn it on.
 *
 * Pages:
 *   /            "Open Ally" button, as on the partner's portal
 *   /ally-login  the login-start page Ally sends signed-out visitors to
 *   /admin       end sessions, deactivate, reactivate a user by sub
 * Extra buttons sign deliberately bad tokens (expired, wrong audience,
 * unknown key, replayed) so each refusal can be seen.
 */
import { createServer } from 'node:http';
import { generateKeyPairSync, randomUUID, createPrivateKey } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import { SignJWT } from 'jose';

const { values: args } = parseArgs({
  options: {
    issuer: { type: 'string' },
    api: { type: 'string' },
    port: { type: 'string' },
    keys: { type: 'string' },
  },
});

const ISSUER = args.issuer ?? process.env.PARTNER_ISSUER;
const ALLY_API = (args.api ?? process.env.ALLY_API ?? 'http://localhost:8001').replace(/\/$/, '');
const PORT = Number(args.port ?? process.env.PORT ?? 4455);
const KEYS_DIR = args.keys ?? process.env.PARTNER_KEYS_DIR ?? join(tmpdir(), 'ally-fake-partner');

if (!ISSUER) {
  console.error('Give the organization code: --issuer <code>');
  process.exit(1);
}

const LOGIN_URL = `${ALLY_API}/api/v1/auth/partner-sso/${encodeURIComponent(ISSUER)}/login`;
const API_BASE = `${ALLY_API}/api/v1/partner-sso/${encodeURIComponent(ISSUER)}/users`;

const loadOrMakeKey = (name) => {
  const priv = join(KEYS_DIR, `${name}.private.pem`);
  const pub = join(KEYS_DIR, `${name}.public.pem`);
  if (!existsSync(priv)) {
    mkdirSync(KEYS_DIR, { recursive: true });
    const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    writeFileSync(priv, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
    writeFileSync(pub, publicKey.export({ type: 'spki', format: 'pem' }));
  }
  return { key: createPrivateKey(readFileSync(priv)), publicPem: readFileSync(pub, 'utf8') };
};

const main = loadOrMakeKey('partner');
// A key Ally has never been given, to show an unknown-key refusal.
const stranger = loadOrMakeKey('stranger');

const sign = async ({ sub, email, name, returnTo, aud = 'ally', ttl = 60, key = main.key, iatShift = 0, jti }) => {
  const now = Math.floor(Date.now() / 1000) + iatShift;
  const claims = { email };
  if (name) claims.name = name;
  if (returnTo) claims.return_to = returnTo;
  return new SignJWT(claims)
    .setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
    .setIssuer(ISSUER)
    .setAudience(aud)
    .setSubject(sub)
    .setIssuedAt(now)
    .setExpirationTime(now + ttl)
    .setJti(jti ?? randomUUID())
    .sign(key);
};

let lastJti = null;

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const page = (title, body) => `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title>
<style>body{font-family:system-ui;max-width:720px;margin:40px auto;padding:0 16px;color:#222}
label{display:block;margin:10px 0 4px;font-size:14px}input{width:100%;padding:8px;box-sizing:border-box}
button{margin:12px 8px 0 0;padding:8px 14px;cursor:pointer}.bad{background:#fee}pre{background:#f4f4f4;padding:12px;white-space:pre-wrap}
nav a{margin-right:12px}</style></head><body>
<nav><a href="/">Portal</a><a href="/admin">Partner admin</a></nav><h1>${esc(title)}</h1>${body}</body></html>`;

const userForm = (returnTo = '') => `
<form method="post" action="/go">
  <label>sub (partner user ID)</label><input name="sub" value="partner-user-1" required>
  <label>email</label><input name="email" value="learner1@example.org" required>
  <label>name</label><input name="name" value="Test Learner">
  <label>return_to (Ally page, optional)</label><input name="return_to" value="${esc(returnTo)}" placeholder="/course/&lt;course-id&gt;">
  <button name="mode" value="good">Open Ally</button>
  <br><small>Refusal checks:</small><br>
  <button class="bad" name="mode" value="expired">Expired token</button>
  <button class="bad" name="mode" value="audience">Wrong audience</button>
  <button class="bad" name="mode" value="stranger">Unknown key</button>
  <button class="bad" name="mode" value="replay">Replay last token</button>
  <button class="bad" name="mode" value="evil">return_to another site</button>
</form>`;

// The handoff: a page that posts the token to Ally at once, as the partner's would.
const autoPost = (token) => `<!doctype html><html><body>
<form id="f" method="post" action="${esc(LOGIN_URL)}"><input type="hidden" name="token" value="${esc(token)}"></form>
<script>document.getElementById('f').submit()</script>
<noscript><button form="f">Continue to Ally</button></noscript></body></html>`;

const readForm = (req) =>
  new Promise((resolve) => {
    let data = '';
    req.on('data', (c) => (data += c));
    req.on('end', () => resolve(Object.fromEntries(new URLSearchParams(data))));
  });

const callAlly = async (action, sub) => {
  const token = await sign({ sub, email: 'unused@example.org', aud: 'ally-api', ttl: 120 });
  const res = await fetch(`${API_BASE}/${action}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: '{}',
  });
  return `${res.status} ${await res.text()}`;
};

const tokens = new Map();

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const html = (code, body) => {
    res.writeHead(code, { 'content-type': 'text/html; charset=utf-8' });
    res.end(body);
  };
  try {
    if (req.method === 'GET' && url.pathname === '/') {
      return html(200, page(`Partner portal (${ISSUER})`, `<p>Signed in to the partner. Pick who to send to Ally.</p>${userForm()}`));
    }
    if (req.method === 'GET' && url.pathname === '/ally-login') {
      const returnTo = url.searchParams.get('return_to') ?? '';
      return html(200, page('Partner login (sent here by Ally)', `<p>Ally sent a signed-out visitor here with <code>return_to=${esc(returnTo)}</code>.</p>${userForm(returnTo)}`));
    }
    if (req.method === 'POST' && url.pathname === '/go') {
      const f = await readForm(req);
      const base = { sub: f.sub, email: f.email, name: f.name, returnTo: f.return_to || undefined };
      let token;
      switch (f.mode) {
        case 'expired':
          token = await sign({ ...base, iatShift: -600 });
          break;
        case 'audience':
          token = await sign({ ...base, aud: 'someone-else' });
          break;
        case 'stranger':
          token = await sign({ ...base, key: stranger.key });
          break;
        case 'replay':
          if (!lastJti) return html(400, page('Nothing to replay', '<p>Send a good token first.</p>'));
          token = tokens.get(lastJti);
          break;
        case 'evil':
          token = await sign({ ...base, returnTo: '//evil.example.com' });
          break;
        default: {
          const jti = randomUUID();
          token = await sign({ ...base, jti });
          lastJti = jti;
          tokens.set(jti, token);
        }
      }
      return html(200, autoPost(token));
    }
    if (url.pathname === '/admin') {
      let result = '';
      if (req.method === 'POST') {
        const f = await readForm(req);
        result = `<pre>${esc(f.action)} ${esc(f.sub)} → ${esc(await callAlly(f.action, f.sub))}</pre>`;
      }
      return html(200, page('Partner admin', `<form method="post" action="/admin">
<label>sub</label><input name="sub" value="partner-user-1" required>
<button name="action" value="end-sessions">End sessions (logout)</button>
<button name="action" value="deactivate">Deactivate</button>
<button name="action" value="reactivate">Reactivate</button></form>${result}`));
    }
    html(404, page('Not found', ''));
  } catch (err) {
    html(500, page('Error', `<pre>${esc(err?.stack ?? err)}</pre>`));
  }
});

server.listen(PORT, () => {
  console.log(`\nFake partner for issuer "${ISSUER}" → Ally at ${ALLY_API}`);
  console.log(`Keys: ${KEYS_DIR}`);
  console.log('\nPaste this public key in admin → organization → Partner sign-on:\n');
  console.log(main.publicPem);
  console.log(`Partner login page: http://localhost:${PORT}/ally-login`);
  console.log(`Portal:             http://localhost:${PORT}/`);
  console.log(`Partner admin:      http://localhost:${PORT}/admin\n`);
});
