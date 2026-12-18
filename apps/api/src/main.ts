import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';
import type { Env } from './config/env.js';
import { createLogger } from './logging/logger.js';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bufferLogs: true });
  configureApp(app);
  app.enableShutdownHooks();
  const config = app.get<ConfigService<Env, true>>(ConfigService);
  // Logs are buffered until here: the format comes from the validated environment (HT-09.1).
  app.useLogger(createLogger(config.get('LOG_FORMAT', { infer: true })));
  await app.listen(config.get('API_PORT', { infer: true }));
}

await bootstrap();
