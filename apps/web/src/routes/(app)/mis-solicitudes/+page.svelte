<script lang="ts">
  import EsqueletoFilas from '#lib/components/ui/EsqueletoFilas.svelte';
  import { onMount } from 'svelte';
  import { ETIQUETA_ESTADO_SOLICITUD, type SolicitudResumen } from '@inventario/shared';
  import { ApiError } from '#lib/api/client.ts';
  import EstadoSolicitud from '#lib/components/solicitud/EstadoSolicitud.svelte';
  import Alert from '#lib/components/ui/Alert.svelte';
  import Button from '#lib/components/ui/Button.svelte';
  import CajaBusqueda from '#lib/components/ui/CajaBusqueda.svelte';
  import Select from '#lib/components/ui/Select.svelte';
  import { estadosDe, filtrar, pedirMisSolicitudes, VISTAS, type Vista } from '#lib/mis-solicitudes.ts';
  import { cn } from '#lib/utils.ts';

  // "Mis solicitudes" (design 3.1, HU-22, D-137). The folio opens the detail (HU-23).

  let filas = $state.raw<SolicitudResumen[] | undefined>();
  let error = $state<string | undefined>();
  let vista = $state<Vista>('vigentes');
  let estado = $state('');
  let buscar = $state('');

  const visibles = $derived(filtrar(filas ?? [], vista, estado, buscar));
  const dia = (fecha: string) => fecha.split('-').reverse().join('/');

  async function cargar() {
    error = undefined;
    try {
      filas = await pedirMisSolicitudes();
    } catch (causa) {
      error = causa instanceof ApiError ? causa.message : 'No se pudieron cargar tus solicitudes.';
    }
  }

  function ver(nueva: Vista) {
    vista = nueva;
    estado = '';
  }

  onMount(() => void cargar());
</script>

<svelte:head>
  <title>Mis solicitudes · Inventario de servicios y solicitudes</title>
</svelte:head>

<div class="mx-auto flex max-w-300 flex-col gap-6 p-8">
  <div class="flex flex-wrap items-center justify-between gap-3">
    <h1 class="m-0 text-[26px] font-bold tracking-[-0.01em] text-ink">Mis solicitudes</h1>
    <a
      href="/solicitudes/nueva"
      class="inline-flex h-9 items-center rounded-md bg-primary px-4 text-[13px] font-medium text-white hover:bg-accent"
    >
      Nueva solicitud
    </a>
  </div>

  {#if error}
    <Alert tone="danger">{error}</Alert>
    <div><Button variant="secondary" onclick={() => void cargar()}>Reintentar</Button></div>
  {:else if filas === undefined}
    <EsqueletoFilas />
  {:else if filas.length === 0}
    <div class="rounded-lg border border-line bg-white px-6 py-12 text-center">
      <p class="m-0 text-sm font-semibold text-ink">Aún no has enviado solicitudes</p>
      <p class="mt-2 mb-0 text-[13px] text-muted">
        Cuando envíes una, aquí verás su estado y quién la atiende.
      </p>
    </div>
  {:else}
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div class="flex gap-2" role="group" aria-label="Vista">
        {#each VISTAS as { id, etiqueta } (id)}
          <button
            type="button"
            aria-pressed={vista === id}
            class={cn(
              'h-8 cursor-pointer rounded-md border px-3.5 text-[13px] font-medium',
              vista === id ? 'border-primary bg-primary text-white' : 'border-line bg-white text-ink',
            )}
            onclick={() => ver(id)}
          >
            {etiqueta}
          </button>
        {/each}
      </div>
      <CajaBusqueda etiqueta="Buscar por folio o proyecto" bind:value={buscar} />
      <Select density="sm" aria-label="Filtrar por estado" bind:value={estado}>
        <option value="">Todos los estados</option>
        {#each estadosDe(vista) as valor (valor)}
          <option value={valor}>{ETIQUETA_ESTADO_SOLICITUD[valor]}</option>
        {/each}
      </Select>
    </div>

    <div class="overflow-x-auto rounded-lg border border-line bg-sidebar">
      <table aria-label="Mis solicitudes" class="w-full border-collapse text-[13px]">
        <thead class="bg-primary text-left text-white">
          <tr class="h-10">
            {#each ['Folio', 'Proyecto', 'Número de oficio', 'Fecha', 'Estado', 'Encargado'] as titulo (titulo)}
              <th scope="col" class="px-4 py-2 text-xs font-semibold">{titulo}</th>
            {/each}
            {#if vista === 'cerradas'}<th scope="col" class="px-4 py-2 text-xs font-semibold">Cerrada el</th>{/if}
          </tr>
        </thead>
        <tbody class="text-primary">
          {#each visibles as fila (fila.id)}
            <tr class="anim-fila h-11 border-b border-line last:border-0">
              <td class="px-4 py-2 font-semibold whitespace-nowrap">
                <a href="/solicitudes/{fila.id}" class="text-primary hover:underline">{fila.folio}</a>
              </td>
              <td class="px-4 py-2 break-words">{fila.proyecto ?? 'Proyecto no disponible'}</td>
              <td class="px-4 py-2 break-words">{fila.numOficio}</td>
              <td class="px-4 py-2 whitespace-nowrap">{dia(fila.fecha)}</td>
              <td class="px-4 py-2">
                <EstadoSolicitud estado={fila.estado} />
              </td>
              <td class="px-4 py-2">{fila.encargado ?? 'Sin asignar'}</td>
              {#if vista === 'cerradas'}
                <td class="px-4 py-2 whitespace-nowrap">{fila.cerradaEl ? dia(fila.cerradaEl) : '—'}</td>
              {/if}
            </tr>
          {:else}
            <tr>
              <td colspan="7" class="px-4 py-10 text-center text-muted">
                No hay solicitudes en esta vista.
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
    <p class="m-0 text-xs text-muted">{visibles.length} de {filas.length} solicitudes</p>
  {/if}
</div>
