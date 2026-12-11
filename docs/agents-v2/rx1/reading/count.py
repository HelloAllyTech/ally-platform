import sys; sys.path.insert(0, '.')
from chunker_port import *
import os
for f in sorted(os.listdir('exp')):
    raw = open('exp/'+f).read()
    pj = pdfjs_like(raw)
    as_pdf = chunk_document(pj, [], True)
    with_blank = chunk_document(re.sub(r"\n{3,}", "\n\n", raw.replace("\x0c","")).strip(), [], True)
    t, secs = pasted_sections(raw.replace("\x0c",""), True)
    as_paste = chunk_document(t, secs, True)
    print(f"{f:40s} tokens={ntok(pj):4d} pdf(no blank lines)={len(as_pdf)} pdf(if blank lines kept)={len(with_blank)} pasted={len(as_paste)} sections={[c['section'] for c in as_paste][:8]}")
