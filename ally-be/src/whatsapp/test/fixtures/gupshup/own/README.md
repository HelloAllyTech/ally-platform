# Gupshup self-serve responses (WA-G2)

An organisation's own Gupshup account (`gupshup_own`), on `https://api.gupshup.io`. Written to the
shapes on Gupshup's self-serve reference pages (docs.gupshup.io, read 4 Dec 2026), with made-up
ids, numbers and tokens. **No live account was called.** Where Gupshup documents no response
(`send-v3`, `subscription-list`, `blocklist`), the shape follows the partner API or Meta's, and
WA-G-FINDINGS ("WA-G2 decisions") lists it under "To verify live".

| File | Call | Source |
|---|---|---|
| `app-token.json` | `POST /wa/app/{appId}/auth/app-token` | docs/cats |
| `business-profile.json` | `GET /wa/app/{appId}/business/profile` | reference/get-profile-details-1 (its field table) |
| `business-details.json` | `GET /wa/app/{appId}/business` | reference/get-business-details |
| `error-auth.json` | any call, 401 | the reference pages' 401 |
| `error-app.json` | any call with an unknown app id, 400 | the reference pages' 400 |
| `subscription.json` | `POST /wa/app/{appId}/subscription` | reference/addsubscriptionforapp (no sample; partner shape) |
| `subscription-list.json` | `GET /wa/app/{appId}/subscription` | not documented for self-serve (partner shape) |
| `template-list.json` | `GET /wa/app/{appId}/template` | reference/get-all-templates-for-an-app |
| `send-v3.json` | `POST /wa/app/{appId}/v3/msg` | not documented (Meta's shape, as the partner v3 send) |
| `blocklist.json` | `GET /wa/app/{appId}/user/blocklist` | reference/get-list-of-blocked-users (no sample; Meta's block-list shape) |

Webhooks for these numbers are Gupshup's v3 (Meta) events with `gs_app_id`, the same as the
partner route's: the tests use `ally-be/src/whatsapp/test/fixtures/gupshup/text.json`, `ally-be/src/whatsapp/test/fixtures/gupshup/voice-note.json` and the rest.
