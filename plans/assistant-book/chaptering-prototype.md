# Chaptering prototype: 10 documents

**In one line:** one model call per document produces chapter titles and descriptions that are
readable, in the right language and stable. **The model cannot be trusted to place every chunk.**
In the first run it dropped 64 of 218 passages and put 8 in two chapters. P2 must use the model
to *name* chapters and code to *assign and validate*.

- Scripts (prototype only; nothing goes into ally-be or ally-ai):
  [`spikes/chaptering/prepare_inputs.py`](spikes/chaptering/prepare_inputs.py) builds the set,
  [`chapter_prototype.py`](spikes/chaptering/chapter_prototype.py) runs it inside the local
  ally-ai container, and [`score_chapters.py`](spikes/chaptering/score_chapters.py) scores it.
- Results with every title and description: [`spikes/chaptering/results.md`](spikes/chaptering/results.md).

## The set

| Key | What | Passages |
|---|---|---|
| en-about, en-stress, en-donate, en-rural | English web pages from the local Live Love Laugh assistant | 66, 51, 8, 24 |
| hi-stress, hi-helpline, hi-foundation | Hindi web pages from the same site | 7, 20, 24 |
| pdf-headed-clinic | `fixtures/checkups/sunrise-mind-clinic.pdf` (fictional), with headings | 11 |
| pdf-noheadings-flood | `evals/tf1/pdfs/5-jalraksha-flood-relief.pdf` (fictional) with its 6 heading lines removed, re-rendered as a plain PDF and re-extracted ([`fixtures/jalraksha-no-headings.pdf`](spikes/chaptering/fixtures/jalraksha-no-headings.pdf)) | 3 |
| pdf-planted-pii | `evals/tf1/pdfs/4-akshar-...handbook.pdf` (fictional) plus a planted paragraph of invented private data: a parent's name, phone, email, Aadhaar-format and PAN-format numbers, and a volunteer's first name | 4 |

Every web page in the local database has `language` unset, as the plan expected.

**Pipeline:**

1. Mask every passage with ally-be's own `pii-scan.ts` patterns (email; phone of 10 to 13
   digits; Aadhaar, PAN and passport formats). Every match is masked, with no organisation
   exemption, per D5.
2. Detect the language from the script.
3. Make one `gpt-4o-mini` call (fast tier, per D7) at temperature 0 with JSON output. The input
   is the masked passages, cut to 500 characters each, and the existing chapter map. The output
   is chapters, each with a title, a one-sentence description and passage numbers.

**Runs:**

- **A:** each document alone.
- **B:** A repeated with identical input.
- **C:** all 10 added one by one to one growing book, then the first two re-chaptered against
  the full book.

There were 32 calls in all, averaging 1,952 input and 289 output tokens per document.

## Findings

| Check | Result |
|---|---|
| **Language detection** | Script detection and the model agreed on 10 of 10 (7 en, 3 hi) |
| **Titles in the document's language** | 10 of 10 documents. Hindi documents got Devanagari titles, such as "तनाव के लक्षण" and "तनाव प्रबंधन के उपाय" |
| **One-sentence descriptions** | 54 of 54 in run A. English ones are formulaic ("This chapter covers…"), so the prompt needs the story's form, "What this covers: …" |
| **Masking before the model** | 0 pattern matches left in any of the 32 prompts. 77 values were masked in run A, including 35 phone numbers and 24 emails on the Hindi helpline page |
| **Personal data in titles or descriptions** | 0 pattern matches, and 0 planted values, in any output across 32 calls |
| **Names are NOT masked** | The planted "Sunita Verma" and "Rakesh" reached the model. The regex patterns do not cover names. The model kept them out of titles this time, which is behaviour, not a guarantee |
| **Run-to-run stability (A vs B, same input, temperature 0)** | Title overlap (Jaccard) was 1.00 on 6 documents and 0.60 to 0.86 on 4. Grouping agreement (Rand index) was 0.86 to 1.00 |
| **Stability as the book grows (C)** | Re-chaptering the first two documents after all ten were in kept 7 of 7 and 8 of 8 titles. 32 titles were reused verbatim from earlier documents when the existing map was in the prompt |
| **Coverage** | **Fails.** Run A: 7 of 10 documents had passages missing (64 of 218) or in two chapters (8). Run B was similar (68 missing, 9 duplicated). Run C: 34 missing, 15 duplicated. It was worst on long pages: en-about missed 28 of 66 |
| **PDF with no headings** | 2 sensible chapters ("Relief Efforts in Darbhanga", "Donations and Support") from 3 passages |
| **PDF with headings** | 9 chapters from 11 passages, copying the PDF's headings one to one. That is too fine: many one-passage chapters |
| **Website boilerplate** | Footer and navigation text became chapters ("Join our mailing list", "Already have an account? Sign In", "Be a part of the change Donate"). With the map in context, "Join our mailing list" was reused across documents and became a shared junk chapter |

## What P2's chaptering service must do

The evidence for each point is above.

1. **Name with the model, assign in code.**
   - Ask the model for the chapter list: title, description and the passages it is sure of.
   - Then assign every passage in code: a passage the model left out goes to the chapter whose
     title-plus-description embedding is nearest (the vectors are being computed anyway), and a
     duplicate keeps its first chapter.
   - Reject and retry when more than 10% of passages are unplaced.
   - A chunk must never be left without a chapter.
2. **Merge small chapters in code:** below 3 passages, or more than one chapter per 3 passages
   on short documents, merge into the nearest neighbour. The model's "2 to 15 passages" rule was
   ignored.
3. **Strip boilerplate before chaptering.** Remove passages repeated on most pages of the same
   site (footer, navigation, sign-in). They are detectable by `text_hash` frequency across the
   assistant's documents. They should also not be embedded as answers.
4. **Pass the existing map. Do not let the model invent a title when an existing one fits.**
   Reuse worked (32 reuses, and 15 of 15 titles kept on re-run). The guard that is still needed
   is to never reuse a title across documents for boilerplate (point 3).
5. **Detect language in code first** and pass it to the model. Script detection was right 10 of
   10. Store it on `kb_chapters.language`, and on `kb_documents.language` when it is null.
6. **Masking:** regex masking held completely for the kinds it covers. For names:
   - run the existing names scan (`knowledge-personal-data-scan`) before chaptering on
     uploaded and crawled text, as D5 intends;
   - add a post-check that rejects a title containing any value the scans found;
   - hand-typed text needs the same scan (K11), because today it is never scanned.
7. **Cost:** about 2.2k tokens per document on the fast tier. Long documents (66 passages) need
   batching anyway, because the coverage failure grows with length.

## Not proven

- Behaviour on documents over 70 passages. Batching was not built.
- Mixed-language documents. None of the 10 mixed scripts heavily, and the 0.3 Devanagari
  threshold is untested on Hinglish.
- Masking of names. It was not attempted. The model's restraint in this run is not evidence that
  it will hold.
- Title quality as judged by an author. These are a developer's reads of the results, not user
  research.
