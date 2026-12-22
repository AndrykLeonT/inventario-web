<script lang="ts" module>
  /** A row of the block as the form holds it: all texts, and a key that does not change while the row exists. */
  export interface FilaRespaldo {
    clave: number;
    /** The number of the respaldo when the base de datos is edited: a row without it is a new respaldo. */
    id?: number;
    nombre: string;
    ubicacion: string;
    ruta: string;
    frecuencia: string;
    notas: string;
  }

  let siguiente = 1;
  export const filaVacia = (): FilaRespaldo => ({
    clave: siguiente++,
    nombre: '',
    ubicacion: '',
    ruta: '',
    frecuencia: '',
    notas: '',
  });
</script>

<script lang="ts">
  import {
    NOTAS_MAX,
    RESPALDOS_MAX,
    RESPALDO_FRECUENCIA_MAX,
    RESPALDO_NOMBRE_MAX,
    RESPALDO_RUTA_MAX,
    RESPALDO_UBICACION_MAX,
  } from '@inventario/shared';
  import Button from '../ui/Button.svelte';
  import FormField from '../ui/FormField.svelte';
  import Input from '../ui/Input.svelte';
  import Textarea from '../ui/Textarea.svelte';

  // The respaldos of a base de datos in its form (HU-13, D-127): a list of rows that the person adds and removes. A base
  // can have none, one or several. Every field of a row is optional, but a row without anything is not saved: the form
  // leaves it out when it sends. `errores` come by row and field (`0.ubicacion`, or just `0` for the whole row).
  interface Props {
    filas: FilaRespaldo[];
    errores?: Record<string, string>;
  }

  let { filas = $bindable(), errores = {} }: Props = $props();

  const agregar = () => {
    if (filas.length < RESPALDOS_MAX) filas.push(filaVacia());
  };
  const quitar = (clave: number) => {
    filas = filas.filter((f) => f.clave !== clave);
  };
</script>

<section class="flex flex-col gap-4" aria-labelledby="titulo-respaldos-form">
  <div class="flex flex-wrap items-baseline justify-between gap-3">
    <div>
      <h2 id="titulo-respaldos-form" class="m-0 text-sm font-semibold text-ink">Respaldos</h2>
      <p class="m-0 mt-1 text-xs text-muted">
        Una base de datos puede tener uno o varios. Todos los datos de un respaldo son opcionales.
      </p>
    </div>
    <Button variant="secondary" size="sm" onclick={agregar} disabled={filas.length >= RESPALDOS_MAX}>
      Agregar respaldo
    </Button>
  </div>

  {#if filas.length === 0}
    <p class="m-0 text-[13px] text-muted">Todavía no agregas ningún respaldo.</p>
  {/if}

  {#each filas as fila, i (fila.clave)}
    <fieldset
      class="m-0 flex flex-col gap-4 rounded-md border border-line bg-sidebar p-5"
      aria-label="Respaldo {i + 1}"
    >
      <div class="flex items-center justify-between gap-3">
        <legend class="float-left p-0 text-[13px] font-semibold text-ink">Respaldo {i + 1}</legend>
        <Button variant="secondary" size="sm" onclick={() => quitar(fila.clave)}>
          Quitar<span class="sr-only"> el respaldo {i + 1}</span>
        </Button>
      </div>
      {#if errores[`${i}`]}
        <p class="m-0 text-xs font-medium text-danger" role="alert">{errores[`${i}`]}</p>
      {/if}
      <div class="grid grid-cols-[repeat(auto-fit,minmax(240px,1fr))] items-start gap-x-6 gap-y-4">
        <FormField
          id="respaldo-{fila.clave}-nombre"
          label="Nombre del respaldo"
          error={errores[`${i}.nombre`]}
        >
          {#snippet control(field)}
            <Input
              {...field}
              bind:value={fila.nombre}
              maxlength={RESPALDO_NOMBRE_MAX}
              autocomplete="off"
            />
          {/snippet}
        </FormField>
        <FormField
          id="respaldo-{fila.clave}-ubicacion"
          label="Ubicación"
          error={errores[`${i}.ubicacion`]}
          hint="Servidor o IP donde se guarda."
        >
          {#snippet control(field)}
            <Input
              {...field}
              bind:value={fila.ubicacion}
              maxlength={RESPALDO_UBICACION_MAX}
              autocomplete="off"
            />
          {/snippet}
        </FormField>
        <FormField
          id="respaldo-{fila.clave}-ruta"
          label="Ruta"
          error={errores[`${i}.ruta`]}
          hint={String.raw`Por ejemplo E:\Respaldos o /respaldos/becas.`}
        >
          {#snippet control(field)}
            <Input
              {...field}
              bind:value={fila.ruta}
              class="font-mono"
              maxlength={RESPALDO_RUTA_MAX}
              autocomplete="off"
              spellcheck={false}
            />
          {/snippet}
        </FormField>
        <FormField
          id="respaldo-{fila.clave}-frecuencia"
          label="Frecuencia"
          error={errores[`${i}.frecuencia`]}
          hint="Diario, semanal, mensual…"
        >
          {#snippet control(field)}
            <Input
              {...field}
              bind:value={fila.frecuencia}
              maxlength={RESPALDO_FRECUENCIA_MAX}
              autocomplete="off"
            />
          {/snippet}
        </FormField>
      </div>
      <FormField id="respaldo-{fila.clave}-notas" label="Notas" error={errores[`${i}.notas`]}>
        {#snippet control(field)}
          <Textarea {...field} bind:value={fila.notas} rows={2} maxlength={NOTAS_MAX} />
        {/snippet}
      </FormField>
    </fieldset>
  {/each}
</section>
