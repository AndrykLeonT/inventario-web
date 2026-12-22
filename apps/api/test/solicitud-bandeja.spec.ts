// The tray of the administrador (HU-26) with the real database and roles: filters and pages. Ends in ROLLBACK.
import { afterAll, describe, expect, it } from 'vitest';
import { todayLocal, type BandejaConsulta } from '@inventario/shared';
import type { SessionUser } from '../src/auth/session.service.js';
import { parseBandejaConsulta } from '../src/solicitudes/bandeja/solicitud-bandeja.dto.js';
import { SolicitudBandejaService } from '../src/solicitudes/bandeja/solicitud-bandeja.service.js';
import { createSolicitudFixture } from './utils/solicitud-fixture.ts';
import { actAs, closeDatabase, inRollback, transactionOver } from './utils/transaction.ts';

afterAll(closeDatabase);

const ADMIN = { rol: 'rol_administrador', usuarioId: 1 } as const;
const actor = { usuarioId: 1, rol: 'administrador' } as SessionUser;

describe('the tray of the administrador', () => {
  it('filters by state, who attends, who created, proyecto and dates, and pages', async () => {
    await inRollback(ADMIN, async (tx) => {
      const f = await createSolicitudFixture(tx, '_hu26');
      await actAs(tx, 'rol_administrador', 1);
      await tx.solicitud.update({
        where: { id: f.s1.id },
        data: { asignado_a_id: f.d1, estado: 'asignado' },
        select: { id: true },
      });
      const service = new SolicitudBandejaService(transactionOver(tx));
      const mias = [f.s1.folio, f.s2.folio];
      const folios = async (consulta: BandejaConsulta) => {
        const { filas } = await service.list(actor, {}, { tamano: 'todos', ...consulta });
        return filas.map((s) => s.folio).filter((folio) => mias.includes(folio));
      };

      expect(await folios({})).toEqual([f.s2.folio, f.s1.folio]);
      expect(await folios({ estado: 'solicitado' })).toEqual([f.s2.folio]);
      expect(await folios({ encargado: f.d1 })).toEqual([f.s1.folio]);
      expect(await folios({ programador: f.p2 })).toEqual([f.s2.folio]);
      expect(await folios({ proyecto: 'PROYECTO of1_hu26' })).toEqual([f.s1.folio]);
      expect(await folios({ desde: todayLocal(), hasta: todayLocal() })).toHaveLength(2);
      expect(await folios({ hasta: '2020-01-01' })).toEqual([]);

      const pagina = await service.list(actor, {}, { programador: f.p1, pagina: 2, tamano: 12 });
      expect(pagina).toMatchObject({ filas: [], total: 1, pagina: 2 });

      const opciones = await service.opciones(actor);
      expect(opciones.encargados.map((o) => o.id)).toContain(f.d1);
      expect(opciones.programadores.map((o) => o.id)).toEqual(expect.arrayContaining([f.p1, f.p2]));
    });
  });

  it('searches by folio, proyecto or programador, only inside what the role sees', async () => {
    await inRollback({ rol: 'rol_administrador', usuarioId: 1 }, async (tx) => {
      const f = await createSolicitudFixture(tx, '_busca');
      await actAs(tx, 'rol_administrador', 1);
      const bandeja = new SolicitudBandejaService(transactionOver(tx));
      const actor = { usuarioId: 1, rol: 'administrador' } as SessionUser;
      const { folio, creado_por_id } = await tx.solicitud.findUniqueOrThrow({
        where: { id: f.s1.id },
        select: { folio: true, creado_por_id: true },
      });
      const { nombre_completo } = await tx.usuario.findUniqueOrThrow({
        where: { id: creado_por_id },
        select: { nombre_completo: true },
      });
      const ids = async (buscar: string, scope = {}) =>
        (await bandeja.list(actor, scope, { buscar })).filas.map((fila) => fila.id);

      expect(await ids(folio.toLowerCase())).toContain(f.s1.id);
      expect(await ids(nombre_completo.toUpperCase())).toContain(f.s1.id);
      expect(await ids('no hay nada asi')).toEqual([]);
      expect(await ids(folio, { id: { in: [] } })).toEqual([]);
    });
  });

  it('refuses a filter that is not valid', () => {
    for (const query of [{ estado: 'x' }, { desde: '22/12/2026' }, { otro: '1' }]) {
      expect(() => parseBandejaConsulta(query)).toThrow();
    }
  });
});
