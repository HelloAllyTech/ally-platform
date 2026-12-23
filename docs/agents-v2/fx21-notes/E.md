# FX21 cause E: knowledge from PDFs (TA-15, TA-22)

Checked against the tester's own brochure (`~/Desktop/ally/test-af1/aadhar-brochure.pdf`, read only,
3 pages, made by headless Chrome / Skia) through the real pdfjs, before and after. Tests use invented
text only.

## TA-15 · Marathi PDF reading

### 1. Devanagari conjuncts and vowel signs lost

**What was wrong**
- Chrome (Skia) draws a shaped cluster ("ज्ये", the "ि" sign drawn before its consonant in "रि") as
  glyphs that have no Unicode of their own. pdfjs reads them through the font's ToUnicode map, gets
  nothing and returns NUL, which `plainPdfText` drops. So "ज्येष्ठ नागरिक" became "ेष्ठ नागरक".
- The PDF does carry the right text: each such cluster is wrapped in
  `/Span <</ActualText <FEFF…>>> BDC … EMC`. pdfjs v6 reports where the spans begin and end
  (`includeMarkedContent`) but never their ActualText.
- No better extractor is installed (only `pdfjs-dist`; no pypdf / PyMuPDF / pdftotext in either app).
  NFC normalisation can't bring back glyphs that were never mapped.

**Fix** (`ally-be/src/knowledge-base/extractor/pdf-actual-text.ts`, new)
- `getTextContent({ includeMarkedContent: true })`. When a page has `Span` marked content, the page's
  content stream is read from the file (a small object reader: plain `N G obj` objects, Flate or
  unfiltered streams, `/Contents` as a ref or an array) and a small tokenizer lists its BMC/BDC
  operators in order with each span's ActualText (UTF-16BE, UTF-8 or plain).
- The spans are matched to pdfjs's by position, only when both sequences have the same length and
  tags; each span's glyph items become one item with the ActualText, at the first glyph's position
  and as wide as the glyphs. Whitespace items pdfjs puts at a span's edge stay separate (merged in,
  one stretched across a table's column gap and moved a cell).
- Anything it can't follow (page dict in an object stream, other filters, form XObjects pdfjs walks
  into, a mismatch) returns null and the page keeps pdfjs's text exactly as before.
- Result on the brochure: "एमटी आधार ज्येष्ठ नागरिक सेवा, पुणे", "आणि", "शिबिर", "रविवार, १० जानेवारी",
  "किंवा" all whole.

### 2. Headings and tables lost around Devanagari

**What was wrong** (found while checking 1; this is also why the camp dates landed under
"Area offices")
- pdfjs gives some conjunct glyphs no width ("ल्क" in "शुल्क", width 0) and measures others short
  ("प्र"). The layout then saw a column gap inside "शुल्क तक्ता", so the heading line had two "cells"
  and wasn't a heading; headings 3, 5 and 6 of the brochure were missed.
- The fee table's third header cell wraps ("BPL / card holders"): the table ended at the wrapped
  line, and a data row was later read as a header ("Day centre (one day): Day centre (monthly);
  ₹150: ₹2,800").

**Fix** (`pdf-layout.ts`)
- After a run with no width, the next run within 2 font sizes is the same cell; after a run ending
  in Devanagari, within 1.5 font sizes (Latin keeps the 6 pt rule).
- A 3+ column header whose cell wraps onto the next line (close as a line, fewer cells, all under
  its columns) is joined into one header, tried only when the one-line header finds no table.
- Result: all 7 headings found; fee table rows read as "सेवा / Service: … Nurse home visit (health
  check); शुल्क / Fee: ₹350 प्रति भेट / per visit; … BPL card holders: ₹100", offices table likewise.

### 3. Marathi + English brochure tagged `hi`

**What was wrong**: `book/script-language.ts` `detectLanguage` mapped all Devanagari to `hi`
("told apart by the model, not here"), and the chaptering summary writes that onto the document.

**Fix**: when Devanagari wins, `devanagariLanguage` counts Marathi-only small words (आहे, आणि, नाही,
मध्ये, साठी, किंवा, …) against Hindi-only ones (है, और, नहीं, में, के, को, …), the same idea as
`reply-language.ts` MARATHI_WORDS; `mr` when Marathi's outnumber Hindi's, `hi` otherwise (as
before). Words both use (या, का, की, होते) count for neither. A mixed document gets its main
language by the existing 30%-of-letters rule (the code stores one tag; there is no mixed tag). The
brochure now reads `mr`. `fallbackTitle` already had `mr`.

### 4. One 23-passage chapter

**Looked at, not changed.** Chaptering (`kb-chaptering.service.ts`, `chapter-assign.ts`) is by
design model-named, not heading-based: the model names chapters, code merges any under 3 passages
and allows at most one new chapter per 3 passages of a document, and an existing chapter is reused
when the model picks it (stable book map). So a short brochure merges into few chapters, and a
reused "आमच्या सेवा" collects passages from several sources ("mixed"). The broken text made it
worse: the model saw "आमा सेवा" and lost headings. With 1–3 fixed, the brochure now has 7 heading
sections and table rows as their own passages, so the model has real titles to work from. Splitting
on headings in code would change the book design; see open questions.

### 5. "Still reading: 0 of 9 pages" for a 3-page PDF

**What was wrong**: `AssistantCopilotFirstWinService.progress` counts passages
(`kb_document_chunks`), and the card said "pages".

**Fix**: the label says passages (the product's word for them elsewhere in the admin). The count is
unchanged (it is what "ready" means: passages indexed).

## TA-22 · "When is the next health camp?" not dated

**What was wrong** (most likely cause, in the extraction)
- The camp dates are a two-column table ("शिबिर / Camp | तारीख / Date"). Only tables of 3+ columns
  were read as tables, so each row came out as a loose line ("January camp Sunday 10 January 2027")
  without its column names, and because heading 6 was lost (TA-15 item 2) those lines were filed
  under "४. Area offices". A search for the next health camp found the rule paragraph, not the dates.

**Fix** (`pdf-layout.ts` `twoColumnHeader`)
- A two-cell line heads a table when both cells are short labels (≤ 40 characters, no digits),
  every run has a font, and the line below uses none of the header's fonts (a table header is set
  in its own, bold font; a label/value list repeats the same fonts on every line, so it is left
  alone). It needs two full rows below. Items without fonts (older producers, old test fakes) are
  read as before.
- Result on the brochure: "शिबिर / Camp: जानेवारी शिबिर / January camp; तारीख / Date: रविवार, १०
  जानेवारी २०२७ / Sunday 10 January 2027", each row its own passage under "६. मोफत मासिक आरोग्य शिबिर
  / Free monthly health camp".
- Learned facts: the tester found them good (31, fee table included); they are written from the
  extracted text, so they get the same better text. Not changed.

## Files changed

- `ally-be/src/knowledge-base/extractor/pdf-actual-text.ts` (new)
- `ally-be/src/knowledge-base/extractor/pdf.extractor.ts`
- `ally-be/src/knowledge-base/extractor/pdf-layout.ts`
- `ally-be/src/knowledge-base/extractor/test/fixture.ts` (`buildPdfFromStreams`; `buildPdf` uses it)
- `ally-be/src/knowledge-base/extractor/test/pdf-actual-text.spec.ts` (new)
- `ally-be/src/knowledge-base/extractor/test/pdf-layout-fx21.spec.ts` (new)
- `ally-be/src/knowledge-base/book/script-language.ts`
- `ally-be/src/knowledge-base/book/test/book-text.spec.ts`
- `ally-be/scripts/verify-pdf-extractor.ts` (one ActualText check through real pdfjs)
- `ally-web/apps/ally-admin-dashboard/src/components/assistant-interview/copy.ts`
- `ally-web/apps/ally-admin-dashboard/src/components/assistant-interview/__tests__/FirstWinCard.test.tsx`
- `docs/agents-v2/fx21-notes/E.md` (this file)

## Tests

- New: `pdf-actual-text.spec.ts` (8: tokenizer incl. "BDC" inside strings, BMC/named props, string
  decoding, span replacement with positions, edge whitespace kept apart, mismatch → null, page
  content found compressed and not, `extractPdf` end to end and its fallback);
  `pdf-layout-fx21.spec.ts` (6: two-column table row by row with cuts under the heading, date kept
  with its row and heading through `chunkDocument`, label/value list not a table, no fonts = as
  before, zero-width conjunct heading whole, wrapped header + short Devanagari cell);
  `book-text.spec.ts` +1 (Marathi, Hindi, mixed Marathi+English, neither → `hi`);
  `FirstWinCard.test.tsx` +1 (passages, not pages).
- Run: `npx jest src/knowledge-base/extractor src/knowledge-base/book src/knowledge-base/util`
  (all pass; the `.pg.spec` suites skip without a database, as before);
  `npm run verify:pdf-extractor` (real pdfjs, all ok incl. the new ActualText check);
  vitest `FirstWinCard.test.tsx` 5/5; prettier and eslint clean on all changed files (ally-be and
  ally-web). tsc: a narrow `tsc --noEmit` over every changed ally-be file and everything it imports
  passes. The full `tsc -p tsconfig.json` was started but stopped unfinished: the machine was
  running about 10 other tsc jobs from parallel agents, with load above 50. It needs one full run
  before merge. ally-web tsc wasn't run; the only change there is a string.
- Manual: the tester's brochure through the real extractor, before/after (above).

## Texts

| id | where | English | Hindi/Hinglish |
|----|-------|---------|----------------|
| TEXTS-FX21 E1 | admin, Copilot first-win card (`assistant-interview/copy.ts` `firstWin.stillReading`) | "Still reading: {ready} of {total} passages. These questions use what's ready." | none (English-only copy) |

## For the next fix pass

- **Bot has no "today" for knowledge answers.** `agent/system.txt` gets `{today}` only through the
  lists section (bots with list tools). A knowledge-only bot asked "when is the NEXT camp?" can't
  tell which date is next. Adding `today` to the system prompt is a prompt-variable change (code and
  deploy first, then the Skills Store text, per `ally-be/docs/adding-a-prompt.md`). Likely the
  second half of TA-22 once the dates are retrievable.
- **Spurious spaces inside Devanagari words** remain where pdfjs inserts a space after a glyph it
  measured short ("कोथरू ड", "पेन्श न", "प्र ति"). pdfjs's own spacing heuristic; telling its spaces from
  the PDF's real space glyphs needs glyph-level reading. Search mostly copes; worth a look if
  answers quote these words.
- The ActualText reader only follows plain objects (not PDF 1.5 object streams) and Flate. Chrome,
  Skia and most HTML-to-PDF tools write plain objects; Word / Acrobat files with object streams
  keep pdfjs's text as before.
- Chaptering could pass each passage's heading (`section_path`) to the model so titles follow the
  document's headings; not done (book design).

## Open questions

- Chapters: should a document with clear headings be split on them in code (overriding the
  "≤ 1 chapter per 3 passages" merge), or stay model-named as designed? (TA-15 item 4)
- No dependency was added or upgraded.
