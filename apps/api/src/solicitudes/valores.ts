// What creating and editing a solicitud do the same (D-133, D-139): link what is written to what already exists, without
// creating anything, and put each tarjeta in `datos_solicitados`.
import type { TarjetaSolicitada, ValorSolicitado } from '@inventario/shared';
import { FieldsException } from '../errors/fields.exception.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { Tx } from '../prisma/transaction.service.js';

const INVALID = 'Hay datos que no son válidos.';
export const invalid = (campo: string, mensaje: string) =>
  new FieldsException(400, 'invalid_request', INVALID, { [campo]: mensaje });

/** The catalogs that a tarjeta can point to: field of the body → table and column of `datos_solicitados`. */
const CATALOGOS = {
  tipoComponenteId: { tabla: 'tipo_componente', clave: 'tipo_componente_id' },
  arquitecturaId: { tabla: 'arquitectura', clave: 'arquitectura_id' },
  despliegueId: { tabla: 'despliegue', clave: 'despliegue_id' },
  criticidadId: { tabla: 'criticidad', clave: 'criticidad_id' },
  estiloId: { tabla: 'estilo_api', clave: 'estilo_id' },
} as const;

/** The free texts of a tarjeta: field of the body → key of `datos_solicitados` (the columns of the extensions). */
const TEXTOS = {
  notas: 'notas',
  lenguajeFramework: 'lenguaje_framework',
  versionLenguaje: 'version_lenguaje',
  versionApi: 'version_api',
  motor: 'motor',
  version: 'version',
  usuarioBd: 'usuario_bd',
  puerto: 'puerto',
  restoACargoDelDba: 'resto_a_cargo_del_dba',
} as const;

interface CatalogoDelegate {
  findFirst(args: { where: object; select: { id: true } }): Promise<{ id: number } | null>;
}

/** The id of the proyecto: the chosen one, or the one that is exactly what was written; null if it is new. */
export async function idProyecto(tx: Tx, valor: ValorSolicitado): Promise<number | null> {
  if ('id' in valor) {
    // The programador does not see the deleted ones (RLS), and reads only id and nombre (D-90)
    const existe = await tx.proyecto.findFirst({
      where: { id: valor.id },
      select: { id: true },
    });
    if (existe === null) throw invalid('proyecto', 'Ese proyecto ya no está disponible.');
    return valor.id;
  }
  const rows = await tx.$queryRaw<{ id: number }[]>`
      SELECT "id" FROM proyecto WHERE normalizar_texto("nombre") = normalizar_texto(${valor.texto})`;
  return rows[0]?.id ?? null;
}

/** As `proyecto`; a deactivated dependencia is not linked on its own, and cannot be chosen. */
export async function idDependencia(tx: Tx, valor: ValorSolicitado): Promise<number | null> {
  if ('id' in valor) {
    const existe = await tx.dependencia.findFirst({
      where: { id: valor.id, activo: true },
      select: { id: true },
    });
    if (existe === null) throw invalid('dependencia', 'Esa dependencia ya no está disponible.');
    return valor.id;
  }
  const rows = await tx.$queryRaw<{ id: number }[]>`
      SELECT "id" FROM dependencia
       WHERE "activo" AND normalizar_texto("nombre") = normalizar_texto(${valor.texto})`;
  return rows[0]?.id ?? null;
}

/** An área is looked for only inside an existing dependencia; without one, what was written stays as text. */
export async function idArea(
  tx: Tx,
  valor: ValorSolicitado | undefined,
  dependenciaId: number | null,
): Promise<number | null> {
  if (valor === undefined) return null;
  if ('id' in valor) {
    const existe =
      dependenciaId !== null &&
      (await tx.area.findFirst({
        where: { id: valor.id, dependencia_id: dependenciaId, activo: true },
        select: { id: true },
      }));
    if (!existe) throw invalid('area', 'Esa área no está disponible para la dependencia.');
    return valor.id;
  }
  if (dependenciaId === null) return null;
  const rows = await tx.$queryRaw<{ id: number }[]>`
      SELECT "id" FROM area
       WHERE "activo" AND "dependencia_id" = ${dependenciaId}::int
         AND normalizar_texto("nombre") = normalizar_texto(${valor.texto})`;
  return rows[0]?.id ?? null;
}

/** What goes to `datos_solicitados`, after checking that each catalog value exists and is active. */
export async function datosSolicitados(
  tx: Tx,
  tarjeta: TarjetaSolicitada,
  posicion: number,
  /** What is already saved: a value that was deactivated since then is kept. */
  anterior: Record<string, unknown> = {},
): Promise<Prisma.InputJsonObject> {
  const campos = tarjeta as unknown as Record<string, string | number | boolean | undefined>;
  const datos: Record<string, string | number | boolean> = {};
  for (const [campo, { tabla, clave }] of Object.entries(CATALOGOS)) {
    const id = campos[campo];
    if (id === undefined) continue;
    if (anterior[clave] === id) {
      datos[clave] = id as number;
      continue;
    }
    const delegate = tx[tabla] as unknown as CatalogoDelegate;
    if (
      (await delegate.findFirst({ where: { id, activo: true }, select: { id: true } })) === null
    ) {
      throw invalid(`tarjetas.${posicion}.${campo}`, 'Ese valor ya no está disponible.');
    }
    datos[clave] = id;
  }
  for (const [campo, clave] of Object.entries(TEXTOS)) {
    const escrito = campos[campo];
    if (escrito !== undefined) datos[clave] = escrito;
  }
  return datos;
}
