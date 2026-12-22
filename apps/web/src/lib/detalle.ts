// The detail of a record of the inventory in the browser (HU-17, D-118): the call to /api/inventario and what the
// screen writes with the answer. The API says what the record has; the labels, the order, the formats and the links
// belong here. It is written for the five kinds of infrastructure; Proyectos and Servicios (H5) add their entry.
import {
  TIME_ZONE,
  type DetalleRespuesta,
  type EntidadListado,
  type RelacionRegistro,
  type ValorDato,
} from '@inventario/shared';
import { api, type ApiClient } from '#lib/api/client.ts';
import { rutaDetalle, seccionDe } from '#lib/listado-columnas.ts';

export type { DetalleRespuesta, RespaldoDetalle } from '@inventario/shared';

export const pedirDetalle = (entidad: EntidadListado, id: number, client: ApiClient = api) =>
  client.get<DetalleRespuesta>(`/inventario/${entidad}/${id}`);

// ---- The tabs: part of the address (`?pestana=relaciones`), so «atrás» and the links work ----

export const PESTANAS = ['datos', 'relaciones', 'historial'] as const;
export type Pestana = (typeof PESTANAS)[number];

export const ETIQUETA_PESTANA: Record<Pestana, string> = {
  datos: 'Datos',
  relaciones: 'Relaciones',
  historial: 'Historial de cambios',
};

/** The tab of the address; anything else is the first one, so an old link still opens. */
export function pestanaDesde(valor: string | null): Pestana {
  return (PESTANAS as readonly string[]).includes(valor ?? '') ? (valor as Pestana) : 'datos';
}

/** The query of the address for a tab: the first one is the default and is not written. */
export const consultaPestana = (pestana: Pestana): string =>
  pestana === 'datos' ? '' : `?pestana=${pestana}`;

// ---- Formats ----

const NO_APLICA = 'No aplica';

/** `2026-10-12` → `12/10/2026`. A date without a time has no time zone to move it. */
export function formatearFecha(fecha: string): string {
  const [anio, mes, dia] = fecha.split('-');
  return anio && mes && dia ? `${dia}/${mes}/${anio}` : fecha;
}

const INSTANTE = new Intl.DateTimeFormat('es-MX', {
  timeZone: TIME_ZONE,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** An ISO instant as `12/10/2026 09:14`, in the time zone of the department (America/Mazatlan). */
export function formatearInstante(iso: string): string {
  const partes = Object.fromEntries(
    INSTANTE.formatToParts(new Date(iso)).map((p) => [p.type, p.value]),
  ) as Record<string, string>;
  return `${partes['day']}/${partes['month']}/${partes['year']} ${partes['hour']}:${partes['minute']}`;
}

const NUMERO = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 2 });

export type Formato =
  'texto' | 'mono' | 'numero' | 'gb' | 'si_no' | 'si_no_o_vacio' | 'vencimiento';

/** What the screen writes for a value; a field that was left empty says «No aplica» (HU-18). */
export function formatearValor(valor: ValorDato | undefined, formato: Formato = 'texto'): string {
  if (formato === 'si_no') return valor === true ? 'Sí' : 'No';
  // A question that can be left unanswered («¿Es propia?»): empty is «No aplica», not No
  if (formato === 'si_no_o_vacio' && typeof valor === 'boolean') return valor ? 'Sí' : 'No';
  // D-92: an expiry that is empty is indefinite, not «not applicable»
  if (formato === 'vencimiento')
    return typeof valor === 'string' ? formatearFecha(valor) : 'Indefinido';
  if (valor === null || valor === undefined || valor === '') return NO_APLICA;
  if (formato === 'numero' && typeof valor === 'number') return NUMERO.format(valor);
  if (formato === 'gb' && typeof valor === 'number') return `${NUMERO.format(valor)} GB`;
  return String(valor);
}

// ---- What each kind shows ----

interface CampoConfig {
  clave: string;
  etiqueta: string;
  formato?: Formato;
}

interface RelacionConfig {
  clave: string;
  etiqueta: string;
  /** What it says when there is nothing ("Esta IP no está asignada a ningún equipo"). */
  vacio: string;
  /** A relation that lists many (not one): where to see all of them in their listing, already filtered. */
  verTodos?: (id: number) => string;
}

interface DetalleConfig {
  /** The name of the kind, singular: «IP», «Servidor virtual». */
  tipo: string;
  campos: CampoConfig[];
  /** The relations in blocks, as the design groups them. */
  grupos: { titulo: string; relaciones: RelacionConfig[] }[];
}

const SERVICIOS_DEL_PROYECTO: RelacionConfig = {
  clave: 'servicios',
  etiqueta: 'Aplicaciones, APIs y bases de datos de este proyecto',
  vacio: 'Este proyecto todavía no tiene servicios.',
};

/** What an aplicacion and an API point to (HU-12): their proyecto and the virtual server where they are. */
const GRUPOS_DEL_SERVICIO: DetalleConfig['grupos'] = [
  {
    titulo: 'Proyecto',
    relaciones: [{ clave: 'proyecto', etiqueta: 'Proyecto', vacio: 'Sin proyecto.' }],
  },
  {
    titulo: 'Servidor virtual',
    relaciones: [
      {
        clave: 'servidor_virtual',
        etiqueta: 'Servidor virtual',
        vacio: 'Este servicio no está en un servidor virtual.',
      },
    ],
  },
];

/** What an aplicacion or an API depends on and who depends on it (HU-14, D-80, D-128); the last one is read-only. */
const DEPENDENCIAS_DE_APLICACION_O_API: DetalleConfig['grupos'] = [
  {
    titulo: 'Depende de',
    relaciones: [
      { clave: 'consume', etiqueta: 'Consume', vacio: 'No consume otras aplicaciones ni APIs.' },
      { clave: 'consulta', etiqueta: 'Consulta', vacio: 'No consulta ninguna base de datos.' },
    ],
  },
  {
    titulo: 'Dependen de este servicio',
    relaciones: [
      {
        clave: 'consumida_por',
        etiqueta: 'Consumida por',
        vacio: 'Ninguna aplicación ni API lo consume.',
      },
    ],
  },
];

export const DETALLES: Record<EntidadListado, DetalleConfig> = {
  red: {
    tipo: 'Red',
    campos: [
      { clave: 'nombre', etiqueta: 'Nombre' },
      { clave: 'forti', etiqueta: 'Forti' },
      { clave: 'descripcion', etiqueta: 'Descripción' },
      { clave: 'segmento_cidr', etiqueta: 'Segmento (CIDR)', formato: 'mono' },
    ],
    grupos: [
      {
        titulo: 'VLANs',
        relaciones: [
          {
            clave: 'vlans',
            etiqueta: 'VLAN de esta red',
            vacio: 'Esta red todavía no tiene VLANs.',
            verTodos: (id) => `/inventario/vlans?red_id=${id}`,
          },
        ],
      },
    ],
  },
  vlan: {
    tipo: 'VLAN',
    campos: [
      { clave: 'nombre', etiqueta: 'Nombre' },
      { clave: 'red', etiqueta: 'Red' },
      { clave: 'forti', etiqueta: 'Forti' },
      { clave: 'descripcion', etiqueta: 'Descripción' },
      { clave: 'segmento_cidr', etiqueta: 'Segmento (CIDR)', formato: 'mono' },
      { clave: 'puerta_enlace', etiqueta: 'Puerta de enlace', formato: 'mono' },
      { clave: 'fecha_vencimiento', etiqueta: 'Vence el', formato: 'vencimiento' },
    ],
    grupos: [
      {
        titulo: 'Red',
        relaciones: [{ clave: 'red', etiqueta: 'Red', vacio: 'Sin red.' }],
      },
      {
        titulo: 'Direcciones',
        relaciones: [
          {
            clave: 'ips',
            etiqueta: 'IP de esta VLAN',
            vacio: 'Esta VLAN todavía no tiene direcciones IP.',
            verTodos: (id) => `/inventario/ip?vlan_id=${id}`,
          },
        ],
      },
    ],
  },
  ip: {
    tipo: 'IP',
    campos: [
      { clave: 'direccion', etiqueta: 'Dirección IP', formato: 'mono' },
      { clave: 'nombre', etiqueta: 'Nombre' },
      { clave: 'vlan', etiqueta: 'VLAN' },
      { clave: 'tipo_asignacion', etiqueta: 'Tipo de asignación' },
      { clave: 'asignada_a', etiqueta: 'Asignada a' },
      { clave: 'fecha_vencimiento', etiqueta: 'Vence el', formato: 'vencimiento' },
    ],
    grupos: [
      {
        titulo: 'Red',
        relaciones: [{ clave: 'vlan', etiqueta: 'VLAN', vacio: 'Sin VLAN.' }],
      },
      {
        titulo: 'Asignada a',
        relaciones: [
          {
            clave: 'equipo',
            etiqueta: 'Equipo',
            vacio: 'Esta dirección no está asignada a ningún equipo.',
          },
        ],
      },
    ],
  },
  host_fisico: {
    tipo: 'Host físico',
    campos: [
      { clave: 'nombre', etiqueta: 'Nombre o dominio' },
      { clave: 'descripcion', etiqueta: 'Descripción' },
      { clave: 'ubicacion', etiqueta: 'Ubicación' },
      { clave: 'ip', etiqueta: 'IP', formato: 'mono' },
    ],
    grupos: [
      {
        titulo: 'Dirección',
        relaciones: [{ clave: 'ip', etiqueta: 'IP', vacio: 'Este host no tiene dirección IP.' }],
      },
      {
        titulo: 'Servidores virtuales',
        relaciones: [
          {
            clave: 'servidores_virtuales',
            etiqueta: 'Servidores virtuales de este host',
            vacio: 'Este host todavía no tiene servidores virtuales.',
            verTodos: (id) => `/inventario/servidores-virtuales?host_fisico_id=${id}`,
          },
        ],
      },
    ],
  },
  // Its services are listed (HU-12); its solicitudes when their own detail exists (H6): until then the listing of the
  // proyectos counts them.
  proyecto: {
    tipo: 'Proyecto',
    campos: [
      { clave: 'nombre', etiqueta: 'Nombre' },
      { clave: 'descripcion', etiqueta: 'Descripción' },
      { clave: 'dependencia', etiqueta: 'Dependencia' },
      { clave: 'area', etiqueta: 'Área' },
      { clave: 'motivo_creacion', etiqueta: 'Motivo de creación' },
      { clave: 'fecha_vencimiento', etiqueta: 'Vence el', formato: 'vencimiento' },
    ],
    grupos: [
      {
        titulo: 'Servicios',
        relaciones: [SERVICIOS_DEL_PROYECTO],
      },
    ],
  },
  aplicacion: {
    tipo: 'Aplicación',
    campos: [
      { clave: 'nombre', etiqueta: 'Nombre' },
      { clave: 'proyecto', etiqueta: 'Proyecto' },
      { clave: 'tipo_componente', etiqueta: 'Tipo de componente' },
      { clave: 'arquitectura', etiqueta: 'Arquitectura' },
      { clave: 'despliegue', etiqueta: 'Despliegue' },
      { clave: 'criticidad', etiqueta: 'Criticidad' },
      { clave: 'lenguaje_framework', etiqueta: 'Lenguaje o framework' },
      { clave: 'version_lenguaje', etiqueta: 'Versión del lenguaje' },
      { clave: 'repositorio', etiqueta: 'Repositorio' },
      { clave: 'es_propia', etiqueta: '¿Es propia?', formato: 'si_no_o_vacio' },
      { clave: 'propietario', etiqueta: 'Propietario o líder técnico' },
      { clave: 'host_fqdn', etiqueta: 'Host o FQDN', formato: 'mono' },
      { clave: 'servidor_virtual', etiqueta: 'Servidor virtual' },
      { clave: 'motivo_creacion', etiqueta: 'Motivo de creación' },
      { clave: 'fecha_vencimiento', etiqueta: 'Vence el', formato: 'vencimiento' },
    ],
    grupos: [...GRUPOS_DEL_SERVICIO, ...DEPENDENCIAS_DE_APLICACION_O_API],
  },
  api: {
    tipo: 'API',
    campos: [
      { clave: 'nombre', etiqueta: 'Nombre' },
      { clave: 'proyecto', etiqueta: 'Proyecto' },
      { clave: 'estilo', etiqueta: 'Estilo de la API' },
      { clave: 'version_api', etiqueta: 'Versión de la API' },
      { clave: 'despliegue', etiqueta: 'Despliegue' },
      { clave: 'criticidad', etiqueta: 'Criticidad' },
      { clave: 'lenguaje_framework', etiqueta: 'Lenguaje o framework' },
      { clave: 'version_lenguaje', etiqueta: 'Versión del lenguaje' },
      { clave: 'repositorio', etiqueta: 'Repositorio' },
      { clave: 'propietario', etiqueta: 'Propietario o líder técnico' },
      { clave: 'servidor_virtual', etiqueta: 'Servidor virtual' },
      { clave: 'motivo_creacion', etiqueta: 'Motivo de creación' },
      { clave: 'fecha_vencimiento', etiqueta: 'Vence el', formato: 'vencimiento' },
    ],
    grupos: [...GRUPOS_DEL_SERVICIO, ...DEPENDENCIAS_DE_APLICACION_O_API],
  },
  base_datos: {
    tipo: 'Base de datos',
    campos: [
      { clave: 'nombre', etiqueta: 'Nombre' },
      { clave: 'proyecto', etiqueta: 'Proyecto' },
      { clave: 'motor', etiqueta: 'Motor' },
      { clave: 'version', etiqueta: 'Versión' },
      { clave: 'puerto', etiqueta: 'Puerto' },
      { clave: 'en_contenedor', etiqueta: '¿En contenedor?', formato: 'si_no_o_vacio' },
      { clave: 'ruta_servidor', etiqueta: 'Ruta en el servidor', formato: 'mono' },
      { clave: 'usuario_bd', etiqueta: 'Usuario de la base de datos' },
      { clave: 'estado_respaldo', etiqueta: 'Respaldo' },
      { clave: 'criticidad', etiqueta: 'Criticidad' },
      { clave: 'servidor_virtual', etiqueta: 'Servidor virtual' },
      { clave: 'motivo_creacion', etiqueta: 'Motivo de creación' },
      { clave: 'fecha_vencimiento', etiqueta: 'Vence el', formato: 'vencimiento' },
    ],
    grupos: [
      ...GRUPOS_DEL_SERVICIO,
      {
        titulo: 'Dependen de esta base de datos',
        relaciones: [
          {
            clave: 'consultada_por',
            etiqueta: 'Consultada por',
            vacio: 'Ninguna aplicación ni API la consulta.',
          },
        ],
      },
    ],
  },
  servidor_virtual: {
    tipo: 'Servidor virtual',
    campos: [
      { clave: 'nombre', etiqueta: 'Nombre' },
      { clave: 'ip', etiqueta: 'IP', formato: 'mono' },
      { clave: 'host_fisico', etiqueta: 'Host físico' },
      { clave: 'sistema_operativo', etiqueta: 'Sistema operativo' },
      { clave: 'cpu', etiqueta: 'CPU', formato: 'numero' },
      { clave: 'memoria_gb', etiqueta: 'Memoria', formato: 'gb' },
      { clave: 'num_discos', etiqueta: 'Número de discos', formato: 'numero' },
      { clave: 'espacio_disco_gb', etiqueta: 'Espacio en disco', formato: 'gb' },
      { clave: 'version_docker', etiqueta: 'Versión de Docker' },
      { clave: 'version_compose', etiqueta: 'Versión de Docker Compose' },
      { clave: 'migrar_nube', etiqueta: 'Migrar a la nube', formato: 'si_no' },
      { clave: 'convertir_contenedor', etiqueta: 'Convertir a contenedor', formato: 'si_no' },
      { clave: 'fecha_vencimiento', etiqueta: 'Vence el', formato: 'vencimiento' },
    ],
    grupos: [
      {
        titulo: 'Equipo',
        relaciones: [
          { clave: 'host_fisico', etiqueta: 'Host físico', vacio: 'Sin host físico.' },
          { clave: 'ip', etiqueta: 'IP', vacio: 'Este servidor no tiene dirección IP.' },
        ],
      },
      {
        titulo: 'Servicios que aloja',
        relaciones: [
          {
            clave: 'servicios',
            etiqueta: 'Aplicaciones y APIs de este servidor',
            vacio: 'Este servidor todavía no aloja aplicaciones ni APIs.',
          },
        ],
      },
    ],
  },
};

// ---- What the screen draws ----

export interface CampoMostrado {
  etiqueta: string;
  valor: string;
  mono: boolean;
  /** The field was left empty: it is written in a softer color. */
  vacio: boolean;
}

export const ETIQUETA_ESTADO = {
  activo: 'Activo',
  inactivo: 'Inactivo',
  eliminado: 'Eliminado',
} as const;

/** The state of the record as the person reads it: Eliminado wins over Activo and Inactivo (D-57). */
export const estadoMostrado = (detalle: Pick<DetalleRespuesta, 'estado' | 'eliminado'>): string =>
  detalle.eliminado ? ETIQUETA_ESTADO.eliminado : ETIQUETA_ESTADO[detalle.estado];

/** The mark of the state, as in the listings (HU-18): full for Activo, hollow for Inactivo, none for Eliminado. */
export const marcaDeEstado = (
  detalle: Pick<DetalleRespuesta, 'estado' | 'eliminado'>,
): 'lleno' | 'hueco' | 'ninguna' =>
  detalle.eliminado ? 'ninguna' : detalle.estado === 'activo' ? 'lleno' : 'hueco';

/**
 * What the record is missing, with the labels of the fields (the same ones as in «Datos»): the list of the yellow
 * notice «Este registro tiene campos pendientes» (HU-18).
 */
export function etiquetasPendientes(
  detalle: Pick<DetalleRespuesta, 'entidad' | 'pendientes'>,
): string[] {
  const campos = DETALLES[detalle.entidad].campos;
  return detalle.pendientes.map(
    (clave) => campos.find((c) => c.clave === clave)?.etiqueta ?? clave,
  );
}

const porQuien = (nombre: string | null, instante: string): string =>
  `${nombre ?? 'Sin dato'} · ${formatearInstante(instante)}`;

/** The fields of the tab «Datos», in the order of the design: the record's own, its state and its last updates. */
export function camposDe(detalle: DetalleRespuesta): CampoMostrado[] {
  const campo = (etiqueta: string, valor: string, mono = false): CampoMostrado => ({
    etiqueta,
    valor,
    mono,
    vacio: valor === NO_APLICA,
  });
  const propios = DETALLES[detalle.entidad].campos.map((c) =>
    campo(
      c.etiqueta,
      formatearValor(detalle.datos[c.clave], c.formato),
      c.formato === 'mono' && detalle.datos[c.clave] != null,
    ),
  );
  return [
    ...propios,
    campo('Estado de registro', estadoMostrado(detalle)),
    campo('Creado por', porQuien(detalle.creadoPor, detalle.creadoEn)),
    // Only the last update: the rest is in the history (HU-17, HU-19)
    campo('Actualizado por', porQuien(detalle.actualizadoPor, detalle.actualizadoEn)),
  ];
}

export interface EnlaceMostrado {
  href: string;
  nombre: string;
  /** The kind of the record the link leads to («VLAN», «Servidor virtual»). */
  tipo: string;
  eliminado: boolean;
}

export interface RelacionMostrada {
  etiqueta: string;
  vacio: string;
  total: number;
  enlaces: EnlaceMostrado[];
  /** If the list is cut: where to see all of them. */
  verTodos?: { href: string; texto: string };
}

export interface GrupoMostrado {
  titulo: string;
  relaciones: RelacionMostrada[];
}

export const enlaceA = (registro: RelacionRegistro): EnlaceMostrado => ({
  href: rutaDetalle(seccionDe(registro.entidad), registro.id),
  nombre: registro.nombre,
  tipo: DETALLES[registro.entidad].tipo,
  eliminado: registro.eliminado,
});

/** The tab «Relaciones»: the blocks of the design with their links; a relation that is cut offers its listing. */
export function gruposDe(detalle: DetalleRespuesta): GrupoMostrado[] {
  return DETALLES[detalle.entidad].grupos.map((grupo) => ({
    titulo: grupo.titulo,
    relaciones: grupo.relaciones.map((relacion) => {
      const datos = detalle.relaciones[relacion.clave] ?? { total: 0, registros: [] };
      const cortada = datos.total > datos.registros.length;
      return {
        etiqueta: relacion.etiqueta,
        vacio: relacion.vacio,
        total: datos.total,
        enlaces: datos.registros.map(enlaceA),
        verTodos:
          cortada && relacion.verTodos
            ? {
                href: relacion.verTodos(detalle.id),
                texto: `Ver las ${datos.total} en el listado`,
              }
            : undefined,
      };
    }),
  }));
}
