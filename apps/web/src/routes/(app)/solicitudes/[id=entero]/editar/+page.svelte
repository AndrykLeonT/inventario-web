<script lang="ts">
  import EsqueletoDetalle from '#lib/components/detail/EsqueletoDetalle.svelte';
  import type { EdicionSolicitud } from '@inventario/shared';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { ApiError } from '#lib/api/client.ts';
  import AsistenteSolicitud from '#lib/components/solicitud/AsistenteSolicitud.svelte';
  import Alert from '#lib/components/ui/Alert.svelte';
  import Button from '#lib/components/ui/Button.svelte';
  import { toast } from '#lib/feedback/toast.svelte.ts';
  import {
    armarCambios,
    capturaDeEdicion,
    guardarEdicion,
    pedirEdicion,
    tarjetasDeEdicion,
  } from '#lib/solicitud-edicion.ts';
  import type { CapturaDatosGenerales } from '#lib/solicitud-nueva.ts';
  import type { CapturaTarjeta } from '#lib/solicitud-tarjetas.ts';

  // Editing a solicitud: the three steps with what is saved, the programador theirs (HU-24, D-139) and the department
  // the ones they attend (HU-53, D-145).
  const id = $derived(Number(page.params['id']));
  const departamento = $derived(
    ['trabajador', 'administrador'].includes(page.data?.['usuario']?.rol ?? ''),
  );
  const titulo = $derived(departamento ? 'Modificar solicitud' : 'Editar solicitud');

  let solicitud = $state.raw<EdicionSolicitud | undefined>();
  let error = $state<string | undefined>();
  /** Changes on each reading, so that the steps start over with what was read. */
  let lectura = $state(0);
  let original = '';
  let pedido = 0;

  async function cargar(registro: number) {
    const mio = ++pedido;
    solicitud = undefined;
    error = undefined;
    try {
      const respuesta = await pedirEdicion(registro);
      if (mio !== pedido) return;
      original = comparable(capturaDeEdicion(respuesta), tarjetasDeEdicion(respuesta));
      solicitud = respuesta;
      lectura = mio;
    } catch (causa) {
      if (mio !== pedido) return;
      error = causa instanceof ApiError ? causa.message : 'No se pudo cargar la solicitud.';
    }
  }

  $effect(() => void cargar(id));

  const comparable = (captura: CapturaDatosGenerales, tarjetas: CapturaTarjeta[]) =>
    JSON.stringify(armarCambios(0, captura, tarjetas));

  async function guardar(captura: CapturaDatosGenerales, tarjetas: CapturaTarjeta[]) {
    const { version } = solicitud!;
    const guardada = await guardarEdicion(id, armarCambios(version, captura, tarjetas));
    if (guardada.version !== version) toast.success('Cambios guardados.');
    await goto(`/solicitudes/${id}`);
  }
</script>

<svelte:head>
  <title>{titulo} · Inventario de servicios y solicitudes</title>
</svelte:head>

<div class="mx-auto box-border flex max-w-300 flex-col gap-6 p-8">
  <nav aria-label="Ruta" class="text-[13px] text-muted">
    {#if !departamento}
      <a href="/mis-solicitudes" class="text-primary hover:underline">Mis solicitudes</a>
    {/if}
    {#if solicitud}
      › <a href="/solicitudes/{id}" class="text-primary hover:underline">{solicitud.folio}</a>
    {/if}
  </nav>
  <h1 class="m-0 text-[26px] font-bold tracking-[-0.01em] text-ink">
    {titulo} {solicitud?.folio ?? ''}
  </h1>

  {#if error}
    <Alert tone="danger">{error}</Alert>
    <div><Button variant="secondary" onclick={() => void cargar(id)}>Reintentar</Button></div>
  {:else if !solicitud}
    <EsqueletoDetalle />
  {:else}
    {#key lectura}
      <AsistenteSolicitud
        captura={capturaDeEdicion(solicitud)}
        tarjetas={tarjetasDeEdicion(solicitud)}
        catalogos={solicitud.catalogos}
        proyectoBloqueado={solicitud.proyectoBloqueado}
        {guardar}
        hayCambios={(captura, tarjetas) => comparable(captura, tarjetas) !== original}
        confirmacion={{
          title: '¿Guardar los cambios?',
          description: departamento
            ? 'El programador verá la solicitud con estos datos.'
            : 'El departamento verá la solicitud con estos datos.',
          confirmLabel: 'Guardar',
          cancelLabel: 'Regresar',
        }}
        salida={{
          title: '¿Salir sin guardar los cambios?',
          description: 'Lo que cambiaste se perderá.',
          confirmLabel: 'Salir',
          cancelLabel: 'Seguir editando',
        }}
        destino="/solicitudes/{id}"
        {departamento}
        pedirCatalogos={async () => (await pedirEdicion(id)).catalogos}
        etiqueta="Guardar cambios"
        etiquetaEnviando="Guardando…"
      />
    {/key}
  {/if}
</div>
