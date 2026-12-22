// Export of the listings to Excel and PDF (HU-35, HU-36, D-74, D-153). The columns are the ones that each screen shows.
import type { EntidadListado } from './listados.js';

export const FORMATOS_EXPORTACION = ['xlsx', 'pdf'] as const;
export type FormatoExportacion = (typeof FORMATOS_EXPORTACION)[number];

/** More than this is not exported: the person is asked to filter. */
export const TOPE_EXPORTACION = 10_000;

export interface ColumnaExportacion {
  clave: string;
  titulo: string;
}

const c = (clave: string, titulo: string): ColumnaExportacion => ({ clave, titulo });
const NOMBRE = c('nombre', 'Nombre');
const PROYECTO = c('proyecto', 'Proyecto');
const VM = c('servidor_virtual', 'Servidor virtual');
const VENCE = c('fecha_vencimiento', 'Vence el');
const ESTADO = c('estado', 'Estado de registro');

export const EXPORTACION_INVENTARIO: Record<
  EntidadListado,
  { archivo: string; titulo: string; columnas: readonly ColumnaExportacion[] }
> = {
  proyecto: {
    archivo: 'proyectos',
    titulo: 'Proyectos',
    columnas: [
      NOMBRE,
      c('dependencia', 'Dependencia'),
      c('area', 'Área'),
      c('servicios', 'Servicios'),
      c('solicitudes', 'Solicitudes'),
      VENCE,
      ESTADO,
    ],
  },
  aplicacion: {
    archivo: 'aplicaciones',
    titulo: 'Aplicaciones',
    columnas: [
      NOMBRE,
      PROYECTO,
      c('tipo_componente', 'Tipo de componente'),
      c('despliegue', 'Despliegue'),
      c('criticidad', 'Criticidad'),
      VM,
      VENCE,
      ESTADO,
    ],
  },
  api: {
    archivo: 'apis',
    titulo: 'APIs',
    columnas: [
      NOMBRE,
      PROYECTO,
      c('estilo', 'Estilo de la API'),
      c('despliegue', 'Despliegue'),
      c('criticidad', 'Criticidad'),
      VM,
      VENCE,
      ESTADO,
    ],
  },
  base_datos: {
    archivo: 'bases_de_datos',
    titulo: 'Bases de datos',
    columnas: [
      NOMBRE,
      PROYECTO,
      c('motor', 'Motor'),
      c('version', 'Versión'),
      VM,
      c('estado_respaldo', 'Respaldo'),
      VENCE,
      ESTADO,
    ],
  },
  red: {
    archivo: 'redes',
    titulo: 'Redes',
    columnas: [NOMBRE, c('descripcion', 'Descripción'), c('vlans', 'VLANs'), ESTADO],
  },
  vlan: {
    archivo: 'vlans',
    titulo: 'VLANs',
    columnas: [NOMBRE, c('red', 'Red'), c('ips', 'IP'), VENCE, ESTADO],
  },
  ip: {
    archivo: 'ip',
    titulo: 'IP',
    columnas: [
      c('direccion', 'Dirección'),
      c('vlan', 'VLAN'),
      NOMBRE,
      c('tipo_asignacion', 'Tipo de asignación'),
      c('equipo', 'Equipo'),
      VENCE,
      ESTADO,
    ],
  },
  host_fisico: {
    archivo: 'hosts_fisicos',
    titulo: 'Hosts físicos',
    columnas: [
      c('nombre', 'Nombre o dominio'),
      c('descripcion', 'Descripción'),
      c('ip', 'IP'),
      c('servidores_virtuales', 'Servidores virtuales'),
      ESTADO,
    ],
  },
  servidor_virtual: {
    archivo: 'servidores_virtuales',
    titulo: 'Servidores virtuales',
    columnas: [
      NOMBRE,
      c('ip', 'IP'),
      c('host_fisico', 'Host físico'),
      c('sistema_operativo', 'Sistema operativo'),
      c('servicios', 'Servicios'),
      VENCE,
      ESTADO,
    ],
  },
};

/** Which of my assignments are exported: the tab or screen the person is on. */
export const VISTAS_ASIGNADAS = ['asignadas', 'en_curso', 'pendiente'] as const;
export type VistaAsignadas = (typeof VISTAS_ASIGNADAS)[number];
