<script lang="ts">
  import {
    BUSQUEDA_MAX,
    ENTIDAD_CON_DEPENDENCIA,
    normalizarTexto,
    type EntidadSugerencia,
    type Parecido,
    type Sugerencia,
  } from '@inventario/shared';
  import { onDestroy } from 'svelte';
  import type { HTMLInputAttributes } from 'svelte/elements';
  import { api, type ApiClient } from '#lib/api/client.ts';
  import { pedirParecido, pedirSugerencias } from '#lib/sugerencias.ts';
  import AvisoParecido from './AvisoParecido.svelte';
  import Input from './Input.svelte';

  // A text field that suggests the values that already exist while you type (HU-06, D-41), and warns when what was
  // typed looks like one that exists. It is a combobox of our own, not the native <datalist>: the box under the field
  // has the look of the design, and the warning goes next to it.
  //
  //   <FormField id="proyecto" label="Proyecto">
  //     {#snippet control(field)}
  //       <Datalist {...field} entidad="proyecto" bind:value={nombre} bind:seleccion />
  //     {/snippet}
  //   </FormField>
  //
  // The component gives the form the text (`value`) and the record that was chosen (`seleccion`, null while the text
  // is new). What to do with a new text is the form's: the DBA adds the value to the catalog, the programador leaves it
  // as text in the request. A failure of the suggestions never gets in the way: the field is then a plain field.
  interface Props extends Omit<HTMLInputAttributes, 'value' | 'size' | 'list'> {
    entidad: EntidadSugerencia;
    /** The areas are searched inside one dependencia; without it there is nothing to suggest. */
    dependenciaId?: number;
    value?: string;
    /** The existing record that the person chose, or null while the text is not one. */
    seleccion?: Sugerencia | null;
    invalid?: boolean;
    /** Route of an existing record ("Ver el existente"). Without it the button selects the record. */
    verExistente?: (existente: Sugerencia) => string | undefined;
    /**
     * The list is a choice of what exists (the IP that a host can take), not a name that is created: nothing is asked
     * about "a similar one already exists".
     */
    sinParecido?: boolean;
    /**
     * A text that is the same as an existing record (once normalized) selects it when the person finishes typing,
     * instead of only warning (HU-20). A deactivated record is not selected on its own.
     */
    elegirExacto?: boolean;
    /** Called when the person chooses an existing record (from the list or from the warning). */
    onelegir?: (elegido: Sugerencia) => void;
    /** Milliseconds without typing before the suggestions are asked for. */
    retraso?: number;
    cliente?: ApiClient;
  }

  const uid = $props.id();
  let {
    id = `datalist-${uid}`,
    entidad,
    dependenciaId,
    value = $bindable(''),
    seleccion = $bindable(null),
    invalid = false,
    sinParecido = false,
    elegirExacto = false,
    verExistente,
    onelegir,
    retraso = 200,
    cliente = api,
    ...rest
  }: Props = $props();

  let abierta = $state(false);
  let opciones = $state<Sugerencia[]>([]);
  let activa = $state(-1);
  let parecido = $state<Parecido | null>(null);
  /** Only the answer to the last request is used: a slow one must not overwrite a newer one. */
  let pedidoSugerencias = 0;
  let pedidoParecido = 0;
  let espera: ReturnType<typeof setTimeout> | undefined;

  const puedeBuscar = $derived(entidad !== ENTIDAD_CON_DEPENDENCIA || dependenciaId !== undefined);
  const mostrar = $derived(abierta && opciones.length > 0);
  const listaId = $derived(`${id}-lista`);

  const buscable = (texto: string) => puedeBuscar && texto.trim().length <= BUSQUEDA_MAX;

  async function cargar(texto: string) {
    const mio = ++pedidoSugerencias;
    if (!buscable(texto)) {
      opciones = [];
      return;
    }
    try {
      const lista = await pedirSugerencias(entidad, texto, { dependenciaId }, cliente);
      if (mio !== pedidoSugerencias) return;
      opciones = lista;
      activa = -1;
    } catch {
      if (mio === pedidoSugerencias) opciones = [];
    }
  }

  /** The person finished typing: does what is written look like something that exists? */
  async function revisarParecido() {
    const mio = ++pedidoParecido;
    const texto = value.trim();
    const yaElegido = seleccion && normalizarTexto(seleccion.valor) === normalizarTexto(texto);
    if (sinParecido || texto === '' || yaElegido || !buscable(texto)) {
      parecido = null;
      return;
    }
    try {
      const hallado = await pedirParecido(entidad, texto, dependenciaId, cliente);
      if (mio !== pedidoParecido) return;
      if (elegirExacto && hallado.exacto && hallado.exacto.activo !== false) {
        elegir(hallado.exacto);
        return;
      }
      parecido = hallado.exacto || hallado.similares.length > 0 ? hallado : null;
    } catch {
      if (mio === pedidoParecido) parecido = null;
    }
  }

  function elegir(elegido: Sugerencia) {
    clearTimeout(espera);
    pedidoSugerencias++;
    pedidoParecido++;
    value = elegido.valor;
    seleccion = elegido;
    abierta = false;
    activa = -1;
    parecido = null;
    onelegir?.(elegido);
  }

  function alEscribir(event: Event) {
    const texto = (event.currentTarget as HTMLInputElement).value;
    value = texto;
    if (seleccion && seleccion.valor !== texto) seleccion = null;
    pedidoParecido++;
    parecido = null;
    abierta = true;
    clearTimeout(espera);
    espera = setTimeout(() => void cargar(texto), retraso);
  }

  function alEntrar() {
    abierta = true;
    void cargar(value);
  }

  function alSalir() {
    clearTimeout(espera);
    pedidoSugerencias++;
    abierta = false;
    activa = -1;
    void revisarParecido();
  }

  function alTeclear(event: KeyboardEvent) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!abierta) {
        abierta = true;
        void cargar(value);
        return;
      }
      if (opciones.length === 0) return;
      activa =
        event.key === 'ArrowDown'
          ? (activa + 1) % opciones.length
          : activa <= 0
            ? opciones.length - 1
            : activa - 1;
    } else if (event.key === 'Enter') {
      const resaltada = mostrar ? opciones[activa] : undefined;
      if (resaltada) {
        // The Enter chooses the option; it does not send the form.
        event.preventDefault();
        elegir(resaltada);
      } else {
        clearTimeout(espera);
        abierta = false;
        void revisarParecido();
      }
    } else if (event.key === 'Escape' && mostrar) {
      // Closes the list only; whatever is behind (a dialog) stays open.
      event.preventDefault();
      event.stopPropagation();
      abierta = false;
      activa = -1;
    }
  }

  onDestroy(() => clearTimeout(espera));
</script>

<div class="relative">
  <Input
    {...rest}
    {id}
    bind:value
    {invalid}
    role="combobox"
    autocomplete="off"
    aria-autocomplete="list"
    aria-expanded={mostrar}
    aria-controls={listaId}
    aria-activedescendant={mostrar && activa >= 0 ? `${id}-op-${activa}` : undefined}
    oninput={alEscribir}
    onfocus={alEntrar}
    onblur={alSalir}
    onkeydown={alTeclear}
  />
  {#if mostrar}
    <ul
      id={listaId}
      role="listbox"
      class="absolute z-20 m-0 mt-1 max-h-60 w-full list-none overflow-auto rounded-md border border-line bg-white p-1 shadow-md"
    >
      {#each opciones as opcion, i (opcion.id ?? opcion.valor)}
        <!-- The keyboard is handled by the field (aria-activedescendant); the click is for the mouse. -->
        <!-- svelte-ignore a11y_click_events_have_key_events -->
        <li
          id="{id}-op-{i}"
          role="option"
          aria-selected={i === activa}
          class="cursor-pointer rounded-sm px-2.5 py-1.5 text-[13px] text-ink {i === activa
            ? 'bg-sidebar'
            : 'hover:bg-sidebar'}"
          onmousedown={(event) => event.preventDefault()}
          onclick={() => elegir(opcion)}
        >
          {opcion.valor}
        </li>
      {/each}
    </ul>
  {/if}
  <p class="sr-only" aria-live="polite">
    {mostrar ? `${opciones.length} sugerencias disponibles` : ''}
  </p>
  {#if parecido}
    <AvisoParecido {entidad} {parecido} onver={elegir} href={verExistente} />
  {/if}
</div>
