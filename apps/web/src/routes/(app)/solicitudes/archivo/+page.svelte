<script lang="ts">
  import BandejaSolicitudes from '#lib/components/solicitud/BandejaSolicitudes.svelte';
  import type { PageData } from './$types';

  let { data }: { data: PageData } = $props();
</script>

<svelte:head>
  <title>Archivo · Inventario de servicios y solicitudes</title>
</svelte:head>

<BandejaSolicitudes archivo conEncargado={data.usuario.rol === 'administrador'} />
