<script lang="ts">
  import { untrack } from 'svelte';
  import type { SolicitudCreada } from '@inventario/shared';
  import { beforeNavigate, goto } from '$app/navigation';
  import AsistenteSolicitud from '#lib/components/solicitud/AsistenteSolicitud.svelte';
  import SolicitudEnviada from '#lib/components/solicitud/SolicitudEnviada.svelte';
  import { armarSolicitud, enviarSolicitud } from '#lib/solicitud-envio.ts';
  import { capturaInicial, hayCaptura, type CapturaDatosGenerales } from '#lib/solicitud-nueva.ts';
  import type { CapturaTarjeta } from '#lib/solicitud-tarjetas.ts';
  import type { PageData } from './$types';

  // "Nueva solicitud" (HU-20, HU-21): the programador only (the layout answers 403 to the others).
  let { data }: { data: PageData } = $props();

  const responsable = untrack(() => data.usuario.nombre);
  // Made once per capture: sending it again, after an error or a cut connection, does not create another (D-136)
  let claveEnvio = $state(crypto.randomUUID());
  let enviada = $state<SolicitudCreada | undefined>();

  async function enviar(captura: CapturaDatosGenerales, tarjetas: CapturaTarjeta[]) {
    enviada = await enviarSolicitud(armarSolicitud(claveEnvio, captura, tarjetas));
  }

  /** «Nueva solicitud» of the menu, on the screen of the one just sent: it starts over. */
  beforeNavigate((navegacion) => {
    if (enviada && navegacion.to?.url.pathname.endsWith('/solicitudes/nueva')) {
      claveEnvio = crypto.randomUUID();
      enviada = undefined;
    }
  });
</script>

<svelte:head>
  <title>Nueva solicitud · Inventario de servicios y solicitudes</title>
</svelte:head>

<div class="mx-auto box-border flex max-w-300 flex-col gap-6 p-8">
  <h1 class="m-0 text-[26px] font-bold tracking-[-0.01em] text-ink">Nueva solicitud</h1>
  {#if enviada}
    <SolicitudEnviada
      solicitud={enviada}
      onIr={() => void goto('/mis-solicitudes')}
      onVer={() => void goto(`/solicitudes/${enviada!.id}`)}
    />
  {:else}
    {#key claveEnvio}
      <AsistenteSolicitud
        captura={capturaInicial(responsable)}
        guardar={enviar}
        hayCambios={(captura, tarjetas) => tarjetas.length > 0 || hayCaptura(captura, responsable)}
        confirmacion={{
          title: '¿Enviar la solicitud?',
          description:
            'El departamento la recibirá y podrás ver su avance en Mis solicitudes. Podrás editarla o cancelarla mientras no esté finalizada.',
          confirmLabel: 'Enviar',
          cancelLabel: 'Regresar',
        }}
        salida={{
          title: '¿Salir sin enviar la solicitud?',
          description: 'Lo que capturaste se perderá.',
          confirmLabel: 'Salir',
          cancelLabel: 'Seguir capturando',
        }}
        destino="/mis-solicitudes"
        ayudaError="Puedes volver a enviarla desde esta pantalla: no se creará dos veces."
      />
    {/key}
  {/if}
</div>
