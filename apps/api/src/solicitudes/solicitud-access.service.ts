import { ForbiddenException, Injectable } from '@nestjs/common';
import {
  decidirAccesoSolicitud,
  decidirCrearSolicitud,
  MENSAJE_NO_EXISTE,
  type SolicitudAccion,
  type SolicitudActor,
  type SolicitudDecision,
  type SolicitudHechos,
} from '@inventario/shared';
import type { Prisma } from '../generated/prisma/client.js';
import { RegistroNotFoundError } from '../prisma/database-error.js';
import { solicitudProgramadorSelect } from '../prisma/programador-select.js';
import type { Tx } from '../prisma/transaction.service.js';
import type { SessionUser } from '../auth/session.service.js';

/** What `authorize` gives back: the facts it decided with, so the route does not read them again. */
export interface SolicitudAutorizada extends SolicitudHechos {
  id: number;
}

/** The rows of a listing and the columns that the role may read of them. */
export interface SolicitudScope {
  where: Prisma.solicitudWhereInput;
  select: Prisma.solicitudSelect;
}

const actorOf = (user: SessionUser): SolicitudActor => ({ id: user.usuarioId, rol: user.rol });

/** The columns of the department, with the internal Notas (never given to the programador). */
const SELECT_WITH_NOTAS = {
  ...solicitudProgramadorSelect,
  notas: true,
} satisfies Prisma.solicitudSelect;

// The single place where NestJS decides who may do what with a solicitud (HT-21, D-97). Every route of the
// solicitudes goes through here:
//  - one solicitud:      `authorize(tx, user, action, id)` and, to read it, `selectFor(user, solicitud)`;
//  - a listing:          `scope(user)` (rows and columns of the role);
//  - the creation:       `authorizeCreate(user)`.
// The rule itself is `decidirAccesoSolicitud` (packages/shared), which the web also uses for its buttons. The
// database repeats it with roles and RLS: here the answer comes first and in Spanish, and the database stays as
// the second barrier if this ever has a mistake (test/solicitud-access.spec.ts compares both).
//
// `authorize` runs inside the transaction of the route, with the role of the person, so the facts are read
// with the same permissions as the rest, and nothing can change between deciding and writing.
@Injectable()
export class SolicitudAccessService {
  /** Throws 403 unless the user may create solicitudes (only the programador). */
  authorizeCreate(user: SessionUser): void {
    this.require(decidirCrearSolicitud(actorOf(user)));
  }

  /**
   * Reads the facts of the solicitud `id` with the role of `tx` and decides. Returns them if the action is
   * allowed. A solicitud that does not exist, or that the person may not even know exists (the programador and
   * someone else's), is `RegistroNotFoundError` (404); any other refusal is a 403 with its reason.
   */
  async authorize(
    tx: Tx,
    user: SessionUser,
    action: SolicitudAccion,
    id: number,
  ): Promise<SolicitudAutorizada> {
    if (!Number.isSafeInteger(id) || id < 1) throw new RegistroNotFoundError(MENSAJE_NO_EXISTE);
    const row = await tx.solicitud.findUnique({
      where: { id },
      select: { creado_por_id: true, asignado_a_id: true, estado: true }, // never the Notas
    });
    if (!row) throw new RegistroNotFoundError(MENSAJE_NO_EXISTE);
    const facts: SolicitudHechos = {
      creadoPorId: row.creado_por_id,
      asignadoAId: row.asignado_a_id,
      estado: row.estado,
    };
    this.require(decidirAccesoSolicitud(actorOf(user), action, facts));
    return { id, ...facts };
  }

  /**
   * The rows and columns of a listing "of mine": the programador, the ones it created; the DBA, the ones
   * assigned to it; the administrador, all of them (HU-21, HU-51). The Notas come only where the rule gives them
   * (the DBA's own and the administrador's), never to the programador.
   */
  scope(user: SessionUser): SolicitudScope {
    switch (user.rol) {
      case 'programador':
        return { where: { creado_por_id: user.usuarioId }, select: solicitudProgramadorSelect };
      case 'trabajador':
        return { where: { asignado_a_id: user.usuarioId }, select: SELECT_WITH_NOTAS };
      case 'administrador':
        return { where: {}, select: SELECT_WITH_NOTAS };
    }
  }

  /**
   * The columns that `user` may read of one solicitud that `authorize` let through: the Notas only if the rule
   * gives them (the DBA reading someone else's gets everything but the Notas).
   */
  selectFor(user: SessionUser, solicitud: SolicitudHechos): Prisma.solicitudSelect {
    const notas = decidirAccesoSolicitud(actorOf(user), 'ver_notas', solicitud).permitido;
    return notas ? SELECT_WITH_NOTAS : solicitudProgramadorSelect;
  }

  private require(decision: SolicitudDecision): void {
    if (decision.permitido) return;
    if (!decision.visible) throw new RegistroNotFoundError(decision.mensaje);
    throw new ForbiddenException(decision.mensaje);
  }
}
