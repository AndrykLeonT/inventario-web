<script lang="ts">
  import type { Snippet } from 'svelte';
  import '@fontsource/ibm-plex-sans/latin-400.css';
  import '@fontsource/ibm-plex-sans/latin-500.css';
  import '@fontsource/ibm-plex-sans/latin-600.css';
  import '@fontsource/ibm-plex-sans/latin-700.css';
  import '../app.css';

  let { children }: { children: Snippet } = $props();
</script>

{@render children()}
