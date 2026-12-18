import { HttpException } from '@nestjs/common';
import type { ErrorCode, ErrorItem } from '@inventario/shared';

/**
 * An error that comes with a list of what stands in the way (`items` of the single error of the API, HT-25): the web
 * shows it in the blocking dialog (for example the requests a user still has assigned, HU-03).
 */
export class ItemsException extends HttpException {
  constructor(
    status: number,
    readonly code: ErrorCode,
    message: string,
    readonly items: ErrorItem[],
  ) {
    super(message, status);
  }
}
