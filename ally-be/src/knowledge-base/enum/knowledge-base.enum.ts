/**
 * Which corpus a document belongs to.
 *
 * The pipeline (extract, chunk, index, retrieve, cite) is one general-purpose mechanism;
 * this is the only thing that differs between its consumers, so it is the one thing they
 * declare. The WhatsApp Q&A bot was simply the first, which is why the module used to be
 * named after it.
 *
 * Retrieval is never "the shared corpus minus a filter": callers resolve the documents of
 * ONE corpus in Postgres and pass those ids to ally-ai's search, so the scope is the query
 * itself. A filter can be forgotten; a required argument cannot. Each corpus also gets its
 * OWN Weaviate collection rather than a discriminator on a shared one — a similarity
 * threshold only means something against one distribution, and chunk size differs per corpus
 * (400 tokens for a 1600-character WhatsApp reply; the Ally guide's procedures, since moved to
 * the Context Library, were cut at 600).
 *
 * Three corpora were retired into the Context Library (docs/context-library/PLAN.md): the
 * character corpus (`character_library`, phase 4, distilled into Character Insights), and the
 * Ally guide's library (`ally_guide_library`) and Debrief's guidance (`debrief_knowledge`),
 * phase 6, copied word for word into the Ally Guide Library and Debrief Guidance. Rows that
 * still carry those values are read and finally deleted only by `ContextKbImportService`, with
 * literal SQL, until a platform admin retires them. What remains is the WhatsApp Q&A corpus.
 */
export enum KbCorpus {
  /** Grounds the WhatsApp Q&A bot's answers. */
  WHATSAPP_QA = 'whatsapp_qa',
}

/**
 * Retrieval surfaces that are NOT corpora of `kb_documents`.
 *
 * Kept out of {@link KbCorpus} deliberately. That enum means "material this module ingests,
 * chunks and indexes", and it keys the chunk profiles and similarity floors — adding a value
 * there for a collection we neither ingest nor chunk would force an invented chunk profile for
 * it, which is a lie the type system would then enforce everywhere.
 *
 * These two are real vector searches all the same, and leaving them unlogged left the same
 * hole the WhatsApp bot's path did: a similarity threshold governing a live feature with no
 * distribution behind it.
 *
 * `reference_documents` — the staff-facing document search (ally-ai's ReferenceDocument
 * collection). Its unit of retrieval is a WHOLE DOCUMENT, not a chunk, and it is governed by a
 * DISTANCE threshold rather than a similarity floor; the emitter converts (1 - distance) so the
 * stored number means the same thing as everywhere else here.
 *
 * `roadmap_opportunities` — duplicate detection over the product roadmap: is this draft already
 * in the index? Staff-authored text on both sides, so nothing sensitive.
 *
 * NEITHER IS JUDGED, and cannot be from this database: the passage text lives in ally-ai's
 * collections, not in `kb_document_chunks`, so the judge's selector excludes them explicitly
 * rather than picking them up and skipping them as "text gone" — which would look like a bug
 * in the judge instead of a boundary of it.
 */
export enum KbExternalCorpus {
  REFERENCE_DOCUMENTS = 'reference_documents',
  ROADMAP_OPPORTUNITIES = 'roadmap_opportunities',
}

/**
 * Anything the retrieval log will accept in its `corpus` column: the corpora this module owns,
 * plus the external surfaces that report into it.
 */
export type KbLoggedCorpus = KbCorpus | KbExternalCorpus;

/** Every value the log accepts, for validating a payload that crossed a service. */
export const KB_LOGGED_CORPORA: string[] = [
  ...Object.values(KbCorpus),
  ...Object.values(KbExternalCorpus),
];

/**
 * Corpora whose passages live in `kb_document_chunks`, and therefore the only ones the
 * relevance judge can read. Everything else is logged for its distribution and its volume.
 */
export const KB_JUDGEABLE_CORPORA: string[] = Object.values(KbCorpus);

/**
 * Where a corpus document came from. Immutable after creation: a PDF is not a URL, so
 * changing the source means replacing the document, not editing this field.
 */
export enum KbDocumentSourceType {
  PASTE = 'paste',
  PDF = 'pdf',
  DOCX = 'docx',
  EPUB = 'epub',
  URL = 'url',
  /**
   * Assistant book (P2): the assistant's "typed by hand" source. One per assistant; it holds the
   * chunks an author typed and the edits of other chunks. Re-chunking never touches it: it has no
   * text to re-cut, so `KbIngestService.run` skips it.
   */
  MANUAL = 'manual',
}

/**
 * Ingest lifecycle for one document.
 *
 * Deliberately finer-grained than `reference_documents.uploadStatus`
 * (pending|success|failed), because extraction can fail completely independently of
 * indexing and an admin needs to tell those apart: "this PDF is encrypted" and "Weaviate
 * was down" have different fixes, and a single FAILED state hides which one happened.
 */
export enum KbDocumentStatus {
  PENDING = 'pending',
  EXTRACTING = 'extracting',
  CHUNKING = 'chunking',
  INDEXING = 'indexing',
  INDEXED = 'indexed',
  FAILED = 'failed',
  /** Assistants stage 5: personal data found; indexing waits for the owner's approval. */
  NEEDS_REVIEW = 'needs_review',
}

/**
 * Per-chunk index state.
 *
 * Same vocabulary as `DocumentUploadStatus` in the reference-document module on purpose —
 * this is the identical "pushed to the derived vector index or not" question, and two
 * different spellings of it would invite two different handlings.
 *
 * Per CHUNK rather than only per document because ally-ai's bulk-upsert reports partial
 * success: a document can be 384 of 500 chunks indexed, and resuming has to retry exactly
 * the 116 that failed.
 */
export enum KbChunkUploadStatus {
  PENDING = 'pending',
  SUCCESS = 'success',
  FAILED = 'failed',
  /** Assistant book (X3): saved, waiting for credits to be indexed. The retry sweep picks it up. */
  PAUSED = 'paused',
}

/** Assistant book (P2): where a chunk's text came from. */
export enum KbChunkOrigin {
  /** Cut from a source by the chunker. */
  SYSTEM = 'system',
  /** Typed by hand by an author. */
  AUTHOR = 'author',
  /** A hand edit of another chunk; that chunk is superseded by this one. */
  EDITED = 'edited',
}

/**
 * Assistant book (P2): whether a chunk row answers. Only LIVE rows are indexed or searched. The
 * other rows stay so a recorded citation still resolves to the words that were quoted.
 */
export enum KbChunkState {
  LIVE = 'live',
  /** Replaced by an edit (`superseded_by`). */
  SUPERSEDED = 'superseded',
  /** Deleted by hand. */
  DELETED = 'deleted',
  /** Website footer or navigation, repeated across the assistant's pages: not an answer. */
  BOILERPLATE = 'boilerplate',
}

/** Assistant book (K1, K3): the plain step a person sees while a source is read. */
export enum KbIngestStep {
  READING = 'reading',
  CHAPTERING = 'chaptering',
  INDEXING = 'indexing',
  READY = 'ready',
  FAILED = 'failed',
}

/**
 * Who asked for a retrieval.
 *
 * Recorded because the alternative is reading one population's behaviour as another's. The
 * admin retrieval preview exists for an operator to probe thresholds — deliberately odd
 * queries, repeated, often against material they just uploaded — and the agents' queries are
 * the ones a floor should actually be calibrated against. Pooled, an afternoon of
 * threshold-tuning would move every distribution the tuning was meant to inform.
 *
 * This is the same trap the language judge fell into: a metric that looked like a quality
 * change was a traffic-mix change, and only segmenting by the model that ran showed it.
 * Segment every retrieval trend by `consumer` before believing it.
 */
export enum KbRetrievalConsumer {
  /**
   * The admin retrieval preview, `POST /knowledge-base/search`. No longer written: its last screen
   * left with the character corpus (phase 4) and the route went in the phase 8 sweep. WhatsApp
   * admins preview through the bot's own Test tab. Kept because older rows carry it.
   */
  ADMIN_PREVIEW = 'admin_preview',
  /**
   * The WhatsApp Q&A bot, reported by ally-ai rather than written here.
   *
   * That path retrieves INSIDE ally-ai in one call and never passes through this service, so
   * until it emitted its own log the platform's highest-volume retrieval surface was the one
   * nothing measured — and `whatsapp_qa`'s floor was the one with least evidence behind it.
   * The rows arrive over the same SQS queue as llm_usage, best-effort, and carry
   * `querySensitive = true`: the query is a health worker's own question.
   */
  WHATSAPP_BOT = 'whatsapp_bot',
  /**
   * The staff-facing reference-document search. Marked sensitive: a counsellor typing into a
   * search box mid-call can put case details in the query, and nothing downstream needs the
   * text to read the distribution.
   */
  REFERENCE_SEARCH = 'reference_search',
  /** Roadmap duplicate detection. Staff-authored product text, nothing sensitive. */
  ROADMAP_MATCHER = 'roadmap_matcher',
  // The Ally guide's library search (`ally_guide`) and Debrief's guidance lookup (`debrief`)
  // logged here until phase 6 moved both into the Context Library, which logs them as use cases
  // of its own. Their rows stay in `kb_retrievals` until a platform admin retires each corpus.
}

/**
 * What the CONSUMER did with what it got back.
 *
 * Recorded because a retrieval's usefulness is not visible in its hit count. The WhatsApp bot
 * declines deterministically when the top similarity sits under its decline threshold, and that
 * decision — not the raw hits — is what a health worker experiences. A corpus that returns six
 * passages and declines on all of them looks healthy in every count except this one.
 *
 * Null for consumers that have no decline step of their own: the admin preview shows whatever
 * comes back.
 */
export enum KbRetrievalDisposition {
  /** Passages were used to ground an answer. */
  ANSWERED = 'answered',
  /** Nothing cleared the search floor at all. */
  DECLINED_NO_HITS = 'declined_no_hits',
  /** Hits existed but the best one sat below the decline threshold. */
  DECLINED_BELOW_THRESHOLD = 'declined_below_threshold',
  /**
   * Query translation failed, so retrieval ran on untranslated text. A weak result here says
   * nothing about corpus coverage and must never be counted as a gap.
   */
  DECLINED_TRANSLATION_FAILED = 'declined_translation_failed',
}

/**
 * What became of one candidate passage.
 *
 * Every candidate the vector search returned is recorded, not only the ones that survived,
 * because the dropped ones carry most of the diagnostic value: a corpus where shaping is
 * constantly discarding near-duplicates is a corpus whose chunk profile is wrong, and that is
 * invisible if only the survivors are stored. The `dropped_*` values came from the admin
 * retrieval preview's shaping (removed in the phase 8 sweep) and remain on its older rows; the
 * WhatsApp bot reports what it returned.
 */
export enum KbRetrievalOutcome {
  RETURNED = 'returned',
  /** Overlapped the character span of a higher-ranked passage from the same document. */
  DROPPED_SPAN_OVERLAP = 'dropped_span_overlap',
  /** Its document had already contributed its cap of passages (three). */
  DROPPED_DOCUMENT_CAP = 'dropped_document_cap',
  /** Ranked below the limit once the survivors above it were counted. */
  DROPPED_OVER_LIMIT = 'dropped_over_limit',
}

/**
 * Which pass a candidate came from. Every search is one pass over the corpus now (`rest`);
 * `preferred` — documents a curator mapped to the asked-about character topic, searched first —
 * went with the character corpus and remains only on rows logged before it was retired.
 */
export enum KbRetrievalPass {
  PREFERRED = 'preferred',
  REST = 'rest',
}
