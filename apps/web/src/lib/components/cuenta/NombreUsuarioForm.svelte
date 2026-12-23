<script lang="ts">
  import { USUARIO_MAX, USUARIO_MIN, validarNombreUsuario } from '@inventario/shared';
  import { ApiError } from '#lib/api/client.ts';
  import Button from '../ui/Button.svelte';
  import FormField from '../ui/FormField.svelte';
  import Input from '../ui/Input.svelte';

  // The name of user (HU-04, D-82): each person changes their own, and it stays unique.
  interface Props {
    /** The current name of user. */
    usuario: string;
    /** While the password is the initial or temporary one the name cannot be changed (D-104). */
    deshabilitado?: boolean;
    /** Saves the name. It throws `ApiError`; its `fields.usuario` says what is wrong. */
    onSubmit: (usuario: string) => Promise<void>;
  }

  let { usuario, deshabilitado = false, onSubmit }: Props = $props();

  let escrito = $state<string | undefined>();
  const valor = $derived(escrito ?? usuario);
  let enviando = $state(false);
  let error = $state<string | undefined>();
  const sinCambios = $derived(valor.trim() === usuario);

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (enviando || deshabilitado) return;
    const limpio = valor.trim();
    const problema = validarNombreUsuario(limpio);
    if (problema) {
      error = problema;
      return;
    }
    enviando = true;
    error = undefined;
    try {
      await onSubmit(limpio);
      escrito = undefined; // the page loads the new name and it shows again
    } catch (failure) {
      error =
        failure instanceof ApiError
          ? (failure.fields?.usuario ?? failure.message)
          : 'Ocurrió un error inesperado.';
    } finally {
      enviando = false;
    }
  }
</script>

<form onsubmit={submit} novalidate>
  <div class="flex flex-wrap items-start gap-x-4 gap-y-3">
    <div class="w-full max-w-sm">
      <FormField
        id="usuario"
        label="Nombre de usuario"
        {error}
        hint={deshabilitado
          ? 'Primero cambia tu contraseña.'
          : `De ${USUARIO_MIN} a ${USUARIO_MAX} caracteres: letras sin acentos, números, punto, guion y guion bajo.`}
      >
        {#snippet control(field)}
          <Input
            {...field}
            size="md"
            value={valor}
            oninput={(event) => (escrito = event.currentTarget.value)}
            disabled={deshabilitado}
            autocomplete="username"
            autocapitalize="none"
            spellcheck={false}
          />
        {/snippet}
      </FormField>
    </div>
    <div class="pt-[22px]">
      <Button type="submit" disabled={deshabilitado || sinCambios} espera={enviando && 'Guardando…'}>Guardar usuario</Button>
    </div>
  </div>
</form>
