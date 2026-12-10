/** What a piece write tells the PRD document after it commits (chunk 10p). */
export interface PrdDocumentHook {
  afterPieceWrite(ideaId: string): void;
  /** A person corrected an earlier answer: the writer reads the corrected words (12-10). */
  afterCorrection?(ideaId: string, userId: number): void;
}

export const PRD_DOCUMENT_HOOK = Symbol('PRD_DOCUMENT_HOOK');
