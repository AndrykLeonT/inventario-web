// Cancelling my solicitud (HU-25): what the dialog asks and the call. Throws `ApiError`.
import type { SolicitudEstado } from '@inventario/shared';
import { api, type ApiClient } from '#lib/api/client.ts';
import type { ConfirmOptions } from '#lib/feedback/dialogs.svelte.ts';

/** The reason is optional in Solicitado and required from Asignado on. */
export const confirmacionDeCancelacion = (estado: SolicitudEstado): ConfirmOptions => ({
  title: '¿Cancelar la solicitud?',
  description:
    'El departamento dejará de atenderla. Lo que ya se haya creado quedará marcado para revisión. Esta acción no se puede deshacer.',
  confirmLabel: 'Cancelar solicitud',
  cancelLabel: 'Regresar',
  tone: 'danger',
  reason: estado === 'solicitado' ? 'optional' : 'required',
});

export const cancelarSolicitud = (
  id: number,
  version: number,
  motivo: string | undefined,
  client: ApiClient = api,
) =>
  client.post<{ id: number; version: number }>(`/solicitudes/${id}/cancelar`, {
    version,
    ...(motivo && { motivo }),
  });
