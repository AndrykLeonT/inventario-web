<script lang="ts">
  import {
    avisosParecido,
    type EntidadSugerencia,
    type Parecido,
    type Sugerencia,
  } from '@inventario/shared';

  // The amber warning "Ya existe un proyecto parecido: «…»" with "Ver el existente" (design 5.1, HU-06, D-41). It is a
  // separate piece because other screens use it too (the dialog of Agregar valor, the request form).
  // "Ver el existente" is a link to the record when the form knows where it is (`href`); until the detail screens
  // exist it is a button that selects the existing record, which is all the programador may do (D-90).
  interface Props {
    entidad: EntidadSugerencia;
    parecido: Parecido;
    /** The person chose the existing record. */
    onver: (existente: Sugerencia) => void;
    /** Route of the record, or undefined when the form has no screen for it (then it is a button). */
    href?: (existente: Sugerencia) => string | undefined;
  }

  let { entidad, parecido, onver, href }: Props = $props();

  const avisos = $derived(avisosParecido(entidad, parecido));
  const accion = 'font-semibold text-primary';
</script>

{#if avisos.length > 0}
  <div role="alert" class="mt-2 flex flex-col gap-2">
    {#each avisos as aviso (aviso.existente.id ?? aviso.existente.valor)}
      {@const destino = href?.(aviso.existente)}
      <div
        class="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md border border-warning-line bg-warning-bg px-3 py-2.5 text-[13px] text-warning"
      >
        <span>{aviso.texto}</span>
        {#if destino}
          <a href={destino} class={accion}>Ver el existente</a>
        {:else}
          <button
            type="button"
            class="{accion} cursor-pointer border-0 bg-transparent p-0 font-[inherit] text-[13px] hover:underline"
            onclick={() => onver(aviso.existente)}
          >
            Ver el existente
          </button>
        {/if}
      </div>
    {/each}
  </div>
{/if}
