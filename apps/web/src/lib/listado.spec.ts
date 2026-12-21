// What the table needs apart from the screen (HU-16.2): the address <-> query conversion, the buttons of the footer
// and the order that a click on a header gives.
import { describe, expect, it, vi } from 'vitest';
import { ENTIDADES_LISTADO } from '@inventario/shared';
import type { ApiClient } from '#lib/api/client.ts';
import {
  consultaAParametros,
  consultaDesdeParametros,
  paginasVisibles,
  pedirListado,
  siguienteOrden,
  textoPie,
  totalPaginas,
} from './listado.ts';

const params = (text: string) => new URLSearchParams(text);

describe('the query of the API', () => {
  it('writes only what is not the default, trimmed and always in the same order', () => {
    expect(consultaAParametros({}).toString()).toBe('');
    expect(consultaAParametros({ pagina: 1, tamano: 12, buscar: '   ' }).toString()).toBe('');
    expect(
      consultaAParametros({
        pagina: 3,
        tamano: 25,
        orden: 'nombre',
        dir: 'desc',
        buscar: '  red  ',
        estado: 'activo',
        eliminados: 'incluir',
        filtros: { forti_id: 4 },
      }).toString(),
    ).toBe(
      'buscar=red&estado=activo&eliminados=incluir&orden=nombre&dir=desc&forti_id=4&tamano=25&pagina=3',
    );
  });

  it('does not write the direction without a column, nor "ocultar"', () => {
    expect(consultaAParametros({ dir: 'desc', eliminados: 'ocultar' }).toString()).toBe('');
  });

  it('asks the API with the text encoded', async () => {
    const get = vi.fn(async () => ({
      filas: [],
      total: 0,
      pagina: 1,
      tamano: 12,
      truncado: false,
    }));
    await pedirListado('ip', { buscar: 'Cañón & más' }, { get } as unknown as ApiClient);
    expect(get).toHaveBeenCalledWith('/listados/ip?buscar=Ca%C3%B1%C3%B3n+%26+m%C3%A1s');
    await pedirListado('red', {}, { get } as unknown as ApiClient);
    expect(get).toHaveBeenLastCalledWith('/listados/red');
  });
});

describe('the address', () => {
  it('reads what is valid', () => {
    expect(
      consultaDesdeParametros('vlan', params('buscar= srv &orden=red&dir=desc&tamano=50&pagina=4')),
    ).toEqual({ buscar: 'srv', orden: 'red', dir: 'desc', tamano: 50, pagina: 4 });
    expect(consultaDesdeParametros('ip', params('tamano=todos'))).toEqual({ tamano: 'todos' });
  });

  it('leaves out what is not valid, so a stale link still opens', () => {
    expect(
      consultaDesdeParametros(
        'ip',
        params('orden=contrasena&dir=desc&tamano=13&pagina=abc&buscar='),
      ),
    ).toEqual({});
    expect(consultaDesdeParametros('ip', params('pagina=0'))).toEqual({});
    expect(consultaDesdeParametros('ip', params('pagina=-2'))).toEqual({});
    // a column of another entity
    expect(consultaDesdeParametros('red', params('orden=direccion'))).toEqual({});
  });

  it('a direction without a column is dropped', () => {
    expect(consultaDesdeParametros('red', params('dir=desc'))).toEqual({});
  });

  it('what is written can be read back', () => {
    const consulta = { buscar: 'a b', orden: 'ips', dir: 'desc', tamano: 100, pagina: 2 } as const;
    expect(consultaDesdeParametros('vlan', consultaAParametros(consulta))).toEqual(consulta);
  });
});

describe('the filters in the address', () => {
  it('reads the state, the eliminated, the availability and the filters of the entity', () => {
    expect(
      consultaDesdeParametros(
        'ip',
        params(
          'estado=inactivo&eliminados=incluir&disponibilidad=libre&vlan_id=3&tipo_asignacion_id=2',
        ),
      ),
    ).toEqual({
      estado: 'inactivo',
      eliminados: 'incluir',
      disponibilidad: 'libre',
      filtros: { vlan_id: 3, tipo_asignacion_id: 2 },
    });
  });

  it('a filter that the entity does not have is left out, so a link from another listing still opens', () => {
    expect(
      consultaDesdeParametros('red', params('vlan_id=3&disponibilidad=libre&forti_id=5')),
    ).toEqual({
      filtros: { forti_id: 5 },
    });
    expect(consultaDesdeParametros('host_fisico', params('forti_id=5&host_fisico_id=1'))).toEqual(
      {},
    );
  });

  it('leaves out what is not valid', () => {
    expect(
      consultaDesdeParametros(
        'ip',
        params(
          'estado=roto&eliminados=quizas&disponibilidad=quizas&vlan_id=abc&tipo_asignacion_id=0',
        ),
      ),
    ).toEqual({});
    expect(consultaDesdeParametros('ip', params('vlan_id=99999999999'))).toEqual({});
    // «ocultar» is what happens anyway: it is not part of the address
    expect(consultaDesdeParametros('ip', params('eliminados=ocultar'))).toEqual({});
  });

  it('reads «pendientes» only when it is 1; anything else is left out', () => {
    expect(consultaDesdeParametros('ip', params('pendientes=1'))).toEqual({ pendientes: true });
    for (const malo of ['0', 'true', 'si', '', '2']) {
      expect(consultaDesdeParametros('ip', params(`pendientes=${malo}`)), malo).toEqual({});
    }
  });

  it('every entity can ask for the pending ones, even the one that expects nothing', () => {
    for (const entidad of ENTIDADES_LISTADO) {
      expect(consultaDesdeParametros(entidad, params('pendientes=1')), entidad).toEqual({
        pendientes: true,
      });
    }
  });

  it('writes the filters and reads them back, in a fixed order', () => {
    const consulta = {
      estado: 'activo',
      eliminados: 'incluir',
      disponibilidad: 'asignada',
      pendientes: true,
      filtros: { vlan_id: 3 },
      buscar: 'srv',
      pagina: 2,
    } as const;
    expect(consultaAParametros(consulta).toString()).toBe(
      'buscar=srv&estado=activo&eliminados=incluir&disponibilidad=asignada&pendientes=1&vlan_id=3&pagina=2',
    );
    expect(consultaDesdeParametros('ip', consultaAParametros(consulta))).toEqual(consulta);
  });
});

describe('the pages', () => {
  it('counts them; "todos" and an empty list are one page', () => {
    expect(totalPaginas(40, 12)).toBe(4);
    expect(totalPaginas(36, 12)).toBe(3);
    expect(totalPaginas(0, 12)).toBe(1);
    expect(totalPaginas(5000, 'todos')).toBe(1);
  });

  it('shows all the buttons up to 7 pages', () => {
    expect(paginasVisibles(1, 1)).toEqual([1]);
    expect(paginasVisibles(3, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it('keeps the first, the last, the current and its neighbours, and says where it jumps', () => {
    expect(paginasVisibles(1, 31)).toEqual([1, 2, 3, 4, '…', 31]);
    expect(paginasVisibles(3, 31)).toEqual([1, 2, 3, 4, '…', 31]);
    expect(paginasVisibles(4, 31)).toEqual([1, 2, 3, 4, 5, '…', 31]);
    expect(paginasVisibles(15, 31)).toEqual([1, '…', 14, 15, 16, '…', 31]);
    expect(paginasVisibles(29, 31)).toEqual([1, '…', 28, 29, 30, 31]);
    expect(paginasVisibles(31, 31)).toEqual([1, '…', 28, 29, 30, 31]);
  });

  it('never repeats or skips a number in what it shows', () => {
    for (const total of [8, 9, 20, 100]) {
      for (let pagina = 1; pagina <= total; pagina++) {
        const numbers = paginasVisibles(pagina, total).filter((p): p is number => p !== '…');
        expect(numbers, `${pagina}/${total}`).toEqual([...new Set(numbers)].sort((a, b) => a - b));
        expect(numbers).toContain(pagina);
        expect(numbers[0]).toBe(1);
        expect(numbers.at(-1)).toBe(total);
      }
    }
  });
});

describe('the text of the footer', () => {
  it('says which rows are shown', () => {
    expect(textoPie(1, 12, 40, 12)).toBe('Mostrando 1–12 de 40');
    expect(textoPie(4, 12, 40, 4)).toBe('Mostrando 37–40 de 40');
    expect(textoPie(2, 25, 30, 5)).toBe('Mostrando 26–30 de 30');
    expect(textoPie(1, 'todos', 30, 30)).toBe('Mostrando 1–30 de 30');
  });

  it('says it when there is one row, none or a page past the end', () => {
    expect(textoPie(1, 12, 1, 1)).toBe('Mostrando 1 de 1');
    expect(textoPie(1, 12, 0, 0)).toBe('Sin registros');
    expect(textoPie(9, 12, 30, 0)).toBe('0 de 30');
  });
});

describe('the order of a click on a header', () => {
  it('goes ascending, then descending, then back to the default', () => {
    expect(siguienteOrden({}, 'nombre')).toEqual({ orden: 'nombre', dir: 'asc' });
    expect(siguienteOrden({ orden: 'nombre', dir: 'asc' }, 'nombre')).toEqual({
      orden: 'nombre',
      dir: 'desc',
    });
    expect(siguienteOrden({ orden: 'nombre' }, 'nombre')).toEqual({ orden: 'nombre', dir: 'desc' });
    expect(siguienteOrden({ orden: 'nombre', dir: 'desc' }, 'nombre')).toEqual({});
  });

  it('another column starts ascending', () => {
    expect(siguienteOrden({ orden: 'nombre', dir: 'desc' }, 'red')).toEqual({
      orden: 'red',
      dir: 'asc',
    });
  });
});
