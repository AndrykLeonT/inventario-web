<script lang="ts">
  import { TOPE_EXPORTACION, type FormatoExportacion } from '@inventario/shared';
  import { Dialog } from 'bits-ui';
  import { esperar, prefiereMenosMovimiento } from '#lib/animaciones.ts';
  import { onDestroy } from 'svelte';
  import { ApiError } from '#lib/api/client.ts';
  import Button from '#lib/components/ui/Button.svelte';
  import { pedirArchivo } from '#lib/exportar.ts';

  // «Exportar a Excel» and «Exportar a PDF» of a listing (HU-35, HU-36; designs Exp-Dialogo-*): how many records and
  // with which filters, then «Archivo generado» and the button that downloads it.
  interface Props {
    /** How many rows the filters leave: the total of the listing. */
    total: number;
    /** The filters that are on, as they are read ("VLAN: Servidores"). */
    filtros: string[];
    /** The path of the export in the API for a format, with the filters of the screen. */
    ruta: (formato: FormatoExportacion) => string;
  }

  let { total, filtros, ruta }: Props = $props();

  const NOMBRES: Record<FormatoExportacion, string> = { xlsx: 'Excel', pdf: 'PDF' };

  let formato = $state<FormatoExportacion | undefined>();
  let generando = $state(false);
  let error = $state<string | undefined>();
  let archivo = $state.raw<{ nombre: string; url: string } | undefined>();
  /** Closing the dialog drops the answer that is still on its way. */
  let pedido = 0;

  let cerrando = $state(false);
  async function cerrarConSalida() {
    if (cerrando) return;
    cerrando = true;
    // Without movement it closes at once, in the same tick.
    if (!prefiereMenosMovimiento()) await esperar(120);
    cerrar();
    cerrando = false;
  }

  function cerrar() {
    pedido += 1;
    if (archivo) URL.revokeObjectURL(archivo.url);
    archivo = undefined;
    formato = undefined;
    error = undefined;
    generando = false;
  }
  onDestroy(cerrar);

  async function exportar(elegido: FormatoExportacion) {
    const mio = ++pedido;
    generando = true;
    error = undefined;
    try {
      const { nombre, contenido } = await pedirArchivo(ruta(elegido));
      if (mio === pedido) archivo = { nombre, url: URL.createObjectURL(contenido) };
    } catch (causa) {
      if (mio === pedido) {
        error = causa instanceof ApiError ? causa.message : 'No se pudo generar el archivo.';
      }
    } finally {
      if (mio === pedido) generando = false;
    }
  }

  const demasiados = $derived(total > TOPE_EXPORTACION);
</script>

<div class="flex flex-wrap gap-2">
  <Button variant="secondary" size="sm" onclick={() => (formato = 'xlsx')}>Exportar a Excel</Button>
  <Button variant="secondary" size="sm" onclick={() => (formato = 'pdf')}>Exportar a PDF</Button>
</div>

{#if formato}
  {@const elegido = formato}
  <Dialog.Root bind:open={() => true, (abierto) => !abierto && void cerrarConSalida()}>
    <Dialog.Portal>
      <Dialog.Overlay class={['anim-fondo-dialogo fixed inset-0 z-40 bg-ink/40', cerrando && 'saliendo']} />
      <Dialog.Content
        class={['anim-dialogo fixed top-1/2 left-1/2 z-50 box-border flex w-full max-w-120 -translate-x-1/2 -translate-y-1/2 flex-col gap-3 rounded-lg border border-line bg-white p-6', cerrando && 'saliendo']}
      >
        {#if archivo}
          <Dialog.Title class="m-0 text-lg font-semibold break-all">
            Archivo generado: {archivo.nombre}
          </Dialog.Title>
          <div class="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onclick={() => void cerrarConSalida()}>Cerrar</Button>
            <a
              href={archivo.url}
              download={archivo.nombre}
              class="inline-flex h-9 items-center rounded-md bg-primary px-4 text-[13px] font-medium text-white no-underline hover:bg-accent"
            >
              Descargar archivo
            </a>
          </div>
        {:else}
          <Dialog.Title class="m-0 text-lg font-semibold">Exportar a {NOMBRES[elegido]}</Dialog.Title>
          <Dialog.Description class="m-0 text-sm leading-normal text-muted">
            {#if total === 0}
              No hay registros para exportar con los filtros que tienes aplicados.
            {:else if demasiados}
              Son {total.toLocaleString('es-MX')} registros y el máximo es
              {TOPE_EXPORTACION.toLocaleString('es-MX')}. Aplica un filtro.
            {:else}
              Se exportarán <strong class="text-ink">{total} {total === 1 ? 'registro' : 'registros'}</strong>
              {filtros.length > 0 ? 'con los filtros que tienes aplicados.' : 'sin filtros.'}
            {/if}
          </Dialog.Description>
          {#if filtros.length > 0}
            <div class="flex flex-col gap-2">
              <span class="text-xs font-semibold">Filtros aplicados</span>
              <ul class="m-0 flex list-none flex-wrap gap-1.5 p-0">
                {#each filtros as filtro (filtro)}
                  <li class="rounded-full bg-sidebar px-2.5 py-1 text-xs text-primary">{filtro}</li>
                {/each}
              </ul>
            </div>
          {/if}
          {#if error}
            <p role="alert" class="m-0 text-sm text-danger">{error}</p>
          {/if}
          <div class="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onclick={() => void cerrarConSalida()}>Cancelar</Button>
            <Button
              disabled={total === 0 || demasiados}
              espera={generando && 'Generando…'}
              onclick={() => void exportar(elegido)}
            >
              Exportar
            </Button>
          </div>
        {/if}
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>
{/if}
