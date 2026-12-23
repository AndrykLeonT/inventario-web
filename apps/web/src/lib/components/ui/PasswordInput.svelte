<script lang="ts">
  import type { HTMLInputAttributes } from 'svelte/elements';
  import Icon from './Icon.svelte';
  import Input from './Input.svelte';

  // Password field with the eye that shows it (design 0.1 and 0.4). It takes what `FormField` gives its control.
  interface Props extends Omit<HTMLInputAttributes, 'size' | 'type'> {
    value?: string | null;
    invalid?: boolean;
    size?: 'md' | 'lg';
  }

  let { value = $bindable(''), size = 'lg', ...rest }: Props = $props();
  let visible = $state(false);
</script>

<div class="relative" data-sacudir>
  <Input {...rest} bind:value {size} type={visible ? 'text' : 'password'} class="pr-10" />
  <button
    type="button"
    aria-label="Mostrar u ocultar contraseña"
    aria-pressed={visible}
    class="absolute top-0 right-0 flex h-full w-10 cursor-pointer items-center justify-center border-0 bg-transparent text-muted"
    onclick={() => (visible = !visible)}
  >
    <Icon name="ojo" size={16} strokeWidth={2} />
  </button>
</div>
