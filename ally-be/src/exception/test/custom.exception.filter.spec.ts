import {
  BadRequestException,
  HttpStatus,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { ExecutionManager } from '../../common/execution/execution-manager';
import { CustomExceptionFilter } from '../custom.exception.filter';
import { FAILURE_MESSAGES } from '../failure-messages';
import { LoggerService } from '../../logger/logger.service';

/** RX1 F3: the server's reason reaches the screen, not only `message`. */
describe('CustomExceptionFilter', () => {
  function run(exception: unknown) {
    const filter = new CustomExceptionFilter({ emit: jest.fn() } as never);
    let body: Record<string, unknown> = {};
    let status = 0;
    const response = {
      setHeader: jest.fn(),
      status: (s: number) => {
        status = s;
        return { json: (b: Record<string, unknown>) => (body = b) };
      },
    };
    filter.catch(exception, {
      switchToHttp: () => ({
        getRequest: () => ({ method: 'POST', url: '/x' }),
        getResponse: () => response,
      }),
    } as never);
    return { body, status };
  }

  it('keeps heading, code, field and values a throw site sets, with no errorCode', () => {
    const { body, status } = run(
      new BadRequestException({
        code: 'too_long',
        heading: 'This video is too long',
        message: 'This one is 3 minutes 20 seconds.',
        field: 'file',
        values: { seconds: 200 },
      }),
    );
    expect(status).toBe(HttpStatus.BAD_REQUEST);
    expect(body).toMatchObject({
      message: 'This one is 3 minutes 20 seconds.',
      code: 'too_long',
      heading: 'This video is too long',
      field: 'file',
      values: { seconds: 200 },
    });
  });

  it('passes only those keys, and only as plain values', () => {
    const { body } = run(
      new BadRequestException({
        message: 'No.',
        code: { nested: true },
        heading: 42,
        secret: 'internal',
      }),
    );
    expect(body).not.toHaveProperty('secret');
    expect(body).not.toHaveProperty('code');
    expect(body).not.toHaveProperty('heading');
  });

  it("an error that isn't an HttpException adds nothing", () => {
    const error = Object.assign(new Error('boom'), { heading: 'x', code: 'y' });
    const { body } = run(error);
    expect(body).not.toHaveProperty('heading');
    expect(body).not.toHaveProperty('code');
  });

  /** MESH3-FX A4: an unexpected error never reaches the client as its own text. */
  describe('an unexpected error', () => {
    const raw =
      "Cannot find module 'src/bot-draft/working-copy/working-copy.service'\nRequire stack:\n- /srv/app/dist/llm/router/recipe/recipe-builder.controller.js";

    it('answers a plain sentence and INTERNAL_ERROR, never the message or a path', () => {
      const { body, status } = run(new Error(raw));
      expect(status).toBe(HttpStatus.INTERNAL_SERVER_ERROR);
      expect(body.message).toBe(FAILURE_MESSAGES.UNEXPECTED_ERROR);
      expect(body.errorCode).toBe('INTERNAL_ERROR');
      expect(JSON.stringify(body)).not.toContain('Cannot find module');
      expect(JSON.stringify(body)).not.toContain('/dist/');
    });

    it('does the same for a thrown value that is not an Error', () => {
      const { body } = run('a raw string');
      expect(body.message).toBe(FAILURE_MESSAGES.UNEXPECTED_ERROR);
    });

    it('carries the request id the log lines carry, inside a request', () => {
      const { body, id } = ExecutionManager.runWithContext(() => ({
        ...run(new TypeError(raw)),
        id: ExecutionManager.getExecutionId(),
      }));
      expect(id).toBeTruthy();
      expect(body.requestId).toBe(id);
    });

    it('keeps a deliberate refusal as it is, with the request id added', () => {
      const { body } = ExecutionManager.runWithContext(() =>
        run(new BadRequestException('Type the phrase exactly.')),
      );
      expect(body.message).toBe('Type the phrase exactly.');
      expect(typeof body.requestId).toBe('string');
    });
  });
  describe('what the log says (S-197)', () => {
    afterEach(() => jest.restoreAllMocks());
    const spies = () => ({
      warn: jest
        .spyOn(LoggerService.prototype, 'warn')
        .mockImplementation(() => undefined),
      error: jest
        .spyOn(LoggerService.prototype, 'error')
        .mockImplementation(() => undefined),
    });

    it('a refusal (4xx) is one warning line, with no stack', () => {
      const log = spies();
      run(new NotFoundException('No such bot.'));
      expect(log.error).not.toHaveBeenCalled();
      expect(log.warn).toHaveBeenCalledTimes(1);
      const line = String(log.warn.mock.calls[0][0]);
      expect(line).toBe('POST /x -> 404 NotFoundException: No such bot.');
      expect(line).not.toContain('\n');
    });

    it('a server failure is an error with its stack', () => {
      const log = spies();
      run(new InternalServerErrorException('Broke.'));
      run(new TypeError('x is undefined'));
      expect(log.warn).not.toHaveBeenCalled();
      expect(log.error).toHaveBeenCalledTimes(2);
      expect(String(log.error.mock.calls[1][0])).toContain('\n    at ');
    });
  });
});
