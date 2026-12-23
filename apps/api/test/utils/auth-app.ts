// A real Nest application for the tests of authentication (HT-04.3, HT-04.4): the AuthModule is the one of
// the application, with its global guards; only the routes under /api/probe are a probe, one for each way
// a route can be marked. It runs on the test database through the same TransactionService the application
// uses. The users are committed (utils/committed.ts) because each request uses its own connection; the
// spec that makes them calls `removeCommitted` at the end.
import {
  Controller,
  Get,
  Global,
  Module,
  RequestMethod,
  type INestApplication,
  type MiddlewareConsumer,
  type NestModule,
} from '@nestjs/common';
import { APP_FILTER, APP_GUARD, NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Rol } from '@inventario/shared';
import { AuthModule } from '../../src/auth/auth.module.js';
import { CuentaModule } from '../../src/cuenta/cuenta.module.js';
import { SugerenciasModule } from '../../src/sugerencias/sugerencias.module.js';
import { CatalogosModule } from '../../src/catalogos/catalogos.module.js';
import { ListadosModule } from '../../src/listados/listados.module.js';
import { DetalleModule } from '../../src/inventario/detalle/detalle.module.js';
import { HistorialModule } from '../../src/inventario/historial/historial.module.js';
import { AltaModule } from '../../src/inventario/alta/alta.module.js';
import { EstadoModule } from '../../src/inventario/estado/estado.module.js';
import { EdicionModule } from '../../src/inventario/edicion/edicion.module.js';
import { SolicitudesModule } from '../../src/solicitudes/solicitudes.module.js';
import { EliminacionModule } from '../../src/inventario/eliminacion/eliminacion.module.js';
import { UsuariosModule } from '../../src/usuarios/usuarios.module.js';
import { InventarioModule } from '../../src/inventario/inventario.module.js';
import { PasswordService } from '../../src/auth/password.service.js';
import { contextOf, CurrentUser } from '../../src/auth/current-user.js';
import { AllowPasswordChange, Public, Roles } from '../../src/auth/decorators.js';
import type { SessionUser } from '../../src/auth/session.service.js';
import { configureApp } from '../../src/app.setup.js';
import { ApiExceptionFilter } from '../../src/errors/api-exception.filter.js';
import { NoStoreMiddleware } from '../../src/security/no-store.middleware.js';
import { JsonBodyGuard } from '../../src/security/json-body.guard.js';
import { ALLOWED_ORIGIN, OriginGuard } from '../../src/security/origin.guard.js';
import { TransactionService } from '../../src/prisma/transaction.service.js';
import { beginCommitted, trackCommitted } from './committed.ts';
import { database } from './transaction.ts';

@Controller('probe')
class ProbeController {
  @Get('any') // no decorator: a session is enough
  any(@CurrentUser() user: SessionUser) {
    return { usuarioId: user.usuarioId };
  }
  @Get('admin')
  @Roles('administrador')
  admin() {
    return { ok: true };
  }
  @Get('staff')
  @Roles('trabajador', 'administrador')
  staff() {
    return { ok: true };
  }
  @Get('pending')
  @AllowPasswordChange()
  pending() {
    return { ok: true };
  }
  @Get('public')
  @Public()
  open() {
    return { ok: true };
  }
  @Get('context')
  context(@CurrentUser() user: SessionUser) {
    return contextOf(user, { accion: 'crear' });
  }
}

// The real TransactionService would need Prisma's module and the environment; the tests use their own.
@Global()
@Module({
  providers: [{ provide: TransactionService, useValue: database }],
  exports: [TransactionService],
})
class TestDatabaseModule {}

@Module({
  imports: [
    TestDatabaseModule,
    AuthModule,
    CuentaModule,
    UsuariosModule,
    SugerenciasModule,
    CatalogosModule,
    ListadosModule,
    DetalleModule,
    HistorialModule,
    AltaModule,
    EstadoModule,
    EdicionModule,
    EliminacionModule,
    SolicitudesModule,
    InventarioModule,
  ],
  controllers: [ProbeController],
  providers: [{ provide: APP_FILTER, useClass: ApiExceptionFilter }],
})
class ProbeModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    // As in AppModule (HT-24).
    consumer.apply(NoStoreMiddleware).forRoutes({ path: '*path', method: RequestMethod.ALL });
  }
}

const ADMIN = { rol: 'rol_administrador', usuarioId: 1 } as const;
const passwords = new PasswordService();
/** The password of every test user that is made with `withPassword`. */
export const TEST_PASSWORD = 'Clave-segura-123';
let testHash: Promise<string> | undefined;
/** Names must not clash between specs that run one after another and leave nothing behind, but just in case. */
const run = Math.random().toString(36).slice(2, 7);

export interface TestUser {
  id: number;
  usuario: string;
}

export interface MakeUserOptions {
  debeCambiarContrasena?: boolean;
  /** true: the hash of TEST_PASSWORD, so the user can log in. false: a hash that matches nothing. */
  withPassword?: boolean;
}

/** Creates a user (committed and tracked for removal). `key` makes its name: `t<run>.<key>`. */
export async function makeUser(
  key: string,
  rol: Rol,
  { debeCambiarContrasena = false, withPassword = false }: MakeUserOptions = {},
): Promise<TestUser> {
  await beginCommitted();
  testHash ??= passwords.hash(TEST_PASSWORD);
  const usuario = `t${run}.${key}`;
  const row = await database.run(ADMIN, async (tx) =>
    tx.usuario.create({
      data: {
        nombre_completo: `Prueba ${key}`,
        usuario,
        contrasena_hash: withPassword ? await testHash! : '!no-se-usa',
        rol,
        debe_cambiar_contrasena: debeCambiarContrasena,
      },
      select: { id: true },
    }),
  );
  trackCommitted({ usuarioIds: [row.id] });
  return { id: row.id, usuario };
}

/** The same module with the CSRF guard of the application, for the tests that check it (HT-24). */
function withOriginGuard(origin: string) {
  @Module({
    imports: [ProbeModule],
    providers: [
      { provide: ALLOWED_ORIGIN, useValue: origin },
      { provide: APP_GUARD, useClass: OriginGuard },
      { provide: APP_GUARD, useClass: JsonBodyGuard },
    ],
  })
  class ProbeWithOriginModule {}
  return ProbeWithOriginModule;
}

export interface StartAppOptions {
  /** Turns on the CSRF guard, as in the application. The other specs write without an `Origin`, so it is off by default. */
  allowedOrigin?: string;
}

/** Starts the application on a free port, configured as `main.ts` does (`configureApp`). */
export async function startApp({ allowedOrigin }: StartAppOptions = {}): Promise<{
  app: INestApplication;
  base: string;
}> {
  const app = await NestFactory.create<NestExpressApplication>(
    allowedOrigin ? withOriginGuard(allowedOrigin) : ProbeModule,
    { logger: false },
  );
  configureApp(app);
  await app.listen(0, '127.0.0.1');
  return { app, base: await app.getUrl() };
}
