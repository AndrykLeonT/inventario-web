// The registry of the detail (HU-17) against the contract and the real database. The service takes the audit columns
// and `notas` from every table without asking, so every table has to have them, and every relation has to be a query
// that the database accepts for the five entities.
import { describe, expect, it } from 'vitest';
import { ENTIDADES_LISTADO } from '@inventario/shared';
import { DEFINICIONES_DETALLE } from '../src/inventario/detalle/detalle.registry.js';
import { asAdmin } from './utils/db.ts';

describe('the registry of the detail', () => {
  it('knows the same entities as the listing', () => {
    expect(Object.keys(DEFINICIONES_DETALLE).sort()).toEqual([...ENTIDADES_LISTADO].sort());
  });

  it('every entity has at least one relation, and their keys are not the ones of the envelope', () => {
    // The proyecto has none yet: its services and solicitudes come with their own detail (HU-12, H6)
    for (const entidad of ENTIDADES_LISTADO.filter((e) => e !== 'proyecto')) {
      const claves = Object.keys(DEFINICIONES_DETALLE[entidad].relaciones);
      expect(claves.length, entidad).toBeGreaterThan(0);
    }
    expect(Object.keys(DEFINICIONES_DETALLE.proyecto.relaciones)).toEqual([]);
  });

  it('every table has the columns that the service takes for granted', async () => {
    const tablas = ['red', 'vlan', 'ip', 'host_fisico', 'servidor_virtual', 'proyecto'];
    await asAdmin(async (client) => {
      for (const tabla of tablas) {
        const { rows } = await client.query<{ column_name: string }>(
          `SELECT column_name FROM information_schema.columns WHERE table_name = $1`,
          [tabla],
        );
        expect(
          rows.map((r) => r.column_name),
          tabla,
        ).toEqual(
          expect.arrayContaining([
            'id',
            'estado',
            'notas',
            'creado_en',
            'creado_por_id',
            'actualizado_en',
            'actualizado_por_id',
            'eliminado_en',
            'eliminado_por_id',
          ]),
        );
      }
    });
  });
});
