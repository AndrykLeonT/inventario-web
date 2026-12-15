import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { validateEnv } from './config/env.js';
import { ApiExceptionFilter } from './errors/api-exception.filter.js';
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
    HealthModule,
    SugerenciasModule,
    InventarioModule,
    SolicitudesModule,
  ],
  // One format for every error of the API (HT-25).
  providers: [{ provide: APP_FILTER, useClass: ApiExceptionFilter }],
})
export class AppModule {}
