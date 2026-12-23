<script lang="ts">
  import { goto } from '$app/navigation';
  import LoginForm from '#lib/components/auth/LoginForm.svelte';
  import { iniciarSesion } from '#lib/auth.ts';

  // The API puts the session cookie; then the page loads again with the user, so the menu is the one of their role.
  async function enter(usuario: string, contrasena: string) {
    const destino = await iniciarSesion(usuario, contrasena);
    await goto(destino, { invalidateAll: true });
  }
</script>

<svelte:head>
  <title>Iniciar sesión · Inventario de servicios y solicitudes</title>
</svelte:head>

<div class="box-border flex min-h-screen items-center justify-center bg-page p-6">
  <div
    class="box-border flex min-h-145 w-full max-w-230 items-center justify-center rounded-xl bg-primary p-12"
  >
    <main class="anim-acceso box-border w-full max-w-105 rounded-lg border border-line bg-white p-8">
      <div class="mb-6 text-center">
        <h1 class="m-0 text-lg leading-snug font-semibold text-ink">
          Inventario de servicios y solicitudes
        </h1>
        <p class="mt-1 mb-0 text-xs text-muted">Departamento de Base de Datos</p>
      </div>
      <LoginForm onSubmit={enter} />
    </main>
  </div>
</div>
