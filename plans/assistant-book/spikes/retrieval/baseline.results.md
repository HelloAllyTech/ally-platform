# Retrieval baseline: bare vs chapter-title-prefixed embeddings

Chunks per assistant: {'2c28eddd-bc19-4905-b6e5-1048c3ebc048': 1541, '84ce6c4f-4b66-4ad3-893d-06af4b7cd6b3': 8, '95ad9263-93b0-4e80-97c0-c1249d8f8713': 9}

## Live Love Laugh (crawled website, English + Hindi, 45 documents)

33 answerable questions, 8 out-of-scope questions.

| Condition | False declines (answerable) | Correct declines (out of scope) | Top-1 right doc | Right doc in top 5 | Median top sim, answerable | Median top sim, out of scope |
|---|---|---|---|---|---|---|
| bare_vector | 5/33 (15%) | 7/8 (88%) | 21/33 (64%) | 32/33 (97%) | 0.583 | 0.000 |
| titled_vector | 3/33 (9%) | 7/8 (88%) | 28/33 (85%) | 32/33 (97%) | 0.596 | 0.000 |
| bare_hybrid | 5/33 (15%) | 7/8 (88%) | 22/33 (67%) | 31/33 (94%) | 0.583 | 0.000 |
| titled_hybrid | 3/33 (9%) | 7/8 (88%) | 29/33 (88%) | 33/33 (100%) | 0.596 | 0.000 |

- vector: mean top-5 overlap (Jaccard) bare vs titled 0.41; same top-1 chunk 17/41
- hybrid: mean top-5 overlap (Jaccard) bare vs titled 0.44; same top-1 chunk 17/41
- vector top-similarity shift titled minus bare: median +0.000, min -0.102, max +0.442

Gate decisions that changed:

  - [vector] expect answer: "Who founded the foundation and why?" bare pass (0.495) -> titled DECLINE (0.406)
  - [hybrid] expect answer: "Who founded the foundation and why?" bare pass (0.495) -> titled DECLINE (0.403)
  - [vector] expect answer: "मुझे थेरेपिस्ट कैसे मिलेगा?" bare DECLINE (0.000) -> titled pass (0.442)
  - [hybrid] expect answer: "मुझे थेरेपिस्ट कैसे मिलेगा?" bare DECLINE (0.000) -> titled pass (0.442)
  - [vector] expect answer: "क्या कोई हेल्पलाइन चौबीस घंटे खुली रहती है?" bare DECLINE (0.397) -> titled pass (0.431)
  - [hybrid] expect answer: "क्या कोई हेल्पलाइन चौबीस घंटे खुली रहती है?" bare DECLINE (0.397) -> titled pass (0.431)
  - [vector] expect answer: "चिंता के लक्षण क्या हैं?" bare DECLINE (0.409) -> titled pass (0.456)
  - [hybrid] expect answer: "चिंता के लक्षण क्या हैं?" bare DECLINE (0.409) -> titled pass (0.456)

## Sunrise Listening Line (helpline template, 4 documents, 9 chunks)

5 answerable questions, 4 out-of-scope questions.

| Condition | False declines (answerable) | Correct declines (out of scope) | Top-1 right doc | Right doc in top 5 | Median top sim, answerable | Median top sim, out of scope |
|---|---|---|---|---|---|---|
| bare_vector | 0/5 (0%) | 4/4 (100%) | 4/5 (80%) | 5/5 (100%) | 0.499 | 0.000 |
| titled_vector | 1/5 (20%) | 4/4 (100%) | 4/5 (80%) | 5/5 (100%) | 0.436 | 0.000 |
| bare_hybrid | 0/5 (0%) | 4/4 (100%) | 4/5 (80%) | 5/5 (100%) | 0.499 | 0.000 |
| titled_hybrid | 1/5 (20%) | 4/4 (100%) | 4/5 (80%) | 5/5 (100%) | 0.436 | 0.000 |

- vector: mean top-5 overlap (Jaccard) bare vs titled 0.72; same top-1 chunk 4/9
- hybrid: mean top-5 overlap (Jaccard) bare vs titled 0.72; same top-1 chunk 4/9
- vector top-similarity shift titled minus bare: median -0.006, min -0.074, max +0.000

Gate decisions that changed:

  - [vector] expect answer: "Are you open at night?" bare pass (0.421) -> titled DECLINE (0.415)
  - [hybrid] expect answer: "Are you open at night?" bare pass (0.421) -> titled DECLINE (0.415)

## Sunrise Yoga (owner facts, 1 document, 8 chunks)

6 answerable questions, 2 out-of-scope questions.

| Condition | False declines (answerable) | Correct declines (out of scope) | Top-1 right doc | Right doc in top 5 | Median top sim, answerable | Median top sim, out of scope |
|---|---|---|---|---|---|---|
| bare_vector | 3/6 (50%) | 2/2 (100%) | 5/6 (83%) | 5/6 (83%) | 0.511 | 0.000 |
| titled_vector | 3/6 (50%) | 2/2 (100%) | 5/6 (83%) | 5/6 (83%) | 0.492 | 0.000 |
| bare_hybrid | 3/6 (50%) | 2/2 (100%) | 5/6 (83%) | 5/6 (83%) | 0.511 | 0.000 |
| titled_hybrid | 3/6 (50%) | 2/2 (100%) | 5/6 (83%) | 5/6 (83%) | 0.492 | 0.000 |

- vector: mean top-5 overlap (Jaccard) bare vs titled 1.00; same top-1 chunk 4/8
- hybrid: mean top-5 overlap (Jaccard) bare vs titled 1.00; same top-1 chunk 4/8
- vector top-similarity shift titled minus bare: median -0.018, min -0.038, max +0.000

No retrieval-gate decision changed.

## All assistants pooled

| Condition | False declines | Correct declines | Top-1 right doc | Right doc in top 5 | Median top sim, answerable | Median top sim, out of scope |
|---|---|---|---|---|---|---|
| bare_vector | 8/44 (18%) | 13/14 (93%) | 30/44 (68%) | 42/44 (95%) | 0.576 | 0.000 |
| titled_vector | 7/44 (16%) | 13/14 (93%) | 37/44 (84%) | 42/44 (95%) | 0.582 | 0.000 |
| bare_hybrid | 8/44 (18%) | 13/14 (93%) | 31/44 (70%) | 41/44 (93%) | 0.576 | 0.000 |
| titled_hybrid | 7/44 (16%) | 13/14 (93%) | 38/44 (86%) | 43/44 (98%) | 0.582 | 0.000 |

- vector: mean top-5 overlap 0.51; same top-1 chunk 25/58
- hybrid: mean top-5 overlap 0.53; same top-1 chunk 25/58
- vector top-similarity shift titled minus bare: median +0.000

