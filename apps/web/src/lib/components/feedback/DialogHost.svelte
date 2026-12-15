<script lang="ts">
  import { dialogs } from '#lib/feedback/dialogs.svelte.ts';
  import BlockingDialog from './BlockingDialog.svelte';
  import ConfirmDialog from './ConfirmDialog.svelte';

  const current = $derived(dialogs.current);
</script>

<!-- One at a time; `{#key}` gives each dialog its own state (a reason typed in one is not carried to the next). -->
{#if current}
  {#key current}
    {#if current.kind === 'confirm'}
      <ConfirmDialog options={current.options} onSettle={(result) => dialogs.settle(result)} />
    {:else}
      <BlockingDialog options={current.options} onSettle={() => dialogs.settle()} />
    {/if}
  {/key}
{/if}
