import { ArgumentsHost, Catch, ExceptionFilter, Logger } from '@nestjs/common';
import { toApiError } from './to-api-error.js';

/** What the filter needs of the HTTP response (Express today); keeps it independent of the platform. */
interface JsonResponse {
  headersSent?: boolean;
  status(code: number): { json(body: unknown): unknown };
}

// The only exit of the errors of the API (HT-25): whatever is thrown, the person gets the single shape of
// `ApiErrorBody`. What nobody expected is written to the log with its `errorId`; HT-09.1 turns these lines
// into structured logs.
@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const { body, unexpected } = toApiError(exception);
    if (unexpected) {
      const stack = exception instanceof Error ? exception.stack : String(exception);
      this.logger.error(`[${body.errorId ?? body.code}] ${body.code}: ${body.message}`, stack);
    }
    const response = host.switchToHttp().getResponse<JsonResponse>();
    if (response.headersSent) return;
    response.status(body.statusCode).json(body);
  }
}
