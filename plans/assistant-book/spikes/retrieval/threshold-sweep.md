# Decline gate on book chunks (P7)

**Decision: an assistant with the knowledge book on declines under 0.38 instead of 0.42**
(`BOOK_DECLINE_OFFSET = 0.04` in `ally-be/src/chatbot/engine/knowledge-request.ts`, applied
only when `chatbots.knowledge_book` is true and the assistant has no gate of its own). The
retrieval floor stays 0.35. Every assistant without the book keeps exactly today's numbers.

## How it was measured

Same 55 documents, 58 questions (44 answerable, 14 out of scope) and scratch stack as round 2
of `book_rerun.results.md`. `book_rerun.py` was run again with `FLOOR=0.2` so that hits under
today's 0.35 floor are visible (`book_rerun.floor020.raw.json`; 615 live book chunks, one fewer
than round 2). `threshold_sweep.py` then sweeps the decline gate. A question declines when its
best hit is under `max(floor, gate)`, so the floor does not change any decline here; it only
decides which weaker passages also reach the model.

| Decline gate | bare: false declines | bare: correct declines | book: false declines | book: correct declines |
|---|---|---|---|---|
| 0.30 | 0 of 44 | 9 of 14 | 2 of 44 | 11 of 14 |
| 0.33 | 1 of 44 | 12 of 14 | 3 of 44 | 12 of 14 |
| 0.35 | 2 of 44 | 12 of 14 | 3 of 44 | 13 of 14 |
| 0.36 | 2 of 44 | 12 of 14 | 4 of 44 | 13 of 14 |
| 0.37 | 2 of 44 | 12 of 14 | 4 of 44 | 14 of 14 |
| **0.38** | 2 of 44 | 12 of 14 | **4 of 44** | **14 of 14** |
| 0.39 | 3 of 44 | 12 of 14 | 6 of 44 | 14 of 14 |
| 0.40 | 5 of 44 | 13 of 14 | 6 of 44 | 14 of 14 |
| 0.41 | 7 of 44 | 13 of 14 | 6 of 44 | 14 of 14 |
| **0.42 (today)** | 8 of 44 | 13 of 14 | 7 of 44 | 14 of 14 |
| 0.43 | 9 of 44 | 13 of 14 | 8 of 44 | 14 of 14 |
| 0.45 | 9 of 44 | 13 of 14 | 11 of 44 | 14 of 14 |

Per assistant at 0.38 (book): Live Love Laugh 2 false declines of 33 (3 at 0.42), Sunrise
Listening Line 0 of 5 (1), Sunrise Yoga 2 of 6 (3). Correct declines stay 8/8, 4/4, 2/2.

## Reading it honestly

- **0.38 is the lowest gate that keeps 14 of 14 with any margin.** The highest-scoring
  out-of-scope question on book chunks is "What are your yoga class timings?" asked of Live Love
  Laugh, at 0.369. 0.37 also keeps 14/14 but by 0.001; 0.38 leaves 0.011. That is a thin margin
  on 14 questions, so treat 0.38 as a tuned default, not a proven one.
- What 0.38 rescues: "Are you open at night?" (0.381), "चिंता के लक्षण क्या हैं?" (0.387) and
  "Do you teach beginners?" (0.414). False declines fall from 7 to 4 of 44.
- **What no gate rescues without breaking a decline:** "What is your office address?" (0.359),
  "What's your phone number?" (0.320), "मुझे थेरेपिस्ट कैसे मिलेगा?" (0.290), "Where is the
  studio?" (0.286). These are retrieval misses (short factual answers inside long book chunks),
  not gate problems. The likely fixes are content-side (a short facts chunk, B10's first-answer
  card, the retrieval tester) rather than a lower number.
- Bare chunks do not want this change: at 0.38 bare would let "What are your yoga class
  timings?" (0.398) through and still miss the weather question (0.567, bare decline 12 of 14 at
  every gate under 0.40). That is why the offset is behind the per-assistant flag.
- The floor (0.35) was not moved. Hits between 0.35 and 0.38 now reach the model only as band
  passages beside a hit over the gate, as before. A lower floor would pass more weak passages
  without changing any decline in this set, so there is no evidence for it.
- This is one 58-question set over three assistants. P7's done-when ("answers stay within the
  P0 baseline limits") is checked on this set only; re-run `threshold_sweep.py` after the
  migration on any assistant with its own likely-questions set.
