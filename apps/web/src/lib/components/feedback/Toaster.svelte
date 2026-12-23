<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import { toast } from '#lib/feedback/toast.svelte.ts';
  import { cn } from '#lib/utils.ts';
</script>

<!-- Top right, under the header, as in the design (Inv-Aviso-*). The region exists before any notice so that
     screen readers announce the ones that arrive. -->
<div
  role="region"
  aria-label="Avisos"
  aria-live="polite"
  class="pointer-events-none fixed top-21 right-8 z-50 flex w-80 flex-col gap-2"
>
  {#each toast.items as item (item.id)}
    <div
      role="status"
      class={cn(
        'anim-aviso',
        item.saliendo && 'saliendo',
        'pointer-events-auto flex items-start gap-2.5 rounded-md border px-4 py-3 text-[13px] font-medium shadow-[0_4px_12px_rgba(9,20,19,0.12)]',
        item.tone === 'success' && 'border-success-line bg-success-bg text-success',
        item.tone === 'error' && 'border-danger-line bg-danger-bg text-danger',
      )}
    >
      <Icon
        name={item.tone === 'success' ? 'check' : 'alerta'}
        size={16}
        strokeWidth={item.tone === 'success' ? 2.5 : 2}
        class="mt-0.5 shrink-0"
      />
      <div class="min-w-0 flex-1">
        <p>{item.message}</p>
        {#if item.detail}<p class="mt-0.5 text-xs font-normal opacity-80">{item.detail}</p>{/if}
      </div>
      <button
        type="button"
        aria-label="Cerrar aviso"
        class="-mr-1 shrink-0 cursor-pointer rounded border-0 bg-transparent p-0.5 text-current opacity-70 hover:opacity-100"
        onclick={() => toast.dismiss(item.id)}
      >
        <Icon name="cerrar" size={14} strokeWidth={2} />
      </button>
    </div>
  {/each}
</div>
