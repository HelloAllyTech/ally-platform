import { BadRequestException, HttpStatus } from '@nestjs/common';
import { CustomExceptionFilter } from '../custom.exception.filter';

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
});
