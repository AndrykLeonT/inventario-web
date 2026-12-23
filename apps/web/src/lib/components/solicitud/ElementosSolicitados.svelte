<script lang="ts">
  import { tick, untrack } from 'svelte';
  import { SvelteSet } from 'svelte/reactivity';
  import { esperar, prefiereMenosMovimiento } from '#lib/animaciones.ts';
  import {
    MENSAJE_SIN_TARJETAS,
    TIPOS_TARJETA,
    type CatalogosSolicitud,
    type TipoTarjeta,
  } from '@inventario/shared';
  import { api, type ApiClient } from '#lib/api/client.ts';
  import { dialogs } from '#lib/feedback/dialogs.svelte.ts';
  import {
    erroresDeTarjeta,
    faltaConfiguracion,
    tarjetaNueva,
    tieneDatos,
    type CapturaTarjeta,
  } from '#lib/solicitud-tarjetas.ts';
  import Alert from '../ui/Alert.svelte';
  import Button from '../ui/Button.svelte';
  import TarjetaServicio from './TarjetaServicio.svelte';

  // Step 2 of a solicitud (HU-21.2): the servicios that are asked. Only aplicaciones, APIs and bases de datos (D-87).
  interface Props {
    tarjetas: CapturaTarjeta[];
    catalogos: CatalogosSolicitud | undefined;
    /** The catalogs could not be read; the cards can be filled without them. */
    errorCatalogos?: string | undefined;
    onReintentar: () => void;
    onAnterior: () => void;
    onContinuar: () => void;
    cliente?: ApiClient;
    /** What the API refused when it was sent, by the `clave` of each card. */
    erroresEnvio?: Record<number, Record<string, string>> | undefined;
    /** The department does not leave the configuration to itself (HU-53). */
    departamento?: boolean;
  }

  let {
    tarjetas = $bindable(),
    catalogos,
    errorCatalogos,
    onReintentar,
    onAnterior,
    onContinuar,
    cliente = api,
    erroresEnvio,
    departamento = false,
  }: Props = $props();

  const AGREGAR: Record<TipoTarjeta, string> = {
    aplicacion: 'Agregar aplicación',
    api: 'Agregar API',
    base_datos: 'Agregar base de datos',
  };

  let errores = $state<Record<number, Record<string, string>>>(untrack(() => erroresEnvio ?? {}));
  let sinTarjetas = $state(false);

  /** Only the cards that the person adds come in with an animation (HT-30, point 10). */
  const nuevas = new SvelteSet<number>();
  let saliendo = $state<number>();
  let raiz = $state<HTMLElement>();

  function agregar(tipo: TipoTarjeta) {
    sinTarjetas = false;
    const clave = Math.max(0, ...tarjetas.map((t) => t.clave)) + 1;
    nuevas.add(clave);
    tarjetas.push(tarjetaNueva(clave, tipo));
  }

  async function quitar(tarjeta: CapturaTarjeta) {
    if (tieneDatos(tarjeta)) {
      const { confirmed } = await dialogs.confirm({
        title: '¿Quitar este servicio de la solicitud?',
        description: 'Lo que capturaste en él se perderá.',
        confirmLabel: 'Quitar',
        tone: 'danger',
      });
      if (!confirmed) return;
    }
    const indice = tarjetas.findIndex((t) => t.clave === tarjeta.clave);
    if (!prefiereMenosMovimiento()) {
      saliendo = tarjeta.clave;
      await esperar(150);
      saliendo = undefined;
    }
    tarjetas = tarjetas.filter((t) => t.clave !== tarjeta.clave);
    // The focus goes to the card that took its place or, without one, to the first «Agregar…»
    await tick();
    const siguiente = raiz?.querySelectorAll<HTMLElement>('[data-hueco]')[indice];
    (siguiente ?? raiz?.querySelector<HTMLElement>('[data-agregar] button'))?.focus();
  }

  async function continuar() {
    sinTarjetas = tarjetas.length === 0;
    errores = Object.fromEntries(tarjetas.map((t) => [t.clave, erroresDeTarjeta(t)]));
    if (sinTarjetas || Object.values(errores).some((e) => Object.keys(e).length > 0)) return;

    const sinConfigurar = tarjetas.filter(
      (t) => !t.creada && faltaConfiguracion(t) && !t.restoACargoDelDba,
    );
    if (!departamento && sinConfigurar.length > 0) {
      const nombres = sinConfigurar.map((t) => `«${t.nombre.trim()}»`).join(', ');
      const { confirmed } = await dialogs.confirm({
        title: '¿Necesitas llenar el resto del formulario?',
        description: `En ${nombres} falta el motor o la versión del motor. Si no los necesitas, el departamento decidirá el resto de la configuración y se agregará una nota a tu solicitud.`,
        confirmLabel: 'No, dejo el resto en manos del DBA',
        cancelLabel: 'Sí, necesito llenarlo',
      });
      if (!confirmed) return;
      for (const tarjeta of sinConfigurar) tarjeta.restoACargoDelDba = true;
    }
    onContinuar();
  }
</script>

<div bind:this={raiz} class="flex flex-col gap-5">
  <h2 class="m-0 text-lg font-semibold text-ink">Elementos solicitados</h2>

  {#if errorCatalogos}
    <Alert tone="danger">{errorCatalogos}</Alert>
    <div><Button variant="secondary" onclick={onReintentar}>Reintentar</Button></div>
  {/if}

  <div data-agregar class="flex flex-wrap gap-2">
    {#each TIPOS_TARJETA as tipo (tipo)}
      <Button variant="secondary" onclick={() => agregar(tipo)}>{AGREGAR[tipo]}</Button>
    {/each}
  </div>

  {#if sinTarjetas}<Alert tone="danger">{MENSAJE_SIN_TARJETAS}</Alert>{/if}

  {#if tarjetas.length === 0}
    <p
      class="m-0 rounded-lg border border-dashed border-line bg-white px-6 py-10 text-center text-sm text-muted"
    >
      Agrega al menos un elemento para continuar
    </p>
  {/if}

  {#each tarjetas as tarjeta, i (tarjeta.clave)}
    <!-- The class goes away when the entry ends: left on, it would keep the lists of a card under the next one. -->
    <div
      data-hueco
      tabindex="-1"
      class={[
        nuevas.has(tarjeta.clave) && 'anim-tarjeta-servicio-entra',
        saliendo === tarjeta.clave && 'anim-tarjeta-servicio-sale',
      ]}
      onanimationend={(evento) => {
        if (evento.target === evento.currentTarget) nuevas.delete(tarjeta.clave);
      }}
    >
      <TarjetaServicio
        bind:tarjeta={tarjetas[i]!}
        {catalogos}
        errores={errores[tarjeta.clave] ?? {}}
        onQuitar={() => void quitar(tarjeta)}
        {cliente}
      />
    </div>
  {/each}

  <div class="flex justify-end gap-2">
    <Button variant="secondary" onclick={onAnterior}>Regresar</Button>
    <Button onclick={() => void continuar()}>Continuar</Button>
  </div>
</div>
