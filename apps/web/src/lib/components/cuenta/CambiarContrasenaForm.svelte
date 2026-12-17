<script lang="ts">
  import { requisitosContrasena, validarContrasena } from '@inventario/shared';
  import { ApiError } from '#lib/api/client.ts';
  import Alert from '../ui/Alert.svelte';
  import Button from '../ui/Button.svelte';
  import FormField from '../ui/FormField.svelte';
  import Icon from '../ui/Icon.svelte';
  import PasswordInput from '../ui/PasswordInput.svelte';

  // "Cambiar contraseña" (design 0.4, HU-04): the current one, the new one twice, and the requirements marked
  // while typing. It only collects and shows; calling the API is the business of whoever uses it.
  interface Props {
    /** Changes the password. It throws `ApiError`; its `fields` (`actual`, `nueva`) say what is wrong. */
    onSubmit: (actual: string, nueva: string) => Promise<void>;
  }

  let { onSubmit }: Props = $props();

  let actual = $state('');
  let nueva = $state('');
  let repetir = $state('');
  let enviando = $state(false);
  let errores = $state<{ actual?: string; nueva?: string; repetir?: string; general?: string }>({});

  const requisitos = $derived(requisitosContrasena(nueva));

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (enviando) return;
    const found: typeof errores = {};
    if (actual === '') found.actual = 'Escribe tu contraseña actual.';
    if (nueva === '') found.nueva = 'Escribe la nueva contraseña.';
    else found.nueva = validarContrasena(nueva) ?? undefined;
    if (!found.nueva && repetir !== nueva) found.repetir = 'Las contraseñas nuevas no coinciden.';
    errores = found;
    if (found.actual || found.nueva || found.repetir) return;

    enviando = true;
    try {
      await onSubmit(actual, nueva);
      actual = nueva = repetir = '';
    } catch (failure) {
      if (failure instanceof ApiError && failure.fields) {
        errores = { actual: failure.fields.actual, nueva: failure.fields.nueva };
        if (!errores.actual && !errores.nueva) errores = { general: failure.message };
      } else {
        errores = { general: failure instanceof ApiError ? failure.message : 'Ocurrió un error inesperado.' };
      }
      // A wrong current password is never kept in the field.
      if (errores.actual) actual = '';
    } finally {
      enviando = false;
    }
  }
</script>

<form onsubmit={submit} novalidate>
  <h2 class="m-0 mb-5 text-base font-bold text-ink">Cambiar contraseña</h2>

  {#if errores.general}
    <Alert tone="danger" class="mb-5">{errores.general}</Alert>
  {/if}

  <div class="grid grid-cols-[repeat(auto-fit,minmax(280px,1fr))] items-start gap-x-6 gap-y-5">
    <FormField id="actual" label="Contraseña actual" error={errores.actual}>
      {#snippet control(field)}
        <PasswordInput
          {...field}
          size="md"
          bind:value={actual}
          placeholder="Ingresa tu contraseña actual"
          autocomplete="current-password"
        />
      {/snippet}
    </FormField>

    <FormField id="nueva" label="Nueva contraseña" error={errores.nueva}>
      {#snippet control(field)}
        <PasswordInput
          {...field}
          size="md"
          bind:value={nueva}
          placeholder="Ingresa la nueva contraseña"
          autocomplete="new-password"
        />
      {/snippet}
    </FormField>

    <FormField id="repetir" label="Repetir nueva contraseña" error={errores.repetir}>
      {#snippet control(field)}
        <PasswordInput
          {...field}
          size="md"
          bind:value={repetir}
          placeholder="Repite la nueva contraseña"
          autocomplete="new-password"
        />
      {/snippet}
    </FormField>
  </div>

  <div class="mt-5 rounded-md border border-line bg-page p-4">
    <p class="m-0 mb-2 text-xs font-semibold text-ink">Requisitos mínimos</p>
    <ul class="m-0 flex list-none flex-col gap-1.5 p-0">
      {#each requisitos as requisito (requisito.id)}
        <li
          class="flex items-center gap-2 text-[13px] {requisito.cumple ? 'text-success' : 'text-muted'}"
          data-cumple={requisito.cumple}
        >
          <span
            aria-hidden="true"
            class="flex size-4 shrink-0 items-center justify-center rounded-full border {requisito.cumple
              ? 'border-success bg-success text-white'
              : 'border-line bg-white'}"
          >
            {#if requisito.cumple}<Icon name="check" size={10} strokeWidth={3} />{/if}
          </span>
          {requisito.etiqueta}
          <span class="sr-only">{requisito.cumple ? '(cumplido)' : '(pendiente)'}</span>
        </li>
      {/each}
    </ul>
  </div>

  <div class="mt-6">
    <Button type="submit" size="lg" disabled={enviando}>Guardar contraseña</Button>
  </div>
</form>
