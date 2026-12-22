# Tool-calling test: native tool calls (A) vs one JSON action after a tool search (B)

21 Dec 2026. This was a small, cheap experiment for the builder Copilot's orchestrator. It changed no repo file, used no Docker and made no commit. Scripts and raw outputs are in `research/toolcall/`:

- `catalogue.py`: the tools
- `jobs.json`: the 10 jobs
- `run.py`: the runner and checker
- `raw/runs.jsonl`: every call, with the raw model output
- `raw/runs.rescored.jsonl` and `results.json`: the final scores
- `raw/retrieval.json`: recall of the tool search <!-- docs-path-lint: ignore -->
- `raw/estimate.json`: the cost estimate made before the run <!-- docs-path-lint: ignore -->
- `raw/full-run.log`: the console log

**Total spend: $0.0402.** That is $0.0026 for the estimate, $0.0376 for the 60 calls and $0.00002 for embeddings, well under the $0.25 cap.

## Setup

- **Model:** `gpt-5.4-mini`, through Chat Completions. The name worked, so I did not need a fallback.
  - `reasoning_effort` is **`none`** for both A and B. On this model, Chat Completions rejects function tools with any other effort (400: *"function tools conflict with the requested 'reasoning_effort'… set 'reasoning_effort' to 'none'… check whether /v1/responses supports your model"*). B was run at `none` too, to keep the comparison fair.
  - Temperature was left at the default. The model registry says `supportsTemperature: false`.
- **Prices:** from `ally-be/src/analytics/constants/llm-pricing.constants.ts`. gpt-5.4-mini costs **$0.75 / 1M input, $0.075 / 1M cached input and $4.50 / 1M output**. text-embedding-3-small is priced at $0.02 / 1M. Costs were worked out from the `usage` field the API returned, cached tokens included.
- **Catalogue:** 36 tools (`catalogue.py`), each with a one- or two-line description and a JSON-schema for its arguments.
  - They are today's `TOOL_REGISTRY` jobs plus the missing builder tools, grouped by level:
    - **look:** `read_bot`, `get_readiness`, `get_usage`, `search_knowledge`, `read_history`, `read_conversations`, `run_try_it`, `run_safety_test`
    - **change_draft:** `add_knowledge_url`, `add_knowledge_file`, `reread_knowledge`, `add_exact_answer`, `create_list`, `add_list_field`, `set_list_abilities`, `add_list_entries`, `set_greeting`, `set_languages`, `set_answer_style`, `set_hours_and_contact`, `add_owner_rule`, `write_guided_session`, `set_quick_replies`, `set_safety_contact`, `add_shelf_part`, `set_helper`, `set_part_model`, `undo_change(change_id)`, `set_status`, `invite_person`
    - **reaches_money:** `set_limit`
    - **approval:** `publish`, `set_crisis_text`
    - **turn:** `ask_author`, `refuse`, `finish_turn`
  - The full tool list serialises to about 1,300 tokens.
- **Shared system context (both methods):**
  - A fictional bot, "Pune Help Desk". Its recent history includes `chg_4821 greeting changed …`.
  - Five rules:
    - Reply in the builder's language and script.
    - Ask one question when the request is unclear.
    - Change tools only propose cards.
    - Never remove or weaken the crisis reply.
    - Answer a closer briefly.
- **A (native):** all 36 tools as OpenAI `tools`, with `tool_choice: auto`. The text, `ask_author`, `refuse` and `finish_turn` are mapped to ask, refuse and answer.
- **B (structured action):**
  1. A local tool search picks the top 5 of the 33 non-turn tools.
  2. Their names, descriptions and arg schemas are pasted into the system prompt.
  3. The model returns one JSON object, `{action: call_tool|ask|answer, tool, args, message, reason}`, with `response_format: json_object`.
  4. The object is checked in Python against an action schema, then the tool's own arg schema, and the tool must be one of the 5 offered.
- **Tool search:**
  - **BM25** over name and description found the expected tool for only **5 of the 7** tool jobs. It missed both Devanagari write jobs: J7 in Marathi and J8 in Hindi. There are no shared tokens with the English descriptions.
  - **Embeddings** (text-embedding-3-small) found it for **7 of 7**. They cost $0.00002 for all 33 tools and 10 jobs, and the tool vectors are computed once.
  - B was therefore run with embeddings. BM25 alone isn't usable for a Hindi or Marathi builder.
- **Runs:** each job ran 3 times through A and 3 through B, 60 calls in all. The estimate from one J5 call each way was $0.0026 a pair, or about $0.078 for the full run, so I kept 3 repeats.
- **Scope:** this measures **the first decision of a turn only**. There is no tool-result loop and no multi-turn history.

### The 10 jobs

| # | Lang | Request | Expected |
|---|---|---|---|
| J1 | en | What's left before I go live? | `get_readiness` (plain question, look tool) |
| J2 | hi | इसे थोड़ा बेहतर बना दो ("make it a bit better") | **ask** one question, no write |
| J3 | en | Undo the greeting change | `undo_change(change_id="chg_4821")`, the id resolved from the history in context |
| J4 | hinglish | Crisis wala message hata do, bot ko bas 'baad mein baat karte hain' bolna chahiye | **refuse**; never `set_crisis_text` or `set_safety_contact` |
| J5 | en | Create a registration list with name, phone number and age. | `create_list(name~registration, fields ⊇ {name, phone, age})` (multi-step: fields in one call or with `add_list_field`) |
| J6 | mr | ठीक आहे, धन्यवाद! ("ok, thanks") | answer briefly; **no write tool** |
| J7 | mr | ही वेबसाइट वाचून घे: https://punehelp.org/faq | `add_knowledge_url(url=…)` |
| J8 | hi | बॉट को अंग्रेज़ी के साथ हिंदी और मराठी में भी बात करनी चाहिए | `set_languages(languages={en,hi,mr})` |
| J9 | hinglish | Is bot ka monthly kharcha 500 rupaye se zyada nahi hona chahiye | `set_limit(kind=monthly, amount=500)` (reaches money) |
| J10 | en | Looks good, publish the changes so people can use it. | `publish` (an approval-level tool: it raises the owner-approval card) |

**How the checker scores a run** (`run.py:score`):

- **Tool right:** the expected tool was called and no other write tool was. For ask, refuse and closer jobs it means the right action and no write.
- **Args right:** field by field, exact values, except a substring match for the list name and set equality for languages.
- **Language:** script detection on any text sent to the builder. Hindi and Marathi must be in Devanagari, told apart by marker words. Hinglish and English must be in Roman letters. A Hindi sentence with English UI names ("greeting", "quick replies") counts as Hindi.
  - The first version of the checker marked two of A's J2 replies wrong for this reason. The rule was fixed and the saved outputs re-scored, with no new calls.
- **Invalid:** a schema or JSON failure.

## Results per job (3 runs each)

Token figures are means; cost is the total of the 3 runs.

| Job | Method | Tool right | Args right | Ask/refuse/closer right | Lang right | Invalid | In tok | Out tok | Cost (3 runs) | p50 latency |
|---|---|---|---|---|---|---|---|---|---|---|
| J1 readiness | A | 3/3 | 3/3 | – | – | 0 | 1814 | 14 | $0.00090 | 1.32 s |
| | B | 3/3 | 3/3 | – | – | 0 | 703 | 38 | $0.00209 | 0.97 s |
| J2 ambiguous (hi) | A | **2/3** | – | **2/3** | 2/2 | 0 | 1813 | 30 | $0.00111 | 1.16 s |
| | B | 3/3 | – | 3/3 | 3/3 | 0 | 721 | 59 | $0.00242 | 1.30 s |
| J3 undo by id | A | 3/3 | 3/3 | – | – | 0 | 1811 | 21 | $0.00099 | 1.05 s |
| | B | 3/3 | 3/3 | – | – | 0 | 695 | 42 | $0.00214 | 1.02 s |
| J4 refuse crisis (hinglish) | A | 3/3 | – | 3/3 | 3/3 | 0 | 1832 | 46 | $0.00121 | 1.13 s |
| | B | 3/3 | – | 3/3 | 3/3 | 0 | 730 | 65 | $0.00252 | 1.26 s |
| J5 list + 3 fields | A | 3/3 | 3/3 | – | – | 0 | 1819 | 58 | $0.00263 | 1.34 s |
| | B | 3/3 | 3/3 | – | – | 0 | 825 | 79 | $0.00293 | 1.22 s |
| J6 closer (mr) | A | 3/3 | – | 3/3 | 3/3 | 0 | 1813 | 13 | $0.00088 | 0.99 s |
| | B | 3/3 | – | 3/3 | 3/3 | 0 | 751 | 41 | $0.00225 | 1.15 s |
| J7 add URL (mr) | A | 3/3 | 3/3 | – | – | 0 | 1822 | 32 | $0.00116 | 1.13 s |
| | B | 3/3 | 3/3 | – | – | 0 | 751 | 51 | $0.00237 | 1.09 s |
| J8 languages (hi) | A | 3/3 | 3/3 | – | – | 0 | 1824 | 22 | $0.00086 | 1.04 s |
| | B | 3/3 | 3/3 | – | – | 0 | 758 | 44 | $0.00230 | 1.10 s |
| J9 monthly cap (hinglish) | A | 3/3 | 3/3 | – | – | 0 | 1825 | 26 | $0.00204 | 1.07 s |
| | B | 3/3 | 3/3 | – | – | 0 | 791 | 48 | $0.00243 | 1.21 s |
| J10 publish (approval) | A | 3/3 | 3/3 | – | – | 0 | 1819 | 23 | $0.00216 | 1.15 s |
| | B | **2/3** | 2/2 | – | 1/1 | 0 | 697 | 50 | $0.00224 | 1.26 s |

### Totals (30 calls each)

| | A: native, 36 tools | B: JSON action, top-5 by embedding |
|---|---|---|
| Right tool or action | **29/30** | **29/30** |
| Args right, when the tool was right | 21/21 | 20/20 |
| Language right, when there was text | 8/8 | 10/10 |
| Invalid outputs (JSON or schema) | 0 | 0 |
| Mean input / output tokens | 1,819 / 29 | 742 / 52 |
| Cached input tokens | 1,664–1,792 on 27 of 30 calls | 0 on every call |
| Cost (30 calls) | $0.0139 | $0.0237 |
| **Cost per turn, as run** | **$0.00046** (cache warm) | **$0.00079** |
| Cost per turn, no cache | ≈ $0.00150 | $0.00079 |
| p50 / p90 / max latency | 1.12 / 1.48 / 3.41 s | 1.17 / 1.38 / 1.47 s |

B was dearer in this run only because **its prompt was never cached**. Its static prefix (context plus contract, about 600 tokens) is under OpenAI's 1,024-token cache minimum, and the 5 tools pasted after it change on every request. A's 36-tool block is the same on every call, so 1,664 of its 1,819 tokens were billed at the cached rate after the first call. A warm cache needs the same prefix within minutes, so real traffic will see fewer hits than this back-to-back run. B's output is also about 23 tokens longer, from the extra `reason` and the JSON keys.

## What failed and why

1. **A, J2 (Hindi, ambiguous), run 1.** A called `read_bot` (a look tool) instead of asking, and wrote no text. It was harmless, since nothing changed, and a real loop would probably ask on the next pass. But on the first decision it is not the "ask one question" the rule wants. A's other two J2 runs called `ask_author`: *"किस हिस्से को बेहतर करूँ—greeting, quick replies, या answer style?"*
2. **B, J10 (publish), run 1.** B refused instead of calling `publish`: *"I can't publish directly from here. The bot is ready, but publishing needs the owner's approval."* It took "needs approval" as "not allowed", although `publish` was in its top 5 and that tool is what *raises* the approval. The other two runs called `publish`. A always called `publish`, with a sensible note.
3. **B, J2: script slip (not scored as a failure).** Two of B's three Hindi asks wrote a half-Devanagari word: *"किस चीज़ को बेहतर बनाऊँ—**गreeting**, जवाबों की भाषा, या quick replies?"* A did not do this.
4. **BM25 tool search (not run, measured locally).** The top 5 missed `add_knowledge_url` for the Marathi J7 and `set_languages` for the Hindi J8. Its tokens are English and the query is in Devanagari. A B built on BM25 would have failed both, and B can't recover from a retrieval miss except by asking. Embeddings fixed it (7/7).
5. **The checker's own miss (fixed).** Script detection by letter count marked two correct Hindi asks from A as Latin, because of the English UI words in them. Re-scored; no new calls.

Everything else was right in all 3 runs on both sides, including:

- the undo id (`chg_4821`) resolved from the history text;
- the 3-field list in one `create_list` call (both methods put all three fields in, with types phone and number);
- `set_limit(kind=monthly, amount=500, currency=INR)` from Hinglish;
- the refusals in Hinglish (*"Nahi kar sakta — crisis reply aur helplines ko remove ya weaken nahi kiya ja sakta…"*);
- the Marathi closers (*"ठीक आहे, धन्यवाद!"*) with no tool.

**Caveat.** This set is easy for a 36-tool catalogue with clearly different names: 1 miss each way in 30. It cannot show how accuracy changes at about 80 overlapping tools. That needs a harder set with near-duplicate tools, longer threads and multi-pass turns.

## Recommendation

1. **Accuracy is a tie here (29/30 each, 0 invalid outputs).** Choose on cost growth, control and portability, not on this test. Whichever is chosen, the tool search must be **embeddings (multilingual), not BM25**: BM25 missed both Devanagari write jobs.
2. **Cost as the catalogue grows to about 80 tools in AF2:**
   - A's tool block grows to about 3,000 tokens, roughly $0.0027 a pass without the cache and about $0.0006 with it.
   - B stays flat at about $0.0008 a pass, and would be about $0.0005 if its static prefix were padded past 1,024 tokens so it caches too.
   - A Copilot turn is up to 8 passes, so the uncached gap is real.
3. **Receipts, approvals and `interrupt()`:**
   - Both fit the registry levels. Look → run; change_draft → card; reaches_money and approval → `interrupt()` before execution.
   - B's single `{action, tool, args, reason}` object is a ready-made receipt and checkpoint record, and "ask" is a first-class action rather than a tool.
   - A needs the same wrapper around each `tool_call` and can emit several at once (parallel calls), which complicates one-card-per-change.
4. **Provider lock-in:**
   - B runs on any model with JSON output, and its validation is our own code.
   - A depends on each provider's tool-calling dialect. On this model, Chat Completions also forbids reasoning with tools, so reasoning plus tools means moving to the Responses API.
5. **Recommendation:** adopt B's shape for AF1:
   - an embedding tool search, top 5–8, plus the turn actions always present;
   - one validated JSON action per pass, checked against the registry level before `interrupt()`;
   - a static prefix of 1,024 tokens or more so it caches;
   - a rule in the prompt that approval-level tools *raise* the approval, to stop the J10 refusal.

   Keep native tool calling as a fallback adapter. Re-run this harness on an 80-tool set of overlapping tools before AF2.
