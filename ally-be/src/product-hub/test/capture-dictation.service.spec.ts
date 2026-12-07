import { HttpException, UnprocessableEntityException } from '@nestjs/common';
import { LlmTask } from 'src/learn/enum/llm-task.enum';
import { CaptureDictationService } from '../capture/capture-dictation.service';

const clip = (size = 1000) =>
  ({
    buffer: Buffer.alloc(size, 1),
    size,
    mimetype: 'audio/webm',
  }) as Express.Multer.File;

function setup(transcribe = jest.fn(async () => 'quiz scores for funders')) {
  const record = jest.fn(async () => undefined);
  const service = new CaptureDictationService(
    { transcribe, modelId: 'whisper-1' } as never,
    { record } as never,
  );
  return { service, record, transcribe };
}

describe('CaptureDictationService (the Hub Home mic)', () => {
  it('returns the words and records usage under product_hub_dictation, with no Roadmap role check', async () => {
    const { service, record } = setup();
    await expect(
      service.dictate(7, { audio: clip(), durationMs: 4200 }),
    ).resolves.toEqual({
      text: 'quiz scores for funders',
      durationMs: 4200,
    });
    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({
        service: 'stt',
        task: LlmTask.PRODUCT_HUB_DICTATION,
        audioMs: 4200,
      }),
    );
  });

  it('refuses no audio, and clips over 2 minutes, before transcribing', async () => {
    const { service, transcribe } = setup();
    await expect(
      service.dictate(7, { audio: undefined, durationMs: 1000 }),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
    await expect(
      service.dictate(7, { audio: clip(), durationMs: 125_000 }),
    ).rejects.toBeInstanceOf(HttpException);
    expect(transcribe).not.toHaveBeenCalled();
  });

  it('says plainly when transcription fails', async () => {
    const { service, record } = setup(
      jest.fn(async () => {
        throw new Error('openai down');
      }),
    );
    await expect(
      service.dictate(7, { audio: clip(), durationMs: 1000 }),
    ).rejects.toMatchObject({ status: 502 });
    expect(record).not.toHaveBeenCalled();
  });
});
