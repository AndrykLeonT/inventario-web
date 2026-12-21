<script lang="ts">
  import { page } from '$app/state';
  import DetalleRegistro from '#lib/components/detail/DetalleRegistro.svelte';
  import PantallaError from '#lib/components/layout/PantallaError.svelte';
  import { ApiError } from '#lib/api/client.ts';
  import {
    camposDe,
    consultaPestana,
    estadoMostrado,
    etiquetasPendientes,
    formatearInstante,
    marcaDeEstado,
    gruposDe,
    pedirDetalle,
    pestanaDesde,
    DETALLES,
    type DetalleRespuesta,
  } from '#lib/detalle.ts';
  import { SECCIONES_LISTADO } from '#lib/listado-columnas.ts';

  // The detail of a record of the inventory (HU-17, D-118): Redes, VLANs, IP, Hosts físicos and Servidores virtuales
  // share this screen. The section and the id come from the address (`/inventario/ip/12`); the tab, from
  // `?pestana=`. The record is asked again when the address changes to another one; changing tab does not ask again.
  const seccionClave = $derived(page.params['seccion'] ?? '');
  const seccion = $derived(SECCIONES_LISTADO[seccionClave]!);
  const id = $derived(Number(page.params['id']));
  const pestana = $derived(pestanaDesde(page.url.searchParams.get('pestana')));

  let detalle = $state<DetalleRespuesta | undefined>();
  let cargando = $state(true);
  let noExiste = $state(false);
  let errorDeCarga = $state<string | undefined>();
  /** Only the answer to the last request is used: a slow one must not overwrite a newer one. */
  let pedido = 0;
  let cargado: string | undefined;

  async function cargar(entidad: typeof seccion.entidad, registro: number) {
    const mio = ++pedido;
    detalle = undefined;
    cargando = true;
    noExiste = false;
    errorDeCarga = undefined;
    try {
      const respuesta = await pedirDetalle(entidad, registro);
      if (mio !== pedido) return;
      detalle = respuesta;
    } catch (e) {
      if (mio !== pedido) return;
      if (e instanceof ApiError && e.statusCode === 404) noExiste = true;
      else errorDeCarga = e instanceof ApiError ? e.message : 'No se pudo cargar el registro.';
    } finally {
      if (mio === pedido) cargando = false;
    }
  }

  $effect(() => {
    const clave = `${seccionClave}/${id}`;
    const entidad = seccion.entidad;
    if (cargado === clave) return;
    cargado = clave;
    void cargar(entidad, id);
  });

  const campos = $derived(detalle ? camposDe(detalle) : []);
  const grupos = $derived(detalle ? gruposDe(detalle) : []);
  const avisoEliminado = $derived(
    detalle?.eliminadoEn
      ? `Eliminado por ${detalle.eliminadoPor ?? 'sin dato'} · ${formatearInstante(detalle.eliminadoEn)}. No aparece en listados ni en sugerencias, pero se conserva con su historial.`
      : undefined,
  );
  const base = $derived(`/inventario/${seccionClave}/${id}`);
</script>

<svelte:head>
  <title>{detalle ? `${detalle.titulo} · ` : ''}{seccion.titulo} · Inventario de servicios y solicitudes</title>
</svelte:head>

{#if detalle}
  <DetalleRegistro
    listadoHref="/inventario/{seccionClave}"
    listadoTitulo={seccion.titulo}
    tipo={DETALLES[detalle.entidad].tipo}
    titulo={detalle.titulo}
    estado={estadoMostrado(detalle)}
    eliminado={detalle.eliminado}
    inactivo={detalle.estado === 'inactivo'}
    marca={marcaDeEstado(detalle)}
    {avisoEliminado}
    pendientes={etiquetasPendientes(detalle)}
    {campos}
    notas={detalle.notas}
    {grupos}
    {pestana}
    hrefPestana={(p) => `${base}${consultaPestana(p)}`}
  />
{:else if noExiste}
  <PantallaError
    icono="buscar"
    titulo="No encontramos ese registro"
    texto="Puede que se haya eliminado o que no tengas permiso para verlo."
    href="/inventario/{seccionClave}"
    accion="Volver a {seccion.titulo}"
  />
{:else if errorDeCarga}
  <div class="mx-auto box-border max-w-400 p-8">
    <p class="m-0 text-[13px] text-danger" role="alert">{errorDeCarga}</p>
    <button
      type="button"
      class="mt-3 inline-flex h-9 cursor-pointer items-center rounded-md border border-line bg-white px-4 text-[13px] font-medium text-ink"
      onclick={() => void cargar(seccion.entidad, id)}
    >
      Reintentar
    </button>
  </div>
{:else if cargando}
  <div class="mx-auto box-border max-w-400 p-8 text-[13px] text-muted" role="status">Cargando…</div>
{/if}
