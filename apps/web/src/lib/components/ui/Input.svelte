<script lang="ts">
  import type { HTMLInputAttributes } from 'svelte/elements';
  import { cn } from '#lib/utils.ts';

  // Text field of the design: 36 px in forms (default) and 40 px in the sign in.
  interface Props extends Omit<HTMLInputAttributes, 'size'> {
    value?: string | number | null;
    invalid?: boolean;
    size?: 'md' | 'lg';
  }

  let { value = $bindable(), invalid = false, size = 'md', class: className, ...rest }: Props = $props();
</script>

<input
  bind:value
  aria-invalid={invalid ? 'true' : undefined}
  class={cn(
    'anim-campo',
    'box-border w-full rounded-md border px-3 text-ink placeholder:text-muted',
    size === 'md' ? 'h-9 text-[13px]' : 'h-10 text-sm',
    invalid ? 'border-danger bg-danger-soft' : 'border-line bg-white',
    'disabled:cursor-not-allowed disabled:border-disabled-line disabled:bg-disabled',
    className,
  )}
  {...rest}
/>
