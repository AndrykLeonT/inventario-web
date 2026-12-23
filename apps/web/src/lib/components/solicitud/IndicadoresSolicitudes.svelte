<script lang="ts">
  import {
    ETIQUETA_ESTADO_SOLICITUD,
    type EstadoConIndicador,
    type IndicadoresSolicitudes,
  } from '@inventario/shared';
  import { onMount } from 'svelte';
  import { ApiError } from '#lib/api/client.ts';
  import Alert from '#lib/components/ui/Alert.svelte';
  import Esqueleto from '#lib/components/ui/Esqueleto.svelte';
  import { pedirIndicadoresSolicitudes } from '#lib/indicadores.ts';

  // The card «Solicitudes» of the panel (HU-41, design 7.1): only the administrador sees it.
  let datos = $state.raw<IndicadoresSolicitudes | undefined>();
  let error = $state<string | undefined>();

  onMount(async () => {
    try {
      datos = await pedirIndicadoresSolicitudes();
    } catch (causa) {
      error = causa instanceof ApiError ? causa.message : 'No se pudieron cargar las solicitudes.';
    }
  });

  const etiqueta = (estado: EstadoConIndicador) =>
    estado === 'solicitado' ? 'Solicitado (sin asignar)' : ETIQUETA_ESTADO_SOLICITUD[estado];
  // The bar of each person is relative to the one with most
  const mayor = $derived(Math.max(1, ...(datos?.porEncargado.map((e) => e.total) ?? [])));

  const TABLA = 'overflow-hidden rounded-md border border-[#CFE3D9] bg-white';
  const FILA =
    'grid min-h-[38px] items-center gap-3 border-b border-[#CFE3D9] px-3.5 text-[13px] text-ink';
</script>

<section
  style:--i={5}
  class="{datos ? 'anim-entrada' : ''} flex flex-col gap-4 rounded-lg border border-[#CFE3D9] bg-[#E3F2EA] p-5"
  aria-label="Solicitudes"
>
  <div class="flex flex-wrap items-baseline justify-between gap-2">
    <h2 class="m-0 text-[15px] font-semibold text-ink">Solicitudes</h2>
    <span class="text-xs text-muted">Solo las ve el administrador</span>
  </div>
  {#if error}
    <Alert tone="danger">{error}</Alert>
  {:else if !datos}
    <p class="sr-only" role="status">Cargando…</p>
    <div class="grid grid-cols-2 gap-6">
      {#each { length: 2 }, columna (columna)}
        <div class="flex flex-col gap-1">
          {#each { length: 4 }, i (i)}
            <Esqueleto class="h-[38px]" />
          {/each}
        </div>
      {/each}
    </div>
  {:else}
    <div class="grid grid-cols-[repeat(auto-fit,minmax(520px,1fr))] items-start gap-6">
      <div>
        <h3 class="mt-0 mb-2.5 text-[13px] font-semibold text-[#285A48]">Por estado</h3>
        <div role="table" aria-label="Solicitudes por estado" class={TABLA}>
          {#each datos.porEstado as fila (fila.estado)}
            <div role="row" class={[FILA, 'grid-cols-[minmax(0,1fr)_60px]']}>
              <span role="cell">{etiqueta(fila.estado)}</span>
              <span role="cell" class="text-right font-semibold">{fila.total}</span>
            </div>
          {/each}
        </div>
      </div>
      <div>
        <h3 class="mt-0 mb-2.5 text-[13px] font-semibold text-[#285A48]">Carga por encargado</h3>
        <div role="table" aria-label="Carga por encargado" class={TABLA}>
          {#each datos.porEncargado as persona, i (persona.id)}
            <div role="row" class={[FILA, 'grid-cols-[150px_minmax(0,1fr)_110px]']}>
              <span role="cell">{persona.nombre}{persona.activo ? '' : ' (inactivo)'}</span>
              <span
                role="cell"
                aria-hidden="true"
                class="block h-2.5 overflow-hidden rounded-[3px] bg-[#F2F8F5]"
              >
                <span
                  class="anim-barra block h-full rounded-[3px] bg-[#408A71]"
                  style:--i={i}
                  style:width={`${(persona.total / mayor) * 100}%`}
                ></span>
              </span>
              <span role="cell" class="text-right font-semibold">
                {persona.total}
                {persona.total === 1 ? 'solicitud' : 'solicitudes'}
              </span>
            </div>
          {/each}
        </div>
        <p class="mt-2 mb-0 text-xs text-muted">
          Cuenta las solicitudes en Asignado, En curso y Pendiente.
        </p>
      </div>
    </div>
  {/if}
</section>
