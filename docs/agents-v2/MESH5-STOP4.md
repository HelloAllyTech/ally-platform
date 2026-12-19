# MESH5 Stop 4: the wisdom evidence rule and the first Proposals screen

For Shehbaz. Wisdom is built behind `MESH_WISDOM_ENABLED` (off). Nothing in it changes a bot or a
default unless a staff member clicks Approve.

## 1. The evidence rule, as built

| What | Rule |
|---|---|
| A number from real use (quality, cost, speed, outcomes) | Shown, even to staff, only with **≥ 500 scored replies** (scored by the nightly judge) **from ≥ 5 accounts**, for that job and model, over the **last 30 days**. |
| Below the rule | Staff see the counts (replies, accounts) and "Not enough evidence yet". No number. |
| Breakdown by privacy level and language | The same rule for each slice: a small slice shows counts only. |
| Test bench | Ally's own sets (answers, builder, crisis is excluded). Shown with its score, labelled "Test bench" and dated. Counts toward a proposal with **≥ 20 scored cases** from a finished run. |
| Public benchmark | Entered by staff, always labelled "Public benchmark · name · date". **Never enough alone** for a proposal. |
| Never scored or proposed | Crisis jobs, safety jobs, and the graders (judge, checkup judge, copilot eval judge). |

**What is stored:** one row per day × job × model × privacy level × language × source, holding
counts and averages only. No text, no account, bot or conversation id, only *how many* accounts.
A test checks the table has none of those columns.

## 2. When a proposal is made

Each night, for each job, wisdom compares Ally's current default model with every other model it
has its own evidence for. Real use (meeting the rule) is read first, then the bench:

- **Cheaper:** quality within 2 points and at least **10% cheaper** per reply.
- **Better:** at least **5 points better** quality, at no more cost.

It doesn't make a proposal again while one is open or snoozed for the same model, or for 30 days
after a reject.

## 3. The Proposals screen (Ally admin → Models & routing → Proposals)

Listed only while the switch is on. It shows:

1. The rule, in one line at the top.
2. **Each proposal:**
   - what would change ("whatsapp-answer: openai/gpt-4.1 → google/gemini-2.5-flash");
   - why ("Same quality, cheaper");
   - the expected change ("Quality +1 points · Cost per reply −$0.0015 · Typical reply −0.2 s");
   - the evidence, with source and date;
   - "Would apply to 12 bots still on Standard.";
   - "Roll back puts openai/gpt-4.1 back as the default in one click.";
   - its buttons: **Approve / Reject / Snooze 2 weeks**, each with an optional note;
   - every decision, with who and when.
3. **Approve** changes Ally's default for that job through the same setter as the job map, with a
   history row. It is refused if the default changed since the proposal was made.
4. **Roll back** (one click on an approved proposal) restores what was there before, including
   "Code default".
5. **Scores**: one row per job and model by default; the breakdown by privacy and language on a
   tick box.
6. **Public benchmarks**: the list and an add form.
7. **Default model history**: every change, whether by hand, by an approved proposal or by a
   roll back.

## 4. The question, which changes what builders see

The brief says Ally's default changes "only for bots still on Standard", and that "builders whose
bots it fits see a suggestion" with a change card.

**My default:**
- A bot on Standard for that job follows Ally's default, as it does today, so it moves with the
  approval and no card is needed.
- A builder who picked their own model for that part sees "Suggested: … because …, tested on …"
  on the part's AI and cost block, and can apply it through a change card.
- Wisdom never touches a builder's own choice.

Is that right, or should Standard bots also get a card first instead of moving automatically?

## 5. Per-model test bench runs (decision 7)

The bench gains "one model" routes beside today's four. These routes measure wisdom jobs only:
crisis and safety jobs keep their own path in that run. The cost is shown before the run starts,
as today.
