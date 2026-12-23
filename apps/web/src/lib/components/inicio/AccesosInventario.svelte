<script lang="ts">
  import { onMount } from 'svelte';
  import { ApiError } from '#lib/api/client.ts';
  import Alert from '#lib/components/ui/Alert.svelte';
  import Esqueleto from '#lib/components/ui/Esqueleto.svelte';
  import { pedirTotales } from '#lib/inicio.ts';

  // The shortcuts to the inventory with how many there are of each (design 1.1 and 1.2, D-151).
  let accesos = $state.raw<Awaited<ReturnType<typeof pedirTotales>> | undefined>();
  let error = $state<string | undefined>();

  onMount(async () => {
    try {
      accesos = await pedirTotales();
    } catch (causa) {
      error = causa instanceof ApiError ? causa.message : 'No se pudo cargar el inventario.';
    }
  });
</script>

<section class="flex flex-col gap-3" aria-label="Inventario">
  <h2 class="m-0 text-lg font-bold text-ink">Inventario</h2>
  {#if error}
    <Alert tone="danger">{error}</Alert>
  {:else if accesos}
    <div class="grid grid-cols-3 gap-5">
      {#each accesos as acceso, i (acceso.entidad)}
        <div class="anim-entrada" style:--i={i + 3}>
        <a
          href={acceso.ruta}
          class="anim-elevar flex h-full items-center justify-between gap-3 rounded-lg border border-line bg-white p-4 text-ink no-underline"
        >
          <span class="flex min-w-0 items-center gap-3">
            <span
              class="flex size-10 shrink-0 items-center justify-center rounded-md bg-[#E3F2EA] text-[#408A71]"
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.8"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path d={acceso.icono} />
              </svg>
            </span>
            <span class="text-sm font-semibold">{acceso.nombre}</span>
          </span>
          <span class="text-[26px] font-bold text-[#285A48]">{acceso.total}</span>
        </a>
        </div>
      {/each}
    </div>
  {:else}
    <p class="sr-only" role="status">Cargando…</p>
    <div class="grid grid-cols-3 gap-5">
      {#each { length: 6 }, i (i)}
        <div class="flex items-center justify-between gap-3 rounded-lg border border-line bg-white p-4">
          <span class="flex items-center gap-3">
            <Esqueleto class="size-10" />
            <Esqueleto class="h-4 w-24" />
          </span>
          <Esqueleto class="h-[30px] w-11" />
        </div>
      {/each}
    </div>
  {/if}
</section>
