import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { Response } from 'express';
import { QueryFailedError } from 'typeorm';
import { ExecutionManager } from '../common/execution/execution-manager';
import { LoggerService } from '../logger/logger.service';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { NotificationErrorType } from '../notification/type/notification.error.type';
import {
  EntityOperationException,
  VoiceNoteExtractionFailedException,
} from './custom.exception';
import { ErrorCode } from './error-code.enum';
import { FAILURE_MESSAGES } from './failure-messages';
/** RX1 F3: the refusal fields a throw site may set for the client, passed when they are strings. */
const REFUSAL_KEYS = ['heading', 'code', 'field'] as const;

@Catch()
export class CustomExceptionFilter implements ExceptionFilter {
  constructor(private eventEmitter: EventEmitter2) {}
  private logger = LoggerService.getInstance(CustomExceptionFilter.name);

  // TODO: Add a way to handle entityId in the response generically
  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const request = ctx.getRequest<Request>();

    // Error's `message`/`stack` are non-enumerable, so logging the raw
    // exception object stringifies to `{}` and hides the real failure.
    // Log a serializable representation (name + message + stack) instead.
    // S-197: a refusal the code chose (a 4xx: not found, not allowed, bad input) is expected, so it
    // is a one-line warning with no stack. Only a server failure (5xx, or anything that isn't an
    // HttpException) is an error with its stack, so the error log holds only what needs fixing.
    if (exception instanceof HttpException && exception.getStatus() < 500) {
      this.logger.warn(
        `${request?.method} ${request?.url} -> ${exception.getStatus()} ${exception.name}: ${exception.message}`,
      );
    } else {
      this.logger.error(
        exception instanceof Error
          ? `${request?.method} ${request?.url} -> ${exception.name}: ${exception.message}\n${exception.stack}`
          : exception,
      );
    }
    const response = ctx.getResponse<Response>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = 'Internal server error';
    let error = 'Internal Server Error';
    // Additive machine-readable classification. Only ever set from a value the
    // throwing code chose deliberately (see ErrorCode's contract note) or from
    // the small set of cases classified below — never guessed from prose.
    let errorCode: ErrorCode | undefined;
    let retryAfterSeconds: number | undefined;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const errorResponse = exception.getResponse();
      message =
        typeof errorResponse === 'string'
          ? errorResponse
          : (errorResponse as any).message || exception.message;
      error = (errorResponse as any).error || 'Error';
      if (typeof errorResponse === 'object' && errorResponse !== null) {
        const { errorCode: code, retryAfterSeconds: retryAfter } =
          errorResponse as {
            errorCode?: ErrorCode;
            retryAfterSeconds?: number;
          };
        errorCode = code;
        if (typeof retryAfter === 'number' && Number.isFinite(retryAfter)) {
          retryAfterSeconds = Math.max(1, Math.ceil(retryAfter));
        }
      }
    } else if (exception instanceof QueryFailedError) {
      // NEVER return the driver string. `exception.message` is the raw Postgres
      // error, which names the column, constraint and table that failed — a free
      // schema map for anyone probing the API, and it used to be shipped
      // verbatim as the response's `error` field. It is already in the log line
      // at the top of this method (name + message + stack), which is where it
      // belongs; the client gets a generic, actionable sentence plus a code.
      status = HttpStatus.INTERNAL_SERVER_ERROR;
      message = FAILURE_MESSAGES.DATABASE_ERROR;
      error = 'Internal Server Error';
      errorCode = ErrorCode.DATABASE_ERROR;
    } else {
      // MESH3-FX A4: NEVER return an unexpected error's own text. A plain `Error` is a bug, not a
      // refusal: its message can carry file paths, module names or driver text ("Cannot find module
      // 'src/…' … Require stack: /…/dist/…" reached builders on every Save). The client gets one
      // plain sentence and the `requestId`; the message and stack are in the log line above, which
      // the logger prefixes with the same id.
      message = FAILURE_MESSAGES.UNEXPECTED_ERROR;
      errorCode = ErrorCode.INTERNAL_ERROR;
    }

    // Standard 429 hint. Sourced only from an exception that actually knows the
    // wait (the rate limiter and the simulation-capacity 429 both set it) — the
    // filter never invents a number, because a wrong Retry-After is worse than
    // none: a client that trusts it retries into the same wall.
    if (retryAfterSeconds !== undefined) {
      response.setHeader('Retry-After', String(retryAfterSeconds));
    }

    const body: Record<string, unknown> = {
      statusCode: status,
      timestamp: new Date().toISOString(),
      path: ctx.getRequest().url,
      message,
      error,
    };
    // MESH3-FX A4: the id every log line of this request carries, so a builder's report of a
    // failure can be found in the log. Additive; absent outside a request context.
    const requestId = ExecutionManager.getExecutionId();
    if (requestId) {
      body.requestId = requestId;
    }
    // Additive: omitted entirely when the throw site did not classify itself,
    // so an existing client's response shape is byte-identical to before.
    if (errorCode) {
      body.errorCode = errorCode;
    }
    if (retryAfterSeconds !== undefined) {
      body.retryAfterSeconds = retryAfterSeconds;
    }
    // Structured context a classified failure carries for the client to act
    // on (e.g. the Skills Store's latest version on a stale write). Only an
    // object the throw site put under `details` deliberately is passed.
    if (
      errorCode &&
      exception instanceof HttpException &&
      typeof exception.getResponse() === 'object'
    ) {
      const details = (exception.getResponse() as { details?: unknown })
        .details;
      if (details && typeof details === 'object') {
        body.details = details;
      }
    }
    // RX1 F3: a refusal's own words, which throw sites set without an errorCode (the media
    // library's heading and line, a list refusal's code and field). Only these names, and only as
    // plain values, so nothing else a response object holds can leak.
    if (
      exception instanceof HttpException &&
      typeof exception.getResponse() === 'object'
    ) {
      const carried = exception.getResponse() as Record<string, unknown>;
      for (const key of REFUSAL_KEYS) {
        if (typeof carried[key] === 'string') body[key] = carried[key];
      }
      const values = carried.values;
      if (values && typeof values === 'object' && !Array.isArray(values)) {
        body.values = values;
      }
    }
    if (exception instanceof EntityOperationException) {
      body.entityId = (exception.getResponse() as any).entityId;
    }
    // Same carry-through as entityId above: the body is an allowlist, so the
    // salvaged dictation has to be named here or it never reaches the client.
    if (exception instanceof VoiceNoteExtractionFailedException) {
      body.transcript = exception.transcript;
    }
    response.status(status).json(body);

    this.eventEmitter.emit('exception', {
      statusCode: status,
      timestamp: new Date().toISOString(),
      path: ctx.getRequest().url,
      message,
      type: 'Request Error',
    } as NotificationErrorType);
  }
}
