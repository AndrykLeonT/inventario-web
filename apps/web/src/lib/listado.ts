// The listings of the inventory in the browser (HU-16.2, D-64): the call to /api/listados and the small pure pieces that
// the table needs. The state of a listing lives in the address (`?buscar=&pagina=&tamano=&orden=&dir=`), so "atrás"
// works and a view can be shared; what is here turns it into the query of the API and back.
import {
  DIRECCIONES,
  DISPONIBILIDADES,
  ESTADOS_REGISTRO,
  LISTADO_OPCIONES,
  LISTADOS_CON_DISPONIBILIDAD,
  MODOS_ELIMINADOS,
  TAMANO_INICIAL,
  TAMANO_TODOS,
  TAMANOS_PAGINA,
  type Direccion,
  type Disponibilidad,
  type EntidadListado,
  type EstadoRegistro,
  type ModoEliminadosListado,
  type ListadoConsulta,
  type ListadoRespuesta,
  type TamanoPagina,
} from '@inventario/shared';
import { api, type ApiClient } from '#lib/api/client.ts';

export type { ListadoFila, ListadoRespuesta } from '@inventario/shared';

/** Writes a query as the API wants it: only what is not the default, in the same order always. */
export function consultaAParametros(consulta: ListadoConsulta): URLSearchParams {
  const params = new URLSearchParams();
  const buscar = consulta.buscar?.trim();
  if (buscar) params.set('buscar', buscar);
  if (consulta.estado) params.set('estado', consulta.estado);
  if (consulta.eliminados && consulta.eliminados !== 'ocultar') {
    params.set('eliminados', consulta.eliminados);
  }
  if (consulta.disponibilidad) params.set('disponibilidad', consulta.disponibilidad);
  if (consulta.pendientes) params.set('pendientes', '1');
  if (consulta.orden) params.set('orden', consulta.orden);
  if (consulta.orden && consulta.dir === 'desc') params.set('dir', 'desc');
  for (const [filtro, id] of Object.entries(consulta.filtros ?? {})) params.set(filtro, String(id));
  if (consulta.tamano !== undefined && consulta.tamano !== TAMANO_INICIAL) {
    params.set('tamano', String(consulta.tamano));
  }
  if (consulta.pagina !== undefined && consulta.pagina > 1) {
    params.set('pagina', String(consulta.pagina));
  }
  return params;
}

/**
 * Reads the address. It is lenient on purpose: anything that is not valid (a page of text, a column that the entity
 * does not have) is left out and the default is used, so a copied link that went stale still opens.
 */
export function consultaDesdeParametros(
  entidad: EntidadListado,
  params: Pick<URLSearchParams, 'get'>,
): ListadoConsulta {
  const consulta: ListadoConsulta = {};
  const buscar = params.get('buscar')?.trim();
  if (buscar) consulta.buscar = buscar;
  const estado = params.get('estado');
  if ((ESTADOS_REGISTRO as readonly string[]).includes(estado ?? '')) {
    consulta.estado = estado as EstadoRegistro;
  }
  const eliminados = params.get('eliminados');
  if (
    eliminados !== 'ocultar' &&
    (MODOS_ELIMINADOS as readonly string[]).includes(eliminados ?? '')
  ) {
    consulta.eliminados = eliminados as ModoEliminadosListado;
  }
  if (params.get('pendientes') === '1') consulta.pendientes = true;
  const disponibilidad = params.get('disponibilidad');
  if (
    LISTADOS_CON_DISPONIBILIDAD.includes(entidad) &&
    (DISPONIBILIDADES as readonly string[]).includes(disponibilidad ?? '')
  ) {
    consulta.disponibilidad = disponibilidad as Disponibilidad;
  }
  // only the filters that this listing has, and only whole numbers
  const filtros: Record<string, number> = {};
  for (const filtro of LISTADO_OPCIONES[entidad].filtros as readonly string[]) {
    const id = params.get(filtro);
    if (id !== null && /^[1-9]\d{0,9}$/.test(id) && Number(id) <= 2_147_483_647) {
      filtros[filtro] = Number(id);
    }
  }
  if (Object.keys(filtros).length > 0) consulta.filtros = filtros;
  const orden = params.get('orden');
  if ((LISTADO_OPCIONES[entidad].orden as readonly string[]).includes(orden ?? '')) {
    consulta.orden = orden!;
    const dir = params.get('dir');
    if ((DIRECCIONES as readonly string[]).includes(dir ?? '')) consulta.dir = dir as Direccion;
  }
  const tamano = params.get('tamano');
  if (tamano === TAMANO_TODOS) consulta.tamano = TAMANO_TODOS;
  else if ((TAMANOS_PAGINA as readonly number[]).includes(Number(tamano))) {
    consulta.tamano = Number(tamano) as TamanoPagina;
  }
  const pagina = params.get('pagina');
  if (pagina !== null && /^[1-9]\d{0,5}$/.test(pagina)) consulta.pagina = Number(pagina);
  return consulta;
}

export const pedirListado = (
  entidad: EntidadListado,
  consulta: ListadoConsulta = {},
  client: ApiClient = api,
) => {
  const text = consultaAParametros(consulta).toString();
  return client.get<ListadoRespuesta>(`/listados/${entidad}${text ? `?${text}` : ''}`);
};

/** How many pages there are. «Todos» is one page; an empty list is one page too (the one that says it is empty). */
export function totalPaginas(total: number, tamano: TamanoPagina): number {
  if (tamano === TAMANO_TODOS) return 1;
  return Math.max(1, Math.ceil(total / tamano));
}

/**
 * The buttons of the footer: ‹ 1 2 3 … 31 ›. The first, the last, the current one and its neighbours always show; the
 * jumps in between are «…». With 7 pages or fewer all of them show.
 */
export function paginasVisibles(pagina: number, total: number): (number | '…')[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const keep = new Set([1, total, pagina - 1, pagina, pagina + 1]);
  if (pagina <= 3) [2, 3, 4].forEach((p) => keep.add(p));
  if (pagina >= total - 2) [total - 3, total - 2, total - 1].forEach((p) => keep.add(p));
  const pages = [...keep].filter((p) => p >= 1 && p <= total).sort((a, b) => a - b);
  const out: (number | '…')[] = [];
  pages.forEach((p, i) => {
    const before = pages[i - 1];
    // a «…» that would hide a single page shows that page instead
    if (before !== undefined && p - before === 2) out.push(before + 1);
    else if (before !== undefined && p - before > 2) out.push('…');
    out.push(p);
  });
  return out;
}

/** «Mostrando 1–12 de 40», or what is said when there is nothing. `filas` is how many rows this page has. */
export function textoPie(
  pagina: number,
  tamano: TamanoPagina,
  total: number,
  filas: number,
): string {
  if (total === 0 || filas === 0) return total === 0 ? 'Sin registros' : `0 de ${total}`;
  const desde = tamano === TAMANO_TODOS ? 1 : (pagina - 1) * tamano + 1;
  const hasta = desde + filas - 1;
  return desde === hasta
    ? `Mostrando ${desde} de ${total}`
    : `Mostrando ${desde}–${hasta} de ${total}`;
}

/**
 * What a click on a header does: a new column sorts ascending, the same one flips to descending, and a third click
 * goes back to the order that the list has by default. The page goes back to the first.
 */
export function siguienteOrden(
  consulta: Pick<ListadoConsulta, 'orden' | 'dir'>,
  clave: string,
): Pick<ListadoConsulta, 'orden' | 'dir'> {
  if (consulta.orden !== clave) return { orden: clave, dir: 'asc' };
  if ((consulta.dir ?? 'asc') === 'asc') return { orden: clave, dir: 'desc' };
  return {};
}
