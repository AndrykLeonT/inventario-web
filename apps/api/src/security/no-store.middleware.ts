import { Injectable, NestMiddleware } from '@nestjs/common';

/** What the middleware needs of the response (Express today). */
interface HeaderResponse {
  setHeader(name: string, value: string): unknown;
}

// Nothing the API answers is kept by the browser or by anyone in between (HT-24): a list of users or a request must
// not be shown again from the cache after the session is closed.
@Injectable()
export class NoStoreMiddleware implements NestMiddleware {
  use(_request: unknown, response: HeaderResponse, next: () => void): void {
    response.setHeader('Cache-Control', 'no-store');
    next();
  }
}
