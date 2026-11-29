# Assistant book: plans

Working material for turning assistant authoring into a book: an interview first, one saved
copilot per assistant, and knowledge organised as assistant, then chapters, then chunks. The
stories and the coding plan live in two Claude artifacts owned by the product lead. This folder
holds what the code work produces.

- [p0-report.md](p0-report.md): **start here.** Phase P0 answers and open items.
- [p7-migration.md](p7-migration.md): P7, the one-off move of existing assistants onto the book
  (routes, real runs, production sizing), with the decline-gate sweep
  ([spikes/retrieval/threshold-sweep.md](spikes/retrieval/threshold-sweep.md)) and the paste
  heading decision ([spikes/paste-headings.md](spikes/paste-headings.md)).
- [p9-regroup.md](p9-regroup.md): P9, "Reorganise" on a live assistant (staged map, before-and-after
  check, switch, 7-day Undo, lock) and the purge of retired sets, with the real run.
- [weaviate-state-spike.md](weaviate-state-spike.md): the `state` property and the exact steps
  for migration 011.
- [retrieval-baseline.md](retrieval-baseline.md): bare vs chapter-titled embeddings.
- [chaptering-prototype.md](chaptering-prototype.md): 10-document chaptering run.
- [accessibility-spike.md](accessibility-spike.md): QuestionCard and SplitBuild.
- [design-sprint/](design-sprint/): the kit for the human design sessions (not yet run).
- [spikes/](spikes/): the scripts and their outputs. These are prototype code only. Nothing here
  is imported by ally-be, ally-ai or ally-web.
