<script lang="ts">
  import type { Snippet } from 'svelte';
  import { cn } from '#lib/utils.ts';
  import Icon from './Icon.svelte';

  // Notice inside the page (design: the red box of the sign in, the grey and yellow ones of the detail).
  // The red one is announced at once (`alert`); the others politely (`status`).
  interface Props {
    tone?: 'neutral' | 'warning' | 'danger';
    class?: string;
    children: Snippet;
  }

  let { tone = 'neutral', class: className, children }: Props = $props();
</script>

<div
  role={tone === 'danger' ? 'alert' : 'status'}
  class={cn(
    'flex items-start gap-2.5 rounded-md border px-3.5 py-3 text-[13px] leading-snug',
    tone === 'neutral' && 'border-disabled-line bg-disabled text-muted',
    tone === 'warning' && 'border-warning-line bg-warning-bg text-warning',
    tone === 'danger' && 'border-danger-line bg-danger-bg text-danger',
    className,
  )}
>
  {#if tone !== 'neutral'}
    <Icon name="alerta" size={16} strokeWidth={2} class="mt-0.5 shrink-0" />
  {/if}
  <div>{@render children()}</div>
</div>
