<script lang="ts">
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { esEntidadAlta } from '@inventario/shared';
  import { crearRegistro } from '#lib/alta.ts';
  import RedVlanForm from '#lib/components/inventario/RedVlanForm.svelte';
  import PantallaError from '#lib/components/layout/PantallaError.svelte';
  import { toast } from '#lib/feedback/toast.svelte.ts';
  import { rutaDetalle, SECCIONES_LISTADO } from '#lib/listado-columnas.ts';

  // The alta of a record of the inventory (HU-07): Nueva red and Nueva VLAN. The section comes from the address
  // (`/inventario/redes/nueva`); one that has no alta yet is answered like a record that does not exist.
  const seccionClave = $derived(page.params['seccion'] ?? '');
  const seccion = $derived(SECCIONES_LISTADO[seccionClave]);
  const alta = $derived(seccion?.alta);
  const entidad = $derived(seccion && esEntidadAlta(seccion.entidad) ? seccion.entidad : undefined);

  const volver = () => goto(`/inventario/${seccionClave}`);

  async function guardar(datos: Parameters<typeof crearRegistro>[1]) {
    if (!entidad || !alta) return;
    const { id } = await crearRegistro(entidad, datos);
    toast.success(alta.creado);
    await goto(rutaDetalle(seccionClave, id));
  }
</script>

<svelte:head>
  <title>{alta?.titulo ?? 'Registro no encontrado'} · Inventario de servicios y solicitudes</title>
</svelte:head>

{#if seccion && alta && entidad}
  <div class="mx-auto box-border flex max-w-400 flex-col gap-4 p-8">
    <nav aria-label="Ruta de navegación" class="text-[13px] text-muted">
      <a href="/inventario/{seccionClave}" class="text-primary no-underline">{seccion.titulo}</a> ›
      <span class="text-ink">{alta.titulo}</span>
    </nav>
    <h1 class="m-0 text-[26px] font-bold tracking-[-0.01em] text-ink">{alta.titulo}</h1>
    <RedVlanForm {entidad} onSubmit={guardar} onCancel={volver} />
  </div>
{:else}
  <PantallaError
    icono="buscar"
    titulo="No encontramos esa página"
    texto="Todavía no se pueden crear registros de este tipo desde aquí."
    href="/inventario/{seccionClave}"
    accion="Volver al listado"
  />
{/if}
