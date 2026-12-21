<script lang="ts">
  import { TAMANO_TODOS, TAMANOS_PAGINA, type TamanoPagina } from '@inventario/shared';
  import { paginasVisibles, textoPie, totalPaginas } from '#lib/listado.ts';
  import Select from '#lib/components/ui/Select.svelte';

  // The footer of a table (design "Listados", D-64): how many rows per page, which ones are shown, and the pages.
  interface Props {
    pagina: number;
    tamano: TamanoPagina;
    total: number;
    /** How many rows this page has. */
    filas: number;
    onpagina: (pagina: number) => void;
    ontamano: (tamano: TamanoPagina) => void;
  }

  let { pagina, tamano, total, filas, onpagina, ontamano }: Props = $props();

  const paginas = $derived(totalPaginas(total, tamano));
  const botones = $derived(paginasVisibles(pagina, paginas));

  const base =
    'inline-flex h-7 min-w-7 cursor-pointer items-center justify-center rounded-md border px-2 text-xs font-medium';

  function alElegirTamano(event: Event & { currentTarget: HTMLSelectElement }) {
    const value = event.currentTarget.value;
    ontamano(value === TAMANO_TODOS ? TAMANO_TODOS : (Number(value) as TamanoPagina));
  }
</script>

<div class="flex flex-wrap items-center justify-between gap-x-5 gap-y-2 border-t border-line px-4 py-3 text-xs text-primary">
  <div class="flex flex-wrap items-center gap-x-5 gap-y-2">
    <label class="inline-flex items-center gap-2">
      <span>Registros por página</span>
      <Select
        density="sm"
        class="h-7 text-xs"
        aria-label="Registros por página"
        value={String(tamano)}
        onchange={alElegirTamano}
      >
        {#each TAMANOS_PAGINA as opcion (opcion)}
          <option value={String(opcion)}>{opcion}</option>
        {/each}
        <option value={TAMANO_TODOS}>Todos</option>
      </Select>
    </label>
    <span aria-live="polite">{textoPie(pagina, tamano, total, filas)}</span>
  </div>

  {#if paginas > 1}
    <nav aria-label="Paginación" class="flex items-center gap-1">
      <button
        type="button"
        class="{base} border-line bg-white text-primary disabled:cursor-default disabled:text-muted"
        aria-label="Página anterior"
        disabled={pagina <= 1}
        onclick={() => onpagina(pagina - 1)}
      >
        ‹
      </button>
      {#each botones as boton, i (boton === '…' ? `gap-${i}` : boton)}
        {#if boton === '…'}
          <span class="px-1 text-muted" aria-hidden="true">…</span>
        {:else}
          <button
            type="button"
            class="{base} {boton === pagina
              ? 'border-primary bg-primary text-white'
              : 'border-line bg-white text-primary hover:bg-sidebar'}"
            aria-label="Página {boton}"
            aria-current={boton === pagina ? 'page' : undefined}
            onclick={() => onpagina(boton)}
          >
            {boton}
          </button>
        {/if}
      {/each}
      <button
        type="button"
        class="{base} border-line bg-white text-primary disabled:cursor-default disabled:text-muted"
        aria-label="Página siguiente"
        disabled={pagina >= paginas}
        onclick={() => onpagina(pagina + 1)}
      >
        ›
      </button>
    </nav>
  {/if}
</div>
