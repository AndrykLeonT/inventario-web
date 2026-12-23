<script lang="ts">
  import { menuFor } from '@inventario/shared';
  import type { Snippet } from 'svelte';
  import Header from './Header.svelte';
  import Sidebar from './Sidebar.svelte';
  import type { UsuarioSesion } from '#lib/session.ts';

  interface Props {
    /** null while there is no session (HT-04): the frame is shown without menu. */
    usuario: UsuarioSesion | null;
    pathname: string;
    cuentaHref?: string;
    onCerrarSesion?: () => void;
    children: Snippet;
  }

  let { usuario, pathname, cuentaHref, onCerrarSesion, children }: Props = $props();

  const menu = $derived(usuario ? menuFor(usuario.rol) : null);
</script>

<!-- Header and menu stay fixed; only the content scrolls (D-64). -->
<div class="flex h-screen min-w-240 flex-col bg-page">
  <Header {usuario} {cuentaHref} {onCerrarSesion} />
  <div class="flex min-h-0 flex-1">
    {#if menu}
      <Sidebar {menu} {pathname} />
    {/if}
    <main aria-label="Área de contenido" class="anim-vista-contenido min-w-0 flex-1 overflow-y-auto bg-page">
      {@render children()}
    </main>
  </div>
</div>
