<script lang="ts">
  import EsqueletoFilas from '#lib/components/ui/EsqueletoFilas.svelte';
  import {
    CATALOGO_ETIQUETA,
    CATALOGO_GRUPOS,
    CATALOGO_SE_USA_EN,
    CATALOGOS,
    esCatalogo,
    type Catalogo,
    type EstadoCatalogo,
  } from '@inventario/shared';
  import { onDestroy, untrack } from 'svelte';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { ApiError } from '#lib/api/client.ts';
  import Alert from '#lib/components/ui/Alert.svelte';
  import Icon from '#lib/components/ui/Icon.svelte';
  import Select from '#lib/components/ui/Select.svelte';
  import { activar, agregar, desactivar, eliminar, renombrar } from '#lib/catalogos-acciones.ts';
  import { listarResumen, listarValores, type CatalogoValor } from '#lib/catalogos.ts';

  // Catálogos (design 6.1 and 6.2, HU-05, HU-48, D-71, D-89, D-90): one screen with a side selector of the 13 lists. The
  // list that is open goes in the address (`?lista=sistema_operativo`), so it can be shared and "atrás" works; the areas
  // can be filtered by dependencia (`?lista=area&dependencia=3`, which is where "Ver áreas" leads). The search
  // and the filter are the API's (it ignores case, spaces and accents); the table is the plain one until HU-16 brings
  // the generic one. The rules (what is in use, what can be deleted) come from the API: this screen only shows them.
  const pedida = $derived(page.url.searchParams.get('lista'));
  const lista = $derived<Catalogo>(esCatalogo(pedida) ? pedida : CATALOGOS[0]);

  const pedidaDependencia = $derived(page.url.searchParams.get('dependencia'));
  /** The areas of one dependencia only (HU-48); nothing for the other lists. */
  const dependenciaId = $derived(
    lista === 'area' && pedidaDependencia !== null && /^[1-9]\d{0,9}$/.test(pedidaDependencia)
      ? Number(pedidaDependencia)
      : undefined,
  );

  let buscar = $state('');
  let estado = $state('');
  let valores = $state<CatalogoValor[]>([]);
  /** The dependencias of the filter of the areas. */
  let dependencias = $state<CatalogoValor[]>([]);
  let totales = $state<Partial<Record<Catalogo, number>>>({});
  let cargando = $state(true);
  let errorDeCarga = $state<string | undefined>();
  /** Only the answer to the last request is used: a slow one must not overwrite a newer one. */
  let pedido = 0;
  let espera: ReturnType<typeof setTimeout> | undefined;

  // The columns of each list (design 6.1 and 6.2). The dependencias show how many areas they have, the areas show theirs.
  const TABLAS: Record<'valor' | 'dependencia' | 'area', { titulos: string[]; columnas: string }> = {
    valor: {
      titulos: ['Valor', 'En uso', 'Estado', 'Acciones'],
      columnas: 'minmax(220px,3fr) 90px 120px minmax(260px,2.4fr)',
    },
    dependencia: {
      titulos: ['Dependencia', 'Áreas', 'En uso', 'Estado', 'Acciones'],
      columnas: 'minmax(200px,1.6fr) 80px 80px 120px minmax(300px,2fr)',
    },
    area: {
      titulos: ['Área', 'Dependencia', 'En uso', 'Estado', 'Acciones'],
      columnas: 'minmax(180px,1.5fr) minmax(160px,1.3fr) 80px 120px minmax(240px,1.8fr)',
    },
  };
  const tabla = $derived(TABLAS[lista === 'dependencia' || lista === 'area' ? lista : 'valor']);
  const COLUMNAS = $derived(tabla.columnas);
  const AYUDA: Partial<Record<Catalogo, string>> = {
    dependencia: 'Se sugieren al capturar solicitudes y proyectos. Cada dependencia agrupa sus áreas.',
    area: 'Cada área pertenece a una dependencia y se sugiere según la dependencia elegida.',
  };
  const BOTON: Partial<Record<Catalogo, string>> = {
    dependencia: 'Agregar dependencia',
    area: 'Agregar área',
  };
  const hayFiltros = $derived(buscar.trim() !== '' || estado !== '' || dependenciaId !== undefined);
  /** The dependencia of the filter, as the dialog "Agregar área" starts with it chosen. */
  const dependenciaFiltrada = $derived(dependencias.find((d) => d.id === dependenciaId));

  async function cargar() {
    const mio = ++pedido;
    const actual = lista;
    try {
      const nuevos = await listarValores(actual, {
        buscar,
        estado: estado as EstadoCatalogo | '',
        ...(dependenciaId === undefined ? {} : { dependenciaId }),
      });
      if (mio !== pedido) return;
      valores = nuevos;
      errorDeCarga = undefined;
    } catch (failure) {
      if (mio !== pedido) return;
      errorDeCarga = failure instanceof ApiError ? failure.message : 'No se pudo cargar la lista.';
    } finally {
      if (mio === pedido) cargando = false;
    }
  }

  async function cargarResumen() {
    try {
      const resumen = await listarResumen();
      totales = Object.fromEntries(resumen.map((r) => [r.catalogo, r.total]));
    } catch {
      // The numbers of the selector are a help: without them the screen still works.
    }
  }

  async function cargarDependencias() {
    try {
      dependencias = await listarValores('dependencia');
    } catch {
      // The filter is a help: without its options the list of areas still works.
    }
  }

  // Opening another list starts clean: its own search and filter, its own rows. Changing only the dependencia of the
  // areas keeps what was typed.
  let anterior: Catalogo | undefined;
  $effect(() => {
    const actual = lista;
    void dependenciaId;
    untrack(() => {
      if (actual !== anterior) {
        buscar = '';
        estado = '';
        anterior = actual;
      }
      cargando = true;
      void cargar();
      if (actual === 'area') void cargarDependencias();
    });
  });
  void cargarResumen();

  onDestroy(() => clearTimeout(espera));

  /** The search waits for the person to stop typing. */
  function alEscribir() {
    clearTimeout(espera);
    espera = setTimeout(() => void cargar(), 300);
  }

  function quitarFiltros() {
    buscar = estado = '';
    if (dependenciaId !== undefined) void irAAreas();
    else void cargar();
  }

  /** The areas of a dependencia, or all of them: it is in the address, so "Ver áreas" and the filter are the same. */
  const irAAreas = (dependencia?: number) =>
    goto(`/administracion/catalogos?lista=area${dependencia === undefined ? '' : `&dependencia=${dependencia}`}`, { reset: false });

  async function recargar() {
    await Promise.all([cargar(), cargarResumen()]);
  }

  async function hacer(accion: () => Promise<boolean>) {
    if (await accion()) await recargar();
  }

  const enlace =
    'cursor-pointer border-0 bg-transparent p-0 font-[inherit] text-[13px] font-medium text-primary hover:underline';
</script>

<svelte:head>
  <title>Catálogos · Inventario de servicios y solicitudes</title>
</svelte:head>

<div class="mx-auto box-border flex max-w-400 items-start gap-6 p-8">
  <nav aria-label="Catálogos" class="flex w-60 shrink-0 flex-col gap-4">
    {#each CATALOGO_GRUPOS as grupo (grupo.id)}
      <div>
        <p class="m-0 mb-1.5 px-2 text-xs font-semibold tracking-wide text-muted uppercase">{grupo.etiqueta}</p>
        <ul class="m-0 flex list-none flex-col gap-0.5 p-0">
          {#each grupo.catalogos as catalogo (catalogo)}
            <li>
              <a
                href="/administracion/catalogos?lista={catalogo}"
                aria-current={catalogo === lista ? 'page' : undefined}
                class="flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-[13px] no-underline {catalogo ===
                lista
                  ? 'bg-primary font-medium text-white'
                  : 'text-ink hover:bg-sidebar'}"
              >
                <span>{CATALOGO_ETIQUETA[catalogo]}</span>
                {#if totales[catalogo] !== undefined}
                  <span class="text-xs {catalogo === lista ? 'text-white' : 'text-muted'}">{totales[catalogo]}</span>
                {/if}
              </a>
            </li>
          {/each}
        </ul>
      </div>
    {/each}
  </nav>

  <div class="flex min-w-0 flex-1 flex-col gap-4">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <h1 class="m-0 text-[26px] font-bold tracking-[-0.01em] text-ink">{CATALOGO_ETIQUETA[lista]}</h1>
      <button
        type="button"
        class="inline-flex h-9 cursor-pointer items-center rounded-md border-0 bg-primary px-4 text-[13px] font-medium text-white hover:bg-accent"
        onclick={() =>
          hacer(() =>
            agregar(lista, dependenciaFiltrada ? { dependencia: { id: dependenciaFiltrada.id, nombre: dependenciaFiltrada.nombre } } : {}),
          )}
      >
        {BOTON[lista] ?? 'Agregar valor'}
      </button>
    </div>
    <p class="m-0 text-[13px] text-muted">
      {AYUDA[lista] ?? `Valores que se sugieren al capturar ${CATALOGO_SE_USA_EN[lista]}.`} Un valor en uso solo se puede
      desactivar: seguirá mostrándose donde ya está, pero no se sugerirá en registros nuevos.
    </p>

    <div class="flex flex-wrap items-center gap-2">
      <div class="relative">
        <Icon name="buscar" size={14} class="pointer-events-none absolute top-2.5 left-2.5 text-muted" />
        <input
          type="search"
          aria-label="Buscar"
          placeholder="Buscar valor"
          bind:value={buscar}
          oninput={alEscribir}
          class="anim-campo box-border h-8 w-80 max-w-full rounded-md border border-line bg-white pr-3 pl-8 text-[13px] text-ink placeholder:text-muted"
        />
      </div>
      {#if lista === 'area'}
        <Select
          density="sm"
          aria-label="Dependencia"
          value={dependenciaId === undefined ? '' : String(dependenciaId)}
          onchange={(event) => {
            const elegida = event.currentTarget.value;
            void irAAreas(elegida === '' ? undefined : Number(elegida));
          }}
        >
          <option value="">Dependencia: todas</option>
          {#each dependencias as dependencia (dependencia.id)}
            <option value={String(dependencia.id)}>{dependencia.nombre}</option>
          {/each}
        </Select>
      {/if}
      <Select density="sm" aria-label="Estado" bind:value={estado} onchange={() => void cargar()}>
        <option value="">Estado</option>
        <option value="activo">Activo</option>
        <option value="inactivo">Desactivado</option>
      </Select>
      {#if hayFiltros}
        <button type="button" class="{enlace} text-xs" onclick={quitarFiltros}>Quitar filtros</button>
      {/if}
    </div>

    <section class="overflow-hidden rounded-lg border border-line bg-sidebar text-primary">
      {#if errorDeCarga}
        <div class="p-4"><Alert tone="danger">{errorDeCarga}</Alert></div>
      {:else if cargando}
        <EsqueletoFilas texto="Cargando valores…" />
      {:else if valores.length === 0}
        <div class="flex flex-col items-center justify-center gap-3 px-6 py-18 text-center">
          <span class="flex size-12 items-center justify-center rounded-full bg-white text-primary">
            <Icon name="buscar" size={22} strokeWidth={2} />
          </span>
          <h2 class="m-0 text-base font-semibold">
            {hayFiltros ? 'No encontramos valores con esos filtros' : 'Todavía no hay valores en esta lista'}
          </h2>
          {#if hayFiltros}
            <button
              type="button"
              class="inline-flex h-9 cursor-pointer items-center rounded-md border border-line bg-white px-4 text-[13px] font-medium text-ink"
              onclick={quitarFiltros}
            >
              Quitar filtros
            </button>
          {/if}
        </div>
      {:else}
        <div class="overflow-x-auto">
          <div role="table" aria-label={CATALOGO_ETIQUETA[lista]} class="min-w-200">
            <div
              role="row"
              class="grid min-h-10 items-center gap-3 bg-primary px-4"
              style:grid-template-columns={COLUMNAS}
            >
              {#each tabla.titulos as titulo (titulo)}
                <span role="columnheader" class="text-xs font-semibold whitespace-nowrap text-white">{titulo}</span>
              {/each}
            </div>
            {#each valores as valor (valor.id)}
              <div
                role="row"
                class="anim-fila grid min-h-11 items-center gap-3 border-b border-line px-4 text-[13px] last:border-b-0 {valor.activo
                  ? ''
                  : 'opacity-60'}"
                style:grid-template-columns={COLUMNAS}
              >
                <span role="cell" class="min-w-0 truncate font-medium">
                  {valor.nombre}
                </span>
                {#if lista === 'dependencia'}
                  <span role="cell">{valor.areas ?? 0}</span>
                {:else if lista === 'area'}
                  <span role="cell" class="min-w-0 truncate">{valor.dependenciaNombre}</span>
                {/if}
                <!-- The areas of a dependencia have their own column: here only the other records that use it. -->
                <span role="cell">{lista === 'dependencia' ? valor.enUso - (valor.areas ?? 0) : valor.enUso}</span>
                <span role="cell">{valor.activo ? 'Activo' : 'Desactivado'}</span>
                <span role="cell" class="inline-flex flex-wrap items-center gap-x-3.5 gap-y-1">
                  <button type="button" class={enlace} onclick={() => hacer(() => renombrar(lista, valor))}>
                    Renombrar
                  </button>
                  {#if lista === 'dependencia'}
                    <a href="/administracion/catalogos?lista=area&dependencia={valor.id}" class="{enlace} no-underline hover:underline">
                      Ver áreas
                    </a>
                  {/if}
                  {#if valor.activo}
                    <button type="button" class={enlace} onclick={() => hacer(() => desactivar(lista, valor))}>
                      Desactivar
                    </button>
                  {:else}
                    <button type="button" class={enlace} onclick={() => hacer(() => activar(lista, valor))}>
                      Activar
                    </button>
                  {/if}
                  {#if valor.eliminable}
                    <button type="button" class={enlace} onclick={() => hacer(() => eliminar(lista, valor))}>
                      Eliminar
                    </button>
                  {:else}
                    <button
                      type="button"
                      disabled
                      title="Está en uso: solo se puede desactivar"
                      class="cursor-not-allowed border-0 bg-transparent p-0 font-[inherit] text-[13px] font-medium text-muted"
                    >
                      Eliminar
                    </button>
                  {/if}
                </span>
              </div>
            {/each}
          </div>
        </div>
        <p class="m-0 px-4 py-3 text-xs" aria-live="polite">
          {valores.length === 1 ? '1 valor' : `${valores.length} valores`}
        </p>
      {/if}
    </section>
  </div>
</div>
