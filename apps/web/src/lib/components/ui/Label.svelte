<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { HTMLLabelAttributes } from 'svelte/elements';
  import { cn } from '#lib/utils.ts';

  interface Props extends HTMLLabelAttributes {
    /** Shows the red asterisk of the required fields. */
    required?: boolean;
    children: Snippet;
  }

  let { required = false, class: className, children, ...rest }: Props = $props();
</script>

<label class={cn('mb-1 block text-xs font-semibold text-ink', className)} {...rest}>
  {@render children()}
  {#if required}<span aria-hidden="true" class="text-danger">*</span>{/if}
</label>
