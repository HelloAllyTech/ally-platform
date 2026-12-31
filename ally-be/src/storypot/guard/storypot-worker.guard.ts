import {
  CanActivate,
  ExecutionContext,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { createHash, timingSafeEqual } from 'node:crypto';
import { storypotConfig } from '../storypot.config';

const digest = (value: string) => createHash('sha256').update(value).digest();

/**
 * Lets only the Storypot worker in. The worker shows a shared secret on every request; with
 * no secret configured these routes refuse everyone. The secret is compared in constant time
 * and is never logged.
 */
@Injectable()
export class StorypotWorkerGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const expected = storypotConfig.workerKey();
    if (!expected) {
      throw new ServiceUnavailableException(
        'The Storypot worker is not set up on this server.',
      );
    }
    const request = context.switchToHttp().getRequest();
    const given = request.headers['x-storypot-worker-key'];
    if (
      typeof given !== 'string' ||
      !timingSafeEqual(digest(given), digest(expected))
    ) {
      throw new UnauthorizedException();
    }
    const workerId = request.headers['x-storypot-worker-id'];
    if (typeof workerId !== 'string' || !/^[\w.:-]{1,80}$/.test(workerId)) {
      throw new UnauthorizedException();
    }
    request.storypotWorkerId = workerId;
    return true;
  }
}
