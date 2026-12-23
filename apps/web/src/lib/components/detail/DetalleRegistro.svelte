<script lang="ts">
  import { reanimarAlCambiar } from '#lib/animaciones.ts';
  import { indicadorPestana } from '#lib/pestanas.ts';
  import CampoDetalle from './CampoDetalle.svelte';
  import type { Snippet } from 'svelte';
  import Alert from '#lib/components/ui/Alert.svelte';
  import Button from '#lib/components/ui/Button.svelte';
  import {
    ETIQUETA_PESTANA,
    PESTANAS,
    type CampoMostrado,
    type GrupoMostrado,
    type Pestana,
    type RespaldoDetalle,
  } from '#lib/detalle.ts';

  // The detail of a record of the inventory (HU-17, D-118), the same for every kind: a header with the name and the
  // state, the actions, and three tabs (Datos, Relaciones, Historial de cambios). It only draws what it is given: the
  // screen asks the API and writes the labels. The actions are in their place; each one is on only when the screen
  // gives what it does: Editar (HU-49), Activar o Inactivar (HU-45), Eliminar and Restaurar (HU-15). The history
  // (HU-19) is what the screen gives as `historial`: only the screen asks for it.
  interface Props {
    /** The listing the record belongs to, for the way back. */
    listadoHref: string;
    listadoTitulo: string;
    /** The kind of record («IP», «Servidor virtual»). */
    tipo: string;
    titulo: string;
    /** The state as the person reads it («Activo», «Inactivo», «Eliminado»). */
    estado: string;
    eliminado: boolean;
    inactivo: boolean;
    /** The mark before the state, as in the listings (HU-18). */
    marca: 'lleno' | 'hueco' | 'ninguna';
    /** The grey notice of a record that is eliminated. */
    avisoEliminado?: string;
    /** The labels of the expected fields that are empty; none, no notice (HU-18). */
    pendientes: string[];
    campos: CampoMostrado[];
    notas: string | null;
    /** Only a base de datos has them (HU-13): its respaldos, in the tab «Datos». Not given, no section. */
    respaldos?: RespaldoDetalle[];
    grupos: GrupoMostrado[];
    pestana: Pestana;
    /** The address of a tab, to write its link. */
    hrefPestana: (pestana: Pestana) => string;
    /** What the tab «Historial de cambios» shows. */
    historial?: Snippet;
    /** The solicitud it was created for (HU-52). */
    origen?: { id: number; folio: string } | null | undefined;
    /** Editar (HU-49): given, the button is on. */
    onEditar?: () => void;
    /** Activar or Inactivar (HU-45): given, the button is on. */
    onCambiarEstado?: () => void;
    /** The change of state is on its way: the button waits. */
    cambiandoEstado?: boolean;
    /** Eliminar (HU-15): given, the button is on. */
    onEliminar?: () => void;
    /** Restaurar, on a record that is eliminated (HU-15): given, the button is on. */
    onRestaurar?: () => void;
    /** Deleting or restoring is on its way: the button waits. */
    procesando?: boolean;
  }

  let {
    listadoHref,
    listadoTitulo,
    tipo,
    titulo,
    estado,
    eliminado,
    inactivo,
    marca,
    avisoEliminado,
    pendientes,
    campos,
    notas,
    respaldos,
    grupos,
    pestana,
    hrefPestana,
    historial,
    origen,
    onEditar,
    onCambiarEstado,
    cambiandoEstado = false,
    onEliminar,
    onRestaurar,
    procesando = false,
  }: Props = $props();

  const PRONTO = 'Todavía no disponible';
</script>

<div class="anim-contenido-llega mx-auto box-border flex max-w-400 flex-col gap-5 p-8">
  <nav aria-label="Ruta" class="text-xs text-muted">
    <a href={listadoHref} class="text-primary no-underline hover:underline">{listadoTitulo}</a>
    <span aria-hidden="true"> · </span>
    <span>{titulo}</span>
  </nav>

  <header class="flex flex-wrap items-center justify-between gap-3">
    <div class="flex flex-wrap items-baseline gap-3">
      <h1 class="m-0 text-[26px] font-bold tracking-[-0.01em] break-all text-ink">{titulo}</h1>
      <span
        class="inline-flex items-center gap-2 text-[13px] font-medium text-muted"
        data-testid="estado"
      >
        {#if marca !== 'ninguna'}
          <span
            aria-hidden="true"
            data-marca={marca}
            class="box-border size-2.5 rounded-full border-2 {marca === 'lleno'
              ? 'border-accent bg-accent'
              : 'border-muted bg-transparent'}"
          ></span>
        {/if}
        {estado}
      </span>
    </div>
    <div class="flex flex-wrap gap-2" role="group" aria-label="Acciones">
      {#if eliminado}
        <Button
          variant="secondary"
          size="sm"
          disabled={!onRestaurar || procesando}
          title={onRestaurar ? undefined : PRONTO}
          onclick={onRestaurar}
        >
          Restaurar
        </Button>
      {:else}
        <Button
          variant="secondary"
          size="sm"
          disabled={!onEditar}
          title={onEditar ? undefined : PRONTO}
          onclick={onEditar}
        >
          Editar
        </Button>
        <Button
          variant="secondary"
          size="sm"
          disabled={!onCambiarEstado || cambiandoEstado}
          title={onCambiarEstado ? undefined : PRONTO}
          onclick={onCambiarEstado}
        >
          {inactivo ? 'Activar' : 'Inactivar'}
        </Button>
        <Button
          variant="secondary"
          size="sm"
          disabled={!onEliminar || procesando}
          title={onEliminar ? undefined : PRONTO}
          onclick={onEliminar}
        >
          Eliminar
        </Button>
      {/if}
    </div>
  </header>

  {#if eliminado}
    <Alert tone="warning">
      <strong class="block">Este registro está eliminado</strong>
      {avisoEliminado}
    </Alert>
  {/if}

  {#if pendientes.length > 0}
    <Alert tone="warning">
      <strong class="block">Este registro tiene campos pendientes</strong>
      <ul class="m-0 mt-1 pl-4">
        {#each pendientes as etiqueta (etiqueta)}
          <li>{etiqueta}</li>
        {/each}
      </ul>
    </Alert>
  {/if}

  {#if origen}
    <p class="m-0 text-[13px] text-muted">
      Solicitud de origen:
      <a href="/solicitudes/{origen.id}" class="font-medium text-primary hover:underline">{origen.folio}</a>
    </p>
  {/if}

  <div
    role="tablist"
    aria-label="Secciones"
    class="anim-pestanas flex gap-1 border-b border-line"
    use:indicadorPestana
  >
    {#each PESTANAS as p (p)}
      <a
        href={hrefPestana(p)}
        role="tab"
        id="pestana-{p}"
        aria-selected={p === pestana}
        aria-controls="panel"
        class="-mb-px border-b-2 px-4 py-2.5 text-[13px] no-underline {p === pestana
          ? 'border-transparent font-semibold text-primary'
          : 'border-transparent text-muted hover:text-ink'}"
      >
        {ETIQUETA_PESTANA[p]}
      </a>
    {/each}
    <span class="anim-indicador" aria-hidden="true"></span>
  </div>

  <div
    use:reanimarAlCambiar={{ clase: 'anim-panel-pestana', valor: pestana }}
    id="panel" role="tabpanel" aria-labelledby="pestana-{pestana}" class="flex flex-col gap-5">
    {#if pestana === 'datos'}
      <section class="rounded-lg border border-line bg-sidebar p-6" aria-label="Datos de {tipo}">
        <dl class="m-0 grid grid-cols-2 gap-x-8 gap-y-5">
          {#each campos as campo (campo.etiqueta)}
            <CampoDetalle
              etiqueta={campo.etiqueta}
              valor={campo.valor}
              vacio={campo.vacio}
              mono={campo.mono}
            />
          {/each}
        </dl>
      </section>
      {#if respaldos}
        <section
          class="rounded-lg border border-line bg-sidebar p-6"
          aria-labelledby="titulo-respaldos"
        >
          <h2 id="titulo-respaldos" class="m-0 mb-3 text-sm font-semibold text-ink">
            Respaldos{respaldos.length > 0 ? ` (${respaldos.length})` : ''}
          </h2>
          {#if respaldos.length === 0}
            <p class="m-0 text-[13px] text-muted">Esta base de datos no tiene respaldos registrados.</p>
          {:else}
            <ul class="m-0 flex list-none flex-col gap-3 p-0">
              {#each respaldos as respaldo (respaldo.id)}
                <li class="rounded-md border border-line bg-white p-4" data-testid="respaldo">
                  <p class="m-0 mb-3 text-[13px] font-semibold text-ink">
                    {respaldo.nombre || 'Respaldo sin nombre'}
                  </p>
                  <dl class="m-0 grid grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-x-6 gap-y-3">
                    {#each [['Ubicación', respaldo.ubicacion, false], ['Ruta', respaldo.ruta, true], ['Frecuencia', respaldo.frecuencia, false], ['Notas', respaldo.notas, false]] as [etiqueta, valor, mono] (etiqueta)}
                      <div class="min-w-0">
                        <dt class="mb-0.5 text-xs text-muted">{etiqueta}</dt>
                        <dd
                          class="m-0 text-[13px] break-words whitespace-pre-line {mono
                            ? 'font-mono'
                            : ''} {valor ? 'text-ink' : 'text-muted'}"
                        >
                          {valor || 'No aplica'}
                        </dd>
                      </div>
                    {/each}
                  </dl>
                </li>
              {/each}
            </ul>
          {/if}
        </section>
      {/if}
      <section class="rounded-lg border border-line bg-sidebar p-6" aria-labelledby="titulo-notas">
        <h2 id="titulo-notas" class="m-0 mb-2 text-sm font-semibold text-ink">Notas</h2>
        <p class="m-0 text-[13px] break-words whitespace-pre-line {notas ? 'font-medium text-primary' : 'text-muted'}">
          {notas || 'No aplica'}
        </p>
      </section>
    {:else if pestana === 'relaciones'}
      <section class="flex flex-col gap-6 rounded-lg border border-line bg-sidebar p-6">
        {#each grupos as grupo (grupo.titulo)}
          <div class="flex flex-col gap-3">
            <h2 class="m-0 text-sm font-semibold text-ink">{grupo.titulo}</h2>
            {#each grupo.relaciones as relacion (relacion.etiqueta)}
              <div class="flex flex-col gap-1.5">
                {#if grupo.relaciones.length > 1 || relacion.etiqueta !== grupo.titulo}
                  <p class="m-0 text-xs text-muted">
                    {relacion.etiqueta}{relacion.total > 1 ? ` (${relacion.total})` : ''}
                  </p>
                {/if}
                {#if relacion.enlaces.length === 0}
                  <p class="m-0 text-[13px] text-muted">{relacion.vacio}</p>
                {:else}
                  <ul class="m-0 flex list-none flex-col gap-1.5 p-0">
                    {#each relacion.enlaces as enlace (enlace.href)}
                      <li>
                        <a
                          href={enlace.href}
                          class="flex items-center gap-3 rounded-md border border-line bg-white px-3.5 py-2.5 text-[13px] text-ink no-underline hover:border-primary"
                        >
                          <span class="w-36 shrink-0 text-xs text-muted">{enlace.tipo}</span>
                          <span class="min-w-0 flex-1 truncate font-medium text-primary">
                            {enlace.nombre}
                          </span>
                          {#if enlace.eliminado}
                            <span class="shrink-0 text-xs text-muted">Eliminado</span>
                          {/if}
                        </a>
                      </li>
                    {/each}
                  </ul>
                  {#if relacion.verTodos}
                    <a
                      href={relacion.verTodos.href}
                      class="text-xs font-medium text-primary no-underline hover:underline"
                    >
                      {relacion.verTodos.texto}
                    </a>
                  {/if}
                {/if}
              </div>
            {/each}
          </div>
        {/each}
      </section>
    {:else}
      {@render historial?.()}
    {/if}
  </div>
</div>
