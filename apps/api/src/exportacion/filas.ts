import {
  ETIQUETA_ESTADO_SOLICITUD,
  EXPORTACION_INVENTARIO,
  normalizarTexto,
  type BandejaFila,
  type EntidadListado,
  type ListadoFila,
  type SolicitudAsignada,
  type SolicitudEstado,
  type VistaAsignadas,
} from '@inventario/shared';
import type { Tabla } from './generar.js';

// Each row as the screen writes it: the same words for the state, the dates and the empty cells.
const dia = (fecha: string | null) => fecha?.split('-').reverse().join('/') ?? '';

export function tablaInventario(entidad: EntidadListado, filas: ListadoFila[]): Tabla {
  const { archivo, titulo, columnas } = EXPORTACION_INVENTARIO[entidad];
  const valor = (fila: ListadoFila, clave: string): string | number => {
    if (clave === 'estado') {
      if (fila.eliminado) return 'Eliminado';
      return fila.estado === 'activo' ? 'Activo' : 'Inactivo';
    }
    const dato = fila[clave];
    if (clave === 'fecha_vencimiento') {
      return typeof dato === 'string' ? dia(dato) : 'Indefinido';
    }
    if (typeof dato === 'number' || (typeof dato === 'string' && dato !== '')) return dato;
    return 'No aplica';
  };
  return {
    archivo,
    titulo,
    columnas,
    filas: filas.map((fila) =>
      Object.fromEntries(columnas.map(({ clave }) => [clave, valor(fila, clave)])),
    ),
  };
}

const col = (clave: string, titulo: string) => ({ clave, titulo });
const COMUNES = [
  col('folio', 'Folio'),
  col('proyecto', 'Proyecto'),
  col('programador', 'Programador'),
];
const OFICIO = col('numOficio', 'Número de oficio');
const ESTADO = col('estado', 'Estado');

export function tablaBandeja(
  filas: BandejaFila[],
  nombre: { archivo: string; titulo: string },
  cerradas = false,
): Tabla {
  return {
    ...nombre,
    columnas: [
      ...COMUNES,
      OFICIO,
      col('fecha', 'Fecha'),
      ESTADO,
      col('encargado', 'Encargado'),
      ...(cerradas ? [col('cerradaEl', 'Cierre')] : []),
    ],
    filas: filas.map((s) => ({
      folio: s.folio,
      proyecto: s.proyecto,
      programador: s.programador,
      numOficio: s.numOficio,
      fecha: dia(s.fecha),
      estado: ETIQUETA_ESTADO_SOLICITUD[s.estado],
      encargado: s.encargado ?? 'Sin asignar',
      cerradaEl: dia(s.cerradaEl),
    })),
  };
}

const NOMBRES_ASIGNADAS: Record<VistaAsignadas, { archivo: string; titulo: string }> = {
  asignadas: { archivo: 'asignadas', titulo: 'Asignadas a mí' },
  en_curso: { archivo: 'en_curso', titulo: 'En curso' },
  pendiente: { archivo: 'pendientes', titulo: 'Pendientes' },
};

/** The same filtering that the screen does with the whole list (HU-28). */
export function tablaAsignadas(
  todas: SolicitudAsignada[],
  {
    vista,
    estado,
    buscar = '',
  }: { vista: VistaAsignadas; estado?: SolicitudEstado; buscar?: string },
): Tabla {
  const texto = normalizarTexto(buscar);
  const filas = todas.filter(
    (s) =>
      (vista === 'asignadas' ? !estado || s.estado === estado : s.estado === vista) &&
      [s.folio, s.proyecto, s.programador].some((campo) => normalizarTexto(campo).includes(texto)),
  );
  return {
    ...NOMBRES_ASIGNADAS[vista],
    columnas: [
      ...COMUNES,
      ...(vista === 'asignadas'
        ? [OFICIO, col('fechaAsignacion', 'Fecha de asignación')]
        : [col('fechaInicio', 'Fecha de inicio')]),
      ESTADO,
      ...(vista === 'pendiente' ? [col('motivo', 'Motivo')] : []),
    ],
    filas: filas.map((s) => ({
      folio: s.folio,
      proyecto: s.proyecto,
      programador: s.programador,
      numOficio: s.numOficio,
      fechaAsignacion: dia(s.fechaAsignacion),
      fechaInicio: dia(s.fechaInicio),
      estado: ETIQUETA_ESTADO_SOLICITUD[s.estado],
      motivo: s.motivo ?? '',
    })),
  };
}
