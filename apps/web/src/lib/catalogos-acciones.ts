// What a person does with a value of a catalog from the list (HU-05): the dialogs that open and what is sent to the
// API. The API decides every rule (D-111: the name, the repeated one, what is in use); here the dialogs are opened and
// its answers are shown. Each action resolves `true` if it changed something, so the screen reloads.
import {
  CATALOGO_SE_USA_EN,
  validarNombreCatalogo,
  type Catalogo,
  type CatalogoValor,
} from '@inventario/shared';
import { ApiError } from '#lib/api/client.ts';
import { cambiarEstadoValor, crearValor, eliminarValor, renombrarValor } from '#lib/catalogos.ts';
import { dialogs } from '#lib/feedback/dialogs.svelte.ts';
import { toast } from '#lib/feedback/toast.svelte.ts';

type Objetivo = Pick<CatalogoValor, 'id' | 'nombre' | 'enUso' | 'areas'>;

const UNEXPECTED = 'Ocurrió un error inesperado.';

/** A failure that is not about a field: a notice, so it is not lost behind the dialog that closed. */
function showFailure(failure: unknown): void {
  toast.error(failure instanceof ApiError ? failure.message : UNEXPECTED);
}

const registros = (n: number) => (n === 1 ? '1 registro' : `${n} registros`);

/** "Agregar valor": the field suggests what already exists in that list, and the API refuses a name that is the same. */
export async function agregar(catalogo: Catalogo): Promise<boolean> {
  const done = await dialogs.askText({
    title: 'Agregar valor',
    description: `Se sugerirá al capturar ${CATALOGO_SE_USA_EN[catalogo]}.`,
    label: 'Valor',
    confirmLabel: 'Agregar valor',
    field: 'nombre',
    validate: validarNombreCatalogo,
    sugerencias: { entidad: catalogo },
    submit: async (nombre) => {
      await crearValor(catalogo, { nombre });
    },
  });
  if (done) toast.success('Valor agregado');
  return done;
}

/** "Renombrar valor": the records that use it show the new name because they keep its id. */
export async function renombrar(catalogo: Catalogo, valor: Objetivo): Promise<boolean> {
  const done = await dialogs.askText({
    title: 'Renombrar valor',
    description:
      valor.enUso > 0
        ? `El nuevo nombre se verá también en los ${registros(valor.enUso)} que usan «${valor.nombre}».`
        : `Ningún registro usa «${valor.nombre}» todavía.`,
    label: 'Valor',
    initialValue: valor.nombre,
    confirmLabel: 'Guardar',
    field: 'nombre',
    validate: validarNombreCatalogo,
    submit: async (nombre) => {
      await renombrarValor(catalogo, valor.id, nombre);
    },
  });
  if (done) toast.success('Valor renombrado');
  return done;
}

/** "Desactivar valor": what already uses it keeps showing it, but it is no longer suggested in new records. */
export async function desactivar(catalogo: Catalogo, valor: Objetivo): Promise<boolean> {
  const areas = catalogo === 'dependencia' ? (valor.areas ?? 0) : 0;
  const aviso =
    areas > 0
      ? ` Sus ${areas === 1 ? 'área' : `${areas} áreas`} se desactiva${areas === 1 ? '' : 'n'} con ella.`
      : '';
  const { confirmed } = await dialogs.confirm({
    title: `¿Desactivar «${valor.nombre}»?`,
    description:
      (valor.enUso > 0
        ? `Lo ${valor.enUso === 1 ? 'usa' : 'usan'} ${registros(valor.enUso)}. Seguirán mostrándolo, pero ya no se sugerirá en registros nuevos.`
        : 'Ya no se sugerirá en registros nuevos. Podrás activarlo de nuevo cuando quieras.') +
      aviso,
    confirmLabel: 'Desactivar',
    tone: 'danger',
  });
  if (!confirmed) return false;
  try {
    await cambiarEstadoValor(catalogo, valor.id, false);
    toast.success('Valor desactivado');
    return true;
  } catch (failure) {
    showFailure(failure);
    return false;
  }
}

/** "Activar valor": it is suggested again in new records. */
export async function activar(catalogo: Catalogo, valor: Objetivo): Promise<boolean> {
  const { confirmed } = await dialogs.confirm({
    title: `¿Activar «${valor.nombre}»?`,
    description: 'Volverá a sugerirse en registros nuevos.',
    confirmLabel: 'Activar',
  });
  if (!confirmed) return false;
  try {
    await cambiarEstadoValor(catalogo, valor.id, true);
    toast.success('Valor activado');
    return true;
  } catch (failure) {
    showFailure(failure);
    return false;
  }
}

/** "Eliminar valor": for real, only when nobody uses it (D-90). The API says no if someone started to meanwhile. */
export async function eliminar(catalogo: Catalogo, valor: Objetivo): Promise<boolean> {
  const { confirmed } = await dialogs.confirm({
    title: `¿Eliminar «${valor.nombre}»?`,
    description:
      'Ningún registro lo usa. Se elimina para siempre y queda en el historial de cambios.',
    confirmLabel: 'Eliminar',
    tone: 'danger',
  });
  if (!confirmed) return false;
  try {
    await eliminarValor(catalogo, valor.id);
    toast.success('Valor eliminado');
    return true;
  } catch (failure) {
    showFailure(failure);
    return false;
  }
}
