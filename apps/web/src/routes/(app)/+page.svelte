<script lang="ts">
  import { onMount } from 'svelte';
  import { ApiError } from '#lib/api/client.ts';
  import AccesosInventario from '#lib/components/inicio/AccesosInventario.svelte';
  import PorVencerInicio from '#lib/components/inicio/PorVencerInicio.svelte';
  import SolicitudesInicio from '#lib/components/inicio/SolicitudesInicio.svelte';
  import { pedirSolicitudesDeInicio, type SolicitudesDeInicio } from '#lib/inicio.ts';
  import type { PageData } from './$types';

  // The Inicio of the department (HU-51, HU-43; design 1.1 DBA and 1.2 Administrador). The programador has none.
  let { data }: { data: PageData } = $props();

  const esAdministrador = $derived(data.usuario.rol === 'administrador');
  let solicitudes = $state.raw<SolicitudesDeInicio | undefined>();
  let error = $state<string | undefined>();

  onMount(async () => {
    try {
      solicitudes = await pedirSolicitudesDeInicio(esAdministrador);
    } catch (causa) {
      error = causa instanceof ApiError ? causa.message : 'No se pudieron cargar las solicitudes.';
    }
  });

  // The variant of the design with nothing to assign says what the screen is
  const sinPendientes = $derived(solicitudes?.sinAsignar?.length === 0);
</script>

<svelte:head>
  <title>Inicio · Inventario de servicios y solicitudes</title>
</svelte:head>

<div class="mx-auto box-border flex w-full max-w-[1600px] flex-col gap-7 p-8">
  <div>
    <h1 class="m-0 text-[26px] font-bold tracking-[-0.01em] text-ink">Inicio</h1>
    {#if sinPendientes}
      <p class="mt-0.5 mb-0 text-[13px] text-muted">
        Resumen de solicitudes de programadores y estado de infraestructura del departamento.
      </p>
    {/if}
  </div>
  <SolicitudesInicio {esAdministrador} datos={solicitudes} {error} />
  <AccesosInventario />
  <PorVencerInicio />
</div>
