<script lang="ts">
  import { onMount, type Snippet } from 'svelte';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { onSessionEnded } from '#lib/api/client.ts';
  import AppShell from '#lib/components/layout/AppShell.svelte';
  import { salir } from '#lib/salir.ts';
  import type { LayoutData } from './$types';

  let { data, children }: { data: LayoutData; children: Snippet } = $props();

  // The session ended in the middle of a screen (60 minutes without activity): back to the sign in.
  onMount(() => onSessionEnded(() => void goto('/login', { invalidateAll: true })));
</script>

<AppShell
  usuario={data.usuario}
  pathname={page.url.pathname}
  cuentaHref="/mi-cuenta"
  onCerrarSesion={salir}
>
  {@render children()}
</AppShell>
