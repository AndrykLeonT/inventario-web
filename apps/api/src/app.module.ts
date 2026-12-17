import { Module, RequestMethod, type MiddlewareConsumer, type NestModule } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { validateEnv } from './config/env.js';
import { ApiExceptionFilter } from './errors/api-exception.filter.js';
import { RequestLogMiddleware } from './logging/request-log.middleware.js';
import { AuthModule } from './auth/auth.module.js';
import { CuentaModule } from './cuenta/cuenta.module.js';
import { HealthModule } from './health/health.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { InventarioModule } from './inventario/inventario.module.js';
import { SolicitudesModule } from './solicitudes/solicitudes.module.js';
import { SugerenciasModule } from './sugerencias/sugerencias.module.js';

@Module({
  imports: [
    // The .env file is at the repository root; system environment variables take priority.
    ConfigModule.forRoot({ isGlobal: true, envFilePath: ['../../.env'], validate: validateEnv }),
    PrismaModule,
    AuthModule,
    CuentaModule,
    HealthModule,
    SugerenciasModule,
    InventarioModule,
    SolicitudesModule,
  ],
  // One format for every error of the API (HT-25).
  providers: [{ provide: APP_FILTER, useClass: ApiExceptionFilter }],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    // One log line per request, including the unknown routes and what a guard rejects (HT-09.1).
    consumer.apply(RequestLogMiddleware).forRoutes({ path: '*path', method: RequestMethod.ALL });
  }
}
