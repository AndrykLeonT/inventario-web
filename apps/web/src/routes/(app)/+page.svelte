<script lang="ts">
  import type { PageData } from './$types';

  let { data }: { data: PageData } = $props();

  // Skeleton of the Inicio of the department (design 1.1 DBA and 1.2 Administrador), without data. It is replaced
  // by HU-51 (H8), when the requests and the "Servicios por vencer" exist.
  const solicitudes = $derived(
    data.usuario.rol === 'administrador'
      ? ['Sin asignar', 'Asignadas sin revisar', 'En curso y pendientes']
      : ['Asignadas sin revisar', 'En curso y pendientes'],
  );
  const otras = ['Inventario', 'Servicios por vencer'];
</script>

<svelte:head>
  <title>Inicio · Inventario de servicios y solicitudes</title>
</svelte:head>

<div class="mx-auto flex max-w-400 flex-col gap-7 p-8">
  <h1 class="m-0 text-[26px] font-bold tracking-[-0.01em] text-ink">Inicio</h1>

  <div class="grid grid-cols-2 gap-6">
    {#each solicitudes as titulo (titulo)}
      <section class="rounded-lg border border-line bg-white p-5">
        <h2 class="m-0 border-b border-line pb-3 text-[15px] font-semibold text-ink">{titulo}</h2>
        <p class="mt-4 mb-0 text-[13px] text-muted">Las solicitudes llegarán con su módulo.</p>
      </section>
    {/each}
  </div>

  {#each otras as titulo (titulo)}
    <section class="flex flex-col gap-3">
      <h2 class="m-0 text-lg font-bold text-ink">{titulo}</h2>
      <div class="rounded-lg border border-line bg-white p-5 text-[13px] text-muted">
        Esta sección se mostrará cuando existan sus datos.
      </div>
    </section>
  {/each}
</div>
