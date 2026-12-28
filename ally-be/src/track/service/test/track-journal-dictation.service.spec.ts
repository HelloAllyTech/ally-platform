import { BadRequestException, HttpException } from '@nestjs/common';
import { LlmTask } from 'src/learn/enum/llm-task.enum';
import { TrackItemType } from '../../type/track.type';
import { TrackJournalDictationService } from '../track-journal-dictation.service';

const clip = (size = 2048) =>
  ({
    buffer: Buffer.alloc(size, 1),
    size,
    mimetype: 'audio/webm',
  }) as unknown as Express.Multer.File;

describe('TrackJournalDictationService', () => {
  let enrollment: { getPermittedItemProgress: jest.Mock };
  let transcription: { transcribe: jest.Mock; modelId: string };
  let llmUsage: { record: jest.Mock };
  let posthog: { capture: jest.Mock };
  let service: TrackJournalDictationService;

  beforeEach(() => {
    enrollment = {
      getPermittedItemProgress: jest.fn().mockResolvedValue({
        item: { id: 'item-1', type: TrackItemType.JOURNAL },
        progress: { id: 'p-1', userId: 7 },
      }),
    };
    transcription = {
      transcribe: jest.fn().mockResolvedValue('I felt calmer by the end.'),
      modelId: 'whisper-1',
    };
    llmUsage = { record: jest.fn().mockResolvedValue(undefined) };
    posthog = { capture: jest.fn() };
    service = new TrackJournalDictationService(
      enrollment as never,
      transcription as never,
      llmUsage as never,
      posthog as never,
    );
  });

  it('turns a clip into text and records the minutes it used', async () => {
    await expect(
      service.dictate('item-1', { audio: clip(), durationMs: '4200' }),
    ).resolves.toEqual({ text: 'I felt calmer by the end.' });
    expect(transcription.transcribe).toHaveBeenCalledWith(
      expect.anything(),
      'JOURNAL_DICTATION',
    );
    expect(llmUsage.record).toHaveBeenCalledWith(
      expect.objectContaining({
        service: 'stt',
        task: LlmTask.COURSE_JOURNAL_DICTATION,
        audioMs: 4200,
      }),
    );
  });

  it('refuses a clip with no audio or no length before checking access', async () => {
    await expect(
      service.dictate('item-1', { audio: undefined, durationMs: '1000' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.dictate('item-1', { audio: clip(), durationMs: 'abc' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(enrollment.getPermittedItemProgress).not.toHaveBeenCalled();
  });

  it('refuses a clip longer than 2 minutes', async () => {
    const error = await service
      .dictate('item-1', { audio: clip(), durationMs: '125000' })
      .catch((e) => e);
    expect(error).toBeInstanceOf(HttpException);
    expect((error as HttpException).getStatus()).toBe(413);
    expect(transcription.transcribe).not.toHaveBeenCalled();
  });

  it('only works on a journal the learner may write', async () => {
    enrollment.getPermittedItemProgress.mockResolvedValue({
      item: { id: 'item-1', type: TrackItemType.ARTICLE },
      progress: { id: 'p-1', userId: 7 },
    });
    await expect(
      service.dictate('item-1', { audio: clip(), durationMs: '3000' }),
    ).rejects.toBeInstanceOf(BadRequestException);

    enrollment.getPermittedItemProgress.mockRejectedValue(
      new HttpException('Forbidden', 403),
    );
    await expect(
      service.dictate('item-1', { audio: clip(), durationMs: '3000' }),
    ).rejects.toMatchObject({ status: 403 });
    expect(transcription.transcribe).not.toHaveBeenCalled();
  });

  it('says transcription failed (502) when the model call breaks, and records nothing', async () => {
    transcription.transcribe.mockRejectedValue(new Error('boom'));
    const error = await service
      .dictate('item-1', { audio: clip(), durationMs: '3000' })
      .catch((e) => e);
    expect((error as HttpException).getStatus()).toBe(502);
    expect(llmUsage.record).not.toHaveBeenCalled();
  });
});
