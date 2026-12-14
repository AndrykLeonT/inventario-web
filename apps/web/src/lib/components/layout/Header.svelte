<script lang="ts">
  import { ROL_ETIQUETA } from '@inventario/shared';
  import Button from '../ui/Button.svelte';
  import Icon from '../ui/Icon.svelte';
  import type { UsuarioSesion } from '#lib/session.ts';
  import { initials } from '#lib/utils.ts';

  interface Props {
    usuario: UsuarioSesion | null;
    /** Link of "Mi cuenta"; without it (HU-04 is not built yet) the user is shown but is not a link. */
    cuentaHref?: string;
    /** Signs out (HU-01). Without it the button is shown disabled. */
    onCerrarSesion?: () => void;
  }

  let { usuario, cuentaHref, onCerrarSesion }: Props = $props();
</script>

<header
  class="box-border flex min-h-15 shrink-0 items-center justify-between gap-2 border-b border-line bg-white px-6"
>
  <div class="flex items-center gap-4">
    <img
      src="/logo-sfa.png"
      alt="Secretaría de Finanzas y Administración, Gobierno de Baja California Sur"
      class="block h-10 w-auto shrink-0"
    />
    <span aria-hidden="true" class="h-7 w-px shrink-0 bg-line"></span>
    <div class="flex flex-col leading-tight">
      <span class="text-[15px] font-semibold tracking-[-0.01em] text-ink">Inventario de servicios y solicitudes</span>
      <span class="text-[11px] text-muted">Departamento de Base de Datos</span>
    </div>
  </div>

  {#if usuario}
    <div class="flex items-center">
      {#snippet persona()}
        <span class="flex flex-col items-end leading-tight">
          <span class="text-sm font-medium text-ink">{usuario.nombre}</span>
          <span class="text-xs text-accent">{ROL_ETIQUETA[usuario.rol]}</span>
        </span>
        <span
          aria-hidden="true"
          class="flex size-9 shrink-0 items-center justify-center rounded-full bg-avatar text-[13px] font-semibold text-primary"
        >
          {initials(usuario.nombre)}
        </span>
      {/snippet}

      {#if cuentaHref}
        <a href={cuentaHref} title="Mi cuenta" class="flex items-center gap-3 rounded-md px-1.5 py-1 text-ink no-underline hover:text-ink">
          {@render persona()}
        </a>
      {:else}
        <div class="flex items-center gap-3 px-1.5 py-1">
          {@render persona()}
        </div>
      {/if}

      <div aria-hidden="true" class="mx-4 h-6 w-px bg-line"></div>
      <Button variant="secondary" size="sm" disabled={!onCerrarSesion} onclick={onCerrarSesion}>
        <Icon name="salir" size={16} class="text-muted" />
        Cerrar sesión
      </Button>
    </div>
  {/if}
</header>
