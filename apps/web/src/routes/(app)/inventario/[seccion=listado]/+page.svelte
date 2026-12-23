<script lang="ts">
  import type {
    Disponibilidad,
    EstadoRegistro,
    ListadoConsulta,
    ListadoFila,
    TamanoPagina,
  } from '@inventario/shared';
  import { onDestroy, untrack } from 'svelte';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { ApiError } from '#lib/api/client.ts';
  import Exportar from '#lib/components/exportar/Exportar.svelte';
  import BarraFiltros from '#lib/components/table/BarraFiltros.svelte';
  import DataTable from '#lib/components/table/DataTable.svelte';
  import type { ControlFiltro, OpcionFiltro } from '#lib/components/table/tipos.ts';
  import Button from '#lib/components/ui/Button.svelte';
  import Icon from '#lib/components/ui/Icon.svelte';
  import { flujoRestaurar } from '#lib/eliminacion.ts';
  import { SECCIONES_LISTADO, filaAtenuada } from '#lib/listado-columnas.ts';
  import { pedirOpciones } from '#lib/listado-opciones.ts';
  import {
    consultaAParametros,
    consultaDesdeParametros,
    pedirListado,
    siguienteOrden,
    type ListadoRespuesta,
  } from '#lib/listado.ts';

  // The listings of the inventory (HU-16.2, D-64): Redes, VLANs, IP, Hosts físicos and Servidores virtuales share this
  // screen and the table. What the person asks (the text, the page, the size, the order) lives in the address, so it is
  // what is asked of the API; typing in the search box narrows the list as the person writes: what no longer matches
  // goes away and what does stays. The bar of filters (HU-16.3) does the same with the dropdowns and the box of the
  // eliminated: all of it is in the address, and any change goes back to the first page.
  const BUSQUEDA_EN_VIVO_MS = 200;

  const seccion = $derived(SECCIONES_LISTADO[page.params['seccion'] ?? '']!);
  const consulta = $derived(consultaDesdeParametros(seccion.entidad, page.url.searchParams));

  // What is in the box starts as the address says; the address takes it back when it changes by itself ("atrás").
  // svelte-ignore state_referenced_locally
  let texto = $state(consulta.buscar ?? '');
  let respuesta = $state<ListadoRespuesta | undefined>();
  let cargando = $state(true);
  let actualizando = $state(false);
  let errorDeCarga = $state<string | undefined>();
  /** Only the answer to the last request is used: a slow one must not overwrite a newer one. */
  let pedido = 0;
  let cargada: string | undefined;
  let espera: ReturnType<typeof setTimeout> | undefined;
  /** The options of the dropdowns that come from the API, by filter; the listing works while they arrive. */
  let opciones = $state<Record<string, OpcionFiltro[]>>({});
  let opcionesDe: string | undefined;

  async function cargar(entidad: string, pedida: ListadoConsulta) {
    const mio = ++pedido;
    if (cargada !== entidad) {
      respuesta = undefined;
      cargada = entidad;
    }
    if (respuesta === undefined) cargando = true;
    else actualizando = true;
    errorDeCarga = undefined;
    try {
      const nueva = await pedirListado(seccion.entidad, pedida);
      if (mio !== pedido) return;
      respuesta = nueva;
    } catch (failure) {
      if (mio !== pedido) return;
      errorDeCarga = failure instanceof ApiError ? failure.message : 'No se pudo cargar el listado.';
    } finally {
      if (mio === pedido) cargando = actualizando = false;
    }
  }

  $effect(() => {
    const entidad = seccion.entidad;
    const pedida = consulta;
    untrack(() => void cargar(entidad, pedida));
  });

  async function cargarOpciones(entidad: string) {
    if (opcionesDe === entidad) return;
    opcionesDe = entidad;
    opciones = {};
    const propias = seccion.filtros;
    await Promise.all(
      propias.map(async (filtro) => {
        if (filtro.origen.tipo === 'fija') return;
        try {
          const cargadas = await pedirOpciones(filtro.origen);
          if (opcionesDe === entidad) opciones = { ...opciones, [filtro.clave]: cargadas };
        } catch {
          // Without its options the dropdown is empty; the listing and the other filters keep working.
          if (opcionesDe === entidad) opciones = { ...opciones, [filtro.clave]: [] };
        }
      }),
    );
  }

  $effect(() => {
    const entidad = seccion.entidad;
    untrack(() => void cargarOpciones(entidad));
  });

  $effect(() => {
    const enLaDireccion = consulta.buscar ?? '';
    untrack(() => {
      if (espera === undefined && enLaDireccion !== texto.trim()) texto = enLaDireccion;
    });
  });

  onDestroy(() => clearTimeout(espera));

  /** Goes to the same listing with other parameters; what is not given stays as it is. */
  function ir(cambios: Partial<ListadoConsulta>, reemplazar = false) {
    const siguiente: ListadoConsulta = { ...consulta, ...cambios };
    // The ones that are cleared are taken out of the object (there is no "undefined" in the query)
    for (const clave of Object.keys(cambios) as (keyof ListadoConsulta)[]) {
      if (cambios[clave] === undefined) delete siguiente[clave];
    }
    const texto = consultaAParametros(siguiente).toString();
    void goto(`${page.url.pathname}${texto ? `?${texto}` : ''}`, { reset: false, replace: reemplazar });
  }

  function alEscribir() {
    clearTimeout(espera);
    espera = setTimeout(() => {
      espera = undefined;
      const buscar = texto.trim();
      ir({ buscar: buscar === '' ? undefined : buscar, pagina: 1 }, true);
    }, BUSQUEDA_EN_VIVO_MS);
  }

  function alOrdenar(clave: string) {
    const { orden, dir } = siguienteOrden(consulta, clave);
    ir({ orden, dir, pagina: 1 });
  }

  const alCambiarTamano = (tamano: TamanoPagina) => ir({ tamano, pagina: 1 });

  function quitarBusqueda() {
    clearTimeout(espera);
    espera = undefined;
    texto = '';
    ir({ buscar: undefined, pagina: 1 }, true);
  }

  const hayBusqueda = $derived(consulta.buscar !== undefined);
  const hayFiltros = $derived(
    consulta.estado !== undefined ||
      consulta.disponibilidad !== undefined ||
      consulta.pendientes === true ||
      consulta.eliminados === 'incluir' ||
      consulta.filtros !== undefined,
  );

  const valorDe = (clave: string): string =>
    clave === 'estado'
      ? (consulta.estado ?? '')
      : clave === 'disponibilidad'
        ? (consulta.disponibilidad ?? '')
        : String(consulta.filtros?.[clave] ?? '');

  const controles = $derived<ControlFiltro[]>(
    seccion.filtros.map((filtro) => ({
      clave: filtro.clave,
      etiqueta: filtro.etiqueta,
      etiquetaTodas: filtro.etiquetaTodas ?? `${filtro.etiqueta}: todos`,
      opciones: filtro.origen.tipo === 'fija' ? filtro.origen.opciones : (opciones[filtro.clave] ?? []),
      valor: valorDe(filtro.clave),
      cargando: filtro.origen.tipo !== 'fija' && opciones[filtro.clave] === undefined,
    })),
  );

  function alCambiarFiltro(clave: string, valor: string) {
    if (clave === 'estado') {
      ir({ estado: valor === '' ? undefined : (valor as EstadoRegistro), pagina: 1 });
    } else if (clave === 'disponibilidad') {
      ir({ disponibilidad: valor === '' ? undefined : (valor as Disponibilidad), pagina: 1 });
    } else {
      const filtros = { ...consulta.filtros };
      if (valor === '') delete filtros[clave];
      else filtros[clave] = Number(valor);
      ir({ filtros: Object.keys(filtros).length > 0 ? filtros : undefined, pagina: 1 });
    }
  }

  const alMostrarEliminados = (mostrar: boolean) =>
    ir({ eliminados: mostrar ? 'incluir' : undefined, pagina: 1 });

  const alVerPendientes = (ver: boolean) => ir({ pendientes: ver ? true : undefined, pagina: 1 });

  /** Takes off every filter and the box of the eliminated; what was typed in the search stays. */
  const quitarFiltros = () =>
    ir({
      estado: undefined,
      disponibilidad: undefined,
      filtros: undefined,
      eliminados: undefined,
      pendientes: undefined,
      pagina: 1,
    });

  // What «Exportar» says and asks for (HU-35): the filters of the screen, without the page
  const filtrosAplicados = $derived([
    ...(consulta.buscar !== undefined ? [`Búsqueda: ${consulta.buscar}`] : []),
    ...controles
      .filter((control) => control.valor !== '')
      .map((control) => {
        const opcion = control.opciones.find((o) => o.valor === control.valor);
        return `${control.etiqueta}: ${opcion?.etiqueta ?? control.valor}`;
      }),
    ...(consulta.eliminados === 'incluir' ? ['Con eliminados'] : []),
    ...(consulta.pendientes ? ['Con campos pendientes'] : []),
  ]);

  function rutaExportacion(formato: string): string {
    const parametros = consultaAParametros(consulta);
    parametros.delete('pagina');
    parametros.delete('tamano');
    parametros.set('formato', formato);
    return `/listados/${seccion.entidad}/exportacion?${parametros.toString()}`;
  }

  let restaurando = $state(false);

  /** «Restaurar» of a row that is eliminated (HU-15): the same dialogs as in the detail. */
  async function restaurar(fila: ListadoFila) {
    if (restaurando) return;
    restaurando = true;
    const titulo = String(fila['direccion'] ?? fila['nombre']);
    if (await flujoRestaurar(seccion.entidad, fila.id, titulo)) {
      await cargar(seccion.entidad, consulta);
    }
    restaurando = false;
  }

  // The column of the actions only exists while the eliminated ones are shown
  const columnas = $derived(
    consulta.eliminados === 'incluir'
      ? [...seccion.columnas, { clave: 'acciones', titulo: 'Acciones', ancho: '8rem', celda: acciones }]
      : seccion.columnas,
  );

  /** What the empty list offers: back to the whole listing, search and filters. */
  function quitarTodo() {
    clearTimeout(espera);
    espera = undefined;
    texto = '';
    ir({
      buscar: undefined,
      estado: undefined,
      disponibilidad: undefined,
      filtros: undefined,
      eliminados: undefined,
      pendientes: undefined,
      pagina: 1,
    });
  }
</script>

{#snippet acciones(fila: ListadoFila)}
  {#if fila.eliminado}
    <Button variant="secondary" size="sm" disabled={restaurando} onclick={() => void restaurar(fila)}>
      Restaurar
    </Button>
  {/if}
{/snippet}

<svelte:head>
  <title>{seccion.titulo} · Inventario de servicios y solicitudes</title>
</svelte:head>

<div class="mx-auto box-border flex h-full max-w-400 flex-col gap-4 p-8">
  <div class="flex flex-wrap items-center justify-between gap-3">
    <h1 class="m-0 text-[26px] font-bold tracking-[-0.01em] text-ink">{seccion.titulo}</h1>
    {#if seccion.alta}
      <a
        href="{page.url.pathname}/nueva"
        class="inline-flex h-9 items-center rounded-md bg-primary px-4 text-[13px] font-medium text-white no-underline hover:bg-accent"
      >
        {seccion.alta.boton}
      </a>
    {/if}
  </div>

  <div class="flex flex-col gap-2">
    <div class="flex flex-wrap items-center gap-2">
      <div class="relative">
        <Icon name="buscar" size={14} class="pointer-events-none absolute top-2.5 left-2.5 text-muted" />
        <input
          type="search"
          aria-label="Buscar"
          placeholder={seccion.buscarPor}
          bind:value={texto}
          oninput={alEscribir}
          class="anim-campo box-border h-8 w-96 max-w-full rounded-md border border-line bg-white pr-3 pl-8 text-[13px] text-ink placeholder:text-muted"
        />
      </div>
      {#if hayBusqueda}
        <button
          type="button"
          class="cursor-pointer border-0 bg-transparent p-0 font-[inherit] text-xs font-medium text-primary hover:underline"
          onclick={quitarBusqueda}
        >
          Quitar búsqueda
        </button>
      {/if}
    </div>
    <BarraFiltros
      {controles}
      eliminados={consulta.eliminados === 'incluir'}
      pendientes={consulta.pendientes === true}
      onfiltro={alCambiarFiltro}
      oneliminados={alMostrarEliminados}
      onpendientes={alVerPendientes}
      onquitar={quitarFiltros}
    >
      <Exportar total={respuesta?.total ?? 0} filtros={filtrosAplicados} ruta={rutaExportacion} />
    </BarraFiltros>
  </div>

  <div class="flex min-h-72 min-w-0 flex-1 flex-col">
    <DataTable
      etiqueta={seccion.titulo}
      {columnas}
      filas={respuesta?.filas ?? []}
      total={respuesta?.total ?? 0}
      pagina={respuesta?.pagina ?? 1}
      tamano={respuesta?.tamano ?? consulta.tamano ?? 12}
      orden={consulta.orden}
      dir={consulta.dir}
      {cargando}
      {actualizando}
      error={errorDeCarga}
      truncado={respuesta?.truncado ?? false}
      atenuada={filaAtenuada}
      onpagina={(pagina) => ir({ pagina })}
      ontamano={alCambiarTamano}
      onorden={alOrdenar}
      onreintentar={() => void cargar(seccion.entidad, consulta)}
    >
      {#snippet vacio()}
        <div class="flex flex-col items-center justify-center gap-3 px-6 py-18 text-center">
          <span class="flex size-12 items-center justify-center rounded-full bg-sidebar text-primary">
            <Icon name="buscar" size={22} strokeWidth={2} />
          </span>
          <h2 class="m-0 text-base font-semibold">
            {hayFiltros
              ? `No encontramos ${seccion.plural} con esos filtros`
              : hayBusqueda
                ? `No encontramos ${seccion.plural} con esa búsqueda`
                : seccion.vacio}
          </h2>
          {#if hayFiltros || hayBusqueda}
            <button
              type="button"
              class="inline-flex h-9 cursor-pointer items-center rounded-md border border-line bg-white px-4 text-[13px] font-medium text-ink"
              onclick={quitarTodo}
            >
              {hayFiltros ? 'Quitar filtros' : 'Quitar búsqueda'}
            </button>
          {/if}
        </div>
      {/snippet}
    </DataTable>
  </div>
</div>
