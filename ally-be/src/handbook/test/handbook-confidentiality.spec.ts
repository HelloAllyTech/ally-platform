import { getMetadataArgsStorage } from 'typeorm';
import { PresignHandbookSourceDto } from '../dto/handbook.dto';
import { HandbookSource } from '../entity/handbook-source.entity';
import { HandbookNote } from '../entity/handbook-note.entity';
import { HandbookJob } from '../entity/handbook-job.entity';
import { HandbookErrorCode } from '../enum/handbook.enum';
import {
  classifyExtractorError,
  HandbookProcessingError,
  isTerminal,
  toErrorCode,
} from '../util/handbook-error.util';

/**
 * The owner's rule (plans/book-ai §5a): an uploaded document's NAME and ORIGINAL CONTENT must never
 * be stored, logged or returned. These tests make that structural, so adding a filename, title or
 * text column later fails CI instead of passing review.
 */
describe('handbook confidentiality', () => {
  const columnsOf = (target: unknown): string[] =>
    getMetadataArgsStorage()
      .columns.filter((c) => c.target === target)
      .map((c) => String(c.options.name ?? c.propertyName).toLowerCase());

  const FORBIDDEN =
    /file_?name|original_?name|\btitle\b|author|publisher|isbn|raw_?text|source_?text|content|chunk/;

  it.each([
    ['handbook_sources', HandbookSource],
    ['handbook_jobs', HandbookJob],
  ])('%s has no name, title, author or text column', (_name, entity) => {
    const bad = columnsOf(entity).filter((c) => FORBIDDEN.test(c));
    expect(bad).toEqual([]);
  });

  it('handbook_notes holds paraphrased key points only (text, never raw chunks)', () => {
    const cols = columnsOf(HandbookNote);
    expect(cols).toContain('text');
    expect(
      cols.filter((c) => /raw|chunk|filename|title|author/.test(c)),
    ).toEqual([]);
  });

  it('the presign DTO cannot carry a filename', () => {
    const dto = new PresignHandbookSourceDto();
    expect(Object.keys(dto)).not.toContain('fileName');
    const props = getMetadataArgsStorage().columns; // unused; DTO has no ORM columns
    expect(props.filter((c) => c.target === PresignHandbookSourceDto)).toEqual(
      [],
    );
    expect(PresignHandbookSourceDto.prototype).not.toHaveProperty('fileName');
  });

  describe('error mapping', () => {
    it('never carries an exception message', () => {
      const leak = new Error(
        'Unexpected token in "the confidential passage about Acme"',
      );
      expect(toErrorCode(leak)).toBe(HandbookErrorCode.PROCESSING_FAILED);
      expect(
        new HandbookProcessingError(HandbookErrorCode.UNREADABLE).message,
      ).toBe(HandbookErrorCode.UNREADABLE);
    });

    it('maps a password error to protected_file', () => {
      const e = Object.assign(new Error('boom'), { name: 'PasswordException' });
      expect(toErrorCode(e)).toBe(HandbookErrorCode.PROTECTED_FILE);
    });

    it('classifies extractor failures from fixed phrases only', () => {
      const bad = (message: string) =>
        Object.assign(new Error(message), { name: 'BadRequestException' });
      expect(
        classifyExtractorError(
          bad(
            'No text could be extracted from this PDF (3 page(s)). It is most likely a scan',
          ),
        ),
      ).toBe(HandbookErrorCode.SCANNED_PDF);
      expect(
        classifyExtractorError(
          bad(
            'Could not open the PDF (No password given). If it is password-protected',
          ),
        ),
      ).toBe(HandbookErrorCode.PROTECTED_FILE);
      // An unrelated parser message that happens to quote text is just "unreadable".
      expect(
        classifyExtractorError(
          bad(
            'Could not open the PDF (unexpected token near "confidential Acme plan")',
          ),
        ),
      ).toBe(HandbookErrorCode.UNREADABLE);
    });

    it('treats content failures as terminal and outages as retryable', () => {
      expect(isTerminal(HandbookErrorCode.SCANNED_PDF)).toBe(true);
      expect(isTerminal(HandbookErrorCode.PROTECTED_FILE)).toBe(true);
      expect(isTerminal(HandbookErrorCode.PROCESSING_FAILED)).toBe(false);
    });
  });
});
