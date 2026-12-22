// What the Inicio of the department asks for (HU-51, HU-43). Everything comes from queries that already exist, and each
// one brings only what the role may see. Throws `ApiError`.
import {
  TAMANO_TODOS,
  type EntidadListado,
  type PorVencer,
  type SolicitudEstado,
} from '@inventario/shared';
import { api, type ApiClient } from '#lib/api/client.ts';
import { pedirListado } from '#lib/listado.ts';
import { pedirAsignadas } from '#lib/solicitud-atencion.ts';
import { pedirBandeja } from '#lib/solicitud-bandeja.ts';

export interface SolicitudDeInicio {
  id: number;
  folio: string;
  proyecto: string;
  programador: string;
  estado: SolicitudEstado;
  /** When it was sent (administrador) or assigned (DBA). */
  fecha: string | null;
  hora: string | null;
}

export interface SolicitudesDeInicio {
  /** Only of the administrador; the DBA does not have this block. */
  sinAsignar: SolicitudDeInicio[] | null;
  sinRevisar: SolicitudDeInicio[];
  enCurso: SolicitudDeInicio[];
}

export async function pedirSolicitudesDeInicio(
  esAdministrador: boolean,
  client: ApiClient = api,
): Promise<SolicitudesDeInicio> {
  if (!esAdministrador) {
    const mias: SolicitudDeInicio[] = (await pedirAsignadas(client)).map((s) => ({
      ...s,
      fecha: s.fechaAsignacion,
      hora: s.horaAsignacion,
    }));
    return {
      sinAsignar: null,
      sinRevisar: mias.filter((s) => s.estado === 'asignado').toReversed(),
      enCurso: mias
        .filter((s) => s.estado === 'en_curso' || s.estado === 'pendiente')
        .toSorted((x, y) => x.folio.localeCompare(y.folio)),
    };
  }
  const deTodos = async (estado: SolicitudEstado) =>
    (await pedirBandeja({ estado, tamano: TAMANO_TODOS }, 'bandeja', client)).filas;
  const [solicitado, asignado, curso, pendiente] = await Promise.all([
    deTodos('solicitado'),
    deTodos('asignado'),
    deTodos('en_curso'),
    deTodos('pendiente'),
  ]);
  // The ones that have waited the longest go first; the tray gives the newest first
  return {
    sinAsignar: solicitado.toReversed(),
    sinRevisar: asignado.toReversed(),
    enCurso: [...curso, ...pendiente].toSorted((x, y) => x.folio.localeCompare(y.folio)),
  };
}

export const ACCESOS_INVENTARIO: {
  entidad: EntidadListado;
  nombre: string;
  ruta: string;
  icono: string;
}[] = [
  {
    entidad: 'ip',
    icono:
      'M12 21a9 9 0 100-18 9 9 0 000 18zM3.6 9h16.8M3.6 15h16.8M12 3c2.5 2.5 3.8 5.5 3.8 9s-1.3 6.5-3.8 9c-2.5-2.5-3.8-5.5-3.8-9S9.5 5.5 12 3z',
    nombre: 'IP',
    ruta: '/inventario/ip',
  },
  {
    entidad: 'vlan',
    icono: 'M7.5 21L3 16.5m0 0L7.5 12M3 16.5h13.5m0-13.5L21 7.5m0 0L16.5 12M21 7.5H7.5',
    nombre: 'VLANs',
    ruta: '/inventario/vlans',
  },
  {
    entidad: 'base_datos',
    icono:
      'M20.25 6.375c0 2.278-3.694 4.125-8.25 4.125S3.75 8.653 3.75 6.375m16.5 0c0-2.278-3.694-4.125-8.25-4.125S3.75 4.097 3.75 6.375m16.5 0v11.25c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125V6.375m16.5 5.625c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125',
    nombre: 'Bases de datos',
    ruta: '/inventario/bases-de-datos',
  },
  {
    entidad: 'api',
    icono: 'M17.25 6.75L22.5 12l-5.25 5.25m-10.5 0L1.5 12l5.25-5.25m7.5-3l-4.5 16.5',
    nombre: 'APIs',
    ruta: '/inventario/apis',
  },
  {
    entidad: 'aplicacion',
    icono: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
    nombre: 'Aplicaciones',
    ruta: '/inventario/aplicaciones',
  },
  {
    entidad: 'servidor_virtual',
    icono:
      'M4 5h16a1 1 0 011 1v4a1 1 0 01-1 1H4a1 1 0 01-1-1V6a1 1 0 011-1zM4 13h16a1 1 0 011 1v4a1 1 0 01-1 1H4a1 1 0 01-1-1v-4a1 1 0 011-1zM7 8h.01M7 16h.01',
    nombre: 'Servidores virtuales',
    ruta: '/inventario/servidores-virtuales',
  },
];

/** How many of each there are, without the eliminated ones. */
export const pedirTotales = (client: ApiClient = api) =>
  Promise.all(
    ACCESOS_INVENTARIO.map(async (acceso) => ({
      ...acceso,
      total: (await pedirListado(acceso.entidad, {}, client)).total,
    })),
  );

export const pedirPorVencer = (client: ApiClient = api) =>
  client.get<PorVencer[]>('/inventario/por-vencer');

const MESES = 'ene feb mar abr may jun jul ago sep oct nov dic'.split(' ');

/** «13 mar 2026», as the design writes the days. */
export function fechaCorta(fecha: string): string {
  const [anio, mes, dia] = fecha.split('-').map(Number);
  return `${dia} ${MESES[mes! - 1]} ${anio}`;
}
