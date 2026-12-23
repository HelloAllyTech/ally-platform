# Partner single sign-on (signed JWT)

A partner organisation that runs its own portal can sign its people in to Ally without Ally's
sign-in: the portal signs a short-lived JWT with its private key, and Ally checks it with the
partner's public key. It is generic: any organisation can have it, and an unrestricted platform
admin turns it on from the admin console (organization → **Partner sign-on**). Nothing in the code
names a particular partner.

Code: `src/partner-sso/` (backend), `apps/ally-helpline-dashboard/src/pages/partner-sso-complete/`
and `utils/partnerSso.ts` (helpline), `components/organization-access-details/PartnerSsoSettings.tsx`
(admin). Table: `partner_sso_configs` in [`DATA_SCHEMA.md`](../DATA_SCHEMA.md) §3.1.

## Turning it on for an organisation

1. Admin console → User management → the organization → **Partner sign-on** tab (unrestricted
   platform admins only; ally-be refuses everyone else, including organisation-restricted platform
   admins).
2. Paste the partner's **public** key (PEM `-----BEGIN PUBLIC KEY-----`, RSA 2048+ or EC P-256). Up
   to two keys, so a key change has no gap. Private keys are refused.
3. Optionally set the **partner login page**: where a signed-out person from this organisation is
   sent instead of Ally's sign-in (for example from a shared course link). Ally appends
   `?return_to=<Ally path>`.
4. Choose whether a first sign-on **creates a learner account**.
5. Save, then turn the switch on. The tab lists everything the partner's developers need.

The issuer (`iss`) is the organisation's code, fixed when the settings are first saved.

## What the partner builds

### Login token

POST an HTML form (`application/x-www-form-urlencoded`, field `token`) from the person's browser to

```
POST <API base>/api/v1/auth/partner-sso/<issuer>/login
```

The JWT:

| Claim / header | Rule |
|---|---|
| `alg` | `RS256` or `ES256`. `kid` optional; when set it must be `key-` plus the first 8 characters of the key's fingerprint shown in the tab |
| `iss` | the issuer shown in the tab |
| `aud` | `ally` |
| `sub` | the partner's stable user id. This is the identity: Ally matches on it after the first sign-on |
| `email` | required; used to create or, once, to link an account |
| `name` | optional; updated on every sign-on |
| `iat`, `exp` | required; `exp − iat` at most 60 s; 30 s clock tolerance |
| `jti` | required, unique: a token works once |
| `return_to` | optional Ally path to open after sign-in (`/course/<id>`). Relative paths only |

Ally answers `303` to `<helpline>/auth/partner-sso/complete?code=…` (a one-time code, 60 s, swapped
for the session by the page, so no session token is ever in a URL), or `?error=<code>` with one of:
`not_enabled`, `invalid_token`, `expired_token`, `replayed_token`, `external_id_conflict`,
`no_account`, `role_not_allowed`, `user_suspended`, `server_error` (`account_in_other_org` is no
longer sent: see [multi-org-login.md](multi-org-login.md)).

### Account matching

1. A user in this organisation whose `external_id` is the token's `sub`.
2. Otherwise, a user in this organisation whose email is exactly the token's email: `sub` is linked
   to them (once; a different `sub` already linked is refused).
3. Otherwise a new LEARNER in this organisation, if account creation is on; else refused. An
   account with the same email in another organisation is left alone: the person now has one in
   each ([multi-org-login.md](multi-org-login.md)), and partner sign-in never asks which.

Only learners: an account holding an admin-type role is refused. Suspended accounts are refused.
Name and email are refreshed from each token (an email another account in this organisation already
uses is left alone).

### Deep links

Share `<helpline>/course/<course id>?org=<org code>`. A signed-out visitor who presses Start, or
lands on `/login`, is sent to the partner login page with `return_to`; the partner signs them in
and puts `return_to` in the token. `/login?direct=1` always shows Ally's own sign-in.

### Partner API

Bearer JWT signed with the same key: `aud` `ally-api`, `sub` the person, `iat`/`exp` (at most
300 s), unique `jti`.

```
POST <API base>/api/v1/partner-sso/<issuer>/users/end-sessions   # logout everywhere
POST <API base>/api/v1/partner-sso/<issuer>/users/deactivate     # suspend + end sessions
POST <API base>/api/v1/partner-sso/<issuer>/users/reactivate
```

Ending sessions deletes refresh tokens and records the time in Redis; the JWT check refuses any
access token issued before it.

### Logging out

- **Logging out inside Ally** sends the person to the partner login page (when one is set), not
  Ally's own sign-in, and **without `return_to`**: the partner's page would otherwise sign them
  straight back in. The exchange answer carries `orgCode`; the helpline keeps it in
  `localStorage` (`partnerSsoOrg`) and logs out to `/login?org=<org code>&loggedOut=1`.
- That browser stays a partner browser after logout: every way back to `/login` (another tab, a
  bookmark, the signed-out redirect) goes to the partner login page. Signing in through Ally's own
  login forgets it; `/login?direct=1` always shows Ally's own sign-in.
- A session that expires (not a chosen logout) keeps `return_to`, so the person carries on where
  they were.
- **Logging out of the partner's portal** leaves the person on the portal. The partner calls
  `end-sessions`; an Ally tab still open goes to the partner login page on its next request
  (the expired-session redirect keeps `org` too).

## Testing on a laptop

A pretend partner: [`scripts/partner-sso/fake-partner.mjs`](../scripts/partner-sso/fake-partner.mjs).

1. In ally-be's `.env`, set `APP_BASE_URL=http://localhost:8080` and
   `API_BASE_URL=http://localhost:8001`; run `npm run migration:run` and `npm run start:dev`.
2. Start the helpline (`npm run start:helpline`) and admin (`npm run start:admin`) in ally-web.
3. `node scripts/partner-sso/fake-partner.mjs --issuer <org code>` prints a public key. Paste it on
   the org's Partner sign-on tab, set the login page to `http://localhost:4455/ally-login`, save,
   turn it on.
4. `http://localhost:4455/` → **Open Ally** signs in a test learner. The red buttons send bad
   tokens (expired, wrong audience, unknown key, replayed, `return_to` another site) to show each
   refusal. `/admin` ends sessions, deactivates and reactivates by `sub`.
5. Deep link: open `http://localhost:8080/course/<course id>?org=<org code>` signed out and press
   Start.

## Not built yet

- The Flutter app (system browser sheet, app link back to `/auth/partner-sso/complete`).
- The WebSocket handshake does not check ended sessions yet; REST calls do.
- If Redis cannot be read, the ended-sessions check lets the token through (logged).
