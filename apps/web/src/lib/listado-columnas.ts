// What each listing of the inventory shows (HU-16.2): its title, the columns of the design and which of them sort. The
// keys are the ones of the API (`LISTADO_OPCIONES`); the address of each one is the one of the menu.
import type { Catalogo, EntidadListado, ListadoFila } from '@inventario/shared';
import type { Columna } from '#lib/components/table/tipos.ts';

/** Where the options of a filter come from. */
export type OrigenOpciones =
  | { tipo: 'catalogo'; catalogo: Catalogo }
  | { tipo: 'listado'; entidad: EntidadListado }
  | { tipo: 'fija'; opciones: { valor: string; etiqueta: string }[] };

/** A dropdown of the bar of filters. `clave` is the name in the query (`vlan_id`, `estado`, `disponibilidad`). */
export interface FiltroListado {
  clave: string;
  etiqueta: string;
  /** What the option that is no filter says ("Red: todas"); without it, «Etiqueta: todos». */
  etiquetaTodas?: string;
  origen: OrigenOpciones;
}

export interface SeccionListado {
  entidad: EntidadListado;
  titulo: string;
  /** What the records are called in a sentence ("No encontramos VLANs con esos filtros"). */
  plural: string;
  filtros: FiltroListado[];
  /** "Buscar por…", the hint of the search box. */
  buscarPor: string;
  columnas: Columna<ListadoFila>[];
  /** What is said when the list has nothing at all. */
  vacio: string;
  /** The alta (HU-07): only the kinds that have one. */
  alta?: AltaSeccion;
}

/** What a listing says about creating one of its records: the button, the title of the form and the notice. */
export interface AltaSeccion {
  boton: string;
  titulo: string;
  /** The notice after saving ("Red creada"). */
  creado: string;
}

/** Activo and Inactivo, or Eliminado: it wins over the other two (D-57). */
const estado = (fila: ListadoFila) =>
  fila.eliminado ? 'Eliminado' : fila.estado === 'activo' ? 'Activo' : 'Inactivo';

/** The mark of the design (HU-18): a full circle for Activo, a hollow one for Inactivo, none for Eliminado. */
const marcaDe = (fila: ListadoFila) =>
  fila.eliminado ? 'ninguna' : fila.estado === 'activo' ? 'lleno' : 'hueco';

const ESTADO: Columna<ListadoFila> = {
  clave: 'estado',
  titulo: 'Estado de registro',
  ancho: '11rem',
  ordenable: true,
  valor: estado,
  marca: marcaDe,
};

/** The vencimiento of the ones that have it (HU-46): without a date it is indefinido. */
const VENCIMIENTO: Columna<ListadoFila> = {
  clave: 'fecha_vencimiento',
  titulo: 'Vence el',
  ancho: '8rem',
  ordenable: true,
  valor: (fila) => {
    const fecha = fila['fecha_vencimiento'];
    return typeof fecha === 'string' ? fecha.split('-').reverse().join('/') : 'Indefinido';
  },
};

/** The rows of a record that is eliminated are dimmed (HU-18). */
export const filaAtenuada = (fila: ListadoFila): boolean => fila.eliminado;

/** The notice next to the name of a record that is missing expected fields (HU-18). */
export const avisoPendientes = (fila: ListadoFila): string | undefined =>
  fila.pendientes.length > 0 ? 'Con campos pendientes' : undefined;

/** The state of the record: Activo or Inactivo (the eliminated ones have their own box, D-57). */
const FILTRO_ESTADO: FiltroListado = {
  clave: 'estado',
  etiqueta: 'Estado de registro',
  origen: {
    tipo: 'fija',
    opciones: [
      { valor: 'activo', etiqueta: 'Activo' },
      { valor: 'inactivo', etiqueta: 'Inactivo' },
    ],
  },
};
const FILTRO_FORTI: FiltroListado = {
  clave: 'forti_id',
  etiqueta: 'Forti',
  origen: { tipo: 'catalogo', catalogo: 'forti' },
};

/** The address of the detail of a record of a listing (HU-17). */
export const rutaDetalle = (seccion: string, id: number): string => `/inventario/${seccion}/${id}`;

/** The column whose text is the link to the detail of the row. */
const enlazada = (seccion: string, columna: Columna<ListadoFila>): Columna<ListadoFila> => ({
  ...columna,
  enlace: (fila) => rutaDetalle(seccion, fila.id),
  aviso: avisoPendientes,
});

const conteo = (clave: string, titulo: string, ancho = '8rem'): Columna<ListadoFila> => ({
  clave,
  titulo,
  ancho,
  ordenable: true,
  alinear: 'derecha',
});

const FILTRO_PROYECTO: FiltroListado = {
  clave: 'proyecto_id',
  etiqueta: 'Proyecto',
  etiquetaTodas: 'Proyecto: todos',
  origen: { tipo: 'listado', entidad: 'proyecto' },
};
const FILTRO_DESPLIEGUE: FiltroListado = {
  clave: 'despliegue_id',
  etiqueta: 'Despliegue',
  origen: { tipo: 'catalogo', catalogo: 'despliegue' },
};
const FILTRO_CRITICIDAD: FiltroListado = {
  clave: 'criticidad_id',
  etiqueta: 'Criticidad',
  etiquetaTodas: 'Criticidad: todas',
  origen: { tipo: 'catalogo', catalogo: 'criticidad' },
};

export const SECCIONES_LISTADO: Record<string, SeccionListado> = {
  aplicaciones: {
    entidad: 'aplicacion',
    titulo: 'Aplicaciones',
    plural: 'aplicaciones',
    alta: { boton: 'Nueva aplicación', titulo: 'Nueva aplicación', creado: 'Aplicación creada' },
    filtros: [
      FILTRO_PROYECTO,
      {
        clave: 'tipo_componente_id',
        etiqueta: 'Tipo de componente',
        origen: { tipo: 'catalogo', catalogo: 'tipo_componente' },
      },
      {
        clave: 'arquitectura_id',
        etiqueta: 'Arquitectura',
        etiquetaTodas: 'Arquitectura: todas',
        origen: { tipo: 'catalogo', catalogo: 'arquitectura' },
      },
      FILTRO_DESPLIEGUE,
      FILTRO_CRITICIDAD,
      FILTRO_ESTADO,
    ],
    buscarPor: 'Buscar por nombre, proyecto, despliegue o servidor virtual',
    vacio: 'Todavía no hay aplicaciones',
    columnas: [
      enlazada('aplicaciones', { clave: 'nombre', titulo: 'Nombre', ordenable: true }),
      { clave: 'proyecto', titulo: 'Proyecto', ordenable: true },
      { clave: 'tipo_componente', titulo: 'Tipo de componente', ordenable: true },
      { clave: 'despliegue', titulo: 'Despliegue', ordenable: true },
      { clave: 'criticidad', titulo: 'Criticidad', ordenable: true },
      { clave: 'servidor_virtual', titulo: 'Servidor virtual', ordenable: true },
      VENCIMIENTO,
      ESTADO,
    ],
  },
  apis: {
    entidad: 'api',
    titulo: 'APIs',
    plural: 'APIs',
    alta: { boton: 'Nueva API', titulo: 'Nueva API', creado: 'API creada' },
    filtros: [
      FILTRO_PROYECTO,
      {
        clave: 'estilo_id',
        etiqueta: 'Estilo de la API',
        origen: { tipo: 'catalogo', catalogo: 'estilo_api' },
      },
      FILTRO_DESPLIEGUE,
      FILTRO_CRITICIDAD,
      FILTRO_ESTADO,
    ],
    buscarPor: 'Buscar por nombre, proyecto, estilo o servidor virtual',
    vacio: 'Todavía no hay APIs',
    columnas: [
      enlazada('apis', { clave: 'nombre', titulo: 'Nombre', ordenable: true }),
      { clave: 'proyecto', titulo: 'Proyecto', ordenable: true },
      { clave: 'estilo', titulo: 'Estilo de la API', ordenable: true },
      { clave: 'despliegue', titulo: 'Despliegue', ordenable: true },
      { clave: 'criticidad', titulo: 'Criticidad', ordenable: true },
      { clave: 'servidor_virtual', titulo: 'Servidor virtual', ordenable: true },
      VENCIMIENTO,
      ESTADO,
    ],
  },
  'bases-de-datos': {
    entidad: 'base_datos',
    titulo: 'Bases de datos',
    plural: 'bases de datos',
    alta: {
      boton: 'Nueva base de datos',
      titulo: 'Nueva base de datos',
      creado: 'Base de datos creada',
    },
    filtros: [
      FILTRO_PROYECTO,
      {
        clave: 'estado_respaldo_id',
        etiqueta: 'Respaldo',
        etiquetaTodas: 'Respaldo: todos',
        origen: { tipo: 'catalogo', catalogo: 'estado_respaldo' },
      },
      FILTRO_CRITICIDAD,
      FILTRO_ESTADO,
    ],
    buscarPor: 'Buscar por nombre, proyecto, motor o servidor virtual',
    vacio: 'Todavía no hay bases de datos',
    columnas: [
      enlazada('bases-de-datos', { clave: 'nombre', titulo: 'Nombre', ordenable: true }),
      { clave: 'proyecto', titulo: 'Proyecto', ordenable: true },
      { clave: 'motor', titulo: 'Motor', ordenable: true },
      { clave: 'version', titulo: 'Versión', ordenable: true },
      { clave: 'servidor_virtual', titulo: 'Servidor virtual', ordenable: true },
      { clave: 'estado_respaldo', titulo: 'Respaldo', ordenable: true },
      VENCIMIENTO,
      ESTADO,
    ],
  },
  proyectos: {
    entidad: 'proyecto',
    titulo: 'Proyectos',
    plural: 'proyectos',
    alta: { boton: 'Nuevo proyecto', titulo: 'Nuevo proyecto', creado: 'Proyecto creado' },
    filtros: [
      {
        clave: 'dependencia_id',
        etiqueta: 'Dependencia',
        origen: { tipo: 'catalogo', catalogo: 'dependencia' },
      },
      { clave: 'area_id', etiqueta: 'Área', origen: { tipo: 'catalogo', catalogo: 'area' } },
      FILTRO_ESTADO,
    ],
    buscarPor: 'Buscar por nombre, dependencia o área',
    vacio: 'Todavía no hay proyectos',
    columnas: [
      enlazada('proyectos', { clave: 'nombre', titulo: 'Nombre', ordenable: true }),
      { clave: 'dependencia', titulo: 'Dependencia', ordenable: true },
      { clave: 'area', titulo: 'Área', ordenable: true },
      conteo('servicios', 'Servicios'),
      conteo('solicitudes', 'Solicitudes'),
      VENCIMIENTO,
      ESTADO,
    ],
  },
  redes: {
    entidad: 'red',
    titulo: 'Redes',
    plural: 'redes',
    filtros: [FILTRO_FORTI, FILTRO_ESTADO],
    buscarPor: 'Buscar por nombre, descripción o segmento',
    vacio: 'Todavía no hay redes',
    alta: { boton: 'Nueva red', titulo: 'Nueva red', creado: 'Red creada' },
    columnas: [
      enlazada('redes', { clave: 'nombre', titulo: 'Nombre', ordenable: true }),
      { clave: 'descripcion', titulo: 'Descripción' },
      conteo('vlans', 'VLANs'),
      ESTADO,
    ],
  },
  vlans: {
    entidad: 'vlan',
    titulo: 'VLANs',
    plural: 'VLANs',
    filtros: [
      {
        clave: 'red_id',
        etiqueta: 'Red',
        etiquetaTodas: 'Red: todas',
        origen: { tipo: 'listado', entidad: 'red' },
      },
      FILTRO_FORTI,
      FILTRO_ESTADO,
    ],
    buscarPor: 'Buscar por nombre, red o segmento',
    vacio: 'Todavía no hay VLANs',
    alta: { boton: 'Nueva VLAN', titulo: 'Nueva VLAN', creado: 'VLAN creada' },
    columnas: [
      enlazada('vlans', { clave: 'nombre', titulo: 'Nombre', ordenable: true }),
      { clave: 'red', titulo: 'Red', ordenable: true },
      conteo('ips', 'IP'),
      VENCIMIENTO,
      ESTADO,
    ],
  },
  ip: {
    entidad: 'ip',
    titulo: 'IP',
    plural: 'IP',
    alta: { boton: 'Nueva IP', titulo: 'Nueva IP', creado: 'IP creada' },
    filtros: [
      {
        clave: 'vlan_id',
        etiqueta: 'VLAN',
        etiquetaTodas: 'VLAN: todas',
        origen: { tipo: 'listado', entidad: 'vlan' },
      },
      {
        clave: 'tipo_asignacion_id',
        etiqueta: 'Tipo de asignación',
        origen: { tipo: 'catalogo', catalogo: 'tipo_asignacion_ip' },
      },
      {
        clave: 'disponibilidad',
        etiqueta: 'Disponibilidad',
        etiquetaTodas: 'Disponibilidad: todas',
        origen: {
          tipo: 'fija',
          opciones: [
            { valor: 'asignada', etiqueta: 'Asignada' },
            { valor: 'libre', etiqueta: 'Libre' },
          ],
        },
      },
      FILTRO_ESTADO,
    ],
    buscarPor: 'Buscar por dirección, nombre, VLAN o equipo',
    vacio: 'Todavía no hay direcciones IP',
    columnas: [
      enlazada('ip', {
        clave: 'direccion',
        titulo: 'Dirección',
        ordenable: true,
        mono: true,
        ancho: '11rem',
      }),
      { clave: 'vlan', titulo: 'VLAN', ordenable: true },
      { clave: 'nombre', titulo: 'Nombre', ordenable: true },
      { clave: 'tipo_asignacion', titulo: 'Tipo de asignación', ordenable: true },
      { clave: 'equipo', titulo: 'Equipo', ordenable: true },
      VENCIMIENTO,
      ESTADO,
    ],
  },
  'hosts-fisicos': {
    entidad: 'host_fisico',
    titulo: 'Hosts físicos',
    plural: 'hosts físicos',
    alta: { boton: 'Nuevo host físico', titulo: 'Nuevo host físico', creado: 'Host físico creado' },
    filtros: [FILTRO_ESTADO],
    buscarPor: 'Buscar por nombre, descripción, ubicación o IP',
    vacio: 'Todavía no hay hosts físicos',
    columnas: [
      enlazada('hosts-fisicos', { clave: 'nombre', titulo: 'Nombre o dominio', ordenable: true }),
      { clave: 'descripcion', titulo: 'Descripción' },
      { clave: 'ip', titulo: 'IP', ordenable: true, mono: true, ancho: '11rem' },
      conteo('servidores_virtuales', 'Servidores virtuales', '11rem'),
      ESTADO,
    ],
  },
  'servidores-virtuales': {
    entidad: 'servidor_virtual',
    titulo: 'Servidores virtuales',
    plural: 'servidores virtuales',
    alta: {
      boton: 'Nuevo servidor virtual',
      titulo: 'Nuevo servidor virtual',
      creado: 'Servidor virtual creado',
    },
    filtros: [
      {
        clave: 'host_fisico_id',
        etiqueta: 'Host físico',
        origen: { tipo: 'listado', entidad: 'host_fisico' },
      },
      {
        clave: 'sistema_operativo_id',
        etiqueta: 'Sistema operativo',
        origen: { tipo: 'catalogo', catalogo: 'sistema_operativo' },
      },
      FILTRO_ESTADO,
    ],
    buscarPor: 'Buscar por nombre, IP, host o sistema operativo',
    vacio: 'Todavía no hay servidores virtuales',
    columnas: [
      enlazada('servidores-virtuales', { clave: 'nombre', titulo: 'Nombre', ordenable: true }),
      { clave: 'ip', titulo: 'IP', ordenable: true, mono: true, ancho: '11rem' },
      { clave: 'host_fisico', titulo: 'Host físico', ordenable: true },
      { clave: 'sistema_operativo', titulo: 'Sistema operativo', ordenable: true },
      conteo('servicios', 'Servicios'),
      VENCIMIENTO,
      ESTADO,
    ],
  },
};

export const esSeccionListado = (value: string): boolean => Object.hasOwn(SECCIONES_LISTADO, value);

/** The section (`/inventario/<seccion>`) that lists an entity, to write the link to one of its records. */
export function seccionDe(entidad: EntidadListado): string {
  const found = Object.entries(SECCIONES_LISTADO).find(
    ([, seccion]) => seccion.entidad === entidad,
  );
  if (found === undefined) throw new Error(`No hay listado para ${entidad}`);
  return found[0];
}
