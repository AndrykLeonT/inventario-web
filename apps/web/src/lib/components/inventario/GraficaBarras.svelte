<script lang="ts">
  import type { BarraIndicador } from '@inventario/shared';

  // Horizontal bars in greens, never red (design 7.1, D-73). Each bar is its share of the total.
  let {
    titulo,
    barras,
    total,
    orden = 0,
  }: {
    titulo: string;
    barras: BarraIndicador[];
    total: number;
    /** Its place in the entry in cascade of the panel. */
    orden?: number;
  } = $props();

  const VERDES = ['bg-[#285A48]', 'bg-[#408A71]', 'bg-[#7CC4A4]', 'bg-[#B0E4CC]'];
</script>

<section
  style:--i={orden}
  class="anim-entrada flex flex-col gap-3.5 rounded-lg border border-[#CFE3D9] bg-[#E3F2EA] p-5"
  aria-label={titulo}
>
  <h2 class="m-0 text-[15px] font-semibold text-ink">{titulo}</h2>
  <ul class="m-0 flex list-none flex-col gap-3 p-0">
    {#each barras as barra, i (barra.id)}
      <li class="grid grid-cols-[130px_minmax(0,1fr)_40px] items-center gap-3 text-[13px] text-ink">
        <span>{barra.nombre}</span>
        <span aria-hidden="true" class="block h-3.5 overflow-hidden rounded-[3px] bg-white">
          <span
            class={['anim-barra block h-full rounded-[3px]', VERDES[i % VERDES.length]]}
            style:--i={i}
            style:width={`${total === 0 ? 0 : (barra.total / total) * 100}%`}
          ></span>
        </span>
        <span class="text-right font-semibold">{barra.total}</span>
      </li>
    {/each}
  </ul>
  <p class="m-0 text-xs text-muted">Total: {total} {total === 1 ? 'aplicación' : 'aplicaciones'}</p>
</section>
