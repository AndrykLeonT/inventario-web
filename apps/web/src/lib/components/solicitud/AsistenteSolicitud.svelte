<script lang="ts">
  import { untrack } from 'svelte';
  import type { CatalogosSolicitud } from '@inventario/shared';
  import { beforeNavigate, goto } from '$app/navigation';
  import { ApiError } from '#lib/api/client.ts';
  import { dialogs } from '#lib/feedback/dialogs.svelte.ts';
  import { pedirCatalogosSolicitud } from '#lib/solicitud-catalogos.ts';
  import { repartirErrores, type ErroresEnvio } from '#lib/solicitud-envio.ts';
  import type { CapturaDatosGenerales } from '#lib/solicitud-nueva.ts';
  import type { CapturaTarjeta } from '#lib/solicitud-tarjetas.ts';
  import DatosGeneralesForm from './DatosGeneralesForm.svelte';
  import ElementosSolicitados from './ElementosSolicitados.svelte';
  import Pasos from './Pasos.svelte';
  import RevisionSolicitud from './RevisionSolicitud.svelte';

  // The three steps of a solicitud, the same to create it (HU-20, HU-21) and to edit it (HU-24, D-139). What is captured
  // lives here until it is saved, so leaving with something changed asks first. The step 1 stays mounted while another
  // step is shown: nothing that was on its way is lost.
  interface Pregunta {
    title: string;
    description: string;
    confirmLabel: string;
    cancelLabel: string;
  }
  interface Props {
    captura: CapturaDatosGenerales;
    tarjetas?: CapturaTarjeta[];
    catalogos?: CatalogosSolicitud | undefined;
    proyectoBloqueado?: boolean;
    /** Throws `ApiError`; when it saves, the screen that uses this one decides what comes next. */
    guardar: (captura: CapturaDatosGenerales, tarjetas: CapturaTarjeta[]) => Promise<void>;
    hayCambios: (captura: CapturaDatosGenerales, tarjetas: CapturaTarjeta[]) => boolean;
    confirmacion: Pregunta;
    salida: Pregunta;
    /** Where «Cancelar» of the step 1 goes. */
    destino: string;
    etiqueta?: string;
    etiquetaEnviando?: string;
    /** What is added to an error that does not belong to a field. */
    ayudaError?: string;
    /** Who edits is the department (HU-53): without the texts that speak to the programador. */
    departamento?: boolean;
    /** How the lists are read again. */
    pedirCatalogos?: () => Promise<CatalogosSolicitud>;
  }

  let {
    captura: inicial,
    tarjetas: tarjetasIniciales = [],
    catalogos: catalogosIniciales,
    proyectoBloqueado = false,
    guardar,
    hayCambios,
    confirmacion,
    salida,
    destino,
    etiqueta,
    etiquetaEnviando,
    ayudaError = '',
    departamento = false,
    pedirCatalogos = pedirCatalogosSolicitud,
  }: Props = $props();

  let captura = $state(untrack(() => inicial));
  let tarjetas = $state<CapturaTarjeta[]>(untrack(() => tarjetasIniciales));
  let catalogos = $state.raw<CatalogosSolicitud | undefined>(untrack(() => catalogosIniciales));
  let errorCatalogos = $state<string | undefined>();
  let paso = $state(1);
  let enviando = $state(false);
  let errorEnvio = $state<string | undefined>();
  let erroresEnvio = $state.raw<ErroresEnvio | undefined>();

  /** To where the step changed (HT-30): forward comes from the right, back from the left. Nothing the first time. */
  let direccion = $state(0);
  let anterior = 1;
  $effect.pre(() => {
    const actual = paso;
    if (actual === anterior) return;
    direccion = actual > anterior ? 1 : -1;
    anterior = actual;
  });
  const entrada = $derived(direccion === 0 ? '' : direccion > 0 ? 'anim-paso-adelante' : 'anim-paso-atras');

  /** The person already said that they want to leave, or it was saved. */
  let saliendo = false;

  async function cargarCatalogos() {
    errorCatalogos = undefined;
    try {
      catalogos = await pedirCatalogos();
    } catch (error) {
      errorCatalogos = error instanceof ApiError ? error.message : 'No se pudieron cargar las listas.';
    }
  }

  /** The lists of the cards are asked once, when the step 2 is first opened. */
  function alPaso2() {
    paso = 2;
    if (!catalogos) void cargarCatalogos();
  }

  async function enviar() {
    const { confirmed } = await dialogs.confirm(confirmacion);
    if (!confirmed || enviando) return;
    enviando = true;
    errorEnvio = undefined;
    erroresEnvio = undefined;
    try {
      saliendo = true;
      await guardar(captura, tarjetas);
    } catch (error) {
      saliendo = false;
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
    errorEnvio = `${mensaje} ${ayudaError}`.trim();
  }

  beforeNavigate((navegacion) => {
    if (saliendo || !hayCambios(captura, tarjetas)) return;
    navegacion.cancel();
    // Closing or reloading the page: cancelling already makes the browser ask with its own dialog
    const otro = navegacion.to?.url;
    if (navegacion.type === 'leave' || !otro) return;
    void dialogs.confirm({ ...salida, tone: 'danger' }).then(({ confirmed }) => {
      if (!confirmed) return;
      saliendo = true;
      return goto(otro);
    });
  });
</script>

<Pasos actual={paso} />

<div hidden={paso !== 1} class={entrada}>
  <DatosGeneralesForm
    bind:captura
    erroresEnvio={erroresEnvio?.generales}
    {proyectoBloqueado}
    {departamento}
    onSiguiente={alPaso2}
    onCancelar={() => void goto(destino)}
  />
</div>

{#if paso === 2}
  <div class={entrada}>
    <ElementosSolicitados
      bind:tarjetas
      erroresEnvio={erroresEnvio?.tarjetas}
      {catalogos}
      {errorCatalogos}
      onReintentar={() => void cargarCatalogos()}
      onAnterior={() => (paso = 1)}
      onContinuar={() => (paso = 3)}
      {departamento}
    />
  </div>
{:else if paso === 3}
  <div class={entrada}>
    <RevisionSolicitud
      {captura}
      {tarjetas}
      {catalogos}
      {enviando}
      {etiqueta}
      {etiquetaEnviando}
      {departamento}
      error={errorEnvio}
      onEditar={(a) => (paso = a)}
      onEnviar={() => void enviar()}
    />
  </div>
{/if}
