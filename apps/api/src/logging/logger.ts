import { ConsoleLogger } from '@nestjs/common';

export type LogFormat = 'json' | 'text';

// Values that must never reach a log, at any depth of an object (HT-09.1). The request log does not write
// bodies, headers or cookies at all; this is the second barrier if someone logs one by mistake.
const REDACTED_KEYS = ['password', 'contrasena', 'token', 'cookie', 'authorization', 'set-cookie'];

/**
 * The logger of the whole API. In `json` (production) every line is one JSON object with `level`,
 * `timestamp`, `context`, `message` and the fields of the event at the root; in `text` it is the readable
 * format of Nest for development.
 */
export function createLogger(format: LogFormat): ConsoleLogger {
  return new ConsoleLogger({
    json: format === 'json',
    flattenParams: true,
    colors: false,
    redact: REDACTED_KEYS,
  });
}
