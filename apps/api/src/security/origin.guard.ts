import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';

/** The origin of the site (`PUBLIC_ORIGIN`, such as `https://inventario.example.com`), already normalized. */
export const ALLOWED_ORIGIN = Symbol('ALLOWED_ORIGIN');

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
export const CROSS_SITE_MESSAGE = 'La petición no viene de este sitio.';

/** What the guard reads of the request (Express today). */
interface OriginRequest {
  method: string;
  originalUrl?: string;
  url?: string;
  headers: Record<string, string | string[] | undefined>;
}

const header = (request: OriginRequest, name: string): string | undefined => {
  const value = request.headers[name];
  return Array.isArray(value) ? value[0] : value;
};

/** `https://x.test:9443/a/b?c` -> `https://x.test:9443`; undefined if it is not a URL (such as the string "null"). */
function originOf(value: string): string | undefined {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.origin : undefined;
  } catch {
    return undefined;
  }
}

// CSRF (HT-24, D-107): a request that changes data (POST, PUT, PATCH, DELETE) has to say that it comes from this
// same site. Browsers always send `Origin` on those; when it is missing, `Referer` is read (what OWASP asks for).
// Neither present, or from another site, is a 403. Reading (GET) is not touched: it changes nothing. It adds a second
// wall to the cookie `SameSite=Lax`, with no token to store or to send in every call of the web.
//
// The server of SvelteKit asks the API only with GET. If one day it needs to write, it has to send `Origin`.
@Injectable()
export class OriginGuard implements CanActivate {
  private readonly logger = new Logger(OriginGuard.name);

  constructor(@Inject(ALLOWED_ORIGIN) private readonly allowed: string) {}

  canActivate(context: ExecutionContext): boolean {
    if (context.getType() !== 'http') return true;
    const request = context.switchToHttp().getRequest<OriginRequest>();
    if (SAFE_METHODS.has(request.method.toUpperCase())) return true;

    const origin = header(request, 'origin');
    const referer = header(request, 'referer');
    const claimed =
      origin !== undefined ? originOf(origin) : referer ? originOf(referer) : undefined;
    if (claimed !== undefined && claimed === this.allowed) return true;

    // What the headers say is the attacker's text: it is cut before it goes to the log.
    this.logger.warn('Cross-site request rejected', {
      event: 'csrf_rejected',
      method: request.method,
      path: (request.originalUrl ?? request.url)?.split('?')[0],
      origin: origin?.slice(0, 200),
      referer: origin === undefined ? referer?.slice(0, 200) : undefined,
    });
    throw new ForbiddenException(CROSS_SITE_MESSAGE);
  }
}
