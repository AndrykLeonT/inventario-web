// What each database role can and cannot do, through the path the application uses: TransactionService and
// the Prisma client (HT-27, D-97). The SQL-only version of some of these checks is in roles.spec.ts.
// Data is prepared as administrador and then looked at from another role with actAs(); everything ends in
// ROLLBACK. A rejection aborts the transaction, so each rejection has its own run.
import { afterAll, describe, expect, it } from 'vitest';
import {
  proyectoProgramadorSelect,
  servicioProgramadorSelect,
  solicitudProgramadorSelect,
  usuarioProgramadorSelect,
} from '../src/prisma/programador-select.js';
import { PERMISSION_PATTERN } from './utils/db.ts';
import {
  actAs,
  closeDatabase,
  database,
  expectDatabaseRejection,
  inRollback,
  type Tx,
} from './utils/transaction.ts';

afterAll(closeDatabase);

const ADMIN = { rol: 'rol_administrador', usuarioId: 1 } as const;

async function createUsuario(tx: Tx, usuario: string, rol: 'programador' | 'trabajador') {
  const { id } = await tx.usuario.create({
    data: {
      nombre_completo: `Usuario ${usuario}`,
      usuario,
      contrasena_hash: 'hash-de-prueba',
      rol,
    },
    select: { id: true }, // RETURNING * would ask for contrasena_hash, which no role can read
  });
  return id;
}

/** Two programadores, each with one solicitud, and two workers of the department. Runs as administrador. */
async function fixture(tx: Tx) {
  const p1 = await createUsuario(tx, 'prog_uno', 'programador');
  const p2 = await createUsuario(tx, 'prog_dos', 'programador');
  const d1 = await createUsuario(tx, 'dba_uno', 'trabajador');
  const d2 = await createUsuario(tx, 'dba_dos', 'trabajador');

  const crearSolicitud = async (programador: number, oficio: string) => {
    await actAs(tx, 'rol_programador', programador);
    return tx.solicitud.create({
      data: {
        num_oficio: oficio,
        proyecto_nuevo_nombre: `Proyecto ${oficio}`,
        dependencia_texto: 'Dependencia',
        responsable: 'Responsable',
      },
      select: solicitudProgramadorSelect,
    });
  };
  const s1 = await crearSolicitud(p1, 'OF-1');
  const s2 = await crearSolicitud(p2, 'OF-2');
  await actAs(tx, 'rol_administrador', 1);
  return { p1, p2, d1, d2, s1, s2 };
}

type Fixture = Awaited<ReturnType<typeof fixture>>;

/** Prepares the fixture as administrador and runs `fn`; everything is rolled back. */
const withFixture = <T>(fn: (tx: Tx, f: Fixture) => Promise<T>) =>
  inRollback(ADMIN, async (tx) => fn(tx, await fixture(tx)));

/** Same, for tests that must end in a rejection (the error propagates out of the transaction). */
const withFixtureRejected = (fn: (tx: Tx, f: Fixture) => Promise<unknown>, pattern: RegExp) =>
  expectDatabaseRejection(
    database.run(ADMIN, async (tx) => fn(tx, await fixture(tx))),
    pattern,
  );

describe('rol_login (authentication, before knowing who it is)', () => {
  it('finds the user, with its hash, and manages sessions', async () => {
    await inRollback({ rol: 'rol_login' }, async (tx) => {
      const admin = await tx.usuario.findFirst({ where: { usuario: 'admin' } });
      expect(admin?.contrasena_hash).toBeDefined();
    });
    await inRollback({ rol: 'rol_login', usuarioId: 1 }, async (tx) => {
      const ahora = new Date();
      await tx.sesion.create({
        data: {
          id: 'sesion-de-prueba',
          usuario_id: 1,
          expira_en: new Date(ahora.getTime() + 60 * 60_000),
        },
      });
      expect(await tx.sesion.count({ where: { id: 'sesion-de-prueba' } })).toBe(1);
      await tx.sesion.delete({ where: { id: 'sesion-de-prueba' } });
      expect(await tx.sesion.count({ where: { id: 'sesion-de-prueba' } })).toBe(0);
    });
  });

  it('updates the attempt counters and the last access, and the history does not record them', async () => {
    const campos = await inRollback({ rol: 'rol_login', usuarioId: 1 }, async (tx) => {
      await tx.usuario.update({
        where: { id: 1 },
        data: { intentos_fallidos: 3, bloqueado_hasta: new Date(), ultimo_acceso_en: new Date() },
      });
      // rol_login cannot read the history; the check is made as administrador.
      await actAs(tx, 'rol_administrador', 1);
      return tx.$queryRaw<{ campo: string | null }[]>`
        SELECT campo FROM historial_cambios WHERE tabla = 'usuario' AND registro_id = 1`;
    });
    expect(campos.filter((r) => r.campo !== null)).toEqual([]);
  });

  it('writing the counters needs the id of the user who is logging in (the database asks who writes)', async () => {
    await expectDatabaseRejection(
      database.run({ rol: 'rol_login' }, (tx) =>
        tx.usuario.update({ where: { id: 1 }, data: { intentos_fallidos: 1 } }),
      ),
      /Escritura rechazada/,
    );
  });

  it.each<[string, (tx: Tx) => Promise<unknown>]>([
    ['proyecto', (tx: Tx) => tx.proyecto.findMany({ select: { id: true } })],
    ['solicitud', (tx: Tx) => tx.solicitud.findMany({ select: { id: true } })],
    ['historial_cambios', (tx: Tx) => tx.historial_cambios.findMany({ take: 1 })],
  ])('cannot read %s', async (_tabla, query) => {
    await expectDatabaseRejection(
      database.run({ rol: 'rol_login', usuarioId: 1 }, query),
      PERMISSION_PATTERN,
    );
  });

  it('cannot change a password or a role, nor create users', async () => {
    const login = { rol: 'rol_login', usuarioId: 1 } as const;
    await expectDatabaseRejection(
      database.run(login, (tx) =>
        tx.usuario.update({
          where: { id: 1 },
          data: { contrasena_hash: 'otro' },
          select: { id: true },
        }),
      ),
      PERMISSION_PATTERN,
    );
    await expectDatabaseRejection(
      database.run(login, (tx) =>
        tx.usuario.update({ where: { id: 1 }, data: { rol: 'programador' }, select: { id: true } }),
      ),
      PERMISSION_PATTERN,
    );
    await expectDatabaseRejection(
      database.run(login, (tx) => createUsuario(tx, 'intruso', 'programador')),
      PERMISSION_PATTERN,
    );
  });
});

describe('rol_programador', () => {
  it('a query without select is rejected: it would also ask for the notes', async () => {
    await withFixtureRejected(async (tx, f) => {
      await actAs(tx, 'rol_programador', f.p1);
      await tx.solicitud.findMany();
    }, PERMISSION_PATTERN);
  });

  it('asking for the notes explicitly is rejected', async () => {
    await withFixtureRejected(async (tx, f) => {
      await actAs(tx, 'rol_programador', f.p1);
      await tx.solicitud.findMany({ select: { ...solicitudProgramadorSelect, notas: true } });
    }, PERMISSION_PATTERN);
  });

  it('with its select it sees only its own solicitudes, and no notes', async () => {
    const { visibles, delOtro } = await withFixture(async (tx, f) => {
      await actAs(tx, 'rol_programador', f.p1);
      return {
        visibles: await tx.solicitud.findMany({ select: solicitudProgramadorSelect }),
        delOtro: await tx.solicitud.findUnique({
          where: { id: f.s2.id },
          select: solicitudProgramadorSelect,
        }),
      };
    });
    expect(visibles.map((s) => s.num_oficio)).toEqual(['OF-1']);
    expect(visibles[0]).not.toHaveProperty('notas');
    expect(delOtro).toBeNull(); // by identifier too: another programmer's solicitud does not exist for it
  });

  it('edits its own solicitud but not another one', async () => {
    const { propia, ajena, ajenaDespues } = await withFixture(async (tx, f) => {
      await actAs(tx, 'rol_programador', f.p1);
      const propia = await tx.solicitud.updateMany({
        where: { id: f.s1.id },
        data: { responsable: 'Nuevo responsable' },
      });
      const ajena = await tx.solicitud.updateMany({
        where: { id: f.s2.id },
        data: { responsable: 'Intruso' },
      });
      await actAs(tx, 'rol_administrador', 1);
      const ajenaDespues = await tx.solicitud.findUnique({
        where: { id: f.s2.id },
        select: { responsable: true },
      });
      return { propia: propia.count, ajena: ajena.count, ajenaDespues };
    });
    expect(propia).toBe(1);
    expect(ajena).toBe(0);
    expect(ajenaDespues?.responsable).toBe('Responsable');
  });

  it('cannot create a solicitud already assigned, nor set the notes or the folio by hand', async () => {
    await withFixtureRejected(async (tx, f) => {
      await actAs(tx, 'rol_programador', f.p1);
      await tx.solicitud.create({
        data: {
          num_oficio: 'OF-X',
          proyecto_nuevo_nombre: 'X',
          dependencia_texto: 'X',
          responsable: 'X',
          estado: 'asignado',
        },
        select: { id: true },
      });
    }, PERMISSION_PATTERN);
    await withFixtureRejected(async (tx, f) => {
      await actAs(tx, 'rol_programador', f.p1);
      await tx.solicitud.updateMany({ where: { id: f.s1.id }, data: { notas: 'Mis notas' } });
    }, PERMISSION_PATTERN);
    await withFixtureRejected(async (tx, f) => {
      await actAs(tx, 'rol_programador', f.p1);
      await tx.solicitud.updateMany({ where: { id: f.s1.id }, data: { folio: 'SOL-2026-9999' } });
    }, PERMISSION_PATTERN);
  });

  it('sees the names of all the projects, and nothing else of the inventory', async () => {
    const proyectos = await withFixture(async (tx, f) => {
      const dependencia = await tx.dependencia.create({ data: { nombre: 'Dependencia' } });
      await tx.proyecto.create({
        data: { nombre: 'Proyecto de todos', dependencia_id: dependencia.id },
      });
      await actAs(tx, 'rol_programador', f.p2);
      return tx.proyecto.findMany({ select: proyectoProgramadorSelect });
    });
    expect(proyectos.map((p) => p.nombre)).toContain('Proyecto de todos');
    await withFixtureRejected(async (tx, f) => {
      await actAs(tx, 'rol_programador', f.p1);
      await tx.proyecto.findMany(); // descripcion, notas, fecha_vencimiento...
    }, PERMISSION_PATTERN);
  });

  it('sees only the services created for its own tarjetas', async () => {
    const { deP1, deP2 } = await withFixture(async (tx, f) => {
      await actAs(tx, 'rol_programador', f.p1);
      const tarjeta = await tx.elemento_solicitado.create({
        data: { solicitud_id: f.s1.id, tipo: 'aplicacion', nombre: 'Aplicación de uno' },
      });
      await actAs(tx, 'rol_administrador', 1);
      const dependencia = await tx.dependencia.create({ data: { nombre: 'Dependencia' } });
      const proyecto = await tx.proyecto.create({
        data: { nombre: 'Proyecto del servicio', dependencia_id: dependencia.id },
      });
      const servicio = await tx.servicio.create({
        data: { tipo: 'aplicacion', nombre: 'Aplicación de uno', proyecto_id: proyecto.id },
      });
      await tx.aplicacion.create({ data: { servicio_id: servicio.id } });
      await tx.elemento_solicitado.update({
        where: { id: tarjeta.id },
        data: { servicio_id: servicio.id },
      });
      await actAs(tx, 'rol_programador', f.p1);
      const deP1 = await tx.servicio.findMany({ select: servicioProgramadorSelect });
      await actAs(tx, 'rol_programador', f.p2);
      const deP2 = await tx.servicio.findMany({ select: servicioProgramadorSelect });
      return { deP1, deP2 };
    });
    expect(deP1.map((s) => s.nombre)).toEqual(['Aplicación de uno']);
    expect(deP2).toEqual([]);
  });

  it('sees itself and no other user, and never a password hash', async () => {
    const usuarios = await withFixture(async (tx, f) => {
      await actAs(tx, 'rol_programador', f.p1);
      return tx.usuario.findMany({ select: usuarioProgramadorSelect });
    });
    expect(usuarios).toHaveLength(1);
    await withFixtureRejected(async (tx, f) => {
      await actAs(tx, 'rol_programador', f.p1);
      await tx.usuario.findMany({ select: { id: true, contrasena_hash: true } });
    }, PERMISSION_PATTERN);
  });

  it('cannot read the history, nor write in the inventory', async () => {
    await withFixtureRejected(async (tx, f) => {
      await actAs(tx, 'rol_programador', f.p1);
      await tx.historial_cambios.findMany({ take: 1 });
    }, PERMISSION_PATTERN);
    await withFixtureRejected(async (tx, f) => {
      await actAs(tx, 'rol_programador', f.p1);
      await tx.dependencia.create({ data: { nombre: 'Colada' } });
    }, PERMISSION_PATTERN);
  });
});

describe('rol_dba', () => {
  it('sees every solicitud but modifies only the ones assigned to it', async () => {
    const r = await withFixture(async (tx, f) => {
      await tx.solicitud.update({
        where: { id: f.s1.id },
        data: { asignado_a_id: f.d1, estado: 'asignado' },
        select: { id: true },
      });
      await actAs(tx, 'rol_dba', f.d1);
      const vistas = await tx.solicitud.count();
      const propia = await tx.solicitud.updateMany({
        where: { id: f.s1.id },
        data: { responsable: 'Cambiado por su encargado' },
      });
      const ajena = await tx.solicitud.updateMany({
        where: { id: f.s2.id },
        data: { responsable: 'No es suya' },
      });
      await actAs(tx, 'rol_dba', f.d2);
      const deOtroDba = await tx.solicitud.updateMany({
        where: { id: f.s1.id },
        data: { responsable: 'Tampoco' },
      });
      return { vistas, propia: propia.count, ajena: ajena.count, deOtroDba: deOtroDba.count };
    });
    expect(r).toEqual({ vistas: 2, propia: 1, ajena: 0, deOtroDba: 0 });
  });

  it('manages the inventory', async () => {
    await withFixture(async (tx, f) => {
      await actAs(tx, 'rol_dba', f.d1);
      const dependencia = await tx.dependencia.create({ data: { nombre: 'Del DBA' } });
      const proyecto = await tx.proyecto.create({
        data: { nombre: 'Proyecto del DBA', dependencia_id: dependencia.id },
      });
      expect(proyecto.id).toBeGreaterThan(0);
    });
  });

  it('cannot read anyone’s password hash', async () => {
    await withFixtureRejected(async (tx, f) => {
      await actAs(tx, 'rol_dba', f.d1);
      await tx.usuario.findMany();
    }, PERMISSION_PATTERN);
  });

  it('cannot create users nor assign solicitudes', async () => {
    await withFixtureRejected(async (tx, f) => {
      await actAs(tx, 'rol_dba', f.d1);
      await createUsuario(tx, 'creado_por_dba', 'programador');
    }, PERMISSION_PATTERN);
    await withFixtureRejected(async (tx, f) => {
      await actAs(tx, 'rol_dba', f.d1);
      await tx.solicitud.update({
        where: { id: f.s2.id },
        data: { asignado_a_id: f.d1, estado: 'asignado' },
        select: { id: true },
      });
    }, PERMISSION_PATTERN); // assigning is a column the DBA has no UPDATE on: rejected before RLS
  });
});

describe('rol_administrador', () => {
  it('sees and modifies every solicitud, and assigns them', async () => {
    const r = await withFixture(async (tx, f) => {
      const vistas = await tx.solicitud.count();
      const a = await tx.solicitud.updateMany({
        where: { id: f.s1.id },
        data: { responsable: 'Uno' },
      });
      const b = await tx.solicitud.updateMany({
        where: { id: f.s2.id },
        data: { responsable: 'Dos' },
      });
      await tx.solicitud.update({
        where: { id: f.s2.id },
        data: { asignado_a_id: f.d2, estado: 'asignado' },
        select: { id: true },
      });
      return { vistas, a: a.count, b: b.count };
    });
    expect(r).toEqual({ vistas: 2, a: 1, b: 1 });
  });

  it('manages users but cannot read anyone’s password hash', async () => {
    await withFixture(async (tx) => {
      const id = await createUsuario(tx, 'creado_por_admin', 'programador');
      expect(id).toBeGreaterThan(0);
    });
    await withFixtureRejected(async (tx) => {
      await tx.usuario.findMany();
    }, PERMISSION_PATTERN);
  });
});
