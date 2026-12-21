// The detail of a record in the browser (HU-17, D-118): the formats, the fields and the links that the screen writes
// from the answer of the API. No screen here: what is pure is tested as such.
import { describe, expect, it, vi } from 'vitest';
import { ENTIDADES_LISTADO, type DetalleRespuesta, type EntidadListado } from '@inventario/shared';
import type { ApiClient } from '#lib/api/client.ts';
import {
  DETALLES,
  camposDe,
  consultaPestana,
  enlaceA,
  estadoMostrado,
  formatearFecha,
  formatearInstante,
  formatearValor,
  etiquetasPendientes,
  gruposDe,
  marcaDeEstado,
  pedirDetalle,
  pestanaDesde,
} from './detalle.ts';
import { SECCIONES_LISTADO, seccionDe } from './listado-columnas.ts';

const detalle = (extra: Partial<DetalleRespuesta> = {}): DetalleRespuesta => ({
  entidad: 'ip',
  id: 12,
  titulo: '10.88.1.9',
  estado: 'activo',
  eliminado: false,
  pendientes: [],
  datos: {
    direccion: '10.88.1.9',
    nombre: null,
    vlan: 'Servidores',
    tipo_asignacion: 'Servidor virtual',
    asignada_a: 'vm-db-01',
    fecha_vencimiento: null,
  },
  relaciones: {
    vlan: {
      total: 1,
      registros: [{ entidad: 'vlan', id: 3, nombre: 'Servidores', eliminado: false }],
    },
    equipo: {
      total: 1,
      registros: [{ entidad: 'servidor_virtual', id: 8, nombre: 'vm-db-01', eliminado: false }],
    },
  },
  notas: null,
  creadoEn: '2026-10-12T16:14:00.000Z',
  creadoPor: 'Marta Ríos',
  actualizadoEn: '2026-10-28T23:42:00.000Z',
  actualizadoPor: 'Luis Mendoza',
  eliminadoEn: null,
  eliminadoPor: null,
  ...extra,
});

describe('pedirDetalle', () => {
  it('asks for /inventario/<entidad>/<id>', async () => {
    const get = vi.fn().mockResolvedValue({});
    await pedirDetalle('servidor_virtual', 7, { get } as unknown as ApiClient);
    expect(get).toHaveBeenCalledWith('/inventario/servidor_virtual/7');
  });
});

describe('the tabs in the address', () => {
  it('reads the tab; anything else is «Datos», so an old link still opens', () => {
    expect(pestanaDesde('relaciones')).toBe('relaciones');
    expect(pestanaDesde('historial')).toBe('historial');
    expect(pestanaDesde('datos')).toBe('datos');
    expect(pestanaDesde(null)).toBe('datos');
    expect(pestanaDesde('rota')).toBe('datos');
    expect(pestanaDesde('')).toBe('datos');
  });

  it('writes it, and leaves the first tab out because it is the default', () => {
    expect(consultaPestana('datos')).toBe('');
    expect(consultaPestana('relaciones')).toBe('?pestana=relaciones');
    expect(consultaPestana('historial')).toBe('?pestana=historial');
  });
});

describe('the formats', () => {
  it('a date without a time is written day/month/year and nothing moves it', () => {
    expect(formatearFecha('2026-10-12')).toBe('12/10/2026');
    expect(formatearFecha('2099-01-31')).toBe('31/01/2099');
    expect(formatearFecha('no es fecha')).toBe('no es fecha');
  });

  it('an instant is shown in the time zone of the department, not the one of the browser', () => {
    // 16:14 UTC is 09:14 in Mazatlan (UTC-7, no daylight saving time)
    expect(formatearInstante('2026-10-12T16:14:00.000Z')).toBe('12/10/2026 09:14');
    // across midnight: 03:30 UTC of the 1st is still the 31st in Mazatlan
    expect(formatearInstante('2026-12-01T03:30:00.000Z')).toBe('30/11/2026 20:30');
    expect(formatearInstante('2026-07-01T06:59:00.000Z')).toBe('30/06/2026 23:59');
  });

  it('a field that was left empty says «No aplica»', () => {
    expect(formatearValor(null)).toBe('No aplica');
    expect(formatearValor(undefined)).toBe('No aplica');
    expect(formatearValor('')).toBe('No aplica');
    expect(formatearValor('Rack 4')).toBe('Rack 4');
    // «¿Es propia?» can be left unanswered: that is not No
    expect(formatearValor(true, 'si_no_o_vacio')).toBe('Sí');
    expect(formatearValor(false, 'si_no_o_vacio')).toBe('No');
    expect(formatearValor(null, 'si_no_o_vacio')).toBe('No aplica');
  });

  it('a zero or a «no» is a value, not an empty field', () => {
    expect(formatearValor(0, 'numero')).toBe('0');
    expect(formatearValor(false, 'si_no')).toBe('No');
    expect(formatearValor(true, 'si_no')).toBe('Sí');
    expect(formatearValor(null, 'si_no')).toBe('No');
  });

  it('numbers and gigabytes', () => {
    expect(formatearValor(8.5, 'gb')).toBe('8.5 GB');
    expect(formatearValor(120, 'gb')).toBe('120 GB');
    expect(formatearValor(4, 'numero')).toBe('4');
    expect(formatearValor(null, 'gb')).toBe('No aplica');
  });

  it('an expiry that is empty is indefinite (D-92), not «No aplica»', () => {
    expect(formatearValor(null, 'vencimiento')).toBe('Indefinido');
    expect(formatearValor('2099-01-31', 'vencimiento')).toBe('31/01/2099');
  });
});

describe('the state', () => {
  it('Eliminado wins over Activo and Inactivo (D-57)', () => {
    expect(estadoMostrado({ estado: 'activo', eliminado: false })).toBe('Activo');
    expect(estadoMostrado({ estado: 'inactivo', eliminado: false })).toBe('Inactivo');
    expect(estadoMostrado({ estado: 'activo', eliminado: true })).toBe('Eliminado');
    expect(estadoMostrado({ estado: 'inactivo', eliminado: true })).toBe('Eliminado');
  });
});

describe('the fields of «Datos»', () => {
  it('are the ones of its kind in order, then the state, who created it and the last update', () => {
    const campos = camposDe(detalle());
    expect(campos.map((c) => c.etiqueta)).toEqual([
      'Dirección IP',
      'Nombre',
      'VLAN',
      'Tipo de asignación',
      'Asignada a',
      'Vence el',
      'Estado de registro',
      'Creado por',
      'Actualizado por',
    ]);
    const por = (etiqueta: string) => campos.find((c) => c.etiqueta === etiqueta)!;
    expect(por('Dirección IP')).toMatchObject({ valor: '10.88.1.9', mono: true, vacio: false });
    expect(por('Nombre')).toMatchObject({ valor: 'No aplica', vacio: true, mono: false });
    expect(por('Vence el').valor).toBe('Indefinido');
    expect(por('Estado de registro').valor).toBe('Activo');
    expect(por('Creado por').valor).toBe('Marta Ríos · 12/10/2026 09:14');
    // only the last update shows; the rest is in the history
    expect(por('Actualizado por').valor).toBe('Luis Mendoza · 28/10/2026 16:42');
  });

  it('a person that is not known says «Sin dato» instead of «null»', () => {
    const campos = camposDe(detalle({ actualizadoPor: null }));
    expect(campos.find((c) => c.etiqueta === 'Actualizado por')!.valor).toMatch(/^Sin dato · /);
  });

  it('shows the state «Eliminado» in the field too', () => {
    const campos = camposDe(detalle({ eliminado: true }));
    expect(campos.find((c) => c.etiqueta === 'Estado de registro')!.valor).toBe('Eliminado');
  });

  it('writes a field of an empty address as «No aplica» and not as an empty monospaced one', () => {
    const campos = camposDe(
      detalle({
        entidad: 'host_fisico',
        datos: { nombre: 'Host', descripcion: null, ubicacion: null, ip: null },
      }),
    );
    expect(campos.find((c) => c.etiqueta === 'IP')).toMatchObject({
      valor: 'No aplica',
      mono: false,
      vacio: true,
    });
  });

  it('a virtual server shows its numbers and its yes/no', () => {
    const campos = camposDe(
      detalle({
        entidad: 'servidor_virtual',
        datos: {
          nombre: 'vm',
          ip: '10.0.0.1',
          host_fisico: 'H',
          sistema_operativo: 'Ubuntu',
          cpu: 4,
          memoria_gb: 8.5,
          num_discos: 0,
          espacio_disco_gb: 120,
          version_docker: null,
          version_compose: null,
          migrar_nube: false,
          convertir_contenedor: true,
          fecha_vencimiento: '2099-01-31',
        },
      }),
    );
    const valor = (etiqueta: string) => campos.find((c) => c.etiqueta === etiqueta)!.valor;
    expect(valor('Memoria')).toBe('8.5 GB');
    expect(valor('Número de discos')).toBe('0');
    expect(valor('Migrar a la nube')).toBe('No');
    expect(valor('Convertir a contenedor')).toBe('Sí');
    expect(valor('Versión de Docker')).toBe('No aplica');
    expect(valor('Vence el')).toBe('31/01/2099');
  });
});

describe('the links', () => {
  it('lead to the detail of the other record, in the section that lists its kind', () => {
    expect(enlaceA({ entidad: 'vlan', id: 3, nombre: 'Servidores', eliminado: false })).toEqual({
      href: '/inventario/vlans/3',
      nombre: 'Servidores',
      tipo: 'VLAN',
      eliminado: false,
    });
    expect(enlaceA({ entidad: 'servidor_virtual', id: 8, nombre: 'vm', eliminado: true })).toEqual({
      href: '/inventario/servidores-virtuales/8',
      nombre: 'vm',
      tipo: 'Servidor virtual',
      eliminado: true,
    });
    expect(enlaceA({ entidad: 'host_fisico', id: 1, nombre: 'h', eliminado: false }).href).toBe(
      '/inventario/hosts-fisicos/1',
    );
  });

  it('every kind has a section, and the section says the kind back', () => {
    for (const entidad of ENTIDADES_LISTADO) {
      expect(SECCIONES_LISTADO[seccionDe(entidad)]!.entidad).toBe(entidad);
    }
  });

  it('every kind has its configuration, with at least one field and one relation', () => {
    for (const entidad of ENTIDADES_LISTADO) {
      expect(DETALLES[entidad].campos.length, entidad).toBeGreaterThan(0);
      expect(DETALLES[entidad].grupos.length, entidad).toBeGreaterThan(0);
    }
  });
});

describe('the blocks of «Relaciones»', () => {
  it('are the ones of its kind, with their links', () => {
    const grupos = gruposDe(detalle());
    expect(grupos.map((g) => g.titulo)).toEqual(['Red', 'Asignada a']);
    expect(grupos[0]!.relaciones[0]!.enlaces).toEqual([
      { href: '/inventario/vlans/3', nombre: 'Servidores', tipo: 'VLAN', eliminado: false },
    ]);
    expect(grupos[1]!.relaciones[0]!.enlaces[0]).toMatchObject({
      href: '/inventario/servidores-virtuales/8',
      tipo: 'Servidor virtual',
    });
  });

  it('a relation with nothing says so', () => {
    const grupos = gruposDe(
      detalle({
        relaciones: { vlan: { total: 0, registros: [] }, equipo: { total: 0, registros: [] } },
      }),
    );
    const equipo = grupos[1]!.relaciones[0]!;
    expect(equipo.enlaces).toEqual([]);
    expect(equipo.vacio).toBe('Esta dirección no está asignada a ningún equipo.');
  });

  it('a relation that the answer does not have is as if it were empty', () => {
    const grupos = gruposDe(detalle({ relaciones: {} }));
    expect(grupos.flatMap((g) => g.relaciones).every((r) => r.total === 0)).toBe(true);
  });

  it('a list that is cut offers the listing, already filtered by this record', () => {
    const registros = Array.from({ length: 3 }, (_, i) => ({
      entidad: 'ip' as const,
      id: i + 1,
      nombre: `10.0.0.${i + 1}`,
      eliminado: false,
    }));
    const grupos = gruposDe(
      detalle({
        entidad: 'vlan',
        id: 5,
        relaciones: { red: { total: 0, registros: [] }, ips: { total: 250, registros } },
      }),
    );
    const ips = grupos.flatMap((g) => g.relaciones).find((r) => r.etiqueta === 'IP de esta VLAN')!;
    expect(ips.verTodos).toEqual({
      href: '/inventario/ip?vlan_id=5',
      texto: 'Ver las 250 en el listado',
    });
  });

  it('a list that is not cut does not offer it', () => {
    const grupos = gruposDe(
      detalle({
        entidad: 'vlan',
        id: 5,
        relaciones: {
          red: { total: 0, registros: [] },
          ips: {
            total: 1,
            registros: [{ entidad: 'ip', id: 1, nombre: '10.0.0.1', eliminado: false }],
          },
        },
      }),
    );
    expect(grupos.flatMap((g) => g.relaciones).every((r) => r.verTodos === undefined)).toBe(true);
  });

  it('the listings it leads to filter by a filter that the listing has', () => {
    const verTodos: [EntidadListado, number][] = [
      ['red', 1],
      ['vlan', 2],
      ['host_fisico', 3],
    ];
    for (const [entidad, id] of verTodos) {
      for (const grupo of DETALLES[entidad].grupos) {
        for (const relacion of grupo.relaciones) {
          if (!relacion.verTodos) continue;
          const url = new URL(relacion.verTodos(id), 'http://localhost');
          const seccion = SECCIONES_LISTADO[url.pathname.split('/')[2]!]!;
          const [clave] = [...url.searchParams.keys()];
          expect(
            seccion.filtros.map((f) => f.clave),
            `${entidad}.${relacion.clave}`,
          ).toContain(clave);
          expect(url.searchParams.get(clave!)).toBe(String(id));
        }
      }
    }
  });
});

describe('the dependencies of a servicio (HU-14)', () => {
  const rel = (entidad: string, id: number, nombre: string) => ({
    total: 1,
    registros: [{ entidad: entidad as 'api', id, nombre, eliminado: false }],
  });
  const vacio = { total: 0, registros: [] };

  it('an aplicacion says what it consumes and queries, and who consumes it, with links by kind', () => {
    const grupos = gruposDe(
      detalle({
        entidad: 'aplicacion',
        relaciones: {
          proyecto: vacio,
          servidor_virtual: vacio,
          consume: rel('api', 4, 'API de becas · Becas'),
          consulta: rel('base_datos', 9, 'BD de becas · Becas'),
          consumida_por: rel('aplicacion', 6, 'Portal · Becas'),
        },
      }),
    );
    expect(grupos.map((g) => g.titulo)).toEqual([
      'Proyecto',
      'Servidor virtual',
      'Depende de',
      'Dependen de este servicio',
    ]);
    const [consume, consulta] = grupos[2]!.relaciones;
    expect(consume!.etiqueta).toBe('Consume');
    expect(consume!.enlaces).toEqual([
      { href: '/inventario/apis/4', nombre: 'API de becas · Becas', tipo: 'API', eliminado: false },
    ]);
    expect(consulta!.enlaces[0]).toMatchObject({
      href: '/inventario/bases-de-datos/9',
      tipo: 'Base de datos',
    });
    expect(grupos[3]!.relaciones[0]!.enlaces[0]).toMatchObject({
      href: '/inventario/aplicaciones/6',
      tipo: 'Aplicación',
    });
  });

  it('what is empty says it, and a base de datos only says who queries it', () => {
    const app = gruposDe(
      detalle({
        entidad: 'api',
        relaciones: { proyecto: vacio, servidor_virtual: vacio, consume: vacio, consulta: vacio },
      }),
    );
    expect(app[2]!.relaciones.map((r) => r.vacio)).toEqual([
      'No consume otras aplicaciones ni APIs.',
      'No consulta ninguna base de datos.',
    ]);
    const bd = gruposDe(
      detalle({
        entidad: 'base_datos',
        relaciones: { proyecto: vacio, servidor_virtual: vacio, consultada_por: vacio },
      }),
    );
    expect(bd.map((g) => g.titulo)).toEqual([
      'Proyecto',
      'Servidor virtual',
      'Dependen de esta base de datos',
    ]);
    expect(bd[2]!.relaciones[0]).toMatchObject({
      etiqueta: 'Consultada por',
      vacio: 'Ninguna aplicación ni API la consulta.',
    });
  });
});

describe('the mark of the state (HU-18)', () => {
  it('full for Activo, hollow for Inactivo, none for Eliminado, which wins over the other two', () => {
    expect(marcaDeEstado({ estado: 'activo', eliminado: false })).toBe('lleno');
    expect(marcaDeEstado({ estado: 'inactivo', eliminado: false })).toBe('hueco');
    expect(marcaDeEstado({ estado: 'activo', eliminado: true })).toBe('ninguna');
    expect(marcaDeEstado({ estado: 'inactivo', eliminado: true })).toBe('ninguna');
  });
});

describe('what a record is missing (HU-18)', () => {
  it('writes the label of each field, the same one as in «Datos»', () => {
    expect(
      etiquetasPendientes({
        entidad: 'servidor_virtual',
        pendientes: ['cpu', 'memoria_gb', 'sistema_operativo', 'ip'],
      }),
    ).toEqual(['CPU', 'Memoria', 'Sistema operativo', 'IP']);
    expect(etiquetasPendientes({ entidad: 'ip', pendientes: ['nombre', 'asignada_a'] })).toEqual([
      'Nombre',
      'Asignada a',
    ]);
    expect(
      etiquetasPendientes({ entidad: 'host_fisico', pendientes: ['descripcion', 'ip'] }),
    ).toEqual(['Descripción', 'IP']);
    expect(etiquetasPendientes({ entidad: 'vlan', pendientes: ['segmento_cidr'] })).toEqual([
      'Segmento (CIDR)',
    ]);
  });

  it('every field that the API can say is missing has a label in «Datos»', () => {
    // the keys of campos-pendientes.ts of the API, by entity
    const claves: Record<EntidadListado, string[]> = {
      red: [],
      vlan: ['segmento_cidr'],
      ip: ['nombre', 'asignada_a'],
      host_fisico: ['descripcion', 'ip'],
      servidor_virtual: ['cpu', 'memoria_gb', 'sistema_operativo', 'ip'],
      proyecto: ['area'],
      aplicacion: [
        'criticidad',
        'tipo_componente',
        'arquitectura',
        'despliegue',
        'lenguaje_framework',
        'es_propia',
        'propietario',
        'host_fqdn',
        'servidor_virtual',
      ],
      base_datos: ['criticidad', 'motor', 'version', 'en_contenedor', 'puerto', 'estado_respaldo'],
      api: [
        'criticidad',
        'estilo',
        'version_api',
        'despliegue',
        'lenguaje_framework',
        'propietario',
        'servidor_virtual',
      ],
    };
    for (const entidad of ENTIDADES_LISTADO) {
      for (const clave of claves[entidad]) {
        const etiquetas = etiquetasPendientes({ entidad, pendientes: [clave] });
        expect(etiquetas[0], `${entidad}.${clave}`).not.toBe(clave);
      }
    }
  });

  it('a key without a label is written as it comes, so nothing disappears', () => {
    expect(etiquetasPendientes({ entidad: 'red', pendientes: ['rara'] })).toEqual(['rara']);
  });

  it('nothing missing, an empty list', () => {
    expect(etiquetasPendientes({ entidad: 'ip', pendientes: [] })).toEqual([]);
  });
});
