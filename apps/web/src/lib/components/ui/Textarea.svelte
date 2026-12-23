<script lang="ts">
  import type { HTMLTextareaAttributes } from 'svelte/elements';
  import { cn } from '#lib/utils.ts';

  interface Props extends HTMLTextareaAttributes {
    value?: string | null;
    invalid?: boolean;
  }

  let { value = $bindable(), invalid = false, rows = 3, class: className, ...rest }: Props = $props();
</script>

<textarea
  bind:value
  {rows}
  aria-invalid={invalid ? 'true' : undefined}
  class={cn(
    'anim-campo',
    'box-border w-full resize-y rounded-md border px-3 py-2 text-[13px] text-ink placeholder:text-muted',
    invalid ? 'border-danger bg-danger-soft' : 'border-line bg-white',
    'disabled:cursor-not-allowed disabled:border-disabled-line disabled:bg-disabled',
    className,
  )}
  {...rest}
></textarea>
