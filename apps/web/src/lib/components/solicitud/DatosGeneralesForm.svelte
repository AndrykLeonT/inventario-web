<script lang="ts">
  import { untrack } from 'svelte';
  import {
    COMENTARIOS_MAX,
    NUM_OFICIO_MAX,
    SOLICITUD_TEXTO_MAX,
    validarDatosGenerales,
    type ErroresDatosGenerales,
  } from '@inventario/shared';
  import { api, type ApiClient } from '#lib/api/client.ts';
  import { aDatosGenerales, type CapturaDatosGenerales } from '#lib/solicitud-nueva.ts';
  import Button from '../ui/Button.svelte';
  import Datalist from '../ui/Datalist.svelte';
  import FormField from '../ui/FormField.svelte';
  import Input from '../ui/Input.svelte';
  import Textarea from '../ui/Textarea.svelte';

  // Step 1 of a solicitud: general data and proyecto (design Solicitud-Paso1, HU-20, D-133). Proyecto, dependencia and
  // área are chosen among the existing ones or written: what does not exist stays as text, nothing is added to a
  // catalog (D-87, D-90). A text that is exactly an existing record selects it, so that it is not asked as a new one.
  interface Props {
    captura: CapturaDatosGenerales;
    onSiguiente: () => void;
    onCancelar: () => void;
    cliente?: ApiClient;
    /** What the API refused when it was sent. */
    erroresEnvio?: ErroresDatosGenerales | undefined;
    /** Its proyecto was already created (HU-24). */
    proyectoBloqueado?: boolean;
    departamento?: boolean;
  }

  let { captura = $bindable(), onSiguiente, onCancelar, cliente = api, erroresEnvio, proyectoBloqueado =
    false, departamento = false }: Props = $props();

  let errores = $state<ErroresDatosGenerales>({});

  $effect(() => {
    const recibidos = erroresEnvio;
    if (recibidos) errores = recibidos;
  });

  const hayDependencia = $derived(captura.dependenciaTexto.trim() !== '');

  // An área that was chosen belongs to one dependencia: with another one (or none) it is not valid anymore. A written
  // one stays while there is a dependencia.
  let dependenciaPrevia = untrack(() => captura.dependencia?.id ?? null);
  $effect(() => {
    const actual = captura.dependencia?.id ?? null;
    const hay = hayDependencia;
    untrack(() => {
      if (!hay || (actual !== dependenciaPrevia && captura.area !== null)) {
        captura.areaTexto = '';
        captura.area = null;
      }
      dependenciaPrevia = actual;
    });
  });

  function siguiente(event: SubmitEvent) {
    event.preventDefault();
    errores = validarDatosGenerales(aDatosGenerales(captura));
    if (Object.keys(errores).length === 0) onSiguiente();
  }
</script>

<form
  onsubmit={siguiente}
  novalidate
  class="box-border flex w-full flex-col gap-6 rounded-lg border border-line bg-white p-8"
>
  <h2 class="m-0 text-lg font-semibold text-ink">Datos generales y proyecto</h2>

  <div class="grid grid-cols-[repeat(auto-fit,minmax(280px,1fr))] items-start gap-x-6 gap-y-5">
    <FormField
      id="num-oficio"
      label="Número de oficio"
      required
      error={errores.numOficio}
      hint="Número del oficio de la otra plataforma, por ejemplo OF-0412/2026"
    >
      {#snippet control(field)}
        <Input {...field} bind:value={captura.numOficio} maxlength={NUM_OFICIO_MAX} />
      {/snippet}
    </FormField>

    <FormField id="fecha-oficio" label="Fecha del oficio" error={errores.fechaOficio}>
      {#snippet control(field)}
        <Input {...field} type="date" bind:value={captura.fechaOficio} />
      {/snippet}
    </FormField>

    <FormField
      id="dependencia"
      label="Dependencia o entidad solicitante"
      required
      error={errores.dependencia}
      hint={departamento
        ? 'Si no está en la lista, queda como texto.'
        : 'Si no está en la lista, escríbela: el DBA decide si la agrega.'}
    >
      {#snippet control(field)}
        <Datalist
          {...field}
          entidad="dependencia"
          bind:value={captura.dependenciaTexto}
          bind:seleccion={captura.dependencia}
          elegirExacto
          maxlength={SOLICITUD_TEXTO_MAX}
          {cliente}
        />
      {/snippet}
    </FormField>

    <FormField
      id="area"
      label="Área"
      error={errores.area}
      hint={hayDependencia
        ? 'Sugerencias filtradas por la dependencia elegida.'
        : 'Elige primero una dependencia'}
    >
      {#snippet control(field)}
        <Datalist
          {...field}
          entidad="area"
          dependenciaId={captura.dependencia?.id ?? undefined}
          bind:value={captura.areaTexto}
          bind:seleccion={captura.area}
          elegirExacto
          disabled={!hayDependencia}
          maxlength={SOLICITUD_TEXTO_MAX}
          {cliente}
        />
      {/snippet}
    </FormField>

    <FormField id="responsable" label="Responsable" required error={errores.responsable}>
      {#snippet control(field)}
        <Input {...field} bind:value={captura.responsable} maxlength={SOLICITUD_TEXTO_MAX} />
      {/snippet}
    </FormField>

    <div>
      <FormField
        id="proyecto"
        label="Proyecto"
        required
        error={errores.proyecto}
        hint={proyectoBloqueado ? 'El proyecto ya se creó: no se puede cambiar.' : undefined}
      >
        {#snippet control(field)}
          <Datalist
            {...field}
            entidad="proyecto"
            bind:value={captura.proyectoTexto}
            bind:seleccion={captura.proyecto}
            elegirExacto
            disabled={proyectoBloqueado}
            maxlength={SOLICITUD_TEXTO_MAX}
            {cliente}
          />
        {/snippet}
      </FormField>
      {#if captura.proyectoTexto.trim() !== ''}
        <p
          class="mt-2 mb-0 inline-block rounded-full border border-line bg-sidebar px-3 py-1 text-xs font-medium text-primary"
          data-testid="tipo-proyecto"
        >
          {captura.proyecto ? 'Proyecto existente' : 'Se creará un proyecto nuevo'}
        </p>
      {/if}
    </div>
  </div>

  <FormField
    id="comentarios"
    label="Comentarios adicionales"
    error={errores.comentarios}
    hint="Si necesitas un servidor nuevo, indícalo aquí. {captura.comentarios.length} / {COMENTARIOS_MAX}"
  >
    {#snippet control(field)}
      <Textarea {...field} bind:value={captura.comentarios} rows={4} maxlength={COMENTARIOS_MAX} />
    {/snippet}
  </FormField>

  <div class="flex justify-end gap-2 pt-1">
    <Button variant="secondary" onclick={onCancelar}>Cancelar</Button>
    <Button type="submit">Siguiente</Button>
  </div>
</form>
