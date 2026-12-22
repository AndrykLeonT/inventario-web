// Changing the state (HU-29) and saving the Notas (HU-31). Throws `ApiError`.
import type { AccionDeEstado, CambioDeEstado, CambioDeNotas } from '@inventario/shared';
import { api, type ApiClient } from '#lib/api/client.ts';
import type { ConfirmOptions } from '#lib/feedback/dialogs.svelte.ts';

export const BOTON_DE_ESTADO: Record<AccionDeEstado, string> = {
  iniciar: 'Iniciar solicitud',
  pendiente: 'Dejar pendiente',
  retomar: 'Retomar solicitud',
  finalizar: 'Finalizar',
  reabrir: 'Reabrir',
};

export const DIALOGO_DE_ESTADO: Record<AccionDeEstado, ConfirmOptions & { hecho: string }> = {
  iniciar: {
    title: '¿Iniciar esta solicitud?',
    description: 'Pasará al estado En curso.',
    confirmLabel: 'Iniciar',
    cancelLabel: 'Regresar',
    hecho: 'Solicitud iniciada.',
  },
  pendiente: {
    title: 'Dejar pendiente',
    description: 'Explica por qué no se puede terminar por ahora. El programador verá este motivo.',
    confirmLabel: 'Dejar pendiente',
    cancelLabel: 'Regresar',
    reason: 'required',
    hecho: 'Solicitud pendiente.',
  },
  retomar: {
    title: '¿Retomar esta solicitud?',
    description: 'Volverá al estado En curso.',
    confirmLabel: 'Retomar',
    cancelLabel: 'Regresar',
    hecho: 'Solicitud retomada.',
  },
  finalizar: {
    title: '¿Finalizar la solicitud?',
    description: 'La solicitud se archivará. Podrás reabrirla si hace falta, indicando un motivo.',
    confirmLabel: 'Finalizar',
    cancelLabel: 'Regresar',
    hecho: 'Solicitud finalizada.',
  },
  reabrir: {
    title: '¿Reabrir esta solicitud?',
    description:
      'Volverá al estado Pendiente para que se pueda atender de nuevo. El programador verá el motivo.',
    confirmLabel: 'Reabrir',
    cancelLabel: 'Regresar',
    reason: 'required',
    reasonLabel: 'Motivo de la reapertura',
    hecho: 'Solicitud reabierta.',
  },
};

export const cambiarEstado = (id: number, datos: CambioDeEstado, client: ApiClient = api) =>
  client.post<{ id: number; version: number }>(`/solicitudes/${id}/estado`, datos);

export const guardarNotas = (id: number, datos: CambioDeNotas, client: ApiClient = api) =>
  client.put<{ id: number; version: number }>(`/solicitudes/${id}/notas`, datos);
