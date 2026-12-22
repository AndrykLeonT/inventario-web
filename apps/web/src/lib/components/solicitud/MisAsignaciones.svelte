<script lang="ts">
  import {
    ETIQUETA_ESTADO_SOLICITUD,
    normalizarTexto,
    TAMANO_TODOS,
    type SolicitudAsignada,
    type SolicitudEstado,
    type TamanoPagina,
  } from '@inventario/shared';
  import { onMount } from 'svelte';
  import { ApiError } from '#lib/api/client.ts';
  import Exportar from '#lib/components/exportar/Exportar.svelte';
  import DataTable from '#lib/components/table/DataTable.svelte';
  import type { Columna } from '#lib/components/table/tipos.ts';
  import CajaBusqueda from '#lib/components/ui/CajaBusqueda.svelte';
  import Select from '#lib/components/ui/Select.svelte';
  import { pedirAsignadas } from '#lib/solicitud-atencion.ts';
  import EstadoSolicitud from './EstadoSolicitud.svelte';

  // My assignments (HU-28, D-143; design Gestion-Listado-Asignadas, -En-Curso and -Pendientes). The list comes whole,
  // because each person has few, and it is filtered and paged here.
  let { vista }: { vista: 'asignadas' | 'curso' } = $props();

  const ESTADOS: SolicitudEstado[] = ['asignado', 'en_curso', 'pendiente'];
  const titulo = $derived(vista === 'asignadas' ? 'Asignadas a mí' : 'En curso y pendientes');

  let todas = $state.raw<SolicitudAsignada[]>([]);
  let cargando = $state(true);
  let error = $state<string | undefined>();
  let estado = $state('');
  let buscar = $state('');
  let pestana = $state<'en_curso' | 'pendiente'>('en_curso');
  let pagina = $state(1);
  let tamano = $state<TamanoPagina>(12);

  async function cargar() {
    cargando = true;
    error = undefined;
    try {
      todas = await pedirAsignadas();
    } catch (causa) {
      error = causa instanceof ApiError ? causa.message : 'No se pudieron cargar las solicitudes.';
    } finally {
      cargando = false;
    }
  }
  onMount(() => void cargar());

  const coincide = (s: SolicitudAsignada) =>
    [s.folio, s.proyecto, s.programador].some((texto) =>
      normalizarTexto(texto).includes(normalizarTexto(buscar)),
    );
  const encontradas = $derived(todas.filter(coincide));
  const filas = $derived(
    vista === 'curso'
      ? encontradas.filter((s) => s.estado === pestana)
      : encontradas.filter((s) => !estado || s.estado === estado),
  );
  const visibles = $derived(
    tamano === TAMANO_TODOS ? filas : filas.slice((pagina - 1) * tamano, pagina * tamano),
  );
  const cuantas = (e: SolicitudEstado) => todas.filter((s) => s.estado === e).length;

  // What «Exportar» says and asks for (HU-36)
  const filtrosAplicados = $derived(
    [
      buscar && `Búsqueda: ${buscar}`,
      vista === 'asignadas' && estado && `Estado: ${ETIQUETA_ESTADO_SOLICITUD[estado as SolicitudEstado]}`,
      vista === 'curso' && `Estado: ${ETIQUETA_ESTADO_SOLICITUD[pestana]}`,
    ].filter((texto): texto is string => Boolean(texto)),
  );

  function rutaExportacion(formato: string): string {
    const parametros = new URLSearchParams({
      formato,
      vista: vista === 'asignadas' ? 'asignadas' : pestana,
    });
    if (buscar) parametros.set('buscar', buscar);
    if (vista === 'asignadas' && estado) parametros.set('estado', estado);
    return `/solicitudes/asignadas/exportacion?${parametros.toString()}`;
  }

  const dia = (fecha: string | null) => fecha?.split('-').reverse().join('/') ?? '—';

  const columnas = $derived<Columna<SolicitudAsignada>[]>([
    { clave: 'folio', titulo: 'Folio', ancho: '9rem', enlace: (f) => `/solicitudes/${f.id}` },
    { clave: 'proyecto', titulo: 'Proyecto' },
    { clave: 'programador', titulo: 'Programador' },
    ...(vista === 'asignadas'
      ? [
          { clave: 'numOficio', titulo: 'Número de oficio', ancho: '10rem' },
          {
            clave: 'fechaAsignacion',
            titulo: 'Fecha de asignación',
            ancho: '10rem',
            valor: (f: SolicitudAsignada) => dia(f.fechaAsignacion),
          },
        ]
      : [
          {
            clave: 'fechaInicio',
            titulo: 'Fecha de inicio',
            ancho: '9rem',
            valor: (f: SolicitudAsignada) => dia(f.fechaInicio),
          },
        ]),
    { clave: 'estado', titulo: 'Estado', ancho: '8rem', celda: marca },
    ...(vista === 'curso' && pestana === 'pendiente' ? [{ clave: 'motivo', titulo: 'Motivo' }] : []),
  ]);
</script>

{#snippet marca(fila: SolicitudAsignada)}
  <EstadoSolicitud estado={fila.estado} />
{/snippet}

<div class="box-border flex h-full min-h-0 flex-col gap-4 p-8">
  <h1 class="m-0 text-[26px] font-bold tracking-[-0.01em] text-ink">{titulo}</h1>

  {#if vista === 'asignadas'}
    <div class="flex flex-wrap items-center gap-2">
      <CajaBusqueda
        etiqueta="Buscar por folio, proyecto o programador"
        bind:value={buscar}
        oninput={() => (pagina = 1)}
      />
      <Select density="sm" aria-label="Estado" bind:value={estado} onchange={() => (pagina = 1)}>
        <option value="">Estado: todos</option>
        {#each ESTADOS as e (e)}
          <option value={e}>{ETIQUETA_ESTADO_SOLICITUD[e]}</option>
        {/each}
      </Select>
      <div class="ml-auto">
        <Exportar total={filas.length} filtros={filtrosAplicados} ruta={rutaExportacion} />
      </div>
    </div>
  {:else}
    <div class="flex gap-6 border-b border-line" role="tablist">
      {#each [['en_curso', 'En curso'], ['pendiente', 'Pendientes']] as const as [clave, texto] (clave)}
        <button
          type="button"
          role="tab"
          aria-selected={pestana === clave}
          class="cursor-pointer border-0 border-b-2 bg-transparent px-0 py-2 font-[inherit] text-[13px] {pestana === clave
            ? 'border-primary font-semibold text-primary'
            : 'border-transparent text-muted'}"
          onclick={() => {
            pestana = clave;
            pagina = 1;
          }}
        >
          {texto} ({cuantas(clave)})
        </button>
      {/each}
    </div>
    <div class="flex flex-wrap items-center gap-2">
    <CajaBusqueda
        etiqueta="Buscar por folio, proyecto o programador"
        bind:value={buscar}
        oninput={() => (pagina = 1)}
      />
      <div class="ml-auto">
        <Exportar total={filas.length} filtros={filtrosAplicados} ruta={rutaExportacion} />
      </div>
    </div>
  {/if}

  <div class="flex min-h-72 min-w-0 flex-1 flex-col">
    <DataTable
      etiqueta={titulo}
      {columnas}
      filas={visibles}
      total={filas.length}
      {pagina}
      {tamano}
      {cargando}
      {error}
      onpagina={(p) => (pagina = p)}
      ontamano={(t) => {
        tamano = t;
        pagina = 1;
      }}
      onreintentar={() => void cargar()}
    >
      {#snippet vacio()}
        <div class="px-6 py-18 text-center">
          <h2 class="m-0 text-base font-semibold text-ink">
            {vista === 'asignadas'
              ? 'No tienes solicitudes asignadas'
              : pestana === 'en_curso'
                ? 'No tienes solicitudes en curso'
                : 'No tienes solicitudes pendientes'}
          </h2>
        </div>
      {/snippet}
    </DataTable>
  </div>
</div>
