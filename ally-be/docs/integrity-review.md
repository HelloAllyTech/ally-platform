# Roleplay integrity review

Did the learner answer for themselves? Every ended roleplay gets one flag, shown in the admin
roleplay session logs (column, filter and a panel with the quoted lines). It is for review
only: no score, certificate or learner screen depends on it.

## The three layers

1. **Text rules** (free): the live monitor's phrase lists, run over the learner's turns by
   ally-ai-learn (`POST /api/v1/scenario-session/integrity-rules`), plus the live monitor's own
   rating when the session had one (it also times replies).
2. **First read** (every session): prompt `roleplay_integrity_screen`, a small model.
3. **Second read** (only when the first read or the rules raise a doubt): prompt
   `roleplay_integrity_verify`, a stronger model, which separates an AI from another person.

## The flags

| Flag | When |
|---|---|
| `ai_confirmed` | The rules found words only an AI would say |
| `ai_likely` | Both reads say an AI |
| `outside_help` | The first read says helped, the second says by a person |
| `worth_listening` | One signal only, or a suspicious timing or wording pattern |
| `no_signs` | Nothing raised. Not proof that no help was used |
| `not_checked` | Fewer than two learner messages, or three failed attempts |

The mapping is `src/learn/util/integrity-review.util.ts`.

## Running it

- New sessions are picked up every 5 minutes (48-hour lookback). `ROLEPLAY_INTEGRITY_REVIEW=off`
  stops that.
- Past sessions: `POST /v1/roleplay-integrity-reviews` with `tenantId`, `scenarioIds` and
  optionally `recheck`; `GET /v1/roleplay-integrity-reviews/progress?tenantId=` counts them.
- It needs ally-ai-learn to serve the rules endpoint. While it does not, sessions wait and,
  after three attempts, read "not checked": release ally-ai-learn first, or re-run with
  `recheck`.

## Limits

A learner who rephrases an AI's advice naturally leaves little in the transcript, so some
assisted sessions read "no signs found". The review reads text, not audio.
