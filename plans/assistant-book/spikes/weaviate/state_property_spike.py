"""
P0 spike: add a `state` property to a Weaviate collection that already holds objects,
backfill it, and prove how a `state = live` filter behaves on pre-migration objects.

Runs against a SCRATCH collection only (BookSpikeState*), created and dropped here.
It never touches KnowledgeChunk or any other real collection.

The scratch collection is created with the same config as ally-ai migration 004
(vectorizer none, HNSW cosine, default inverted index => indexNullState OFF), so what
holds here holds for KnowledgeChunk.

Run inside the ally-ai container (it has the weaviate client and the network):
  docker exec -i ally-ai-app-1 sh -c 'cd /app && poetry run python -' < state_property_spike.py
"""

import asyncio
import os
import random
import time
import uuid

import weaviate
import weaviate.classes.config as wvc
from weaviate.classes.query import Filter, MetadataQuery

NAME = "BookSpikeState"
N_OLD = 60
DIM = 1536
results = []


def log(step, ok, detail):
    results.append((step, ok, detail))
    print(f"[{'PASS' if ok else 'FAIL'}] {step}: {detail}", flush=True)


def vec(seed):
    r = random.Random(seed)
    return [r.uniform(-1, 1) for _ in range(DIM)]


def base_props():
    # Subset of KnowledgeChunkProperties: enough to mirror the shape, same types.
    return [
        wvc.Property(name="document_id", data_type=wvc.DataType.TEXT),
        wvc.Property(name="chunk_index", data_type=wvc.DataType.INT),
        wvc.Property(name="text", data_type=wvc.DataType.TEXT),
        wvc.Property(name="is_global", data_type=wvc.DataType.BOOL),
    ]


async def count(col, flt):
    agg = await col.aggregate.over_all(filters=flt, total_count=True)
    return agg.total_count


async def main():
    client = weaviate.use_async_with_custom(
        http_host=os.environ["WEAVIATE__HTTP_HOST"],
        http_port=int(os.environ["WEAVIATE__HTTP_PORT"]),
        http_secure=False,
        grpc_host=os.environ["WEAVIATE__GRPC_HOST"],
        grpc_port=int(os.environ["WEAVIATE__GRPC_PORT"]),
        grpc_secure=False,
    )
    await client.connect()
    try:
        meta = await client.get_meta()
        print("weaviate", meta.get("version"))
        if await client.collections.exists(NAME):
            await client.collections.delete(NAME)

        # 1. Collection exactly like migration 004: no null-state index.
        col = await client.collections.create(
            name=NAME,
            properties=base_props(),
            vectorizer_config=wvc.Configure.Vectorizer.none(),
            vector_index_config=wvc.Configure.VectorIndex.hnsw(
                distance_metric=wvc.VectorDistances.COSINE
            ),
        )
        cfg = await col.config.get()
        log("create", True, f"indexNullState={cfg.inverted_index_config.index_null_state}")

        # 2. Pre-migration objects.
        old_ids = []
        objs = []
        for i in range(N_OLD):
            oid = str(uuid.uuid4())
            old_ids.append(oid)
            objs.append(
                weaviate.classes.data.DataObject(
                    uuid=oid,
                    properties={
                        "document_id": "doc-a" if i < 40 else "doc-b",
                        "chunk_index": i,
                        "text": f"old passage {i} about volunteering shifts",
                        "is_global": False,
                    },
                    vector=vec(i),
                )
            )
        res = await col.data.insert_many(objs)
        log("insert old", not res.has_errors, f"{N_OLD} objects")
        before_vec = (await col.query.fetch_object_by_id(old_ids[0], include_vector=True)).vector["default"]

        # 3. Add the new properties to the populated collection.
        new_props = [
            wvc.Property(name="state", data_type=wvc.DataType.TEXT, tokenization=wvc.Tokenization.FIELD),
            wvc.Property(name="chapter_id", data_type=wvc.DataType.TEXT, tokenization=wvc.Tokenization.FIELD),
            wvc.Property(name="chapter_title", data_type=wvc.DataType.TEXT),
            wvc.Property(name="chunk_version", data_type=wvc.DataType.INT),
        ]
        for p in new_props:
            await col.config.add_property(p)
        names = {p.name for p in (await col.config.get()).properties}
        log("add_property", {"state", "chapter_id", "chapter_title", "chunk_version"} <= names, "4 properties added on a populated collection")

        # 3b. Adding the same property twice: does it 422? (idempotence guard needed?)
        try:
            await col.config.add_property(new_props[0])
            log("add_property twice", False, "second add did NOT raise -> still guard by name, as 006 does")
        except Exception as e:
            log("add_property twice", True, f"raises {type(e).__name__}: guard by existing names (as 006 does)")

        # 4. Read back an old object.
        o = await col.query.fetch_object_by_id(old_ids[0])
        log("old object read-back", o.properties.get("state") is None,
            f"state={o.properties.get('state')!r} chunk_version={o.properties.get('chunk_version')!r} chapter_id={o.properties.get('chapter_id')!r}")

        # 5. Filters before backfill.
        live_f = Filter.by_property("state").equal("live")
        n = await count(col, live_f)
        log("state==live before backfill", n == 0, f"matches {n} of {N_OLD} old objects (null never equals 'live')")

        ne_f = Filter.by_property("state").not_equal("retired")
        n_ne = await count(col, ne_f)
        log("state!=retired before backfill", True, f"matches {n_ne} of {N_OLD} old objects")

        try:
            n_null = await count(col, Filter.by_property("state").is_none(True))
            log("is_none filter", False, f"unexpectedly worked: {n_null}")
        except Exception as e:
            log("is_none filter", True, f"fails without indexNullState: {type(e).__name__}: {str(e)[:140]}")

        # 5b. Can indexNullState be switched on now? (it would let a backfill filter on null)
        try:
            await col.config.update(
                inverted_index_config=wvc.Reconfigure.inverted_index(index_null_state=True)  # type: ignore[call-arg]
            )
            log("enable indexNullState later", False, "update accepted")
        except Exception as e:
            log("enable indexNullState later", True, f"not possible: {type(e).__name__}: {str(e)[:160]}")

        # 6. Post-migration writes by new code (always sets state).
        new_ids = []
        new_objs = []
        for j, st in enumerate(["live"] * 5 + ["staged"] * 5 + ["retired"] * 5):
            nid = str(uuid.uuid4())
            new_ids.append((nid, st))
            new_objs.append(
                weaviate.classes.data.DataObject(
                    uuid=nid,
                    properties={"document_id": "doc-c", "chunk_index": j, "text": f"new passage {j}",
                                "is_global": False, "state": st, "chunk_version": 2, "chapter_id": "ch-1",
                                "chapter_title": "Volunteering"},
                    vector=vec(1000 + j),
                )
            )
        await col.data.insert_many(new_objs)
        n = await count(col, live_f)
        log("mixed: state==live", n == 5, f"{n} (old null objects still invisible)")
        n_ne = await count(col, ne_f)
        log("mixed: state!=retired", True, f"{n_ne} (= {N_OLD} null + 5 live + 5 staged if nulls match not_equal)")

        # 7. Backfill: cursor scan, write only unset (the 006 pattern).
        t0 = time.time()
        updated = 0
        async for obj in col.iterator(return_properties=["state"], cache_size=200):
            if obj.properties.get("state") is not None:
                continue
            await col.data.update(uuid=obj.uuid, properties={"state": "live", "chunk_version": 1})
            updated += 1
        dt = time.time() - t0
        log("backfill", updated == N_OLD, f"updated {updated} objects in {dt:.2f}s ({dt / max(updated, 1) * 1000:.1f} ms each)")

        # Re-run is a no-op.
        again = 0
        async for obj in col.iterator(return_properties=["state"], cache_size=200):
            if obj.properties.get("state") is None:
                again += 1
        log("backfill idempotent", again == 0, f"{again} still null after one pass")

        # 8. Vector preserved by the PATCH?
        after_vec = (await col.query.fetch_object_by_id(old_ids[0], include_vector=True)).vector["default"]
        same = max(abs(a - b) for a, b in zip(before_vec, after_vec)) < 1e-6
        o = await col.query.fetch_object_by_id(old_ids[0])
        log("update keeps vector + other props", same and o.properties["text"].startswith("old passage"),
            f"vector identical={same}, text kept, document_id={o.properties['document_id']}")

        # 9. Filters after backfill, including inside a vector search and a hybrid query.
        n = await count(col, live_f)
        log("state==live after backfill", n == N_OLD + 5, f"{n} = {N_OLD} old + 5 new live; staged/retired excluded")
        nv = await col.query.near_vector(near_vector=vec(3), limit=100, filters=live_f,
                                         return_metadata=MetadataQuery(distance=True))
        states = {x.properties.get("state") for x in nv.objects}
        log("near_vector + state filter", states == {"live"} and len(nv.objects) == N_OLD + 5,
            f"{len(nv.objects)} hits, states={states}")
        both = Filter.all_of([Filter.by_property("document_id").equal("doc-a"), live_f])
        hy = await col.query.hybrid(query="volunteering", vector=vec(3), alpha=0.5, limit=100, filters=both)
        log("hybrid + document_id AND state", len(hy.objects) == 40, f"{len(hy.objects)} hits for doc-a (40 expected)")

        # 10. Staged/retired flip (P9 cutover shape): set state by filter on a version.
        for nid, st in new_ids:
            if st == "staged":
                await col.data.update(uuid=nid, properties={"state": "live"})
        n = await count(col, live_f)
        log("flip staged->live", n == N_OLD + 10, f"{n} live after promoting 5 staged")

        # 11. Word-tokenised TEXT vs FIELD: 'live' must not match 'not live'.
        await col.config.add_property(wvc.Property(name="state_word", data_type=wvc.DataType.TEXT))
        await col.data.update(uuid=old_ids[1], properties={"state_word": "not live"})
        await col.data.update(uuid=old_ids[2], properties={"state_word": "live"})
        nw = await count(col, Filter.by_property("state_word").equal("live"))
        log("tokenization", True, f"word-tokenised equal('live') matched {nw} objects (incl. 'not live' if 2) -> use FIELD")
    finally:
        try:
            await client.collections.delete(NAME)
            print("scratch collection dropped")
        finally:
            await client.close()
    fails = [r for r in results if not r[1]]
    print(f"\nSUMMARY: {len(results) - len(fails)} pass, {len(fails)} fail")


asyncio.run(main())
