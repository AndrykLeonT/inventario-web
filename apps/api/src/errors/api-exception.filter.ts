import { ArgumentsHost, Catch, ExceptionFilter, Logger } from '@nestjs/common';
import { REQUEST_ID_HEADER } from '../logging/request-log.middleware.js';
import { toApiError } from './to-api-error.js';

/** What the filter needs of the HTTP response (Express today); keeps it independent of the platform. */
interface JsonResponse {
  headersSent?: boolean;
  getHeader?(name: string): unknown;
  status(code: number): { json(body: unknown): unknown };
}

/** What the filter needs of the request, only to say which one failed. */
interface RequestInfo {
  method?: string;
  originalUrl?: string;
  url?: string;
}

// The only exit of the errors of the API (HT-25): whatever is thrown, the person gets the single shape of
// `ApiErrorBody`. What nobody expected is written to the log (HT-09.1) as a structured record with its
// `errorId` (the one the person sees) and the `requestId` of the request line, so that one is found from
// the other. The log never repeats what the person is not allowed to see in the answer; the stack stays
// only in the log.
@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const { body, unexpected } = toApiError(exception);
    const http = host.switchToHttp();
    const response = http.getResponse<JsonResponse>();
    if (unexpected) {
      const request = http.getRequest<RequestInfo | undefined>();
      const fields = {
        event: 'unexpected_error',
        errorId: body.errorId,
        code: body.code,
        statusCode: body.statusCode,
        requestId: response.getHeader?.(REQUEST_ID_HEADER),
        method: request?.method,
        path: (request?.originalUrl ?? request?.url)?.split('?')[0],
      };
      // An Error carries its stack and cause; the logger writes them as structured fields.
      this.logger.error(
        exception instanceof Error ? exception : `Non-error thrown: ${String(exception)}`,
        fields,
      );
    }
    if (response.headersSent) return;
    response.status(body.statusCode).json(body);
  }
}
