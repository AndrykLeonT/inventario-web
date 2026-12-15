<script lang="ts">
  import { Dialog } from 'bits-ui';
  import Button from '../ui/Button.svelte';
  import type { BlockedOptions } from '#lib/feedback/dialogs.svelte.ts';

  // The action cannot go on, and the list says why (design: Inv-Dialogo-Bloqueado-*, Gestion-Dialogo-Faltan-Elementos).
  // It has one way out: "Entendido".
  interface Props {
    options: BlockedOptions;
    onSettle: () => void;
  }

  let { options, onSettle }: Props = $props();
</script>

<Dialog.Root open onOpenChange={(open) => !open && onSettle()}>
  <Dialog.Portal>
    <Dialog.Overlay class="fixed inset-0 z-40 bg-ink/40" />
    <Dialog.Content
      class="fixed top-1/2 left-1/2 z-50 box-border flex w-full max-w-120 -translate-x-1/2 -translate-y-1/2 flex-col gap-3 rounded-lg border border-line bg-white p-6"
    >
      <Dialog.Title class="m-0 text-lg font-semibold">{options.title}</Dialog.Title>
      {#if options.description}
        <Dialog.Description class="m-0 text-sm leading-normal text-muted">
          {options.description}
        </Dialog.Description>
      {/if}

      {#if options.items?.length}
        <ul class="m-0 max-h-72 list-none overflow-y-auto rounded-md border border-line p-0">
          {#each options.items as item, index (index)}
            <li class="flex items-center justify-between gap-2 border-b border-line px-3 py-2.5 text-[13px] last:border-b-0">
              {#if item.href}
                <a href={item.href} class="font-semibold">{item.label}</a>
              {:else}
                <span class="font-medium">{item.label}</span>
              {/if}
              {#if item.detail}<span class="shrink-0 text-xs text-muted">{item.detail}</span>{/if}
            </li>
          {/each}
        </ul>
      {/if}

      <div class="flex justify-end gap-2 pt-2">
        <Button onclick={onSettle}>{options.closeLabel ?? 'Entendido'}</Button>
      </div>
    </Dialog.Content>
  </Dialog.Portal>
</Dialog.Root>
