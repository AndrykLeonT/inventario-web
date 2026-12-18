// What the suggestions return, with real data and the real database roles (HT-07, D-41, D-90, D-91). Every test builds
// its data as administrador inside a transaction that ends in ROLLBACK, and then asks through SugerenciasService with
// the role of each person.
import { afterAll, describe, expect, it } from 'vitest';
import { ForbiddenException } from '@nestjs/common';
import {
  MENSAJE_SUGERENCIAS_SIN_ACCESO,
  PARECIDO_MAXIMO,
  type EntidadSugerencia,
} from '@inventario/shared';
import { consultaSugerencias, FUENTES } from '../src/sugerencias/fuentes.js';
import type { SugerenciasQuery } from '../src/sugerencias/sugerencias.dto.js';
import { SugerenciasService } from '../src/sugerencias/sugerencias.service.js';
import { PERMISSION_PATTERN } from './utils/db.ts';
import {
  actAs,
  closeDatabase,
  expectDatabaseRejection,
  inRollback,
  transactionOver,
  type Tx,
} from './utils/transaction.ts';

afterAll(closeDatabase);

const ADMIN = { rol: 'rol_administrador', usuarioId: 1 } as const;
const DBA = { rol: 'rol_dba', usuarioId: 1 } as const;
const PROGRAMADOR = { rol: 'rol_programador', usuarioId: 1 } as const;

const query = (
  entidad: EntidadSugerencia,
  texto: string,
  extra: Partial<SugerenciasQuery> = {},
): SugerenciasQuery => ({ entidad, texto, limite: 8, ...extra });

/** Data of the whole spec, created as administrador. */
async function crearDatos(tx: Tx) {
  await actAs(tx, 'rol_administrador', 1);
  const educacion = await tx.dependencia.create({ data: { nombre: 'Secretaría de Educación' } });
  const salud = await tx.dependencia.create({ data: { nombre: 'Secretaría de Salud' } });
  const antigua = await tx.dependencia.create({
    data: { nombre: 'Instituto Antiguo', activo: false },
  });
  await tx.area.createMany({
    data: [
      { dependencia_id: educacion.id, nombre: 'Dirección de Sistemas' },
      { dependencia_id: educacion.id, nombre: 'Dirección Académica' },
      { dependencia_id: salud.id, nombre: 'Dirección de Sistemas' },
    ],
  });
  const proyecto = (nombre: string) =>
    tx.proyecto.create({ data: { nombre, dependencia_id: educacion.id }, select: { id: true } });
  const nomina = await proyecto('Sistema de Nómina_2');
  const becas = await proyecto('Sistema de Becas');
  const becas2026 = await proyecto('Becas 2026');
  const eliminado = await proyecto('Sistema Eliminado');
  await tx.proyecto.update({
    where: { id: eliminado.id },
    data: { eliminado_en: new Date(), eliminado_por_id: 1 },
    select: { id: true },
  });
  await tx.criticidad.create({ data: { nombre: 'Zona gris (Tier 9)', activo: false } });
  await tx.host_fisico.create({ data: { nombre: 'SRV-01' } });
  await tx.host_fisico.create({ data: { nombre: 'srv-02' } });
  return { educacion, salud, antigua, nomina, becas, becas2026 };
}

/** Runs `fn` with the data created, a service over the same transaction, and ends in rollback. */
const conDatos = <T>(
  fn: (
    service: SugerenciasService,
    datos: Awaited<ReturnType<typeof crearDatos>>,
    tx: Tx,
  ) => Promise<T>,
) =>
  inRollback(ADMIN, async (tx) => {
    const datos = await crearDatos(tx);
    return fn(new SugerenciasService(transactionOver(tx)), datos, tx);
  });

const valores = (lista: { valor: string }[]) => lista.map((s) => s.valor);

describe('sugerir', () => {
  it('ignores case, accents, spaces, hyphens and underscores', async () => {
    await conDatos(async (service) => {
      for (const texto of ['nomina', 'NÓMINA', 'sistema de nomina', 'sistemadenomina2', 'DE_NOM']) {
        const lista = await service.sugerir(ADMIN, 'administrador', query('proyecto', texto));
        expect(valores(lista), texto).toEqual(['Sistema de Nómina_2']);
      }
    });
  });

  it('puts the ones that start with what was typed first', async () => {
    await conDatos(async (service) => {
      const lista = await service.sugerir(ADMIN, 'administrador', query('proyecto', 'becas'));
      expect(valores(lista)).toEqual(['Becas 2026', 'Sistema de Becas']);
      expect(lista[0]).toMatchObject({ id: expect.any(Number) });
    });
  });

  it('never gives a project that was deleted', async () => {
    await conDatos(async (service) => {
      const lista = await service.sugerir(ADMIN, 'administrador', query('proyecto', 'eliminado'));
      expect(lista).toEqual([]);
    });
  });

  it('respects the limit, and with nothing typed it gives the first ones in order', async () => {
    await conDatos(async (service) => {
      const dos = await service.sugerir(
        ADMIN,
        'administrador',
        query('proyecto', '', { limite: 2 }),
      );
      expect(valores(dos)).toEqual(['Becas 2026', 'Sistema de Becas']);
    });
  });

  it('takes % _ and quotes as plain characters, not as wildcards', async () => {
    await conDatos(async (service) => {
      for (const texto of ['%', '_%', "'; DROP TABLE proyecto; --", '\\']) {
        // the underscore is ignored (like the unique index does), so "_%" is "%": nothing has a %
        const lista = await service.sugerir(ADMIN, 'administrador', query('proyecto', texto));
        expect(lista, texto).toEqual([]);
      }
    });
  });

  it('does not suggest what is inactive in a catalog or a dependencia, and marks activo on the rest', async () => {
    await conDatos(async (service) => {
      expect(await service.sugerir(ADMIN, 'administrador', query('criticidad', 'tier 9'))).toEqual(
        [],
      );
      const tier2 = await service.sugerir(ADMIN, 'administrador', query('criticidad', 'tier 2'));
      expect(tier2).toEqual([{ id: expect.any(Number), valor: 'Alta (Tier 2)', activo: true }]);
      expect(
        await service.sugerir(ADMIN, 'administrador', query('dependencia', 'antiguo')),
      ).toEqual([]);
    });
  });

  it('searches the areas inside the dependencia that was chosen', async () => {
    await conDatos(async (service, d) => {
      const educacion = await service.sugerir(
        ADMIN,
        'administrador',
        query('area', 'direccion', { dependenciaId: d.educacion.id }),
      );
      expect(valores(educacion)).toEqual(['Dirección Académica', 'Dirección de Sistemas']);
      const salud = await service.sugerir(
        ADMIN,
        'administrador',
        query('area', 'direccion', { dependenciaId: d.salud.id }),
      );
      expect(valores(salud)).toEqual(['Dirección de Sistemas']);
    });
  });

  it('the soft normalization of names keeps the hyphen: srv-01 is not srv01', async () => {
    await conDatos(async (service) => {
      expect(
        valores(await service.sugerir(DBA, 'trabajador', query('host_fisico', 'SRV-0'))),
      ).toEqual(['SRV-01', 'srv-02']);
      expect(await service.sugerir(DBA, 'trabajador', query('host_fisico', 'srv0'))).toEqual([]);
    });
  });
});

describe('parecido', () => {
  it('the same once normalized is `exacto`, and it is not repeated among the similar ones', async () => {
    await conDatos(async (service, d) => {
      for (const texto of [
        'Sistema de Becas',
        'sistema   de BECAS',
        'sistema_de-becas',
        'Sistémà de Bécas',
      ]) {
        const parecido = await service.parecido(ADMIN, 'administrador', query('proyecto', texto));
        expect(parecido.exacto, texto).toEqual({ id: d.becas.id, valor: 'Sistema de Becas' });
        expect(valores(parecido.similares), texto).not.toContain('Sistema de Becas');
      }
    });
  });

  it('what contains it, or is contained in it, is similar but not the same', async () => {
    await conDatos(async (service) => {
      const dentro = await service.parecido(
        ADMIN,
        'administrador',
        query('proyecto', 'Sistema de Beca'),
      );
      expect(dentro.exacto).toBeNull();
      expect(valores(dentro.similares)).toEqual(['Sistema de Becas']);

      const fuera = await service.parecido(
        ADMIN,
        'administrador',
        query('proyecto', 'Sistema de Becas Plus'),
      );
      expect(fuera.exacto).toBeNull();
      expect(valores(fuera.similares)).toEqual(['Sistema de Becas']);
    });
  });

  it('a very short text is similar to nothing: "abc" is inside half the names', async () => {
    await conDatos(async (service) => {
      for (const texto of ['abc', 'Sis', 'be', '', '   ', '--']) {
        expect(
          await service.parecido(ADMIN, 'administrador', query('proyecto', texto)),
          texto,
        ).toEqual({
          exacto: null,
          similares: [],
        });
      }
    });
  });

  it('shows at most three similar ones', async () => {
    await inRollback(ADMIN, async (tx) => {
      const datos = await crearDatos(tx);
      for (const n of [1, 2, 3, 4, 5]) {
        await tx.proyecto.create({
          data: { nombre: `Reportes mensuales ${n}`, dependencia_id: datos.educacion.id },
        });
      }
      const service = new SugerenciasService(transactionOver(tx));
      const parecido = await service.parecido(
        ADMIN,
        'administrador',
        query('proyecto', 'Reportes mensuales'),
      );
      expect(parecido.exacto).toBeNull();
      expect(parecido.similares).toHaveLength(PARECIDO_MAXIMO);
    });
  });

  it('an inactive value still exists for the warning (its unique index counts it) and says so', async () => {
    await conDatos(async (service, d) => {
      const dependencia = await service.parecido(
        DBA,
        'trabajador',
        query('dependencia', 'instituto antiguo'),
      );
      expect(dependencia.exacto).toEqual({
        id: d.antigua.id,
        valor: 'Instituto Antiguo',
        activo: false,
      });
      const criticidad = await service.parecido(
        DBA,
        'trabajador',
        query('criticidad', 'ZONA  gris (tier 9)'),
      );
      expect(criticidad.exacto).toMatchObject({ valor: 'Zona gris (Tier 9)', activo: false });
    });
  });

  it('the same name in another dependencia is not a duplicate of the area', async () => {
    await conDatos(async (service, d) => {
      const salud = await service.parecido(
        ADMIN,
        'administrador',
        query('area', 'direccion de sistemas', { dependenciaId: d.salud.id }),
      );
      expect(salud.exacto).toMatchObject({ valor: 'Dirección de Sistemas' });
      const antigua = await service.parecido(
        ADMIN,
        'administrador',
        query('area', 'direccion de sistemas', { dependenciaId: d.antigua.id }),
      );
      expect(antigua).toEqual({ exacto: null, similares: [] });
    });
  });

  it('hosts and networks use the soft normalization: only the spaces and case are the same', async () => {
    await conDatos(async (service) => {
      expect(
        (await service.parecido(DBA, 'trabajador', query('host_fisico', ' srv-01 '))).exacto,
      ).toMatchObject({
        valor: 'SRV-01',
      });
      // "srv01" is not the same as "srv-01" for the database (a different host), so it is not `exacto`
      expect(await service.parecido(DBA, 'trabajador', query('host_fisico', 'srv01'))).toEqual({
        exacto: null,
        similares: [],
      });
    });
  });
});

describe('what each role may ask for', () => {
  it('the programador reads the names of all the projects, with only id and nombre', async () => {
    await conDatos(async (service) => {
      const lista = await service.sugerir(PROGRAMADOR, 'programador', query('proyecto', 'becas'));
      expect(lista).toEqual([
        { id: expect.any(Number), valor: 'Becas 2026' },
        { id: expect.any(Number), valor: 'Sistema de Becas' },
      ]);
      const parecido = await service.parecido(
        PROGRAMADOR,
        'programador',
        query('proyecto', 'sistema de beca'),
      );
      expect(valores(parecido.similares)).toEqual(['Sistema de Becas']);
      // What was deleted does not exist for them: the row-level policy of `proyecto` hides it (HT-07b).
      expect(
        await service.sugerir(PROGRAMADOR, 'programador', query('proyecto', 'eliminado')),
      ).toEqual([]);
      expect(
        await service.parecido(PROGRAMADOR, 'programador', query('proyecto', 'Sistema Eliminado')),
      ).toEqual({ exacto: null, similares: [] });
      // The DBA, in turn, does not get it suggested either: the query filters it for them.
      expect(await service.sugerir(DBA, 'trabajador', query('proyecto', 'eliminado'))).toEqual([]);
    });
  });

  it('the programador reads dependencias and areas (what its form needs)', async () => {
    await conDatos(async (service, d) => {
      expect(
        valores(
          await service.sugerir(PROGRAMADOR, 'programador', query('dependencia', 'secretaria')),
        ),
      ).toEqual(['Secretaría de Educación', 'Secretaría de Salud']);
      expect(
        valores(
          await service.sugerir(
            PROGRAMADOR,
            'programador',
            query('area', 'dir', { dependenciaId: d.educacion.id }),
          ),
        ),
      ).toEqual(['Dirección Académica', 'Dirección de Sistemas']);
    });
  });

  it('everything else is refused to the programador in Spanish, before the database', async () => {
    await conDatos(async (service) => {
      for (const entidad of [
        'forti',
        'criticidad',
        'sistema_operativo',
        'red',
        'vlan',
        'host_fisico',
        'servidor_virtual',
      ] as const) {
        for (const operacion of ['sugerir', 'parecido'] as const) {
          const error = await service[operacion](
            PROGRAMADOR,
            'programador',
            query(entidad, 'x'),
          ).catch((e: unknown) => e);
          expect(error, `${operacion} ${entidad}`).toBeInstanceOf(ForbiddenException);
          expect(error).toMatchObject({ message: MENSAJE_SUGERENCIAS_SIN_ACCESO });
        }
      }
    });
  });

  it('and if NestJS ever let it through, the database refuses: the programador has no privileges there', async () => {
    await inRollback(PROGRAMADOR, async (tx) => {
      for (const entidad of ['red', 'vlan', 'host_fisico', 'servidor_virtual'] as const) {
        await actAs(tx, 'rol_programador', 1);
        await tx.$executeRaw`SAVEPOINT intento`;
        await expectDatabaseRejection(
          tx.$queryRaw(consultaSugerencias(FUENTES[entidad], 'x', 5)),
          PERMISSION_PATTERN,
        );
        await tx.$executeRaw`ROLLBACK TO SAVEPOINT intento`;
      }
    });
  });

  it('the DBA and the administrador ask for everything', async () => {
    await conDatos(async (service) => {
      for (const [context, rol] of [
        [DBA, 'trabajador'],
        [ADMIN, 'administrador'],
      ] as const) {
        expect(valores(await service.sugerir(context, rol, query('criticidad', 'tier 1')))).toEqual(
          ['Crítica (Tier 1)'],
        );
        expect(await service.sugerir(context, rol, query('servidor_virtual', 'x'))).toEqual([]);
      }
    });
  });
});

describe('free texts: language and engine', () => {
  it('come from sugerencias_texto(), without id, for every role, and never from a deleted service', async () => {
    await conDatos(async (service, d, tx) => {
      const crear = async (nombre: string, motor: string) => {
        const s = await tx.servicio.create({
          data: { tipo: 'base_datos', nombre, proyecto_id: d.becas.id },
          select: { id: true },
        });
        await tx.base_datos.create({
          data: { servicio_id: s.id, motor },
          select: { servicio_id: true },
        });
        return s.id;
      };
      await crear('BD uno', 'PostgreSQL 16');
      await crear('BD dos', 'postgresql 16 '); // the same once normalized: one suggestion
      await crear('BD tres', 'MySQL');
      const borrado = await crear('BD cuatro', 'Motor Borrado');
      await tx.servicio.update({
        where: { id: borrado },
        data: { eliminado_en: new Date(), eliminado_por_id: 1 },
        select: { id: true },
      });

      for (const [context, rol] of [
        [PROGRAMADOR, 'programador'],
        [DBA, 'trabajador'],
        [ADMIN, 'administrador'],
      ] as const) {
        const lista = await service.sugerir(context, rol, query('motor', 'SQL'));
        expect(
          lista.map((s) => s.id),
          rol,
        ).toEqual([null, null]);
        expect(valores(lista), rol).toEqual(['MySQL', 'PostgreSQL 16']);
        expect(await service.sugerir(context, rol, query('motor', 'borrado'))).toEqual([]);
      }
      // the ones that start with what was typed go first
      expect(
        valores(await service.sugerir(ADMIN, 'administrador', query('motor', 'postgre'))),
      ).toEqual(['PostgreSQL 16']);

      const parecido = await service.parecido(
        PROGRAMADOR,
        'programador',
        query('motor', 'POSTGRESQL16'),
      );
      expect(parecido.exacto).toEqual({ id: null, valor: 'PostgreSQL 16' });
      expect(
        (await service.parecido(PROGRAMADOR, 'programador', query('motor', 'Postgre'))).similares,
      ).toEqual([{ id: null, valor: 'PostgreSQL 16' }]);
    });
  });
});
