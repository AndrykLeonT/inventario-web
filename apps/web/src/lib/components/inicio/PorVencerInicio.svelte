<script lang="ts">
  import {
    plazoDeVencimiento,
    type ColorVencimiento,
    type PorVencer,
  } from '@inventario/shared';
  import { onMount } from 'svelte';
  import { ApiError } from '#lib/api/client.ts';
  import Alert from '#lib/components/ui/Alert.svelte';
  import Esqueleto from '#lib/components/ui/Esqueleto.svelte';
  import { fechaCorta, pedirPorVencer } from '#lib/inicio.ts';
  import { cn } from '#lib/utils.ts';

  // «Servicios por vencer» (HU-43): the same list for the whole department, the expired and the nearest first.
  const COLORES: Record<ColorVencimiento, string> = {
    verde_pastel: 'bg-[#B0E4CC] border-[#86D5B4] text-[#173D30]',
    verde_claro: 'bg-[#DCEBE4] border-[#B8D8CD] text-[#285A48]',
    amarillo: 'bg-[#FBEFD3] border-[#F3D28E] text-[#7A5410]',
    rojo: 'bg-[#F8D9D6] border-[#E8A9A3] text-[#8A2B25]',
  };
  const LEYENDA: [ColorVencimiento, string][] = [
    ['verde_pastel', 'De 2 meses a 1 mes'],
    ['verde_claro', 'De 1 mes a 2 semanas'],
    ['amarillo', 'De 2 semanas a 3 días'],
    ['rojo', '3 días o menos, o ya vencido'],
  ];
  const TIPOS: Record<PorVencer['entidad'], [string, string]> = {
    proyecto: ['Proyecto', 'proyectos'],
    aplicacion: ['Aplicación', 'aplicaciones'],
    api: ['API', 'apis'],
    base_datos: ['Base de datos', 'bases-de-datos'],
    servidor_virtual: ['Servidor virtual', 'servidores-virtuales'],
    ip: ['IP', 'ip'],
    vlan: ['VLAN', 'vlans'],
  };

  let filas = $state.raw<PorVencer[] | undefined>();
  let error = $state<string | undefined>();

  onMount(async () => {
    try {
      filas = await pedirPorVencer();
    } catch (causa) {
      error = causa instanceof ApiError ? causa.message : 'No se pudo cargar lo que está por vencer.';
    }
  });
</script>

<section class="flex flex-col gap-3" aria-label="Servicios por vencer">
  <div class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
    <h2 class="m-0 text-lg font-bold text-ink">Servicios por vencer</h2>
    <ul
      aria-label="Leyenda de colores"
      class="m-0 flex list-none flex-wrap gap-x-4 gap-y-1.5 p-0 text-xs text-muted"
    >
      {#each LEYENDA as [color, texto] (color)}
        <li class="inline-flex items-center gap-1.5">
          <span aria-hidden="true" class={cn('box-border size-3 rounded-[3px] border', COLORES[color])}
          ></span>
          {texto}
        </li>
      {/each}
    </ul>
  </div>
  {#if error}
    <Alert tone="danger">{error}</Alert>
  {:else if !filas}
    <p class="sr-only" role="status">Cargando…</p>
    <div class="flex flex-col gap-2">
      {#each { length: 4 }, i (i)}
        <Esqueleto class="h-[62px]" />
      {/each}
    </div>
  {:else if filas.length === 0}
    <p class="m-0 text-[13px] text-muted">No hay nada por vencer en los próximos dos meses</p>
  {:else}
    <ul class="anim-entrada m-0 flex list-none flex-col gap-2 p-0" style:--i={9}>
      {#each filas as fila (`${fila.entidad}-${fila.id}`)}
        <li>
          <a
            href={`/inventario/${TIPOS[fila.entidad][1]}/${fila.id}`}
            data-color={fila.color}
            class={cn(
              'anim-elevar flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-md border px-4 py-3 no-underline',
              COLORES[fila.color],
            )}
          >
            <span class="flex min-w-0 flex-[1_1_240px] flex-col gap-0.5">
              <span class="flex flex-wrap items-center gap-x-2 gap-y-1.5">
                <span class="text-sm font-semibold">{fila.nombre}</span>
                {#if fila.solicitudCancelada}
                  <span
                    class="inline-flex h-5 items-center rounded border border-[#E8A9A3] bg-white px-2 text-[11px] font-semibold whitespace-nowrap text-[#8A2B25]"
                  >
                    Solicitud cancelada
                  </span>
                {/if}
              </span>
              <span class="text-xs">
                {[TIPOS[fila.entidad][0], fila.proyecto].filter(Boolean).join(' · ')}
              </span>
            </span>
            <span class="flex-[1_1_180px] text-xs">
              {fila.solicito ? `Solicitó: ${fila.solicito}` : ''}
            </span>
            <span class="flex flex-col items-end gap-0.5">
              <span class="text-[13px] font-bold">{plazoDeVencimiento(fila.fecha)}</span>
              <span class="text-xs">{fechaCorta(fila.fecha)}</span>
            </span>
          </a>
        </li>
      {/each}
    </ul>
  {/if}
</section>
