<script lang="ts">
  import {
    minVencimientoCalendario,
    NOMBRE_REGISTRO_MAX,
    TARJETA_TEXTO_MAX,
    type CatalogosSolicitud,
    type ValorSeleccionable,
  } from '@inventario/shared';
  import { api, type ApiClient } from '#lib/api/client.ts';
  import { ETIQUETA_TIPO, type CapturaTarjeta } from '#lib/solicitud-tarjetas.ts';
  import Button from '../ui/Button.svelte';
  import Checkbox from '../ui/Checkbox.svelte';
  import Datalist from '../ui/Datalist.svelte';
  import FormField from '../ui/FormField.svelte';
  import Input from '../ui/Input.svelte';
  import Select from '../ui/Select.svelte';
  import Textarea from '../ui/Textarea.svelte';

  // One servicio that is asked (design Solicitud-Paso2): only the name is required.
  interface Props {
    tarjeta: CapturaTarjeta;
    catalogos: CatalogosSolicitud | undefined;
    errores: Record<string, string>;
    onQuitar: () => void;
    cliente?: ApiClient;
  }

  let { tarjeta = $bindable(), catalogos, errores, onQuitar, cliente = api }: Props = $props();

  const id = (campo: string) => `tarjeta-${tarjeta.clave}-${campo}`;
  const minima = minVencimientoCalendario();
  const titulo = $derived(
    `${ETIQUETA_TIPO[tarjeta.tipo]}${tarjeta.nombre.trim() ? ` · ${tarjeta.nombre.trim()}` : ''}`,
  );
</script>

{#snippet lista(
  campo: 'tipoComponenteId' | 'arquitecturaId' | 'despliegueId' | 'criticidadId' | 'estiloId',
  etiqueta: string,
  valores: ValorSeleccionable[] | undefined,
)}
  <FormField id={id(campo)} label={etiqueta} error={errores[campo]}>
    {#snippet control(field)}
      <Select {...field} bind:value={tarjeta[campo]}>
        <option value="">Selecciona</option>
        {#each valores ?? [] as valor (valor.id)}
          <option value={String(valor.id)}>{valor.nombre}</option>
        {/each}
      </Select>
    {/snippet}
  </FormField>
{/snippet}

{#snippet texto(
  campo: 'versionApi' | 'versionLenguaje' | 'version' | 'usuarioBd' | 'puerto',
  etiqueta: string,
)}
  <FormField id={id(campo)} label={etiqueta} error={errores[campo]}>
    {#snippet control(field)}
      <Input {...field} bind:value={tarjeta[campo]} maxlength={TARJETA_TEXTO_MAX[campo]} />
    {/snippet}
  </FormField>
{/snippet}

{#snippet lenguaje()}
  <FormField
    id={id('lenguajeFramework')}
    label="Lenguaje o framework"
    error={errores['lenguajeFramework']}
  >
    {#snippet control(field)}
      <Datalist
        {...field}
        entidad="lenguaje_framework"
        bind:value={tarjeta.lenguajeFramework}
        maxlength={TARJETA_TEXTO_MAX.lenguajeFramework}
        {cliente}
      />
    {/snippet}
  </FormField>
{/snippet}

<section class="rounded-lg border border-line bg-white" aria-label={titulo} data-testid="tarjeta">
  <header class="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
    <h3 class="m-0 text-sm font-semibold break-all text-ink">{titulo}</h3>
    {#if tarjeta.creada}
      <span class="text-xs text-muted">Ya creado: no se puede cambiar ni quitar</span>
    {:else}
      <Button variant="secondary" size="sm" onclick={onQuitar}>Quitar</Button>
    {/if}
  </header>

  <fieldset disabled={tarjeta.creada} class="m-0 flex min-w-0 flex-col gap-4 border-0 p-4">
    <div class="grid grid-cols-[repeat(auto-fit,minmax(240px,1fr))] items-start gap-4">
      <FormField id={id('nombre')} label="Nombre" required error={errores['nombre']}>
        {#snippet control(field)}
          <Input {...field} bind:value={tarjeta.nombre} maxlength={NOMBRE_REGISTRO_MAX} />
        {/snippet}
      </FormField>

      {#if tarjeta.tipo === 'aplicacion'}
        {@render lista('tipoComponenteId', 'Tipo de componente', catalogos?.tipoComponente)}
        {@render lista('arquitecturaId', 'Arquitectura', catalogos?.arquitectura)}
        {@render lista('despliegueId', 'Despliegue', catalogos?.despliegue)}
        {@render lista('criticidadId', 'Criticidad', catalogos?.criticidad)}
        {@render lenguaje()}
        {@render texto('versionLenguaje', 'Versión del lenguaje')}
      {:else if tarjeta.tipo === 'api'}
        {@render lista('estiloId', 'Estilo de la API', catalogos?.estiloApi)}
        {@render texto('versionApi', 'Versión de la API')}
        {@render lenguaje()}
        {@render texto('versionLenguaje', 'Versión del lenguaje')}
      {:else}
        <FormField id={id('motor')} label="Motor" error={errores['motor']}>
          {#snippet control(field)}
            <Datalist
              {...field}
              entidad="motor"
              bind:value={tarjeta.motor}
              maxlength={TARJETA_TEXTO_MAX.motor}
              {cliente}
            />
          {/snippet}
        </FormField>
        {@render texto('version', 'Versión del motor')}
        {@render texto('usuarioBd', 'Usuario de la base de datos')}
        {@render texto('puerto', 'Puerto')}
      {/if}

      <div class="flex flex-col gap-2">
        <FormField
          id={id('fecha')}
          label="Fecha de vencimiento"
          error={errores['fechaVencimiento']}
        >
          {#snippet control(field)}
            <Input
              {...field}
              type="date"
              min={minima}
              disabled={!tarjeta.conFecha}
              bind:value={tarjeta.fecha}
            />
          {/snippet}
        </FormField>
        <Checkbox
          id={id('indefinido')}
          checked={!tarjeta.conFecha}
          onchange={(event) => (tarjeta.conFecha = !event.currentTarget.checked)}
        >
          Indefinido
        </Checkbox>
      </div>
    </div>

    <FormField
      id={id('notas')}
      label="Notas"
      error={errores['notas']}
      hint="Nunca escribas contraseñas ni llaves de acceso."
    >
      {#snippet control(field)}
        <Textarea {...field} bind:value={tarjeta.notas} rows={3} maxlength={TARJETA_TEXTO_MAX.notas} />
      {/snippet}
    </FormField>

    <p class="m-0 text-xs text-muted">
      Solo el nombre es obligatorio. El departamento completará los demás datos al ejecutar la
      solicitud.
    </p>
  </fieldset>
</section>
