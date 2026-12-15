<script lang="ts">
  import type { Snippet } from 'svelte';
  import '@fontsource/ibm-plex-sans/latin-400.css';
  import '@fontsource/ibm-plex-sans/latin-500.css';
  import '@fontsource/ibm-plex-sans/latin-600.css';
  import '@fontsource/ibm-plex-sans/latin-700.css';
  import '../app.css';
  import DialogHost from '#lib/components/feedback/DialogHost.svelte';
  import Toaster from '#lib/components/feedback/Toaster.svelte';

  let { children }: { children: Snippet } = $props();
</script>

{@render children()}

<!-- Notices and dialogs that any screen can open (HT-25). -->
<Toaster />
<DialogHost />
