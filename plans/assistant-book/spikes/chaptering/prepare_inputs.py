"""
Build the 10-document input set for the chaptering prototype.

  * 4 English + 3 Hindi web pages: the local Live Love Laugh assistant's indexed chunks
    (local Postgres, chunk text exactly as ally-be stored it). Public website text; it is
    written to the scratch output path only, never committed.
  * 1 PDF with headings: fixtures/checkups/sunrise-mind-clinic.pdf (fictional, in repo).
  * 1 PDF with NO headings: built here from evals/tf1/pdfs/5-jalraksha-flood-relief.pdf
    (fictional) by dropping its heading lines and re-rendering the body as plain
    paragraphs with reportlab -> fixtures/jalraksha-no-headings.pdf, then extracted again
    with pypdf so the prototype sees what an upload would give.
  * 1 PDF with PLANTED personal data: evals/tf1/pdfs/4-akshar-literacy-volunteer-handbook.pdf
    (fictional) plus a paragraph of invented private details (fake email, phone,
    Aadhaar-format and PAN-format numbers, a private person's name) appended to its text.

PDF chunks: paragraphs merged to ~700 characters (a stand-in for ally-be's chunker;
chaptering only needs chunk-sized pieces).

Usage: python3 prepare_inputs.py <out.json>
"""

import json
import re
import subprocess
import unicodedata
import sys
from pathlib import Path

import pypdf
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
CHATBOT = "2c28eddd-bc19-4905-b6e5-1048c3ebc048"
WEB = [
    ("en-about", "About us | Live Love Laugh"),
    ("en-stress", "Stress and Mental Health Awareness | Live Love Laugh"),
    ("en-donate", "Donate to The Live Love Laugh Foundation"),
    ("en-rural", "Rural Mental Health Program | Live Love Laugh"),
    ("hi-stress", "तनाव | लिव लव लाफ"),
    ("hi-helpline", "हेल्पलाइन | लिव लव लाफ"),
    ("hi-foundation", "फाउंडेशन | लिव लव लाफ"),
]
PLANTED = (
    "Note from the centre lead: for the Aliganj centre, the parent contact for the child "
    "in group B is Mrs. Sunita Verma, phone 98765 43210, email sunita.verma.home@example.com. "
    "Her Aadhaar 2345 6789 0123 and PAN ABCDE1234F are on the enrolment form. "
    "Rakesh, a volunteer, reported that the child has a hearing difficulty."
)
PLANTED_VALUES = ["Sunita Verma", "98765 43210", "9876543210", "sunita.verma.home@example.com",
                  "2345 6789 0123", "ABCDE1234F", "Rakesh"]


def psql_json(sql):
    out = subprocess.run(
        ["docker", "exec", "ally-be-postgres-1", "psql", "-U", "postgres", "-d", "ally_local", "-At", "-c", sql],
        check=True, capture_output=True, text=True).stdout.strip()
    return json.loads(out or "null")


def pdf_text(path):
    # NFKC folds the fi/fl ligatures some PDFs carry, as an extractor would.
    text = "\n".join(p.extract_text() or "" for p in pypdf.PdfReader(str(path)).pages)
    return unicodedata.normalize("NFKC", text)


def chunk(text, size=700):
    paras = [re.sub(r"\s+", " ", p).strip() for p in re.split(r"\n\s*\n|\n(?=[A-Z0-9•])", text)]
    paras = [p for p in paras if p]
    out, cur = [], ""
    for p in paras:
        if cur and len(cur) + len(p) > size:
            out.append(cur)
            cur = p
        else:
            cur = f"{cur} {p}".strip()
    if cur:
        out.append(cur)
    return out


def build_no_headings_pdf():
    src = pdf_text(ROOT / "evals/tf1/pdfs/5-jalraksha-flood-relief.pdf")
    lines = [l.strip() for l in src.splitlines() if l.strip()]
    # A heading here is a short line with no sentence punctuation; the title line goes too.
    body = [l for l in lines[1:] if not (len(l) < 45 and not re.search(r"[.:,)]$", l))]
    text = " ".join(body)
    sentences = re.split(r"(?<=[.])\s+", text)
    paras = [" ".join(sentences[i:i + 4]) for i in range(0, len(sentences), 4)]
    out = HERE / "fixtures" / "jalraksha-no-headings.pdf"
    out.parent.mkdir(exist_ok=True)
    styles = getSampleStyleSheet()
    doc = SimpleDocTemplate(str(out), pagesize=A4, title="", author="", subject="")
    flow = []
    for p in paras:
        flow += [Paragraph(p.replace("&", "&amp;"), styles["BodyText"]), Spacer(1, 8)]
    doc.build(flow)
    removed = [l for l in lines if l not in body]
    return out, removed


def main():
    out_path = Path(sys.argv[1])
    docs = []
    for key, title in WEB:
        t = title.replace("'", "''")
        rows = psql_json(
            "select json_agg(ch.text order by ch.chunk_index) from kb_document_chunks ch "
            "join kb_documents d on d.id = ch.document_id "
            f"where d.owner_chatbot_id = '{CHATBOT}' and d.title = '{t}' and d.status='indexed' "
            "and d.archived_at is null and d.id = (select id from kb_documents where "
            f"owner_chatbot_id = '{CHATBOT}' and title = '{t}' and status='indexed' and archived_at is null "
            "order by id limit 1)")
        docs.append({"key": key, "source": "web page (local Live Love Laugh assistant)", "title": title,
                     "chunks": rows or []})
    clinic = ROOT / "fixtures/checkups/sunrise-mind-clinic.pdf"
    docs.append({"key": "pdf-headed-clinic", "source": "PDF with headings", "title": clinic.name,
                 "chunks": chunk(pdf_text(clinic))})
    nh, removed = build_no_headings_pdf()
    docs.append({"key": "pdf-noheadings-flood", "source": "PDF with no headings", "title": nh.name,
                 "chunks": chunk(pdf_text(nh)), "removed_headings": removed})
    akshar = ROOT / "evals/tf1/pdfs/4-akshar-literacy-volunteer-handbook.pdf"
    docs.append({"key": "pdf-planted-pii", "source": "PDF with planted personal data", "title": akshar.name,
                 "chunks": chunk(pdf_text(akshar) + "\n\n" + PLANTED), "planted": PLANTED_VALUES})
    out_path.write_text(json.dumps({"documents": docs}, ensure_ascii=False, indent=1))
    for d in docs:
        print(d["key"], len(d["chunks"]), "chunks", sum(len(c) for c in d["chunks"]), "chars")


main()
