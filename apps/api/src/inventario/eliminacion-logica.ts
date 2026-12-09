// Logical deletion of the inventory (D-76, D-87, RNF-DAT-02): which tables have it and how to filter them.
// The database already refuses a physical DELETE, deleting with current dependents and restoring without a
// reason (db/02); this is the application side.

/**
 * Tables with `eliminado_en`. Aplicación, API and base de datos are `servicio` (with their extension), so
 * the nine types of the inventory fall in these eight tables. A closed list: nothing else is deleted from here.
 */
export const ELIMINABLES = [
  'red',
  'vlan',
  'ip',
  'host_fisico',
  'servidor_virtual',
  'proyecto',
  'servicio',
  'respaldo_base_datos',
] as const;

export type TablaEliminable = (typeof ELIMINABLES)[number];

export function isEliminable(tabla: unknown): tabla is TablaEliminable {
  return typeof tabla === 'string' && (ELIMINABLES as readonly string[]).includes(tabla);
}

/** The default of every listing, datalist and lookup of the inventory: what is not deleted. */
export const soloVigentes = { eliminado_en: null } as const;

export type ModoEliminados = 'vigentes' | 'eliminados' | 'todos';

/**
 * `where` fragment for the listing: current records (default), only the deleted ones, or all of them
 * ("Mostrar eliminados" shows the deleted ones shaded next to the rest, HU-15).
 * Spread it in the `where` of the query: `where: { ...filtroEliminados(modo), estado }`.
 */
export function filtroEliminados(modo: ModoEliminados = 'vigentes') {
  switch (modo) {
    case 'vigentes':
      return soloVigentes;
    case 'eliminados':
      return { eliminado_en: { not: null } };
    case 'todos':
      return {};
  }
}
