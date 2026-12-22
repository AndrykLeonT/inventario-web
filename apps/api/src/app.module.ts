import { Module, RequestMethod, type MiddlewareConsumer, type NestModule } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { validateEnv, type Env } from './config/env.js';
import { ApiExceptionFilter } from './errors/api-exception.filter.js';
import { RequestLogMiddleware } from './logging/request-log.middleware.js';
import { AuthModule } from './auth/auth.module.js';
import { CuentaModule } from './cuenta/cuenta.module.js';
import { UsuariosModule } from './usuarios/usuarios.module.js';
import { HealthModule } from './health/health.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { InventarioModule } from './inventario/inventario.module.js';
import { SolicitudesModule } from './solicitudes/solicitudes.module.js';
import { SugerenciasModule } from './sugerencias/sugerencias.module.js';
import { CatalogosModule } from './catalogos/catalogos.module.js';
import { ListadosModule } from './listados/listados.module.js';
import { DetalleModule } from './inventario/detalle/detalle.module.js';
import { HistorialModule } from './inventario/historial/historial.module.js';
import { AltaModule } from './inventario/alta/alta.module.js';
import { EstadoModule } from './inventario/estado/estado.module.js';
import { EdicionModule } from './inventario/edicion/edicion.module.js';
import { EliminacionModule } from './inventario/eliminacion/eliminacion.module.js';
import { NoStoreMiddleware } from './security/no-store.middleware.js';
import { JsonBodyGuard } from './security/json-body.guard.js';
import { ALLOWED_ORIGIN, OriginGuard } from './security/origin.guard.js';

@Module({
  imports: [
    // The .env file is at the repository root; system environment variables take priority.
    ConfigModule.forRoot({ isGlobal: true, envFilePath: ['../../.env'], validate: validateEnv }),
    PrismaModule,
    AuthModule,
    CuentaModule,
    UsuariosModule,
    HealthModule,
    SugerenciasModule,
    CatalogosModule,
    ListadosModule,
    DetalleModule,
    HistorialModule,
    AltaModule,
    EstadoModule,
    EdicionModule,
    EliminacionModule,
    InventarioModule,
    SolicitudesModule,
  ],
  // One format for every error of the API (HT-25).
  providers: [
    { provide: APP_FILTER, useClass: ApiExceptionFilter },
    // CSRF (HT-24): a request that writes has to come from this site.
    {
      provide: ALLOWED_ORIGIN,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) =>
        config.get('PUBLIC_ORIGIN', { infer: true }),
    },
    { provide: APP_GUARD, useClass: OriginGuard },
    // The API reads JSON and nothing else: an HTML form from another site never reaches a route (HT-24).
    { provide: APP_GUARD, useClass: JsonBodyGuard },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    // One log line per request, including the unknown routes and what a guard rejects (HT-09.1).
    consumer.apply(RequestLogMiddleware).forRoutes({ path: '*path', method: RequestMethod.ALL });
    // Nothing of the API is kept in a cache (HT-24).
    consumer.apply(NoStoreMiddleware).forRoutes({ path: '*path', method: RequestMethod.ALL });
  }
}
