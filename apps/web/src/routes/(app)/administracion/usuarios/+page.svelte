<script lang="ts">
  import EsqueletoFilas from '#lib/components/ui/EsqueletoFilas.svelte';
  import { ROLES, ROL_ETIQUETA, type EstadoUsuario, type Rol } from '@inventario/shared';
  import { onMount } from 'svelte';
  import { ApiError } from '#lib/api/client.ts';
  import Alert from '#lib/components/ui/Alert.svelte';
  import Icon from '#lib/components/ui/Icon.svelte';
  import Select from '#lib/components/ui/Select.svelte';
  import { activar, desactivar, restablecer } from '#lib/usuarios-acciones.ts';
  import { listarUsuarios, type UsuarioFila } from '#lib/usuarios.ts';
  import type { PageData } from './$types';

  // Usuarios (design 6.3, HU-03, D-72): the accounts of the system, for the administrator. The search and the filters
  // are the API's (it ignores case, spaces and accents); the table is the plain one until HU-16 brings the generic one.
  let { data }: { data: PageData } = $props();

  let buscar = $state('');
  let rol = $state('');
  let estado = $state('');
  let filas = $state<UsuarioFila[]>([]);
  let cargando = $state(true);
  let errorDeCarga = $state<string | undefined>();
  /** Only the answer to the last request is used: a slow one must not overwrite a newer one. */
  let pedido = 0;
  let espera: ReturnType<typeof setTimeout> | undefined;

  const COLUMNAS = 'minmax(180px,2fr) minmax(120px,1.2fr) 130px 100px minmax(300px,2.6fr)';
  const hayFiltros = $derived(buscar.trim() !== '' || rol !== '' || estado !== '');
  const chips = $derived(
    [
      buscar.trim() !== '' && { clave: 'buscar', texto: `Búsqueda: ${buscar.trim()}` },
      rol !== '' && { clave: 'rol', texto: `Rol: ${ROL_ETIQUETA[rol as Rol]}` },
      estado !== '' && { clave: 'estado', texto: `Estado: ${estado === 'activo' ? 'Activo' : 'Inactivo'}` },
    ].filter((chip) => chip !== false),
  );

  async function cargar() {
    const mio = ++pedido;
    try {
      const filasNuevas = await listarUsuarios({
        buscar,
        rol: rol as Rol | '',
        estado: estado as EstadoUsuario | '',
      });
      if (mio !== pedido) return;
      filas = filasNuevas;
      errorDeCarga = undefined;
    } catch (failure) {
      if (mio !== pedido) return;
      errorDeCarga =
        failure instanceof ApiError ? failure.message : 'No se pudo cargar la lista de usuarios.';
    } finally {
      if (mio === pedido) cargando = false;
    }
  }

  onMount(() => {
    void cargar();
    return () => clearTimeout(espera);
  });

  /** The search waits for the person to stop typing. */
  function alEscribir() {
    clearTimeout(espera);
    espera = setTimeout(() => void cargar(), 300);
  }

  function quitar(clave: string) {
    if (clave === 'buscar') buscar = '';
    if (clave === 'rol') rol = '';
    if (clave === 'estado') estado = '';
    void cargar();
  }

  function quitarTodos() {
    buscar = rol = estado = '';
    void cargar();
  }

  async function hacer(accion: (usuario: UsuarioFila) => Promise<boolean>, usuario: UsuarioFila) {
    if (await accion(usuario)) await cargar();
  }

  const enlace =
    'cursor-pointer border-0 bg-transparent p-0 font-[inherit] text-[13px] font-medium text-primary hover:underline';
</script>

<svelte:head>
  <title>Usuarios · Inventario de servicios y solicitudes</title>
</svelte:head>

<div class="mx-auto box-border flex max-w-400 flex-col gap-4 p-8">
  <div class="flex flex-wrap items-center justify-between gap-3">
    <h1 class="m-0 text-[26px] font-bold tracking-[-0.01em] text-ink">Usuarios</h1>
    <a
      href="/administracion/usuarios/nuevo"
      class="inline-flex h-9 items-center rounded-md bg-primary px-4 text-[13px] font-medium text-white no-underline hover:bg-accent"
    >
      Nuevo usuario
    </a>
  </div>
  <p class="m-0 text-[13px] text-muted">
    Cuentas que pueden entrar al sistema. Un usuario desactivado no puede iniciar sesión, pero se conservan su
    historial y sus solicitudes.
  </p>

  <div class="flex flex-wrap items-center gap-2">
    <div class="relative">
      <Icon name="buscar" size={14} class="pointer-events-none absolute top-2.5 left-2.5 text-muted" />
      <input
        type="search"
        aria-label="Buscar"
        placeholder="Buscar por nombre o usuario"
        bind:value={buscar}
        oninput={alEscribir}
        class="anim-campo box-border h-8 w-80 max-w-full rounded-md border border-line bg-white pr-3 pl-8 text-[13px] text-ink placeholder:text-muted"
      />
    </div>
    <Select density="sm" aria-label="Rol" bind:value={rol} onchange={() => void cargar()}>
      <option value="">Rol</option>
      {#each ROLES as opcion (opcion)}<option value={opcion}>{ROL_ETIQUETA[opcion]}</option>{/each}
    </Select>
    <Select density="sm" aria-label="Estado" bind:value={estado} onchange={() => void cargar()}>
      <option value="">Estado</option>
      <option value="activo">Activo</option>
      <option value="inactivo">Inactivo</option>
    </Select>
  </div>

  {#if chips.length > 0}
    <div class="flex flex-wrap items-center gap-2">
      {#each chips as chip (chip.clave)}
        <span
          class="inline-flex h-6 items-center gap-1.5 rounded-sm border border-avatar bg-[#ddf3e8] pr-1.5 pl-2.5 text-xs font-medium text-primary"
        >
          {chip.texto}
          <button
            type="button"
            aria-label="Quitar filtro {chip.texto}"
            class="inline-flex size-4 cursor-pointer items-center justify-center border-0 bg-transparent p-0 text-primary"
            onclick={() => quitar(chip.clave)}
          >
            <Icon name="cerrar" size={10} strokeWidth={3} />
          </button>
        </span>
      {/each}
      <button type="button" class="{enlace} text-xs" onclick={quitarTodos}>Quitar filtros</button>
    </div>
  {/if}

  <section class="overflow-hidden rounded-lg border border-line bg-sidebar text-primary">
    {#if errorDeCarga}
      <div class="p-4"><Alert tone="danger">{errorDeCarga}</Alert></div>
    {:else if cargando}
      <EsqueletoFilas texto="Cargando usuarios…" />
    {:else if filas.length === 0}
      <div class="flex flex-col items-center justify-center gap-3 px-6 py-18 text-center">
        <span class="flex size-12 items-center justify-center rounded-full bg-white text-primary">
          <Icon name="buscar" size={22} strokeWidth={2} />
        </span>
        <h2 class="m-0 text-base font-semibold">
          {hayFiltros ? 'No encontramos usuarios con esos filtros' : 'Todavía no hay usuarios'}
        </h2>
        {#if hayFiltros}
          <button
            type="button"
            class="inline-flex h-9 cursor-pointer items-center rounded-md border border-line bg-white px-4 text-[13px] font-medium text-ink"
            onclick={quitarTodos}
          >
            Quitar filtros
          </button>
        {/if}
      </div>
    {:else}
      <div class="overflow-x-auto">
        <div role="table" aria-label="Usuarios" class="min-w-225">
          <div
            role="row"
            class="grid min-h-10 items-center gap-3 bg-primary px-4"
            style:grid-template-columns={COLUMNAS}
          >
            {#each ['Nombre completo', 'Usuario', 'Rol', 'Estado', 'Acciones'] as titulo (titulo)}
              <span role="columnheader" class="text-xs font-semibold whitespace-nowrap text-white">{titulo}</span>
            {/each}
          </div>
          {#each filas as fila (fila.id)}
            {@const propio = fila.id === data.usuario.id}
            <div
              role="row"
              class="anim-fila grid min-h-11 items-center gap-3 border-b border-line px-4 text-[13px] last:border-b-0 {fila.activo
                ? ''
                : 'opacity-60'}"
              style:grid-template-columns={COLUMNAS}
            >
              <span role="cell" class="min-w-0 truncate font-medium">
                {fila.nombreCompleto}{#if propio}<span class="ml-1.5 text-xs font-normal text-muted">(tú)</span>{/if}
              </span>
              <span role="cell" class="min-w-0 truncate font-mono">{fila.usuario}</span>
              <span role="cell">{ROL_ETIQUETA[fila.rol]}</span>
              <span role="cell">{fila.activo ? 'Activo' : 'Inactivo'}</span>
              <span role="cell" class="inline-flex flex-wrap items-center gap-x-3.5 gap-y-1">
                <a href="/administracion/usuarios/{fila.id}" class="font-medium text-primary">Editar</a>
                {#if !propio}
                  <button type="button" class={enlace} onclick={() => hacer(restablecer, fila)}>
                    Restablecer contraseña
                  </button>
                  {#if fila.activo}
                    <button type="button" class={enlace} onclick={() => hacer(desactivar, fila)}>Desactivar</button>
                  {:else}
                    <button type="button" class={enlace} onclick={() => hacer(activar, fila)}>Activar</button>
                  {/if}
                {/if}
              </span>
            </div>
          {/each}
        </div>
      </div>
      <p class="m-0 px-4 py-3 text-xs" aria-live="polite">
        {filas.length === 1 ? '1 usuario' : `${filas.length} usuarios`}
      </p>
    {/if}
  </section>
</div>
