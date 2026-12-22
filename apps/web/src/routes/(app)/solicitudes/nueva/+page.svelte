<script lang="ts">
  import { untrack } from 'svelte';
  import type { CatalogosSolicitud, SolicitudCreada } from '@inventario/shared';
  import { beforeNavigate, goto } from '$app/navigation';
  import { ApiError } from '#lib/api/client.ts';
  import DatosGeneralesForm from '#lib/components/solicitud/DatosGeneralesForm.svelte';
  import ElementosSolicitados from '#lib/components/solicitud/ElementosSolicitados.svelte';
  import RevisionSolicitud from '#lib/components/solicitud/RevisionSolicitud.svelte';
  import SolicitudEnviada from '#lib/components/solicitud/SolicitudEnviada.svelte';
  import Pasos from '#lib/components/solicitud/Pasos.svelte';
  import { dialogs } from '#lib/feedback/dialogs.svelte.ts';
  import { pedirCatalogosSolicitud } from '#lib/solicitud-catalogos.ts';
  import {
    armarSolicitud,
    enviarSolicitud,
    repartirErrores,
    type ErroresEnvio,
  } from '#lib/solicitud-envio.ts';
  import { capturaInicial, hayCaptura } from '#lib/solicitud-nueva.ts';
  import type { CapturaTarjeta } from '#lib/solicitud-tarjetas.ts';
  import type { PageData } from './$types';

  // "Nueva solicitud" (HU-20): the programador only (the layout answers 403 to the others). What is captured lives
  // here until it is sent (HU-21), so leaving with something written asks first. The step 1 stays mounted while another
  // step is shown: nothing that was on its way is lost.
  let { data }: { data: PageData } = $props();

  const responsable = untrack(() => data.usuario.nombre);
  let captura = $state(capturaInicial(responsable));
  let paso = $state(1);
  let tarjetas = $state<CapturaTarjeta[]>([]);
  let catalogos = $state<CatalogosSolicitud | undefined>();
  let errorCatalogos = $state<string | undefined>();

  /** The lists of the cards are asked once, when the step 2 is first opened. */
  async function cargarCatalogos() {
    errorCatalogos = undefined;
    try {
      catalogos = await pedirCatalogosSolicitud();
    } catch (error) {
      errorCatalogos = error instanceof ApiError ? error.message : 'No se pudieron cargar las listas.';
    }
  }

  function alPaso2() {
    paso = 2;
    if (!catalogos) void cargarCatalogos();
  }
  // Made once per capture: sending it again, after an error or a cut connection, does not create another (D-136)
  let claveEnvio = crypto.randomUUID();
  let enviando = $state(false);
  let errorEnvio = $state<string | undefined>();
  let erroresEnvio = $state.raw<ErroresEnvio | undefined>();
  let enviada = $state<SolicitudCreada | undefined>();

  async function enviar() {
    const { confirmed } = await dialogs.confirm({
      title: '¿Enviar la solicitud?',
      description:
        'El departamento la recibirá y podrás ver su avance en Mis solicitudes. Podrás editarla o cancelarla mientras no esté finalizada.',
      confirmLabel: 'Enviar',
      cancelLabel: 'Regresar',
    });
    if (!confirmed || enviando) return;
    enviando = true;
    errorEnvio = undefined;
    erroresEnvio = undefined;
    try {
      enviada = await enviarSolicitud(armarSolicitud(claveEnvio, captura, tarjetas));
    } catch (error) {
      alFallar(error);
    } finally {
      enviando = false;
    }
  }

  /** A refused field is shown in its step; anything else stays in the review, with what was captured. */
  function alFallar(error: unknown) {
    const fields = error instanceof ApiError ? error.fields : undefined;
    if (fields) {
      const repartidos = repartirErrores(fields, tarjetas);
      const enPaso1 = Object.keys(repartidos.generales).length > 0;
      if (enPaso1 || Object.keys(repartidos.tarjetas).length > 0) {
        erroresEnvio = repartidos;
        paso = enPaso1 ? 1 : 2;
        // A value of a list may have been deactivated meanwhile
        void cargarCatalogos();
        return;
      }
    }
    const mensaje = error instanceof ApiError ? error.message : 'No se pudo enviar la solicitud.';
    errorEnvio = `${mensaje} Puedes volver a enviarla desde esta pantalla: no se creará dos veces.`;
  }

  /** «Nueva solicitud» of the menu, on the screen of the one just sent: it starts over. */
  function empezarDeNuevo() {
    captura = capturaInicial(responsable);
    tarjetas = [];
    claveEnvio = crypto.randomUUID();
    errorEnvio = undefined;
    erroresEnvio = undefined;
    enviada = undefined;
    paso = 1;
  }

  /** The person already said that they want to leave. */
  let saliendo = false;

  beforeNavigate((navegacion) => {
    if (enviada) {
      if (navegacion.to?.url.pathname.endsWith('/solicitudes/nueva')) empezarDeNuevo();
      return;
    }
    if (saliendo || (tarjetas.length === 0 && !hayCaptura(captura, responsable))) return;
    navegacion.cancel();
    // Closing or reloading the page: cancelling already makes the browser ask with its own dialog
    const destino = navegacion.to?.url;
    if (navegacion.type === 'leave' || !destino) return;
    void dialogs
      .confirm({
        title: '¿Salir sin enviar la solicitud?',
        description: 'Lo que capturaste se perderá.',
        confirmLabel: 'Salir',
        cancelLabel: 'Seguir capturando',
        tone: 'danger',
      })
      .then(({ confirmed }) => {
        if (!confirmed) return;
        saliendo = true;
        return goto(destino);
      });
  });
</script>

<svelte:head>
  <title>Nueva solicitud · Inventario de servicios y solicitudes</title>
</svelte:head>

<div class="mx-auto box-border flex max-w-300 flex-col gap-6 p-8">
  <h1 class="m-0 text-[26px] font-bold tracking-[-0.01em] text-ink">Nueva solicitud</h1>
  {#if !enviada}<Pasos actual={paso} />{/if}

  <div hidden={paso !== 1 || enviada !== undefined}>
    <DatosGeneralesForm
      bind:captura
      erroresEnvio={erroresEnvio?.generales}
      onSiguiente={alPaso2}
      onCancelar={() => void goto('/mis-solicitudes')}
    />
  </div>

  {#if enviada}
    <SolicitudEnviada solicitud={enviada} onIr={() => void goto('/mis-solicitudes')} />
  {:else if paso === 2}
    <ElementosSolicitados
      bind:tarjetas
      erroresEnvio={erroresEnvio?.tarjetas}
      {catalogos}
      {errorCatalogos}
      onReintentar={() => void cargarCatalogos()}
      onAnterior={() => (paso = 1)}
      onContinuar={() => (paso = 3)}
    />
  {:else if paso === 3}
    <RevisionSolicitud
      {captura}
      {tarjetas}
      {catalogos}
      {enviando}
      error={errorEnvio}
      onEditar={(destino) => (paso = destino)}
      onEnviar={() => void enviar()}
    />
  {/if}
</div>
