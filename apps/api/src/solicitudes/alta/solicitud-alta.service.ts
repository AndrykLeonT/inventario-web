import { Injectable } from '@nestjs/common';
import {
  dateOnlyToDate,
  type NuevaSolicitud,
  type SolicitudCreada,
  type ValorSolicitado,
} from '@inventario/shared';
import { contextOf } from '../../auth/current-user.js';
import type { SessionUser } from '../../auth/session.service.js';
import { datosSolicitados, idArea, idDependencia, idProyecto } from '../valores.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { readDatabaseError } from '../../prisma/database-error.js';
import { TransactionService, type Tx } from '../../prisma/transaction.service.js';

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
    const proyectoId = await idProyecto(tx, datos.proyecto);
    const dependenciaId = await idDependencia(tx, datos.dependencia);
    const areaId = await idArea(tx, datos.area, dependenciaId);
    const extras: Prisma.InputJsonObject[] = [];
    for (const [i, tarjeta] of tarjetas.entries()) {
      extras.push(await datosSolicitados(tx, tarjeta, i));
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
}
