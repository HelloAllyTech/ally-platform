import { Injectable, NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { EndpointUsageService } from '../service/endpoint-usage.service';
import { routeTemplate } from '../util/route-template.util';

/**
 * Counts each answered request against its route's template. A middleware, not an interceptor, so
 * calls a guard refuses are counted too: a refused caller is still a caller.
 */
@Injectable()
export class EndpointUsageMiddleware implements NestMiddleware {
  constructor(private readonly usage: EndpointUsageService) {}

  use(req: Request, res: Response, next: NextFunction): void {
    // `close`, not `finish`: a stream the caller hangs up on was used as well.
    res.once('close', () => {
      const route = routeTemplate(
        (req.route as { path?: unknown } | undefined)?.path,
      );
      if (!route || req.method === 'OPTIONS') return;
      this.usage.record(
        req.method === 'HEAD' ? 'GET' : req.method,
        route,
        res.statusCode,
      );
    });
    next();
  }
}
