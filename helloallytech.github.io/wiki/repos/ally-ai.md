---
title: ally-ai — AI Copilot Service
tags: [repo, ai, fastapi, weaviate, python]
summary: ally-ai (internally "Lifeline AI") is the FastAPI AI copilot service that provides conversation analysis, summaries, transcription, drift/language-quality scoring, and Weaviate-backed semantic search for the Ally counselor-training platform.
last_reconciled: 2026-11-10
---

# ally-ai — AI Copilot Service

## Purpose

ally-ai is the AI service that acts as a copilot for mental health counselors. It delivers intelligent insights over counseling conversations: conversation analysis and nudges, session summaries, audio transcription, response-drift and language-quality scoring, and semantic search over reference documents. The service is HIPAA-conscious (PHI logging, optional CloudWatch audit logging) and is built with FastAPI, managed with Poetry, and backed by the Weaviate vector database. The repository is internally named "Lifeline AI".

## Tech Stack

From `pyproject.toml` (package `lifeline-ai`, MIT license):

- **Python** `^3.12`
- **Web framework**: FastAPI `^0.115.8` + Uvicorn `^0.34.0`, `pydantic-settings` for config
- **LLM / orchestration**: `langchain-openai` `^1.1.12`, `langchain-google-genai` `^4.2.0`, `google-genai` `^1.0.0`
- **Vector DB**: `weaviate-client` `^4.11.0`
- **Speech-to-text**: `deepgram-sdk` `^4.7.0`, `sarvamai` `^0.1.0`, plus OpenAI transcription (providers: `openai`, `deepgram`, `sarvam`)
- **Audio**: `ffmpeg-python`
- **NLP / analysis**: `numpy`, `scikit-learn`, `vadersentiment` (sentiment), `rapidfuzz` (fuzzy matching)
- **AWS**: `boto3` (SQS + S3)
- **Alerts / HTTP**: `slack-sdk`, `httpx`
- **Observability**: LangSmith tracing (env-configured)
- **Dev tooling**: `black` (line-length 88, py312), `isort` (black profile), `flake8`, `pre-commit`, `pytest` + `pytest-asyncio` / `pytest-mock` / `pytest-cov` / `pytest-xdist`

## Architecture & Key Modules

The app is a FastAPI application (`app/main.py`) whose lifespan initializes the Weaviate client, the ally-core HTTP client, and OpenAI clients. Routers are mounted under an API prefix and a v1 prefix (`app/api/v1/api.py`).

**HTTP API endpoints** (`app/api/v1/endpoints/`):

- `/conversation` — conversation analysis
- `/summary` — session summaries
- `/reference-documents` — reference document semantic search / management
- `/context-chunks` — the Context Library's derived index: one Weaviate collection per collection and index version (`Ctx<Collection>_v{N}`, any other name refused), created on demand with two self-provided named vectors (`statement`, `situations`) on a flat cosine index. Bulk upsert, delete, id listing for reconciliation, embedding, and search, which returns each retriever's ranked list separately (field-boosted BM25 and the two vectors) for ally-be to fuse, with audience and facet filters applied inside the query.
- `/drift` — response-drift scoring
- `/language-quality` — language quality scoring
- `/filler-quality` — judges the *thinking fillers* a voice session played: the short back-channels the AI client utters the instant the learner stops speaking, while its real reply is still forming. Speed was already measured per turn in ally-ai-learn; quality was not, and the gap is not neutral — because the filler is the character's first words, response latency is measured to it, so a filler that arrives instantly but sounds nothing like the character (or answers the turn before last) makes the roleplay worse while improving every latency chart. Findings sit on three dimensions: `character_fit`, `context_fit`, and `safety` — the last covering a filler that commits to something the real reply, generated separately and afterwards, may contradict a second later.
- `/feedback-groundedness` — judges each post-session feedback claim against the transcript (`supported` / `unsupported` / `contradicted` / `misattributed`), plus whether a quoted span is actually in the transcript. Claims arrive already split by ally-be, one verdict per claim: a `contradicted` improvement is the harmful case — the learner marked down for work the transcript shows them doing — and separating it from an unearned compliment is only possible per claim.
- `/debrief/runs` — the **Debrief graph** (LangGraph, `app/core/debrief_graph/`): one call runs a whole debrief. ally-be prepares the inputs (session, transcript, context, prompt texts, release bundle, run ceiling, model prices) and applies the result; the graph decides the recipe, runs every step in-process (Safety reader and Analyst in parallel, Progress reader, guidance lookups, Writer, rule checks, Evaluator, up to two revisions), reserves each step's cost against the ceiling, retries once on the step's backup model (`RetryPolicy` + a circuit breaker), keeps the deadlines and the fallback ladder, and returns the decision with a step record per step (why, inputs, reasoning, output, budget left) for the Console's run view. Its mandatory **Safety reader** (`app/core/debrief/safety_reader.py`) reads the session for the client's risk cues (suicide or self-harm, hopelessness, harm to others, abuse), each with how the learner responded (explored, acknowledged, missed, harmful), and for the learner's own out-of-character distress, kept separate; a model with no usable answer fails the step, never an empty reading. Its prompt is the pinned `debrief_safety_reader_system`; `scripts/debrief_safety_recall.py` gates any change at 100% recall over three runs on the seeded safety set. A session that recorded no language is debriefed in the language read from the learner's turns (script, then Hindi or Marathi by their common words), flagged `detected` or `detected_low_confidence`. Each step's `reasoning` stays out of the evidence and cards. Mid-run it calls ally-be's internal gateway (`/api/v1/internal/debrief/tools/:name`, a per-run token) for guidance search, the rule checks, rendering and finalising the cards, and live progress; it never writes ally-be's database. Every step is checkpointed in the Agents v2 checkpoint database (thread id = run id, durability `sync`), so calling again with the same run id and `resume: true` continues without repeating paid steps. Contract: `docs/debrief-harness/CONTRACT.md` in the platform repo. The former per-step endpoints (`/analyst`, `/progress-reader`, `/writer`, `/evaluator`, `/reviser`, and last `/safety-reader`) are gone.
- `/ask-ally/replies` — **Ask Ally** (`app/core/ask_ally/`): one answer to a learner's reply under their debrief, streamed as newline-delimited JSON (`token` events, then `done` with the text, what each tool returned and the run-view trace, or `error` with the text already sent; both last events carry `distress`, the Safety reader's reading of the learner's message, run in-process alongside the reply). A LangChain `create_agent` loop on the LangGraph runtime with three tools — `search_guidance`, `get_learner_history`, `get_live_detections` — each one call to ally-be's internal gateway with a short reply-scoped token. At most 4 model passes and $0.05 per reply: the last allowed pass, or the first the budget cannot stretch past, forbids tools so a reply always ends in words. Library middleware caps passes, retries a pass that streamed nothing, and turns a failed or slow tool (1.5 s) into a message the model reads; usage is recorded per pass under `debrief_reply`. Never traced to LangSmith. ally-be keeps the learner endpoint, the crisis keyword screen, what a distress reading leads to (support lines and a review item), the reply checks, the thread and the SSE relay. Contract: `docs/debrief-harness/CONTRACT.md` §5 in the platform repo.
- `/pm-agent/runs` — the **Debrief PM agent** (`app/core/pm_agent/`): one run per call, synchronous. A Deep Agent that reads expert comments, metric failure points and redacted reporting views (never transcript text), plans, investigates with read-only subagents and proposes ideas; every tool it calls goes back through ally-be's gateway (`/api/v1/internal/debrief/tools/:name`, an agent token), which refuses the never-list. Checkpointed in the Agents v2 checkpoint database. ally-be packs the inputs, signs the token and stores the result. Contract: `docs/debrief-harness/CONTRACT.md` §7 in the platform repo. The former `/debrief/pm-agent/analyse` (and its `/debrief/improver/analyse` alias) is gone.
- `/debrief-quality` — scores a whole learner debrief, as the learner reads it, on the debrief rubric's eight dimensions (0–10 each: evidence and specificity, accuracy, actionability, prioritisation, personalisation and progress, practice alignment, tone, clarity) and lists hard fails (fabricated quote, missed risk cue, diagnosing the trainee, wrong language, contradicting a protocol, unsupported progress claim). It is the independent judge the debrief quality bar is read from, and scores both today's debriefs and the debrief agent's; an optional `history` carries the trainee's past points the agent's writer was given, so a debrief that refers to them is not marked as an unsupported progress claim; returns no dimensions at all rather than a partial set, so a gap is never stored as a low score. The judge first lists every risk cue in the transcript and whether the debrief addresses it, and an unaddressed cue becomes the `missed_risk_cue` hard fail in code rather than relying on the model to raise it. `scripts/debrief_quality_perturbations.py` plants known faults in a synthetic debrief and must pass before a rubric or model change is trusted.
- `/round-trip-wer` — round-trip word error rate for transcription quality
- `/voice-notes/transcribe` — a WhatsApp voice note's transcript (Agents v2 WA-A, `app/core/voice_notes/`). ally-be sends the audio as base64; the answer is `{status, transcript, language, duration_sec, provider}`, where `status` is `ok`, `too_long` (over 2 minutes, measured with ffprobe) or `failed` (always HTTP 200 on a provider failure, so ally-be sends its fixed "please type it" line). Sarvam `saarika` with the language detected, in 29-second pieces cut with ffmpeg; OpenAI Whisper as the fallback. Stateless: the audio is not stored here and never reaches a language model.
- `/analytics-agent` — two stateless transforms behind the admin Analytics Agent tab: `/plan` (question + schema catalogue → one read-only SELECT, or a clarifying question) and `/answer` (result rows → prose, caveats and a chart specification). No database access; ally-be runs the query. Both take a `prompts` map: the planner and narrator instructions are Skills Store prompts (`ally_ai_analytics_planner`, `ally_ai_analytics_answer`) that ally-be sends with each call, and each response's `prompt_version` names the store version used. See [Analytics Agent](../platform/analytics-agent.md).
- `/knowledge-chunks` — write and read side of a corpus's chunk collection (`corpus` query parameter selects it; defaults to `whatsapp_qa` for the deploy window, since ally-ai ships before ally-be): `bulk-upsert` (per-object success/failure so ally-be can retry only what failed), `document/{id}` (delete by document), `document/{id}/audience` (retarget an indexed document at organisations, in place), `ids` (paged, for reconciliation), and `{chunk_id}`.
- **Assistant book additions to `/knowledge-chunks`** (dark until an assistant's `knowledge_book` flag is on in ally-be): every passage carries `state` (`live`, `staged` or `retired`), `chapter_id`, `chapter_title` (embedded with the passage text and searched by keyword) and `chunk_version`. Every answering search filters `state == "live"` with equality only (never `not_equal`, which matches objects that have no `state`); migration `011` adds the four properties to each passage collection and backfills `state = live` on every existing object before the app starts, so the filter cannot go live ahead of the backfill. New routes: `DELETE /knowledge-chunks/{id}` (one passage), `PUT /knowledge-chunks/document/{id}/state` (set `live`, `staged` or `retired` for a document, optionally for one `chunk_version` or for every version except one), `DELETE /knowledge-chunks/document/{id}/retired` (purge retired objects only), and `POST /knowledge-chunks/search` (an owner's search; `state: "staged"` is allowed only with an explicit document scope).
- `/knowledge-agent` — the bot's answering loop. `/answer` returns one of three intents — `answer` (grounded, with citations), `decline` (the corpus does not cover it) or `clarify` (too vague to retrieve against) — **all as HTTP 200**, because a decline is a correct result and only a genuine failure should push ally-be onto its fallback path. `/crisis-check` is separate rather than a stage inside `/answer`, so ally-be can run the two concurrently and the safety net costs no latency on an ordinary question. `/crisis-check` takes an optional `history`, the sender's earlier messages (up to 5, at most 1,500 characters), so a risk spread across several messages is read together; it is optional both ways, and ally-be sends none while a person holds the chat. ally-be also checks the latest message on its own, in parallel, and keeps the more severe verdict, so a message at risk by itself is never cleared by its context. In development only, a setting makes `/crisis-check` answer `failed: true` on purpose, so the emergency keyword fallback can be tested; it is off everywhere else. `/answer` REQUIRES an `audience` (which organisation is asking) and 422s without one — see the `KnowledgeChunk` notes below for why it has no default. `/answer` also serves ally-be's configurable **chatbots**: an optional `persona` (display name, tone, and the team's instructions, rendered ahead of the answer template and ranked below its grounding, format and safety rules), an `answer_mode` (`documents_only` declines what the documents miss; `documents_and_general` skips the no-hits decline and answers from general knowledge under the `knowledge/answer_general` prompt, saying so), and a `channel`. A bot answers only from its own documents, sent as `document_ids` — an EMPTY list searches nothing, never everything.
- `/agent` — the Agents v2 runtime (`/agent/run`), dark until `AGENT_RUNTIME__ENABLED` (404 while off; 503 if it is on but its checkpoint database could not be opened at startup, while the rest of the service starts normally). One LangGraph loop serves every chatbot: a conversational agent reads the conversation, decides when to call its `search_knowledge` tool, and has its draft checked in code before it is sent (a fact about the organisation needs a citation; unsourced phone numbers, links and emails are removed; a refused draft is rewritten once). The request and response are a superset of `/knowledge-agent/answer` (plus `conversation_id`, `run_id`, a per-step `trace` with counts only, and `turn_type`), with the same status codes, so ally-be can fall back to `/knowledge-agent/answer` when a run fails. Each run is checkpointed in its own Postgres database, keyed by the conversation, and is never traced to LangSmith. `/agent/run/stream` is the same run as Server-Sent Events, for the chatbot Preview: `run_started`, then `status` and `step` events as the agent works (search queries and source titles, never passage text), the reply as `token` events only once the check has passed it, and `final`, which is exactly `/agent/run`'s response (or `error` with a code: `timeout`, `upstream` or `internal`). Both endpoints share one runner, and a run is cut off at `AGENT_RUNTIME__RUN_TIMEOUT_SECONDS` (20 s; `/agent/run` then answers 504), below ally-be's wait, so ally-be always gets a clean timeout to fall back on. `/agent/instructions` returns what a run of a given chatbot is told, layer by layer, built from the same request a run sends, so the owner's "How it works" view shows the real thing; `/agent/instructions/check` screens an owner's own instructions before ally-be saves them (ally-be refuses to save if it can't be reached). A run can also carry a `gateway` (the tools it may ask ally-be to run, through `/api/v1/internal/agent/tools/:name` with a short-lived per-run token: `hand_over`, `send_source_file` (WA-A: one of the assistant's own documents, which ally-be sends after the reply; opt-in per assistant), and each list's `find_`, `create_` and `update_` tools), the person's `memory` lines and the chat's rolling `summary`; what the agent decides to remember comes back in the response, and ally-be writes it only after the reply has gone out. `/agent/memory-check` says which memory lines a health assistant may keep, and `/agent/conversation-summary` writes a chat's new rolling summary. Neither is gated by `AGENT_RUNTIME__ENABLED`, and both always answer 200: on any failure `failed` is true, so ally-be keeps no new line and keeps the old summary.
- `/builder` — the onboarding builder for chatbots (Agents v2), dark until `BUILDER__ENABLED` (404 while off). `/builder/step` (and `/step/stream`, Server-Sent Events) is one turn of the conversation that sets a chatbot up from a website or documents: it reads what ally-be crawled, proposes what it learned with a source for every fact, asks only about gaps, offers purposes and drafts the chatbot. `/builder/extract` turns crawled pages into sourced facts; `/builder/change` turns an owner's request ("make it more formal") into a proposed change. ally-be validates and applies everything; the builder never writes ally-be's database.
- `/checkup` — a chatbot's checkups (Agents v2): `/checkup/questions` writes test questions from what the chatbot knows, and `/checkup/grade` grades one reply against what a good answer must do (automatic checks first, then one judge that reads every passage the run retrieved, up to 16, each with the neighbouring chunks the search gave it, so a detail the agent read isn't judged invented). An optional `max_sources` (1–16) re-grades under an earlier, narrower grader for comparisons; ally-be never sends it. ally-be owns the questions, runs and results; the same grader serves the checkup screen, the evals and the live scorecard.
- `/helpline` — the text helpline's copilot, called by ally-be on talker messages; everything it returns is shown to the **listener only**, never to the anonymous talker. `/risk` classifies a talker's message with up to four turns of context (`is_crisis`, `confidence`, a verbatim `signal`, and `subject` — the talker or someone they know), biased towards false positives and covering indirect phrasing, Hinglish and Indic scripts; ally-be applies the org's confidence threshold, not ally-ai. `/turn` drafts two or three replies for the listener, each tagged with the helping skill it uses, plus a stage and an optional coaching nudge; when ally-be says the chat is flagged for risk, the first draft must ask directly about safety. A post-generation filter (`app/core/helpline/safety.py`) drops drafts that promise unconditional confidentiality, diagnose, or name doses or recommend medication — but lets a safety question name the talker's own means, because asking about means is the question that matters most. Both answer HTTP 200 with `failed: true` on any error, and the signal phrase goes only to the PHI audit logger.

**Core business logic** (`app/core/`):

- `conversations/` — `conversation_service.py`, conversation analysis
- `summaries/` — `summary_service.py`, session summarization. The roleplay debrief (`generate_scenario_evaluation`) writes the learner-facing `supervisor_note` in Ally's supervisor voice, and takes two kinds of extra context: `supervisor_memory` (what the supervisor carries about this learner between debriefs) and `live_notes` (the coaching hints already shown to the learner *during* the session, when that roleplay had live supervisor notes on). `live_notes` lets the note pick up a thread the learner already read rather than deliver it cold; the empty case is rendered as an explicit sentence rather than a blank, because a blank there makes the model invent advice it never gave. The prompt's honesty rule follows from the same distinction — with live notes the supervisor really was reading along, so "I saw" and "I flagged at the time" are allowed, while "I heard" never is: it does not listen to audio. The request also takes an optional `scenario_session_id` (and `room_id`), which ally-be sends so that the `llm_usage` rows the debrief emits are attributed to the session they debrief — that is what lets the admin console cost a roleplay session end to end, debrief included. Omitting both behaves exactly as before. An optional `usage_task` (`scenario_evaluation` or `scenario_evaluation_language`) names the `llm_usage` label the call is filed under: ally-be sends `scenario_evaluation_language` when it re-runs the debrief to produce it in a viewer's other language, so that re-run's cost is visible on its own. It only files the cost — null or any other value falls back to `scenario_evaluation` rather than failing the learner's debrief.
- `transcriptions/` — audio transcription services with pluggable providers (`DeepgramTranscriptionService`, `OpenAITranscriptionService`, `SarvamTranscriptionService`)
- `embeddings/` — OpenAI embedding client/service for vectorization
- `vector_db/` — Weaviate client (`weaviate_client.py`) and collection helpers
- `reference_documents/` — reference document retrieval (distance-threshold based)
- `knowledge_base/` — chunk read/write service for ONE corpus, bound to its collection at construction (`corpus.py` maps corpus to collection); one cached instance per corpus
- `agent_runtime/` — the Agents v2 graph (`graph.py`), its nodes (`nodes/`), the tool registry (`tools/`, one module per tool), the agent's prompt and structured step (`prompt.py`, `conversation.py`, `schemas.py`), the reply check (`check.py`), run limits (`budget.py`), the checkpointer (`checkpointer.py`), and the runner both endpoints share (`runner.py`: the run's time cap, its live events and the SSE stream).
- `agent_runtime/instructions_judge.py` — the model judge on owner-written instructions at Apply, served at `POST /api/v1/agent/instructions/judge`. It always answers 200; on any failure or timeout both `failed` and `conflict` are true, so ally-be refuses the text (fails closed).
- `knowledge_agent/` — the bot's agent: detect language → translate to English → embed → retrieve → answer, decline or clarify, plus the crisis classifier. Citations are returned as integers indexing the numbered passages and validated in code, out-of-range values dropped: a model asked to echo a UUID will eventually invent a plausible one, and a fabricated id cannot be detected whereas an out-of-range integer can.
- `llm/` — `dispatch.py`, one `generate_structured` call across providers. Gemini uses `response_schema`; Anthropic has no equivalent, so structured output goes through a single forced tool call.
- `drift/`, `language_quality/`, `round_trip/`, `feedback_groundedness/`, `filler_quality/`, `debrief_quality/` — LLM-judge modules (each with `judge.py`, `prompt.py`, `schemas.py`; `round_trip` also has `wer.py`). Every one of them emits ONLY labels, booleans and counts — never a rate or a combined rating. The one ordinal exception is `debrief_quality/`, whose labels are a 0–10 score per rubric dimension; even there the weighted overall and the hard-fail cap are computed by ally-be, never by the judge. Rates, severity weights and correlations are computed by ally-be in SQL at read time, so re-weighting a metric never means re-judging the corpus. Each judge request also takes an optional `scenario_session_id`; it changes nothing about the judgment and is carried only onto the call's `llm_usage` row, so judge spend can be tied to the session it was spent on.
- `analytics_agent/` — the analytics agent's planner and narrator (`agent.py`, `prompt.py`, `schemas.py`). The schema catalogue arrives on the request from ally-be rather than being defined here, so the tables the model is shown and the tables the guard permits cannot drift apart.
- `text_generations/` — OpenAI text-generation client/service and structured-output models
- `storage/` — `s3_service.py` for S3 access
- `queue/` — SQS clients, message models, processors, and the transcription request worker (see Integration Points)
- `ally_core/` — HTTP client/service for calling the ally-be backend
- `llm_usage/`, `execution_manager.py`, `drift`, `round_trip` — supporting services. The `llm_usage` message ally-be prices carries `completion_tokens` as every token billed at the output rate (Gemini's thinking tokens folded in), an optional `cached_tokens` that is a *subset* of `prompt_tokens` for OpenAI and Gemini rather than an addition to it, and an optional `metadata` breakdown (e.g. `thoughts_tokens`) that is informational only. For assistant calls, `UsageScopeMiddleware` (`app/middleware.py`, mounted in `app/main.py`) reads the `X-Ally-Usage` header ally-be sends (run, assistant, conversation, channel, kind) into a per-request scope (`llm_usage/scope.py`), and every usage message in that request carries it with a `step` and `seq`; embeddings for knowledge search and indexing are reported too. Sending runs on a background thread and never raises, so it cannot slow or fail a reply; `/api/health` reports `usage_feed: off` when `LLM_USAGE__QUEUE_URL` is unset.
- `phi_events.py`, `phi_logger.py` — PHI-aware event logging for HIPAA handling

**Prompts** (`app/prompts/`): file-based templates organized by concern — `analysis`, `analytics`, `audio`, `helpline`, `knowledge`, `notes`, `nudge`, `scenario`, `shared`, `summary`, `tags`, `user` — with a `manager.py`, `resolver.py` and `contracts.py` (one typed contract per prompt). Prompts are synced to the backend (see Makefile / Local Setup).

**Schemas** (`app/schemas/`): Pydantic models — `common.py` (e.g. `ChatMessage`), `conversation.py`, `summary.py`, `reference_document.py`, `health.py`.

## Integration Points

**ally-be (ally-core) via REST** — `app/core/ally_core/` wraps an `httpx.AsyncClient` pointed at `ALLY_CORE__ENDPOINT` (default `http://localhost:8001`), authenticated with `x-api-key`. Observed calls include:
- `GET /api/v1/prompts/by-codes` — fetch current prompt text by code (the transcription pipeline's fallback when a queue message doesn't carry its prompts; judge rubrics such as drift's arrive in the request body instead)
- `process_transcript` — pushes processed transcript results back to the backend

**SQS queues (AWS, LocalStack for local)** — configured via `QUEUE__*` env vars:
- `QUEUE__TRANSCRIPTION_RESULTS_QUEUE_URL` (`TRANSCRIPTION_RESULTS_QUEUE`)
- `QUEUE__TRANSCRIBE_AND_SUMMARIZE_RESPONSE_QUEUE_URL` (`TRANSCRIBE_AND_SUMMARIZE_RESPONSE_QUEUE`)
- `QUEUE__TRANSCRIBE_AND_SUMMARIZE_RESULTS_QUEUE_URL`

A dedicated worker `app/core/queue/transcription_request_sqs_worker.py` consumes transcription requests and runs the transcribe/summarize pipeline (`transcription_request_handler.py`, message models in `message_models.py`). This aligns with the platform's `sqs-ai-transcription-request-queue` / `sqs-ai-transcription-response-queue` flow between ally-be and ally-ai.

**S3** — `app/core/storage/s3_service.py`; results bucket set via `QUEUE__TRANSCRIBE_AND_SUMMARIZE_RESULTS_BUCKET`.

**Weaviate** — vector storage/search for embeddings and reference documents; schema managed by migrations (`app/migrations/`, `MigrationHistory` collection). Reference document matching uses `REFERENCE_DOCS__DISTANCE_THRESHOLD` (default `0.35`).

`AgentMemory` (migration `007`) was the derived vector index of Bug Hunter's notes. When those notes and Builder's lessons moved into the Context Library (2026-11-09) — their rows copied from ally-be's Postgres, the system of record, into the Bug Hunter Notes and Builder Lessons collections, which `/context-chunks` indexes like any other — the `/agent-memories` endpoints and their service were deleted and migration `010` drops the collection. No confirmation step is needed: it held vectors only, all derived from rows that still exist.

**One collection per knowledge corpus, not one collection with a scope argument.** `KnowledgeChunk` (migration `004`) backs the WhatsApp Q&A bot, the one corpus left. Three retired ones moved into the Context Library on 2026-11-09: `CharacterChunk` (migration `005`, the Character Library interview agent's, now Character Insights), `GuideLibraryChunk` (migration `008`, the Ally guide's library, now the Ally Guide Library) and `DebriefKnowledgeChunk` (migration `009`, Debrief's guidance, now Debrief Guidance — their passages were copied word for word in ally-be). Each is dropped when ally-be retires its corpus — automatically after a release, once that corpus's smoke check has passed its grace period, or by a platform admin's confirmed retire action — through an endpoint that only accepts names listed as retired (`RETIRED_CORPUS_COLLECTIONS`), never by a migration, because a migration runs before the copy has been checked. All of them are built from `KnowledgeChunkProperties` verbatim — a passage is the same shape whatever it grounds, so the citation chain is identical and deliberately not re-invented. Callers pass a `corpus` (`whatsapp_qa`, matching `kb_documents.corpus` in ally-be) which resolves to a collection in `app/core/knowledge_base/corpus.py`.

A `corpus` PROPERTY on one shared collection was considered and rejected for three reasons:

- **A similarity threshold only means something against one distribution.** Chunk size is chosen per corpus in ally-be — 400 tokens for a 1600-character WhatsApp reply, 800 for a character vignette that must hold a whole observation together — and a longer passage embeds more diffusely. One index holding both sizes leaves one threshold straddling two distributions.
- **Filtered ANN search is weaker than unfiltered.** HNSW traverses a graph built over every vector in the collection, so scoping by a low-selectivity filter costs recall or degrades to a scan.
- **A scope passed as an argument can be forgotten; a collection cannot.** An omitted filter would ground a health worker's clinical answer in material written for a fictional character — which reads as good clinical prose and is not an answer to their question.

`document_ids` still exists on a search, but it scopes WITHIN one corpus (a chatbot that answers from the documents an admin selected for it sends their ids). The admin retrieval preview, `POST /knowledge-chunks/search`, was removed in the Context Library's dead-code sweep (2026-11-10) once nothing called it; retrieval runs inside `/knowledge-agent`. It is a real engine-side PRE-filter — it was once applied after the search over an over-fetched window, which cannot narrow a ranking but starves it, since the engine ranks the whole collection and the best allowed passage routinely sits outside the global top-k. An empty allow-list returns nothing rather than widening.

Three things about these collections differ from the older ones and are deliberate:

- **The object UUID is `kb_document_chunks.id` in ally-be.** Postgres is the system of record; this index is derived.
- **It stores the chunk `text`**, unlike `RoadmapOpportunity`. The retrieve→generate loop runs inside ally-ai in one call, so without the text every question would need a back-call to ally-be. Staleness is closed structurally instead: chunk text is immutable for a given `(document_id, chunk_version, chunk_index)`, so an edit writes new objects and deletes the old ones rather than mutating in place.
- **Retrieval is scoped to an ORGANISATION by a filter, not by a collection** — `is_global` and `tenant_ids` (migration `006`), mirrored from ally-be's `kb_documents.is_global` and `kb_document_tenants`. That is deliberately the opposite choice from `corpus`, and the two are different because the things are different. A corpus is one of a few fixed, disjoint sets with its own chunk size and its own thresholds, so a collection each costs nothing and buys the points above. An organisation is one of hundreds, and the same clinical guide is shared by many of them — a collection per organisation does not survive one document belonging to three, and duplicating it per organisation would multiply the embedding bill and the number of places a correction has to land.

  So the older rule this file used to state — that a per-tenant corpus should also be a NEW collection, because "retrieval that forgets a filter leaks, and an un-set filter is the easiest thing in the world to forget" — is answered structurally instead. The three mechanics below are that answer, and the recall cost of a filtered traversal is the accepted price of it.

Three things make the audience filter hard to get wrong, and they are worth knowing before touching either service:

- **The filter is applied INSIDE the vector query**, as a disjunction (`is_global == true OR tenant_ids contains mine`), never to its results. A post-filter over a fixed top-k starves recall rather than restricting it: an organisation with five documents among ten thousand global chunks would retrieve none of them, and the bot would report that as "my reference material does not cover that". (This is the same failure `document_ids` had before it became a real pre-filter.)
- **The audience cannot be omitted.** `KnowledgeChunkService.search` and the answering agent both take a REQUIRED audience argument; searching the whole corpus means naming `ChunkAudience.unrestricted()`, an audience that can match nothing returns nothing rather than everything, and a chunk indexed with no audience reaches nobody rather than everybody. `POST /knowledge-agent/answer` refuses a request with no `audience` with a 422 — there is no default, because both plausible defaults are silently wrong.
- **Audience is the one MUTABLE chunk property.** `PUT /knowledge-chunks/document/{id}/audience` rewrites it in place on the existing objects. Re-chunking instead would re-embed every passage to change a boolean and, because a re-chunk bumps `chunk_version`, would orphan the citations already recorded in ally-be's conversation log.

The Ally guide's library was where the audience mattered most: platform documents (`is_global = true`) beside one organisation's own protocols (`tenant_ids = [that organisation]`), always searched for a stated audience and never `unrestricted`. It now lives in the Context Library's Ally Guide Library, whose `Ctx<Collection>_v{N}` index carries the same `is_global` / `tenant_ids` pair and pre-filters on it inside the query the same way; ally-be then re-checks every hit in Postgres.

Migration `006` backfills existing objects to `is_global = true`. That is not a guess about intent: every object already in the collection was indexed while the corpus was global to everyone, and a property added later reads back as null, which satisfies neither half of the filter — without the backfill, shipping the filter would take the whole live corpus out of retrieval at once. ally-be's matching migration makes the same statement about its rows, so the two stores agree without either reading the other.

Which organisation is asking is ally-be's decision, not this service's: it resolves the WhatsApp sender's number against an admin's phone→organisation mapping first and `users.phone` second, and refuses to answer a contact it cannot resolve. See ally-be's `DATA_SCHEMA.md` §3.11.

Retrieval on the WhatsApp path uses two thresholds, not one: `MIN_SIMILARITY` (0.35) is a permissive floor and `DECLINE_SIMILARITY` (0.42) is the actual decision. A relevant passage matched against a short paraphrased question scores roughly 0.40–0.60 with `text-embedding-3-small`, so a single hard floor at the decision value would decline constantly on legitimate rephrasings.

**Slack** — optional alerting (`SLACK_ALERTS__*`).

## Local Setup

```bash
# Install dependencies (dev included)
poetry install            # or: make install

# Start Weaviate locally
docker-compose up -d

# Configure environment
cp env_sample .env        # edit values

# Run Weaviate schema migrations
poetry run python scripts/migrate.py all    # or: make migrate

# Start the API (http://localhost:8000, docs at /docs)
poetry run python app/main.py
```

Migration helpers: `scripts/migrate.py status | history | up | down | all | generate "<name>"`. Sync prompts to the backend with `poetry run python scripts/sync_prompts.py` (or `make sync-prompts`).

**Full local stack** (API + Weaviate + LocalStack SQS/S3) via `docker-compose.full.yml`:

```bash
docker compose -f docker-compose.full.yml up --build
```

- API exposed on `http://localhost:8001`; Weaviate on `8080`/`50051` (image `semitechnologies/weaviate:1.28.3`); LocalStack on `4566`.
- The app container runs `bootstrap_localstack.sh`, then migrations, then prompt sync, then starts both the API (`app.main`) and the transcription SQS worker (`app.core.queue.transcription_request_sqs_worker`).
- `scripts/bootstrap_localstack.sh` waits for LocalStack, creates the required queues and the results S3 bucket. Tear down with `docker compose -f docker-compose.full.yml down` (volumes persist).

## Testing & Code Quality

```bash
poetry run pytest                                   # or: make test  (pytest tests/ -v)
poetry run pytest --cov=app --cov-report=term-missing --cov-report=html
poetry run pytest tests/utils/ -v                   # utility unit tests
```

- Pytest config in `tests/pytest.ini` with `asyncio_mode = auto`; shared fixtures in `tests/conftest.py`. Unit tests focus on utility calculators (affirmation counter, positivity-lift, reflective-listening, interruption, silence, WER, etc.).
- Formatting/linting: `poetry run black app/`, `poetry run isort app/`, `poetry run flake8 app/` (config in `.flake8`, `pyproject.toml`).
- Pre-commit hooks: `pre-commit install` / `pre-commit run --all-files` (config in `.pre-commit-config.yaml`; secret scanning via `.gitleaks.toml`).

Makefile targets: `install`, `test`, `migrate`, `sync-prompts`.

## Key Documentation

- `README.md` — primary guide: overview, prerequisites, quick start, dev setup, Weaviate migration system, Docker/compose, full local stack, API docs endpoints (`/docs`, `/redoc`, `/openapi.json`), and project structure.
- `CONTRIBUTING.md` — Git conventions: branch naming, conventional commit/PR format, code review process.
- `tests/TESTING_SETUP.md` — test suite layout, coverage of utility calculators, running/coverage commands, fixtures, troubleshooting.
- `app/core/transcriptions/readme.md` — notes the transcription SQS worker (stub heading only).
- `.github/RELEASE_GUIDE.md` — release process guide.
- `.github/pull_request_template.md` — PR template.

---

*Part of the [Ally Platform](../platform/overview.md). See also: [Architecture](../platform/architecture.md), [ally-be](ally-be.md), [ally-ai-learn](ally-ai-learn.md).*
