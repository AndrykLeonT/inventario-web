<script lang="ts">
  import EsqueletoDetalle from '#lib/components/detail/EsqueletoDetalle.svelte';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { esEntidadEdicion } from '@inventario/shared';
  import DetalleRegistro from '#lib/components/detail/DetalleRegistro.svelte';
  import HistorialCambios from '#lib/components/detail/HistorialCambios.svelte';
  import PantallaError from '#lib/components/layout/PantallaError.svelte';
  import { ApiError } from '#lib/api/client.ts';
  import { flujoEliminar, flujoRestaurar } from '#lib/eliminacion.ts';
  import { AVISO_ESTADO, cambiarEstado, confirmacionDeEstado } from '#lib/estado.ts';
  import { dialogs } from '#lib/feedback/dialogs.svelte.ts';
  import { toast } from '#lib/feedback/toast.svelte.ts';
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
  import {
    cambioDe,
    juntarCambios,
    pedirHistorial,
    type HistorialRespuesta,
  } from '#lib/historial.ts';
  import { SECCIONES_LISTADO } from '#lib/listado-columnas.ts';

  // The detail of a record of the inventory (HU-17, D-118): Redes, VLANs, IP, Hosts físicos and Servidores virtuales
  // share this screen. The section and the id come from the address (`/inventario/ip/12`); the tab, from
  // `?pestana=`. The record is asked again when the address changes to another one; changing tab does not ask again.
  // The history (HU-19) is asked the first time its tab is opened, a page at a time («Ver más»).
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

  let datosHistorial = $state<HistorialRespuesta | undefined>();
  let cargandoHistorial = $state(false);
  let errorHistorial = $state<string | undefined>();
  let pedidoHistorial = 0;
  /** The record whose history is on screen (or on its way), so that opening the tab again does not ask again. */
  let historialDe: string | undefined;

  async function cargarHistorial(entidad: typeof seccion.entidad, registro: number, pagina: number) {
    const mio = ++pedidoHistorial;
    cargandoHistorial = true;
    errorHistorial = undefined;
    try {
      const respuesta = await pedirHistorial(entidad, registro, pagina);
      if (mio !== pedidoHistorial) return;
      datosHistorial = {
        ...respuesta,
        cambios: juntarCambios(datosHistorial?.cambios ?? [], respuesta.cambios),
      };
    } catch (e) {
      if (mio !== pedidoHistorial) return;
      errorHistorial = e instanceof ApiError ? e.message : 'No se pudo cargar el historial.';
    } finally {
      if (mio === pedidoHistorial) cargandoHistorial = false;
    }
  }

  /** The next page; if the first one failed, the first one again. */
  const pedirMas = () =>
    void cargarHistorial(seccion.entidad, id, datosHistorial ? datosHistorial.pagina + 1 : 1);

  async function cargar(entidad: typeof seccion.entidad, registro: number) {
    const mio = ++pedido;
    ++pedidoHistorial;
    datosHistorial = undefined;
    historialDe = undefined;
    cargandoHistorial = false;
    errorHistorial = undefined;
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

  $effect(() => {
    if (pestana !== 'historial' || !detalle) return;
    const clave = `${seccionClave}/${id}`;
    if (historialDe === clave) return;
    historialDe = clave;
    void cargarHistorial(seccion.entidad, id, 1);
  });

  let cambiandoEstado = $state(false);

  /**
   * Activar or Inactivar (HU-45): asks, changes, says so and reads the record again (without clearing the screen).
   * If the record was already in that state (another person did it first), the answer is shown and the record is read
   * again so that the screen tells the truth.
   */
  async function alternarEstado() {
    if (!detalle || cambiandoEstado) return;
    const { entidad, id: registro, titulo } = detalle;
    const activar = detalle.estado === 'inactivo';
    const { confirmed } = await dialogs.confirm(
      confirmacionDeEstado(DETALLES[entidad].tipo, titulo, activar),
    );
    if (!confirmed) return;
    cambiandoEstado = true;
    try {
      const cambio = await cambiarEstado(entidad, registro, activar);
      toast.success(AVISO_ESTADO[cambio.estado]);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'No se pudo cambiar el estado.');
    }
    await releer(entidad, registro);
    cambiandoEstado = false;
  }

  /** Reads the record again after a change, without clearing the screen. */
  async function releer(entidad: typeof seccion.entidad, registro: number) {
    try {
      const respuesta = await pedirDetalle(entidad, registro);
      if (cargado === `${seccionClave}/${registro}`) detalle = respuesta;
      // What the history showed is old now: it is asked again when it is on screen or when it is opened
      historialDe = undefined;
      datosHistorial = undefined;
      if (pestana === 'historial') {
        historialDe = `${seccionClave}/${registro}`;
        void cargarHistorial(entidad, registro, 1);
      }
    } catch {
      // The notice of the action already told what happened; the screen keeps what it had
    }
  }

  let procesando = $state(false);

  /** Eliminar or Restaurar (HU-15): the flow asks, warns or refuses; if the record changed, it is read again. */
  async function eliminarORestaurar() {
    if (!detalle || procesando) return;
    const { entidad, id: registro, titulo, eliminado } = detalle;
    procesando = true;
    const flujo = eliminado ? flujoRestaurar : flujoEliminar;
    if (await flujo(entidad, registro, titulo)) await releer(entidad, registro);
    procesando = false;
  }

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
    origen={detalle.solicitudOrigen}
    respaldos={detalle.respaldos}
    {grupos}
    {pestana}
    hrefPestana={(p) => `${base}${consultaPestana(p)}`}
    onEditar={esEntidadEdicion(detalle.entidad) ? () => void goto(`${base}/editar`) : undefined}
    onCambiarEstado={() => void alternarEstado()}
    {cambiandoEstado}
    onEliminar={() => void eliminarORestaurar()}
    onRestaurar={() => void eliminarORestaurar()}
    {procesando}
  >
    {#snippet historial()}
      <HistorialCambios
        cambios={(datosHistorial?.cambios ?? []).map(cambioDe)}
        total={datosHistorial?.total ?? 0}
        cargando={cargandoHistorial}
        error={errorHistorial}
        hayMas={datosHistorial?.hayMas ?? false}
        onMas={pedirMas}
        onReintentar={pedirMas}
      />
    {/snippet}
  </DetalleRegistro>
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
  <div class="mx-auto box-border max-w-400 p-8">
    <EsqueletoDetalle />
  </div>
{/if}
