"""
Integration re-run of the P0 retrieval baseline against chunks written by the real P2 code.

Three conditions over the same documents and the same 58 questions as baseline.py:

  * bare   - the vectors ally-ai wrote at ingest before the book (bare text), read from the
             UNTOUCHED shared local Weaviate (BARE_WEAVIATE, read only).
  * titled - P0's proxy: "<document title minus site suffix>\n\n<text>" re-embedded into a scratch
             collection (dropped at the end), exactly as baseline.py does.
  * book   - what P2 actually wrote: the documents re-read with `knowledge_book` on, so each chunk
             is embedded with its REAL chapter title from the chaptering model. Read from the
             integration Weaviate's KnowledgeChunk (BOOK_WEAVIATE), `state == "live"` only, with
             `chapter_title` in the keyword fields as P2's hybrid search has it.

Run natively with ally-ai's dependencies (weaviate-client v4, openai):
    OPENAI_API_KEY=... python book_rerun.py documents.json questions.json > book_rerun.raw.json
Ports default to the integration setup (bare 8089/50052, book 8099/50062).
"""

import asyncio
import json
import math
import os
import re
import sys

import openai
import weaviate
import weaviate.classes as wvcl
import weaviate.classes.config as wvc
from weaviate.classes.query import Filter, MetadataQuery

# Same constants and helpers as baseline.py (which runs on import, so they are repeated here).
MODEL = "text-embedding-3-small"
# FLOOR can be lowered for the P7 threshold sweep (FLOOR=0.2), so the sweep sees hits
# under today's 0.35 retrieval floor too.
FLOOR, LIMIT, ALPHA = float(os.environ.get("FLOOR", "0.35")), 8, 0.5
SUFFIX = re.compile(r"\s*\|\s*(Live Love Laugh.*|TLLLF|The Live Love Laugh Foundation|लिव लव लाफ)\s*$")


def chapter_title(doc_title):
    t = SUFFIX.sub("", (doc_title or "").replace("\u200b", "")).strip()
    return t or (doc_title or "").strip()


def cos(a, b):
    num = sum(x * y for x, y in zip(a, b))
    da = math.sqrt(sum(x * x for x in a))
    db = math.sqrt(sum(y * y for y in b))
    return num / (da * db) if da and db else 0.0


async def embed_many(oa, texts):
    out = []
    for i in range(0, len(texts), 256):
        r = await oa.embeddings.create(model=MODEL, input=texts[i: i + 256])
        out.extend(d.embedding for d in r.data)
    return out

PROXY = "BookIntProxyTitled"


def connect(http_port, grpc_port):
    return weaviate.use_async_with_custom(
        http_host="localhost", http_port=http_port, http_secure=False,
        grpc_host="localhost", grpc_port=grpc_port, grpc_secure=False)


async def search(col, mode, query, qvec, doc_ids, live_only=False, with_chapter=False):
    flt = Filter.by_property("document_id").contains_any(doc_ids)
    if live_only:
        flt = flt & Filter.by_property("state").equal("live")
    if mode == "vector":
        r = await col.query.near_vector(near_vector=qvec, limit=LIMIT, filters=flt,
                                        return_metadata=MetadataQuery(distance=True))
        hits = [(str(o.uuid), 1.0 - o.metadata.distance, o.properties) for o in r.objects]
    else:
        props = ["text", "document_title", "section_path"] + (["chapter_title"] if with_chapter else [])
        r = await col.query.hybrid(query=query, vector=qvec, alpha=ALPHA, limit=LIMIT, filters=flt,
                                   query_properties=props,
                                   fusion_type=wvcl.query.HybridFusion.RELATIVE_SCORE,
                                   include_vector=True, return_metadata=MetadataQuery(score=True))
        rows = []
        for o in r.objects:
            own = o.vector.get("default") if isinstance(o.vector, dict) else None
            rows.append((o, cos(qvec, own) if own else 0.0, float(o.metadata.score or 0.0)))
        best = max((c for _, c, _ in rows), default=0.0)
        hits = [(str(o.uuid), max(c, f * best), o.properties) for o, c, f in rows]
    hits = [h for h in hits if h[1] >= FLOOR]
    hits.sort(key=lambda h: h[1], reverse=True)
    return [{"id": h[0], "sim": round(h[1], 4), "doc": h[2]["document_title"],
             "chapter": h[2].get("chapter_title")} for h in hits]


async def main():
    docs = json.load(open(sys.argv[1]))
    qs = json.load(open(sys.argv[2]))["assistants"]
    oa = openai.AsyncOpenAI(api_key=os.environ["OPENAI_API_KEY"])
    bare_c = connect(int(os.environ.get("BARE_HTTP", 8089)), int(os.environ.get("BARE_GRPC", 50052)))
    book_c = connect(int(os.environ.get("BOOK_HTTP", 8099)), int(os.environ.get("BOOK_GRPC", 50062)))
    await bare_c.connect()
    await book_c.connect()
    try:
        bare = bare_c.collections.get("KnowledgeChunk")
        book = book_c.collections.get("KnowledgeChunk")
        if await book_c.collections.exists(PROXY):
            await book_c.collections.delete(PROXY)
        await book_c.collections.create(
            name=PROXY,
            properties=[
                wvc.Property(name="document_id", data_type=wvc.DataType.TEXT, tokenization=wvc.Tokenization.FIELD),
                wvc.Property(name="document_title", data_type=wvc.DataType.TEXT),
                wvc.Property(name="section_path", data_type=wvc.DataType.TEXT),
                wvc.Property(name="text", data_type=wvc.DataType.TEXT),
                wvc.Property(name="chapter_title", data_type=wvc.DataType.TEXT),
            ],
            vectorizer_config=wvc.Configure.Vectorizer.none(),
            vector_index_config=wvc.Configure.VectorIndex.hnsw(distance_metric=wvc.VectorDistances.COSINE),
        )
        proxy = book_c.collections.get(PROXY)
        all_ids = {d["id"] for v in docs.values() for d in v}
        objs = []
        async for o in bare.iterator(return_properties=["document_id", "document_title", "section_path", "text"]):
            if o.properties["document_id"] in all_ids:
                objs.append(o)
        titles = [chapter_title(o.properties["document_title"]) for o in objs]
        tvecs = await embed_many(oa, [f"{t}\n\n{o.properties['text']}" for t, o in zip(titles, objs)])
        batch = [wvcl.data.DataObject(uuid=o.uuid, vector=v, properties={**o.properties, "chapter_title": t})
                 for o, v, t in zip(objs, tvecs, titles)]
        for i in range(0, len(batch), 200):
            res = await proxy.data.insert_many(batch[i: i + 200])
            assert not res.has_errors, res.errors
        book_objs = []
        async for o in book.iterator(return_properties=["document_id", "state", "chapter_title"]):
            if o.properties["document_id"] in all_ids:
                book_objs.append(o)
        out = {
            "chunk_counts": {"bare": len(objs), "titled": len(objs),
                             "book_live": sum(1 for o in book_objs if o.properties["state"] == "live"),
                             "book_not_live": sum(1 for o in book_objs if o.properties["state"] != "live")},
            "book_chapters": sorted({o.properties["chapter_title"] or "" for o in book_objs}),
            "results": {},
        }
        for key, a in qs.items():
            doc_ids = [d["id"] for d in docs[a["chatbot_id"]]]
            qvecs = await embed_many(oa, [q["q"] for q in a["questions"]])
            rows = []
            for q, qv in zip(a["questions"], qvecs):
                row = {"q": q["q"], "expect": q["expect"], "docs": q["docs"]}
                for mode in ("vector", "hybrid"):
                    row[f"bare_{mode}"] = await search(bare, mode, q["q"], qv, doc_ids)
                    row[f"titled_{mode}"] = await search(proxy, mode, q["q"], qv, doc_ids)
                    row[f"book_{mode}"] = await search(book, mode, q["q"], qv, doc_ids, live_only=True, with_chapter=True)
                rows.append(row)
            out["results"][key] = {"label": a["label"], "rows": rows}
        print(json.dumps(out, ensure_ascii=False))
    finally:
        if await book_c.collections.exists(PROXY):
            await book_c.collections.delete(PROXY)
        await bare_c.close()
        await book_c.close()


asyncio.run(main())
