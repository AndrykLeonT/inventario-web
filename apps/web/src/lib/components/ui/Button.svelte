<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { HTMLButtonAttributes } from 'svelte/elements';
  import { cn } from '#lib/utils.ts';

  // Sizes of the design: 32 px (header), 36 px (forms, default) and 40 px (sign in).
  interface Props extends HTMLButtonAttributes {
    variant?: 'primary' | 'secondary' | 'danger';
    size?: 'sm' | 'md' | 'lg';
    children: Snippet;
  }

  let { variant = 'primary', size = 'md', type = 'button', class: className, children, ...rest }: Props = $props();
</script>

<button
  {type}
  class={cn(
    'inline-flex cursor-pointer items-center justify-center gap-2 rounded-md font-medium whitespace-nowrap',
    'disabled:cursor-not-allowed disabled:opacity-50',
    size === 'sm' && 'h-8 px-3.5 text-[13px]',
    size === 'md' && 'h-9 px-4 text-[13px]',
    size === 'lg' && 'h-10 px-4 text-sm',
    variant === 'primary' && 'border-0 bg-primary text-white hover:bg-accent',
    variant === 'danger' && 'border-0 bg-danger text-white hover:opacity-90',
    variant === 'secondary' && 'border border-line bg-white text-ink hover:bg-sidebar',
    className,
  )}
  {...rest}
>
  {@render children()}
</button>
