<script lang="ts">
  import Alert from '#lib/components/ui/Alert.svelte';
  import Button from '#lib/components/ui/Button.svelte';
  import type { CambioMostrado } from '#lib/historial.ts';

  // The tab «Historial de cambios» of the detail (HU-19): the saves of a record, the newest first, each with who made
  // it, when, and what changed (before and after). It only draws what it is given: the screen asks the API.
  interface Props {
    cambios: CambioMostrado[];
    /** How many saves the record has in all, to say how many are left. */
    total: number;
    cargando: boolean;
    /** The message when a page could not be loaded; the saves already on screen stay. */
    error?: string;
    hayMas: boolean;
    onMas: () => void;
    onReintentar: () => void;
  }

  let { cambios, total, cargando, error, hayMas, onMas, onReintentar }: Props = $props();

  const faltan = $derived(Math.max(total - cambios.length, 0));
</script>

<section class="flex flex-col gap-4" aria-label="Historial de cambios" aria-busy={cargando}>
  {#if cambios.length === 0 && cargando}
    <p class="m-0 text-[13px] text-muted" role="status">Cargando el historial…</p>
  {:else if cambios.length === 0 && error}
    <Alert tone="danger">{error}</Alert>
    <div><Button variant="secondary" size="sm" onclick={onReintentar}>Reintentar</Button></div>
  {:else if cambios.length === 0}
    <p class="m-0 rounded-lg border border-line bg-sidebar p-6 text-[13px] text-muted">
      Este registro todavía no tiene cambios.
    </p>
  {:else}
    <ol class="m-0 flex list-none flex-col gap-3 p-0">
      {#each cambios as cambio (cambio.clave)}
        <li class="rounded-lg border border-line bg-sidebar p-4" data-testid="cambio">
          <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span class="text-[13px] font-semibold text-ink" data-testid="accion">{cambio.etiqueta}</span>
            <span class="text-xs text-muted">{cambio.usuario} · {cambio.fecha}</span>
          </div>

          {#if cambio.nota}
            <p class="m-0 mt-2 text-[13px] break-words whitespace-pre-line text-ink">
              <span class="text-muted">Motivo:</span>
              {cambio.nota}
            </p>
          {/if}

          {#if cambio.resumen}
            <p class="m-0 mt-2 text-[13px] text-muted">{cambio.resumen}</p>
          {/if}

          {#if cambio.campos.length > 0}
            <table class="mt-3 w-full border-collapse text-left text-[13px]">
              <thead>
                <tr class="text-xs text-muted">
                  <th scope="col" class="w-1/4 py-1 pr-4 font-medium">Campo</th>
                  <th scope="col" class="w-[37.5%] py-1 pr-4 font-medium">Antes</th>
                  <th scope="col" class="w-[37.5%] py-1 font-medium">Después</th>
                </tr>
              </thead>
              <tbody>
                {#each cambio.campos as campo (campo.etiqueta)}
                  <tr class="border-t border-line align-top">
                    <th scope="row" class="py-1.5 pr-4 font-normal text-muted">{campo.etiqueta}</th>
                    <td
                      class="py-1.5 pr-4 break-words {campo.mono ? 'font-mono' : ''} {campo.anteriorVacio
                        ? 'text-muted'
                        : 'text-ink'}"
                    >
                      {campo.anterior}
                    </td>
                    <td
                      class="py-1.5 break-words {campo.mono ? 'font-mono' : ''} {campo.nuevoVacio
                        ? 'text-muted'
                        : 'text-ink'}"
                    >
                      {campo.nuevo}
                    </td>
                  </tr>
                {/each}
              </tbody>
            </table>
          {/if}
        </li>
      {/each}
    </ol>

    {#if error}
      <Alert tone="danger">{error}</Alert>
    {/if}
    {#if hayMas || error}
      <div>
        <Button
          variant="secondary"
          size="sm"
          disabled={cargando}
          onclick={error ? onReintentar : onMas}
        >
          {#if cargando}
            Cargando…
          {:else if error}
            Reintentar
          {:else}
            Ver más ({faltan})
          {/if}
        </Button>
      </div>
    {/if}
  {/if}
</section>
