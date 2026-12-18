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

type Objetivo = Pick<CatalogoValor, 'id' | 'nombre' | 'enUso' | 'areas' | 'areasActivas'>;

const UNEXPECTED = 'Ocurrió un error inesperado.';

/** A failure that is not about a field: a notice, so it is not lost behind the dialog that closed. */
function showFailure(failure: unknown): void {
  toast.error(failure instanceof ApiError ? failure.message : UNEXPECTED);
}

const registros = (n: number) => (n === 1 ? '1 registro' : `${n} registros`);

/** What each list calls its values in the dialogs (HU-48): the dependencias and the areas have a name of their own. */
const TERMINO: Partial<Record<Catalogo, { singular: string; etiqueta: string }>> = {
  dependencia: { singular: 'dependencia', etiqueta: 'Dependencia' },
  area: { singular: 'área', etiqueta: 'Área' },
};
const terminoDe = (catalogo: Catalogo) =>
  TERMINO[catalogo] ?? { singular: 'valor', etiqueta: 'Valor' };

export interface AgregarOpciones {
  /** The areas: the dependencia that is already chosen (the list is filtered by it). */
  dependencia?: { id: number; nombre: string };
}

/**
 * "Agregar valor" / "Agregar dependencia" / "Agregar área": the field suggests what already exists in that list, and
 * the API refuses a name that is the same. An area is added to an existing dependencia that is chosen in the dialog.
 */
export async function agregar(
  catalogo: Catalogo,
  { dependencia }: AgregarOpciones = {},
): Promise<boolean> {
  const { singular, etiqueta } = terminoDe(catalogo);
  const esArea = catalogo === 'area';
  const title = singular === 'valor' ? 'Agregar valor' : `Agregar ${singular}`;
  const done = await dialogs.askText({
    title,
    description: esArea
      ? 'Cada área pertenece a una dependencia.'
      : `Se sugerirá al capturar ${CATALOGO_SE_USA_EN[catalogo]}.`,
    label: etiqueta,
    confirmLabel: title,
    field: 'nombre',
    validate: validarNombreCatalogo,
    sugerencias: { entidad: catalogo },
    ...(esArea
      ? {
          dependencia: {
            label: 'Dependencia',
            field: 'dependenciaId',
            ...(dependencia ? { initial: { id: dependencia.id, valor: dependencia.nombre } } : {}),
          },
        }
      : {}),
    submit: async (nombre, dependenciaId) => {
      if (esArea && dependenciaId === undefined) throw new Error('An area needs its dependencia.');
      await crearValor(catalogo, { nombre, ...(esArea ? { dependenciaId } : {}) });
    },
  });
  if (done)
    toast.success(
      esArea
        ? 'Área agregada'
        : catalogo === 'dependencia'
          ? 'Dependencia agregada'
          : 'Valor agregado',
    );
  return done;
}

/** "Renombrar valor": the records that use it show the new name because they keep its id. */
export async function renombrar(catalogo: Catalogo, valor: Objetivo): Promise<boolean> {
  const done = await dialogs.askText({
    title: `Renombrar ${terminoDe(catalogo).singular}`,
    description:
      valor.enUso > 0
        ? `El nuevo nombre se verá también en los ${registros(valor.enUso)} que usan «${valor.nombre}».`
        : `Ningún registro usa «${valor.nombre}» todavía.`,
    label: terminoDe(catalogo).etiqueta,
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

/**
 * "Desactivar valor": what already uses it keeps showing it, but it is no longer suggested in new records. A dependencia
 * says apart how many records use it (not counting its areas, which have their own column) and how many active areas
 * are deactivated with it (design 6.2).
 */
export async function desactivar(catalogo: Catalogo, valor: Objetivo): Promise<boolean> {
  const esDependencia = catalogo === 'dependencia';
  const usos = esDependencia ? valor.enUso - (valor.areas ?? 0) : valor.enUso;
  const lo = esDependencia ? 'la' : 'lo';
  const lines = [
    usos > 0
      ? `${lo === 'la' ? 'La' : 'Lo'} ${usos === 1 ? 'usa' : 'usan'} ${registros(usos)}. Seguirán mostrándo${lo}, pero ya no se sugerirá en registros nuevos.`
      : `Ya no se sugerirá en registros nuevos. Podrás activar${lo} de nuevo cuando quieras.`,
  ];
  const areas = esDependencia ? (valor.areasActivas ?? 0) : 0;
  if (areas > 0) {
    lines.push(
      `Tiene ${areas === 1 ? '1 área activa' : `${areas} áreas activas`}. Se desactivar${areas === 1 ? 'á' : 'án'} junto con la dependencia y dejar${areas === 1 ? 'á' : 'án'} de sugerirse.`,
    );
  }
  const { confirmed } = await dialogs.confirm({
    title: `¿Desactivar «${valor.nombre}»?`,
    description: lines.join('\n'),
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
