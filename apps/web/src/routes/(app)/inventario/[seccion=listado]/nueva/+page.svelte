<script lang="ts">
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { esEntidadAlta, esEntidadConOrigen } from '@inventario/shared';
  import { crearRegistro } from '#lib/alta.ts';
  import AltaConOrigen, { type Origen } from '#lib/components/inventario/AltaConOrigen.svelte';
  import HostForm from '#lib/components/inventario/HostForm.svelte';
  import IpForm from '#lib/components/inventario/IpForm.svelte';
  import BaseDatosForm from '#lib/components/inventario/BaseDatosForm.svelte';
  import ProyectoForm from '#lib/components/inventario/ProyectoForm.svelte';
  import ServicioForm from '#lib/components/inventario/ServicioForm.svelte';
  import ServidorVirtualForm from '#lib/components/inventario/ServidorVirtualForm.svelte';
  import RedVlanForm from '#lib/components/inventario/RedVlanForm.svelte';
  import PantallaError from '#lib/components/layout/PantallaError.svelte';
  import { toast } from '#lib/feedback/toast.svelte.ts';
  import { rutaDetalle, SECCIONES_LISTADO } from '#lib/listado-columnas.ts';

  // The alta of a record of the inventory (HU-07 to HU-10): Nueva red, Nueva VLAN, Nueva IP, Nuevo host físico and Nuevo servidor virtual. The section comes from the address
  // (`/inventario/redes/nueva`); one that has no alta yet is answered like a record that does not exist.
  const seccionClave = $derived(page.params['seccion'] ?? '');
  const seccion = $derived(SECCIONES_LISTADO[seccionClave]);
  const alta = $derived(seccion?.alta);
  const entidad = $derived(seccion && esEntidadAlta(seccion.entidad) ? seccion.entidad : undefined);

  const volver = () => goto(`/inventario/${seccionClave}`);

  /** From the detail of a solicitud (HU-30.1). */
  const numero = (nombre: string) => Number(page.url?.searchParams.get(nombre)) || undefined;

  async function guardar(datos: Parameters<typeof crearRegistro>[1], extra: Origen = {}) {
    if (!entidad || !alta) return;
    const { id } = await crearRegistro(entidad, { ...datos, ...extra } as typeof datos);
    toast.success(alta.creado);
    const solicitud = numero('solicitud');
    // Who came from a solicitud goes back to it, to create the next one
    await goto(
      solicitud && extra.origen ? `/solicitudes/${solicitud}` : rutaDetalle(seccionClave, id),
    );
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
    {#if esEntidadConOrigen(entidad)}
      <AltaConOrigen {entidad} solicitudId={numero('solicitud')} tarjetaId={numero('tarjeta')}>
        {#snippet children(prellenado, extra)}
          {@const partida = prellenado ? { prellenado } : {}}
          {#if entidad === 'base_datos'}
            <BaseDatosForm {...partida} onSubmit={(d) => guardar(d, extra())} onCancel={volver} />
          {:else if entidad === 'aplicacion' || entidad === 'api'}
            <ServicioForm tipo={entidad} {...partida} onSubmit={(d) => guardar(d, extra())} onCancel={volver} />
          {:else}
            <ProyectoForm {...partida} onSubmit={(d) => guardar(d, extra())} onCancel={volver} />
          {/if}
        {/snippet}
      </AltaConOrigen>
    {:else if entidad === 'ip'}
      <IpForm onSubmit={guardar} onCancel={volver} />
    {:else if entidad === 'host_fisico'}
      <HostForm onSubmit={guardar} onCancel={volver} />
    {:else if entidad === 'servidor_virtual'}
      <ServidorVirtualForm onSubmit={guardar} onCancel={volver} />
    {:else}
      <RedVlanForm {entidad} onSubmit={guardar} onCancel={volver} />
    {/if}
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
