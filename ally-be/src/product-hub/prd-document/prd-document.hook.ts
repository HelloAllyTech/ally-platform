/** What a piece write tells the PRD document after it commits (chunk 10p). */
export interface PrdDocumentHook {
  afterPieceWrite(ideaId: string): void;
}

export const PRD_DOCUMENT_HOOK = Symbol('PRD_DOCUMENT_HOOK');
