<script lang="ts">
  // The skeleton of a listing: five rows of 40 px (HT-30, point 9).
  import Esqueleto from './Esqueleto.svelte';

  let { texto = 'Cargando…' }: { texto?: string } = $props();
</script>

<div class="flex flex-col gap-1 p-2">
  <p class="sr-only" role="status">{texto}</p>
  {#each { length: 5 }, i (i)}
    <Esqueleto class="h-10" />
  {/each}
</div>
