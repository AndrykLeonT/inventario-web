import { Injectable } from '@nestjs/common';
import {
  dateOnlyToDate,
  type NuevaSolicitud,
  type SolicitudCreada,
  type TarjetaSolicitada,
  type ValorSolicitado,
} from '@inventario/shared';
import { contextOf } from '../../auth/current-user.js';
import type { SessionUser } from '../../auth/session.service.js';
import { FieldsException } from '../../errors/fields.exception.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { readDatabaseError } from '../../prisma/database-error.js';
import { TransactionService, type Tx } from '../../prisma/transaction.service.js';

const INVALID = 'Hay datos que no son válidos.';
const invalid = (campo: string, mensaje: string) =>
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

// Creates a solicitud (HU-21.1, D-87, D-133, D-134): the general data, its tarjetas and the event `creada`, in one
// transaction with the role of the programador. Nothing is created in the inventory or in a catalog (D-59, D-87): a
// written proyecto, dependencia or área that is exactly an existing one is linked to it, and otherwise it stays as
// text. The database gives the folio, the user and the date, and demands at least one tarjeta (D-96).
// Sending the same capture again (a retry after a cut connection, two requests at once) answers with the solicitud
// that is already there (D-136): the unique index over (creado_por_id, clave_envio) is what guarantees it.
@Injectable()
export class SolicitudAltaService {
  constructor(private readonly transaction: TransactionService) {}

  async crear(actor: SessionUser, nueva: NuevaSolicitud): Promise<SolicitudCreada> {
    try {
      return await this.transaction.run(contextOf(actor), async (tx) => {
        const recibida = await this.recibida(tx, actor, nueva.claveEnvio);
        return recibida ?? this.guardar(tx, actor, nueva);
      });
    } catch (error) {
      // The other request with this key committed first; this transaction is over, so it is read in a new one
      if (readDatabaseError(error).constraint !== 'uq_solicitud_clave_envio') throw error;
      const recibida = await this.transaction.run(contextOf(actor), (tx) =>
        this.recibida(tx, actor, nueva.claveEnvio),
      );
      if (recibida === null) throw error;
      return recibida;
    }
  }

  private async recibida(
    tx: Tx,
    actor: SessionUser,
    claveEnvio: string,
  ): Promise<SolicitudCreada | null> {
    const solicitud = await tx.solicitud.findFirst({
      where: { creado_por_id: actor.usuarioId, clave_envio: claveEnvio },
      select: { id: true, folio: true },
    });
    return solicitud && { ...solicitud, yaExistia: true };
  }

  private async guardar(
    tx: Tx,
    actor: SessionUser,
    { claveEnvio, datosGenerales: datos, tarjetas }: NuevaSolicitud,
  ): Promise<SolicitudCreada> {
    const proyectoId = await this.proyecto(tx, datos.proyecto);
    const dependenciaId = await this.dependencia(tx, datos.dependencia);
    const areaId = await this.area(tx, datos.area, dependenciaId);
    const extras: Prisma.InputJsonObject[] = [];
    for (const [i, tarjeta] of tarjetas.entries()) {
      extras.push(await this.datosSolicitados(tx, tarjeta, i));
    }

    const texto = (valor: ValorSolicitado | undefined, id: number | null) =>
      id === null && valor !== undefined && 'texto' in valor ? valor.texto : null;
    const solicitud = await tx.solicitud.create({
      data: {
        clave_envio: claveEnvio,
        num_oficio: datos.numOficio,
        fecha_oficio: datos.fechaOficio === undefined ? null : dateOnlyToDate(datos.fechaOficio),
        proyecto_id: proyectoId,
        proyecto_nuevo_nombre: texto(datos.proyecto, proyectoId),
        dependencia_id: dependenciaId,
        dependencia_texto: texto(datos.dependencia, dependenciaId),
        area_id: areaId,
        area_texto: texto(datos.area, areaId),
        responsable: datos.responsable,
        comentarios_adicionales: datos.comentarios ?? null,
      },
      select: { id: true, folio: true }, // never the Notas: the programador cannot read them
    });

    for (const [i, tarjeta] of tarjetas.entries()) {
      const extra = extras[i]!;
      await tx.elemento_solicitado.create({
        data: {
          solicitud_id: solicitud.id,
          tipo: tarjeta.tipo,
          nombre: tarjeta.nombre,
          ...(Object.keys(extra).length > 0 && { datos_solicitados: extra }),
          ...(tarjeta.fechaVencimiento !== undefined && {
            fecha_vencimiento: dateOnlyToDate(tarjeta.fechaVencimiento),
          }),
        },
        select: { id: true },
      });
    }

    await tx.historial_solicitud.create({
      data: {
        solicitud_id: solicitud.id,
        evento: 'creada',
        estado_nuevo: 'solicitado',
        usuario_id: actor.usuarioId,
      },
      select: { id: true },
    });
    return { ...solicitud, yaExistia: false };
  }

  /** The id of the proyecto: the chosen one, or the one that is exactly what was written; null if it is new. */
  private async proyecto(tx: Tx, valor: ValorSolicitado): Promise<number | null> {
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
  private async dependencia(tx: Tx, valor: ValorSolicitado): Promise<number | null> {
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
  private async area(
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
  private async datosSolicitados(
    tx: Tx,
    tarjeta: TarjetaSolicitada,
    posicion: number,
  ): Promise<Prisma.InputJsonObject> {
    const campos = tarjeta as unknown as Record<string, string | number | boolean | undefined>;
    const datos: Record<string, string | number | boolean> = {};
    for (const [campo, { tabla, clave }] of Object.entries(CATALOGOS)) {
      const id = campos[campo];
      if (id === undefined) continue;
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
}
