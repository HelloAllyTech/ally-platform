"""
Follow-up to state_property_spike.py, on its own scratch collection (BookSpikeState2):

  a) not_equal('retired') counted 74 in the first run where 70 was expected. Isolate how
     NotEqual treats null and set values on a FIELD-tokenised property.
  b) The hybrid document_id check failed because the test ids ("doc-a") were word-
     tokenised and "a" is a stopword. Repeat with real UUID document ids, as ally-be sends.
  c) Ask the server directly (REST PUT /v1/schema) whether indexNullState can be turned
     on for an existing class.

Run: docker exec -i ally-ai-app-1 sh -c 'cd /app && poetry run python -' < state_property_followup.py
"""

import asyncio
import json
import os
import random
import urllib.request
import uuid

import weaviate
import weaviate.classes.config as wvc
from weaviate.classes.query import Filter

NAME = "BookSpikeState2"
DIM = 64


def vec(seed):
    r = random.Random(seed)
    return [r.uniform(-1, 1) for _ in range(DIM)]


async def count(col, flt):
    return (await col.aggregate.over_all(filters=flt, total_count=True)).total_count


async def main():
    host, port = os.environ["WEAVIATE__HTTP_HOST"], int(os.environ["WEAVIATE__HTTP_PORT"])
    client = weaviate.use_async_with_custom(
        http_host=host, http_port=port, http_secure=False,
        grpc_host=os.environ["WEAVIATE__GRPC_HOST"], grpc_port=int(os.environ["WEAVIATE__GRPC_PORT"]),
        grpc_secure=False,
    )
    await client.connect()
    try:
        if await client.collections.exists(NAME):
            await client.collections.delete(NAME)
        col = await client.collections.create(
            name=NAME,
            properties=[
                wvc.Property(name="document_id", data_type=wvc.DataType.TEXT),  # word, as in 004
                wvc.Property(name="text", data_type=wvc.DataType.TEXT),
            ],
            vectorizer_config=wvc.Configure.Vectorizer.none(),
            vector_index_config=wvc.Configure.VectorIndex.hnsw(distance_metric=wvc.VectorDistances.COSINE),
        )
        doc_a, doc_b = str(uuid.uuid4()), str(uuid.uuid4())
        objs = [weaviate.classes.data.DataObject(uuid=str(uuid.uuid4()),
                properties={"document_id": doc_a if i < 40 else doc_b, "text": f"passage {i} volunteering"},
                vector=vec(i)) for i in range(60)]
        await col.data.insert_many(objs)
        await col.config.add_property(wvc.Property(name="state", data_type=wvc.DataType.TEXT,
                                                   tokenization=wvc.Tokenization.FIELD))
        # 15 new objects with explicit states
        for j, st in enumerate(["live"] * 5 + ["staged"] * 5 + ["retired"] * 5):
            await col.data.insert(properties={"document_id": doc_b, "text": f"new {j}", "state": st},
                                  vector=vec(100 + j))
        print("total", await count(col, None))
        for v in ["live", "staged", "retired"]:
            print(f"equal({v})", await count(col, Filter.by_property("state").equal(v)))
        print("not_equal(retired)", await count(col, Filter.by_property("state").not_equal("retired")),
              "(70 if nulls match and retired excluded)")
        print("not_equal(live)", await count(col, Filter.by_property("state").not_equal("live")))
        print("contains_any([live,staged])",
              await count(col, Filter.by_property("state").contains_any(["live", "staged"])))
        # near_vector with not_equal, to see if the vector path agrees with aggregate
        nv = await col.query.near_vector(near_vector=vec(1), limit=200,
                                         filters=Filter.by_property("state").not_equal("retired"))
        print("near_vector not_equal(retired) hits", len(nv.objects),
              "states", sorted({str(o.properties.get('state')) for o in nv.objects}))

        # b) document_id AND state with real UUIDs (word-tokenised like 004)
        async for o in col.iterator(return_properties=["state"]):
            if o.properties.get("state") is None:
                await col.data.update(uuid=o.uuid, properties={"state": "live"})
        both = Filter.all_of([Filter.by_property("document_id").equal(doc_a),
                              Filter.by_property("state").equal("live")])
        hy = await col.query.hybrid(query="volunteering", vector=vec(3), alpha=0.5, limit=200, filters=both)
        print("hybrid doc_a AND live:", len(hy.objects), "(40 expected)")
        nv = await col.query.near_vector(near_vector=vec(3), limit=200, filters=both)
        print("near_vector doc_a AND live:", len(nv.objects), "(40 expected)")

        # c) server-side: try enabling indexNullState on the existing class
        with urllib.request.urlopen(f"http://{host}:{port}/v1/schema/{NAME}") as r:
            schema = json.load(r)
        schema.setdefault("invertedIndexConfig", {})["indexNullState"] = True
        req = urllib.request.Request(f"http://{host}:{port}/v1/schema/{NAME}", method="PUT",
                                     data=json.dumps(schema).encode(),
                                     headers={"content-type": "application/json"})
        try:
            with urllib.request.urlopen(req) as r:
                print("PUT indexNullState=true ->", r.status)
        except urllib.error.HTTPError as e:
            print("PUT indexNullState=true ->", e.code, e.read().decode()[:200])
    finally:
        await client.collections.delete(NAME)
        print("scratch collection dropped")
        await client.close()


asyncio.run(main())
