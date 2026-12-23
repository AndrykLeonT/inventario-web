<script lang="ts">
  import type { SolicitudCreada } from '@inventario/shared';
  import Button from '../ui/Button.svelte';

  // Design Solicitud-Enviada (HU-21.3).
  interface Props {
    solicitud: SolicitudCreada;
    onIr: () => void;
    onVer: () => void;
  }

  let { solicitud, onIr, onVer }: Props = $props();
</script>

<div class="flex flex-col items-center gap-4 rounded-lg border border-line bg-white px-6 py-12 text-center">
  <div
    aria-hidden="true"
    class="anim-latido flex size-12 items-center justify-center rounded-full border border-[#C1E3C8] bg-[#E3F1E6] text-[#25613A]"
  >
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2.5"
      stroke-linecap="round"
      stroke-linejoin="round"
    >
      <polyline points="20 6 9 17 4 12" />
    </svg>
  </div>
  <h2 class="m-0 text-xl font-semibold text-ink">Solicitud enviada</h2>
  <p class="m-0 text-[13px] text-muted">Tu folio es</p>
  <p class="m-0 text-2xl font-bold text-primary" data-testid="folio">{solicitud.folio}</p>
  {#if solicitud.yaExistia}
    <p class="m-0 max-w-120 text-[13px] text-ink" role="status">
      Esta solicitud ya se había recibido, así que no se creó otra. Si cambiaste algo después del
      primer envío, esos cambios no se guardaron.
    </p>
  {/if}
  <div class="flex flex-wrap justify-center gap-2">
    <Button onclick={onVer}>Ver mi solicitud</Button>
    <Button variant="secondary" onclick={onIr}>Ir a mis solicitudes</Button>
  </div>
</div>
