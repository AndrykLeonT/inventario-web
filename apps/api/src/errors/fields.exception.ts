import { HttpException } from '@nestjs/common';
import type { ErrorCode } from '@inventario/shared';

/**
 * An error that points at the fields of a form: the message of each field goes with the error (`fields` of the
 * single error of the API, HT-25), so the web writes it under the field. The texts are Spanish and are shown as are.
 */
export class FieldsException extends HttpException {
  constructor(
    status: number,
    readonly code: ErrorCode,
    message: string,
    readonly fields: Record<string, string>,
  ) {
    super(message, status);
  }
}
