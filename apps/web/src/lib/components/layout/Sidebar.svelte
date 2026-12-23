<script lang="ts">
  import { activeItem, type Menu, type MenuItem } from '@inventario/shared';
  import Icon from '../ui/Icon.svelte';
  import { cn } from '#lib/utils.ts';

  interface Props {
    menu: Menu;
    /** Current path, to mark the item of the screen the person is in. */
    pathname: string;
  }

  let { menu, pathname }: Props = $props();

  const current = $derived(activeItem(menu, pathname));
  const roomy = $derived(menu.densidad === 'amplia');

  // The groups can be folded (design 0.2). Open by default.
  let folded = $state<Record<string, boolean>>({});
  const toggle = (title: string) => (folded[title] = !folded[title]);

  const itemClass = (item: MenuItem, nested: boolean) =>
    cn(
      'flex items-center rounded-md font-medium no-underline',
      roomy ? 'gap-3 p-3' : nested ? 'block px-3 py-1.5 font-normal' : 'gap-2.5 px-3 py-2',
      current?.id === item.id
        ? 'bg-primary text-white hover:text-white'
        : cn('text-ink hover:bg-white/60 hover:text-ink', roomy && 'font-medium'),
    );
</script>

<aside
  aria-label="Menú principal"
  class={cn(
    'box-border flex w-60 shrink-0 flex-col overflow-y-auto border-r border-line bg-sidebar px-3',
    roomy ? 'gap-1.5 pt-5 pb-6 text-sm' : 'gap-4 pt-3 pb-6 text-[13px]',
  )}
>
  {#each menu.secciones as seccion, index (seccion.titulo ?? `sin-titulo-${index}`)}
    {#if seccion.titulo}
      {@const title = seccion.titulo}
      <div class="flex flex-col">
        <button
          type="button"
          class="flex cursor-pointer items-center justify-between border-0 bg-transparent px-3 py-1 text-[11px] font-semibold tracking-[0.08em] text-primary uppercase"
          aria-expanded={!folded[title]}
          onclick={() => toggle(title)}
        >
          {title}
          <Icon name="chevron" size={14} strokeWidth={2} class={cn('anim-chevron', folded[title] && 'cerrado')} />
        </button>
        <!-- The links stay in the page to animate them; folded, they are out of reach (inert). -->
        <div class={['anim-grupo-lista', folded[title] && 'cerrado']} inert={folded[title]}>
          <div>
            <div class="flex flex-col gap-0.5 pt-1 pl-1">
              {@render items(seccion.items, true)}
            </div>
          </div>
        </div>
      </div>
    {:else}
      {@render items(seccion.items, false)}
    {/if}
  {/each}
</aside>

{#snippet items(list: MenuItem[], nested: boolean)}
  {#each list as item (item.id)}
    {#if item.disponible}
      <a
        href={item.ruta}
        class={itemClass(item, nested)}
        aria-current={current?.id === item.id ? 'page' : undefined}
      >
        {#if item.icono}
          <Icon
            name={item.icono}
            size={roomy ? 18 : 16}
            strokeWidth={roomy ? 1.8 : 2}
            class={current?.id === item.id ? '' : 'text-accent'}
          />
        {/if}
        {item.etiqueta}
      </a>
    {:else}
      <!-- The screen does not exist yet: it is shown, but it is not a link (no 404). -->
      <span
        aria-disabled="true"
        title="Disponible próximamente"
        class={cn(
          'flex cursor-not-allowed items-center rounded-md text-muted',
          roomy ? 'gap-3 p-3' : nested ? 'block px-3 py-1.5' : 'gap-2.5 px-3 py-2',
        )}
      >
        {#if item.icono}<Icon name={item.icono} size={roomy ? 18 : 16} strokeWidth={roomy ? 1.8 : 2} />{/if}
        {item.etiqueta}
      </span>
    {/if}
  {/each}
{/snippet}
