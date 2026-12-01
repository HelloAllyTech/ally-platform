import { HandbookErrorCode } from '../enum/handbook.enum';

/** A failure with a fixed, content-free code. The only error shape the handbook ever stores. */
export class HandbookProcessingError extends Error {
  constructor(readonly code: HandbookErrorCode) {
    // The message is the code on purpose: nothing a parser said can ride along into a log.
    super(code);
    this.name = 'HandbookProcessingError';
  }
}

/**
 * Map ANY thrown value to a fixed code. Parser and model exceptions can echo document text, so we
 * read only the error's `name` / status, never its message, and never log the original.
 */
export function toErrorCode(error: unknown): HandbookErrorCode {
  if (error instanceof HandbookProcessingError) return error.code;
  const name = (error as { name?: string } | null)?.name ?? '';
  if (/password/i.test(name)) return HandbookErrorCode.PROTECTED_FILE;
  if (/invalidpdf|formaterror|missingpdf|unexpectedresponse/i.test(name)) {
    return HandbookErrorCode.UNREADABLE;
  }
  return HandbookErrorCode.PROCESSING_FAILED;
}

/**
 * Classify what the shared knowledge-base extractors throw. They wrap parser failures in a
 * BadRequestException whose message can include the parser's own wording, so the message is NEVER
 * stored or logged: it is only tested against these few fixed phrases, and the answer is a code.
 */
export function classifyExtractorError(error: unknown): HandbookErrorCode {
  const name = (error as { name?: string } | null)?.name ?? '';
  const message = String(
    (error as { message?: unknown } | null)?.message ?? '',
  );
  if (/password/i.test(name)) return HandbookErrorCode.PROTECTED_FILE;
  if (
    /Could not open the PDF \((no password given|incorrect password)\)/i.test(
      message,
    )
  ) {
    return HandbookErrorCode.PROTECTED_FILE;
  }
  // The PDF extractor's own sentence for "opened fine, found no text layer".
  if (/^No text could be extracted from this PDF/.test(message)) {
    return HandbookErrorCode.SCANNED_PDF;
  }
  return HandbookErrorCode.UNREADABLE;
}

/** Whether a retry could plausibly help. A scanned PDF will not become readable on attempt two. */
export function isTerminal(code: HandbookErrorCode): boolean {
  return (
    code === HandbookErrorCode.SCANNED_PDF ||
    code === HandbookErrorCode.PROTECTED_FILE ||
    code === HandbookErrorCode.UNREADABLE ||
    code === HandbookErrorCode.TOO_LONG ||
    code === HandbookErrorCode.NO_KEY_POINTS
  );
}
