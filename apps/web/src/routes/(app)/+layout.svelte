<script lang="ts">
  import { onMount, type Snippet } from 'svelte';
  import { goto, onNavigate } from '$app/navigation';
  import { page } from '$app/state';
  import { prefiereMenosMovimiento } from '#lib/animaciones.ts';
  import { onSessionEnded } from '#lib/api/client.ts';
  import AppShell from '#lib/components/layout/AppShell.svelte';
  import { salir } from '#lib/salir.ts';
  import type { LayoutData } from './$types';

  let { data, children }: { data: LayoutData; children: Snippet } = $props();

  // The session ended in the middle of a screen (60 minutes without activity): back to the sign in.
  onMount(() => onSessionEnded(() => void goto('/login', { invalidateAll: true })));

  // Only the content changes (HT-30, N1). Filters, pages, order and tabs change the query alone: they do not move.
  onNavigate((navegacion) => {
    if (!document.startViewTransition || prefiereMenosMovimiento()) return;
    if (navegacion.from?.url.pathname === navegacion.to?.url.pathname) return;
    return new Promise((resolve) => {
      document.startViewTransition(async () => {
        resolve();
        await navegacion.complete;
      });
    });
  });
</script>

<AppShell
  usuario={data.usuario}
  pathname={page.url.pathname}
  cuentaHref="/mi-cuenta"
  onCerrarSesion={salir}
>
  {@render children()}
</AppShell>
