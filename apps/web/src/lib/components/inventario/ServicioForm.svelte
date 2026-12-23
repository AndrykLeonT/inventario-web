<script lang="ts">
  import { untrack } from 'svelte';
  import {
    HOST_FQDN_MAX,
    RELACIONES_MAX,
    LENGUAJE_FRAMEWORK_MAX,
    NOMBRE_REGISTRO_MAX,
    NOTAS_MAX,
    PROPIETARIO_MAX,
    REPOSITORIO_MAX,
    VERSION_TEXTO_MAX,
    validarNombreRegistro,
    validarNotas,
    validarVencimiento,
    validarTextoMax,
    validarValorCatalogo,
    type AltaApiInput,
    type AltaAplicacionInput,
    type Sugerencia,
    type ValorCatalogoAlta,
    type ValoresEdicion,
  } from '@inventario/shared';
  import { ApiError, api, type ApiClient } from '#lib/api/client.ts';
  import { elegidoInicial, listaInicial, textoInicial } from '#lib/edicion.ts';
  import Alert from '../ui/Alert.svelte';
  import FechaVencimiento from './FechaVencimiento.svelte';
  import Button from '../ui/Button.svelte';
  import Datalist from '../ui/Datalist.svelte';
  import FormField from '../ui/FormField.svelte';
  import Input from '../ui/Input.svelte';
  import Select from '../ui/Select.svelte';
  import ServiciosElegidos from './ServiciosElegidos.svelte';
  import Textarea from '../ui/Textarea.svelte';

  // The form of an aplicacion or an API (design Inv-Form-Aplicacion and Inv-Form-Api, HU-12, D-126): the new one. One
  // form for both, like the one of the red and the VLAN: they share almost everything and `tipo` adds what each has. It
  // only collects and shows; calling the API is the business of the screen. The proyecto and the virtual server are
  // chosen among the ones that exist (they are not created here); the values of the catalogs are chosen or typed, and a
  // new one is added to its catalog when saving (HU-06). Nothing is asked about a solicitud of origin (D-87).
  interface Props {
    tipo: 'aplicacion' | 'api';
    /** Saves. It throws `ApiError`; its `fields` say which field is wrong. */
    onSubmit: (datos: AltaAplicacionInput | AltaApiInput) => Promise<void>;
    onCancel: () => void;
    cliente?: ApiClient;
    /** The values of the servicio that is edited (HU-49): the form starts with them; its proyecto does not change. */
    inicial?: ValoresEdicion;
    /** What a new one starts with, from the solicitud that asks for it (HU-30.1). */
    prellenado?: ValoresEdicion;
  }

  let { tipo, onSubmit, onCancel, cliente = api, inicial, prellenado }: Props = $props();

  const partida = untrack(() => inicial ?? prellenado);

  type Campo =
    | 'nombre'
    | 'proyectoId'
    | 'tipoComponente'
    | 'arquitectura'
    | 'estilo'
    | 'versionApi'
    | 'despliegue'
    | 'criticidad'
    | 'lenguajeFramework'
    | 'versionLenguaje'
    | 'repositorio'
    | 'esPropia'
    | 'propietario'
    | 'hostFqdn'
    | 'servidorVirtualId'
    | 'consume'
    | 'consulta'
    | 'activo'
    | 'fechaVencimiento'
    | 'notas'
    | 'general';

  type ValorCampo = [Campo, string, Sugerencia | null, string];
  type TextoCampo = [Campo, string, number, string];

  const esApi = $derived(tipo === 'api');
  const etiquetaTipo = $derived(esApi ? 'API' : 'aplicación');

  /** The text that a list field shows and what it has chosen, from the record that is edited. */
  const elegido = (campo: string) => elegidoInicial(partida, campo);
  const textoDe = (campo: string) => elegido(campo)?.valor ?? '';
  const propia = partida?.['esPropia'];

  let nombre = $state(textoInicial(partida, 'nombre'));
  let proyectoTexto = $state(textoDe('proyectoId'));
  let proyectoElegido = $state<Sugerencia | null>(elegido('proyectoId'));
  let tipoComponenteTexto = $state(textoDe('tipoComponente'));
  let tipoComponenteElegido = $state<Sugerencia | null>(elegido('tipoComponente'));
  let arquitecturaTexto = $state(textoDe('arquitectura'));
  let arquitecturaElegida = $state<Sugerencia | null>(elegido('arquitectura'));
  let estiloTexto = $state(textoDe('estilo'));
  let estiloElegido = $state<Sugerencia | null>(elegido('estilo'));
  let versionApi = $state(textoInicial(partida, 'versionApi'));
  let despliegueTexto = $state(textoDe('despliegue'));
  let despliegueElegido = $state<Sugerencia | null>(elegido('despliegue'));
  let criticidadTexto = $state(textoDe('criticidad'));
  let criticidadElegida = $state<Sugerencia | null>(elegido('criticidad'));
  let lenguajeFramework = $state(textoInicial(partida, 'lenguajeFramework'));
  let versionLenguaje = $state(textoInicial(partida, 'versionLenguaje'));
  let repositorio = $state(textoInicial(partida, 'repositorio'));
  let esPropia = $state(typeof propia === 'boolean' ? (propia ? 'si' : 'no') : '');
  let propietario = $state(textoInicial(partida, 'propietario'));
  let hostFqdn = $state(textoInicial(partida, 'hostFqdn'));
  let servidorTexto = $state(textoDe('servidorVirtualId'));
  let servidorElegido = $state<Sugerencia | null>(elegido('servidorVirtualId'));
  let consume = $state<Sugerencia[]>(listaInicial(partida, 'consume'));
  let consulta = $state<Sugerencia[]>(listaInicial(partida, 'consulta'));
  let activo = $state('si');
  let notas = $state(textoInicial(partida, 'notas'));
  const vencia = textoInicial(partida, 'fechaVencimiento');
  let fechaVencimiento = $state(vencia);
  let enviando = $state(false);
  let errores = $state<Partial<Record<Campo, string>>>({});

  /** A value of a catalog: the one that was chosen, a name that was typed (it is added), or nothing. */
  const valorDe = (texto: string, elegido: Sugerencia | null): ValorCatalogoAlta | undefined =>
    elegido?.id != null
      ? { id: elegido.id }
      : texto.trim() !== ''
        ? { nombre: texto.trim() }
        : undefined;

  function validar(): typeof errores {
    const found: typeof errores = {};
    const problemaNombre = validarNombreRegistro(nombre.trim());
    if (problemaNombre) found.nombre = problemaNombre;
    // The proyecto and the virtual server are chosen: the list only holds what exists
    if (proyectoElegido?.id == null) found.proyectoId = 'Elige un proyecto de la lista.';
    if (servidorTexto.trim() !== '' && servidorElegido?.id == null) {
      found.servidorVirtualId = 'Elige un servidor virtual de la lista.';
    }
    const valores: ValorCampo[] = [
      ['criticidad', criticidadTexto, criticidadElegida, 'la criticidad'],
      ['despliegue', despliegueTexto, despliegueElegido, 'el despliegue'],
      ...(esApi
        ? [['estilo', estiloTexto, estiloElegido, 'el estilo de la API'] as ValorCampo]
        : [
            ['tipoComponente', tipoComponenteTexto, tipoComponenteElegido, 'el tipo de componente'] as ValorCampo,
            ['arquitectura', arquitecturaTexto, arquitecturaElegida, 'la arquitectura'] as ValorCampo,
          ]),
    ];
    for (const [campo, texto, elegido, etiqueta] of valores) {
      if (elegido?.id == null && texto.trim() !== '') {
        const problema = validarValorCatalogo(texto.trim(), etiqueta);
        if (problema) found[campo] = problema;
      }
    }
    const textos: TextoCampo[] = [
      ['lenguajeFramework', lenguajeFramework, LENGUAJE_FRAMEWORK_MAX, 'El lenguaje o framework'],
      ['versionLenguaje', versionLenguaje, VERSION_TEXTO_MAX, 'La versión del lenguaje'],
      ['repositorio', repositorio, REPOSITORIO_MAX, 'El repositorio'],
      ['propietario', propietario, PROPIETARIO_MAX, 'El propietario'],
      ...(esApi
        ? [['versionApi', versionApi, VERSION_TEXTO_MAX, 'La versión de la API'] as TextoCampo]
        : [['hostFqdn', hostFqdn, HOST_FQDN_MAX, 'El host o FQDN'] as TextoCampo]),
    ];
    for (const [campo, texto, max, etiqueta] of textos) {
      const problema = validarTextoMax(texto.trim(), max, etiqueta);
      if (problema) found[campo] = problema;
    }
    const problemaFecha = validarVencimiento(fechaVencimiento, vencia);
    if (problemaFecha) found.fechaVencimiento = problemaFecha;
    const problemaNotas = validarNotas(notas.trim());
    if (problemaNotas) found.notas = problemaNotas;
    return found;
  }

  function armar(): AltaAplicacionInput | AltaApiInput {
    const opcional = <T,>(clave: string, valor: T | undefined) =>
      valor === undefined ? {} : { [clave]: valor };
    const texto = (valor: string) => (valor.trim() === '' ? undefined : valor.trim());
    const comun = {
      nombre: nombre.trim(),
      proyectoId: proyectoElegido!.id!,
      activo: activo === 'si',
      ...opcional('servidorVirtualId', servidorElegido?.id ?? undefined),
      ...opcional('consume', consume.length > 0 ? consume.map((s) => s.id!) : undefined),
      ...opcional('consulta', consulta.length > 0 ? consulta.map((s) => s.id!) : undefined),
      ...opcional('criticidad', valorDe(criticidadTexto, criticidadElegida)),
      ...opcional('despliegue', valorDe(despliegueTexto, despliegueElegido)),
      ...opcional('lenguajeFramework', texto(lenguajeFramework)),
      ...opcional('versionLenguaje', texto(versionLenguaje)),
      ...opcional('repositorio', texto(repositorio)),
      ...opcional('propietario', texto(propietario)),
      ...opcional('notas', texto(notas)),
      ...(fechaVencimiento !== '' && { fechaVencimiento }),
    };
    if (esApi) {
      return {
        ...comun,
        ...opcional('estilo', valorDe(estiloTexto, estiloElegido)),
        ...opcional('versionApi', texto(versionApi)),
      } as AltaApiInput;
    }
    return {
      ...comun,
      ...opcional('tipoComponente', valorDe(tipoComponenteTexto, tipoComponenteElegido)),
      ...opcional('arquitectura', valorDe(arquitecturaTexto, arquitecturaElegida)),
      ...opcional('esPropia', esPropia === '' ? undefined : esPropia === 'si'),
      ...opcional('hostFqdn', texto(hostFqdn)),
    } as AltaAplicacionInput;
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (enviando) return;
    errores = validar();
    if (Object.keys(errores).length > 0) return;
    enviando = true;
    try {
      await onSubmit(armar());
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
    <FormField id="nombre" label="Nombre" required error={errores.nombre}>
      {#snippet control(field)}
        <Input
          {...field}
          bind:value={nombre}
          placeholder={esApi ? 'Ej. API de becas' : 'Ej. Portal de becas'}
          maxlength={NOMBRE_REGISTRO_MAX}
          autocomplete="off"
        />
      {/snippet}
    </FormField>

    <FormField
      id="proyecto"
      label="Proyecto"
      required
      error={errores.proyectoId}
      hint={inicial
        ? 'El proyecto de un servicio no se puede cambiar.'
        : 'El proyecto tiene que existir: se crea en Proyectos.'}
    >
      {#snippet control(field)}
        <Datalist
          {...field}
          disabled={!!inicial}
          entidad="proyecto"
          bind:value={proyectoTexto}
          bind:seleccion={proyectoElegido}
          placeholder="Busca un proyecto"
          sinParecido
          {cliente}
        />
      {/snippet}
    </FormField>

    {#if esApi}
      <FormField id="estilo" label="Estilo de la API" error={errores.estilo}>
        {#snippet control(field)}
          <Datalist
            {...field}
            entidad="estilo_api"
            bind:value={estiloTexto}
            bind:seleccion={estiloElegido}
            placeholder="Ej. REST"
            maxlength={NOMBRE_REGISTRO_MAX}
            {cliente}
          />
        {/snippet}
      </FormField>

      <FormField id="version-api" label="Versión de la API" error={errores.versionApi}>
        {#snippet control(field)}
          <Input
            {...field}
            bind:value={versionApi}
            placeholder="Ej. v2"
            maxlength={VERSION_TEXTO_MAX}
            autocomplete="off"
          />
        {/snippet}
      </FormField>
    {:else}
      <FormField id="tipo-componente" label="Tipo de componente" error={errores.tipoComponente}>
        {#snippet control(field)}
          <Datalist
            {...field}
            entidad="tipo_componente"
            bind:value={tipoComponenteTexto}
            bind:seleccion={tipoComponenteElegido}
            placeholder="Ej. Fullstack"
            maxlength={NOMBRE_REGISTRO_MAX}
            {cliente}
          />
        {/snippet}
      </FormField>

      <FormField id="arquitectura" label="Arquitectura" error={errores.arquitectura}>
        {#snippet control(field)}
          <Datalist
            {...field}
            entidad="arquitectura"
            bind:value={arquitecturaTexto}
            bind:seleccion={arquitecturaElegida}
            placeholder="Ej. Monolito"
            maxlength={NOMBRE_REGISTRO_MAX}
            {cliente}
          />
        {/snippet}
      </FormField>
    {/if}

    <FormField id="despliegue" label="Despliegue" error={errores.despliegue}>
      {#snippet control(field)}
        <Datalist
          {...field}
          entidad="despliegue"
          bind:value={despliegueTexto}
          bind:seleccion={despliegueElegido}
          placeholder="Ej. Contenedores"
          maxlength={NOMBRE_REGISTRO_MAX}
          {cliente}
        />
      {/snippet}
    </FormField>

    <FormField id="criticidad" label="Criticidad" error={errores.criticidad}>
      {#snippet control(field)}
        <Datalist
          {...field}
          entidad="criticidad"
          bind:value={criticidadTexto}
          bind:seleccion={criticidadElegida}
          placeholder="Ej. Alta"
          maxlength={NOMBRE_REGISTRO_MAX}
          {cliente}
        />
      {/snippet}
    </FormField>

    <FormField id="lenguaje" label="Lenguaje o framework" error={errores.lenguajeFramework}>
      {#snippet control(field)}
        <Datalist
          {...field}
          entidad="lenguaje_framework"
          bind:value={lenguajeFramework}
          placeholder="Ej. Node.js"
          maxlength={LENGUAJE_FRAMEWORK_MAX}
          sinParecido
          {cliente}
        />
      {/snippet}
    </FormField>

    <FormField id="version-lenguaje" label="Versión del lenguaje" error={errores.versionLenguaje}>
      {#snippet control(field)}
        <Input
          {...field}
          bind:value={versionLenguaje}
          placeholder="Ej. 20.1"
          maxlength={VERSION_TEXTO_MAX}
          autocomplete="off"
        />
      {/snippet}
    </FormField>

    <FormField
      id="repositorio"
      label="Repositorio"
      error={errores.repositorio}
      hint="Por ejemplo Grupo/Repositorio."
    >
      {#snippet control(field)}
        <Input
          {...field}
          bind:value={repositorio}
          maxlength={REPOSITORIO_MAX}
          autocomplete="off"
          spellcheck={false}
        />
      {/snippet}
    </FormField>

    {#if !esApi}
      <FormField
        id="es-propia"
        label="¿Es propia?"
        error={errores.esPropia}
        hint="Si la desarrolló el departamento."
      >
        {#snippet control(field)}
          <Select {...field} bind:value={esPropia}>
            <option value="">Sin definir</option>
            <option value="si">Sí</option>
            <option value="no">No</option>
          </Select>
        {/snippet}
      </FormField>
    {/if}

    <FormField id="propietario" label="Propietario o líder técnico" error={errores.propietario}>
      {#snippet control(field)}
        <Input
          {...field}
          bind:value={propietario}
          maxlength={PROPIETARIO_MAX}
          autocomplete="off"
        />
      {/snippet}
    </FormField>

    {#if !esApi}
      <FormField
        id="host-fqdn"
        label="Host o FQDN"
        error={errores.hostFqdn}
        hint="Dirección o dominio con el que se accede."
      >
        {#snippet control(field)}
          <Input
            {...field}
            bind:value={hostFqdn}
            class="font-mono"
            placeholder="app.ejemplo.test"
            maxlength={HOST_FQDN_MAX}
            autocomplete="off"
            spellcheck={false}
          />
        {/snippet}
      </FormField>
    {/if}

    <FormField
      id="servidor-virtual"
      label="Servidor virtual"
      error={errores.servidorVirtualId}
      hint="Déjalo vacío si es Serverless o PaaS."
    >
      {#snippet control(field)}
        <Datalist
          {...field}
          entidad="servidor_virtual"
          bind:value={servidorTexto}
          bind:seleccion={servidorElegido}
          placeholder="Busca un servidor virtual"
          sinParecido
          {cliente}
        />
      {/snippet}
    </FormField>

    {#if !inicial}
      <FormField
        id="activo"
        label={esApi ? '¿La API está activa?' : '¿La aplicación está activa?'}
        required
        error={errores.activo}
        hint="Una inactiva se conserva y se sigue ofreciendo al capturar otros registros."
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

  <section class="flex flex-col gap-5" aria-labelledby="titulo-relaciones">
    <h2 id="titulo-relaciones" class="m-0 text-sm font-semibold text-ink">Relaciones</h2>
    <div class="grid grid-cols-[repeat(auto-fit,minmax(280px,1fr))] items-start gap-x-6 gap-y-5">
      <FormField
        id="consume"
        label="Consume"
        error={errores.consume}
        hint="Las aplicaciones y APIs que usa."
      >
        {#snippet control(field)}
          <ServiciosElegidos
            {...field}
            entidad="servicio_consumible"
            bind:elegidos={consume}
            max={RELACIONES_MAX}
            placeholder="Busca una aplicación o una API"
            {cliente}
          />
        {/snippet}
      </FormField>
      <FormField
        id="consulta"
        label="Consulta"
        error={errores.consulta}
        hint="Las bases de datos que consulta."
      >
        {#snippet control(field)}
          <ServiciosElegidos
            {...field}
            entidad="base_datos"
            bind:elegidos={consulta}
            max={RELACIONES_MAX}
            placeholder="Busca una base de datos"
            {cliente}
          />
        {/snippet}
      </FormField>
    </div>
  </section>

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
    <Button type="submit" espera={enviando && 'Guardando…'}>{inicial ? 'Guardar cambios' : `Crear ${etiquetaTipo}`}</Button>
  </div>
</form>
