// Structured logs (HT-09.1), with a real Nest application and real HTTP requests: what is checked is the
// text that reaches the standard output, not a mock of the logger.
import {
  Body,
  Controller,
  Get,
  Module,
  Post,
  RequestMethod,
  UnauthorizedException,
  type INestApplication,
  type MiddlewareConsumer,
  type NestModule,
} from '@nestjs/common';
import { APP_FILTER, NestFactory } from '@nestjs/core';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiExceptionFilter } from '../src/errors/api-exception.filter.js';
import { createLogger } from '../src/logging/logger.js';
import { RequestLogMiddleware } from '../src/logging/request-log.middleware.js';

@Controller()
class ProbeController {
  @Get('ok')
  ok() {
    return { ok: true };
  }
  @Get('health')
  health() {
    return { status: 'ok' };
  }
  @Get('boom')
  boom(): never {
    throw new Error('connection to 10.0.0.5 failed: secret detail');
  }
  @Get('guarded')
  guarded(): never {
    throw new UnauthorizedException();
  }
  @Post('login')
  login(@Body() body: unknown) {
    return body;
  }
}

@Module({
  controllers: [ProbeController],
  providers: [{ provide: APP_FILTER, useClass: ApiExceptionFilter }],
})
class ProbeModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestLogMiddleware).forRoutes({ path: '*path', method: RequestMethod.ALL });
  }
}

type Line = Record<string, unknown>;

let app: INestApplication;
let base: string;
let written: string[] = [];

/** The JSON lines the logger wrote since the last call. */
function lines(): Line[] {
  return written
    .join('')
    .split('\n')
    .filter((line) => line.startsWith('{'))
    .map((line) => JSON.parse(line) as Line);
}

beforeAll(async () => {
  // Capture only what the logger writes (errors go to stderr, the rest to stdout); anything else passes.
  for (const stream of [process.stdout, process.stderr]) {
    const original = stream.write.bind(stream);
    vi.spyOn(stream, 'write').mockImplementation(((chunk: string | Uint8Array) => {
      if (typeof chunk === 'string' && chunk.startsWith('{"level"')) {
        written.push(chunk);
        return true;
      }
      return original(chunk);
    }) as typeof stream.write);
  }

  app = await NestFactory.create(ProbeModule, { bufferLogs: true });
  app.useLogger(createLogger('json'));
  app.setGlobalPrefix('api');
  await app.listen(0, '127.0.0.1');
  base = await app.getUrl();
});

afterAll(async () => {
  await app.close();
  vi.restoreAllMocks();
});

beforeEach(() => {
  written = [];
});

describe('structured logs of the API', () => {
  it('writes one JSON line per request with method, path, status and duration', async () => {
    const response = await fetch(`${base}/api/ok`);
    expect(response.status).toBe(200);
    const requests = lines().filter((line) => line.message === 'request');
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({
      level: 'log',
      context: 'Request',
      method: 'GET',
      path: '/api/ok',
      statusCode: 200,
    });
    expect(typeof requests[0]!.durationMs).toBe('number');
    expect(typeof requests[0]!.timestamp).toBe('number');
  });

  it('sends the requestId to the client, and it is the one in the log', async () => {
    const response = await fetch(`${base}/api/ok`);
    const requestId = response.headers.get('x-request-id');
    expect(requestId).toMatch(/^[0-9a-f-]{36}$/);
    expect(lines().find((line) => line.message === 'request')?.requestId).toBe(requestId);
  });

  it('logs 4xx as warn, including unknown routes and what a guard rejects', async () => {
    expect((await fetch(`${base}/api/does-not-exist`)).status).toBe(404);
    expect((await fetch(`${base}/api/guarded`)).status).toBe(401);
    const requests = lines().filter((line) => line.message === 'request');
    expect(requests.map((line) => [line.path, line.statusCode, line.level])).toEqual([
      ['/api/does-not-exist', 404, 'warn'],
      ['/api/guarded', 401, 'warn'],
    ]);
  });

  it('an unexpected error: the person sees only the errorId; the log has it with the same requestId', async () => {
    const response = await fetch(`${base}/api/boom`);
    expect(response.status).toBe(500);
    const body = (await response.json()) as { errorId: string; message: string };
    expect(JSON.stringify(body)).not.toMatch(/10\.0\.0\.5|secret detail/);

    const all = lines();
    const error = all.find((line) => line.event === 'unexpected_error');
    expect(error).toMatchObject({
      level: 'error',
      errorId: body.errorId,
      code: 'internal_error',
      statusCode: 500,
      method: 'GET',
      path: '/api/boom',
      requestId: response.headers.get('x-request-id'),
    });
    // The stack and the real reason stay in the log, never in the answer.
    expect(JSON.stringify(error)).toContain('secret detail');
    expect(all.find((line) => line.message === 'request')).toMatchObject({
      level: 'error',
      statusCode: 500,
      requestId: response.headers.get('x-request-id'),
    });
  });

  it('an error the person can see is not written as an unexpected one', async () => {
    await fetch(`${base}/api/guarded`);
    expect(lines().some((line) => line.event === 'unexpected_error')).toBe(false);
  });

  it('never writes the query string, the body or the cookies', async () => {
    await fetch(`${base}/api/login?busqueda=texto-secreto`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: 'sid=cookie-secreta' },
      body: JSON.stringify({ usuario: 'ana', password: 'clave-secreta' }),
    });
    const output = written.join('');
    expect(output).toContain('/api/login');
    expect(output).not.toMatch(/texto-secreto|clave-secreta|cookie-secreta/);
  });

  it('does not write the healthchecks', async () => {
    await fetch(`${base}/api/health`);
    expect(lines()).toEqual([]);
  });
});

describe('createLogger', () => {
  it('hides sensitive keys of whatever is logged, at any depth', () => {
    const chunks: string[] = [];
    const write = vi.spyOn(process.stdout, 'write').mockImplementation(((chunk: string) => {
      chunks.push(chunk);
      return true;
    }) as typeof process.stdout.write);
    createLogger('json').log('event', { user: { password: 'clave-secreta', name: 'ana' } });
    write.mockRestore();
    const output = chunks.join('');
    expect(output).not.toContain('clave-secreta');
    expect(output).toContain('ana');
  });
});
