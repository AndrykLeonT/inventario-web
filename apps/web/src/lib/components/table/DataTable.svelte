<script lang="ts" generics="T extends { id: number }">
  import type { Snippet } from 'svelte';
  import type { Direccion, TamanoPagina } from '@inventario/shared';
  import Alert from '#lib/components/ui/Alert.svelte';
  import Icon from '#lib/components/ui/Icon.svelte';
  import EsqueletoFilas from '#lib/components/ui/EsqueletoFilas.svelte';
  import Paginacion from './Paginacion.svelte';
  import type { Columna } from './tipos.ts';

  // The table of the listings (HU-16.2, D-64, design "Listados"). It only draws a page that someone else asked for and
  // says what the person did (another page, another size, another order); it asks nothing of the API. Rows have a fixed
  // height and cut what does not fit; the header of the table and the footer stay in view and only the rows scroll,
  // like the menu and the top bar that the shell already keeps fixed.
  interface Props {
    /** What the table is, for screen readers ("Redes"). */
    etiqueta: string;
    columnas: Columna<T>[];
    filas: T[];
    /** How many rows match in all the pages. */
    total: number;
    pagina: number;
    tamano: TamanoPagina;
    /** The column it is sorted by and the direction; none = the default order of the list. */
    orden?: string | undefined;
    dir?: Direccion | undefined;
    /** First load: nothing to show yet. */
    cargando?: boolean;
    /** Another page is on its way: the rows that are here stay, dimmed. */
    actualizando?: boolean;
    error?: string | undefined;
    /** `todos` was asked and there are more rows than the API sends. */
    truncado?: boolean;
    /** What to show when there is nothing at all. */
    vacio?: Snippet;
    /** A row that is dimmed, like the eliminated ones (HU-18). */
    atenuada?: (fila: T) => boolean;
    /** A row with a colored bar on its left, like a solicitud that nobody attends (HU-26). */
    resaltada?: (fila: T) => boolean;
    /** Rows of this table can leave with an animation (HT-30, N4). */
    colapsable?: boolean;
    /** The id of the row that is leaving. */
    saliendo?: number | undefined;
    onpagina: (pagina: number) => void;
    ontamano: (tamano: TamanoPagina) => void;
    onorden?: (clave: string) => void;
    onreintentar?: () => void;
  }

  let {
    etiqueta,
    columnas,
    filas,
    total,
    pagina,
    tamano,
    orden,
    dir,
    cargando = false,
    actualizando = false,
    error,
    truncado = false,
    vacio,
    atenuada,
    resaltada,
    colapsable = false,
    saliendo,
    onpagina,
    ontamano,
    onorden,
    onreintentar,
  }: Props = $props();

  const sort = (clave: string): 'ascending' | 'descending' | 'none' =>
    orden === clave ? (dir === 'desc' ? 'descending' : 'ascending') : 'none';

  function texto(columna: Columna<T>, fila: T): string {
    const raw = columna.valor
      ? columna.valor(fila)
      : (fila as Record<string, unknown>)[columna.clave];
    return raw === null || raw === undefined || raw === '' ? VACIO : String(raw);
  }

  /** What a cell without a value says: the field is optional and was left empty (HU-18). */
  const VACIO = 'No aplica';

  const alinear = (columna: Columna<T>) => (columna.alinear === 'derecha' ? 'text-right' : 'text-left');
</script>

{#snippet valorDe(columna: Columna<T>, fila: T, contenido: string | null)}
                  {#if columna.celda}
                    {@render columna.celda(fila)}
                  {:else if columna.enlace && contenido !== VACIO}
                    <span class="inline-flex max-w-full items-center gap-2">
                      <a
                        href={columna.enlace(fila)}
                        class="truncate font-semibold text-primary no-underline hover:underline focus-visible:underline"
                      >
                        {contenido}
                      </a>
                      {#if columna.aviso?.(fila)}
                        <span role="img" aria-label={columna.aviso(fila)} title={columna.aviso(fila)} class="inline-flex shrink-0 text-warning">
                          <Icon name="alerta" size={14} strokeWidth={2} />
                        </span>
                      {/if}
                    </span>
                  {:else if columna.marca}
                    <span class="inline-flex items-center gap-2 font-medium">
                      {#if columna.marca(fila) !== 'ninguna'}
                        <span
                          aria-hidden="true"
                          data-marca={columna.marca(fila)}
                          class="box-border size-2.5 rounded-full border-2 {columna.marca(fila) === 'lleno'
                            ? 'border-accent bg-accent'
                            : 'border-muted bg-transparent'}"
                        ></span>
                      {/if}
                      {contenido}
                    </span>
                  {:else}
                    {contenido}
                  {/if}
{/snippet}

<section
  class="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-line bg-sidebar text-primary"
  aria-busy={cargando || actualizando}
>
  {#if error}
    <div class="flex flex-col items-start gap-3 p-4">
      <Alert tone="danger">{error}</Alert>
      {#if onreintentar}
        <button
          type="button"
          class="inline-flex h-9 cursor-pointer items-center rounded-md border border-line bg-white px-4 text-[13px] font-medium text-ink"
          onclick={onreintentar}
        >
          Reintentar
        </button>
      {/if}
    </div>
  {:else if cargando}
    <EsqueletoFilas />
  {:else if total === 0}
    {@render vacio?.()}
  {:else}
    <div class="anim-contenido-llega min-h-0 flex-1 overflow-auto {actualizando ? 'opacity-60' : ''}">
      <table aria-label={etiqueta} class="w-full table-fixed border-collapse text-[13px]" style:min-width="48rem">
        <colgroup>
          {#each columnas as columna (columna.clave)}
            <col style:width={columna.ancho} />
          {/each}
        </colgroup>
        <thead class="sticky top-0 z-10">
          <tr class="h-10 bg-primary">
            {#each columnas as columna (columna.clave)}
              <th
                scope="col"
                aria-sort={columna.ordenable ? sort(columna.clave) : undefined}
                class="px-4 text-xs font-semibold whitespace-nowrap text-white {alinear(columna)}"
              >
                {#if columna.ordenable && onorden}
                  <button
                    type="button"
                    class="inline-flex cursor-pointer items-center gap-1 border-0 bg-transparent p-0 font-[inherit] text-xs font-semibold text-white hover:underline"
                    onclick={() => onorden(columna.clave)}
                  >
                    {columna.titulo}
                    <span aria-hidden="true" class="w-2.5 text-[10px]">
                      {orden === columna.clave ? (dir === 'desc' ? '▼' : '▲') : ''}
                    </span>
                  </button>
                {:else}
                  {columna.titulo}
                {/if}
              </th>
            {/each}
          </tr>
        </thead>
        <tbody>
          {#each filas as fila (fila.id)}
            <tr
              class="anim-fila border-b border-line last:border-b-0 {saliendo === fila.id
                ? ''
                : 'h-11'} {atenuada?.(fila)
                ? 'opacity-60'
                : ''} {resaltada?.(fila) ? '[&>td:first-child]:shadow-[inset_4px_0_0_#E0A93B]' : ''}"
            >
              {#each columnas as columna (columna.clave)}
                {@const contenido = columna.celda ? null : texto(columna, fila)}
                <td
                  class="px-4 {alinear(columna)} {columna.mono ? 'font-mono' : ''} {columna.celda
                    ? ''
                    : 'truncate'} {contenido === VACIO ? 'text-muted' : ''}"
                  title={contenido ?? undefined}
                >
                  {#if colapsable}
                    <!-- The row closes by closing each cell: a <tr> does not animate its height. -->
                    <div class={['anim-fila-colapsable grid-cols-[minmax(0,1fr)]', saliendo === fila.id && 'saliendo']}>
                      <div class="min-w-0">
                        <div class="flex h-[43px] flex-col justify-center">
                          <div class={columna.celda ? '' : 'truncate'}>{@render valorDe(columna, fila, contenido)}</div>
                        </div>
                      </div>
                    </div>
                  {:else}
                    {@render valorDe(columna, fila, contenido)}
                  {/if}
                </td>
              {/each}
            </tr>
          {/each}
        </tbody>
      </table>
      {#if filas.length === 0}
        <p class="m-0 p-6 text-center text-[13px] text-muted">
          Esta página ya no tiene registros. Elige otra en la paginación.
        </p>
      {/if}
    </div>
    {#if truncado}
      <p class="m-0 border-t border-line bg-warning-bg px-4 py-2 text-xs text-warning" role="status">
        Se muestran las primeras {filas.length} filas de {total}. Afina la búsqueda para ver el resto.
      </p>
    {/if}
    <Paginacion
      {pagina}
      {tamano}
      total={total - (saliendo === undefined ? 0 : 1)}
      filas={filas.length - (saliendo === undefined ? 0 : 1)}
      {onpagina} {ontamano} />
  {/if}
</section>
