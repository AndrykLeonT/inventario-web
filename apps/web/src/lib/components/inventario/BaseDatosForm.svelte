<script lang="ts">
  import { untrack } from 'svelte';
  import {
    MOTOR_MAX,
    NOMBRE_REGISTRO_MAX,
    NOTAS_MAX,
    PUERTO_MAX,
    RESPALDO_FRECUENCIA_MAX,
    RESPALDO_NOMBRE_MAX,
    RESPALDO_RUTA_MAX,
    RESPALDO_UBICACION_MAX,
    RUTA_SERVIDOR_MAX,
    USUARIO_BD_MAX,
    VERSION_TEXTO_MAX,
    validarNombreRegistro,
    validarNotas,
    validarVencimiento,
    validarTextoMax,
    validarValorCatalogo,
    type AltaBaseDatosInput,
    type AltaRespaldoInput,
    type Sugerencia,
    type ValorCatalogoAlta,
    type ValoresEdicion,
  } from '@inventario/shared';
  import { ApiError, api, type ApiClient } from '#lib/api/client.ts';
  import { elegidoInicial, respaldosIniciales, textoInicial } from '#lib/edicion.ts';
  import Alert from '../ui/Alert.svelte';
  import FechaVencimiento from './FechaVencimiento.svelte';
  import Button from '../ui/Button.svelte';
  import Datalist from '../ui/Datalist.svelte';
  import FormField from '../ui/FormField.svelte';
  import Input from '../ui/Input.svelte';
  import Select from '../ui/Select.svelte';
  import Textarea from '../ui/Textarea.svelte';
  import RespaldosCampos, { filaVacia, type FilaRespaldo } from './RespaldosCampos.svelte';

  // The form of a base de datos (design Inv-Form-Bd, HU-13, D-127): the new one, with its respaldos. It only collects
  // and shows; calling the API is the business of the screen. The proyecto and the virtual server are chosen among the
  // ones that exist; the criticidad and the state of the respaldo are chosen or typed, and a new one is added to its
  // catalog when saving (HU-06). Only the name of the user is asked: a password is never saved (RNF-SEG-06).
  interface Props {
    /** Saves. It throws `ApiError`; its `fields` say which field is wrong. */
    onSubmit: (datos: AltaBaseDatosInput) => Promise<void>;
    onCancel: () => void;
    cliente?: ApiClient;
    /** The values of the base de datos that is edited (HU-49): the form starts with them, with its respaldos; the proyecto does not change. */
    inicial?: ValoresEdicion;
    /** What a new one starts with, from the solicitud that asks for it (HU-30.1). */
    prellenado?: ValoresEdicion;
  }

  let { onSubmit, onCancel, cliente = api, inicial, prellenado }: Props = $props();

  const partida = untrack(() => inicial ?? prellenado);
  const elegido = (campo: string) => elegidoInicial(partida, campo);
  const textoDe = (campo: string) => elegido(campo)?.valor ?? '';
  const contenedor = partida?.['enContenedor'];

  type Campo =
    | 'nombre'
    | 'proyectoId'
    | 'motor'
    | 'version'
    | 'puerto'
    | 'enContenedor'
    | 'rutaServidor'
    | 'usuarioBd'
    | 'estadoRespaldo'
    | 'criticidad'
    | 'servidorVirtualId'
    | 'activo'
    | 'fechaVencimiento'
    | 'notas'
    | 'general';

  let nombre = $state(textoInicial(partida, 'nombre'));
  let proyectoTexto = $state(textoDe('proyectoId'));
  let proyectoElegido = $state<Sugerencia | null>(elegido('proyectoId'));
  let motor = $state(textoInicial(partida, 'motor'));
  let version = $state(textoInicial(partida, 'version'));
  let puerto = $state(textoInicial(partida, 'puerto'));
  let enContenedor = $state(typeof contenedor === 'boolean' ? (contenedor ? 'si' : 'no') : '');
  let rutaServidor = $state(textoInicial(partida, 'rutaServidor'));
  let usuarioBd = $state(textoInicial(partida, 'usuarioBd'));
  let estadoTexto = $state(textoDe('estadoRespaldo'));
  let estadoElegido = $state<Sugerencia | null>(elegido('estadoRespaldo'));
  let criticidadTexto = $state(textoDe('criticidad'));
  let criticidadElegida = $state<Sugerencia | null>(elegido('criticidad'));
  let servidorTexto = $state(textoDe('servidorVirtualId'));
  let servidorElegido = $state<Sugerencia | null>(elegido('servidorVirtualId'));
  let activo = $state('si');
  let notas = $state(textoInicial(partida, 'notas'));
  const vencia = textoInicial(partida, 'fechaVencimiento');
  let fechaVencimiento = $state(vencia);
  let filas = $state<FilaRespaldo[]>(
    respaldosIniciales(partida).map((r) => ({
      ...filaVacia(),
      id: r.id,
      nombre: r.nombre ?? '',
      ubicacion: r.ubicacion ?? '',
      ruta: r.ruta ?? '',
      frecuencia: r.frecuencia ?? '',
      notas: r.notas ?? '',
    })),
  );
  let enviando = $state(false);
  let errores = $state<Partial<Record<Campo, string>>>({});
  /** The errors of the respaldos by row of the screen and field (`1.ubicacion`, or `1` for the whole row). */
  let erroresRespaldos = $state<Record<string, string>>({});

  /** A value of a catalog: the one that was chosen, a name that was typed (it is added), or nothing. */
  const valorDe = (texto: string, elegido: Sugerencia | null): ValorCatalogoAlta | undefined =>
    elegido?.id != null
      ? { id: elegido.id }
      : texto.trim() !== ''
        ? { nombre: texto.trim() }
        : undefined;

  const texto = (valor: string) => (valor.trim() === '' ? undefined : valor.trim());

  /** A row that has nothing written is not a respaldo: it is left out when it is sent. */
  const tieneAlgo = (f: FilaRespaldo) =>
    [f.nombre, f.ubicacion, f.ruta, f.frecuencia, f.notas].some((v) => v.trim() !== '');

  function validar(): { campos: typeof errores; respaldos: Record<string, string> } {
    const campos: typeof errores = {};
    const problemaNombre = validarNombreRegistro(nombre.trim());
    if (problemaNombre) campos.nombre = problemaNombre;
    // The proyecto and the virtual server are chosen: the list only holds what exists
    if (proyectoElegido?.id == null) campos.proyectoId = 'Elige un proyecto de la lista.';
    if (servidorTexto.trim() !== '' && servidorElegido?.id == null) {
      campos.servidorVirtualId = 'Elige un servidor virtual de la lista.';
    }
    for (const [campo, valor, elegido, etiqueta] of [
      ['criticidad', criticidadTexto, criticidadElegida, 'la criticidad'],
      ['estadoRespaldo', estadoTexto, estadoElegido, 'el estado del respaldo'],
    ] as const) {
      if (elegido?.id == null && valor.trim() !== '') {
        const problema = validarValorCatalogo(valor.trim(), etiqueta);
        if (problema) campos[campo] = problema;
      }
    }
    for (const [campo, valor, max, etiqueta] of [
      ['motor', motor, MOTOR_MAX, 'El motor'],
      ['version', version, VERSION_TEXTO_MAX, 'La versión'],
      ['puerto', puerto, PUERTO_MAX, 'El puerto'],
      ['rutaServidor', rutaServidor, RUTA_SERVIDOR_MAX, 'La ruta en el servidor'],
      ['usuarioBd', usuarioBd, USUARIO_BD_MAX, 'El usuario de la base de datos'],
    ] as const) {
      const problema = validarTextoMax(valor.trim(), max, etiqueta);
      if (problema) campos[campo] = problema;
    }
    const problemaFecha = validarVencimiento(fechaVencimiento, vencia);
    if (problemaFecha) campos.fechaVencimiento = problemaFecha;
    const problemaNotas = validarNotas(notas.trim());
    if (problemaNotas) campos.notas = problemaNotas;

    const respaldos: Record<string, string> = {};
    filas.forEach((f, i) => {
      // A respaldo that exists is not emptied: to take it away, it is removed
      if (f.id !== undefined && !tieneAlgo(f)) {
        respaldos[`${i}`] = 'Escribe al menos un dato del respaldo o quítalo.';
      }
      for (const [campo, valor, max, etiqueta] of [
        ['nombre', f.nombre, RESPALDO_NOMBRE_MAX, 'El nombre del respaldo'],
        ['ubicacion', f.ubicacion, RESPALDO_UBICACION_MAX, 'La ubicación'],
        ['ruta', f.ruta, RESPALDO_RUTA_MAX, 'La ruta'],
        ['frecuencia', f.frecuencia, RESPALDO_FRECUENCIA_MAX, 'La frecuencia'],
      ] as const) {
        const problema = validarTextoMax(valor.trim(), max, etiqueta);
        if (problema) respaldos[`${i}.${campo}`] = problema;
      }
      const problema = validarNotas(f.notas.trim());
      if (problema) respaldos[`${i}.notas`] = problema;
    });
    return { campos, respaldos };
  }

  /** The body, and which row of the screen each respaldo that is sent came from (the empty ones are left out). */
  function armar(): { datos: AltaBaseDatosInput; origen: number[] } {
    const origen: number[] = [];
    const respaldos: AltaRespaldoInput[] = [];
    filas.forEach((f, i) => {
      if (!tieneAlgo(f)) return;
      origen.push(i);
      respaldos.push({
        ...(f.id !== undefined && { id: f.id }),
        ...(texto(f.nombre) !== undefined && { nombre: texto(f.nombre)! }),
        ...(texto(f.ubicacion) !== undefined && { ubicacion: texto(f.ubicacion)! }),
        ...(texto(f.ruta) !== undefined && { ruta: texto(f.ruta)! }),
        ...(texto(f.frecuencia) !== undefined && { frecuencia: texto(f.frecuencia)! }),
        ...(texto(f.notas) !== undefined && { notas: texto(f.notas)! }),
      });
    });
    const criticidad = valorDe(criticidadTexto, criticidadElegida);
    const estadoRespaldo = valorDe(estadoTexto, estadoElegido);
    return {
      origen,
      datos: {
        nombre: nombre.trim(),
        proyectoId: proyectoElegido!.id!,
        activo: activo === 'si',
        respaldos,
        ...(servidorElegido?.id != null && { servidorVirtualId: servidorElegido.id }),
        ...(criticidad !== undefined && { criticidad }),
        ...(estadoRespaldo !== undefined && { estadoRespaldo }),
        ...(texto(motor) !== undefined && { motor: texto(motor)! }),
        ...(texto(version) !== undefined && { version: texto(version)! }),
        ...(texto(puerto) !== undefined && { puerto: texto(puerto)! }),
        ...(enContenedor !== '' && { enContenedor: enContenedor === 'si' }),
        ...(texto(rutaServidor) !== undefined && { rutaServidor: texto(rutaServidor)! }),
        ...(texto(usuarioBd) !== undefined && { usuarioBd: texto(usuarioBd)! }),
        ...(texto(notas) !== undefined && { notas: texto(notas)! }),
        ...(fechaVencimiento !== '' && { fechaVencimiento }),
      },
    };
  }

  /** What the API says of a respaldo is by the row that it received: it goes back to the row of the screen. */
  function aFilasDeLaPantalla(fields: Record<string, string>, origen: number[]) {
    const campos: Record<string, string> = {};
    const respaldos: Record<string, string> = {};
    for (const [clave, mensaje] of Object.entries(fields)) {
      const m = /^respaldos\.(\d+)(?:\.(.+))?$/.exec(clave);
      if (!m) {
        campos[clave] = mensaje;
        continue;
      }
      const fila = origen[Number(m[1])];
      if (fila === undefined) campos['respaldos'] = mensaje;
      else respaldos[m[2] ? `${fila}.${m[2]}` : `${fila}`] = mensaje;
    }
    return { campos, respaldos };
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (enviando) return;
    const encontrados = validar();
    errores = encontrados.campos;
    erroresRespaldos = encontrados.respaldos;
    if (Object.keys(encontrados.campos).length > 0 || Object.keys(encontrados.respaldos).length > 0) {
      return;
    }
    enviando = true;
    const { datos, origen } = armar();
    try {
      await onSubmit(datos);
    } catch (failure) {
      if (failure instanceof ApiError && failure.fields) {
        const { campos, respaldos } = aFilasDeLaPantalla(failure.fields, origen);
        errores = campos as typeof errores;
        erroresRespaldos = respaldos;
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
  {#if (errores as Record<string, string | undefined>)['respaldos']}
    <Alert tone="danger">{(errores as Record<string, string | undefined>)['respaldos']}</Alert>
  {/if}

  <div class="grid grid-cols-[repeat(auto-fit,minmax(280px,1fr))] items-start gap-x-6 gap-y-5">
    <FormField id="nombre" label="Nombre" required error={errores.nombre}>
      {#snippet control(field)}
        <Input
          {...field}
          bind:value={nombre}
          placeholder="Ej. Base de datos de becas"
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

    <FormField id="motor" label="Motor" error={errores.motor}>
      {#snippet control(field)}
        <Datalist
          {...field}
          entidad="motor"
          bind:value={motor}
          placeholder="Ej. PostgreSQL"
          maxlength={MOTOR_MAX}
          sinParecido
          {cliente}
        />
      {/snippet}
    </FormField>

    <FormField id="version" label="Versión" error={errores.version}>
      {#snippet control(field)}
        <Input
          {...field}
          bind:value={version}
          placeholder="Ej. 14.9"
          maxlength={VERSION_TEXTO_MAX}
          autocomplete="off"
        />
      {/snippet}
    </FormField>

    <FormField
      id="puerto"
      label="Puerto"
      error={errores.puerto}
      hint="Un número o varios, por ejemplo 5432."
    >
      {#snippet control(field)}
        <Input {...field} bind:value={puerto} maxlength={PUERTO_MAX} autocomplete="off" />
      {/snippet}
    </FormField>

    <FormField id="en-contenedor" label="¿En contenedor?" error={errores.enContenedor}>
      {#snippet control(field)}
        <Select {...field} bind:value={enContenedor}>
          <option value="">Sin definir</option>
          <option value="si">Sí</option>
          <option value="no">No</option>
        </Select>
      {/snippet}
    </FormField>

    <FormField
      id="ruta-servidor"
      label="Ruta en el servidor"
      error={errores.rutaServidor}
      hint="Por ejemplo /var/lib/postgresql/14/main."
    >
      {#snippet control(field)}
        <Input
          {...field}
          bind:value={rutaServidor}
          class="font-mono"
          maxlength={RUTA_SERVIDOR_MAX}
          autocomplete="off"
          spellcheck={false}
        />
      {/snippet}
    </FormField>

    <FormField
      id="usuario-bd"
      label="Usuario de la base de datos"
      error={errores.usuarioBd}
      hint="Solo el nombre del usuario. No escribas contraseñas: este sistema no las guarda."
    >
      {#snippet control(field)}
        <Input
          {...field}
          bind:value={usuarioBd}
          maxlength={USUARIO_BD_MAX}
          autocomplete="off"
          spellcheck={false}
        />
      {/snippet}
    </FormField>

    <FormField id="estado-respaldo" label="Respaldo" error={errores.estadoRespaldo}>
      {#snippet control(field)}
        <Datalist
          {...field}
          entidad="estado_respaldo"
          bind:value={estadoTexto}
          bind:seleccion={estadoElegido}
          placeholder="Ej. Sí, No o Próximo a respaldar"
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

    <FormField
      id="servidor-virtual"
      label="Servidor virtual"
      error={errores.servidorVirtualId}
      hint="El servidor donde está instalada."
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
        label="¿La base de datos está activa?"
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

  <RespaldosCampos bind:filas errores={erroresRespaldos} />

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
    <Button type="submit" espera={enviando && 'Guardando…'}>{inicial ? 'Guardar cambios' : 'Crear base de datos'}</Button>
  </div>
</form>
