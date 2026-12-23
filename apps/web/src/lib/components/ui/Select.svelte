<script lang="ts">
  import type { HTMLSelectAttributes } from 'svelte/elements';
  import { cn } from '#lib/utils.ts';

  // The dropdown of the design: 32 px in the bars of filters, 36 px in forms. A native <select>: it works with the
  // keyboard and with screen readers as it is. `value` is the value of the selected `<option>`.
  interface Props extends HTMLSelectAttributes {
    value?: string;
    invalid?: boolean;
    size?: never;
    density?: 'sm' | 'md';
  }

  let {
    value = $bindable(''),
    invalid = false,
    density = 'md',
    class: className,
    children,
    ...rest
  }: Props = $props();
</script>

<select
  bind:value
  aria-invalid={invalid ? 'true' : undefined}
  class={cn(
    'anim-campo',
    'box-border rounded-md border pr-7 pl-2.5 text-ink',
    density === 'sm' ? 'h-8 text-[13px]' : 'h-9 w-full pl-3 text-[13px]',
    invalid ? 'border-danger bg-danger-soft' : 'border-line bg-white',
    'disabled:cursor-not-allowed disabled:border-disabled-line disabled:bg-disabled',
    className,
  )}
  {...rest}
>
  {@render children?.()}
</select>
