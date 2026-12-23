<script lang="ts">
  import { untrack } from 'svelte';
  import EsqueletoDetalle from '#lib/components/detail/EsqueletoDetalle.svelte';
  import { ESTADOS_CERRADOS, type Rol, type SolicitudDetalle, type TarjetaDetalle } from '@inventario/shared';
  import { page } from '$app/state';
  import { ApiError } from '#lib/api/client.ts';
  import CampoDetalle from '#lib/components/detail/CampoDetalle.svelte';
  import DetalleAtencion from '#lib/components/solicitud/DetalleAtencion.svelte';
  import EstadoSolicitud from '#lib/components/solicitud/EstadoSolicitud.svelte';
  import Alert from '#lib/components/ui/Alert.svelte';
  import Button from '#lib/components/ui/Button.svelte';
  import { dialogs } from '#lib/feedback/dialogs.svelte.ts';
  import { toast } from '#lib/feedback/toast.svelte.ts';
  import { cancelarSolicitud, confirmacionDeCancelacion } from '#lib/solicitud-cancelacion.ts';
  import { pedirSolicitud } from '#lib/solicitud-detalle.ts';
  import { ETIQUETA_TIPO } from '#lib/solicitud-tarjetas.ts';

  // The detail of my solicitud (design Solicitud-Detalle, HU-23) with its history of states (HU-40), D-138. «Editar»
  // (HU-24) and «Cancelar solicitud» (HU-25) while it is not closed.
  const id = $derived(Number(page.params['id']));
  /** The department has its own screen for the same address (HU-54). */
  const rol = $derived(page.data?.['usuario']?.rol as Rol | undefined);
  const departamento = $derived(rol === 'trabajador' || rol === 'administrador');

  let solicitud = $state.raw<SolicitudDetalle | undefined>();
  let noExiste = $state(false);
  let error = $state<string | undefined>();
  let pedido = 0;

  async function cargar(registro: number) {
    const mio = ++pedido;
    // Reading the same one again keeps it on screen, so that the change of state is seen (HT-30, N5)
    if (untrack(() => solicitud?.id) !== registro) solicitud = undefined;
    noExiste = false;
    error = undefined;
    try {
      const respuesta = await pedirSolicitud(registro);
      if (mio === pedido) solicitud = respuesta;
    } catch (causa) {
      if (mio !== pedido) return;
      if (causa instanceof ApiError && causa.statusCode === 404) noExiste = true;
      else error = causa instanceof ApiError ? causa.message : 'No se pudo cargar la solicitud.';
    }
  }

  $effect(() => {
    if (!departamento) void cargar(id);
  });

  let cancelando = $state(false);

  /** Asks, cancels and reads it again, also after an error: the screen has to tell how it is now. */
  async function cancelar() {
    if (!solicitud || cancelando) return;
    const { id: registro, version, estado } = solicitud;
    const { confirmed, reason } = await dialogs.confirm(confirmacionDeCancelacion(estado));
    if (!confirmed) return;
    cancelando = true;
    try {
      await cancelarSolicitud(registro, version, reason);
      toast.success('Solicitud cancelada.');
    } catch (causa) {
      toast.error(
        causa instanceof ApiError
          ? (causa.fields?.['motivo'] ?? causa.message)
          : 'No se pudo cancelar la solicitud.',
      );
    } finally {
      cancelando = false;
    }
    await cargar(registro);
  }

  const dia = (fecha: string) => fecha.split('-').reverse().join('/');

  /** Why it is pendiente: the last time it went there. */
  const motivoPausa = $derived(
    solicitud?.estado === 'pendiente'
      ? solicitud.historial.findLast((e) => e.estado === 'pendiente')?.motivo
      : undefined,
  );

  const datos = $derived<[string, string | null][]>(
    solicitud
      ? [
          ['Proyecto', solicitud.proyecto ?? 'Proyecto no disponible'],
          ['Número de oficio', solicitud.numOficio],
          ['Fecha del oficio', solicitud.fechaOficio && dia(solicitud.fechaOficio)],
          ['Dependencia o entidad solicitante', solicitud.dependencia],
          ['Área', solicitud.area],
          ['Responsable', solicitud.responsable],
          ['Encargado', solicitud.encargado ?? 'Sin asignar'],
          ['Comentarios adicionales', solicitud.comentarios],
        ]
      : [],
  );

  function servidorEIp(t: TarjetaDetalle): [string, string] {
    if (!t.creado) return ['Aún sin asignar', 'Aún sin asignar'];
    if (!t.servicio) return ['No disponible', 'No disponible'];
    return [t.servicio.servidorVirtual ?? 'Sin servidor virtual', t.servicio.ip ?? 'Sin IP'];
  }
</script>

<svelte:head>
  {#if !departamento}
    <title>{solicitud?.folio ?? 'Mi solicitud'} · Inventario de servicios y solicitudes</title>
  {/if}
</svelte:head>

{#if departamento}
  <DetalleAtencion {id} rol={rol!} />
{:else}

<div class="mx-auto flex max-w-300 flex-col gap-6 p-8">
  <nav aria-label="Ruta" class="text-[13px] text-muted">
    <a href="/mis-solicitudes" class="text-primary hover:underline">Mis solicitudes</a>
    {#if solicitud}› {solicitud.folio}{/if}
  </nav>

  {#if noExiste}
    <div class="rounded-lg border border-line bg-white px-6 py-12 text-center">
      <h1 class="m-0 text-xl font-semibold text-ink">Registro no encontrado</h1>
      <p class="mt-2 mb-0 text-[13px] text-muted">Esa solicitud no existe.</p>
    </div>
  {:else if error}
    <Alert tone="danger">{error}</Alert>
    <div><Button variant="secondary" onclick={() => void cargar(id)}>Reintentar</Button></div>
  {:else if !solicitud}
    <EsqueletoDetalle />
  {:else}
    <div class="anim-contenido-llega flex flex-col gap-6">
    {#if motivoPausa}
      <Alert tone="warning">Solicitud en pausa. Motivo: {motivoPausa}</Alert>
    {/if}

    <div class="flex flex-wrap items-center gap-3">
      <h1 class="m-0 text-[26px] font-bold tracking-[-0.01em] text-ink">{solicitud.folio}</h1>
      <EstadoSolicitud estado={solicitud.estado} />
      {#if solicitud.cerradaEl}
        <span class="text-[13px] text-muted">Cerrada el {dia(solicitud.cerradaEl)}</span>
      {/if}
      {#if !ESTADOS_CERRADOS.includes(solicitud.estado)}
        <span class="ml-auto"></span>
        <Button variant="secondary" disabled={cancelando} onclick={() => void cancelar()}>
          Cancelar solicitud
        </Button>
        <a
          href="/solicitudes/{solicitud.id}/editar"
          class="inline-flex h-9 items-center rounded-md bg-primary px-4 text-[13px] font-medium text-white hover:bg-accent"
        >
          Editar
        </a>
      {/if}
    </div>

    <section class="rounded-lg border border-line bg-white p-6" aria-label="Datos generales">
      <h2 class="mt-0 mb-4 text-lg font-semibold text-ink">Datos generales</h2>
      <dl class="m-0 grid grid-cols-2 gap-x-6 gap-y-4">
        {#each datos as [etiqueta, valor] (etiqueta)}
          <CampoDetalle {etiqueta} valor={valor || '—'} vacio={!valor} sencillo />
        {/each}
      </dl>
    </section>

    <section class="rounded-lg border border-line bg-white p-6" aria-label="Elementos solicitados">
      <h2 class="mt-0 mb-4 text-lg font-semibold text-ink">Elementos solicitados</h2>
      <div class="overflow-x-auto">
        <table class="w-full border-collapse text-[13px]">
          <thead class="bg-sidebar text-left text-primary">
            <tr class="border-b border-line">
              {#each ['Tipo', 'Nombre', 'Estado', 'Servidor virtual asignado', 'IP asignada'] as titulo (titulo)}
                <th scope="col" class="px-3 py-2 text-xs font-semibold">{titulo}</th>
              {/each}
            </tr>
          </thead>
          <tbody class="text-ink">
            {#each solicitud.tarjetas as tarjeta (tarjeta.id)}
              {@const [servidor, ip] = servidorEIp(tarjeta)}
              <tr class="h-11 border-b border-line last:border-0">
                <td class="px-3 py-2 whitespace-nowrap">{ETIQUETA_TIPO[tarjeta.tipo]}</td>
                <td class="px-3 py-2 break-words">{tarjeta.nombre}</td>
                <td class="px-3 py-2 whitespace-nowrap">{tarjeta.creado ? 'Creado' : 'Sin crear'}</td>
                <td class="px-3 py-2 break-words">{servidor}</td>
                <td class="px-3 py-2">{ip}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    </section>

    <section class="rounded-lg border border-line bg-white p-6" aria-label="Historial de estados">
      <h2 class="mt-0 mb-4 text-lg font-semibold text-ink">Historial de estados</h2>
      <ol class="m-0 flex list-none flex-col gap-3 p-0">
        {#each solicitud.historial as evento (evento.id)}
          <li class="flex flex-wrap items-center gap-3 text-[13px] text-ink">
            {#if evento.estado}
              <EstadoSolicitud estado={evento.estado} />
            {:else}
              <span class="font-medium">Editada</span>
            {/if}
            <span class="text-muted">{dia(evento.fecha)}</span>
            {#if evento.motivo}<span class="break-words">Motivo: {evento.motivo}</span>{/if}
          </li>
        {/each}
      </ol>
    </section>
    </div>
  {/if}
</div>
{/if}
