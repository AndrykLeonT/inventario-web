<script lang="ts">
  import { Dialog } from 'bits-ui';
  import Button from '../ui/Button.svelte';
  import FormField from '../ui/FormField.svelte';
  import Textarea from '../ui/Textarea.svelte';
  import type { ConfirmOptions, ConfirmResult } from '#lib/feedback/dialogs.svelte.ts';

  // Confirmation of an action (design: Dialogo-Cancelar-Solicitud, Inv-Dialogo-Eliminar-*). Esc and "Cancelar"
  // answer no. A click outside does not close it, so that a reason that was being typed is not lost.
  interface Props {
    options: ConfirmOptions;
    onSettle: (result: ConfirmResult) => void;
  }

  let { options, onSettle }: Props = $props();

  const reasonMode = $derived(options.reason ?? 'none');
  let reason = $state('');
  const missingReason = $derived(reasonMode === 'required' && reason.trim() === '');

  function confirm() {
    if (missingReason) return;
    onSettle({ confirmed: true, reason: reason.trim() || undefined });
  }
</script>

<Dialog.Root open onOpenChange={(open) => !open && onSettle({ confirmed: false })}>
  <Dialog.Portal>
    <Dialog.Overlay class="fixed inset-0 z-40 bg-ink/40" />
    <Dialog.Content
      interactOutsideBehavior="ignore"
      class="fixed top-1/2 left-1/2 z-50 box-border flex w-full max-w-120 -translate-x-1/2 -translate-y-1/2 flex-col gap-3 rounded-lg border border-line bg-white p-6"
    >
      <Dialog.Title class="m-0 text-lg font-semibold">{options.title}</Dialog.Title>
      {#if options.description}
        <Dialog.Description class="m-0 text-sm leading-normal whitespace-pre-line text-muted">
          {options.description}
        </Dialog.Description>
      {/if}

      {#if reasonMode !== 'none'}
        <FormField
          id="dialog-reason"
          label={options.reasonLabel ?? (reasonMode === 'optional' ? 'Motivo (opcional)' : 'Motivo')}
          required={reasonMode === 'required'}
        >
          {#snippet control(field)}
            <Textarea {...field} bind:value={reason} required={reasonMode === 'required'} />
          {/snippet}
        </FormField>
      {/if}

      <div class="flex justify-end gap-2 pt-2">
        <Button variant="secondary" onclick={() => onSettle({ confirmed: false })}>
          {options.cancelLabel ?? 'Cancelar'}
        </Button>
        <Button variant={options.tone === 'danger' ? 'danger' : 'primary'} disabled={missingReason} onclick={confirm}>
          {options.confirmLabel ?? 'Aceptar'}
        </Button>
      </div>
    </Dialog.Content>
  </Dialog.Portal>
</Dialog.Root>
