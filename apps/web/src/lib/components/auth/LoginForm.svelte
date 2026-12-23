<script lang="ts">
  import { ApiError } from '#lib/api/client.ts';
  import Alert from '../ui/Alert.svelte';
  import Button from '../ui/Button.svelte';
  import FormField from '../ui/FormField.svelte';
  import Icon from '../ui/Icon.svelte';
  import Input from '../ui/Input.svelte';

  // Form of the sign in (design 0.1, HU-01). It only collects the data and shows what went wrong; what happens
  // with them (calling the API, going to the next screen) is the business of whoever uses it.
  interface Props {
    /** Signs in. It throws `ApiError` with a message in Spanish if it fails. */
    onSubmit: (usuario: string, contrasena: string) => Promise<void>;
  }

  let { onSubmit }: Props = $props();

  let usuario = $state('');
  let contrasena = $state('');
  let verContrasena = $state(false);
  let enviando = $state(false);
  let error = $state<string | undefined>();

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (enviando) return;
    if (usuario.trim() === '' || contrasena === '') {
      error = 'Escribe tu usuario y tu contraseña.';
      return;
    }
    enviando = true;
    error = undefined;
    try {
      await onSubmit(usuario.trim(), contrasena);
    } catch (failure) {
      // The wrong credentials, the lock and the missing user all come with the same message from the API:
      // it is shown as it is. Anything else (no network, server down) also arrives as an ApiError.
      error = failure instanceof ApiError ? failure.message : 'Ocurrió un error inesperado.';
      contrasena = '';
    } finally {
      enviando = false;
    }
  }
</script>

<form class="flex flex-col gap-4" onsubmit={submit} novalidate>
  <FormField id="usuario" label="Usuario">
    {#snippet control(field)}
      <Input
        {...field}
        invalid={error !== undefined}
        aria-describedby={error ? 'login-error' : undefined}
        bind:value={usuario}
        size="lg"
        type="text"
        placeholder="p. ej. agarcia"
        autocomplete="username"
        autocapitalize="none"
        spellcheck={false}
        required
      />
    {/snippet}
  </FormField>

  <FormField id="contrasena" label="Contraseña">
    {#snippet control(field)}
      <div class="relative">
        <Input
          {...field}
          invalid={error !== undefined}
          aria-describedby={error ? 'login-error' : undefined}
          bind:value={contrasena}
          size="lg"
          type={verContrasena ? 'text' : 'password'}
          placeholder="Ingresa tu contraseña"
          autocomplete="current-password"
          class="pr-10"
          required
        />
        <button
          type="button"
          aria-label="Mostrar u ocultar contraseña"
          aria-pressed={verContrasena}
          class="absolute top-0 right-0 flex h-10 w-10 cursor-pointer items-center justify-center border-0 bg-transparent text-accent"
          onclick={() => (verContrasena = !verContrasena)}
        >
          <Icon name="ojo" size={16} strokeWidth={2} />
        </button>
      </div>
    {/snippet}
  </FormField>

  {#if error}
    <div id="login-error">
      <Alert tone="danger">{error}</Alert>
    </div>
  {/if}

  <div class="pt-2">
    <Button type="submit" size="lg" class="w-full" espera={enviando && 'Iniciando sesión…'}>Iniciar sesión</Button>
  </div>
</form>
