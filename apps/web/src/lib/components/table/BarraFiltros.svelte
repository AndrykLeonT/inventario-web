<script lang="ts">
  import type { Snippet } from 'svelte';
  import Checkbox from '#lib/components/ui/Checkbox.svelte';
  import Icon from '#lib/components/ui/Icon.svelte';
  import Select from '#lib/components/ui/Select.svelte';
  import type { ControlFiltro } from './tipos.ts';

  // The bar of filters of a listing (HU-16.3, design "Listados"): a dropdown per filter with its «todas» option, the
  // box «Mostrar eliminados», and a chip for each filter that is on, each with its ✕, plus «Quitar filtros». It only
  // draws what it is given and says what the person did; the screen puts it in the address and asks for the page.
  interface Props {
    controles: ControlFiltro[];
    eliminados: boolean;
    /** The box «Con campos pendientes» (HU-18): only the records that are missing an expected field. */
    pendientes: boolean;
    onfiltro: (clave: string, valor: string) => void;
    oneliminados: (valor: boolean) => void;
    onpendientes: (valor: boolean) => void;
    onquitar: () => void;
    /** What goes at the end of the row («Exportar»). */
    children?: Snippet;
  }

  let { controles, eliminados, pendientes, onfiltro, oneliminados, onpendientes, onquitar, children }: Props =
    $props();

  const activos = $derived(controles.filter((control) => control.valor !== ''));

  function texto(control: ControlFiltro): string {
    const opcion = control.opciones.find((o) => o.valor === control.valor);
    return `${control.etiqueta}: ${opcion?.etiqueta ?? (control.cargando ? '…' : control.valor)}`;
  }
</script>

<div class="flex flex-col gap-2">
  <div class="flex flex-wrap items-center gap-2">
    {#each controles as control (control.clave)}
      <Select
        density="sm"
        aria-label={control.etiqueta}
        value={control.valor}
        onchange={(event) => onfiltro(control.clave, event.currentTarget.value)}
      >
        <option value="">{control.etiquetaTodas}</option>
        {#each control.opciones as opcion (opcion.valor)}
          <option value={opcion.valor}>{opcion.etiqueta}</option>
        {/each}
      </Select>
    {/each}
    <Checkbox
      class="h-8 text-xs"
      checked={eliminados}
      onchange={(event) => oneliminados(event.currentTarget.checked)}
    >
      Mostrar eliminados
    </Checkbox>
    <Checkbox
      class="h-8 text-xs"
      checked={pendientes}
      onchange={(event) => onpendientes(event.currentTarget.checked)}
    >
      Con campos pendientes
    </Checkbox>
    {#if children}
      {@render children()}
    {/if}
  </div>

  {#if activos.length > 0 || eliminados || pendientes}
    <div class="flex flex-wrap items-center gap-2" aria-label="Filtros activos" role="group">
      {#each activos as control (control.clave)}
        <span
          class="inline-flex h-7 items-center gap-1.5 rounded-full border border-line bg-white pr-1 pl-3 text-xs text-ink"
        >
          {texto(control)}
          <button
            type="button"
            class="inline-flex size-5 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent p-0 text-muted hover:bg-sidebar"
            aria-label="Quitar filtro {texto(control)}"
            onclick={() => onfiltro(control.clave, '')}
          >
            <Icon name="cerrar" size={12} />
          </button>
        </span>
      {/each}
      <button
        type="button"
        class="cursor-pointer border-0 bg-transparent p-0 font-[inherit] text-xs font-medium text-primary hover:underline"
        onclick={onquitar}
      >
        Quitar filtros
      </button>
    </div>
  {/if}
</div>
