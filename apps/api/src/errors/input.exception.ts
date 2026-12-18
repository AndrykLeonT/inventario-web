import { BadRequestException } from '@nestjs/common';

/**
 * A 400 whose message is written by our own code, in Spanish, and is shown as it is. Any other 400 (the parser of the
 * body, Nest) carries a message in English that must not reach the person (HT-24): `toApiError` replaces it.
 */
export class InputException extends BadRequestException {}
