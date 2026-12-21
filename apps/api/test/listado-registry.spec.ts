// The registry of the listing (HU-16.1) against the contract it shares with the screen and against the real database.
// The service takes `t."estado"` and `t."eliminado_en"` from every table without asking, so the tables have to have
// them; and what the screen is told it can sort or filter by has to be what the registry can do.
import { describe, expect, it } from 'vitest';
import { ENTIDADES_LISTADO, LISTADO_OPCIONES } from '@inventario/shared';
import { DEFINICIONES } from '../src/listados/listado.registry.js';
import { asAdmin } from './utils/db.ts';

describe('the registry of the listing', () => {
  it('knows the same entities as the contract', () => {
    expect(Object.keys(DEFINICIONES).sort()).toEqual([...ENTIDADES_LISTADO].sort());
    expect(Object.keys(LISTADO_OPCIONES).sort()).toEqual([...ENTIDADES_LISTADO].sort());
  });

  it.each(ENTIDADES_LISTADO)(
    '%s: sorts and filters by exactly what the contract says',
    (entidad) => {
      expect(Object.keys(DEFINICIONES[entidad].orden).sort()).toEqual(
        [...LISTADO_OPCIONES[entidad].orden].sort(),
      );
      expect(Object.keys(DEFINICIONES[entidad].filtros).sort()).toEqual(
        [...LISTADO_OPCIONES[entidad].filtros].sort(),
      );
    },
  );

  it('the first way of sorting of each entity is one that exists, and every filter ends in _id', () => {
    for (const entidad of ENTIDADES_LISTADO) {
      const { orden, filtros } = LISTADO_OPCIONES[entidad];
      expect(DEFINICIONES[entidad].orden[orden[0]], entidad).toBeDefined();
      for (const filtro of filtros) expect(filtro, entidad).toMatch(/_id$/);
    }
  });

  it('every table of the listing has the columns that the service takes for granted', async () => {
    const tablas = ['red', 'vlan', 'ip', 'host_fisico', 'servidor_virtual'];
    await asAdmin(async (client) => {
      for (const tabla of tablas) {
        const { rows } = await client.query<{ column_name: string }>(
          `SELECT column_name FROM information_schema.columns WHERE table_name = $1`,
          [tabla],
        );
        expect(
          rows.map((r) => r.column_name),
          tabla,
        ).toEqual(expect.arrayContaining(['id', 'estado', 'eliminado_en']));
      }
    });
  });
});
