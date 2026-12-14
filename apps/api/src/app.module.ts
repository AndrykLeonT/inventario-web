import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { validateEnv } from './config/env.js';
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
})
export class AppModule {}
