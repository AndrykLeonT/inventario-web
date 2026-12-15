import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module.js';
import type { Env } from './config/env.js';
import { createLogger } from './logging/logger.js';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  // The proxy sends /api to NestJS (D-88); the prefix avoids rewriting routes.
  app.setGlobalPrefix('api');
  app.enableShutdownHooks();
  const config = app.get<ConfigService<Env, true>>(ConfigService);
  // Logs are buffered until here: the format comes from the validated environment (HT-09.1).
  app.useLogger(createLogger(config.get('LOG_FORMAT', { infer: true })));
  await app.listen(config.get('API_PORT', { infer: true }));
}

await bootstrap();
