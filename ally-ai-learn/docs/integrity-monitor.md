# Integrity Monitor

A live check, inside the voice worker, for a learner who may be **relaying another AI's words** instead of
speaking for themselves in a roleplay. It is **flag-for-review only**: it never warns the learner, never
changes a score, gate or certificate, and never ends a call. It adds nothing to the reply path.

## How it works

The worker listens to events LiveKit already emits (agent speaking state, learner speech start, each finished
transcript turn) and matches each learner turn against a short list of phrases. Nothing extra is sent to a model, so there is no AI task registry row.

| Signal | What it looks at | Weight |
|---|---|---|
| Reply-latency regularity | After the agent stops, a person's thinking time varies; a relay (listen, forward, read back) is slow *and* near-constant | 70 |
| Polish | Long replies with no stumbles, restarts or fillers, as a share of the recent long replies | 20 |
| Fluency step-up | Replies suddenly longer and cleaner than the same learner's opening turns | 10 |
| Assistant speech | A voice assistant's own words on the learner's side (its voice-limit notice, "as an AI language model") | flags on its own, score 90 or more |
| Relay cues | The learner addressing a helper or reading its coaching aloud ("tell him that", "gentle encouragement") | one kind: 10; two or more kinds: see below |

Levels: `clear`, `watch` (score 35 or more) and `flagged`. A session is `flagged` when any of these holds:

- score 60 or more, **and** the latency signal fired, **and** at least one other signal agreed. The latency
  signal is required here so that a fluent speaker alone is never flagged.
- assistant speech was heard. An AI answering the character directly replies fast, so timing misses it.
- two or more kinds of relay cue, one of them setting up the helper or a coaching note (score 75 or more).
  Two ambiguous kinds only reach `watch`.

The service keeps the worst moment seen. It sends an `integrity_report` queue message once when the session
first reaches `flagged` (`final` false) and once at the end of the session (`final` true) for any session
where the learner spoke. Each carries a rising `seq`.

Not monitored: text-chat roleplays, `preview-`, `lab-` and `guide-` rooms, the `v2v-tester` participant, and
paused periods.

## Where it lives

- Worker side: `app/core/integrity/detector.py` (pure scoring, no I/O) and `app/core/integrity/service.py`
  (wiring, peak tracking, sending). Hooked up in `app/worker.py` (`_setup_integrity_monitor`).
- Message: `integrity_report` (see [Queue Messaging](11-queue-messaging.md)).
- Core side (ally-be): `IntegrityReportProcessor` stores one row per session in `scenario_session_integrity`;
  the platform-admin roleplay session log shows it as `integrity` on the detail and `integrityLevel` /
  `integrityScore` on the list, with an `integrityLevel` filter.

## Settings

| Setting | Default | Meaning |
|---|---|---|
| `INTEGRITY_MONITOR_ENABLED` | `True` | Global kill-switch |
| `INTEGRITY_FLAG_SCORE` | `60.0` | Score for `flagged` |
| `INTEGRITY_WATCH_SCORE` | `35.0` | Score for `watch` |
| `INTEGRITY_CLOSE_TIMEOUT_S` | `3.0` | How long shutdown waits for the final report |

## Decisions

- Behaviour only, no voice matching: no biometrics, no consent question, no recordings processed.
- Fire-and-forget: errors are swallowed and logged without learner content.
- Whitespace tokenising for repeat detection, because `\w` does not match Devanagari vowel signs.

## Testing

`tests/unit/core/test_integrity_detector.py`, `test_integrity_service.py` and
`tests/unit/test_worker_integrity_wiring.py`. Run `make test`.

## Open questions

- Thresholds were calibrated on a handful of real sessions; they need human-labelled sessions to tune.
- Not built: an admin-dashboard badge and filter (the API is ready), a review-status workflow, a model-based
  "spoken vs read aloud" judge, a backtest harness, and cross-session history per learner.
- Blind spot: the phrase lists are mostly English, and an AI voice that never says a listed phrase and
  answers fast is not detected.
- Transcript timestamps in the session log can mark only the tail of a long reply, so do not recompute reply
  delays from them; the worker times speech onset live.
- Blind spot: a learner silently reading a second screen looks like thinking time.
