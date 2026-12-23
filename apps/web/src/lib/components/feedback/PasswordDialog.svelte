<script lang="ts">
  import { Dialog } from 'bits-ui';
  import { esperar, prefiereMenosMovimiento } from '#lib/animaciones.ts';
  import { ApiError } from '#lib/api/client.ts';
  import type { PasswordOptions } from '#lib/feedback/dialogs.svelte.ts';
  import Alert from '../ui/Alert.svelte';
  import Button from '../ui/Button.svelte';
  import FormField from '../ui/FormField.svelte';
  import PasswordInput from '../ui/PasswordInput.svelte';
  import RequisitosContrasena from '../ui/RequisitosContrasena.svelte';

  // A password is needed to do an action (design: Usr-Dialogo-Restablecer*). The password is checked by the API, not
  // here: what it answers goes under the field. Esc and "Cancelar" close it; a click outside does not, so that what
  // was typed is not lost. While the action runs it cannot be closed.
  interface Props {
    options: PasswordOptions;
    onSettle: (done: boolean) => void;
  }

  let { options, onSettle }: Props = $props();

  let password = $state('');
  let sending = $state(false);
  let error = $state<string | undefined>();
  let general = $state<string | undefined>();

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (sending) return;
    if (password === '') {
      error = `Escribe ${options.label.charAt(0).toLowerCase()}${options.label.slice(1)}.`;
      return;
    }
    sending = true;
    error = general = undefined;
    try {
      await options.submit(password);
      await cerrar(true);
    } catch (failure) {
      if (failure instanceof ApiError) {
        const own = failure.fields?.[options.field];
        if (own) error = own;
        else general = failure.message;
      } else general = 'Ocurrió un error inesperado.';
      // A password that the API refused is not kept in the field.
      if (error && !options.requirements) password = '';
    } finally {
      sending = false;
    }
  }

  let cerrando = $state(false);
  /** Lets the exit be seen before the screen takes the dialog away (HT-30). */
  async function cerrar(hecho: boolean) {
    if (cerrando) return;
    cerrando = true;
    // Without movement it closes at once, in the same tick.
    if (!prefiereMenosMovimiento()) await esperar(120);
    onSettle(hecho);
  }
</script>

<Dialog.Root bind:open={() => true, (open) => !open && !sending && void cerrar(false)}>
  <Dialog.Portal>
    <Dialog.Overlay class={['anim-fondo-dialogo fixed inset-0 z-40 bg-ink/40', cerrando && 'saliendo']} />
    <Dialog.Content
      interactOutsideBehavior="ignore"
      class={['anim-dialogo fixed top-1/2 left-1/2 z-50 box-border w-full max-w-120 -translate-x-1/2 -translate-y-1/2 rounded-lg border border-line bg-white p-6', cerrando && 'saliendo']}
    >
      <form onsubmit={submit} novalidate class="flex flex-col gap-3">
        <Dialog.Title class="m-0 text-lg font-semibold">{options.title}</Dialog.Title>
        {#if options.description}
          <Dialog.Description class="m-0 text-sm leading-normal text-muted">
            {options.description}
          </Dialog.Description>
        {/if}

        {#if general}<Alert tone="danger">{general}</Alert>{/if}

        <FormField id="dialog-password" label={options.label} required {error}>
          {#snippet control(field)}
            <PasswordInput
              {...field}
              size="md"
              bind:value={password}
              placeholder={options.placeholder}
              autocomplete="off"
            />
          {/snippet}
        </FormField>

        {#if options.requirements}<RequisitosContrasena contrasena={password} />{/if}

        <div class="flex justify-end gap-2 pt-2">
          <Button variant="secondary" disabled={sending} onclick={() => void cerrar(false)}>
            {options.cancelLabel ?? 'Cancelar'}
          </Button>
          <Button type="submit" variant={options.tone === 'danger' ? 'danger' : 'primary'} espera={sending && 'Guardando…'}>
            {options.confirmLabel ?? 'Aceptar'}
          </Button>
        </div>
      </form>
    </Dialog.Content>
  </Dialog.Portal>
</Dialog.Root>
