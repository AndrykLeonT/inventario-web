import { Logger, ServiceUnavailableException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { HealthController } from '../src/health/health.controller.js';
import type { TransactionService } from '../src/prisma/transaction.service.js';

function controllerWith(checkConnection: () => Promise<unknown>): HealthController {
  return new HealthController({ checkConnection } as unknown as TransactionService);
}

describe('GET /api/health', () => {
  it('answers ok when the database answers', async () => {
    const controller = controllerWith(async () => ({
      sessionUser: 'app_api',
      currentUser: 'rol_login',
    }));
    await expect(controller.check()).resolves.toEqual({ status: 'ok' });
  });

  it('answers 503 without details when the database does not answer', async () => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const controller = controllerWith(async () => {
      throw new Error('connection refused to 10.0.0.5:5432');
    });
    const error = await controller.check().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ServiceUnavailableException);
    expect((error as ServiceUnavailableException).getStatus()).toBe(503);
    expect((error as ServiceUnavailableException).getResponse()).toEqual({ status: 'error' });
  });
});
