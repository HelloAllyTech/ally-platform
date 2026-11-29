import { ConflictException, ExecutionContext } from '@nestjs/common';
import { BookRegroupLockGuard } from '../../../chatbot/knowledge/knowledge-book-regroup.controller';
import {
  KbBookRegroupService,
  LIVE_REGROUP_FLAG,
  REGROUP_COPY,
  probeOf,
  undoOpen,
} from '../kb-book-regroup.service';

describe('Knowledge book regroup (P9) pieces', () => {
  it('probes a passage by its opening sentence, never a fragment', () => {
    expect(
      probeOf(
        'Volunteer shifts\nShifts run from 9 to 5. Bring your badge and water.',
      ),
    ).toBe('Volunteer shifts Shifts run from 9 to 5.');
    expect(probeOf('Short')).toBeNull();
    expect(probeOf('x'.repeat(300))).toHaveLength(140);
    expect(probeOf('हमारे केंद्र सुबह नौ बजे खुलते हैं। शनिवार बंद।')).toBe(
      'हमारे केंद्र सुबह नौ बजे खुलते हैं।',
    );
  });

  it('keeps Undo open for 7 days after the switch', () => {
    const now = new Date('2026-12-08T10:00:00Z');
    expect(undoOpen({ appliedAt: new Date('2026-12-02T10:00:00Z') }, now)).toBe(
      true,
    );
    expect(undoOpen({ appliedAt: new Date('2026-12-01T09:00:00Z') }, now)).toBe(
      false,
    );
    expect(undoOpen({ appliedAt: null }, now)).toBe(false);
  });

  it('reads the live-regroup flag', () => {
    delete process.env[LIVE_REGROUP_FLAG];
    expect(KbBookRegroupService.liveRegroupOn()).toBe(false);
    process.env[LIVE_REGROUP_FLAG] = 'on';
    expect(KbBookRegroupService.liveRegroupOn()).toBe(true);
    delete process.env[LIVE_REGROUP_FLAG];
  });

  describe('BookRegroupLockGuard', () => {
    const context = (method: string, url: string) =>
      ({
        switchToHttp: () => ({
          getRequest: () => ({
            method,
            originalUrl: url,
            params: { id: 'b1' },
          }),
        }),
      }) as unknown as ExecutionContext;
    const locked = {
      assertUnlocked: jest.fn(async () => {
        throw new ConflictException({
          errorCode: 'book_regrouping',
          message: REGROUP_COPY.locked,
        });
      }),
    };

    it('lets reads through while a regroup is in flight', async () => {
      const guard = new BookRegroupLockGuard(locked as never);
      await expect(
        guard.canActivate(context('GET', '/api/v1/chatbots/b1/book/chapters')),
      ).resolves.toBe(true);
      await expect(
        guard.canActivate(context('POST', '/api/v1/chatbots/b1/book/try')),
      ).resolves.toBe(true);
      expect(locked.assertUnlocked).not.toHaveBeenCalled();
    });

    it('refuses edits with the plain reason', async () => {
      const guard = new BookRegroupLockGuard(locked as never);
      await expect(
        guard.canActivate(context('PUT', '/api/v1/chatbots/b1/book/chunks/c1')),
      ).rejects.toMatchObject({
        response: { errorCode: 'book_regrouping' },
      });
      await expect(
        guard.canActivate(
          context('DELETE', '/api/v1/chatbots/b1/book/sources/d1'),
        ),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });
});
