<script lang="ts">
  import type { Sugerencia } from '@inventario/shared';
  import type { HTMLInputAttributes } from 'svelte/elements';
  import type { ApiClient } from '#lib/api/client.ts';
  import Datalist from '../ui/Datalist.svelte';

  // Several servicios chosen from a list (HU-14, D-128): the field searches while you type, and each one that you choose
  // becomes a label that can be taken off. What can be chosen is what exists (an application or an API for «Consume»,
  // a base de datos for «Consulta»): nothing is created here. It gives the form the records that were chosen.
  interface Props extends Omit<HTMLInputAttributes, 'value' | 'size' | 'list'> {
    entidad: 'servicio_consumible' | 'base_datos';
    elegidos?: Sugerencia[];
    invalid?: boolean;
    /** The most that can be chosen; at the top the field is off. */
    max?: number;
    cliente?: ApiClient;
  }

  let {
    entidad,
    elegidos = $bindable([]),
    invalid = false,
    max = Number.POSITIVE_INFINITY,
    cliente,
    ...rest
  }: Props = $props();

  let texto = $state('');
  let seleccion = $state<Sugerencia | null>(null);
  const lleno = $derived(elegidos.length >= max);

  function agregar(elegido: Sugerencia) {
    // The same servicio twice is one
    if (elegido.id !== null && !elegidos.some((e) => e.id === elegido.id)) {
      elegidos = [...elegidos, elegido];
    }
    texto = '';
    seleccion = null;
  }

  const quitar = (id: number | null) => {
    elegidos = elegidos.filter((e) => e.id !== id);
  };
</script>

<div class="flex flex-col gap-2">
  <Datalist
    {...rest}
    {entidad}
    {invalid}
    {cliente}
    bind:value={texto}
    bind:seleccion
    onelegir={agregar}
    sinParecido
    disabled={lleno}
  />
  {#if elegidos.length > 0}
    <ul class="m-0 flex list-none flex-wrap gap-2 p-0" aria-label="Elegidos">
      {#each elegidos as elegido (elegido.id)}
        <li
          class="inline-flex max-w-full items-center gap-1 rounded-full border border-line bg-sidebar py-1 pr-1 pl-3 text-xs text-ink"
        >
          <span class="min-w-0 truncate">{elegido.valor}</span>
          <button
            type="button"
            class="inline-flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent p-0 text-muted hover:bg-line hover:text-ink"
            aria-label="Quitar {elegido.valor}"
            onclick={() => quitar(elegido.id)}
          >
            <span aria-hidden="true">×</span>
          </button>
        </li>
      {/each}
    </ul>
  {/if}
</div>
