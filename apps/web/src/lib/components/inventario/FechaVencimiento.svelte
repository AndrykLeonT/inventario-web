<script lang="ts">
  import { untrack } from 'svelte';
  import { minVencimientoCalendario } from '@inventario/shared';
  import Checkbox from '../ui/Checkbox.svelte';
  import FormField from '../ui/FormField.svelte';
  import Input from '../ui/Input.svelte';

  // The fecha de vencimiento of a form (HU-46, D-150): a calendar that blocks the first month, or «Indefinido».
  // `fecha` empty is indefinido.
  let { fecha = $bindable(''), error }: { fecha: string; error?: string | undefined } = $props();

  let conFecha = $state(untrack(() => fecha !== ''));
  const minima = minVencimientoCalendario();
</script>

<div class="flex flex-col gap-1.5">
  <FormField id="fecha-vencimiento" label="Fecha de vencimiento" {error}>
    {#snippet control(field)}
      <Input {...field} type="date" min={minima} disabled={!conFecha} bind:value={fecha} />
    {/snippet}
  </FormField>
  <Checkbox
    checked={!conFecha}
    onchange={(event: Event) => {
      conFecha = !(event.currentTarget as HTMLInputElement).checked;
      if (!conFecha) fecha = '';
    }}
  >
    Indefinido
  </Checkbox>
</div>
