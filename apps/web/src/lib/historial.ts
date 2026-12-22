// The history of changes of a record in the browser (HU-19): the call to /api/inventario/.../historial and what the
// screen writes with the answer. The API says who, when, which fields and their values (the records that a field
// points to already come as their name); the labels and the formats belong here, like in the detail (HU-17).
import type {
  AccionHistorial,
  CambioHistorial,
  EntidadListado,
  HistorialRespuesta,
} from '@inventario/shared';
import { api, type ApiClient } from '#lib/api/client.ts';
import { formatearFecha, formatearInstante } from '#lib/detalle.ts';

export type { HistorialRespuesta } from '@inventario/shared';

export const pedirHistorial = (
  entidad: EntidadListado,
  id: number,
  pagina: number,
  client: ApiClient = api,
) => client.get<HistorialRespuesta>(`/inventario/${entidad}/${id}/historial?pagina=${pagina}`);

export const ETIQUETA_ACCION: Record<AccionHistorial, string> = {
  crear: 'Creado',
  editar: 'Editado',
  activar: 'Activado',
  inactivar: 'Inactivado',
  eliminar: 'Eliminado',
  restaurar: 'Restaurado',
  importar: 'Importado',
};

/** What a creation, an elimination… says when there are no fields to list under it. */
export const RESUMEN_ACCION: Partial<Record<AccionHistorial, string>> = {
  crear: 'Se creó el registro.',
  eliminar: 'Se eliminó el registro.',
  restaurar: 'Se restauró el registro.',
  importar: 'El registro se creó al importarlo.',
};

// The fields of the five kinds of infrastructure, with the same labels as «Datos» (detalle.ts). A field that points to
// another record is named by what it points to («forti_id» → «Forti»).
const ETIQUETA_CAMPO: Record<string, string> = {
  nombre: 'Nombre',
  descripcion: 'Descripción',
  forti_id: 'Forti',
  red_id: 'Red',
  vlan_id: 'VLAN',
  host_fisico_id: 'Host físico',
  proyecto_id: 'Proyecto',
  servidor_virtual_id: 'Servidor virtual',
  criticidad_id: 'Criticidad',
  tipo_componente_id: 'Tipo de componente',
  arquitectura_id: 'Arquitectura',
  despliegue_id: 'Despliegue',
  estilo_id: 'Estilo de la API',
  version_api: 'Versión de la API',
  lenguaje_framework: 'Lenguaje o framework',
  version_lenguaje: 'Versión del lenguaje',
  repositorio: 'Repositorio',
  es_propia: '¿Es propia?',
  propietario: 'Propietario o líder técnico',
  host_fqdn: 'Host o FQDN',
  estado_respaldo_id: 'Estado del respaldo',
  motor: 'Motor',
  version: 'Versión',
  puerto: 'Puerto',
  en_contenedor: '¿En contenedor?',
  ruta_servidor: 'Ruta en el servidor',
  usuario_bd: 'Usuario de la base de datos',
  dependencia_id: 'Dependencia',
  area_id: 'Área',
  ip_id: 'IP',
  direccion: 'Dirección IP',
  tipo_asignacion_id: 'Tipo de asignación',
  segmento_cidr: 'Segmento (CIDR)',
  puerta_enlace: 'Puerta de enlace',
  ubicacion: 'Ubicación',
  cpu: 'CPU',
  memoria_gb: 'Memoria',
  num_discos: 'Número de discos',
  espacio_disco_gb: 'Espacio en disco',
  sistema_operativo_id: 'Sistema operativo',
  version_docker_id: 'Versión de Docker',
  version_compose_id: 'Versión de Docker Compose',
  migrar_nube: 'Migrar a la nube',
  convertir_contenedor: 'Convertir a contenedor',
  fecha_vencimiento: 'Vence el',
  motivo_creacion: 'Motivo de creación',
  estado: 'Estado de registro',
  notas: 'Notas',
};

/** The label of a field; one that is not known is its name with spaces, so the history never hides a change. */
export function etiquetaCampo(campo: string): string {
  const conocida = ETIQUETA_CAMPO[campo];
  if (conocida) return conocida;
  const texto = campo.replaceAll('_', ' ');
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

const NUMERO = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 2 });
const GB = new Set(['memoria_gb', 'espacio_disco_gb']);
const SI_NO = new Set(['migrar_nube', 'convertir_contenedor', 'es_propia', 'en_contenedor']);
const MONO = new Set(['direccion', 'segmento_cidr', 'puerta_enlace', 'ip_id']);

export const SIN_VALOR = 'Sin valor';

/** A value as the person reads it: «true» is «Sí», a date is dd/mm/aaaa, an empty expiry is «Indefinido». */
export function formatearCampo(campo: string, valor: string | null): string {
  if (campo === 'fecha_vencimiento') return valor === null ? 'Indefinido' : formatearFecha(valor);
  if (valor === null || valor === '') return SIN_VALOR;
  if (SI_NO.has(campo)) return valor === 'true' ? 'Sí' : 'No';
  if (campo === 'estado')
    return valor === 'activo' ? 'Activo' : valor === 'inactivo' ? 'Inactivo' : valor;
  if (GB.has(campo) && Number.isFinite(Number(valor))) return `${NUMERO.format(Number(valor))} GB`;
  return valor;
}

export interface CampoCambiadoMostrado {
  etiqueta: string;
  anterior: string;
  nuevo: string;
  /** Addresses and CIDR segments are written in monospace. */
  mono: boolean;
  anteriorVacio: boolean;
  nuevoVacio: boolean;
}

export interface CambioMostrado {
  clave: string;
  accion: AccionHistorial;
  etiqueta: string;
  /** `12/10/2026 09:14`, in America/Mazatlan. */
  fecha: string;
  usuario: string;
  nota: string | null;
  /** What it says when there are no fields to list (a creation). */
  resumen: string | undefined;
  campos: CampoCambiadoMostrado[];
}

const esVacio = (valor: string) => valor === SIN_VALOR || valor === 'Indefinido';

export function cambioDe(cambio: CambioHistorial): CambioMostrado {
  return {
    clave: cambio.cambioId,
    accion: cambio.accion,
    etiqueta: ETIQUETA_ACCION[cambio.accion],
    fecha: formatearInstante(cambio.fecha),
    usuario: cambio.usuario ?? 'Sin dato',
    nota: cambio.nota,
    resumen: cambio.campos.length === 0 ? RESUMEN_ACCION[cambio.accion] : undefined,
    campos: cambio.campos.map((c) => {
      const anterior = formatearCampo(c.campo, c.anterior);
      const nuevo = formatearCampo(c.campo, c.nuevo);
      return {
        etiqueta: etiquetaCampo(c.campo),
        anterior,
        nuevo,
        mono: MONO.has(c.campo),
        anteriorVacio: esVacio(anterior),
        nuevoVacio: esVacio(nuevo),
      };
    }),
  };
}

/**
 * The saves already on screen plus the next page. Asking for the next page when someone saved in the meantime can bring
 * a save that is already there; it is left out, so the list never repeats a row.
 */
export function juntarCambios(
  actuales: CambioHistorial[],
  siguientes: CambioHistorial[],
): CambioHistorial[] {
  const vistos = new Set(actuales.map((c) => c.cambioId));
  return [...actuales, ...siguientes.filter((c) => !vistos.has(c.cambioId))];
}
