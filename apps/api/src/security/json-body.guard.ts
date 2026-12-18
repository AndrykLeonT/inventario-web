import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
} from '@nestjs/common';

export const JSON_ONLY_MESSAGE = 'El contenido debe enviarse como JSON.';
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** What the guard reads of the request (Express today). */
interface BodyRequest {
  method: string;
  originalUrl?: string;
  url?: string;
  headers: Record<string, string | string[] | undefined>;
}

const first = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

// The API speaks JSON and nothing else (HT-24, D-107). A request that writes and carries a body has to say that the
// body is `application/json`. A plain HTML form (`application/x-www-form-urlencoded`, `multipart/form-data`,
// `text/plain`) is what another site can send without any script, so it never reaches a route: even if the check of the
// origin failed one day, a form could not make the API do anything. The Excel imports (HT-12) will be their own route
// with their own guard. A request without a body (logout) passes.
@Injectable()
export class JsonBodyGuard implements CanActivate {
  private readonly logger = new Logger(JsonBodyGuard.name);

  canActivate(context: ExecutionContext): boolean {
    if (context.getType() !== 'http') return true;
    const request = context.switchToHttp().getRequest<BodyRequest>();
    if (SAFE_METHODS.has(request.method.toUpperCase())) return true;

    const length = first(request.headers['content-length']);
    const hasBody =
      (length !== undefined && length !== '0') ||
      request.headers['transfer-encoding'] !== undefined;
    if (!hasBody) return true;

    const type = (first(request.headers['content-type']) ?? '').split(';')[0]!.trim().toLowerCase();
    if (type === 'application/json') return true;

    this.logger.warn('Body that is not JSON rejected', {
      event: 'non_json_body_rejected',
      method: request.method,
      path: (request.originalUrl ?? request.url)?.split('?')[0],
      contentType: type.slice(0, 100),
    });
    throw new HttpException(JSON_ONLY_MESSAGE, HttpStatus.UNSUPPORTED_MEDIA_TYPE);
  }
}
