<script lang="ts">
  import type { Snippet } from 'svelte';
  import { page } from '$app/state';
  import AppShell from '#lib/components/layout/AppShell.svelte';
  import type { LayoutData } from './$types';

  let { data, children }: { data: LayoutData; children: Snippet } = $props();
</script>

<AppShell usuario={data.usuario} pathname={page.url.pathname}>
  {@render children()}
</AppShell>
