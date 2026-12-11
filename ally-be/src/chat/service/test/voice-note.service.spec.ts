import { Test, TestingModule } from '@nestjs/testing';
import { ForbiddenException } from '@nestjs/common';
import { ErrorCode } from 'src/exception/error-code.enum';
import { VoiceNoteExtractionFailedException } from 'src/exception/custom.exception';

import { VoiceNoteService } from '../voice-note.service';
import { AppConfigService } from 'src/config/config.service';
import { PromptSharedService } from 'src/prompt/service/prompt-shared.service';
import { SettingsService } from 'src/settings/service/settings.service';
import { LlmCompletionService } from 'src/llm-agent/service/llm-completion.service';
import { LoggerService } from 'src/logger/logger.service';
import * as promptTemplateUtil from 'src/common/util/prompt-template.util';

const mockTranscriptionsCreate = jest.fn();
const mockMessagesCreate = jest.fn();

jest.mock('openai', () => ({
  __esModule: true,
  default: jest.fn().mockImplementation(() => ({
    audio: { transcriptions: { create: mockTranscriptionsCreate } },
  })),
  toFile: jest.fn().mockResolvedValue('file-handle'),
}));

/**
 * Extraction seam. `mockMessagesCreate` keeps the provider-shaped
 * request/response these tests were written against; the injected
 * LlmCompletionService translates at the edge. Which model runs, and the usage
 * row it produces, belong to that service and are covered by its own spec —
 * what matters here is the tenant gate, the failure path, and the field
 * coercion.
 */
const llmCompletion = {
  complete: jest.fn(async (request: any) => {
    const response = await mockMessagesCreate({
      system: request.system,
      messages: [{ role: 'user', content: request.prompt }],
    });
    const block = response?.content?.[0];
    return {
      text: (block?.type === 'text' ? block.text : '').trim(),
      provider: 'openai',
      model: 'gpt-test',
      source: 'tier',
      usage: { inputTokens: 0, outputTokens: 0 },
      // Provider-shaped stop reason, mapped the way the adapters map it.
      stopReason: response?.stop_reason ?? 'end_turn',
    };
  }),
};

const mockLogger = {
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
  debug: jest.fn(),
};

describe('VoiceNoteService', () => {
  let service: VoiceNoteService;
  let settingsService: { getScribeVoiceNoteEnabled: jest.Mock };

  const audio = {
    buffer: Buffer.from('fake-audio'),
    mimetype: 'audio/webm',
    size: 10,
  } as Express.Multer.File;

  beforeEach(async () => {
    settingsService = { getScribeVoiceNoteEnabled: jest.fn() };
    jest.spyOn(LoggerService, 'getInstance').mockReturnValue(mockLogger as any);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        VoiceNoteService,
        {
          provide: AppConfigService,
          useValue: {
            openai: { apiKey: 'test-key', transcriptionModel: 'whisper-1' },
            anthropic: { apiKey: 'test-key', autofillModel: 'claude-test' },
          },
        },
        {
          provide: PromptSharedService,
          useValue: {
            getPromptContent: jest.fn().mockResolvedValue('prompt'),
            // The service reads its templates through getPromptByCode; without
            // it on the mock, every extraction test dies on a TypeError inside
            // buildSystemPrompt rather than on the behaviour under test.
            getPromptByCode: jest
              .fn()
              .mockResolvedValue('prompt {{transcript}}'),
          },
        },
        { provide: SettingsService, useValue: settingsService },
        { provide: LlmCompletionService, useValue: llmCompletion },
      ],
    }).compile();

    service = module.get<VoiceNoteService>(VoiceNoteService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('generateFromAudio tenant gate', () => {
    it('throws when scribe voice note is disabled for the tenant', async () => {
      settingsService.getScribeVoiceNoteEnabled.mockResolvedValue(false);

      await expect(service.generateFromAudio(audio, undefined)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('does not reach the billable providers when disabled', async () => {
      settingsService.getScribeVoiceNoteEnabled.mockResolvedValue(false);

      await expect(service.generateFromAudio(audio, undefined)).rejects.toThrow(
        /not switched on for your organisation/i,
      );

      // The whole point of the guard: no Whisper call, no Anthropic call.
      expect(mockTranscriptionsCreate).not.toHaveBeenCalled();
      expect(mockMessagesCreate).not.toHaveBeenCalled();
    });

    it('transcribes when scribe voice note is enabled', async () => {
      settingsService.getScribeVoiceNoteEnabled.mockResolvedValue(true);
      mockTranscriptionsCreate.mockResolvedValue({ text: '  hello there  ' });

      const result = await service.generateFromAudio(audio, undefined);

      expect(mockTranscriptionsCreate).toHaveBeenCalled();
      expect(result.transcript).toBe('hello there');
      // No fields requested, so extraction is skipped entirely.
      expect(result.values).toEqual([]);
      expect(mockMessagesCreate).not.toHaveBeenCalled();
    });

    it('checks the toggle before validating the audio payload', async () => {
      settingsService.getScribeVoiceNoteEnabled.mockResolvedValue(false);

      // An empty upload would normally be a 400; the tenant gate wins.
      await expect(
        service.generateFromAudio(undefined, undefined),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('WAV chunking for long dictations', () => {
    /** A minimal, valid mono 16-bit PCM WAV buffer of the given duration. */
    function buildWav(seconds: number, sampleRate = 16000): Buffer {
      const blockAlign = 2; // mono, 16-bit
      const dataLength = Math.round(sampleRate * seconds) * blockAlign;
      const header = Buffer.alloc(44);
      header.write('RIFF', 0, 'ascii');
      header.writeUInt32LE(36 + dataLength, 4);
      header.write('WAVE', 8, 'ascii');
      header.write('fmt ', 12, 'ascii');
      header.writeUInt32LE(16, 16);
      header.writeUInt16LE(1, 20);
      header.writeUInt16LE(1, 22);
      header.writeUInt32LE(sampleRate, 24);
      header.writeUInt32LE(sampleRate * blockAlign, 28);
      header.writeUInt16LE(blockAlign, 32);
      header.writeUInt16LE(16, 34);
      header.write('data', 36, 'ascii');
      header.writeUInt32LE(dataLength, 40);
      return Buffer.concat([header, Buffer.alloc(dataLength)]);
    }

    beforeEach(() => {
      settingsService.getScribeVoiceNoteEnabled.mockResolvedValue(true);
    });

    it('sends one request for a WAV no longer than the chunk size', async () => {
      const shortWav = {
        buffer: buildWav(30),
        mimetype: 'audio/wav',
        size: 1,
      } as Express.Multer.File;
      mockTranscriptionsCreate.mockResolvedValue({ text: 'a short note' });

      const result = await service.generateFromAudio(shortWav, undefined);

      expect(mockTranscriptionsCreate).toHaveBeenCalledTimes(1);
      expect(result.transcript).toBe('a short note');
    });

    it('splits a long WAV into multiple transcription requests and stitches the results in order', async () => {
      // 10 minutes at the 240s chunk size used in the service: 3 chunks (4m, 4m, 2m).
      const longWav = {
        buffer: buildWav(600),
        mimetype: 'audio/wav',
        size: 100,
      } as Express.Multer.File;
      let call = 0;
      const chunkTexts = ['first part', 'second part', 'third part'];
      mockTranscriptionsCreate.mockImplementation(async () => ({
        text: chunkTexts[call++],
      }));

      const result = await service.generateFromAudio(longWav, undefined);

      expect(mockTranscriptionsCreate).toHaveBeenCalledTimes(3);
      expect(result.transcript).toBe('first part second part third part');
    });

    it('transcribes chunks concurrently and stitches them in chunk order even when they resolve out of order', async () => {
      // A sequential await-per-chunk loop made a long dictation's total
      // latency scale with its chunk count (each an extra full OpenAI
      // round-trip) — long enough to exceed the mobile client's receive
      // timeout and surface as "no summary generated" for exactly the long
      // dictations this chunking exists to fix.
      //
      // This checks concurrency structurally, not by wall clock: a 50ms
      // elapsed-time bound here took 51ms on a loaded CI runner and failed a
      // production release. Each request is held open until the next
      // macrotask, so every request already in flight at that point was
      // issued without waiting for an earlier one. A concurrent
      // implementation has all three in flight together; a sequential one
      // never has more than one. The held requests are then released last
      // chunk first, so an implementation that stitched results as they
      // arrive, rather than by chunk position, would reorder the transcript.
      const longWav = {
        buffer: buildWav(600),
        mimetype: 'audio/wav',
        size: 100,
      } as Express.Multer.File;
      const chunkTexts = ['first part', 'second part', 'third part'];
      const held: Array<{ index: number; resolve: () => void }> = [];
      const resolvedOrder: number[] = [];
      let callIndex = 0;
      let inFlight = 0;
      let maxInFlight = 0;
      const releaseHeldLastChunkFirst = () => {
        held
          .splice(0)
          .sort((a, b) => b.index - a.index)
          .forEach(({ resolve }) => resolve());
      };
      mockTranscriptionsCreate.mockImplementation(() => {
        const index = callIndex++;
        inFlight++;
        maxInFlight = Math.max(maxInFlight, inFlight);
        return new Promise((resolve) => {
          held.push({
            index,
            resolve: () => {
              inFlight--;
              resolvedOrder.push(index);
              resolve({ text: chunkTexts[index] });
            },
          });
          setImmediate(releaseHeldLastChunkFirst);
        });
      });

      const result = await service.generateFromAudio(longWav, undefined);

      expect(mockTranscriptionsCreate).toHaveBeenCalledTimes(3);
      expect(maxInFlight).toBe(3);
      expect(resolvedOrder).toEqual([2, 1, 0]);
      expect(result.transcript).toBe('first part second part third part');
    });

    it('does not chunk a long non-WAV (web) recording — a single request, same as before', async () => {
      // webm has no fixed-rate PCM layout to cut losslessly; chunking is WAV-only.
      const longWebm = {
        buffer: Buffer.alloc((30 * 1024 * 1024) / 10), // large, but format is webm
        mimetype: 'audio/webm',
        size: 100,
      } as Express.Multer.File;
      mockTranscriptionsCreate.mockResolvedValue({
        text: 'whole thing at once',
      });

      const result = await service.generateFromAudio(longWebm, undefined);

      expect(mockTranscriptionsCreate).toHaveBeenCalledTimes(1);
      expect(result.transcript).toBe('whole thing at once');
    });
  });

  describe('extraction failure', () => {
    const fields = JSON.stringify([
      { id: 'sessionSummary', label: 'Summary', type: 'multiline' },
    ]);

    beforeEach(() => {
      settingsService.getScribeVoiceNoteEnabled.mockResolvedValue(true);
      mockTranscriptionsCreate.mockResolvedValue({
        text: 'caller described trouble sleeping',
      });
    });

    it('returns the transcript alongside the failure instead of losing it', async () => {
      mockMessagesCreate.mockRejectedValue(new Error('anthropic exploded'));

      // The counsellor spoke this note once. A bare 500 would make them speak
      // it again, which is the bug this covers.
      await expect(
        service.generateFromAudio(audio, fields),
      ).rejects.toMatchObject({
        response: {
          errorCode: ErrorCode.VOICE_NOTE_EXTRACTION_FAILED,
          transcript: 'caller described trouble sleeping',
        },
      });
    });

    it('throws the typed exception the filter carries the transcript through', async () => {
      mockMessagesCreate.mockRejectedValue(new Error('anthropic exploded'));

      // CustomExceptionFilter builds the body from an allowlist and branches on
      // this class, so the type is load-bearing, not decoration.
      await expect(
        service.generateFromAudio(audio, fields),
      ).rejects.toBeInstanceOf(VoiceNoteExtractionFailedException);
    });

    it('uses the shipped default prompt when the store has no text', async () => {
      (service as any).promptSharedService.getPromptByCode.mockResolvedValue(
        null,
      );
      mockMessagesCreate.mockResolvedValue({
        content: [{ type: 'text', text: '{}' }],
      });

      await service.generateFromAudio(audio, fields);

      const request = mockMessagesCreate.mock.calls[0][0];
      expect(request.system).toContain('session-note fields');
      expect(request.messages[0].content).toContain(
        'caller described trouble sleeping',
      );
    });

    it('fails extraction, keeping the transcript, when a prompt has no text anywhere', async () => {
      const load = jest
        .spyOn(promptTemplateUtil, 'loadPromptTemplate')
        .mockRejectedValue(new Error('Prompt "x" has no text'));
      try {
        await expect(
          service.generateFromAudio(audio, fields),
        ).rejects.toMatchObject({
          response: {
            errorCode: ErrorCode.VOICE_NOTE_EXTRACTION_FAILED,
            transcript: 'caller described trouble sleeping',
          },
        });
        expect(mockMessagesCreate).not.toHaveBeenCalled();
      } finally {
        load.mockRestore();
      }
    });

    it('still succeeds normally when extraction works', async () => {
      mockMessagesCreate.mockResolvedValue({
        content: [
          { type: 'text', text: '{"sessionSummary":"Trouble sleeping."}' },
        ],
      });

      const result = await service.generateFromAudio(audio, fields);

      expect(result.transcript).toBe('caller described trouble sleeping');
      expect(result.values).toEqual([
        { id: 'sessionSummary', value: 'Trouble sleeping.' },
      ]);
    });

    it('asks for the long-dictation output budget', async () => {
      mockMessagesCreate.mockResolvedValue({
        content: [{ type: 'text', text: '{"sessionSummary":"ok"}' }],
      });

      await service.generateFromAudio(audio, fields);

      // On gpt-5 models reasoning tokens count against this cap. 4096 capped
      // gpt-5-mini on a 25-minute dictation and the note came back empty; the
      // largest observed spend on the current prompt is ~2,300 tokens.
      expect(llmCompletion.complete).toHaveBeenCalledWith(
        expect.objectContaining({
          taskId: 'voice-note-extract',
          maxTokens: 16384,
        }),
      );
    });

    it('logs why the model stopped on the extracted line', async () => {
      mockMessagesCreate.mockResolvedValue({
        content: [{ type: 'text', text: '{"sessionSummary":"ok"}' }],
        stop_reason: 'end_turn',
      });

      await service.generateFromAudio(audio, fields);

      expect(mockLogger.info).toHaveBeenCalledWith(
        expect.stringMatching(
          /\[VOICE_NOTE\] extracted model=gpt-test stopReason=end_turn requested=1 filled=1/,
        ),
      );
      expect(mockLogger.warn).not.toHaveBeenCalled();
    });

    it('warns when the output was cut by the token cap', async () => {
      // A capped reply is half a JSON object: it parses to nothing and the note
      // comes back empty, which without this line reads as "nothing to
      // extract" rather than "the budget was too small".
      mockMessagesCreate.mockResolvedValue({
        content: [{ type: 'text', text: '{"sessionSummary":"The caller' }],
        stop_reason: 'max_tokens',
      });

      const result = await service.generateFromAudio(audio, fields);

      expect(result.values).toEqual([]);
      expect(mockLogger.warn).toHaveBeenCalledWith(
        expect.stringMatching(
          /\[VOICE_NOTE\] extracted model=gpt-test stopReason=max_tokens .*truncated at maxTokens=16384/,
        ),
      );
      expect(mockLogger.info).not.toHaveBeenCalledWith(
        expect.stringMatching(/\[VOICE_NOTE\] extracted/),
      );
    });

    it('carries FEATURE_NOT_ENABLED on the disabled-tenant 403', async () => {
      settingsService.getScribeVoiceNoteEnabled.mockResolvedValue(false);

      // The client branches on this to say "ask an admin" rather than showing
      // the retry copy for a request that can never succeed.
      await expect(
        service.generateFromAudio(audio, fields),
      ).rejects.toMatchObject({
        response: { errorCode: ErrorCode.FEATURE_NOT_ENABLED },
      });
    });
  });

  describe('evidence gate', () => {
    const fields = JSON.stringify([
      { id: 'sessionSummary', label: 'Summary', type: 'multiline' },
      {
        id: 'riskSuicidalThoughts',
        label: 'Suicidal thoughts',
        type: 'boolean',
        options: ['Yes', 'No'],
      },
      {
        id: 'riskSuicidalPlan',
        label: 'Suicidal plan',
        type: 'boolean',
        options: ['Yes', 'No'],
      },
      {
        id: 'assessmentAffect',
        label: 'Affect',
        type: 'select',
        options: ['Congruent', 'Incongruent'],
      },
    ]);

    const extractedAs = (body: unknown) =>
      mockMessagesCreate.mockResolvedValue({
        content: [{ type: 'text', text: JSON.stringify(body) }],
      });

    beforeEach(() => {
      settingsService.getScribeVoiceNoteEnabled.mockResolvedValue(true);
      mockTranscriptionsCreate.mockResolvedValue({
        text:
          'The child shared that she often has thoughts of not being in this ' +
          'world anymore. Safety planning was completed.',
      });
    });

    it('keeps values whose evidence is in the transcript', async () => {
      extractedAs({
        sessionSummary: {
          value: '- Thoughts of not being in this world.',
          evidence: [
            'thoughts of not being in this world anymore',
            'Safety planning was completed',
          ],
        },
        riskSuicidalThoughts: {
          value: 'Yes',
          // Case, punctuation and curly quotes do not decide a match.
          evidence: '“She often has THOUGHTS of not being in this world…”',
        },
      });

      const result = await service.generateFromAudio(audio, fields);

      expect(result.values).toEqual([
        {
          id: 'sessionSummary',
          value: '- Thoughts of not being in this world.',
        },
        { id: 'riskSuicidalThoughts', value: 'Yes' },
      ]);
    });

    it('drops values the counsellor never said', async () => {
      // The 10-29 pattern: a "No" and an MSE pick with nothing behind them.
      extractedAs({
        riskSuicidalThoughts: {
          value: 'Yes',
          evidence: 'thoughts of not being in this world',
        },
        riskSuicidalPlan: { value: 'No', evidence: 'she denied having a plan' },
        assessmentAffect: { value: 'Congruent' },
      });

      const result = await service.generateFromAudio(audio, fields);

      expect(result.values).toEqual([
        { id: 'riskSuicidalThoughts', value: 'Yes' },
      ]);
      expect(mockLogger.info).toHaveBeenCalledWith(
        expect.stringMatching(/filled=1 unsupported=2 shape=evidence/),
      );
    });

    it('rejects a quote too short to mean anything', async () => {
      extractedAs({ riskSuicidalPlan: { value: 'No', evidence: 'the child' } });

      const result = await service.generateFromAudio(audio, fields);

      expect(result.values).toEqual([]);
    });

    it('accepts a quote that skips words with an ellipsis', async () => {
      extractedAs({
        riskSuicidalThoughts: {
          value: 'Yes',
          evidence: 'she often has thoughts ... Safety planning was completed',
        },
      });

      const result = await service.generateFromAudio(audio, fields);

      expect(result.values).toEqual([
        { id: 'riskSuicidalThoughts', value: 'Yes' },
      ]);
    });

    it('keeps a long field when one of its quotes is reworded or short', async () => {
      // 10-29 local run: a 24-quote summary was dropped whole because one
      // quote was the two-word heading "Objective observations".
      extractedAs({
        sessionSummary: {
          value: '- Thoughts of not being in this world.',
          evidence: [
            'The child shared that she often has thoughts',
            'Safety planning.',
            'The child said she wants to die',
          ],
        },
      });

      const result = await service.generateFromAudio(audio, fields);

      expect(result.values).toEqual([
        {
          id: 'sessionSummary',
          value: '- Thoughts of not being in this world.',
        },
      ]);
    });

    it('drops a field none of whose quotes is in the transcript', async () => {
      extractedAs({
        riskSuicidalPlan: {
          value: 'No',
          evidence: ['no plan was reported', 'the child', 'Safety planning'],
        },
      });

      const result = await service.generateFromAudio(audio, fields);

      expect(result.values).toEqual([]);
    });

    it('drops a plain value mixed into an evidence-shaped reply', async () => {
      extractedAs({
        riskSuicidalThoughts: {
          value: 'Yes',
          evidence: 'thoughts of not being in this world',
        },
        riskSuicidalPlan: 'No',
      });

      const result = await service.generateFromAudio(audio, fields);

      expect(result.values).toEqual([
        { id: 'riskSuicidalThoughts', value: 'Yes' },
      ]);
    });

    it('passes the pre-evidence shape through while that prompt is live', async () => {
      extractedAs({ riskSuicidalPlan: 'No', assessmentAffect: 'Congruent' });

      const result = await service.generateFromAudio(audio, fields);

      expect(result.values).toEqual([
        { id: 'riskSuicidalPlan', value: 'No' },
        { id: 'assessmentAffect', value: 'Congruent' },
      ]);
      expect(mockLogger.info).toHaveBeenCalledWith(
        expect.stringMatching(/unsupported=0 shape=legacy/),
      );
    });
  });

  describe('renderTemplate', () => {
    it('fills placeholders once and keeps a <name>…</name> delimiter', () => {
      const fn = (service as any).renderTemplate.bind(service);
      const tpl =
        'Fields: <fields>\n<transcript>\n{{transcript}}\n</transcript>';
      const out = fn(tpl, {
        fields: '[{"a":"<transcript>"}]',
        transcript: 'hi',
      });
      expect(out).toBe(
        'Fields: [{"a":"<transcript>"}]\n<transcript>\nhi\n</transcript>',
      );
    });
  });
});
