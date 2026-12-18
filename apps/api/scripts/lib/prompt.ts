// Reading a secret in the command line (HT-18): hidden when there is a terminal, the first line of the standard
// input when there is not (for `echo ... | docker compose exec -T ...`). It is never read from an argument.
import type { Readable } from 'node:stream';

/** The first line of a stream, without the line break (`\r\n` included). Empty if the stream ends without data. */
export async function readFirstLine(stream: Readable): Promise<string> {
  let text = '';
  for await (const chunk of stream) {
    text += String(chunk);
    const end = text.indexOf('\n');
    if (end >= 0) {
      text = text.slice(0, end);
      break;
    }
  }
  return text.replace(/\r$/, '');
}

/** Asks for a value on the terminal without showing what is typed. Ctrl+C cancels. */
export function promptHidden(question: string): Promise<string> {
  const input = process.stdin;
  return new Promise((resolve, reject) => {
    process.stdout.write(question);
    input.setRawMode(true);
    input.resume();
    input.setEncoding('utf8');
    let value = '';
    const finish = (action: () => void) => {
      input.removeListener('data', onData);
      input.setRawMode(false);
      input.pause();
      process.stdout.write('\n');
      action();
    };
    const onData = (chunk: string) => {
      // A pasted text arrives in one chunk: it is read character by character.
      for (const char of chunk) {
        if (char === '\r' || char === '\n') return finish(() => resolve(value));
        if (char === '\u0003') return finish(() => reject(new Error('Cancelled.')));
        if (char === '\u007f' || char === '\b') value = value.slice(0, -1);
        else if (char >= ' ') value += char;
      }
    };
    input.on('data', onData);
  });
}
