"""
P0 retrieval baseline: bare-text embeddings vs chapter-title-prefixed embeddings.

What it does (local Weaviate only; scratch collections BookSpikeBare / BookSpikeTitled,
dropped at the end; KnowledgeChunk is only READ):

  1. Reads every KnowledgeChunk object (with its vector) for the chosen assistants'
     documents. Those vectors are the bare-text embeddings production uses today.
  2. Copies them as-is into BookSpikeBare.
  3. Re-embeds "<chapter title>\n\n<chunk text>" with the same model
     (text-embedding-3-small) into BookSpikeTitled, same ids. The chapter title is a
     PROXY: the document title with the site-name suffix removed, i.e. "one chapter per
     existing document", which is exactly what the P7 migration starts from.
  4. For every question: embeds it once, then retrieves from each collection twice,
       - vector: near_vector, cosine similarity
       - hybrid: replicates ally-ai master `WeaviateVectorDB.hybrid_search` scoring
         (RELATIVE_SCORE fusion, alpha 0.5, BM25 over text/document_title/section_path,
          similarity = max(own cosine, fused * best cosine))
     scoped to that assistant's document ids, limit 8, floor 0.35.
  5. Retrieval-gate decline = no hit or top similarity < 0.42 (DECLINE_SIMILARITY).
     This is ONLY the retrieval gate; the answer model can still decline later, and the
     crisis path is separate. It is the part the thresholds govern.

Inputs (copied into the container's /tmp by run_baseline.sh): documents.json,
questions.json. Output: JSON on stdout, between markers.

Cost: one embedding per titled chunk plus one per question, text-embedding-3-small.
"""

import asyncio
import json
import math
import os
import re
import sys

import openai
import weaviate
import weaviate.classes.config as wvc
from weaviate.classes.query import Filter, MetadataQuery
import weaviate.classes as wvcl

MODEL = "text-embedding-3-small"
FLOOR, DECLINE, LIMIT, ALPHA = 0.35, 0.42, 8, 0.5
BARE, TITLED = "BookSpikeBare", "BookSpikeTitled"
SUFFIX = re.compile(r"\s*\|\s*(Live Love Laugh.*|TLLLF|The Live Love Laugh Foundation|लिव लव लाफ)\s*$")


def chapter_title(doc_title: str) -> str:
    t = SUFFIX.sub("", (doc_title or "").replace("​", "")).strip()
    return t or (doc_title or "").strip()


def cos(a, b):
    num = sum(x * y for x, y in zip(a, b))
    da = math.sqrt(sum(x * x for x in a))
    db = math.sqrt(sum(y * y for y in b))
    return num / (da * db) if da and db else 0.0


async def embed_many(oa, texts):
    out = []
    for i in range(0, len(texts), 256):
        r = await oa.embeddings.create(model=MODEL, input=texts[i : i + 256])
        out.extend(d.embedding for d in r.data)
    return out


async def search(col, mode, query, qvec, doc_ids):
    flt = Filter.by_property("document_id").contains_any(doc_ids)
    if mode == "vector":
        r = await col.query.near_vector(near_vector=qvec, limit=LIMIT, filters=flt,
                                        return_metadata=MetadataQuery(distance=True))
        hits = [(str(o.uuid), 1.0 - o.metadata.distance, o.properties) for o in r.objects]
    else:
        r = await col.query.hybrid(query=query, vector=qvec, alpha=ALPHA, limit=LIMIT, filters=flt,
                                   query_properties=["text", "document_title", "section_path"],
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
    return [{"id": h[0], "sim": round(h[1], 4), "doc": h[2]["document_title"]} for h in hits]


async def main():
    docs = json.load(open("/tmp/book_spike_documents.json"))
    qs = json.load(open("/tmp/book_spike_questions.json"))["assistants"]
    oa = openai.AsyncOpenAI(api_key=os.environ["OPENAI__API_KEY"])
    client = weaviate.use_async_with_custom(
        http_host=os.environ["WEAVIATE__HTTP_HOST"], http_port=int(os.environ["WEAVIATE__HTTP_PORT"]),
        http_secure=False, grpc_host=os.environ["WEAVIATE__GRPC_HOST"],
        grpc_port=int(os.environ["WEAVIATE__GRPC_PORT"]), grpc_secure=False)
    await client.connect()
    try:
        kc = client.collections.get("KnowledgeChunk")
        for name in (BARE, TITLED):
            if await client.collections.exists(name):
                await client.collections.delete(name)
            await client.collections.create(
                name=name,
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
        bare, titled = client.collections.get(BARE), client.collections.get(TITLED)

        all_ids = {d["id"] for v in docs.values() for d in v}
        objs = []
        async for o in kc.iterator(include_vector=True,
                                   return_properties=["document_id", "document_title", "section_path", "text"]):
            if o.properties["document_id"] in all_ids:
                objs.append(o)
        sys.stderr.write(f"copied {len(objs)} chunks\n")
        titles = [chapter_title(o.properties["document_title"]) for o in objs]
        tvecs = await embed_many(oa, [f"{t}\n\n{o.properties['text']}" for t, o in zip(titles, objs)])
        for col, vecs in ((bare, [o.vector["default"] for o in objs]), (titled, tvecs)):
            batch = [wvcl.data.DataObject(uuid=o.uuid, vector=v,
                     properties={**o.properties, "chapter_title": t})
                     for o, v, t in zip(objs, vecs, titles)]
            for i in range(0, len(batch), 200):
                res = await col.data.insert_many(batch[i : i + 200])
                assert not res.has_errors, res.errors
        chunk_counts = {}
        for cid, dl in docs.items():
            ids = {d["id"] for d in dl}
            chunk_counts[cid] = sum(1 for o in objs if o.properties["document_id"] in ids)

        out = {"chunk_counts": chunk_counts, "titles_sample": sorted(set(titles))[:60], "results": {}}
        for key, a in qs.items():
            doc_ids = [d["id"] for d in docs[a["chatbot_id"]]]
            qtexts = [q["q"] for q in a["questions"]]
            qvecs = await embed_many(oa, qtexts)
            rows = []
            for q, qv in zip(a["questions"], qvecs):
                row = {"q": q["q"], "expect": q["expect"], "docs": q["docs"]}
                for cname, col in (("bare", bare), ("titled", titled)):
                    for mode in ("vector", "hybrid"):
                        row[f"{cname}_{mode}"] = await search(col, mode, q["q"], qv, doc_ids)
                rows.append(row)
            out["results"][key] = {"label": a["label"], "rows": rows}
        print("===JSON===")
        print(json.dumps(out, ensure_ascii=False))
    finally:
        for name in (BARE, TITLED):
            if await client.collections.exists(name):
                await client.collections.delete(name)
        await client.close()


asyncio.run(main())
