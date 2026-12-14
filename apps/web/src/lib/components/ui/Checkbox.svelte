<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { HTMLInputAttributes } from 'svelte/elements';
  import { cn } from '#lib/utils.ts';

  interface Props extends Omit<HTMLInputAttributes, 'type' | 'children'> {
    checked?: boolean;
    children: Snippet;
  }

  let { checked = $bindable(false), class: className, children, ...rest }: Props = $props();
</script>

<label class={cn('flex h-9 items-center gap-2.5 text-[13px]', className)}>
  <input type="checkbox" bind:checked class="m-0 size-4 accent-primary" {...rest} />
  {@render children()}
</label>
