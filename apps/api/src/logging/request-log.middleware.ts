import { Injectable, Logger, type NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { randomUUID } from 'node:crypto';

export const REQUEST_ID_HEADER = 'X-Request-Id';

// The Docker healthchecks call this route every few seconds: logging it would bury everything else.
const SILENT_PATHS = new Set(['/api/health']);

/**
 * One log line per request (HT-09.1): method, path, status and duration, with a `requestId` that is also
 * sent to the client in `X-Request-Id` and written by the exception filter, so that a report ("it failed
 * at 10:32") leads to the whole story of the request.
 *
 * It is a middleware, not an interceptor, so that it also sees what never reaches a controller: unknown
 * routes (404) and what a guard rejects (401/403).
 *
 * Privacy: only the path without its query string is written. Never bodies, headers or cookies.
 */
@Injectable()
export class RequestLogMiddleware implements NestMiddleware {
  private readonly logger = new Logger('Request');

  use(req: Request, res: Response, next: NextFunction): void {
    const requestId = randomUUID();
    res.setHeader(REQUEST_ID_HEADER, requestId);
    const path = (req.originalUrl ?? req.url).split('?')[0] ?? '';
    const startedAt = process.hrtime.bigint();

    // 'close' fires always: when the answer was sent and when the client left before it.
    res.once('close', () => {
      if (SILENT_PATHS.has(path)) return;
      const statusCode = res.statusCode;
      const fields = {
        requestId,
        method: req.method,
        path,
        statusCode,
        durationMs: Math.round(Number(process.hrtime.bigint() - startedAt) / 1e4) / 100,
        // The client left before the answer was complete.
        ...(res.writableFinished ? {} : { aborted: true }),
      };
      if (statusCode >= 500) this.logger.error('request', fields);
      else if (statusCode >= 400) this.logger.warn('request', fields);
      else this.logger.log('request', fields);
    });
    next();
  }
}
