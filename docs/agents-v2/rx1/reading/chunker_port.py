"""Faithful-enough Python port of ally-be/src/knowledge-base/util/chunker.ts and
extractor/index.ts extractPastedText (rx1 worktree @ 3202995e8), for counting pieces."""
import re
import tiktoken

ENC = tiktoken.get_encoding("cl100k_base")
TARGET, MAXT, OVERLAP = 400, 520, 60
MIN_FACT = 8


def ntok(s):
    return len(ENC.encode(s))


def split_with_offsets(body, sep):
    out, cur = [], 0
    for m in re.finditer(sep, body):
        if m.start() > cur:
            out.append((body[cur:m.start()], cur, m.start()))
        cur = m.end()
    if cur < len(body):
        out.append((body[cur:], cur, len(body)))
    return out


def pasted_sections(text, headings_in_sections=True):
    t = text.strip()
    secs, off = [], 0
    for line in t.split("\n"):
        c = line.strip()
        is_h = (0 < len(c) <= 80 and not re.search(r"[.!?;:]$", c)
                and re.match(r"^[A-Z0-9]", c) and len(c.split()) <= 10)
        if is_h:
            if secs:
                secs[-1]["end"] = off
            secs.append({"path": c, "start": off if headings_in_sections else off + len(line), "end": len(t)})
        off += len(line) + 1
    return t, secs


def section_spans(text, sections):
    s = sorted([x for x in sections if x["end"] > x["start"]], key=lambda x: x["start"])
    if not s:
        return [{"path": None, "start": 0, "end": len(text)}]
    spans = []
    if s[0]["start"] > 0:
        spans.append({"path": None, "start": 0, "end": s[0]["start"]})
    for i, x in enumerate(s):
        end = s[i + 1]["start"] if i + 1 < len(s) else len(text)
        if end > x["start"]:
            spans.append({"path": x["path"], "start": x["start"], "end": end})
    return spans


def heading_of(p):
    return (p or "").split(" > ")[-1].strip()


def is_heading_only(text, span):
    lines = [l.strip() for l in text[span["start"]:span["end"]].split("\n") if l.strip()]
    if not lines:
        return True
    h = heading_of(span["path"])
    if h and all(l == h for l in lines):
        return True
    return (len(lines) == 1 and len(lines[0]) <= 80 and not re.search(r"[.!?;:]$", lines[0])
            and len(lines[0].split()) <= 10 and (span["path"] is None or h == lines[0]))


def join_heading_only(text, spans):
    out, pending = [], None
    for sp in spans:
        if is_heading_only(text, sp):
            pending = ({"path": sp["path"] or pending["path"], "start": pending["start"], "end": sp["end"]}
                       if pending else dict(sp))
            continue
        out.append({"path": sp["path"] or pending["path"], "start": pending["start"], "end": sp["end"]} if pending else sp)
        pending = None
    if pending:
        last = out.pop() if out else None
        out.append({**last, "end": pending["end"]} if last else pending)
    return out


ENDS = re.compile(r"[.!?;)\]\"'”’]\s*$")


def fact_spans(body, offset, every_line):
    facts = []
    for ptxt, ps, pe in split_with_offsets(body, r"\n{2,}"):
        open_, last = None, ps
        for ltxt, ls, le in split_with_offsets(ptxt, r"\n"):
            if not ltxt.strip():
                continue
            st = ps + ls
            last = ps + le
            if open_ is None:
                open_ = st
            if every_line or ENDS.search(ltxt):
                facts.append((open_ + offset, last + offset, ntok(body[open_:last])))
                open_ = None
        if open_ is not None:
            facts.append((open_ + offset, last + offset, ntok(body[open_:last])))
    out, ts, te = [], None, 0
    for s, e, t in facts:
        if t < MIN_FACT:
            ts = s if ts is None else ts
            te = e
            continue
        out.append((ts if ts is not None else s, e))
        ts = None
    if ts is not None:
        b = out.pop() if out else None
        out.append((b[0] if b else ts, te))
    return out


def split_pieces(body, offset):
    pieces = []
    for ptxt, ps, pe in split_with_offsets(body, r"\n{2,}"):
        t = ntok(ptxt)
        if t <= MAXT:
            pieces.append((ps + offset, pe + offset, t))
            continue
        for stxt, ss, se in split_with_offsets(ptxt, r"(?<=[.!?])\s+"):
            pieces.append((ps + ss + offset, ps + se + offset, ntok(stxt)))
    return [p for p in pieces if p[1] > p[0]]


def pack(pieces):
    chunks, cur, tok = [], [], 0
    for p in pieces:
        if cur and tok + p[2] > TARGET:
            chunks.append((cur[0][0], cur[-1][1]))
            tail, tt = [], 0
            for q in reversed(cur):
                if tail and tt + q[2] > OVERLAP:
                    break
                tail.insert(0, q)
                tt += q[2]
                if tt >= OVERLAP:
                    break
            cur = tail[1:] if len(tail) == len(cur) else tail
            tok = sum(q[2] for q in cur)
        cur.append(p)
        tok += p[2]
    if cur:
        chunks.append((cur[0][0], cur[-1][1]))
    return chunks


def chunk_document(text, sections, headings_with_passage=True, line_per_fact=False):
    if not text.strip():
        return []
    spans = section_spans(text, sections)
    if headings_with_passage:
        spans = join_heading_only(text, spans)
    by_fact = line_per_fact or ntok(text) <= TARGET
    out = []
    for sp in spans:
        body = text[sp["start"]:sp["end"]]
        if not body.strip():
            continue
        if by_fact:
            cut = []
            for s, e in fact_spans(body, sp["start"], line_per_fact):
                cut.append((s, e))
        else:
            cut = pack(split_pieces(body, sp["start"]))
        for s, e in cut:
            t = text[s:e].strip()
            if t:
                out.append({"text": t, "section": sp["path"], "tokens": ntok(t)})
    return out


def pdfjs_like(pdfminer_text):
    """pdfjs joinTextItems keeps single line breaks (hasEOL) and does not emit blank lines
    between paragraphs (inferred, see report); a one-page PDF is one block."""
    t = re.sub(r"\n\s*\n+", "\n", pdfminer_text.replace("\x0c", "")).strip()
    return re.sub(r"[ \t]+", " ", t)
