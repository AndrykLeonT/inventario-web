// Delete and restore a record of the inventory in the browser (HU-15): the calls to the API and the dialogs. The
// detail and the listings share these two, so both ask, warn and refuse the same way. Each one returns whether the
// record changed (or had already been changed by somebody else), so that the screen reads it again.
import type { EntidadListado, ImpactoEliminacion, RegistroImpacto } from '@inventario/shared';
import { api, ApiError, type ApiClient } from '#lib/api/client.ts';
import { DETALLES, enlaceA } from '#lib/detalle.ts';
import { dialogs } from '#lib/feedback/dialogs.svelte.ts';
import { toast } from '#lib/feedback/toast.svelte.ts';

const ruta = (entidad: EntidadListado, id: number) => `/inventario/${entidad}/${id}`;

export const pedirImpacto = (entidad: EntidadListado, id: number, client: ApiClient = api) =>
  client.get<ImpactoEliminacion>(`${ruta(entidad, id)}/eliminacion`);

export const eliminarRegistro = (entidad: EntidadListado, id: number, client: ApiClient = api) =>
  client.delete<{ id: number }>(ruta(entidad, id));

export const restaurarRegistro = (
  entidad: EntidadListado,
  id: number,
  motivo: string,
  client: ApiClient = api,
) => client.post<{ id: number }>(`${ruta(entidad, id)}/restaurar`, { motivo });

/** How the kind is called inside a sentence: «red», «servidor virtual», but «IP», «VLAN» and «API». */
export function enFrase(entidad: EntidadListado): string {
  const { tipo } = DETALLES[entidad];
  return ['IP', 'VLAN', 'API'].includes(tipo) ? tipo : tipo.toLowerCase();
}

/** A line of the blocking dialog, with the way to the record. */
const linea = (registro: RegistroImpacto) => ({
  label: registro.nombre,
  detail: DETALLES[registro.entidad].tipo,
  href: enlaceA({ ...registro, eliminado: false }).href,
});

const mensaje = (error: unknown, otro: string) =>
  error instanceof ApiError ? error.message : otro;

export async function flujoEliminar(
  entidad: EntidadListado,
  id: number,
  titulo: string,
): Promise<boolean> {
  const nombre = `${enFrase(entidad)} «${titulo}»`;
  let impacto: ImpactoEliminacion;
  try {
    impacto = await pedirImpacto(entidad, id);
  } catch (error) {
    toast.error(mensaje(error, 'No se pudo eliminar el registro.'));
    return false;
  }
  if (impacto.eliminado) {
    toast.error('El registro ya está eliminado.');
    return true;
  }
  if (impacto.dependientes.length > 0) {
    await dialogs.showBlocked({
      title: `No se puede eliminar ${nombre}`,
      description:
        'Tiene registros que dependen de él. Reasígnalos o elimínalos antes de continuar.',
      items: impacto.dependientes.map(linea),
    });
    return false;
  }

  const avisos = [
    'Dejará de aparecer en los listados y en las sugerencias. Se conserva con su historial y cualquier persona del departamento puede restaurarlo.',
  ];
  if (impacto.usadoPor.length > 0) {
    avisos.push(
      `Lo usan: ${impacto.usadoPor.map((r) => r.nombre).join(', ')}. Seguirán existiendo, pero ya no mostrarán esta relación.`,
    );
  }
  if (impacto.ip !== null) {
    avisos.push(`Se libera su IP ${impacto.ip}. Si lo restauras, no la recupera.`);
  }
  const { confirmed } = await dialogs.confirm({
    title: `¿Eliminar ${nombre}?`,
    description: avisos.join('\n\n'),
    confirmLabel: 'Eliminar',
    tone: 'danger',
  });
  if (!confirmed) return false;

  try {
    await eliminarRegistro(entidad, id);
    toast.success(`Registro eliminado: ${titulo}`);
  } catch (error) {
    toast.error(mensaje(error, 'No se pudo eliminar el registro.'));
  }
  return true;
}

export async function flujoRestaurar(
  entidad: EntidadListado,
  id: number,
  titulo: string,
): Promise<boolean> {
  const nombre = `${enFrase(entidad)} «${titulo}»`;
  const bloqueado = `No se puede restaurar ${nombre}`;
  let impacto: ImpactoEliminacion;
  try {
    impacto = await pedirImpacto(entidad, id);
  } catch (error) {
    toast.error(mensaje(error, 'No se pudo restaurar el registro.'));
    return false;
  }
  if (!impacto.eliminado) {
    toast.error('El registro no está eliminado.');
    return true;
  }
  if (impacto.padresEliminados.length > 0) {
    await dialogs.showBlocked({
      title: bloqueado,
      description: 'Pertenece a registros que están eliminados. Restáuralos primero.',
      items: impacto.padresEliminados.map(linea),
    });
    return false;
  }

  const conIp = entidad === 'host_fisico' || entidad === 'servidor_virtual';
  const { confirmed, reason } = await dialogs.confirm({
    title: `¿Restaurar ${nombre}?`,
    description: `Volverá a aparecer en el inventario con sus datos y en el estado que tenía.${
      conIp ? ' La IP que tuviera no regresa: se liberó al eliminarlo.' : ''
    }`,
    confirmLabel: 'Restaurar',
    reason: 'required',
  });
  if (!confirmed || reason === undefined) return false;

  try {
    await restaurarRegistro(entidad, id, reason);
    toast.success(`Registro restaurado: ${titulo}`);
  } catch (error) {
    // Another current record took its unique value, or its parent was deleted meanwhile
    if (
      error instanceof ApiError &&
      (error.code === 'valor_unico_vigente' || error.code === 'padre_eliminado')
    ) {
      await dialogs.showBlocked({ title: bloqueado, description: error.message });
    } else {
      toast.error(mensaje(error, 'No se pudo restaurar el registro.'));
    }
  }
  return true;
}
