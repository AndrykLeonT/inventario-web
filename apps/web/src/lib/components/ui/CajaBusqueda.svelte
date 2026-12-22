<script lang="ts">
  import Icon from './Icon.svelte';
  import Input from './Input.svelte';

  // The search box of the listings of solicitudes (design): the magnifier inside, and what it looks for as its name.
  interface Props {
    etiqueta: string;
    value?: string;
    maxlength?: number;
    oninput?: (event: Event) => void;
  }

  let { etiqueta, value = $bindable(''), maxlength, oninput }: Props = $props();
</script>

<div class="relative w-80 max-w-full">
  <Icon name="buscar" class="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
  <Input
    type="search"
    class="h-8 w-full pl-9"
    aria-label={etiqueta}
    placeholder={etiqueta}
    {maxlength}
    {oninput}
    bind:value
  />
</div>
