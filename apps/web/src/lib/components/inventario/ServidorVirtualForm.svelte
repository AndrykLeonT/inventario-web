<script lang="ts">
  import { untrack } from 'svelte';
  import {
    NOMBRE_REGISTRO_MAX,
    NOTAS_MAX,
    VERSION_COMPOSE_PREDETERMINADA,
    VERSION_DOCKER_PREDETERMINADA,
    leerNumero,
    validarCpu,
    validarEspacioDiscoGb,
    validarMemoriaGb,
    validarNombreRegistro,
    validarNotas,
    validarVencimiento,
    validarNumDiscos,
    validarValorCatalogo,
    type AltaServidorInput,
    type Sugerencia,
    type ValoresEdicion,
    type ValorCatalogoAlta,
  } from '@inventario/shared';
  import { ApiError, api, type ApiClient } from '#lib/api/client.ts';
  import { elegidoInicial, sinoInicial, textoInicial } from '#lib/edicion.ts';
  import Alert from '../ui/Alert.svelte';
  import FechaVencimiento from './FechaVencimiento.svelte';
  import Button from '../ui/Button.svelte';
  import Checkbox from '../ui/Checkbox.svelte';
  import Datalist from '../ui/Datalist.svelte';
  import FormField from '../ui/FormField.svelte';
  import Input from '../ui/Input.svelte';
  import Select from '../ui/Select.svelte';
  import Textarea from '../ui/Textarea.svelte';

  // The form of a servidor virtual (design Inv-Form-Vm, HU-10, D-124): the new one. It only collects and shows; calling
  // the API is the business of the screen. The host físico is required and is one of the list. The IP is optional and is
  // chosen from the free ones of the type servidor virtual. The operating system and the versions are chosen or typed (a
  // new value is added to the catalog when saving, HU-06); Docker and Docker Compose come written with the usual
  // versions (D-85). The expiry date is not here: it comes with HU-46.
  interface Props {
    /** Saves. It throws `ApiError`; its `fields` say which field is wrong. */
    onSubmit: (datos: AltaServidorInput) => Promise<void>;
    onCancel: () => void;
    cliente?: ApiClient;
    /** Editing (HU-49): what the form starts with; without it, it is the alta. «¿…activo?» is not asked: Activar o Inactivar changes it. */
    inicial?: ValoresEdicion;
  }

  let { onSubmit, onCancel, cliente = api, inicial }: Props = $props();
  /** What the form starts with, read once: the form is not reset if the record changes under it. */
  const partida = untrack(() => inicial);

  type Campo =
    | 'nombre'
    | 'cpu'
    | 'memoriaGb'
    | 'numDiscos'
    | 'espacioDiscoGb'
    | 'sistemaOperativo'
    | 'versionDocker'
    | 'versionCompose'
    | 'hostFisicoId'
    | 'ipId'
    | 'migrarNube'
    | 'convertirContenedor'
    | 'activo'
    | 'fechaVencimiento'
    | 'notas'
    | 'general';

  let nombre = $state(textoInicial(partida, 'nombre'));
  let cpu = $state(textoInicial(partida, 'cpu'));
  let memoria = $state(textoInicial(partida, 'memoriaGb'));
  let discos = $state(textoInicial(partida, 'numDiscos'));
  let espacio = $state(textoInicial(partida, 'espacioDiscoGb'));
  let soTexto = $state(elegidoInicial(partida, 'sistemaOperativo')?.valor ?? '');
  let soElegido = $state<Sugerencia | null>(elegidoInicial(partida, 'sistemaOperativo'));
  // Editing, what the record has (even nothing); in the alta, the default version
  let dockerTexto = $state(
    partida ? (elegidoInicial(partida, 'versionDocker')?.valor ?? '') : VERSION_DOCKER_PREDETERMINADA,
  );
  let dockerElegido = $state<Sugerencia | null>(elegidoInicial(partida, 'versionDocker'));
  let composeTexto = $state(
    partida ? (elegidoInicial(partida, 'versionCompose')?.valor ?? '') : VERSION_COMPOSE_PREDETERMINADA,
  );
  let composeElegido = $state<Sugerencia | null>(elegidoInicial(partida, 'versionCompose'));
  let hostTexto = $state(elegidoInicial(partida, 'hostFisicoId')?.valor ?? '');
  let hostElegido = $state<Sugerencia | null>(elegidoInicial(partida, 'hostFisicoId'));
  let ipTexto = $state(elegidoInicial(partida, 'ipId')?.valor ?? '');
  let ipElegida = $state<Sugerencia | null>(elegidoInicial(partida, 'ipId'));
  let migrarNube = $state(sinoInicial(partida, 'migrarNube', false));
  let convertirContenedor = $state(sinoInicial(partida, 'convertirContenedor', false));
  let activo = $state('si');
  let notas = $state(textoInicial(partida, 'notas'));
  const vencia = textoInicial(partida, 'fechaVencimiento');
  let fechaVencimiento = $state(vencia);
  let enviando = $state(false);
  let errores = $state<Partial<Record<Campo, string>>>({});

  /** A catalog value: the one that was chosen, the name that was typed, or nothing if the field is empty. */
  const valorCatalogo = (
    texto: string,
    elegido: Sugerencia | null,
  ): ValorCatalogoAlta | undefined => {
    if (elegido?.id != null) return { id: elegido.id };
    return texto.trim() === '' ? undefined : { nombre: texto.trim() };
  };

  /** A number field that may be empty: the problem of what was written, or null. */
  const numero = (texto: string, validar: (n: number) => string | null): string | null =>
    texto.trim() === '' ? null : validar(leerNumero(texto.trim()));

  function validar(): typeof errores {
    const found: typeof errores = {};
    const problemaNombre = validarNombreRegistro(nombre.trim());
    if (problemaNombre) found.nombre = problemaNombre;
    const problemas: [Campo, string | null][] = [
      ['cpu', numero(cpu, validarCpu)],
      ['memoriaGb', numero(memoria, validarMemoriaGb)],
      ['numDiscos', numero(discos, validarNumDiscos)],
      ['espacioDiscoGb', numero(espacio, validarEspacioDiscoGb)],
    ];
    for (const [campo, problema] of problemas) if (problema) found[campo] = problema;
    const catalogos: [Campo, string, Sugerencia | null, string][] = [
      ['sistemaOperativo', soTexto, soElegido, 'el sistema operativo'],
      ['versionDocker', dockerTexto, dockerElegido, 'la versión de Docker'],
      ['versionCompose', composeTexto, composeElegido, 'la versión de Docker Compose'],
    ];
    for (const [campo, texto, elegido, etiqueta] of catalogos) {
      if (elegido?.id == null && texto.trim() !== '') {
        const problema = validarValorCatalogo(texto.trim(), etiqueta);
        if (problema) found[campo] = problema;
      }
    }
    if (hostElegido?.id == null) found.hostFisicoId = 'Elige un host físico de la lista.';
    // An IP that was written and is not one of the list cannot be saved: the list only holds what can be chosen
    if (ipTexto.trim() !== '' && ipElegida?.id == null) found.ipId = 'Elige una IP de la lista.';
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
      const so = valorCatalogo(soTexto, soElegido);
      const docker = valorCatalogo(dockerTexto, dockerElegido);
      const compose = valorCatalogo(composeTexto, composeElegido);
      await onSubmit({
        nombre: nombre.trim(),
        hostFisicoId: hostElegido!.id!,
        migrarNube,
        convertirContenedor,
        activo: activo === 'si',
        // What was left empty is not sent
        ...(cpu.trim() !== '' && { cpu: leerNumero(cpu.trim()) }),
        ...(memoria.trim() !== '' && { memoriaGb: leerNumero(memoria.trim()) }),
        ...(discos.trim() !== '' && { numDiscos: leerNumero(discos.trim()) }),
        ...(espacio.trim() !== '' && { espacioDiscoGb: leerNumero(espacio.trim()) }),
        ...(so && { sistemaOperativo: so }),
        ...(docker && { versionDocker: docker }),
        ...(compose && { versionCompose: compose }),
        ...(ipElegida?.id != null && { ipId: ipElegida.id }),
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
    <FormField id="nombre" label="Nombre" required error={errores.nombre}>
      {#snippet control(field)}
        <Input
          {...field}
          bind:value={nombre}
          placeholder="Ej. vm-web-01"
          maxlength={NOMBRE_REGISTRO_MAX}
          autocomplete="off"
          spellcheck={false}
        />
      {/snippet}
    </FormField>

    <FormField id="host" label="Host físico" required error={errores.hostFisicoId}>
      {#snippet control(field)}
        <Datalist
          {...field}
          entidad="host_fisico"
          bind:value={hostTexto}
          bind:seleccion={hostElegido}
          placeholder="Busca por nombre"
          {cliente}
        />
      {/snippet}
    </FormField>

    <FormField
      id="ip"
      label="IP"
      error={errores.ipId}
      hint="Solo se sugieren IP libres de tipo servidor virtual."
    >
      {#snippet control(field)}
        <Datalist
          {...field}
          entidad="ip_para_servidor_virtual"
          bind:value={ipTexto}
          bind:seleccion={ipElegida}
          class="font-mono"
          placeholder="Busca una IP libre"
          sinParecido
          {cliente}
        />
      {/snippet}
    </FormField>

    <FormField id="cpu" label="CPU(s)" error={errores.cpu}>
      {#snippet control(field)}
        <Input {...field} bind:value={cpu} inputmode="numeric" placeholder="Ej. 8" autocomplete="off" />
      {/snippet}
    </FormField>

    <FormField
      id="memoria"
      label="Memoria (GB)"
      error={errores.memoriaGb}
      hint="Admite dos decimales, por ejemplo 16.5."
    >
      {#snippet control(field)}
        <Input
          {...field}
          bind:value={memoria}
          inputmode="decimal"
          placeholder="Ej. 16"
          autocomplete="off"
        />
      {/snippet}
    </FormField>

    <FormField id="discos" label="Número de discos" error={errores.numDiscos}>
      {#snippet control(field)}
        <Input
          {...field}
          bind:value={discos}
          inputmode="numeric"
          placeholder="Ej. 2"
          autocomplete="off"
        />
      {/snippet}
    </FormField>

    <FormField
      id="espacio"
      label="Espacio en disco (GB)"
      error={errores.espacioDiscoGb}
      hint="El total del servidor."
    >
      {#snippet control(field)}
        <Input
          {...field}
          bind:value={espacio}
          inputmode="decimal"
          placeholder="Ej. 500"
          autocomplete="off"
        />
      {/snippet}
    </FormField>

    <FormField
      id="sistema-operativo"
      label="Sistema operativo"
      error={errores.sistemaOperativo}
      hint="Si escribes un valor nuevo, se agrega a la lista."
    >
      {#snippet control(field)}
        <Datalist
          {...field}
          entidad="sistema_operativo"
          bind:value={soTexto}
          bind:seleccion={soElegido}
          placeholder="Busca o escribe uno"
          maxlength={NOMBRE_REGISTRO_MAX}
          {cliente}
        />
      {/snippet}
    </FormField>

    <FormField id="docker" label="Versión de Docker" error={errores.versionDocker}>
      {#snippet control(field)}
        <Datalist
          {...field}
          entidad="version_docker"
          bind:value={dockerTexto}
          bind:seleccion={dockerElegido}
          placeholder="Busca o escribe una"
          maxlength={NOMBRE_REGISTRO_MAX}
          {cliente}
        />
      {/snippet}
    </FormField>

    <FormField id="compose" label="Versión de Docker Compose" error={errores.versionCompose}>
      {#snippet control(field)}
        <Datalist
          {...field}
          entidad="version_compose"
          bind:value={composeTexto}
          bind:seleccion={composeElegido}
          placeholder="Busca o escribe una"
          maxlength={NOMBRE_REGISTRO_MAX}
          {cliente}
        />
      {/snippet}
    </FormField>

    {#if !inicial}
    <FormField
      id="activo"
      label="¿El servidor está activo?"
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

  <div class="flex flex-wrap gap-x-8 gap-y-2">
    <Checkbox bind:checked={migrarNube}>Migrar a nube</Checkbox>
    <Checkbox bind:checked={convertirContenedor}>Convertir a contenedor</Checkbox>
  </div>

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
    <Button type="submit" espera={enviando && 'Guardando…'}>{inicial ? 'Guardar cambios' : 'Crear servidor virtual'}</Button>
  </div>
</form>
