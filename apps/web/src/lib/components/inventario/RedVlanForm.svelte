<script lang="ts">
  import {
    CIDR_MAX,
    DESCRIPCION_MAX,
    IPV4_MAX,
    NOMBRE_REGISTRO_MAX,
    NOTAS_MAX,
    normalizarTexto,
    validarDescripcion,
    validarNombreForti,
    validarNombreRegistro,
    validarNotas,
    validarVencimiento,
    validarPuertaEnlace,
    validarSegmentoCidr,
    type AltaRedInput,
    type AltaVlanInput,
    type EntidadAlta,
    type ValorCatalogoAlta,
    type Sugerencia,
    type ValoresEdicion,
  } from '@inventario/shared';
  import { untrack } from 'svelte';
  import { ApiError, api, type ApiClient } from '#lib/api/client.ts';
  import { elegidoInicial, sinoInicial, textoInicial } from '#lib/edicion.ts';
  import { pedirDetalle } from '#lib/detalle.ts';
  import Alert from '../ui/Alert.svelte';
  import FechaVencimiento from './FechaVencimiento.svelte';
  import Button from '../ui/Button.svelte';
  import Datalist from '../ui/Datalist.svelte';
  import FormField from '../ui/FormField.svelte';
  import Input from '../ui/Input.svelte';
  import Select from '../ui/Select.svelte';
  import Textarea from '../ui/Textarea.svelte';

  // The form of a red or a VLAN (design Inv-Form-Red, Inv-Form-Vlan, HU-07, D-121): the new one. It only collects and
  // shows; calling the API is the business of the screen. The forti is one that exists or a name that is added to the
  // catalog when saving (HU-06). In a VLAN, choosing the red brings its forti and, if the person then picks another
  // one, a notice says so; it does not stop the save.
  interface Props {
    entidad: 'red' | 'vlan';
    /** Saves. It throws `ApiError`; its `fields` say which field is wrong. */
    onSubmit: (datos: AltaRedInput | AltaVlanInput) => Promise<void>;
    onCancel: () => void;
    cliente?: ApiClient;
    /** Editing (HU-49): what the form starts with; without it, it is the alta. «¿…activo?» is not asked: Activar o Inactivar changes it. */
    inicial?: ValoresEdicion;
  }

  let { entidad, onSubmit, onCancel, cliente = api, inicial }: Props = $props();
  /** What the form starts with, read once: the form is not reset if the record changes under it. */
  const partida = untrack(() => inicial);

  type Campo =
    | 'nombre'
    | 'forti'
    | 'redId'
    | 'descripcion'
    | 'segmentoCidr'
    | 'puertaEnlace'
    | 'activo'
    | 'fechaVencimiento'
    | 'notas'
    | 'general';

  let nombre = $state(textoInicial(partida, 'nombre'));
  let fortiTexto = $state(elegidoInicial(partida, 'forti')?.valor ?? '');
  let fortiElegido = $state<Sugerencia | null>(elegidoInicial(partida, 'forti'));
  let redTexto = $state(elegidoInicial(partida, 'redId')?.valor ?? '');
  let redElegida = $state<Sugerencia | null>(elegidoInicial(partida, 'redId'));
  let descripcion = $state(textoInicial(partida, 'descripcion'));
  let segmentoCidr = $state(textoInicial(partida, 'segmentoCidr'));
  let puertaEnlace = $state(textoInicial(partida, 'puertaEnlace'));
  let activa = $state('si');
  let notas = $state(textoInicial(partida, 'notas'));
  const vencia = textoInicial(partida, 'fechaVencimiento');
  let fechaVencimiento = $state(vencia);
  let enviando = $state(false);
  let errores = $state<Partial<Record<Campo, string>>>({});

  /** The forti of the red that was chosen, to compare. */
  let fortiDeLaRed = $state<string | undefined>();
  let pedidoRed = 0;

  const esVlan = $derived(entidad === 'vlan');
  const tipo = $derived(esVlan ? 'VLAN' : 'red');

  // When the red changes, its forti is asked for; if the forti is still empty, it is filled with that one.
  $effect(() => {
    const id = esVlan ? redElegida?.id : undefined;
    untrack(() => void traerFortiDeLaRed(id ?? undefined));
  });

  async function traerFortiDeLaRed(id: number | undefined) {
    const mio = ++pedidoRed;
    fortiDeLaRed = undefined;
    if (id === undefined) return;
    try {
      const red = await pedirDetalle('red', id, cliente);
      if (mio !== pedidoRed) return;
      const forti = red.datos['forti'];
      if (typeof forti !== 'string' || forti === '') return;
      fortiDeLaRed = forti;
      if (fortiTexto.trim() === '') {
        fortiTexto = forti;
        fortiElegido = null;
      }
    } catch {
      // The notice is a help: without it the form still works
    }
  }

  const fortiDistinto = $derived(
    esVlan &&
      fortiDeLaRed !== undefined &&
      fortiTexto.trim() !== '' &&
      normalizarTexto(fortiTexto) !== normalizarTexto(fortiDeLaRed),
  );

  const fortiAlta = (): ValorCatalogoAlta =>
    fortiElegido?.id != null ? { id: fortiElegido.id } : { nombre: fortiTexto.trim() };

  function validar(): typeof errores {
    const found: typeof errores = {};
    const problemaNombre = validarNombreRegistro(nombre.trim());
    if (problemaNombre) found.nombre = problemaNombre;
    if (fortiElegido?.id == null) {
      const problema = validarNombreForti(fortiTexto.trim());
      if (problema) found.forti = problema;
    }
    if (esVlan && redElegida?.id == null) found.redId = 'Elige una red de la lista.';
    const problemaDescripcion = validarDescripcion(descripcion.trim());
    if (problemaDescripcion) found.descripcion = problemaDescripcion;
    const problemaCidr = validarSegmentoCidr(segmentoCidr.trim());
    if (problemaCidr) found.segmentoCidr = problemaCidr;
    if (esVlan) {
      const problema = validarPuertaEnlace(puertaEnlace.trim());
      if (problema) found.puertaEnlace = problema;
      const problemaFecha = validarVencimiento(fechaVencimiento, vencia);
      if (problemaFecha) found.fechaVencimiento = problemaFecha;
    }
    const problemaNotas = validarNotas(notas.trim());
    if (problemaNotas) found.notas = problemaNotas;
    return found;
  }

  /** The optional text that was left empty is not sent. */
  const sinVacios = (campos: Record<string, string>) =>
    Object.fromEntries(Object.entries(campos).filter(([, valor]) => valor.trim() !== '').map(([k, v]) => [k, v.trim()]));

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (enviando) return;
    errores = validar();
    if (Object.keys(errores).length > 0) return;
    enviando = true;
    try {
      const comun = {
        nombre: nombre.trim(),
        forti: fortiAlta(),
        activo: activa === 'si',
        ...sinVacios({ descripcion, segmentoCidr, notas }),
      };
      await onSubmit(
        esVlan
          ? { ...comun, redId: redElegida!.id!, ...sinVacios({ puertaEnlace, fechaVencimiento }) }
          : comun,
      );
    } catch (failure) {
      if (failure instanceof ApiError && failure.fields) {
        errores = { ...failure.fields };
      } else {
        errores = {
          general: failure instanceof ApiError ? failure.message : 'Ocurrió un error inesperado.',
        };
      }
    } finally {
      enviando = false;
    }
  }
</script>

<form
  onsubmit={submit}
  novalidate
  class="box-border flex w-full flex-col gap-6 rounded-lg border border-line bg-white p-8"
>
  {#if errores.general}<Alert tone="danger">{errores.general}</Alert>{/if}

  <div class="grid grid-cols-[repeat(auto-fit,minmax(280px,1fr))] items-start gap-x-6 gap-y-5">
    <FormField
      id="nombre"
      label="Nombre"
      required
      error={errores.nombre}
      hint={esVlan ? 'Identifica a la VLAN: texto libre, sin número aparte.' : undefined}
    >
      {#snippet control(field)}
        <Input
          {...field}
          bind:value={nombre}
          placeholder={esVlan ? 'Ej. Servidores' : 'Ej. Red de servidores'}
          maxlength={NOMBRE_REGISTRO_MAX}
          autocomplete="off"
        />
      {/snippet}
    </FormField>

    {#if esVlan}
      <FormField id="red" label="Red" required error={errores.redId}>
        {#snippet control(field)}
          <Datalist
            {...field}
            entidad="red"
            bind:value={redTexto}
            bind:seleccion={redElegida}
            placeholder="Busca una red"
            {cliente}
          />
        {/snippet}
      </FormField>
    {/if}

    <FormField
      id="forti"
      label="Forti"
      required
      error={errores.forti}
      hint="Si no está en la lista, se agrega a Catálogos al guardar."
    >
      {#snippet control(field)}
        <Datalist
          {...field}
          entidad="forti"
          bind:value={fortiTexto}
          bind:seleccion={fortiElegido}
          placeholder="Busca o escribe un forti"
          maxlength={NOMBRE_REGISTRO_MAX}
          {cliente}
        />
      {/snippet}
    </FormField>

    <FormField id="segmento" label="Segmento (CIDR)" error={errores.segmentoCidr} hint="Por ejemplo 192.0.2.0/24.">
      {#snippet control(field)}
        <Input
          {...field}
          bind:value={segmentoCidr}
          class="font-mono"
          placeholder="192.0.2.0/24"
          maxlength={CIDR_MAX}
          autocomplete="off"
          spellcheck={false}
        />
      {/snippet}
    </FormField>

    {#if esVlan}
      <FormField id="puerta-enlace" label="Puerta de enlace" error={errores.puertaEnlace} hint="Por ejemplo 192.0.2.1.">
        {#snippet control(field)}
          <Input
            {...field}
            bind:value={puertaEnlace}
            class="font-mono"
            placeholder="192.0.2.1"
            maxlength={IPV4_MAX}
            autocomplete="off"
            spellcheck={false}
          />
        {/snippet}
      </FormField>
    {/if}

    <FormField id="descripcion" label="Descripción" error={errores.descripcion}>
      {#snippet control(field)}
        <Input
          {...field}
          bind:value={descripcion}
          placeholder="Para qué se usa"
          maxlength={DESCRIPCION_MAX}
          autocomplete="off"
        />
      {/snippet}
    </FormField>

    {#if !inicial}
    <FormField
      id="activa"
      label={`¿La ${tipo} está activa?`}
      required
      error={errores.activo}
      hint="Una inactiva se conserva y se sigue ofreciendo al capturar otros registros."
    >
      {#snippet control(field)}
        <Select {...field} bind:value={activa}>
          <option value="si">Sí</option>
          <option value="no">No</option>
        </Select>
      {/snippet}
    </FormField>
    {/if}
  </div>

  {#if fortiDistinto}
    <Alert tone="warning">
      <strong class="block">El forti no coincide con el de la red</strong>
      Esta VLAN tiene «{fortiTexto.trim()}» y su red tiene «{fortiDeLaRed}». Puedes guardarla así.
    </Alert>
  {/if}

  {#if esVlan}
    <div class="max-w-90">
      <FechaVencimiento bind:fecha={fechaVencimiento} error={errores.fechaVencimiento} />
    </div>
  {/if}

  <FormField id="notas" label="Notas" error={errores.notas}>
    {#snippet control(field)}
      <Textarea {...field} bind:value={notas} rows={4} maxlength={NOTAS_MAX} />
    {/snippet}
  </FormField>

  <div class="flex justify-end gap-2 pt-1">
    <Button variant="secondary" onclick={onCancel}>Cancelar</Button>
    <Button type="submit" espera={enviando && 'Guardando…'}>{inicial ? 'Guardar cambios' : `Crear ${tipo}`}</Button>
  </div>
</form>
