<script lang="ts">
  import EsqueletoDetalle from '#lib/components/detail/EsqueletoDetalle.svelte';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { esEntidadEdicion, type EdicionRespuesta } from '@inventario/shared';
  import { ApiError } from '#lib/api/client.ts';
  import BaseDatosForm from '#lib/components/inventario/BaseDatosForm.svelte';
  import HostForm from '#lib/components/inventario/HostForm.svelte';
  import IpForm from '#lib/components/inventario/IpForm.svelte';
  import ProyectoForm from '#lib/components/inventario/ProyectoForm.svelte';
  import RedVlanForm from '#lib/components/inventario/RedVlanForm.svelte';
  import ServicioForm from '#lib/components/inventario/ServicioForm.svelte';
  import ServidorVirtualForm from '#lib/components/inventario/ServidorVirtualForm.svelte';
  import PantallaError from '#lib/components/layout/PantallaError.svelte';
  import { DETALLES } from '#lib/detalle.ts';
  import { guardarEdicion, pedirEdicion } from '#lib/edicion.ts';
  import { toast } from '#lib/feedback/toast.svelte.ts';
  import { rutaDetalle, SECCIONES_LISTADO } from '#lib/listado-columnas.ts';

  // Editing a record of the inventory (HU-49, D-131): the same form of the alta, with the values of the record. The
  // section and the id come from the address (`/inventario/ip/12/editar`); a type that cannot be edited yet is answered
  // like a record that does not exist. The save carries the moment that the form was given: if somebody saved
  // meanwhile, the API refuses it and the form says so.
  const seccionClave = $derived(page.params['seccion'] ?? '');
  const seccion = $derived(SECCIONES_LISTADO[seccionClave]);
  const id = $derived(Number(page.params['id']));
  const entidad = $derived(seccion && esEntidadEdicion(seccion.entidad) ? seccion.entidad : undefined);
  const tipo = $derived(entidad ? DETALLES[entidad].tipo : '');
  /** «Editar host físico», but «Editar API»: an acronym keeps its capitals. */
  const tipoEnTitulo = $derived(tipo === 'API' ? tipo : tipo.toLowerCase());

  let lectura = $state<EdicionRespuesta | undefined>();
  let cargando = $state(true);
  let noExiste = $state(false);
  let eliminado = $state(false);
  let errorDeCarga = $state<string | undefined>();
  /** Only the answer to the last request is used. */
  let pedido = 0;
  let cargado: string | undefined;

  async function cargar(tipoDeRegistro: NonNullable<typeof entidad>, registro: number) {
    const mio = ++pedido;
    lectura = undefined;
    cargando = true;
    noExiste = false;
    eliminado = false;
    errorDeCarga = undefined;
    try {
      const respuesta = await pedirEdicion(tipoDeRegistro, registro);
      if (mio === pedido) lectura = respuesta;
    } catch (e) {
      if (mio !== pedido) return;
      if (e instanceof ApiError && e.statusCode === 404) noExiste = true;
      else if (e instanceof ApiError && e.code === 'registro_eliminado') eliminado = true;
      else errorDeCarga = e instanceof ApiError ? e.message : 'No se pudo cargar el registro.';
    } finally {
      if (mio === pedido) cargando = false;
    }
  }

  $effect(() => {
    const tipoDeRegistro = entidad;
    const clave = `${seccionClave}/${id}`;
    if (!tipoDeRegistro || cargado === clave) return;
    cargado = clave;
    void cargar(tipoDeRegistro, id);
  });

  const volver = () => goto(rutaDetalle(seccionClave, id));

  async function guardar(datos: object) {
    if (!entidad || !lectura) return;
    await guardarEdicion(entidad, id, datos, lectura.actualizadoEn);
    toast.success('Cambios guardados');
    await goto(rutaDetalle(seccionClave, id));
  }
</script>

<svelte:head>
  <title>Editar {tipoEnTitulo} · Inventario de servicios y solicitudes</title>
</svelte:head>

{#if entidad && lectura}
  <div class="mx-auto box-border flex max-w-400 flex-col gap-4 p-8">
    <nav aria-label="Ruta de navegación" class="text-[13px] text-muted">
      <a href="/inventario/{seccionClave}" class="text-primary no-underline">{seccion?.titulo}</a>
      ›
      <a href={rutaDetalle(seccionClave, id)} class="text-primary no-underline">
        {tipo} #{id}
      </a>
      › <span class="text-ink">Editar</span>
    </nav>
    <h1 class="m-0 text-[26px] font-bold tracking-[-0.01em] text-ink">Editar {tipoEnTitulo}</h1>
    {#if entidad === 'ip'}
      <IpForm inicial={lectura.valores} onSubmit={guardar} onCancel={volver} />
    {:else if entidad === 'host_fisico'}
      <HostForm inicial={lectura.valores} onSubmit={guardar} onCancel={volver} />
    {:else if entidad === 'base_datos'}
      <BaseDatosForm inicial={lectura.valores} onSubmit={guardar} onCancel={volver} />
    {:else if entidad === 'proyecto'}
      <ProyectoForm inicial={lectura.valores} onSubmit={guardar} onCancel={volver} />
    {:else if entidad === 'aplicacion' || entidad === 'api'}
      <ServicioForm tipo={entidad} inicial={lectura.valores} onSubmit={guardar} onCancel={volver} />
    {:else if entidad === 'servidor_virtual'}
      <ServidorVirtualForm inicial={lectura.valores} onSubmit={guardar} onCancel={volver} />
    {:else}
      <RedVlanForm {entidad} inicial={lectura.valores} onSubmit={guardar} onCancel={volver} />
    {/if}
  </div>
{:else if !entidad || noExiste}
  <PantallaError
    icono="buscar"
    titulo="No encontramos ese registro"
    texto="Puede que se haya eliminado, que no tengas permiso o que este tipo todavía no se pueda editar."
    href="/inventario/{seccionClave}"
    accion="Volver al listado"
  />
{:else if eliminado}
  <PantallaError
    icono="buscar"
    titulo="Este registro está eliminado"
    texto="Para editarlo hay que restaurarlo primero."
    href={rutaDetalle(seccionClave, id)}
    accion="Ver el registro"
  />
{:else if errorDeCarga}
  <div class="mx-auto box-border max-w-400 p-8">
    <p class="m-0 text-[13px] text-danger" role="alert">{errorDeCarga}</p>
  </div>
{:else if cargando}
  <div class="mx-auto box-border max-w-400 p-8">
    <EsqueletoDetalle />
  </div>
{/if}
