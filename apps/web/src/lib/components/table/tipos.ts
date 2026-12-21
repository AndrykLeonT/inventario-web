import type { Snippet } from 'svelte';

/** A column of `DataTable` (HU-16.2). */
export interface Columna<T> {
  /** The key of the API: the column that is asked to sort by when it is `ordenable`. */
  clave: string;
  titulo: string;
  /** Width of the column as CSS (`8rem`, `20%`); the ones without it share what is left. */
  ancho?: string;
  /** The header is a button that sorts by this column. */
  ordenable?: boolean;
  /** Numbers go to the right, as in the design. */
  alinear?: 'izquierda' | 'derecha';
  /** Addresses and codes in a monospaced font. */
  mono?: boolean;
  /** The text of the cell; without it, what the row has under `clave`. An empty one shows «—». */
  valor?: (fila: T) => string | number | boolean | null | undefined;
  /**
   * A mark before the text of the state (HU-18): a full circle, a hollow one or none; the text is `valor`'s. It takes
   * over from `valor` for what is drawn, and `valor` stays for the title and for the tests.
   */
  marca?: (fila: T) => 'lleno' | 'hueco' | 'ninguna';
  /** A notice next to the text («Con campos pendientes»): an alert icon with this text as its name; none, no icon. */
  aviso?: (fila: T) => string | undefined;
  /** Where the text of the cell leads, if it is a link (the name of a record, to its detail). */
  enlace?: (fila: T) => string | undefined;
  /** What to draw in the cell when plain text is not enough (a link, a mark). It takes over from `valor`. */
  celda?: Snippet<[T]>;
}

/** An option of a dropdown of the bar of filters (HU-16.3). */
export interface OpcionFiltro {
  valor: string;
  etiqueta: string;
}

/** A dropdown of the bar of filters, with what it shows and what is selected. */
export interface ControlFiltro {
  clave: string;
  etiqueta: string;
  /** The text of the option that is no filter ("Red: todas"). */
  etiquetaTodas: string;
  opciones: OpcionFiltro[];
  /** The selected one; empty = no filter. */
  valor: string;
  /** The options are still on their way: the chip does not guess the name. */
  cargando?: boolean;
}
