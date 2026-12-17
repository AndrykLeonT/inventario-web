// A real Nest application for the tests of authentication (HT-04.3, HT-04.4): the AuthModule is the one of
// the application, with its global guards; only the routes under /api/probe are a probe, one for each way
// a route can be marked. It runs on the test database through the same TransactionService the application
// uses. The users are committed (utils/committed.ts) because each request uses its own connection; the
// spec that makes them calls `removeCommitted` at the end.
import { Controller, Get, Global, Module, type INestApplication } from '@nestjs/common';
import { APP_FILTER, NestFactory } from '@nestjs/core';
import type { Rol } from '@inventario/shared';
import { AuthModule } from '../../src/auth/auth.module.js';
import { CuentaModule } from '../../src/cuenta/cuenta.module.js';
import { PasswordService } from '../../src/auth/password.service.js';
import { contextOf, CurrentUser } from '../../src/auth/current-user.js';
import { AllowPasswordChange, Public, Roles } from '../../src/auth/decorators.js';
import type { SessionUser } from '../../src/auth/session.service.js';
import { ApiExceptionFilter } from '../../src/errors/api-exception.filter.js';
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
  imports: [TestDatabaseModule, AuthModule, CuentaModule],
  controllers: [ProbeController],
  providers: [{ provide: APP_FILTER, useClass: ApiExceptionFilter }],
})
class ProbeModule {}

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

/** Starts the application on a free port. */
export async function startApp(): Promise<{ app: INestApplication; base: string }> {
  const app = await NestFactory.create(ProbeModule, { logger: false });
  app.setGlobalPrefix('api');
  await app.listen(0, '127.0.0.1');
  return { app, base: await app.getUrl() };
}
