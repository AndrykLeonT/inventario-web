<script lang="ts">
  import { requisitosContrasena } from '@inventario/shared';
  import Icon from './Icon.svelte';

  // "Requisitos mínimos" of a password (design 0.4 and Usr-Form): each one is marked while the person types.
  interface Props {
    contrasena: string;
  }

  let { contrasena }: Props = $props();
  const requisitos = $derived(requisitosContrasena(contrasena));
</script>

<div class="rounded-md border border-line bg-page p-4">
  <p class="m-0 mb-2 text-xs font-semibold text-ink">Requisitos mínimos</p>
  <ul class="m-0 flex list-none flex-col gap-1.5 p-0">
    {#each requisitos as requisito (requisito.id)}
      <li
        class="flex items-center gap-2 text-[13px] {requisito.cumple ? 'text-success' : 'text-muted'}"
        data-cumple={requisito.cumple}
      >
        <span
          aria-hidden="true"
          class="flex size-4 shrink-0 items-center justify-center rounded-full border {requisito.cumple
            ? 'border-success bg-success text-white'
            : 'border-line bg-white'}"
        >
          {#if requisito.cumple}<Icon name="check" size={10} strokeWidth={3} />{/if}
        </span>
        {requisito.etiqueta}
        <span class="sr-only">{requisito.cumple ? '(cumplido)' : '(pendiente)'}</span>
      </li>
    {/each}
  </ul>
</div>
