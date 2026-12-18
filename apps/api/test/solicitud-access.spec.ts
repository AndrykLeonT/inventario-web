// The policy of access to the solicitudes (HT-21, D-97) against the real database. The rule is written once in
// packages/shared (decidirAccesoSolicitud) and the database repeats it with roles, column privileges, RLS and
// triggers (db/02, db/03). This spec puts every role in front of a solicitud in every state, assigned and not, and
// for each action tries the REAL operation with the REAL role: what the policy allows, the database allows, and
// what the policy refuses, the database refuses too. If someone changes one of the two and forgets the other, this
// fails. The few places where they differ on purpose are listed below, with the reason.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { ForbiddenException } from '@nestjs/common';
import {
  decidirAccesoSolicitud,
  MENSAJE_NO_EXISTE,
  type SolicitudAccion,
  type SolicitudEstado,
} from '@inventario/shared';
import { afterAll, describe, expect, it } from 'vitest';
import type { SessionUser } from '../src/auth/session.service.js';
import { readDatabaseError, RegistroNotFoundError } from '../src/prisma/database-error.js';
import { solicitudProgramadorSelect } from '../src/prisma/programador-select.js';
import { SolicitudAccessService } from '../src/solicitudes/solicitud-access.service.js';
import { createSolicitud, createSolicitudFixture } from './utils/solicitud-fixture.ts';
import { readRoutes } from './utils/routes.ts';
import { actAs, closeDatabase, inRollback, type Tx } from './utils/transaction.ts';

afterAll(closeDatabase);

const ADMIN = { rol: 'rol_administrador', usuarioId: 1 } as const;
const service = new SolicitudAccessService();

type ActorName = 'dueno' | 'otro_programador' | 'encargado' | 'otro_dba' | 'administrador';
const ACTORS: ActorName[] = ['dueno', 'otro_programador', 'encargado', 'otro_dba', 'administrador'];

/** Where the policy and the database differ ON PURPOSE (decision D of HT-21), with the reason. */
const DIFFERENCES: Record<string, string> = {
  // The database lets any DBA read every column of a solicitud it can open, Notas included; the rule of the product
  // is that the Notas are for the encargado and the administrador. NestJS cuts them (`selectFor`, `scope`).
  'trabajador|ver_notas|no-encargado': 'DBA que no es el encargado',
};

/**
 * Where the database LACKS a rule that the product has and NestJS applies. They are not decisions but gaps to close
 * in db/02_triggers.sql, and when one is closed this spec fails until its line is removed from here. It was found by
 * this spec itself in HT-21 (the programador could change the estado of its own solicitud) and closed in HT-21b
 * (D-109), so today the list is empty: any new line is a bug of the database that someone has to fix.
 */
const GAPS: Record<string, string> = {};

interface Scenario {
  name: string;
  estado: SolicitudEstado;
  assigned: boolean;
  id: number;
}

interface World {
  ids: Record<ActorName, number>;
  scenarios: Scenario[];
  tarjetaDe: Record<number, number>;
  other: number; // who the solicitud is reassigned to
}

/** A solicitud of the owner taken to `estado` as the real flow does it (administrador assigns, DBA works). */
async function build(): Promise<(tx: Tx) => Promise<World>> {
  return async (tx) => {
    const f = await createSolicitudFixture(tx);
    const dependencia = await tx.dependencia.create({ data: { nombre: 'Dependencia de acceso' } });
    const proyecto = await tx.proyecto.create({
      data: { nombre: 'Proyecto de acceso', dependencia_id: dependencia.id },
    });
    const scenarios: Scenario[] = [];
    const tarjetaDe: Record<number, number> = {};

    const make = async (name: string, estado: SolicitudEstado, assigned: boolean) => {
      await actAs(tx, 'rol_programador', f.p1);
      const { solicitud, tarjetaId } = await createSolicitud(tx, `ACC-${name}`);
      await actAs(tx, 'rol_administrador', 1);
      const set = (data: Record<string, unknown>) =>
        tx.solicitud.update({ where: { id: solicitud.id }, data, select: { id: true } });
      if (estado === 'cancelado' && !assigned) {
        await set({ estado: 'cancelado' });
      } else if (estado !== 'solicitado') {
        await set({ estado: 'asignado', asignado_a_id: f.d1 });
        if (estado === 'cancelado') await set({ estado: 'cancelado' });
        if (['en_curso', 'pendiente', 'finalizado'].includes(estado))
          await set({ estado: 'en_curso' });
        if (estado === 'pendiente') await set({ estado: 'pendiente' });
        if (estado === 'finalizado') {
          await tx.elemento_solicitado.update({
            where: { id: tarjetaId! },
            data: { retirado_en: new Date() },
            select: { id: true },
          });
          await set({ proyecto_id: proyecto.id, estado: 'finalizado' });
        }
      }
      scenarios.push({ name, estado, assigned, id: solicitud.id });
      tarjetaDe[solicitud.id] = tarjetaId!;
    };

    await make('solicitado', 'solicitado', false);
    await make('asignado', 'asignado', true);
    await make('en_curso', 'en_curso', true);
    await make('pendiente', 'pendiente', true);
    await make('finalizado', 'finalizado', true);
    await make('cancelado_sin_encargado', 'cancelado', false);
    await make('cancelado_con_encargado', 'cancelado', true);
    return {
      ids: {
        dueno: f.p1,
        otro_programador: f.p2,
        encargado: f.d1,
        otro_dba: f.d2,
        administrador: 1,
      },
      scenarios,
      tarjetaDe,
      other: f.d2,
    };
  };
}

const ROLE_OF: Record<ActorName, 'rol_programador' | 'rol_dba' | 'rol_administrador'> = {
  dueno: 'rol_programador',
  otro_programador: 'rol_programador',
  encargado: 'rol_dba',
  otro_dba: 'rol_dba',
  administrador: 'rol_administrador',
};
const ROL_OF: Record<ActorName, SessionUser['rol']> = {
  dueno: 'programador',
  otro_programador: 'programador',
  encargado: 'trabajador',
  otro_dba: 'trabajador',
  administrador: 'administrador',
};

const asUser = (actor: ActorName, world: World): SessionUser => ({
  usuarioId: world.ids[actor],
  nombreCompleto: actor,
  rol: ROL_OF[actor],
  debeCambiarContrasena: false,
});

/** What the database does when `actor` tries `action` on the solicitud: true if it lets it happen. */
async function databaseAllows(
  tx: Tx,
  world: World,
  actor: ActorName,
  action: SolicitudAccion,
  scenario: Scenario,
): Promise<boolean | undefined> {
  const where = { id: scenario.id };
  const next: Partial<Record<SolicitudEstado, SolicitudEstado>> = {
    asignado: 'en_curso',
    en_curso: 'pendiente',
    pendiente: 'en_curso',
    finalizado: 'en_curso', // not a valid transition: the database must refuse it
    cancelado: 'en_curso',
  };
  const attempts: Partial<Record<SolicitudAccion, () => Promise<boolean>>> = {
    ver: async () => (await tx.solicitud.findUnique({ where, select: { id: true } })) !== null,
    ver_notas: async () =>
      (await tx.solicitud.findUnique({ where, select: { notas: true } })) !== null,
    editar: async () =>
      (await tx.solicitud.updateMany({ where, data: { responsable: 'Cambio' } })).count === 1,
    cancelar: async () =>
      (await tx.solicitud.updateMany({ where, data: { estado: 'cancelado' } })).count === 1,
    editar_notas: async () =>
      (await tx.solicitud.updateMany({ where, data: { notas: 'Nota' } })).count === 1,
    asignar: async () =>
      (
        await tx.solicitud.updateMany({
          where,
          data: { asignado_a_id: world.other, estado: 'asignado' },
        })
      ).count === 1,
  };
  // Only where the change is a real transition of that state: from Solicitado nothing but assigning or cancelling
  // exists, and "pendiente" is a reopening only from Finalizado (from En curso it is pausing).
  const target = next[scenario.estado];
  if (action === 'cambiar_estado' && target) {
    attempts.cambiar_estado = async () =>
      (await tx.solicitud.updateMany({ where, data: { estado: target } })).count === 1;
  }
  if (action === 'reabrir' && scenario.estado === 'finalizado') {
    attempts.reabrir = async () =>
      (await tx.solicitud.updateMany({ where, data: { estado: 'pendiente' } })).count === 1;
  }
  const attempt = attempts[action];
  if (!attempt) return undefined; // nothing to compare for this action in this state (see above)

  await actAs(tx, ROLE_OF[actor], world.ids[actor]);
  await tx.$executeRaw`SAVEPOINT intento`;
  try {
    return await attempt();
  } catch (error) {
    // Only what the database itself refuses counts as "refused": a privilege (42501) or a rule (23514).
    const { code } = readDatabaseError(error);
    if (code === '42501' || code === '23514') return false;
    throw error;
  } finally {
    // The attempt is undone even if it worked: every case starts from the same data. Undoing a failed statement
    // also leaves the transaction usable.
    await tx.$executeRaw`ROLLBACK TO SAVEPOINT intento`;
  }
}

describe('the policy and the database say the same', () => {
  it('for every role, every action and every state', async () => {
    const world = await inRollback(ADMIN, async (tx) => {
      const w = await (await build())(tx);
      const compared: string[] = [];
      const mismatches: string[] = [];
      const differences = new Set<string>();

      for (const scenario of w.scenarios) {
        const facts = {
          creadoPorId: w.ids.dueno,
          asignadoAId: scenario.assigned ? w.ids.encargado : null,
          estado: scenario.estado,
        };
        for (const actor of ACTORS) {
          for (const action of [
            'ver',
            'ver_notas',
            'editar',
            'cancelar',
            'cambiar_estado',
            'editar_notas',
            'reabrir',
            'asignar',
          ] as const) {
            const database = await databaseAllows(tx, w, actor, action, scenario);
            if (database === undefined) continue;
            // `otro_dba` is "a DBA that is not the encargado" and, when nobody is assigned, any DBA.
            const policy = decidirAccesoSolicitud(
              { id: w.ids[actor], rol: ROL_OF[actor] },
              action,
              facts,
            ).permitido;
            compared.push(`${scenario.name}|${actor}|${action}`);
            if (policy === database) continue;
            // "no-encargado": a DBA that is not the one assigned (another one, or nobody is assigned yet)
            const who =
              ROL_OF[actor] === 'trabajador' && facts.asignadoAId !== w.ids[actor]
                ? 'no-encargado'
                : actor;
            const key = `${ROL_OF[actor]}|${action}|${who}`;
            if (policy === false && database === true && (DIFFERENCES[key] || GAPS[key])) {
              differences.add(key);
              continue;
            }
            mismatches.push(
              `${scenario.name} · ${actor} · ${action}: policy ${policy ? 'allows' : 'refuses'}, database ${database ? 'allows' : 'refuses'}`,
            );
          }
        }
      }
      return { compared, mismatches, differences };
    });

    expect(world.mismatches).toEqual([]);
    // the check is not blind: it compared a lot, and the declared differences really exist (if one stops existing,
    // remove it from the list so that the list says the truth)
    expect(world.compared.length).toBeGreaterThan(150);
    expect([...world.differences].sort()).toEqual(
      [...Object.keys(DIFFERENCES), ...Object.keys(GAPS)].sort(),
    );
  });
});

describe('who may ask for a change of estado (D-109)', () => {
  const states = ['asignado', 'en_curso', 'pendiente'] as const;

  it('the programador can only cancel; the DBA cannot send its own solicitud back to Asignado', async () => {
    await inRollback(ADMIN, async (tx) => {
      const w = await (await build())(tx);
      const attempt = async (actor: ActorName, scenario: Scenario, estado: SolicitudEstado) => {
        await actAs(tx, ROLE_OF[actor], w.ids[actor]);
        await tx.$executeRaw`SAVEPOINT intento`;
        try {
          return await tx.solicitud.updateMany({ where: { id: scenario.id }, data: { estado } });
        } catch (error) {
          return readDatabaseError(error).message;
        } finally {
          await tx.$executeRaw`ROLLBACK TO SAVEPOINT intento`;
        }
      };
      const find = (name: string) => w.scenarios.find((s) => s.name === name)!;

      for (const name of states) {
        // the owner: every valid next estado except cancelling is refused, with the rule's own message
        for (const estado of ['en_curso', 'pendiente', 'finalizado', 'asignado'] as const) {
          if (estado === name) continue;
          expect(await attempt('dueno', find(name), estado), `${name} → ${estado}`).toMatch(
            /solo puede cancelar|Transición no permitida/,
          );
        }
      }
      // and the DBA, who does the work, is refused only the one that is reassigning
      for (const name of ['en_curso', 'pendiente'] as const) {
        expect(await attempt('encargado', find(name), 'asignado'), name).toMatch(
          /asigna o reasigna/,
        );
      }
      expect(await attempt('encargado', find('en_curso'), 'pendiente')).toEqual({ count: 1 });
      expect(await attempt('administrador', find('en_curso'), 'asignado')).toEqual({ count: 1 });
      expect(await attempt('dueno', find('en_curso'), 'cancelado')).toEqual({ count: 1 });
    });
  });
});

describe('SolicitudAccessService', () => {
  /** Runs `fn` as `actor`, with the real role, over the scenarios. */
  const asActor = <T>(
    actor: ActorName,
    fn: (tx: Tx, world: World, user: SessionUser) => Promise<T>,
  ): Promise<T> =>
    inRollback(ADMIN, async (tx) => {
      const world = await (await build())(tx);
      await actAs(tx, ROLE_OF[actor], world.ids[actor]);
      return fn(tx, world, asUser(actor, world));
    });
  const byName = (world: World, name: string) => world.scenarios.find((s) => s.name === name)!;

  it('lets through what is allowed and gives back the facts it decided with', async () => {
    await asActor('encargado', async (tx, world, user) => {
      const s = byName(world, 'en_curso');
      expect(await service.authorize(tx, user, 'editar', s.id)).toEqual({
        id: s.id,
        creadoPorId: world.ids.dueno,
        asignadoAId: world.ids.encargado,
        estado: 'en_curso',
      });
    });
  });

  it('a programador and the solicitud of another: 404, as if it did not exist', async () => {
    await asActor('otro_programador', async (tx, world, user) => {
      for (const action of ['ver', 'editar', 'cancelar'] as const) {
        const error = await service
          .authorize(tx, user, action, byName(world, 'en_curso').id)
          .catch((e: unknown) => e);
        expect(error, action).toBeInstanceOf(RegistroNotFoundError);
        expect(error).toMatchObject({ message: MENSAJE_NO_EXISTE });
      }
    });
  });

  it('a DBA that is not the encargado can open it but not touch it: 403 with the reason', async () => {
    await asActor('otro_dba', async (tx, world, user) => {
      const s = byName(world, 'en_curso');
      await expect(service.authorize(tx, user, 'ver', s.id)).resolves.toMatchObject({ id: s.id });
      const error = await service.authorize(tx, user, 'editar', s.id).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ForbiddenException);
      expect(error).toMatchObject({ message: 'Esta solicitud la atiende otra persona.' });
      const unassigned = await service
        .authorize(tx, user, 'editar', byName(world, 'solicitado').id)
        .catch((e: unknown) => e);
      expect(unassigned).toMatchObject({ message: 'Esta solicitud todavía no tiene encargado.' });
    });
  });

  it('closed solicitudes are refused with their own reason, also to the owner and the administrador', async () => {
    await asActor('dueno', async (tx, world, user) => {
      const error = await service
        .authorize(tx, user, 'editar', byName(world, 'finalizado').id)
        .catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ForbiddenException);
      expect(error).toMatchObject({
        message: 'La solicitud ya está finalizada y no se puede modificar.',
      });
    });
    await asActor('administrador', async (tx, world, user) => {
      const error = await service
        .authorize(tx, user, 'cancelar', byName(world, 'cancelado_con_encargado').id)
        .catch((e: unknown) => e);
      expect(error).toMatchObject({ message: 'La solicitud está cancelada y ya no se modifica.' });
    });
  });

  it('a solicitud that does not exist, or an id that cannot be one, is a 404 and never reaches the database', async () => {
    await asActor('administrador', async (tx, _world, user) => {
      for (const id of [999_999_999, 0, -1, 1.5, Number.NaN, Number.MAX_SAFE_INTEGER + 2]) {
        await expect(service.authorize(tx, user, 'ver', id), String(id)).rejects.toBeInstanceOf(
          RegistroNotFoundError,
        );
      }
    });
  });

  it('only the programador may create', async () => {
    await asActor('dueno', async (_tx, _world, user) => {
      expect(() => service.authorizeCreate(user)).not.toThrow();
    });
    for (const actor of ['encargado', 'administrador'] as const) {
      await asActor(actor, async (_tx, _world, user) => {
        expect(() => service.authorizeCreate(user)).toThrow(ForbiddenException);
      });
    }
  });

  it('scope(): each role lists exactly its solicitudes, with the columns it may read', async () => {
    const expected: Record<ActorName, (w: World) => number[]> = {
      dueno: (w) => w.scenarios.map((s) => s.id),
      otro_programador: () => [],
      encargado: (w) => w.scenarios.filter((s) => s.assigned).map((s) => s.id),
      otro_dba: () => [],
      administrador: (w) => w.scenarios.map((s) => s.id),
    };
    for (const actor of ACTORS) {
      await asActor(actor, async (tx, world, user) => {
        const { where, select } = service.scope(user);
        const rows = await tx.solicitud.findMany({
          where: { AND: [where, { id: { in: world.scenarios.map((s) => s.id) } }] },
          select,
        });
        expect(
          rows.map((r) => r.id).sort((a, b) => a - b),
          actor,
        ).toEqual(expected[actor](world).sort((a, b) => a - b));
        // the Notas travel only to the department
        if (ROL_OF[actor] === 'programador') {
          expect(select).not.toHaveProperty('notas');
          expect(select).toEqual(solicitudProgramadorSelect);
        } else {
          expect(select).toHaveProperty('notas', true);
        }
      });
    }
  });

  it('selectFor(): the Notas only to the encargado and the administrador, also when reading by identifier', async () => {
    await asActor('otro_dba', async (tx, world, user) => {
      const s = byName(world, 'en_curso');
      const facts = await service.authorize(tx, user, 'ver', s.id);
      const select = service.selectFor(user, facts);
      expect(select).not.toHaveProperty('notas');
      // and the read works with it
      await expect(
        tx.solicitud.findUnique({ where: { id: s.id }, select }),
      ).resolves.not.toBeNull();
    });
    await asActor('encargado', async (tx, world, user) => {
      const s = byName(world, 'en_curso');
      const select = service.selectFor(user, await service.authorize(tx, user, 'ver', s.id));
      expect(select).toHaveProperty('notas', true);
      await expect(
        tx.solicitud.findUnique({ where: { id: s.id }, select }),
      ).resolves.toHaveProperty('notas');
    });
    await asActor('dueno', async (tx, world, user) => {
      const s = byName(world, 'en_curso');
      const select = service.selectFor(user, await service.authorize(tx, user, 'ver', s.id));
      expect(select).toEqual(solicitudProgramadorSelect);
    });
  });
});

describe('every route of the solicitudes goes through the policy', () => {
  const SRC = path.resolve(import.meta.dirname, '../src');

  it('the controllers of /solicitudes use SolicitudAccessService', async () => {
    const routes = await readRoutes();
    const solicitudes = routes.filter(
      (r) => r.url === '/solicitudes' || r.url.startsWith('/solicitudes/'),
    );
    // Today there are none (they arrive with HU-21.1 and the following). When they do, the controller that
    // declares them has to ask the policy: a route that reads or writes a solicitud without `authorize`,
    // `authorizeCreate` or `scope` is exactly the mistake this spec exists to catch.
    const files = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.controller.ts'))
      .filter((file) =>
        /@Controller\(\s*['"`]solicitudes/.test(readFileSync(path.join(SRC, file), 'utf8')),
      );
    expect(files.length > 0 || solicitudes.length === 0).toBe(true);
    for (const file of files) {
      const text = readFileSync(path.join(SRC, file), 'utf8');
      expect(text, file).toContain('SolicitudAccessService');
      expect(text, file).toMatch(/\.(authorize|authorizeCreate|scope)\(/);
    }
  });

  it('the service is registered where the solicitudes are', () => {
    const module = readFileSync(path.join(SRC, 'solicitudes/solicitudes.module.ts'), 'utf8');
    expect(module).toMatch(/providers:\s*\[[^\]]*SolicitudAccessService/);
    expect(module).toMatch(/exports:\s*\[[^\]]*SolicitudAccessService/);
  });
});
