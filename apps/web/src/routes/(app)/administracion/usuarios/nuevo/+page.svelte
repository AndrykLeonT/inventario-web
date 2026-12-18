<script lang="ts">
  import { goto } from '$app/navigation';
  import UsuarioForm, { type DatosUsuario } from '#lib/components/usuarios/UsuarioForm.svelte';
  import { toast } from '#lib/feedback/toast.svelte.ts';
  import { crearUsuario } from '#lib/usuarios.ts';

  // Nuevo usuario (design Usr-Form, HU-03): name, name of user, role and initial password. The person has to change
  // the password the first time they sign in.
  const volver = () => goto('/administracion/usuarios');

  async function guardar(datos: DatosUsuario) {
    await crearUsuario({
      nombreCompleto: datos.nombreCompleto,
      usuario: datos.usuario,
      rol: datos.rol,
      contrasena: datos.contrasena,
    });
    toast.success('Usuario creado');
    await volver();
  }
</script>

<svelte:head>
  <title>Nuevo usuario · Inventario de servicios y solicitudes</title>
</svelte:head>

<div class="mx-auto box-border flex max-w-400 flex-col gap-4 p-8">
  <nav aria-label="Ruta de navegación" class="text-[13px] text-muted">
    <a href="/administracion/usuarios" class="text-primary no-underline">Usuarios</a> › <span class="text-ink">Nuevo usuario</span>
  </nav>
  <h1 class="m-0 text-[26px] font-bold tracking-[-0.01em] text-ink">Nuevo usuario</h1>
  <UsuarioForm modo="nuevo" onSubmit={guardar} onCancel={volver} />
</div>
