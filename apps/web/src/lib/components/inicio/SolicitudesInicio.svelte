<script lang="ts">
  import Alert from '#lib/components/ui/Alert.svelte';
  import Esqueleto from '#lib/components/ui/Esqueleto.svelte';
  import type { SolicitudDeInicio, SolicitudesDeInicio } from '#lib/inicio.ts';
  import { cn } from '#lib/utils.ts';
  import TarjetaSolicitud from './TarjetaSolicitud.svelte';

  // The solicitudes of the Inicio (HU-51): three columns for the administrador, two for the DBA (design 1.1 and 1.2).
  // Each block shows a few, the big number counts them all and «Ver todas» opens its list.
  let {
    esAdministrador,
    datos,
    error,
  }: {
    esAdministrador: boolean;
    datos: SolicitudesDeInicio | undefined;
    error: string | undefined;
  } = $props();

  interface Bloque {
    clave: 'sin_asignar' | 'sin_revisar' | 'en_curso';
    titulo: string;
    filas: SolicitudDeInicio[];
    cuantas: number;
    leyenda?: string;
    verTodas: string;
    vacio: string;
  }

  const bloques = $derived.by<Bloque[]>(() => {
    const sinAsignar = datos?.sinAsignar ?? [];
    const sinRevisar = datos?.sinRevisar ?? [];
    return [
      ...(esAdministrador
        ? [
            {
              clave: 'sin_asignar' as const,
              titulo: 'Sin asignar',
              filas: sinAsignar,
              cuantas: 3,
              leyenda: 'por revisar',
              verTodas: '/solicitudes/sin-asignar',
              vacio: 'No hay solicitudes por asignar',
            },
          ]
        : []),
      {
        clave: 'sin_revisar',
        titulo: 'Asignadas sin revisar',
        filas: sinRevisar,
        cuantas: 3,
        leyenda: esAdministrador ? 'asignadas' : 'por revisar',
        verTodas: esAdministrador ? '/solicitudes?estado=asignado' : '/solicitudes/asignadas',
        vacio: 'No hay solicitudes por revisar',
      },
      {
        clave: 'en_curso',
        titulo: 'En curso y pendientes',
        filas: datos?.enCurso ?? [],
        cuantas: 4,
        verTodas: esAdministrador ? '/solicitudes?estado=en_curso' : '/solicitudes/en-curso',
        vacio: 'No hay solicitudes en curso',
      },
    ];
  });

  const enCurso = $derived(datos?.enCurso.filter((s) => s.estado === 'en_curso').length ?? 0);
  const pendientes = $derived((datos?.enCurso.length ?? 0) - enCurso);
  const chip = 'rounded px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap';
</script>

{#if error}
  <Alert tone="danger">{error}</Alert>
{:else}
  <div class={cn('grid items-stretch gap-6', esAdministrador ? 'grid-cols-3' : 'grid-cols-2')}>
    {#each bloques as bloque, orden (bloque.clave)}
      <section
        style:--i={orden}
        class={cn(
          datos && 'anim-entrada',
          'flex flex-col justify-between rounded-lg bg-white',
          bloque.clave === 'sin_asignar' ? 'border-2 border-[#408A71] p-[19px]' : 'border border-line p-5',
        )}
        aria-label={bloque.titulo}
      >
        <div class="flex flex-1 flex-col">
          <div class="mb-4 flex items-start justify-between gap-3 border-b border-line pb-3">
            <h2 class="m-0 text-[15px] font-semibold text-ink">{bloque.titulo}</h2>
            {#if datos && bloque.leyenda}
              <div
                class={cn(
                  'flex shrink-0',
                  esAdministrador ? 'items-baseline gap-1' : 'flex-col items-end',
                )}
              >
                <span class="text-[34px] leading-none font-bold text-[#285A48]">
                  {bloque.filas.length}
                </span>
                <span class="text-[11px] font-medium text-muted">{bloque.leyenda}</span>
              </div>
            {:else if datos}
              <div class={cn('flex shrink-0', esAdministrador ? 'flex-col items-end gap-1.5' : 'gap-2')}>
                <span class={cn(chip, 'bg-[#DCEBE4] text-[#285A48]')}>{enCurso} en curso</span>
                <span class={cn(chip, 'bg-[#FBEFD3] text-[#7A5410]')}>
                  {pendientes}
                  {pendientes === 1 ? 'pendiente' : 'pendientes'}
                </span>
              </div>
            {:else}
              <Esqueleto class="h-[30px] w-11 shrink-0" />
            {/if}
          </div>
          {#if !datos}
            <p class="sr-only" role="status">Cargando…</p>
            <div class="flex min-h-64 flex-col gap-3">
              {#each { length: 3 }, i (i)}
                <Esqueleto class="h-[50px]" />
              {/each}
            </div>
          {:else if bloque.filas.length === 0}
            <div class="flex min-h-64 flex-1 flex-col items-center justify-center gap-3 text-center">
              <span
                aria-hidden="true"
                class="flex size-12 items-center justify-center rounded-full bg-[#E3F2EA] text-[#408A71]"
              >
                <svg
                  width="22"
                  height="22"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                >
                  <polyline points="5 12.5 10 17.5 19 7.5" />
                </svg>
              </span>
              <span class="text-sm font-medium text-ink">{bloque.vacio}</span>
            </div>
          {:else}
            <ul class="m-0 flex list-none flex-col gap-3 p-0">
              {#each bloque.filas.slice(0, bloque.cuantas) as solicitud (solicitud.id)}
                <li>
                  <TarjetaSolicitud {solicitud} bloque={bloque.clave} {esAdministrador} />
                </li>
              {/each}
            </ul>
          {/if}
        </div>
        <div class="mt-3 border-t border-line pt-3 text-right">
          <a href={bloque.verTodas} class="anim-flecha text-xs font-medium text-[#285A48] no-underline">
            Ver todas <span aria-hidden="true" data-flecha>›</span>
          </a>
        </div>
      </section>
    {/each}
  </div>
{/if}
