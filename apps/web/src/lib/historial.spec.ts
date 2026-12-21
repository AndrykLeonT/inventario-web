// The history of changes in the browser (HU-19): the labels, the formats and the grouping that the screen writes from
// the answer of the API. No screen here: what is pure is tested as such.
import { describe, expect, it, vi } from 'vitest';
import { ACCIONES_HISTORIAL, type CambioHistorial } from '@inventario/shared';
import type { ApiClient } from '#lib/api/client.ts';
import {
  ETIQUETA_ACCION,
  SIN_VALOR,
  cambioDe,
  etiquetaCampo,
  formatearCampo,
  juntarCambios,
  pedirHistorial,
} from './historial.ts';

const cambio = (extra: Partial<CambioHistorial> = {}): CambioHistorial => ({
  cambioId: 'c1',
  accion: 'editar',
  fecha: '2026-10-12T16:14:00.000Z',
  usuario: 'Marta Ríos',
  nota: null,
  campos: [{ campo: 'nombre', anterior: 'Red vieja', nuevo: 'Red nueva' }],
  ...extra,
});

describe('the call', () => {
  it('asks for the page of the record', async () => {
    const get = vi.fn().mockResolvedValue({ cambios: [] });
    await pedirHistorial('servidor_virtual', 7, 3, { get } as unknown as ApiClient);
    expect(get).toHaveBeenCalledWith('/inventario/servidor_virtual/7/historial?pagina=3');
  });
});

describe('the labels', () => {
  it('every action of the database has one', () => {
    for (const accion of ACCIONES_HISTORIAL) expect(ETIQUETA_ACCION[accion], accion).toBeTruthy();
  });

  it('the fields have the labels of «Datos»; the ones that point to a record are named by it', () => {
    expect(etiquetaCampo('forti_id')).toBe('Forti');
    expect(etiquetaCampo('ip_id')).toBe('IP');
    expect(etiquetaCampo('fecha_vencimiento')).toBe('Vence el');
    expect(etiquetaCampo('migrar_nube')).toBe('Migrar a la nube');
  });

  it('a field that is not known is not hidden: it is its name with spaces', () => {
    expect(etiquetaCampo('campo_nuevo')).toBe('Campo nuevo');
  });
});

describe('the values', () => {
  it.each([
    ['migrar_nube', 'true', 'Sí'],
    ['convertir_contenedor', 'false', 'No'],
    ['estado', 'activo', 'Activo'],
    ['estado', 'inactivo', 'Inactivo'],
    ['fecha_vencimiento', '2027-01-31', '31/01/2027'],
    ['fecha_vencimiento', null, 'Indefinido'],
    ['memoria_gb', '8.50', '8.5 GB'],
    ['espacio_disco_gb', '120.00', '120 GB'],
    ['cpu', '4', '4'],
    ['es_propia', 'true', 'Sí'],
    ['es_propia', 'false', 'No'],
    ['es_propia', null, SIN_VALOR],
    ['en_contenedor', 'true', 'Sí'],
    ['en_contenedor', 'false', 'No'],
    ['nombre', null, SIN_VALOR],
    ['nombre', '', SIN_VALOR],
    ['nombre', 'vm-db-01', 'vm-db-01'],
    ['segmento_cidr', '10.0.0.0/24', '10.0.0.0/24'],
  ])('%s %s is written %s', (campo, valor, esperado) => {
    expect(formatearCampo(campo, valor)).toBe(esperado);
  });
});

describe('a save as the screen draws it', () => {
  it('has the action, the person, the instant in America/Mazatlan and its fields', () => {
    const mostrado = cambioDe(cambio());
    expect(mostrado).toMatchObject({
      clave: 'c1',
      etiqueta: 'Editado',
      usuario: 'Marta Ríos',
      fecha: '12/10/2026 09:14',
      nota: null,
      resumen: undefined,
    });
    expect(mostrado.campos).toEqual([
      {
        etiqueta: 'Nombre',
        anterior: 'Red vieja',
        nuevo: 'Red nueva',
        mono: false,
        anteriorVacio: false,
        nuevoVacio: false,
      },
    ]);
  });

  it('a field that was empty is written softer, and addresses in monospace', () => {
    const [campo] = cambioDe(
      cambio({ campos: [{ campo: 'segmento_cidr', anterior: null, nuevo: '10.0.0.0/16' }] }),
    ).campos;
    expect(campo).toMatchObject({ anterior: SIN_VALOR, anteriorVacio: true, mono: true });
    expect(campo!.nuevoVacio).toBe(false);
  });

  it('a creation has no fields: it says so in a sentence', () => {
    const mostrado = cambioDe(cambio({ accion: 'crear', campos: [] }));
    expect(mostrado.etiqueta).toBe('Creado');
    expect(mostrado.resumen).toBe('Se creó el registro.');
    expect(mostrado.campos).toEqual([]);
  });

  it('keeps the reason of a restoration, and says «Sin dato» when the person is not known', () => {
    const mostrado = cambioDe(
      cambio({ accion: 'restaurar', campos: [], nota: 'Se eliminó por error', usuario: null }),
    );
    expect(mostrado).toMatchObject({
      etiqueta: 'Restaurado',
      nota: 'Se eliminó por error',
      usuario: 'Sin dato',
    });
  });

  it('an edit with no fields has no sentence either: there is nothing invented', () => {
    expect(cambioDe(cambio({ campos: [] })).resumen).toBeUndefined();
  });
});

describe('joining the pages', () => {
  it('puts the next page after the ones on screen', () => {
    const juntos = juntarCambios([cambio({ cambioId: 'a' })], [cambio({ cambioId: 'b' })]);
    expect(juntos.map((c) => c.cambioId)).toEqual(['a', 'b']);
  });

  it('leaves out a save that is already there (someone saved in the meantime)', () => {
    const juntos = juntarCambios(
      [cambio({ cambioId: 'a' }), cambio({ cambioId: 'b' })],
      [cambio({ cambioId: 'b' }), cambio({ cambioId: 'c' })],
    );
    expect(juntos.map((c) => c.cambioId)).toEqual(['a', 'b', 'c']);
  });
});
