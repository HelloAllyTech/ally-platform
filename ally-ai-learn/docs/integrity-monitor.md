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
| Assistant speech | Words only an AI session would say (its voice-limit notice, "I'll stay in character", "paste her replies") | flags on its own, score 90 or more |
| Relay cues | The learner addressing a helper or reading its coaching aloud ("you could say something like", "gentle encouragement", a named assistant) | see below |

Levels: `clear`, `watch` and `flagged`. **Only what was said can flag a session:**

- assistant speech was heard, or
- two or more kinds of relay cue, one of them setting up the helper, a coaching script or a coaching note
  (score 75 or more).

Otherwise a score of 35 or more, or a single setup, coaching-script or named-assistant cue, is `watch`.
Timing, polish and step-up never go above `watch`: run over a whole course, ordinary learners fell inside the
timing range, and many sessions with an AI voice fell outside it.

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
