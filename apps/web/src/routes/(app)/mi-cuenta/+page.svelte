<script lang="ts">
  import { ROL_ETIQUETA, inicioPara } from '@inventario/shared';
  import { onMount } from 'svelte';
  import { goto, invalidateAll } from '$app/navigation';
  import { ApiError } from '#lib/api/client.ts';
  import CambiarContrasenaForm from '#lib/components/cuenta/CambiarContrasenaForm.svelte';
  import NombreUsuarioForm from '#lib/components/cuenta/NombreUsuarioForm.svelte';
  import Alert from '#lib/components/ui/Alert.svelte';
  import { cambiarContrasena, cambiarUsuario, obtenerCuenta, type Cuenta } from '#lib/cuenta.ts';
  import { toast } from '#lib/feedback/toast.svelte.ts';
  import type { PageData } from './$types';

  // Mi cuenta (design 0.4, HU-04): the data of the person, their name of user and the change of password.
  // With an initial or temporary password this is the only screen that opens (the layout sends everything here).
  let { data }: { data: PageData } = $props();

  let cuenta = $state<Cuenta | undefined>();
  let errorDeCarga = $state<string | undefined>();
  const obligatorio = $derived(data.usuario.debeCambiarContrasena === true);

  async function cargar() {
    try {
      cuenta = await obtenerCuenta();
    } catch (failure) {
      errorDeCarga = failure instanceof ApiError ? failure.message : 'No se pudo cargar tu cuenta.';
    }
  }
  onMount(cargar);

  async function guardarContrasena(actual: string, nueva: string) {
    const eraObligatorio = obligatorio;
    await cambiarContrasena(actual, nueva);
    toast.success('Contraseña actualizada');
    // The session is the same, but the layout must learn that the password is no longer pending.
    await invalidateAll();
    if (eraObligatorio) await goto(inicioPara(data.usuario.rol));
  }

  async function guardarUsuario(usuario: string) {
    await cambiarUsuario(usuario);
    toast.success('Cambios guardados');
    await cargar();
  }
</script>

<svelte:head>
  <title>Mi cuenta · Inventario de servicios y solicitudes</title>
</svelte:head>

<div class="box-border max-w-300 p-10">
  <h1 class="m-0 mb-6 text-[28px] font-bold tracking-[-0.015em] text-ink">Mi cuenta</h1>

  {#if obligatorio}
    <Alert tone="warning" class="mb-4">
      Tu contraseña es inicial o temporal. Debes cambiarla para seguir usando el sistema.
    </Alert>
  {/if}

  <section class="rounded-lg border border-line bg-white p-8">
    {#if errorDeCarga}
      <Alert tone="danger">{errorDeCarga}</Alert>
    {:else}
      <dl
        class="m-0 grid grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-x-8 gap-y-5 border-b border-line pb-6"
      >
        <div class="flex flex-col gap-1">
          <dt class="text-[13px] font-bold text-ink">Nombre completo</dt>
          <dd class="m-0 text-sm font-semibold text-ink">{cuenta?.nombreCompleto ?? data.usuario.nombre}</dd>
        </div>
        <div class="flex flex-col gap-1">
          <dt class="text-[13px] font-bold text-ink">Usuario</dt>
          <dd class="m-0 font-mono text-[13px] font-semibold text-ink">{cuenta?.usuario ?? '…'}</dd>
        </div>
        <div class="flex flex-col gap-1">
          <dt class="text-[13px] font-bold text-ink">Rol</dt>
          <dd class="m-0 text-sm font-semibold text-ink">{ROL_ETIQUETA[data.usuario.rol]}</dd>
        </div>
      </dl>

      <div class="mt-6 border-b border-line pb-6">
        <h2 class="m-0 mb-4 text-base font-bold text-ink">Cambiar nombre de usuario</h2>
        {#if cuenta}
          <NombreUsuarioForm
            usuario={cuenta.usuario}
            deshabilitado={obligatorio}
            onSubmit={guardarUsuario}
          />
        {/if}
      </div>

      <div class="mt-6">
        <CambiarContrasenaForm onSubmit={guardarContrasena} />
      </div>
    {/if}
  </section>
</div>
