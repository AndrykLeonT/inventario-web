<script lang="ts">
  import { ETIQUETA_ESTADO_SOLICITUD, type SolicitudEstado } from '@inventario/shared';
  import { reanimarAlCambiar } from '#lib/animaciones.ts';
  import { cn } from '#lib/utils.ts';

  // The colored mark of the state of a solicitud (design).
  const COLORES: Record<SolicitudEstado, string> = {
    solicitado: 'bg-[#FBEFD3] text-[#7A5410] border-[#F3D28E]',
    asignado: 'bg-[#B0E4CC] text-[#173D30] border-[#86D5B4]',
    en_curso: 'bg-[#DCEBFA] text-[#1F4E79] border-[#B5D2F0]',
    pendiente: 'bg-[#FDEBDD] text-[#8A4A12] border-[#F5C9A3]',
    finalizado: 'bg-sidebar text-primary border-line',
    cancelado: 'bg-danger-soft text-danger border-danger',
  };

  let { estado }: { estado: SolicitudEstado } = $props();
</script>

<span
  use:reanimarAlCambiar={{ clase: 'cambio', valor: estado }}
  class={cn(
    'anim-estado inline-block rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap',
    COLORES[estado],
  )}
>
  {ETIQUETA_ESTADO_SOLICITUD[estado]}
</span>
