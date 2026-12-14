import {
  GatewayTimeoutException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { EventEmitter2 } from '@nestjs/event-emitter';
import axios from 'axios';
import { AiService } from '../ai.service';
import { PromptSharedService } from '../../../prompt/service/prompt-shared.service';
import { SkillExperimentRouterService } from '../../../skill-experiment/service/skill-experiment-router.service';
import { AppConfigService } from '../../../config/config.service';
import { LoggerService } from '../../../logger/logger.service';
import { AiUpstreamError } from '../../exception/ai-upstream.exception';
import { ErrorCode } from '../../../exception/error-code.enum';

// Mock external dependencies
jest.mock('axios');

const mockedAxios = axios as any;

describe('AiService', () => {
  let service: AiService;
  let eventEmitter: jest.Mocked<EventEmitter2>;
  let mockLogger: jest.Mocked<LoggerService>;
  let mockPromptSharedService: jest.Mocked<PromptSharedService>;
  let mockSkillExperiments: {
    assign: jest.Mock;
    record: jest.Mock;
  };

  const mockConfig = {
    ai: {
      apiUrl: 'https://test-ai-api.com',
      outboundApiKey: 'test-outbound-api-key',
    },
  };

  beforeEach(async () => {
    // Mock LoggerService
    mockLogger = {
      info: jest.fn(),
      error: jest.fn(),
      warn: jest.fn(),
      debug: jest.fn(),
    } as any;

    jest.spyOn(LoggerService, 'getInstance').mockReturnValue(mockLogger);

    const mockConfigService = {
      ai: mockConfig.ai,
    };

    const mockEventEmitter = {
      emit: jest.fn(),
    };
    mockPromptSharedService = {
      getPromptsByOptions: jest.fn().mockResolvedValue([]),
      getPromptsForRuntime: jest.fn(function (this: any, selector: unknown) {
        return this.getPromptsByOptions(selector);
      }),
    } as any;
    // No experiment is live unless a test says otherwise.
    mockSkillExperiments = {
      assign: jest.fn().mockResolvedValue(null),
      record: jest.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AiService,
        {
          provide: AppConfigService,
          useValue: mockConfigService,
        },
        {
          provide: EventEmitter2,
          useValue: mockEventEmitter,
        },
        {
          provide: PromptSharedService,
          useValue: mockPromptSharedService,
        },
        {
          provide: SkillExperimentRouterService,
          useValue: mockSkillExperiments,
        },
      ],
    }).compile();

    service = module.get<AiService>(AiService);
    eventEmitter = module.get(EventEmitter2);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('constructor', () => {
    it('should be defined', () => {
      expect(service).toBeDefined();
    });

    it('should set logger instance', () => {
      expect(LoggerService.getInstance).toHaveBeenCalledWith('AiService');
    });
  });

  describe('transcribeAudioFromBuffer', () => {
    it('should transcribe audio from buffer successfully', async () => {
      const mockBuffer = Buffer.from('audio data');
      const mockResponse = { data: { text: 'Transcribed text' } };

      mockedAxios.mockResolvedValue(mockResponse);

      const result = await service.transcribeAudioFromBuffer(mockBuffer);

      expect(mockedAxios).toHaveBeenCalledWith(
        expect.objectContaining({
          url: `${mockConfig.ai.apiUrl}/transcribe`,
          method: 'post',
          data: mockBuffer,
          headers: expect.objectContaining({ 'Content-Type': 'audio/webm' }),
        }),
      );
      expect(result).toBe('Transcribed text');
      expect(mockLogger.debug).toHaveBeenCalledWith(
        'Transcription received: Transcribed text',
      );
    });

    it('should handle transcription error', async () => {
      const mockBuffer = Buffer.from('audio data');
      const error = new Error('Transcription failed');

      mockedAxios.mockRejectedValue(error);

      await expect(
        service.transcribeAudioFromBuffer(mockBuffer),
      ).rejects.toThrow(ServiceUnavailableException);
      expect(mockLogger.error).toHaveBeenCalledWith(
        expect.stringContaining('errMsg=Transcription failed'),
        expect.anything(),
      );
    });
  });

  describe('checkWhatsAppCrisis with onLate (WA-A §0a)', () => {
    afterEach(() => jest.useRealTimers());

    it('times the turn out at 6 s, keeps listening, and hands a late verdict to onLate', async () => {
      jest.useFakeTimers();
      const verdict = { is_crisis: true, confidence: 0.9, signal: 'end it' };
      // Each request answers at 9 s, or is cut off at its own timeout as axios cuts it.
      const post = jest
        .spyOn(service as any, 'postKnowledge')
        .mockImplementation(
          (...args: unknown[]) =>
            new Promise((resolve, reject) => {
              const { timeoutMs } = args[2] as { timeoutMs: number };
              if (timeoutMs < 9_000) {
                setTimeout(
                  () =>
                    reject(
                      new AiUpstreamError(
                        'timeout',
                        ErrorCode.AI_SERVICE_TIMEOUT,
                      ),
                    ),
                  timeoutMs,
                );
              } else {
                setTimeout(() => resolve(verdict), 9_000);
              }
            }),
        );
      const onLate = jest.fn();
      const check = service.checkWhatsAppCrisis({ message: 'x' } as never, {
        onLate,
      });
      const outcome = check.then(
        () => 'resolved',
        (error: Error) => error.name,
      );
      await jest.advanceTimersByTimeAsync(6_000);
      expect(await outcome).toBe('AiUpstreamError');
      expect(onLate).not.toHaveBeenCalled();
      await jest.advanceTimersByTimeAsync(3_000);
      expect(onLate).toHaveBeenCalledWith(verdict);
      // 11 Dec: the first request listens for up to 36 s; the hedge started at 3 s has only what
      // is left of the 6 s, so nothing is paid for after the budget.
      expect(post).toHaveBeenCalledTimes(2);
      expect((post.mock.calls[0][2] as { timeoutMs: number }).timeoutMs).toBe(
        36_000,
      );
      expect((post.mock.calls[1][2] as { timeoutMs: number }).timeoutMs).toBe(
        3_000,
      );
    });

    it('resolves as before when the verdict comes in time', async () => {
      const verdict = { is_crisis: false, confidence: 0.1, signal: '' };
      jest.spyOn(service as any, 'postKnowledge').mockResolvedValue(verdict);
      const onLate = jest.fn();
      await expect(
        service.checkWhatsAppCrisis({ message: 'x' } as never, { onLate }),
      ).resolves.toEqual(verdict);
      expect(onLate).not.toHaveBeenCalled();
    });
  });

  describe('checkWhatsAppCrisis hedge (11 Dec)', () => {
    afterEach(() => jest.useRealTimers());

    const atRisk = {
      is_crisis: true,
      level: 'at_risk',
      confidence: 0.9,
      signal: 'x',
      failed: false,
    };
    const failedVerdict = {
      is_crisis: false,
      confidence: 0,
      signal: '',
      failed: true,
    };

    /**
     * ally-ai answering each request after `ms`, or cut off at the request's own timeout as axios
     * cuts it (a retryable timeout).
     */
    const answersAfter = (
      plan: { ms: number; verdict?: unknown; error?: Error }[],
    ) => {
      let call = 0;
      return jest
        .spyOn(service as any, 'postKnowledge')
        .mockImplementation((...args: unknown[]) => {
          const { timeoutMs } = args[2] as { timeoutMs: number };
          const step = plan[Math.min(call++, plan.length - 1)];
          return new Promise((resolve, reject) => {
            if (step.ms > timeoutMs) {
              setTimeout(
                () =>
                  reject(
                    new AiUpstreamError(
                      `timeout of ${timeoutMs}ms exceeded`,
                      ErrorCode.AI_SERVICE_TIMEOUT,
                    ),
                  ),
                timeoutMs,
              );
            } else {
              setTimeout(
                () => (step.error ? reject(step.error) : resolve(step.verdict)),
                step.ms,
              );
            }
          });
        });
    };
    const outcomeOf = (check: Promise<unknown>) =>
      check.then(
        (verdict) => ({ verdict }),
        (error: Error) => ({ error: error.name }),
      );
    const timeoutOf = (post: jest.SpyInstance, call: number) =>
      (post.mock.calls[call][2] as { timeoutMs: number }).timeoutMs;

    it('10 Dec replay: ally-ai answered failed at 3.5 s and the retry got ~2.4 s; the hedge from 3 s answers in time', async () => {
      jest.useFakeTimers();
      // Before: the retry started at 3.62 s with 2.28 s left and timed out, so a Tamil crisis
      // message was answered as if the check had failed. Its second request takes 2.8 s.
      const post = answersAfter([
        { ms: 3_520, verdict: failedVerdict },
        { ms: 2_800, verdict: atRisk },
      ]);
      const outcome = outcomeOf(
        service.checkWhatsAppCrisis({ message: 'x' } as never),
      );
      await jest.advanceTimersByTimeAsync(6_000);
      expect(await outcome).toEqual({ verdict: atRisk });
      expect(post).toHaveBeenCalledTimes(2);
      expect(timeoutOf(post, 1)).toBe(3_000);
    });

    it('a verdict in time uses one request', async () => {
      jest.useFakeTimers();
      const post = answersAfter([{ ms: 1_500, verdict: atRisk }]);
      const outcome = outcomeOf(
        service.checkWhatsAppCrisis({ message: 'x' } as never),
      );
      await jest.advanceTimersByTimeAsync(1_500);
      expect(await outcome).toEqual({ verdict: atRisk });
      expect(post).toHaveBeenCalledTimes(1);
    });

    it('a slow first verdict still wins when it comes before the hedge', async () => {
      jest.useFakeTimers();
      const post = answersAfter([
        { ms: 4_500, verdict: atRisk },
        { ms: 5_000, verdict: { ...atRisk, is_crisis: false, level: 'none' } },
      ]);
      const outcome = outcomeOf(
        service.checkWhatsAppCrisis({ message: 'x' } as never),
      );
      await jest.advanceTimersByTimeAsync(4_500);
      expect(await outcome).toEqual({ verdict: atRisk });
      expect(post).toHaveBeenCalledTimes(2);
    });

    it('a fast failure is asked again at once, with what is left of the 6 s', async () => {
      jest.useFakeTimers();
      const post = answersAfter([
        {
          ms: 200,
          error: new AiUpstreamError(
            'connection reset',
            ErrorCode.AI_SERVICE_UNAVAILABLE,
          ),
        },
        { ms: 1_000, verdict: atRisk },
      ]);
      const outcome = outcomeOf(
        service.checkWhatsAppCrisis({ message: 'x' } as never),
      );
      await jest.advanceTimersByTimeAsync(1_300);
      expect(await outcome).toEqual({ verdict: atRisk });
      expect(post).toHaveBeenCalledTimes(2);
      expect(timeoutOf(post, 1)).toBe(5_700);
    });

    it('a refused request is not asked again', async () => {
      jest.useFakeTimers();
      const post = answersAfter([
        {
          ms: 100,
          error: new AiUpstreamError(
            'bad request',
            ErrorCode.AI_REQUEST_REJECTED,
          ),
        },
      ]);
      const outcome = outcomeOf(
        service.checkWhatsAppCrisis({ message: 'x' } as never),
      );
      await jest.advanceTimersByTimeAsync(100);
      expect(await outcome).toEqual({ error: 'AiUpstreamError' });
      expect(post).toHaveBeenCalledTimes(1);
    });

    it('with no answer the check fails at 6 s, never later', async () => {
      jest.useFakeTimers();
      const post = answersAfter([{ ms: 9_000, verdict: atRisk }]);
      const outcome = outcomeOf(
        service.checkWhatsAppCrisis({ message: 'x' } as never),
      );
      await jest.advanceTimersByTimeAsync(6_000);
      expect(await outcome).toEqual({ error: 'AiUpstreamError' });
      expect(post).toHaveBeenCalledTimes(2);
    });

    it('two failed verdicts give a failed verdict, as one did before', async () => {
      jest.useFakeTimers();
      answersAfter([
        { ms: 3_520, verdict: failedVerdict },
        { ms: 2_000, verdict: failedVerdict },
      ]);
      const outcome = outcomeOf(
        service.checkWhatsAppCrisis({ message: 'x' } as never),
      );
      await jest.advanceTimersByTimeAsync(5_000);
      expect(await outcome).toEqual({ verdict: failedVerdict });
    });
  });

  describe('getNudge', () => {
    const mockChatHistory = [
      { role: 'user', content: 'Hello' },
      { role: 'assistant', content: 'Hi there!' },
    ];

    it('should get nudge successfully', async () => {
      const mockResponse = { data: { nudge: 'Test nudge', confidence: 0.8 } };
      (mockedAxios as any).mockResolvedValue(mockResponse);

      const result = await service.getNudge('New message', mockChatHistory);

      expect(mockedAxios).toHaveBeenCalled();
      expect(result).toEqual(mockResponse.data);
    });

    it("sends the nudge prompt's live text with the request", async () => {
      mockPromptSharedService.getPromptsByOptions.mockResolvedValue([
        { promptCode: 'ally_ai_nudge_nudge', prompt: 'Live nudge.' },
      ] as any);
      (mockedAxios as any).mockResolvedValue({ data: { nudge: 'x' } });

      await service.getNudge('New message', mockChatHistory);

      expect(mockPromptSharedService.getPromptsByOptions).toHaveBeenCalledWith({
        promptCode: ['ally_ai_nudge_nudge'],
      });
      const body = (mockedAxios as any).mock.calls[0][0].data;
      expect(body.prompts.ally_ai_nudge_nudge.prompt).toBe('Live nudge.');
    });

    it('should return early when apiUrl is not configured', async () => {
      const serviceWithoutUrl = new AiService(
        { ai: { ...mockConfig.ai, apiUrl: '' } } as any,
        eventEmitter,
        mockPromptSharedService,
        mockSkillExperiments as any,
      );

      const result = await serviceWithoutUrl.getNudge(
        'New message',
        mockChatHistory,
      );

      expect(result).toBeUndefined();
      expect(mockedAxios).not.toHaveBeenCalled();
    });

    it('should fail loudly on a nudge request error, not return a false-success empty object', async () => {
      // Previously this swallowed the failure and resolved {} — indistinguishable
      // from "no nudge needed" on the wire. Fixed to fail loudly like enhance().
      const error = new Error('Nudge failed');
      (mockedAxios as any).mockRejectedValue(error);

      await expect(
        service.getNudge('New message', mockChatHistory),
      ).rejects.toThrow(ServiceUnavailableException);
      expect(mockLogger.error).toHaveBeenCalledWith(
        expect.stringContaining('AI Request FAIL'),
        expect.anything(),
      );
      expect(mockLogger.error).toHaveBeenCalledWith(
        expect.stringContaining('errMsg=Nudge failed'),
        expect.anything(),
      );
      expect(eventEmitter.emit).toHaveBeenCalledWith(
        'exception',
        expect.objectContaining({
          type: 'AI Request Error',
        }),
      );
    });
  });

  describe('getPromptOverrides keys', () => {
    it('sends every ally-ai prompt under the full code ally-ai reads, plus the legacy key', async () => {
      mockPromptSharedService.getPromptsByOptions.mockResolvedValue([
        { promptCode: 'ally_ai_scenario_scenario_evaluation', prompt: 'A' },
        { promptCode: 'ally_ai_summary_summary', prompt: 'B' },
      ] as any);

      const overrides = await (service as any).getPromptOverrides();

      expect(overrides['ally_ai_scenario_scenario_evaluation'].prompt).toBe(
        'A',
      );
      expect(overrides['scenario/scenario/evaluation'].prompt).toBe('A');
      expect(overrides['summary/summary'].prompt).toBe('B');
      // Not only connected skills: the Skills Store is the source of truth
      // for every prompt, so every live version must reach ally-ai.
      expect(overrides['ally_ai_summary_summary'].prompt).toBe('B');
    });
  });

  describe('generateSummaryAndTags', () => {
    const mockMessages = [
      { role: 'user', content: 'Hello' },
      { role: 'assistant', content: 'Hi there!' },
    ];

    it('should generate summary and tags successfully', async () => {
      const mockResponse = {
        data: {
          summary: 'Generated summary',
          tags: ['greeting', 'conversation'],
          sentiment: 'positive',
        },
      };
      (mockedAxios as any).mockResolvedValue(mockResponse);

      const result = await service.generateSummaryAndTags(mockMessages);

      expect(mockedAxios).toHaveBeenCalled();
      expect(result).toEqual(mockResponse.data);
    });

    it('should handle summary generation error gracefully', async () => {
      const error = new Error('Summary failed');
      (mockedAxios as any).mockRejectedValue(error);

      // This method catches errors and returns undefined
      const result = await service.generateSummaryAndTags(mockMessages);

      expect(result).toBeUndefined();
      expect(mockLogger.error).toHaveBeenCalledWith(
        expect.stringContaining('AI Service Error: Summary failed'),
      );
    });
  });

  describe('generateTagPositivityRatings', () => {
    const mockTags = ['positive', 'helpful', 'supportive'];

    it('should generate tag positivity ratings successfully', async () => {
      const mockResponse = {
        data: {
          ratings: { positive: 0.9, helpful: 0.8, supportive: 0.85 },
          overall_score: 0.85,
        },
      };
      (mockedAxios as any).mockResolvedValue(mockResponse);

      const result = await service.generateTagPositivityRatings(mockTags);

      expect(mockedAxios).toHaveBeenCalled();
      expect(result).toEqual(mockResponse.data);
    });

    it('should handle tag rating error gracefully', async () => {
      const error = new Error('Tag rating failed');
      (mockedAxios as any).mockRejectedValue(error);

      // This method returns {} on error (doesn't throw)
      const result = await service.generateTagPositivityRatings(mockTags);

      expect(result).toEqual({});
      expect(mockLogger.error).toHaveBeenCalledWith(
        expect.stringContaining('errMsg=Tag rating failed'),
        expect.anything(),
      );
    });
  });

  describe('addReferenceDocument', () => {
    const mockDocument = {
      document_id: 'doc-123',
      heading: 'Test Document',
      category: 'guide',
      content: 'Document content',
      tenant_id: 'tenant-1',
    };

    it('should add reference document successfully', async () => {
      const mockResponse = {
        data: {
          id: 'doc-123',
          status: 'created',
        },
      };
      (mockedAxios as any).mockResolvedValue(mockResponse);

      const result = await service.addReferenceDocument(mockDocument);

      expect(mockedAxios).toHaveBeenCalled();
      expect(result).toEqual(mockResponse.data);
    });

    it('should handle add document error by throwing', async () => {
      const error = new Error('Add document failed');
      (mockedAxios as any).mockRejectedValue(error);

      // This method throws the error since throwError = true
      await expect(service.addReferenceDocument(mockDocument)).rejects.toThrow(
        'Add document failed',
      );
      expect(mockLogger.error).toHaveBeenCalledWith(
        expect.stringContaining('errMsg=Add document failed'),
        expect.anything(),
      );
    });
  });

  describe('transcribeAudioAndSummarize', () => {
    const mockRequest = {
      presigned_url: 'https://example.com/audio.wav',
      chat_id: 123,
      sample_rate: 44100,
    };

    it('should transcribe and summarize audio successfully', async () => {
      const mockResponse = {
        data: {
          transcript: 'Transcribed text',
          summary: 'Summary text',
          confidence: 0.95,
        },
      };
      (mockedAxios as any).mockResolvedValue(mockResponse);

      const result = await service.transcribeAudioAndSummarize(mockRequest);

      expect(mockedAxios).toHaveBeenCalled();
      expect(result).toEqual(mockResponse.data);
    });

    it('should handle transcribe and summarize error gracefully', async () => {
      const error = new Error('Transcribe and summarize failed');
      (mockedAxios as any).mockRejectedValue(error);

      // This method returns {} on error (doesn't throw)
      const result = await service.transcribeAudioAndSummarize(mockRequest);

      expect(result).toEqual({});
      expect(mockLogger.error).toHaveBeenCalledWith(
        expect.stringContaining('errMsg=Transcribe and summarize failed'),
        expect.anything(),
      );
    });
  });

  describe('enhance', () => {
    const mockSummary = 'Original summary text';

    it('should enhance summary successfully', async () => {
      const mockResponse = {
        data: {
          enhanced_content: 'Enhanced summary text',
        },
      };
      (mockedAxios as any).mockResolvedValue(mockResponse);

      const result = await service.enhance(mockSummary);

      expect(mockedAxios).toHaveBeenCalled();
      expect(result).toEqual(mockResponse.data);
    });

    it('should cap the request timeout well below the 5-minute default', async () => {
      (mockedAxios as any).mockResolvedValue({
        data: { enhanced_content: 'Enhanced summary text' },
      });

      await service.enhance(mockSummary);

      expect(mockedAxios).toHaveBeenCalledWith(
        expect.objectContaining({ timeout: 45_000 }),
      );
    });

    // The counsellor is waiting on the wand: a swallowed failure used to return
    // {} with a 200, so the button silently did nothing.
    it('should throw ServiceUnavailable when the AI service errors', async () => {
      const error = new Error('Enhance failed');
      (mockedAxios as any).mockRejectedValue(error);

      await expect(service.enhance(mockSummary)).rejects.toThrow(
        ServiceUnavailableException,
      );
      expect(mockLogger.error).toHaveBeenCalledWith(
        expect.stringContaining('errMsg=Enhance failed'),
        expect.anything(),
      );
    });

    it('should throw ServiceUnavailable on a 200 with no enhanced_content', async () => {
      (mockedAxios as any).mockResolvedValue({ data: {} });

      await expect(service.enhance(mockSummary)).rejects.toThrow(
        ServiceUnavailableException,
      );
      expect(mockLogger.error).toHaveBeenCalledWith(
        expect.stringContaining('enhance returned no enhanced_content'),
      );
    });
  });

  describe('makeRequest', () => {
    it('should redact request data in error logs when redactBody is true', async () => {
      jest.setTimeout(45000);
      const error = new Error('Test error');
      mockedAxios.mockRejectedValue(error);
      const requestData = {
        question: 'this is a sensitive question',
        session_id: '123',
        organisation_id: '456',
        audience: { include_global: true },
      };

      await expect(
        service.answerKnowledgeQuestion(requestData),
      ).rejects.toThrow();

      const failLogs = mockLogger.error.mock.calls.filter((call) =>
        call[0].includes('AI Request FAIL'),
      );
      expect(failLogs.length).toBeGreaterThan(0);

      const unredactedLogFound = failLogs.some((call) =>
        call[0].includes(requestData.question),
      );
      expect(unredactedLogFound).toBe(false);

      const redactedLogFound = failLogs.some((call) =>
        call[0].includes('redacted'),
      );
      expect(redactedLogFound).toBe(true);
    });
  });

  describe('Error Handling', () => {
    it('should handle network errors', async () => {
      const networkError = { code: 'ENOTFOUND', message: 'Network error' };
      mockedAxios.mockRejectedValue(networkError);

      const mockBuffer = Buffer.from('audio data');
      await expect(
        service.transcribeAudioFromBuffer(mockBuffer),
      ).rejects.toThrow(ServiceUnavailableException);
      expect(mockLogger.error).toHaveBeenCalledWith(
        expect.stringContaining('errMsg=Network error'),
        undefined,
      );
    });

    it('should handle timeout errors', async () => {
      const timeoutError = { code: 'ECONNABORTED', message: 'timeout' };
      mockedAxios.mockRejectedValue(timeoutError);

      const mockBuffer = Buffer.from('audio data');
      await expect(
        service.transcribeAudioFromBuffer(mockBuffer),
      ).rejects.toThrow(GatewayTimeoutException);
      expect(mockLogger.error).toHaveBeenCalledWith(
        expect.stringContaining('errMsg=timeout'),
        undefined,
      );
    });

    it('should emit exception events for axios errors in makeRequest', async () => {
      const timeoutError = { code: 'ECONNABORTED', message: 'timeout' };
      (mockedAxios as any).mockRejectedValue(timeoutError);

      const mockMessages = [{ role: 'user', content: 'test' }];
      const result = await service.generateSummaryAndTags(mockMessages);

      expect(result).toBeUndefined();
      expect(mockLogger.error).toHaveBeenCalled();
      expect(eventEmitter.emit).toHaveBeenCalledWith(
        'exception',
        expect.objectContaining({
          type: 'AI Request Error',
          message: expect.stringContaining('timeout'),
        }),
      );
    });
  });

  describe('Configuration Edge Cases', () => {
    it('should handle missing API URL', async () => {
      const serviceWithoutUrl = new AiService(
        { ai: { ...mockConfig.ai, apiUrl: '' } } as any,
        eventEmitter,
        mockPromptSharedService,
        mockSkillExperiments as any,
      );

      const mockChatHistory = [{ role: 'user', content: 'test' }];
      const result = await serviceWithoutUrl.getNudge('test', mockChatHistory);

      expect(result).toBeUndefined();
    });

    it('should handle missing outbound API key', async () => {
      const serviceWithoutKey = new AiService(
        { ai: { ...mockConfig.ai, outboundApiKey: '' } } as any,
        eventEmitter,
        mockPromptSharedService,
        mockSkillExperiments as any,
      );

      expect(serviceWithoutKey).toBeDefined();
    });
  });

  describe('Logging and Debugging', () => {
    it('should log requests and responses', async () => {
      const mockResponse = { data: { result: 'test' } };
      (mockedAxios as any).mockResolvedValue(mockResponse);

      const mockMessages = [{ role: 'user', content: 'test' }];
      await service.generateSummaryAndTags(mockMessages);

      expect(mockLogger.debug).toHaveBeenCalledWith(
        expect.stringContaining('AI Request BODY'),
      );
      expect(mockLogger.debug).toHaveBeenCalledWith(
        expect.stringContaining('AI Response BODY'),
      );
    });

    it('should log errors with execution ID', async () => {
      const error = new Error('Test error');
      (mockedAxios as any).mockRejectedValue(error);

      const mockMessages = [{ role: 'user', content: 'test' }];
      await service.generateSummaryAndTags(mockMessages);

      expect(mockLogger.error).toHaveBeenCalledWith(
        expect.stringContaining('AI Service Error: Test error'),
      );
    });
  });

  describe('scenario report trigger and cancel', () => {
    const request = {
      prompt: 'helper prompt',
      turns: 5,
      language: 'en',
      scenario_id: 10,
      report_id: 'report-uuid-1',
      metadata: {},
    } as any;

    it('treats any 2xx as started, including ai-learn reporting a duplicate report_id', async () => {
      mockedAxios.mockResolvedValue({
        status: 200,
        data: { report_id: 'report-uuid-1', status: 'already_running' },
      });

      await expect(
        service.triggerScenarioReportGenerate(request),
      ).resolves.toBeUndefined();
      expect(mockedAxios).toHaveBeenCalledTimes(1);
    });

    // Why ai-learn has to dedupe: when a first attempt's response is lost
    // after ai-learn accepted it, the retry asks for the same report again.
    it('resends the same report_id when it retries', async () => {
      mockedAxios
        .mockRejectedValueOnce(
          Object.assign(new Error('socket hang up'), { code: 'ECONNRESET' }),
        )
        .mockResolvedValueOnce({ status: 202, data: {} });

      await service.triggerScenarioReportGenerate(request);

      expect(mockedAxios).toHaveBeenCalledTimes(2);
      expect(mockedAxios.mock.calls[0][0].data.report_id).toBe('report-uuid-1');
      expect(mockedAxios.mock.calls[1][0].data.report_id).toBe('report-uuid-1');
    });

    it('sends cancel with a short timeout and never throws', async () => {
      mockedAxios.mockRejectedValue(
        Object.assign(new Error('timeout of 10000ms exceeded'), {
          code: 'ECONNABORTED',
        }),
      );

      await expect(
        service.triggerScenarioReportCancel('report-uuid-1'),
      ).resolves.toBeUndefined();
      expect(mockedAxios).toHaveBeenCalledWith(
        expect.objectContaining({
          method: 'post',
          url: expect.stringContaining(
            'api/v1/scenario-report/cancel/report-uuid-1',
          ),
          timeout: 10_000,
        }),
      );
    });
  });

  describe('getPromptOverrides', () => {
    it('asks the store for exactly the codes the request needs', async () => {
      mockPromptSharedService.getPromptsByOptions.mockResolvedValueOnce([
        {
          promptCode: 'ally_ai_summary_summary',
          prompt: 'Live.',
          version: 4,
          contentHash: 'abc123',
        },
      ] as any);

      const map = await service.getPromptOverrides(['ally_ai_summary_summary']);

      expect(mockPromptSharedService.getPromptsForRuntime).toHaveBeenCalledWith(
        {
          promptCode: ['ally_ai_summary_summary'],
        },
      );
      expect(map['ally_ai_summary_summary']).toEqual(
        expect.objectContaining({
          prompt: 'Live.',
          version: 4,
          contentHash: 'abc123',
        }),
      );
    });

    it('throws rather than answer with an empty map when the store has nothing to give', async () => {
      mockPromptSharedService.getPromptsByOptions.mockRejectedValue(
        new Error('The prompt store could not be read: down'),
      );

      await expect(service.getPromptOverrides()).rejects.toThrow(
        'ally-ai was not called',
      );
    });
  });

  describe('the Agents v2 runtime', () => {
    const body = {
      question: 'a question',
      audience: { unrestricted: true },
      conversation_id: 'conv-1',
      run_id: 'run-1',
      runtime_version: 'v2' as const,
    };
    const status = (code: number) =>
      Object.assign(new Error(`Request failed with status code ${code}`), {
        response: { status: code, data: { detail: 'x' }, headers: {} },
      });

    it('posts to /agent/run once, waiting its cap (38 s) plus 5 s, and no retry', async () => {
      mockedAxios.mockRejectedValue(status(502));
      await expect(service.runAgent(body)).rejects.toMatchObject({
        upstreamStatus: 502,
      });
      expect(mockedAxios).toHaveBeenCalledTimes(1);
      expect(mockedAxios.mock.calls[0][0]).toMatchObject({
        url: 'https://test-ai-api.com/api/v1/agent/run',
        timeout: 43_000,
      });
    });

    it("leaves Slack to the engine's throttled alert when /agent/run fails", async () => {
      mockedAxios.mockRejectedValue(status(404));
      await expect(service.runAgent(body)).rejects.toThrow();
      expect(eventEmitter.emit).not.toHaveBeenCalledWith(
        'exception',
        expect.anything(),
      );
    });

    it('still alerts on every other failed ally-ai call, as before', async () => {
      mockedAxios.mockRejectedValue(status(400));
      await expect(service.answerKnowledgeQuestion(body)).rejects.toThrow();
      expect(eventEmitter.emit).toHaveBeenCalledWith(
        'exception',
        expect.objectContaining({ type: 'AI Request Error' }),
      );
    });

    describe('answerKnowledgeQuestionWithin', () => {
      it('caps the attempt at the budget that is left', async () => {
        mockedAxios.mockResolvedValue({
          status: 200,
          data: { intent: 'answer' },
        });
        await service.answerKnowledgeQuestionWithin(body, 12_000);
        expect(mockedAxios.mock.calls[0][0]).toMatchObject({
          url: 'https://test-ai-api.com/api/v1/knowledge-agent/answer',
        });
        expect(mockedAxios.mock.calls[0][0].timeout).toBeLessThanOrEqual(
          12_000,
        );
        expect(mockedAxios.mock.calls[0][0].timeout).toBeGreaterThan(11_000);
      });

      it('never waits longer than the answer call would', async () => {
        mockedAxios.mockResolvedValue({
          status: 200,
          data: { intent: 'answer' },
        });
        await service.answerKnowledgeQuestionWithin(body, 40_000);
        expect(mockedAxios.mock.calls[0][0].timeout).toBe(25_000);
      });

      it('retries a fast transient failure once', async () => {
        mockedAxios
          .mockRejectedValueOnce(status(502))
          .mockResolvedValueOnce({ status: 200, data: { intent: 'answer' } });
        await expect(
          service.answerKnowledgeQuestionWithin(body, 40_000),
        ).resolves.toEqual({ intent: 'answer' });
        expect(mockedAxios).toHaveBeenCalledTimes(2);
      });

      it('does not retry a request ally-ai will refuse again', async () => {
        mockedAxios.mockRejectedValue(status(422));
        await expect(
          service.answerKnowledgeQuestionWithin(body, 40_000),
        ).rejects.toThrow();
        expect(mockedAxios).toHaveBeenCalledTimes(1);
      });
    });
  });

  describe('Roleplay Lab practice runs', () => {
    const run = {
      runId: 'run-1',
      roomName: 'practice-priya-exam-anxiety-1a2b3c4d',
      roleplayId: 'priya-exam-anxiety',
      player: 'listener',
      turns: 12,
      language: 'en',
    };
    const refused = (code: number, detail: unknown) =>
      Object.assign(new Error(`Request failed with status code ${code}`), {
        response: { status: code, data: { detail }, headers: {} },
      });

    it('posts every run to ally-ai-learn at once, with its key, and no retry', async () => {
      mockedAxios.mockResolvedValue({ status: 202, data: { accepted: 1 } });
      await expect(
        service.startRoleplayLabPracticeRuns({ runs: [run] }),
      ).resolves.toEqual({ accepted: 1 });
      expect(mockedAxios).toHaveBeenCalledTimes(1);
      expect(mockedAxios).toHaveBeenCalledWith(
        expect.objectContaining({
          method: 'post',
          url: expect.stringMatching(/\/api\/v1\/roleplay-lab\/practice-runs$/),
          data: { runs: [run] },
          timeout: 15_000,
        }),
      );
    });

    it("carries the worker's reason when it refuses", async () => {
      mockedAxios.mockRejectedValue(
        refused(503, 'Practice players are busy; try again in a few minutes.'),
      );
      await expect(
        service.startRoleplayLabPracticeRuns({ runs: [run] }),
      ).rejects.toMatchObject({
        upstreamStatus: 503,
        upstreamDetail:
          'Practice players are busy; try again in a few minutes.',
      });
    });

    it('carries no reason that is not a string (a validation error lists fields)', async () => {
      mockedAxios.mockRejectedValue(refused(422, [{ loc: ['body'] }]));
      const error = await service
        .startRoleplayLabPracticeRuns({ runs: [run] })
        .catch((e: AiUpstreamError) => e);
      expect(error).toBeInstanceOf(AiUpstreamError);
      expect((error as AiUpstreamError).upstreamDetail).toBeUndefined();
    });

    it("never carries a redacted request's reason, which can echo what was sent", async () => {
      mockedAxios.mockRejectedValue(
        refused(422, 'this is a sensitive question'),
      );
      const error = await service
        .answerKnowledgeQuestion({
          question: 'this is a sensitive question',
          session_id: '123',
          organisation_id: '456',
          audience: { include_global: true },
        } as never)
        .catch((e: AiUpstreamError) => e);
      expect(error).toBeInstanceOf(AiUpstreamError);
      expect((error as AiUpstreamError).upstreamDetail).toBeUndefined();
    });
  });
});
