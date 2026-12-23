<script lang="ts">
  import { untrack } from 'svelte';
  import { elegidoInicial, textoInicial } from '#lib/edicion.ts';
  import {
    DESCRIPCION_PROYECTO_MAX,
    NOMBRE_REGISTRO_MAX,
    NOTAS_MAX,
    validarDescripcionProyecto,
    validarNombreObligatorio,
    validarNombreRegistro,
    validarNotas,
    validarVencimiento,
    validarValorCatalogo,
    type AltaProyectoInput,
    type Sugerencia,
    type ValorCatalogoAlta,
    type ValoresEdicion,
  } from '@inventario/shared';
  import { ApiError, api, type ApiClient } from '#lib/api/client.ts';
  import Alert from '../ui/Alert.svelte';
  import FechaVencimiento from './FechaVencimiento.svelte';
  import Button from '../ui/Button.svelte';
  import Datalist from '../ui/Datalist.svelte';
  import FormField from '../ui/FormField.svelte';
  import Select from '../ui/Select.svelte';
  import Textarea from '../ui/Textarea.svelte';

  // The form of a proyecto (design Inv-Form, HU-11, D-125): the new one. It only collects and shows; calling the API is
  // the business of the screen. The name is searched among the proyectos that exist and warns of a similar one, with a
  // link to the existing one (HU-06). The dependencia is one that exists or a name that is added to the catalog when
  // saving; the area is searched inside the dependencia that was chosen, and a new one is added under it. A proyecto is
  // created without a solicitud of origin: that link only exists when it is created from one (H7).
  interface Props {
    /** Saves. It throws `ApiError`; its `fields` say which field is wrong. */
    onSubmit: (datos: AltaProyectoInput) => Promise<void>;
    onCancel: () => void;
    cliente?: ApiClient;
    /** The values of the proyecto that is edited (HU-49): the form starts with them and does not ask «¿activo?». */
    inicial?: ValoresEdicion;
    /** What a new one starts with, from the solicitud that asks for it (HU-30.1). */
    prellenado?: ValoresEdicion;
  }

  let { onSubmit, onCancel, cliente = api, inicial, prellenado }: Props = $props();

  const partida = untrack(() => inicial ?? prellenado);

  type Campo =
    | 'nombre'
    | 'descripcion'
    | 'dependencia'
    | 'area'
    | 'activo'
    | 'fechaVencimiento'
    | 'notas'
    | 'general';

  let nombre = $state(textoInicial(partida, 'nombre'));
  let descripcion = $state(textoInicial(partida, 'descripcion'));
  let dependenciaTexto = $state(elegidoInicial(partida, 'dependencia')?.valor ?? '');
  let dependenciaElegida = $state<Sugerencia | null>(elegidoInicial(partida, 'dependencia'));
  let areaTexto = $state(elegidoInicial(partida, 'area')?.valor ?? '');
  let areaElegida = $state<Sugerencia | null>(elegidoInicial(partida, 'area'));
  let activo = $state('si');
  let notas = $state(textoInicial(partida, 'notas'));
  const vencia = textoInicial(partida, 'fechaVencimiento');
  let fechaVencimiento = $state(vencia);
  let enviando = $state(false);
  let errores = $state<Partial<Record<Campo, string>>>({});

  // An area belongs to one dependencia: when the dependencia changes, the area that was chosen is not valid anymore
  let dependenciaPrevia = $state<number | null | undefined>(undefined);
  $effect(() => {
    const actual = dependenciaElegida?.id ?? null;
    untrack(() => {
      if (dependenciaPrevia !== undefined && dependenciaPrevia !== actual) {
        areaTexto = '';
        areaElegida = null;
      }
      dependenciaPrevia = actual;
    });
  });

  const dependenciaAlta = (): ValorCatalogoAlta =>
    dependenciaElegida?.id != null
      ? { id: dependenciaElegida.id }
      : { nombre: dependenciaTexto.trim() };
  const areaAlta = (): ValorCatalogoAlta =>
    areaElegida?.id != null ? { id: areaElegida.id } : { nombre: areaTexto.trim() };

  function validar(): typeof errores {
    const found: typeof errores = {};
    const problemaNombre = validarNombreRegistro(nombre.trim());
    if (problemaNombre) found.nombre = problemaNombre;
    const problemaDescripcion = validarDescripcionProyecto(descripcion.trim());
    if (problemaDescripcion) found.descripcion = problemaDescripcion;
    if (dependenciaElegida?.id == null) {
      const problema = validarNombreObligatorio(dependenciaTexto.trim(), 'la dependencia');
      if (problema) found.dependencia = problema;
    }
    if (areaElegida?.id == null && areaTexto.trim() !== '') {
      const problema = validarValorCatalogo(areaTexto.trim(), 'el área');
      if (problema) found.area = problema;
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
        nombre: nombre.trim(),
        dependencia: dependenciaAlta(),
        activo: activo === 'si',
        // The optional field that was left empty is not sent
        ...(areaElegida?.id != null || areaTexto.trim() !== '' ? { area: areaAlta() } : {}),
        ...(descripcion.trim() !== '' && { descripcion: descripcion.trim() }),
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
      id="nombre"
      label="Nombre del proyecto"
      required
      error={errores.nombre}
      hint="Se sugieren los proyectos que ya existen, para no duplicarlos."
    >
      {#snippet control(field)}
        <Datalist
          {...field}
          entidad="proyecto"
          bind:value={nombre}
          placeholder="Ej. Portal de trámites"
          maxlength={NOMBRE_REGISTRO_MAX}
          verExistente={(existente) =>
            existente.id != null ? `/inventario/proyectos/${existente.id}` : undefined}
          {cliente}
        />
      {/snippet}
    </FormField>

    <FormField
      id="dependencia"
      label="Dependencia"
      required
      error={errores.dependencia}
      hint="Elige una o escribe una nueva: se agrega al catálogo al guardar."
    >
      {#snippet control(field)}
        <Datalist
          {...field}
          entidad="dependencia"
          bind:value={dependenciaTexto}
          bind:seleccion={dependenciaElegida}
          placeholder="Busca o escribe una dependencia"
          maxlength={NOMBRE_REGISTRO_MAX}
          {cliente}
        />
      {/snippet}
    </FormField>

    <FormField
      id="area"
      label="Área"
      error={errores.area}
      hint="Se busca dentro de la dependencia. Si es nueva, se agrega bajo ella."
    >
      {#snippet control(field)}
        <Datalist
          {...field}
          entidad="area"
          dependenciaId={dependenciaElegida?.id ?? undefined}
          bind:value={areaTexto}
          bind:seleccion={areaElegida}
          placeholder="Busca o escribe un área"
          maxlength={NOMBRE_REGISTRO_MAX}
          {cliente}
        />
      {/snippet}
    </FormField>

    {#if !inicial}
      <FormField
        id="activo"
        label="¿El proyecto está activo?"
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

  <FormField id="descripcion" label="Descripción" error={errores.descripcion}>
    {#snippet control(field)}
      <Textarea
        {...field}
        bind:value={descripcion}
        rows={3}
        maxlength={DESCRIPCION_PROYECTO_MAX}
        placeholder="Para qué sirve el proyecto"
      />
    {/snippet}
  </FormField>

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
    <Button type="submit" espera={enviando && 'Guardando…'}>{inicial ? 'Guardar cambios' : 'Crear proyecto'}</Button>
  </div>
</form>
