// Activate or inactivate a record of the inventory in the browser (HU-45, D-130): the call to
// PATCH /api/inventario/:entidad/:id/estado and the words of the confirmation.
import type { EntidadListado } from '@inventario/shared';
import { api, type ApiClient } from '#lib/api/client.ts';

export interface EstadoCambiado {
  id: number;
  estado: 'activo' | 'inactivo';
}

export const cambiarEstado = (
  entidad: EntidadListado,
  id: number,
  activo: boolean,
  client: ApiClient = api,
) => client.patch<EstadoCambiado>(`/inventario/${entidad}/${id}/estado`, { activo });

/** What the dialog says before changing the state: `tipo` is how the kind is called («IP», «Servidor virtual»). */
export function confirmacionDeEstado(tipo: string, titulo: string, activar: boolean) {
  return activar
    ? {
        title: `¿Activar ${tipo.toLowerCase()} «${titulo}»?`,
        description: 'Pasará a estar activo. Puedes volver a inactivarlo cuando quieras.',
        confirmLabel: 'Activar',
      }
    : {
        title: `¿Inactivar ${tipo.toLowerCase()} «${titulo}»?`,
        description:
          'Se conserva con todos sus datos y se sigue mostrando en las listas, marcado como inactivo. Puedes activarlo de nuevo cuando quieras.',
        confirmLabel: 'Inactivar',
      };
}

export const AVISO_ESTADO = {
  activo: 'Registro activado',
  inactivo: 'Registro inactivado',
} as const;
