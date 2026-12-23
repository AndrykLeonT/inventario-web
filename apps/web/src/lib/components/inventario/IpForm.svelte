<script lang="ts">
  import {
    IPV4_MAX,
    NOMBRE_REGISTRO_MAX,
    NOTAS_MAX,
    esCidrIpv4,
    esIpv4,
    ipEnSegmento,
    validarDireccionIp,
    validarNombreIp,
    validarNombreTipoAsignacion,
    validarNotas,
    validarVencimiento,
    type AltaIpInput,
    type Sugerencia,
    type ValoresEdicion,
    type ValorCatalogoAlta,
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

  // The form of an IP (design Inv-Form-Ip, HU-08, D-122): the new one. It only collects and shows; calling the API is
  // the business of the screen. The VLAN is one of the list; the type of assignment is one that exists or a name that is
  // added to the catalog when saving (HU-06). The IP is not given to any equipment here: that is done from the host or
  // the virtual server (HU-09, HU-10). If the address is outside the segment of the VLAN, a notice says so (D-83); it
  // does not stop the save.
  interface Props {
    /** Saves. It throws `ApiError`; its `fields` say which field is wrong. */
    onSubmit: (datos: AltaIpInput) => Promise<void>;
    onCancel: () => void;
    cliente?: ApiClient;
    /** Editing (HU-49): what the form starts with; without it, it is the alta. «¿…activo?» is not asked: Activar o Inactivar changes it. */
    inicial?: ValoresEdicion;
  }

  let { onSubmit, onCancel, cliente = api, inicial }: Props = $props();
  /** What the form starts with, read once: the form is not reset if the record changes under it. */
  const partida = untrack(() => inicial);

  type Campo =
    | 'direccion'
    | 'vlanId'
    | 'nombre'
    | 'tipoAsignacion'
    | 'activo'
    | 'fechaVencimiento'
    | 'notas'
    | 'general';

  let direccion = $state(textoInicial(partida, 'direccion'));
  let vlanTexto = $state(elegidoInicial(partida, 'vlanId')?.valor ?? '');
  let vlanElegida = $state<Sugerencia | null>(elegidoInicial(partida, 'vlanId'));
  let nombre = $state(textoInicial(partida, 'nombre'));
  let tipoTexto = $state(elegidoInicial(partida, 'tipoAsignacion')?.valor ?? '');
  let tipoElegido = $state<Sugerencia | null>(elegidoInicial(partida, 'tipoAsignacion'));
  let activa = $state('si');
  let notas = $state(textoInicial(partida, 'notas'));
  const vencia = textoInicial(partida, 'fechaVencimiento');
  let fechaVencimiento = $state(vencia);
  let enviando = $state(false);
  let errores = $state<Partial<Record<Campo, string>>>({});

  /** The segment of the VLAN that was chosen, to compare; a VLAN without segment cannot be compared. */
  let segmentoDeLaVlan = $state<string | undefined>();
  let pedidoVlan = 0;

  $effect(() => {
    const id = vlanElegida?.id;
    untrack(() => void traerSegmento(id ?? undefined));
  });

  async function traerSegmento(id: number | undefined) {
    const mio = ++pedidoVlan;
    segmentoDeLaVlan = undefined;
    if (id === undefined) return;
    try {
      const vlan = await pedirDetalle('vlan', id, cliente);
      if (mio !== pedidoVlan) return;
      const segmento = vlan.datos['segmento_cidr'];
      if (typeof segmento === 'string' && esCidrIpv4(segmento)) segmentoDeLaVlan = segmento;
    } catch {
      // The notice is a help: without it the form still works
    }
  }

  const fueraDelSegmento = $derived(
    segmentoDeLaVlan !== undefined &&
      esIpv4(direccion.trim()) &&
      !ipEnSegmento(direccion.trim(), segmentoDeLaVlan),
  );

  const tipoAlta = (): ValorCatalogoAlta =>
    tipoElegido?.id != null ? { id: tipoElegido.id } : { nombre: tipoTexto.trim() };

  function validar(): typeof errores {
    const found: typeof errores = {};
    const problemaDireccion = validarDireccionIp(direccion.trim());
    if (problemaDireccion) found.direccion = problemaDireccion;
    if (vlanElegida?.id == null) found.vlanId = 'Elige una VLAN de la lista.';
    const problemaNombre = validarNombreIp(nombre.trim());
    if (problemaNombre) found.nombre = problemaNombre;
    if (tipoElegido?.id == null) {
      const problema = validarNombreTipoAsignacion(tipoTexto.trim());
      if (problema) found.tipoAsignacion = problema;
    }
    const problemaFecha = validarVencimiento(fechaVencimiento, vencia);
    if (problemaFecha) found.fechaVencimiento = problemaFecha;
    const problemaNotas = validarNotas(notas.trim());
    if (problemaNotas) found.notas = problemaNotas;
    return found;
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (enviando) return;
    errores = validar();
    if (Object.keys(errores).length > 0) return;
    enviando = true;
    try {
      await onSubmit({
        direccion: direccion.trim(),
        vlanId: vlanElegida!.id!,
        tipoAsignacion: tipoAlta(),
        activo: activa === 'si',
        // The optional text that was left empty is not sent
        ...(nombre.trim() !== '' && { nombre: nombre.trim() }),
        ...(notas.trim() !== '' && { notas: notas.trim() }),
        ...(fechaVencimiento !== '' && { fechaVencimiento }),
      });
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
      id="direccion"
      label="Dirección IP"
      required
      error={errores.direccion}
      hint="Por ejemplo 192.0.2.10. No puede repetirse entre las IP vigentes."
    >
      {#snippet control(field)}
        <Input
          {...field}
          bind:value={direccion}
          class="font-mono"
          placeholder="192.0.2.10"
          maxlength={IPV4_MAX}
          autocomplete="off"
          spellcheck={false}
        />
      {/snippet}
    </FormField>

    <FormField id="vlan" label="VLAN" required error={errores.vlanId}>
      {#snippet control(field)}
        <Datalist
          {...field}
          entidad="vlan"
          bind:value={vlanTexto}
          bind:seleccion={vlanElegida}
          placeholder="Busca una VLAN"
          {cliente}
        />
      {/snippet}
    </FormField>

    <FormField
      id="nombre"
      label="Nombre"
      error={errores.nombre}
      hint="A quién o a qué pertenece. En usuarios e impresoras es lo único que se guarda."
    >
      {#snippet control(field)}
        <Input
          {...field}
          bind:value={nombre}
          placeholder="Ej. Impresora de contabilidad"
          maxlength={NOMBRE_REGISTRO_MAX}
          autocomplete="off"
        />
      {/snippet}
    </FormField>

    <FormField
      id="tipo-asignacion"
      label="Tipo de asignación"
      required
      error={errores.tipoAsignacion}
      hint="Si no está en la lista, se agrega a Catálogos al guardar."
    >
      {#snippet control(field)}
        <Datalist
          {...field}
          entidad="tipo_asignacion_ip"
          bind:value={tipoTexto}
          bind:seleccion={tipoElegido}
          placeholder="Busca o escribe un tipo"
          maxlength={NOMBRE_REGISTRO_MAX}
          {cliente}
        />
      {/snippet}
    </FormField>

    {#if !inicial}
    <FormField
      id="activa"
      label="¿La IP está activa?"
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

  {#if fueraDelSegmento}
    <Alert tone="warning">
      <strong class="block">La dirección no está en el segmento de la VLAN</strong>
      {direccion.trim()} queda fuera de {segmentoDeLaVlan}. Puedes guardarla así.
    </Alert>
  {/if}

  <div class="max-w-90">
    <FechaVencimiento bind:fecha={fechaVencimiento} error={errores.fechaVencimiento} />
  </div>

  <FormField id="notas" label="Notas" error={errores.notas}>
    {#snippet control(field)}
      <Textarea {...field} bind:value={notas} rows={4} maxlength={NOTAS_MAX} />
    {/snippet}
  </FormField>

  <div class="flex justify-end gap-2 pt-1">
    <Button variant="secondary" onclick={onCancel}>Cancelar</Button>
    <Button type="submit" espera={enviando && 'Guardando…'}>{inicial ? 'Guardar cambios' : 'Crear IP'}</Button>
  </div>
</form>
