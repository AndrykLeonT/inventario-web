<script lang="ts">
  import {
    accionDeAsignacion,
    ESTADOS_CERRADOS,
    ETIQUETA_ESTADO_SOLICITUD,
    SOLICITUD_ESTADOS,
    TAMANOS_PAGINA,
    type BandejaConsulta,
    type BandejaFila,
    type BandejaOpciones,
    type BandejaRespuesta,
  } from '@inventario/shared';
  import { onDestroy, onMount, untrack } from 'svelte';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { ApiError } from '#lib/api/client.ts';
  import Exportar from '#lib/components/exportar/Exportar.svelte';
  import CajaBusqueda from '#lib/components/ui/CajaBusqueda.svelte';
  import DataTable from '#lib/components/table/DataTable.svelte';
  import type { Columna } from '#lib/components/table/tipos.ts';
  import Button from '#lib/components/ui/Button.svelte';
  import Input from '#lib/components/ui/Input.svelte';
  import Select from '#lib/components/ui/Select.svelte';
  import {
    bandejaAParametros,
    bandejaDesdeParametros,
    pedirBandeja,
    pedirOpcionesBandeja,
  } from '#lib/solicitud-bandeja.ts';
  import DialogoAsignar from './DialogoAsignar.svelte';
  import { esperar, prefiereMenosMovimiento } from '#lib/animaciones.ts';
  import EstadoSolicitud from './EstadoSolicitud.svelte';

  // The tray of the administrador (HU-26, D-141; design Gestion-Listado and Gestion-Listado-Sin-Asignar). Assigning and
  // reassigning (HU-27) are in the column of actions; the folio opens the detail (HU-54).
  // With `archivo` it is the one of the closed ones (HU-33): of who attends them, or all for the administrador
  let {
    sinAsignar = false,
    archivo = false,
    conEncargado = true,
  }: { sinAsignar?: boolean; archivo?: boolean; conEncargado?: boolean } = $props();
  const cual = $derived(archivo ? ('archivo' as const) : ('bandeja' as const));
  const estados = $derived(archivo ? ESTADOS_CERRADOS : SOLICITUD_ESTADOS);

  const ESPERA_MS = 200;
  const titulo = $derived(
    archivo ? 'Archivo' : sinAsignar ? 'Solicitudes sin asignar' : 'Todas las solicitudes',
  );
  const enDireccion = $derived(bandejaDesdeParametros(page.url.searchParams));
  /** «Sin asignar» is the ones in Solicitado, whatever the address says. */
  const consulta = $derived<BandejaConsulta>(
    sinAsignar ? { ...enDireccion, estado: 'solicitado' } : enDireccion,
  );
  const hayFiltros = $derived(
    Boolean(
      (!sinAsignar && enDireccion.estado) ||
        enDireccion.buscar ||
        enDireccion.encargado ||
        enDireccion.programador ||
        enDireccion.proyecto ||
        enDireccion.desde ||
        enDireccion.hasta,
    ),
  );

  let respuesta = $state.raw<BandejaRespuesta | undefined>();
  let opciones = $state.raw<BandejaOpciones>({ encargados: [], programadores: [] });
  let cargando = $state(true);
  let actualizando = $state(false);
  let error = $state<string | undefined>();
  let porAsignar = $state.raw<BandejaFila | undefined>();
  // svelte-ignore state_referenced_locally
  let proyecto = $state(enDireccion.proyecto ?? '');
  let buscar = $state(untrack(() => enDireccion.buscar ?? ''));
  let espera: ReturnType<typeof setTimeout> | undefined;
  let esperaBusqueda: ReturnType<typeof setTimeout> | undefined;
  let pedido = 0;

  async function cargar(pedida: BandejaConsulta) {
    const mio = ++pedido;
    if (respuesta) actualizando = true;
    else cargando = true;
    error = undefined;
    try {
      const nueva = await pedirBandeja(pedida, cual);
      if (mio === pedido) respuesta = nueva;
    } catch (causa) {
      if (mio !== pedido) return;
      error = causa instanceof ApiError ? causa.message : 'No se pudieron cargar las solicitudes.';
    } finally {
      if (mio === pedido) cargando = actualizando = false;
    }
  }

  $effect(() => {
    const pedida = consulta;
    untrack(() => void cargar(pedida));
  });

  // The box follows the address when it changes by itself ("atrás")
  $effect(() => {
    const texto = enDireccion.proyecto ?? '';
    untrack(() => {
      if (espera === undefined && texto !== proyecto.trim()) proyecto = texto;
    });
  });

  $effect(() => {
    const texto = enDireccion.buscar ?? '';
    untrack(() => {
      if (esperaBusqueda === undefined && texto !== buscar.trim()) buscar = texto;
    });
  });

  function alBuscar(event: Event) {
    buscar = (event.currentTarget as HTMLInputElement).value;
    clearTimeout(esperaBusqueda);
    esperaBusqueda = setTimeout(() => {
      esperaBusqueda = undefined;
      ir({ buscar: buscar.trim() || undefined }, true);
    }, ESPERA_MS);
  }

  async function cargarOpciones() {
    try {
      opciones = await pedirOpcionesBandeja(cual);
    } catch {
      // Without its options the two dropdowns are empty; the list and the other filters keep working
    }
  }
  onMount(() => void cargarOpciones());

  /** The row that leaves «Sin asignar» after assigning it (HT-30, N4). */
  let saliendo = $state<number>();

  async function alAsignar(recargar: boolean) {
    const asignada = porAsignar;
    porAsignar = undefined;
    if (!recargar) return;
    if (sinAsignar && asignada && !prefiereMenosMovimiento()) {
      saliendo = asignada.id;
      await esperar(320);
    }
    void cargarOpciones();
    await cargar(consulta);
    saliendo = undefined;
  }
  onDestroy(() => {
    clearTimeout(espera);
    clearTimeout(esperaBusqueda);
  });

  /** Changes the address; any change of filter goes back to the first page. */
  function ir(cambios: Record<string, string | number | undefined>, reemplazar = false) {
    const siguiente = { ...enDireccion, pagina: undefined, ...cambios } as BandejaConsulta;
    const texto = bandejaAParametros(siguiente).toString();
    void goto(`${page.url.pathname}${texto ? `?${texto}` : ''}`, {
      reset: false,
      replace: reemplazar,
    });
  }

  function alEscribirProyecto(event: Event) {
    proyecto = (event.currentTarget as HTMLInputElement).value;
    clearTimeout(espera);
    espera = setTimeout(() => {
      espera = undefined;
      ir({ proyecto: proyecto.trim() || undefined }, true);
    }, ESPERA_MS);
  }

  function quitar() {
    clearTimeout(espera);
    espera = undefined;
    proyecto = '';
    clearTimeout(esperaBusqueda);
    esperaBusqueda = undefined;
    buscar = '';
    ir({
      buscar: undefined,
      estado: undefined,
      encargado: undefined,
      programador: undefined,
      proyecto: undefined,
      desde: undefined,
      hasta: undefined,
    });
  }

  const dia = (fecha: string) => fecha.split('-').reverse().join('/');

  // What «Exportar» says and asks for (HU-36): the filters of the screen, without the page
  const nombreDe = (lista: { id: number; nombre: string }[], id: number) =>
    lista.find((o) => o.id === id)?.nombre ?? String(id);
  const filtrosAplicados = $derived(
    [
      consulta.buscar && `Búsqueda: ${consulta.buscar}`,
      consulta.estado && `Estado: ${ETIQUETA_ESTADO_SOLICITUD[consulta.estado]}`,
      consulta.encargado && `Encargado: ${nombreDe(opciones.encargados, consulta.encargado)}`,
      consulta.programador && `Programador: ${nombreDe(opciones.programadores, consulta.programador)}`,
      consulta.proyecto && `Proyecto: ${consulta.proyecto}`,
      consulta.desde && `Desde: ${dia(consulta.desde)}`,
      consulta.hasta && `Hasta: ${dia(consulta.hasta)}`,
    ].filter((texto): texto is string => Boolean(texto)),
  );

  function rutaExportacion(formato: string): string {
    const parametros = bandejaAParametros(consulta);
    parametros.delete('pagina');
    parametros.delete('tamano');
    parametros.set('formato', formato);
    if (sinAsignar) parametros.set('lista', 'sin-asignar');
    return `/solicitudes/${cual}/exportacion?${parametros.toString()}`;
  }
</script>

{#snippet marca(fila: BandejaFila)}
  <EstadoSolicitud estado={fila.estado} />
{/snippet}

{#snippet acciones(fila: BandejaFila)}
  {@const accion = accionDeAsignacion(fila.estado)}
  {#if accion}
    {@const texto = accion === 'asignar' ? 'Asignar' : 'Reasignar'}
    <Button
      size="sm"
      variant={accion === 'asignar' ? 'primary' : 'secondary'}
      aria-label="{texto} {fila.folio}"
      onclick={() => (porAsignar = fila)}
    >
      {texto}
    </Button>
  {/if}
{/snippet}

<div class="box-border flex h-full min-h-0 flex-col gap-4 p-8">
  <h1 class="m-0 text-[26px] font-bold tracking-[-0.01em] text-ink">{titulo}</h1>

  <div class="flex flex-wrap items-center gap-2" role="search" aria-label="Filtros">
    <CajaBusqueda etiqueta="Buscar por folio, proyecto o programador" value={buscar} maxlength={150} oninput={alBuscar} />
    {#if !sinAsignar}
      <Select
        density="sm"
        aria-label="Estado"
        value={enDireccion.estado ?? ''}
        onchange={(e) => ir({ estado: e.currentTarget.value || undefined })}
      >
        <option value="">Estado: todos</option>
        {#each estados as estado (estado)}
          <option value={estado}>{ETIQUETA_ESTADO_SOLICITUD[estado]}</option>
        {/each}
      </Select>
      {#if conEncargado}
      <Select
        density="sm"
        aria-label="Encargado"
        value={String(enDireccion.encargado ?? '')}
        onchange={(e) => ir({ encargado: e.currentTarget.value || undefined })}
      >
        <option value="">Encargado: todos</option>
        {#each opciones.encargados as opcion (opcion.id)}
          <option value={String(opcion.id)}>{opcion.nombre}</option>
        {/each}
      </Select>
      {/if}
    {/if}
    <Select
      density="sm"
      aria-label="Programador"
      value={String(enDireccion.programador ?? '')}
      onchange={(e) => ir({ programador: e.currentTarget.value || undefined })}
    >
      <option value="">Programador: todos</option>
      {#each opciones.programadores as opcion (opcion.id)}
        <option value={String(opcion.id)}>{opcion.nombre}</option>
      {/each}
    </Select>
    <Input
      class="h-8 w-52"
      aria-label="Proyecto"
      placeholder="Proyecto"
      value={proyecto}
      maxlength={150}
      oninput={alEscribirProyecto}
    />
    <label class="flex items-center gap-1.5 text-xs text-muted">
      {archivo ? 'Cerrada desde' : 'Desde'}
      <Input
        type="date"
        class="h-8 w-40"
        value={enDireccion.desde ?? ''}
        onchange={(e) => ir({ desde: e.currentTarget.value || undefined })}
      />
    </label>
    <label class="flex items-center gap-1.5 text-xs text-muted">
      Hasta
      <Input
        type="date"
        class="h-8 w-40"
        value={enDireccion.hasta ?? ''}
        onchange={(e) => ir({ hasta: e.currentTarget.value || undefined })}
      />
    </label>
    {#if hayFiltros}
      <button
        type="button"
        class="cursor-pointer border-0 bg-transparent p-0 font-[inherit] text-xs font-medium text-primary hover:underline"
        onclick={quitar}
      >
        Quitar filtros
      </button>
    {/if}
    <div>
      <Exportar total={respuesta?.total ?? 0} filtros={filtrosAplicados} ruta={rutaExportacion} />
    </div>
  </div>

  <div class="flex min-h-72 min-w-0 flex-1 flex-col">
    <DataTable
      etiqueta={titulo}
      columnas={[
        { clave: 'folio', titulo: 'Folio', ancho: '9rem', enlace: (f: BandejaFila) => `/solicitudes/${f.id}` },
        { clave: 'proyecto', titulo: 'Proyecto' },
        { clave: 'programador', titulo: 'Programador' },
        { clave: 'numOficio', titulo: 'Número de oficio', ancho: '10rem' },
        { clave: 'fecha', titulo: 'Fecha', ancho: '7rem', valor: (f: BandejaFila) => dia(f.fecha) },
        { clave: 'estado', titulo: 'Estado', ancho: '8rem', celda: marca },
        { clave: 'encargado', titulo: 'Encargado', valor: (f: BandejaFila) => f.encargado ?? 'Sin asignar' },
        ...(archivo
          ? [{ clave: 'cerradaEl', titulo: 'Cierre', ancho: '7rem', valor: (f: BandejaFila) => (f.cerradaEl ? dia(f.cerradaEl) : '') }]
          : [{ clave: 'acciones', titulo: 'Acciones', ancho: '7rem', celda: acciones }]),
      ] satisfies Columna<BandejaFila>[]}
      filas={respuesta?.filas ?? []}
      total={respuesta?.total ?? 0}
      pagina={respuesta?.pagina ?? 1}
      tamano={respuesta?.tamano ?? consulta.tamano ?? TAMANOS_PAGINA[0]}
      {cargando}
      {actualizando}
      {error}
      truncado={respuesta?.truncado ?? false}
      resaltada={(fila) => fila.estado === 'solicitado'}
      colapsable={sinAsignar}
      {saliendo}
      onpagina={(pagina) => ir({ pagina })}
      ontamano={(tamano) => ir({ tamano })}
      onreintentar={() => void cargar(consulta)}
    >
      {#snippet vacio()}
        <div class="flex flex-col items-center gap-3 px-6 py-18 text-center">
          <h2 class="m-0 text-base font-semibold text-ink">
            {hayFiltros
              ? 'No encontramos solicitudes con esos filtros'
              : archivo
                ? 'Todavía no hay solicitudes cerradas'
                : sinAsignar
                ? 'No hay solicitudes por asignar'
                : 'Todavía no hay solicitudes'}
          </h2>
          {#if hayFiltros}
            <Button variant="secondary" onclick={quitar}>Quitar filtros</Button>
          {/if}
        </div>
      {/snippet}
    </DataTable>
  </div>
</div>

{#if porAsignar}
  <DialogoAsignar solicitud={porAsignar} onSettle={alAsignar} />
{/if}
