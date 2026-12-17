import { Controller, Get, Logger, ServiceUnavailableException } from '@nestjs/common';
import { Public } from '../auth/decorators.js';
import { TransactionService } from '../prisma/transaction.service.js';

// GET /api/health: used by the Docker healthchecks and the proxy. It needs no session and reveals no
// details: 200 if the database answers and app_api can assume a role; 503 otherwise.
@Public()
@Controller('health')
export class HealthController {
  private readonly logger = new Logger(HealthController.name);

  constructor(private readonly database: TransactionService) {}

  @Get()
  async check(): Promise<{ status: 'ok' }> {
    try {
      await this.database.checkConnection();
    } catch (error) {
      this.logger.error(
        'Health check failed',
        error instanceof Error ? error.stack : String(error),
      );
      throw new ServiceUnavailableException({ status: 'error' });
    }
    return { status: 'ok' };
  }
}
