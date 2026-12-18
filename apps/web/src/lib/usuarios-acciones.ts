// What a person can do with a user from the list and from the edition (HU-03): reset the password, deactivate,
// activate. The API decides every rule (D-72, D-106); here the dialogs are opened and its answers are shown.
// Each action resolves `true` if it changed something, so the screen reloads.
import { ROL_ETIQUETA } from '@inventario/shared';
import { ApiError } from '#lib/api/client.ts';
import { dialogs } from '#lib/feedback/dialogs.svelte.ts';
import { toast } from '#lib/feedback/toast.svelte.ts';
import { cambiarEstado, restablecerContrasena, type UsuarioFila } from '#lib/usuarios.ts';

type Objetivo = Pick<UsuarioFila, 'id' | 'nombreCompleto' | 'rol'>;

const UNEXPECTED = 'Ocurrió un error inesperado.';

/** A failure that is not about a field: a notice, so it is not lost behind the dialog that closed. */
function showFailure(failure: unknown): void {
  toast.error(failure instanceof ApiError ? failure.message : UNEXPECTED);
}

/** The requests that stand in the way (409 with a list): the blocking dialog says which ones. */
async function showBlockers(title: string, failure: ApiError): Promise<void> {
  await dialogs.showBlocked({
    title,
    description: failure.message,
    items: failure.items,
  });
}

/** "Restablecer contraseña": the administrator defines a temporary one; the person has to change it at the next sign in. */
export async function restablecer(usuario: Objetivo): Promise<boolean> {
  const done = await dialogs.askPassword({
    title: `¿Restablecer la contraseña de ${usuario.nombreCompleto}?`,
    description:
      'Define una contraseña temporal. La persona deberá cambiarla al entrar y se cerrarán sus sesiones abiertas.',
    label: 'Contraseña temporal',
    placeholder: 'Define una contraseña',
    confirmLabel: 'Restablecer',
    field: 'contrasena',
    requirements: true,
    submit: (password) => restablecerContrasena(usuario.id, password),
  });
  if (done) toast.success('Contraseña restablecida');
  return done;
}

/**
 * "Desactivar usuario". Someone with requests assigned is not deactivated until they are reassigned (the dialog lists
 * them). Another administrator is deactivated only with that administrator's password (D-106).
 */
export async function desactivar(usuario: Objetivo): Promise<boolean> {
  const title = `¿Desactivar a ${usuario.nombreCompleto}?`;
  try {
    if (usuario.rol === 'administrador') {
      // Without the password the API still checks the requests first: if there are any, it is said before asking.
      try {
        await cambiarEstado(usuario.id, false);
      } catch (failure) {
        if (failure instanceof ApiError && failure.fields?.contrasenaAdministrador) {
          return await askAdministratorPassword(usuario, title);
        }
        throw failure;
      }
    } else {
      const { confirmed } = await dialogs.confirm({
        title,
        description:
          'No podrá iniciar sesión, pero se conservan su historial y sus solicitudes. Podrás activarlo de nuevo cuando quieras.',
        confirmLabel: 'Desactivar',
        tone: 'danger',
      });
      if (!confirmed) return false;
      await cambiarEstado(usuario.id, false);
    }
    toast.success('Usuario desactivado');
    return true;
  } catch (failure) {
    if (failure instanceof ApiError && failure.items?.length) {
      await showBlockers(title, failure);
    } else showFailure(failure);
    return false;
  }
}

async function askAdministratorPassword(usuario: Objetivo, title: string): Promise<boolean> {
  const done = await dialogs.askPassword({
    title,
    description: `${ROL_ETIQUETA.administrador}: para desactivarlo hace falta su contraseña. No podrá iniciar sesión, pero se conservan su historial y sus solicitudes.`,
    label: `Contraseña de ${usuario.nombreCompleto}`,
    confirmLabel: 'Desactivar',
    tone: 'danger',
    field: 'contrasenaAdministrador',
    submit: async (password) => {
      await cambiarEstado(usuario.id, false, password);
    },
  });
  if (done) toast.success('Usuario desactivado');
  return done;
}

/** "Activar usuario": it can sign in again with its user name and its password. */
export async function activar(usuario: Objetivo): Promise<boolean> {
  const { confirmed } = await dialogs.confirm({
    title: `¿Activar a ${usuario.nombreCompleto}?`,
    description: 'Podrá iniciar sesión de nuevo con su usuario y su contraseña.',
    confirmLabel: 'Activar',
  });
  if (!confirmed) return false;
  try {
    await cambiarEstado(usuario.id, true);
    toast.success('Usuario activado');
    return true;
  } catch (failure) {
    showFailure(failure);
    return false;
  }
}
