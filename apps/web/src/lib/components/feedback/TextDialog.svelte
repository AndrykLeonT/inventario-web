<script lang="ts">
  import { Dialog } from 'bits-ui';
  import type { Sugerencia } from '@inventario/shared';
  import { ApiError } from '#lib/api/client.ts';
  import type { TextOptions } from '#lib/feedback/dialogs.svelte.ts';
  import Alert from '../ui/Alert.svelte';
  import Button from '../ui/Button.svelte';
  import Datalist from '../ui/Datalist.svelte';
  import FormField from '../ui/FormField.svelte';
  import Input from '../ui/Input.svelte';

  // A text is needed to do an action: the value of a catalog to add or rename (design: Cat-Dialogo-Agregar*,
  // Cat-Dialogo-Renombrar). What the API says about the text goes under the field and the dialog stays open. Esc and
  // "Cancelar" close it; a click outside does not, so that what was typed is not lost. While the action runs it cannot
  // be closed. With `sugerencias` the field shows the values that already exist (HU-06).
  interface Props {
    options: TextOptions;
    onSettle: (done: boolean) => void;
  }

  let { options, onSettle }: Props = $props();

  // The text starts with the value given and is the person's from then on (the dialog is made again for each use).
  // svelte-ignore state_referenced_locally
  let text = $state(options.initialValue ?? '');
  let elegido = $state<Sugerencia | null>(null);
  let sending = $state(false);
  let error = $state<string | undefined>();
  let general = $state<string | undefined>();

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (sending) return;
    const typed = text.trim();
    const problem = options.validate ? options.validate(typed) : typed === '' ? 'Escribe el valor.' : null;
    if (problem) {
      error = problem;
      return;
    }
    sending = true;
    error = general = undefined;
    try {
      await options.submit(typed);
      onSettle(true);
    } catch (failure) {
      if (failure instanceof ApiError) {
        const own = failure.fields?.[options.field];
        if (own) error = own;
        else general = failure.message;
        // A 409 of a repeated name has no field: it belongs under the field all the same.
        if (!own && failure.code === 'nombre_duplicado') {
          error = failure.message;
          general = undefined;
        }
      } else general = 'Ocurrió un error inesperado.';
    } finally {
      sending = false;
    }
  }
</script>

<Dialog.Root open onOpenChange={(open) => !open && !sending && onSettle(false)}>
  <Dialog.Portal>
    <Dialog.Overlay class="fixed inset-0 z-40 bg-ink/40" />
    <Dialog.Content
      interactOutsideBehavior="ignore"
      class="fixed top-1/2 left-1/2 z-50 box-border w-full max-w-115 -translate-x-1/2 -translate-y-1/2 rounded-lg border border-line bg-white p-6"
    >
      <form onsubmit={submit} novalidate class="flex flex-col gap-3">
        <Dialog.Title class="m-0 text-lg font-semibold">{options.title}</Dialog.Title>
        {#if options.description}
          <Dialog.Description class="m-0 text-sm leading-normal text-muted">
            {options.description}
          </Dialog.Description>
        {/if}

        {#if general}<Alert tone="danger">{general}</Alert>{/if}

        <FormField id="dialog-text" label={options.label} required {error}>
          {#snippet control(field)}
            {#if options.sugerencias}
              <Datalist
                {...field}
                entidad={options.sugerencias.entidad}
                dependenciaId={options.sugerencias.dependenciaId}
                bind:value={text}
                bind:seleccion={elegido}
                placeholder={options.placeholder}
              />
            {:else}
              <Input {...field} bind:value={text} placeholder={options.placeholder} autocomplete="off" />
            {/if}
          {/snippet}
        </FormField>

        <div class="flex justify-end gap-2 pt-2">
          <Button variant="secondary" disabled={sending} onclick={() => onSettle(false)}>
            {options.cancelLabel ?? 'Cancelar'}
          </Button>
          <Button type="submit" disabled={sending}>{options.confirmLabel ?? 'Aceptar'}</Button>
        </div>
      </form>
    </Dialog.Content>
  </Dialog.Portal>
</Dialog.Root>
