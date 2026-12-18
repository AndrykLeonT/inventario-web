<script lang="ts">
  import { ROL_ETIQUETA } from '@inventario/shared';
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { ApiError } from '#lib/api/client.ts';
  import UsuarioForm, { type DatosUsuario } from '#lib/components/usuarios/UsuarioForm.svelte';
  import Alert from '#lib/components/ui/Alert.svelte';
  import Button from '#lib/components/ui/Button.svelte';
  import { dialogs } from '#lib/feedback/dialogs.svelte.ts';
  import { toast } from '#lib/feedback/toast.svelte.ts';
  import { activar, desactivar, restablecer } from '#lib/usuarios-acciones.ts';
  import {
    actualizarUsuario,
    obtenerUsuario,
    type UsuarioCambios,
    type UsuarioFila,
  } from '#lib/usuarios.ts';
  import type { PageData } from './$types';

  // Editar usuario (design Usr-Form, HU-03, D-72, D-106): the name and the role, and the actions of the account. The
  // name of user is not changed here: each person changes theirs from Mi cuenta (D-82).
  let { data }: { data: PageData } = $props();

  let usuario = $state<UsuarioFila | undefined>();
  let errorDeCarga = $state<string | undefined>();
  const id = $derived(Number(page.params.id));
  const esPropio = $derived(usuario !== undefined && usuario.id === data.usuario.id);

  async function cargar() {
    try {
      usuario = await obtenerUsuario(id);
    } catch (failure) {
      errorDeCarga = failure instanceof ApiError ? failure.message : 'No se pudo cargar el usuario.';
    }
  }
  onMount(cargar);

  const volver = () => goto('/administracion/usuarios');

  async function guardar(datos: DatosUsuario) {
    if (!usuario) return;
    const cambios: UsuarioCambios = {};
    if (datos.nombreCompleto !== usuario.nombreCompleto) cambios.nombreCompleto = datos.nombreCompleto;
    if (datos.rol !== usuario.rol) {
      cambios.rol = datos.rol;
      if (usuario.rol === 'administrador') cambios.contrasenaAdministrador = datos.contrasenaAdministrador;
    }
    try {
      usuario = await actualizarUsuario(usuario.id, cambios);
    } catch (failure) {
      // Requests that stand in the way: the dialog lists them; the form shows the message too.
      if (failure instanceof ApiError && failure.items?.length) {
        await dialogs.showBlocked({
          title: `No se puede cambiar el rol de ${usuario.nombreCompleto}`,
          description: failure.message,
          items: failure.items,
        });
      }
      throw failure;
    }
    toast.success('Cambios guardados');
  }

  async function hacer(accion: typeof restablecer) {
    if (!usuario) return;
    if (await accion(usuario)) await cargar();
  }
</script>

<svelte:head>
  <title>Editar usuario · Inventario de servicios y solicitudes</title>
</svelte:head>

<div class="mx-auto box-border flex max-w-400 flex-col gap-4 p-8">
  <nav aria-label="Ruta de navegación" class="text-[13px] text-muted">
    <a href="/administracion/usuarios" class="text-primary no-underline">Usuarios</a> › <span class="text-ink">Editar usuario</span>
  </nav>
  <h1 class="m-0 text-[26px] font-bold tracking-[-0.01em] text-ink">Editar usuario</h1>

  {#if errorDeCarga}
    <Alert tone="danger">{errorDeCarga}</Alert>
    <div><Button variant="secondary" onclick={volver}>Volver a Usuarios</Button></div>
  {:else if usuario}
    <UsuarioForm modo="editar" {usuario} {esPropio} onSubmit={guardar} onCancel={volver}>
      <div
        class="flex flex-wrap items-center justify-between gap-3 rounded-md border border-line bg-page p-4"
      >
        <div class="flex flex-col gap-0.5">
          <span class="text-xs font-semibold text-ink">Cuenta</span>
          <span class="text-[13px] text-muted">
            Estado: <span class="font-semibold text-ink">{usuario.activo ? 'Activo' : 'Inactivo'}</span>.
            {#if esPropio}
              Esta es tu cuenta: para cambiar tu contraseña usa Mi cuenta. No puedes desactivarte.
            {:else if usuario.activo}
              Si la persona olvidó su contraseña, define una temporal.
            {:else}
              No puede iniciar sesión. Rol: {ROL_ETIQUETA[usuario.rol]}.
            {/if}
          </span>
        </div>
        {#if !esPropio}
          <div class="flex gap-2">
            <Button variant="secondary" onclick={() => hacer(restablecer)}>Restablecer contraseña</Button>
            {#if usuario.activo}
              <Button variant="secondary" class="text-danger" onclick={() => hacer(desactivar)}>
                Desactivar usuario
              </Button>
            {:else}
              <Button variant="secondary" onclick={() => hacer(activar)}>Activar usuario</Button>
            {/if}
          </div>
        {/if}
      </div>
    </UsuarioForm>
  {:else}
    <p class="m-0 text-[13px] text-muted" role="status">Cargando usuario…</p>
  {/if}
</div>
