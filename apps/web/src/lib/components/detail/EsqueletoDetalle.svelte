<script lang="ts">
  // The skeleton of a detail: the title and the fields in two columns (HT-30, point 9).
  import Esqueleto from '../ui/Esqueleto.svelte';
</script>

<div class="flex flex-col gap-6">
  <p class="sr-only" role="status">Cargando…</p>
  <Esqueleto class="h-8 w-72" />
  <div class="grid grid-cols-2 gap-x-8 gap-y-5 rounded-lg border border-line bg-white p-6">
    {#each { length: 6 }, i (i)}
      <div class="flex flex-col gap-2">
        <Esqueleto class="h-[18px] w-[90px]" />
        <Esqueleto class="h-4 w-3/5" />
      </div>
    {/each}
  </div>
</div>
