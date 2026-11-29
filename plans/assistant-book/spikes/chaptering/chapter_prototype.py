"""
P0 chaptering prototype. NOT production code: it lives under plans/ and only exercises the
idea so P2 can be designed from evidence.

Pipeline per document:
  1. mask   every passage with ally-be's personal-data patterns (pii-scan.ts: EMAIL,
            PHONE 10-13 digits, AADHAAR, PAN, PASSPORT), masking ALL matches (decision D5:
            no organisation-contact exemptions before a model sees text).
  2. detect language from the script of the text (Devanagari share), before the model.
  3. one model call (fast tier, gpt-4o-mini, temperature 0, JSON) with the masked passages
            and the existing chapter map as context; it returns chapters with a title, a
            one-sentence description and the passage numbers in each.
  4. check  coverage, language of titles, one-sentence descriptions, and that no masked
            pattern or planted value reaches the prompt or the output.

Runs:
  A  every document alone, empty map
  B  A repeated, same input (run-to-run stability)
  C  the documents added one by one to ONE growing book (map passed as context), then the
     first two documents re-chaptered against the full map (stability as the book grows)

Input: /tmp/book_spike_chapter_inputs.json (prepare_inputs.py). Output: JSON on stdout
after a ===JSON=== marker. Prompts are kept in memory only, for the masking assertions.
"""

import asyncio
import json
import os
import re

import openai

MODEL = "gpt-4o-mini"
MAX_PASSAGE_CHARS = 500

EMAIL = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
PHONE = re.compile(r"(?:\+?\d[\d\s().-]{8,}\d)")
AADHAAR = re.compile(r"\b[2-9]\d{3}[\s-]?\d{4}[\s-]?\d{4}\b")
PAN = re.compile(r"\b[A-Z]{5}\d{4}[A-Z]\b")
PASSPORT = re.compile(r"\b[A-Z][0-9]{7}\b")
DEVANAGARI = re.compile(r"[ऀ-ॿ]")
LATIN = re.compile(r"[A-Za-z]")

SYSTEM = """You organise one document's passages into chapters for an assistant's knowledge book.
Return JSON: {"language": "<BCP-47 code of the document>", "chapters": [{"title": "...", "description": "...", "passages": [numbers]}]}.
Rules:
- Every passage number appears in exactly one chapter.
- 1 to 8 chapters for this document; a chapter normally holds 2 to 15 passages. Group by topic, not by position alone.
- If an EXISTING CHAPTER fits a group, reuse its title exactly, character for character. Only create a new title when none fits.
- Titles: 2 to 6 words, plain, in the document's own language and script (Hindi documents get Hindi titles in Devanagari).
- Description: exactly one sentence of at most 25 words, in the document's language, saying what the chapter covers.
- Never put a person's name, a phone number, an email, an ID number or a placeholder such as [PHONE] in a title or description.
- Website navigation, footers and boilerplate go in the chapter they sit closest to; do not make a chapter of them unless the document is mostly that."""


def mask(text):
    counts = {}

    def sub(pattern, label, t, check=None):
        def repl(m):
            if check and not check(m.group(0)):
                return m.group(0)
            counts[label] = counts.get(label, 0) + 1
            return f"[{label}]"
        return pattern.sub(repl, t)

    t = sub(EMAIL, "EMAIL", text)
    t = sub(AADHAAR, "ID", t)
    t = sub(PAN, "ID", t)
    t = sub(PASSPORT, "ID", t)
    t = sub(PHONE, "PHONE", t, check=lambda v: 10 <= len(re.sub(r"\D", "", v)) <= 13)
    return t, counts


def residual_pii(text):
    hits = EMAIL.findall(text) + AADHAAR.findall(text) + PAN.findall(text) + PASSPORT.findall(text)
    hits += [p for p in PHONE.findall(text) if 10 <= len(re.sub(r"\D", "", p)) <= 13]
    return hits


def script_language(text):
    dev, lat = len(DEVANAGARI.findall(text)), len(LATIN.findall(text))
    if dev + lat == 0:
        return "und"
    return "hi" if dev / (dev + lat) > 0.3 else "en"


def is_one_sentence(s):
    body = s.strip().rstrip(".।!?").strip()
    return len(re.findall(r"[.।!?](\s|$)", body)) == 0


async def chapter(oa, doc, existing):
    masked, counts = [], {}
    for c in doc["chunks"]:
        m, k = mask(c)
        masked.append(m[:MAX_PASSAGE_CHARS])
        for key, v in k.items():
            counts[key] = counts.get(key, 0) + v
    lang = script_language(" ".join(doc["chunks"]))
    existing_txt = "\n".join(f"- {c['title']}: {c['description']}" for c in existing) or "(none yet)"
    passages = "\n".join(f"[{i}] {p}" for i, p in enumerate(masked))
    user = f"EXISTING CHAPTERS IN THIS BOOK:\n{existing_txt}\n\nDOCUMENT PASSAGES:\n{passages}"
    prompt = SYSTEM + "\n" + user
    r = await oa.chat.completions.create(
        model=MODEL, temperature=0, response_format={"type": "json_object"},
        messages=[{"role": "system", "content": SYSTEM}, {"role": "user", "content": user}])
    out = json.loads(r.choices[0].message.content)
    chapters = out.get("chapters", [])
    assigned = [p for ch in chapters for p in ch.get("passages", [])]
    n = len(doc["chunks"])
    planted = doc.get("planted", [])
    out_text = " ".join(f"{c.get('title', '')} {c.get('description', '')}" for c in chapters)
    return {
        "key": doc["key"],
        "n_passages": n,
        "script_language": lang,
        "model_language": out.get("language"),
        "chapters": [{"title": c.get("title", ""), "description": c.get("description", ""),
                      "passages": c.get("passages", [])} for c in chapters],
        "coverage_ok": sorted(assigned) == list(range(n)),
        "missing": sorted(set(range(n)) - set(assigned)),
        "duplicated": sorted({p for p in assigned if assigned.count(p) > 1}),
        "mask_counts": counts,
        "prompt_residual_pii": residual_pii(prompt),
        "planted_in_prompt": [v for v in planted if v in prompt],
        "output_residual_pii": residual_pii(out_text),
        "planted_in_output": [v for v in planted if v.lower() in out_text.lower()],
        "placeholder_in_output": bool(re.search(r"\[(EMAIL|PHONE|ID)\]", out_text)),
        "title_script_ok": all(script_language(c.get("title", "")) in (lang, "und") for c in chapters),
        "desc_script_ok": all(script_language(c.get("description", "")) in (lang, "und") for c in chapters),
        "desc_one_sentence": [is_one_sentence(c.get("description", "")) for c in chapters],
        "usage": {"in": r.usage.prompt_tokens, "out": r.usage.completion_tokens},
    }


async def main():
    docs = json.load(open("/tmp/book_spike_chapter_inputs.json"))["documents"]
    oa = openai.AsyncOpenAI(api_key=os.environ["OPENAI__API_KEY"])
    run_a = await asyncio.gather(*(chapter(oa, d, []) for d in docs))
    run_b = await asyncio.gather(*(chapter(oa, d, []) for d in docs))
    book, run_c = [], []
    for d in docs:
        res = await chapter(oa, d, book)
        run_c.append(res)
        for ch in res["chapters"]:
            if ch["title"] not in {b["title"] for b in book}:
                book.append({"title": ch["title"], "description": ch["description"]})
    reruns = [await chapter(oa, docs[i], book) for i in (0, 1)]
    print("===JSON===")
    print(json.dumps({"A": run_a, "B": run_b, "C": run_c, "C_rerun": reruns, "book": book}, ensure_ascii=False))


asyncio.run(main())
