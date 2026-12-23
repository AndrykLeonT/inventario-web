<script lang="ts">
  // The three steps of "Nueva solicitud" (design Solicitud-Paso*).
  interface Props {
    /** The one on screen, from 1. */
    actual: number;
  }

  let { actual }: Props = $props();

  const PASOS = ['Datos generales', 'Elementos solicitados', 'Revisión'];
  const estado = (n: number) =>
    n === actual ? 'Paso actual' : n < actual ? 'Completado' : 'Pendiente';
</script>

<ol class="m-0 flex list-none flex-wrap gap-3 p-0" aria-label="Pasos de la solicitud">
  {#each PASOS as nombre, i (nombre)}
    {#if i > 0}
      <!-- Full when the step on its left is complete (HT-30, point 7). -->
      <li aria-hidden="true" class={['anim-conector self-center', i < actual && 'lleno']}><span></span></li>
    {/if}
    <li class="flex items-center gap-3" aria-current={i + 1 === actual ? 'step' : undefined}>
      <span
        class="flex size-8 items-center justify-center rounded-full border text-[13px] font-semibold {i +
          1 <=
        actual
          ? 'border-primary bg-primary text-white'
          : 'border-line bg-white text-muted'}"
      >
        {i + 1}
      </span>
      <span class="flex flex-col">
        <span class="text-[13px] font-semibold text-ink">{nombre}</span>
        <span class="text-xs text-muted">{estado(i + 1)}</span>
      </span>
    </li>
  {/each}
</ol>
