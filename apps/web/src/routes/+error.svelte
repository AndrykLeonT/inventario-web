<script lang="ts">
  import { inicioPara } from '@inventario/shared';
  import { page } from '$app/state';
  import AppShell from '#lib/components/layout/AppShell.svelte';
  import PantallaError from '#lib/components/layout/PantallaError.svelte';
  import { salir } from '#lib/salir.ts';

  // The error screens (HU-02, design 0.3). The user comes from the root layout, which loaded without problem, so
  // the frame is drawn with the menu of their role. Without a session (a 404 for a stranger) it goes without frame.
  const usuario = $derived(page.data.usuario ?? null);
  const inicio = $derived(usuario ? inicioPara(usuario.rol) : '/login');
  const volver = $derived(
    !usuario ? 'Ir al inicio de sesión' : usuario.rol === 'programador' ? 'Volver a mis solicitudes' : 'Volver al inicio',
  );

  // Never `page.error.message` for the unexpected ones: it is not written for the person.
  const pantalla = $derived(
    page.status === 403
      ? {
          icono: 'candado' as const,
          titulo: 'No tienes acceso a esta pantalla',
          texto: 'Tu rol no incluye esta sección.',
        }
      : page.status === 404
        ? {
            icono: 'buscar' as const,
            titulo: 'No encontramos ese registro',
            texto: 'Puede que se haya eliminado o que no tengas permiso para verlo.',
          }
        : {
            icono: 'alerta' as const,
            titulo: 'Ocurrió un error inesperado',
            texto: 'Inténtalo de nuevo en un momento. Si sigue pasando, avisa al departamento.',
          },
  );
</script>

<svelte:head>
  <title>{pantalla.titulo} · Inventario de servicios y solicitudes</title>
</svelte:head>

{#if usuario}
  <AppShell {usuario} pathname={page.url.pathname} cuentaHref="/mi-cuenta" onCerrarSesion={salir}>
    <PantallaError {...pantalla} href={inicio} accion={volver} />
  </AppShell>
{:else}
  <div class="min-h-screen bg-page">
    <PantallaError {...pantalla} href={inicio} accion={volver} />
  </div>
{/if}
