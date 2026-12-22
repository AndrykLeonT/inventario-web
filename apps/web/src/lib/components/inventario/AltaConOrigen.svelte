<script lang="ts">
  import type { Snippet } from 'svelte';
  import { onMount } from 'svelte';
  import {
    NOTAS_MAX,
    type EntidadConOrigen,
    type OrigenAlta,
    type ValoresEdicion,
    type SolicitudParaCrear,
  } from '@inventario/shared';
  import { ApiError } from '#lib/api/client.ts';
  import Alert from '#lib/components/ui/Alert.svelte';
  import FormField from '#lib/components/ui/FormField.svelte';
  import Select from '#lib/components/ui/Select.svelte';
  import Textarea from '#lib/components/ui/Textarea.svelte';
  import { pedirParaCrear } from '#lib/solicitud-creacion.ts';

  // «¿Fue creada/o para cumplir con una solicitud?» (HU-44.2, D-146), above the form of a proyecto or a servicio. With
  // «Sí» the form starts with what was asked (and starts over if another one is chosen); with «No», a free reason.
  // Coming from the detail of a solicitud (HU-30.1) it is already chosen.
  export interface Origen {
    origen?: OrigenAlta;
    motivoCreacion?: string;
  }

  interface Props {
    entidad: EntidadConOrigen;
    /** From the address: route A. */
    solicitudId?: number | undefined;
    tarjetaId?: number | undefined;
    /** The form; `extra` is what goes with its data when it is saved. */
    children: Snippet<[ValoresEdicion | undefined, () => Origen]>;
  }

  let { entidad, solicitudId, tarjetaId, children }: Props = $props();

  let solicitudes = $state.raw<SolicitudParaCrear[]>([]);
  let cargando = $state(true);
  let error = $state<string | undefined>();
  let para = $state('no');
  let solicitudElegida = $state('');
  let tarjetaElegida = $state('');
  let motivo = $state('');

  const solicitud = $derived(solicitudes.find((s) => String(s.id) === solicitudElegida));
  const opcion = $derived(
    para === 'si'
      ? entidad === 'proyecto'
        ? solicitud?.opciones[0]
        : solicitud?.opciones.find((o) => String(o.tarjetaId) === tarjetaElegida)
      : undefined,
  );
  const clave = $derived(opcion ? `${solicitud!.id}-${opcion.tarjetaId}` : 'libre');
  const dia = (fecha: string) => fecha.split('-').reverse().join('/');

  onMount(async () => {
    try {
      solicitudes = await pedirParaCrear(entidad);
      if (solicitudId) {
        const pedida = solicitudes.find((s) => s.id === solicitudId);
        const hay = pedida?.opciones.some((o) => o.tarjetaId === (tarjetaId ?? null));
        if (hay) {
          para = 'si';
          solicitudElegida = String(solicitudId);
          tarjetaElegida = tarjetaId ? String(tarjetaId) : '';
        } else error = 'Eso que pide la solicitud ya no está por crear.';
      }
    } catch (causa) {
      error = causa instanceof ApiError ? causa.message : 'No se pudieron cargar las solicitudes.';
    } finally {
      cargando = false;
    }
  });

  /** What goes with the data of the form; throws if «Sí» has nothing chosen. */
  function extra(): Origen {
    if (para === 'no') return motivo.trim() ? { motivoCreacion: motivo.trim() } : {};
    if (!opcion) throw new ApiError(400, 'invalid_request', 'Elige la solicitud y la tarjeta.');
    return {
      origen: {
        solicitudId: solicitud!.id,
        ...(opcion.tarjetaId !== null && { tarjetaId: opcion.tarjetaId }),
      },
    };
  }
</script>

<section class="flex flex-col gap-4 rounded-lg border border-line bg-white p-6" aria-label="Origen">
  {#if error}<Alert tone="danger">{error}</Alert>{/if}
  <div class="grid grid-cols-[repeat(auto-fit,minmax(260px,1fr))] items-start gap-4">
    <FormField
      id="para-solicitud"
      label="¿Fue {entidad === 'proyecto' ? 'creado' : 'creada'} para cumplir con una solicitud?"
    >
      {#snippet control(field)}
        <Select {...field} bind:value={para}>
          <option value="no">No</option>
          <option value="si">Sí</option>
        </Select>
      {/snippet}
    </FormField>
    {#if para === 'si'}
      <FormField id="solicitud" label="Solicitud" required hint="Las que están En curso.">
        {#snippet control(field)}
          <Select {...field} bind:value={solicitudElegida} onchange={() => (tarjetaElegida = '')}>
            <option value="">Elige una solicitud</option>
            {#each solicitudes as s (s.id)}
              <option value={String(s.id)}>{s.folio}</option>
            {/each}
          </Select>
        {/snippet}
      </FormField>
      {#if entidad !== 'proyecto' && solicitud && solicitud.opciones.length > 0}
        <FormField id="tarjeta" label="Tarjeta" required>
          {#snippet control(field)}
            <Select {...field} bind:value={tarjetaElegida}>
              <option value="">Elige lo que pidió</option>
              {#each solicitud.opciones as o (o.tarjetaId)}
                <option value={String(o.tarjetaId)}>{o.nombre}</option>
              {/each}
            </Select>
          {/snippet}
        </FormField>
      {/if}
    {/if}
  </div>

  {#if para === 'si'}
    {#if !cargando && solicitudes.length === 0}
      <p class="m-0 text-[13px] text-muted">No tienes solicitudes En curso que pidan esto.</p>
    {:else if solicitud?.aviso}
      <Alert tone="warning">{solicitud.aviso}</Alert>
    {:else if opcion?.fechaVencimiento}
      <p class="m-0 text-[13px] text-muted">
        El formulario trae el vencimiento que pidió la solicitud: {dia(opcion.fechaVencimiento)}.
      </p>
    {:else if opcion?.vencimientoPasado}
      <Alert tone="warning">La fecha de vencimiento que se pidió ya pasó: quedará indefinido.</Alert>
    {/if}
  {:else}
    <FormField id="motivo-creacion" label="Motivo de creación">
      {#snippet control(field)}
        <Textarea {...field} bind:value={motivo} rows={2} maxlength={NOTAS_MAX} />
      {/snippet}
    </FormField>
  {/if}
</section>

{#key clave}
  {@render children(opcion?.prellenado, extra)}
{/key}
