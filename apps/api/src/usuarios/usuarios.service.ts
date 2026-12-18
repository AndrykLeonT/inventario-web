import { ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ROL_ETIQUETA, type ErrorItem, type Rol, type UsuarioFila } from '@inventario/shared';
import { AuthService } from '../auth/auth.service.js';
import { contextOf } from '../auth/current-user.js';
import { PasswordService } from '../auth/password.service.js';
import { SessionService, type SessionUser } from '../auth/session.service.js';
import { FieldsException } from '../errors/fields.exception.js';
import { ItemsException } from '../errors/items.exception.js';
import { readDatabaseError } from '../prisma/database-error.js';
import { TransactionService, type Tx } from '../prisma/transaction.service.js';
import type { CreateUsuarioDto, UpdateUsuarioDto, UsuariosFilter } from './usuarios.dto.js';

const NOT_FOUND = 'No se encontró ese usuario.';
const USERNAME_TAKEN = 'Ese nombre de usuario ya está en uso.';
const OWN_DEACTIVATE = 'No puedes desactivar tu propia cuenta.';
const OWN_ROLE = 'No puedes cambiar tu propio rol.';
const OWN_PASSWORD = 'Para cambiar tu propia contraseña usa Mi cuenta.';
const ACTOR_LOCKED =
  'Tu cuenta está bloqueada temporalmente por intentos fallidos. Inténtalo de nuevo más tarde.';
const WRONG_ADMIN_PASSWORD = 'La contraseña de ese administrador no es correcta.';
const NEEDS_ADMIN_PASSWORD = 'Escribe la contraseña de ese administrador.';

/** The states in which a request is the responsibility of the person it is assigned to (RF-AUT-08). */
const OPEN_STATES = ['asignado', 'en_curso', 'pendiente'] as const;
const STATE_LABEL: Record<string, string> = {
  asignado: 'Asignado',
  en_curso: 'En curso',
  pendiente: 'Pendiente',
};

const VIEW = {
  id: true,
  nombre_completo: true,
  usuario: true,
  rol: true,
  activo: true,
} as const;

interface Row {
  id: number;
  nombre_completo: string;
  usuario: string;
  rol: Rol;
  activo: boolean;
}

const view = (row: Row): UsuarioFila => ({
  id: row.id,
  nombreCompleto: row.nombre_completo,
  usuario: row.usuario,
  rol: row.rol,
  activo: row.activo,
});

// Gestionar usuarios (HU-03, D-72, D-106). Only the administrator reaches it (the controller and the database both
// say so, D-97). Nothing here reads or returns `contrasena_hash`: the administrator role cannot read it, and the
// one case where a hash is compared (the password of an administrator who is deactivated or demoted) goes through
// `rol_login`, the only role that can.
@Injectable()
export class UsuariosService {
  private readonly logger = new Logger(UsuariosService.name);

  constructor(
    private readonly transaction: TransactionService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
    private readonly auth: AuthService,
  ) {}

  /** The list, with the search without regard to case, spaces or accents (D-91) and the filters of role and state. */
  async list(actor: SessionUser, { buscar, rol, estado }: UsuariosFilter): Promise<UsuarioFila[]> {
    const text = buscar ?? null;
    const role = rol ?? null;
    const active = estado === undefined ? null : estado === 'activo';
    const rows = await this.transaction.run(
      contextOf(actor),
      (tx) =>
        tx.$queryRaw<Row[]>`
        SELECT id, nombre_completo, usuario, rol::text AS rol, activo
          FROM usuario
         WHERE (${text}::text IS NULL
                OR position(normalizar_texto(${text}::text) IN normalizar_texto(nombre_completo)) > 0
                OR position(normalizar_texto(${text}::text) IN normalizar_texto(usuario)) > 0)
           AND (${role}::text IS NULL OR rol::text = ${role}::text)
           AND (${active}::boolean IS NULL OR activo = ${active}::boolean)
         ORDER BY normalizar_texto(nombre_completo), id`,
    );
    return rows.map(view);
  }

  async get(actor: SessionUser, id: number): Promise<UsuarioFila> {
    return view(await this.transaction.run(contextOf(actor), (tx) => this.load(tx, id)));
  }

  /** Creates the account with an initial password that the person has to change at the first sign in. */
  async create(actor: SessionUser, dto: CreateUsuarioDto): Promise<UsuarioFila> {
    const hash = await this.passwords.hash(dto.contrasena);
    try {
      const row = await this.transaction.run(contextOf(actor), (tx) =>
        tx.usuario.create({
          data: {
            nombre_completo: dto.nombreCompleto,
            usuario: dto.usuario,
            rol: dto.rol,
            contrasena_hash: hash,
            debe_cambiar_contrasena: true,
          },
          select: VIEW,
        }),
      );
      this.logger.log('User created', { event: 'user_created', usuarioId: row.id, rol: row.rol });
      return view(row);
    } catch (error) {
      this.throwIfUsernameTaken(error);
      throw error;
    }
  }

  /**
   * Changes the name and the role. Not the name of user (D-82). Nobody changes their own role, and the role of
   * another administrator is changed only with that administrator's password (D-106). Someone who still has requests
   * assigned cannot become a programador: the database only checks the assignment when it is made.
   */
  async update(actor: SessionUser, id: number, dto: UpdateUsuarioDto): Promise<UsuarioFila> {
    const target = await this.transaction.run(contextOf(actor), (tx) => this.load(tx, id));
    const changesRole = dto.rol !== undefined && dto.rol !== target.rol;

    if (changesRole) {
      if (target.id === actor.usuarioId) throw new ForbiddenException(OWN_ROLE);
      if (dto.rol === 'programador') {
        await this.refuseIfHasOpenRequests(
          actor,
          target,
          (assigned, reassign) =>
            `Tiene ${assigned}. ${reassign} antes de cambiarle el rol a ${ROL_ETIQUETA.programador}.`,
        );
      }
      if (target.rol === 'administrador') {
        await this.requireAdministratorPassword(actor, target, dto.contrasenaAdministrador);
      }
    }

    const data: { nombre_completo?: string; rol?: Rol } = {};
    if (dto.nombreCompleto !== undefined) data.nombre_completo = dto.nombreCompleto;
    if (changesRole) data.rol = dto.rol;
    if (Object.keys(data).length > 0) {
      const { count } = await this.transaction.run(contextOf(actor), (tx) =>
        tx.usuario.updateMany({ where: { id }, data }),
      );
      if (count !== 1) throw new NotFoundException(NOT_FOUND);
      if (changesRole) {
        this.logger.log('User role changed', {
          event: 'user_role_changed',
          usuarioId: id,
          rol: dto.rol,
        });
      }
    }
    return this.get(actor, id);
  }

  /**
   * Defines a temporary password. It also lifts the lock, makes the person change it at the next sign in and closes
   * their sessions. An administrator does not reset their own: for that there is Mi cuenta, which asks for the current one.
   */
  async resetPassword(actor: SessionUser, id: number, contrasena: string): Promise<void> {
    if (id === actor.usuarioId) throw new ForbiddenException(OWN_PASSWORD);
    await this.transaction.run(contextOf(actor), (tx) => this.load(tx, id));
    const hash = await this.passwords.hash(contrasena);
    const { count } = await this.transaction.run(contextOf(actor), (tx) =>
      tx.usuario.updateMany({
        where: { id },
        data: {
          contrasena_hash: hash,
          debe_cambiar_contrasena: true,
          intentos_fallidos: 0,
          bloqueado_hasta: null,
        },
      }),
    );
    if (count !== 1) throw new NotFoundException(NOT_FOUND);
    const closed = await this.sessions.destroyAll(id);
    this.logger.log('Password reset', {
      event: 'user_password_reset',
      usuarioId: id,
      sessionsClosed: closed,
    });
  }

  /**
   * Activates or deactivates. Nobody deactivates themselves; someone with requests assigned is not deactivated until
   * they are reassigned; and another administrator is deactivated only with that administrator's password (D-106).
   */
  async setEstado(
    actor: SessionUser,
    id: number,
    activo: boolean,
    contrasenaAdministrador: string | undefined,
  ): Promise<UsuarioFila> {
    const target = await this.transaction.run(contextOf(actor), (tx) => this.load(tx, id));
    if (target.activo === activo) return view(target);

    if (!activo) {
      if (target.id === actor.usuarioId) throw new ForbiddenException(OWN_DEACTIVATE);
      await this.refuseIfHasOpenRequests(
        actor,
        target,
        (assigned, reassign) => `Tiene ${assigned}. ${reassign} primero.`,
      );
      if (target.rol === 'administrador') {
        await this.requireAdministratorPassword(actor, target, contrasenaAdministrador);
      }
    }

    const { count } = await this.transaction.run(contextOf(actor), (tx) =>
      tx.usuario.updateMany({ where: { id }, data: { activo } }),
    );
    if (count !== 1) throw new NotFoundException(NOT_FOUND);
    if (!activo) await this.sessions.destroyAll(id);
    this.logger.log(activo ? 'User activated' : 'User deactivated', {
      event: activo ? 'user_activated' : 'user_deactivated',
      usuarioId: id,
    });
    return this.get(actor, id);
  }

  private async load(tx: Tx, id: number): Promise<Row> {
    const row = await tx.usuario.findUnique({ where: { id }, select: VIEW });
    if (!row) throw new NotFoundException(NOT_FOUND);
    return row;
  }

  /**
   * 409 with the list of the requests that stand in the way, if there are any. `message` receives the count
   * ("2 solicitudes vigentes asignadas") and the verb ("Reasígnalas"), both in the number that fits.
   */
  private async refuseIfHasOpenRequests(
    actor: SessionUser,
    target: Row,
    message: (assigned: string, reassign: string) => string,
  ): Promise<void> {
    const requests = await this.transaction.run(contextOf(actor), (tx) =>
      tx.solicitud.findMany({
        where: { asignado_a_id: target.id, estado: { in: [...OPEN_STATES] } },
        select: {
          folio: true,
          estado: true,
          proyecto_nuevo_nombre: true,
          proyecto_solicitud_proyecto_idToproyecto: { select: { nombre: true } },
        },
        orderBy: { folio: 'asc' },
      }),
    );
    if (requests.length === 0) return;
    const items: ErrorItem[] = requests.map((request) => ({
      label: `${request.folio} · ${
        request.proyecto_solicitud_proyecto_idToproyecto?.nombre ??
        request.proyecto_nuevo_nombre ??
        'Sin proyecto'
      }`,
      detail: STATE_LABEL[request.estado] ?? request.estado,
    }));
    const one = requests.length === 1;
    const assigned = one
      ? '1 solicitud vigente asignada'
      : `${requests.length} solicitudes vigentes asignadas`;
    throw new ItemsException(
      409,
      'dependientes_vigentes',
      message(assigned, one ? 'Reasígnala' : 'Reasígnalas'),
      items,
    );
  }

  /**
   * Whoever deactivates or demotes another administrator must know that administrator's password (D-106). It is read
   * with `rol_login` (the only role that can) and never leaves this method. A wrong one counts as a failed attempt of
   * the person who is guessing, not of the account that is guessed at: the lock of 5 attempts in 15 minutes applies to
   * the one who tries, and nobody can lock out another administrator this way.
   */
  private async requireAdministratorPassword(
    actor: SessionUser,
    target: Row,
    given: string | undefined,
  ): Promise<void> {
    if (given === undefined) {
      throw new FieldsException(400, 'invalid_request', NEEDS_ADMIN_PASSWORD, {
        contrasenaAdministrador: NEEDS_ADMIN_PASSWORD,
      });
    }
    const [self, other] = await this.transaction.run({ rol: 'rol_login' }, (tx) =>
      Promise.all([
        tx.usuario.findUniqueOrThrow({
          where: { id: actor.usuarioId },
          select: { bloqueado_hasta: true },
        }),
        tx.usuario.findUniqueOrThrow({
          where: { id: target.id },
          select: { contrasena_hash: true },
        }),
      ]),
    );
    if (self.bloqueado_hasta && self.bloqueado_hasta > new Date()) {
      throw new ForbiddenException(ACTOR_LOCKED);
    }
    if (!(await this.passwords.verify(other.contrasena_hash, given))) {
      const locks = await this.auth.recordFailure(actor.usuarioId);
      this.logger.warn('Administrator password rejected', {
        event: locks ? 'admin_password_locked' : 'admin_password_failed',
        usuarioId: actor.usuarioId,
        targetId: target.id,
      });
      throw new FieldsException(400, 'invalid_request', WRONG_ADMIN_PASSWORD, {
        contrasenaAdministrador: WRONG_ADMIN_PASSWORD,
      });
    }
    await this.auth.clearFailures(actor.usuarioId);
  }

  private throwIfUsernameTaken(error: unknown): void {
    const { code, constraint } = readDatabaseError(error);
    if (code === '23505' && constraint === 'uq_usuario_usuario') {
      throw new FieldsException(409, 'valor_unico_vigente', USERNAME_TAKEN, {
        usuario: USERNAME_TAKEN,
      });
    }
  }
}
