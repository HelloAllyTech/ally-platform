import axios from 'axios';
import { LoggerService } from '../../../logger/logger.service';
import { AiUpstreamError } from '../../exception/ai-upstream.exception';
import { AiService } from '../ai.service';

jest.mock('axios');

const mockedAxios = axios as unknown as jest.Mock;

const build = () => {
  const logger = { info: jest.fn(), warn: jest.fn(), error: jest.fn() };
  jest.spyOn(LoggerService, 'getInstance').mockReturnValue(logger as never);
  const config = {
    ai: {
      learnApiUrl: 'https://learn.test',
      learnOutboundApiKey: 'learn-key',
    },
  };
  const service = new AiService(
    config as never,
    { emit: jest.fn() } as never,
    {} as never,
    {} as never,
  );
  return { service, logger };
};

describe('AiService.getRoleplayLabPortrait', () => {
  afterEach(() => jest.clearAllMocks());

  it("fetches the roleplay's portrait bytes from ally-ai-learn with its key", async () => {
    const { service } = build();
    mockedAxios.mockResolvedValue({
      data: new Uint8Array([1, 2, 3]).buffer,
      headers: { 'content-type': 'image/webp' },
    });
    await expect(
      service.getRoleplayLabPortrait('priya-exam-anxiety', 1_000),
    ).resolves.toEqual({
      bytes: Buffer.from([1, 2, 3]),
      contentType: 'image/webp',
    });
    expect(mockedAxios).toHaveBeenCalledWith(
      expect.objectContaining({
        method: 'get',
        url: 'https://learn.test/api/v1/roleplay-lab/roleplays/priya-exam-anxiety/portrait',
        headers: { 'x-api-key': 'learn-key' },
        responseType: 'arraybuffer',
        maxContentLength: 1_000,
      }),
    );
  });

  it('labels an answer without an image type as image/webp', async () => {
    const { service } = build();
    mockedAxios.mockResolvedValue({
      data: new Uint8Array([1]).buffer,
      headers: { 'content-type': 'text/html' },
    });
    await expect(
      service.getRoleplayLabPortrait('priya-exam-anxiety', 1_000),
    ).resolves.toMatchObject({ contentType: 'image/webp' });
  });

  it('is null when the roleplay has no portrait', async () => {
    const { service } = build();
    mockedAxios.mockRejectedValue(
      Object.assign(new Error('Not Found'), { response: { status: 404 } }),
    );
    await expect(
      service.getRoleplayLabPortrait('priya-exam-anxiety', 1_000),
    ).resolves.toBeNull();
  });

  it('throws a classified failure when the worker is down', async () => {
    const { service, logger } = build();
    mockedAxios.mockRejectedValue(
      Object.assign(new Error('connect ECONNREFUSED'), {
        code: 'ECONNREFUSED',
      }),
    );
    await expect(
      service.getRoleplayLabPortrait('priya-exam-anxiety', 1_000),
    ).rejects.toBeInstanceOf(AiUpstreamError);
    expect(logger.warn).toHaveBeenCalled();
  });
});
