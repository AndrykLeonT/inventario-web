<script lang="ts">
  import { porcentaje, type Indicadores } from '@inventario/shared';
  import { onMount } from 'svelte';
  import { ApiError } from '#lib/api/client.ts';
  import GraficaBarras from '#lib/components/inventario/GraficaBarras.svelte';
  import IndicadoresSolicitudes from '#lib/components/solicitud/IndicadoresSolicitudes.svelte';
  import Alert from '#lib/components/ui/Alert.svelte';
  import Esqueleto from '#lib/components/ui/Esqueleto.svelte';
  import { pedirIndicadores } from '#lib/indicadores.ts';
  import type { PageData } from './$types';

  // «Panel de indicadores» (HU-37, HU-41; design 7.1, D-154, D-155). The solicitudes are only of the administrador.
  let { data }: { data: PageData } = $props();
  let datos = $state.raw<Indicadores | undefined>();
  let error = $state<string | undefined>();

  onMount(async () => {
    try {
      datos = await pedirIndicadores();
    } catch (causa) {
      error = causa instanceof ApiError ? causa.message : 'No se pudieron cargar los indicadores.';
    }
  });

  const tarjetas = $derived(
    datos
      ? [
          {
            nombre: 'Total de aplicaciones',
            valor: datos.totalAplicaciones,
            nota: 'Registros activos e inactivos',
            ruta: '/inventario/aplicaciones',
          },
          {
            nombre: 'En contenedores',
            valor: datos.enContenedores,
            nota: `${porcentaje(datos.enContenedores, datos.totalAplicaciones)} % del total`,
          },
          {
            nombre: 'Registros incompletos',
            valor: datos.incompletas,
            nota: 'Tienen campos pendientes',
            ruta: '/inventario/aplicaciones?pendientes=1',
          },
        ]
      : [],
  );
</script>

<svelte:head>
  <title>Panel de indicadores · Inventario de servicios y solicitudes</title>
</svelte:head>

<div class="mx-auto box-border flex w-full max-w-[1600px] flex-col gap-4 p-8">
  <div>
    <h1 class="m-0 text-[26px] font-bold tracking-[-0.01em] text-ink">Panel de indicadores</h1>
    <p class="mt-1 mb-0 text-[13px] text-muted">
      Los números se calculan automáticamente a partir del inventario; no se capturan a mano.
    </p>
  </div>
  {#if error}
    <Alert tone="danger">{error}</Alert>
  {:else if !datos}
    <p class="sr-only" role="status">Cargando…</p>
    <div class="grid grid-cols-3 gap-4">
      {#each { length: 3 }, i (i)}
        <div class="flex flex-col gap-2 rounded-lg border border-[#CFE3D9] bg-white p-5">
          <Esqueleto class="h-4 w-32" />
          <Esqueleto class="h-[30px] w-11" />
          <Esqueleto class="h-3 w-40" />
        </div>
      {/each}
    </div>
    <div class="grid grid-cols-2 gap-4">
      <Esqueleto class="h-56" />
      <Esqueleto class="h-56" />
    </div>
  {:else}
    <div class="grid grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-4">
      {#each tarjetas as tarjeta, i (tarjeta.nombre)}
        <div class="anim-entrada" style:--i={i}>
          <svelte:element
            this={tarjeta.ruta ? 'a' : 'div'}
            href={tarjeta.ruta}
            class={[
                'flex h-full flex-col gap-1.5 rounded-lg border border-[#CFE3D9] bg-[#E3F2EA] p-5 text-[#285A48] no-underline',
                tarjeta.ruta && 'anim-elevar',
              ]}
          >
            <span class="text-[13px] font-medium">{tarjeta.nombre}</span>
            <span class="text-4xl leading-tight font-bold tracking-[-0.02em]">{tarjeta.valor}</span>
            <span class="text-xs text-muted">{tarjeta.nota}</span>
          </svelte:element>
        </div>
      {/each}
    </div>
    <div class="grid grid-cols-[repeat(auto-fit,minmax(420px,1fr))] gap-4">
      <GraficaBarras
        titulo="Aplicaciones por tipo de despliegue"
        barras={datos.porDespliegue}
        total={datos.totalAplicaciones}
        orden={3}
      />
      <GraficaBarras
        titulo="Aplicaciones por criticidad"
        barras={datos.porCriticidad}
        total={datos.totalAplicaciones}
        orden={4}
      />
    </div>
  {/if}
  {#if data.usuario.rol === 'administrador'}
    <IndicadoresSolicitudes />
  {/if}
</div>
