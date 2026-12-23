<script lang="ts">
  import { untrack } from 'svelte';
  import {
    DESCRIPCION_MAX,
    NOMBRE_HOST_MAX,
    NOTAS_MAX,
    UBICACION_MAX,
    validarDescripcion,
    validarNombreHost,
    validarNotas,
    validarUbicacion,
    type AltaHostInput,
    type Sugerencia,
    type ValoresEdicion,
  } from '@inventario/shared';
  import { ApiError, api, type ApiClient } from '#lib/api/client.ts';
  import { elegidoInicial, sinoInicial, textoInicial } from '#lib/edicion.ts';
  import Alert from '../ui/Alert.svelte';
  import Button from '../ui/Button.svelte';
  import Datalist from '../ui/Datalist.svelte';
  import FormField from '../ui/FormField.svelte';
  import Input from '../ui/Input.svelte';
  import Select from '../ui/Select.svelte';
  import Textarea from '../ui/Textarea.svelte';

  // The form of a host físico (design Inv-Form-Host, HU-09, D-123): the new one. It only collects and shows; calling the
  // API is the business of the screen. The IP is optional and is chosen from the free ones of the type host físico (the
  // list only offers those); the host can be saved without it and be given one later. Hosts are not requested: they
  // are only created here.
  interface Props {
    /** Saves. It throws `ApiError`; its `fields` say which field is wrong. */
    onSubmit: (datos: AltaHostInput) => Promise<void>;
    onCancel: () => void;
    cliente?: ApiClient;
    /** Editing (HU-49): what the form starts with; without it, it is the alta. «¿…activo?» is not asked: Activar o Inactivar changes it. */
    inicial?: ValoresEdicion;
  }

  let { onSubmit, onCancel, cliente = api, inicial }: Props = $props();
  /** What the form starts with, read once: the form is not reset if the record changes under it. */
  const partida = untrack(() => inicial);

  type Campo = 'nombre' | 'descripcion' | 'ipId' | 'ubicacion' | 'activo' | 'notas' | 'general';

  let nombre = $state(textoInicial(partida, 'nombre'));
  let descripcion = $state(textoInicial(partida, 'descripcion'));
  let ipTexto = $state(elegidoInicial(partida, 'ipId')?.valor ?? '');
  let ipElegida = $state<Sugerencia | null>(elegidoInicial(partida, 'ipId'));
  let ubicacion = $state(textoInicial(partida, 'ubicacion'));
  let activo = $state('si');
  let notas = $state(textoInicial(partida, 'notas'));
  let enviando = $state(false);
  let errores = $state<Partial<Record<Campo, string>>>({});

  function validar(): typeof errores {
    const found: typeof errores = {};
    const problemaNombre = validarNombreHost(nombre.trim());
    if (problemaNombre) found.nombre = problemaNombre;
    const problemaDescripcion = validarDescripcion(descripcion.trim());
    if (problemaDescripcion) found.descripcion = problemaDescripcion;
    // An IP that was written and is not one of the list cannot be saved: the list only holds what can be chosen
    if (ipTexto.trim() !== '' && ipElegida?.id == null) found.ipId = 'Elige una IP de la lista.';
    const problemaUbicacion = validarUbicacion(ubicacion.trim());
    if (problemaUbicacion) found.ubicacion = problemaUbicacion;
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
        nombre: nombre.trim(),
        activo: activo === 'si',
        // The optional field that was left empty is not sent
        ...(descripcion.trim() !== '' && { descripcion: descripcion.trim() }),
        ...(ipElegida?.id != null && { ipId: ipElegida.id }),
        ...(ubicacion.trim() !== '' && { ubicacion: ubicacion.trim() }),
        ...(notas.trim() !== '' && { notas: notas.trim() }),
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
      id="nombre"
      label="Nombre o dominio"
      required
      error={errores.nombre}
      hint="Acepta un nombre o un dominio, no solo una IP."
    >
      {#snippet control(field)}
        <Input
          {...field}
          bind:value={nombre}
          placeholder="Ej. host-01.ejemplo.test"
          maxlength={NOMBRE_HOST_MAX}
          autocomplete="off"
          spellcheck={false}
        />
      {/snippet}
    </FormField>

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

    <FormField
      id="ip"
      label="IP"
      error={errores.ipId}
      hint="Solo se sugieren IP libres de tipo host físico."
    >
      {#snippet control(field)}
        <Datalist
          {...field}
          entidad="ip_para_host"
          bind:value={ipTexto}
          bind:seleccion={ipElegida}
          class="font-mono"
          placeholder="Busca una IP libre"
          sinParecido
          {cliente}
        />
      {/snippet}
    </FormField>

    <FormField
      id="ubicacion"
      label="Ubicación"
      error={errores.ubicacion}
      hint="Sala, rack o sitio donde está el equipo."
    >
      {#snippet control(field)}
        <Input
          {...field}
          bind:value={ubicacion}
          placeholder="Ej. Sala 2, rack 4"
          maxlength={UBICACION_MAX}
          autocomplete="off"
        />
      {/snippet}
    </FormField>

    {#if !inicial}
    <FormField
      id="activo"
      label="¿El host está activo?"
      required
      error={errores.activo}
      hint="Uno inactivo se conserva y se sigue ofreciendo al capturar otros registros."
    >
      {#snippet control(field)}
        <Select {...field} bind:value={activo}>
          <option value="si">Sí</option>
          <option value="no">No</option>
        </Select>
      {/snippet}
    </FormField>
    {/if}
  </div>

  <FormField id="notas" label="Notas" error={errores.notas}>
    {#snippet control(field)}
      <Textarea {...field} bind:value={notas} rows={4} maxlength={NOTAS_MAX} />
    {/snippet}
  </FormField>

  <div class="flex justify-end gap-2 pt-1">
    <Button variant="secondary" onclick={onCancel}>Cancelar</Button>
    <Button type="submit" espera={enviando && 'Guardando…'}>{inicial ? 'Guardar cambios' : 'Crear host físico'}</Button>
  </div>
</form>
