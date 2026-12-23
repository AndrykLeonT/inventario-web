<script lang="ts">
  import { ETIQUETA_ESTADO_SOLICITUD } from '@inventario/shared';
  import { fechaCorta, type SolicitudDeInicio } from '#lib/inicio.ts';
  import { cn } from '#lib/utils.ts';

  // A solicitud of the Inicio, with the layout of its block and role (design 1.1 and 1.2).
  let {
    solicitud: s,
    bloque,
    esAdministrador,
  }: {
    solicitud: SolicitudDeInicio;
    bloque: 'sin_asignar' | 'sin_revisar' | 'en_curso';
    esAdministrador: boolean;
  } = $props();

  const COLOR = {
    solicitado: ['bg-[#FBEFD3] border-[#F3D28E]', 'text-[#7A5410]'],
    asignado: ['bg-[#B0E4CC] border-[#86D5B4]', 'text-[#173D30]'],
    en_curso: ['bg-[#DCEBE4] border-[#B8D8CD]', 'text-[#285A48]'],
    pendiente: ['bg-[#FBEFD3] border-[#F3D28E]', 'text-[#7A5410]'],
    finalizado: ['bg-white border-line', 'text-muted'],
    cancelado: ['bg-white border-line', 'text-muted'],
  } as const;

  const [fondo, texto] = $derived(COLOR[s.estado]);
  const dia = $derived(s.fecha ? fechaCorta(s.fecha) : '');
  const cuando = $derived(s.hora ? `${dia} · ${s.hora} h` : dia);
  const folio = 'text-xs font-semibold text-[#285A48]';
  const estado = $derived(cn('shrink-0 text-[11px] font-semibold', texto));
</script>

<a href={`/solicitudes/${s.id}`} class={cn('anim-elevar block rounded-md border p-2.5 text-ink no-underline', fondo)}>
  {#if bloque === 'en_curso' || (bloque === 'sin_revisar' && !esAdministrador)}
    <span class="flex items-center justify-between gap-3">
      <span class="flex min-w-0 flex-col gap-1">
        <span class={cn('flex gap-x-2.5', esAdministrador ? 'flex-col' : 'items-baseline')}>
          <span class={cn(folio, !esAdministrador && 'font-mono')}>{s.folio}</span>
          <span class={cn('font-medium', esAdministrador ? 'text-xs' : 'text-[13px]')}>
            {s.proyecto}
          </span>
        </span>
        {#if bloque === 'sin_revisar'}<span class="text-[11px] text-muted">Fecha: {cuando}</span>{/if}
      </span>
      <span class={estado}>{ETIQUETA_ESTADO_SOLICITUD[s.estado]}</span>
    </span>
  {:else}
    <span class="flex items-center justify-between gap-2">
      <span class={folio}>{s.folio}</span>
      <span class={estado}>{ETIQUETA_ESTADO_SOLICITUD[s.estado]}</span>
    </span>
    <span class="mt-1 block text-[13px] font-medium">{s.proyecto}</span>
    <span class="mt-1 flex items-center justify-between gap-2 text-[11px] text-muted">
      {#if bloque === 'sin_asignar'}
        <span>Prog: {s.programador}</span>
        <span>{cuando}</span>
      {:else}
        <span>Fecha: {dia}</span>
        <span>{s.hora} h</span>
      {/if}
    </span>
  {/if}
</a>
