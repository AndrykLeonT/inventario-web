import { isValidVencimiento, dateToDateOnly } from '@inventario/shared';
import type { SessionUser } from '../../auth/session.service.js';
import { FieldsException } from '../../errors/fields.exception.js';
import { RegistroConflictError } from '../../prisma/database-error.js';
import type { Tx } from '../../prisma/transaction.service.js';
import { SolicitudAccessService } from '../solicitud-access.service.js';
import type { SolicitudService } from '../solicitud.service.js';

// Links what is being created to the solicitud that asked for it (HU-44.2, HU-30.1, D-146), inside the transaction of
// the alta: the solicitud is locked, so two people cannot fulfil the same tarjeta, and if anything fails nothing is
// created. Only while it is En curso, by who attends it or an administrador (access policy).

export interface Vinculo {
  /** Columns that go in the record that is created. */
  columnas: { motivo_creacion: string; fecha_vencimiento?: Date; solicitud_origen_id?: number };
  /** After creating it. */
  vincular: (creadoId: number) => Promise<void>;
}

const NO_DISPONIBLE = 'Lo que pide la solicitud cambió. Recarga la página.';
const noDisponible = () => new RegistroConflictError('version_desactualizada', NO_DISPONIBLE);

export async function prepararVinculo(
  tx: Tx,
  solicitudes: SolicitudService,
  actor: SessionUser,
  origen: { solicitudId: number; tarjetaId?: number },
  /** The proyecto of the servicio that is created; a proyecto has none. */
  proyectoId: number | undefined,
): Promise<Vinculo> {
  const { solicitudId, tarjetaId } = origen;
  // The lock first: what is read after it cannot change until the end
  await tx.$queryRaw`SELECT "id" FROM solicitud WHERE "id" = ${solicitudId}::int FOR UPDATE`;
  await new SolicitudAccessService().authorize(tx, actor, 'crear_elementos', solicitudId);
  const solicitud = await tx.solicitud.findUniqueOrThrow({
    where: { id: solicitudId },
    select: {
      folio: true,
      version: true,
      proyecto_id: true,
      proyecto_nuevo_nombre: true,
      responsable: true,
    },
  });
  const motivo = `para cumplir con la solicitud ${solicitud.folio}`;

  const anotar = async (detalle: string, datos: { proyecto_id?: number }) => {
    await solicitudes.updateInTransaction(tx, solicitudId, solicitud.version, {
      responsable: solicitud.responsable,
      ...datos,
    });
    await tx.historial_solicitud.create({
      data: {
        solicitud_id: solicitudId,
        evento: 'elemento_creado',
        detalle,
        usuario_id: actor.usuarioId,
      },
      select: { id: true },
    });
  };

  if (tarjetaId === undefined) {
    if (solicitud.proyecto_id !== null || solicitud.proyecto_nuevo_nombre === null)
      throw noDisponible();
    return {
      columnas: { motivo_creacion: `Creado ${motivo}`, solicitud_origen_id: solicitudId },
      vincular: (id) => anotar('Proyecto', { proyecto_id: id }),
    };
  }

  const tarjeta = await tx.elemento_solicitado.findFirst({
    where: { id: tarjetaId, solicitud_id: solicitudId, retirado_en: null, servicio_id: null },
    select: { nombre: true, fecha_vencimiento: true },
  });
  if (!tarjeta) throw noDisponible();
  if (solicitud.proyecto_id === null) {
    throw new RegistroConflictError(
      'version_desactualizada',
      'Primero crea el proyecto de la solicitud.',
    );
  }
  if (proyectoId !== solicitud.proyecto_id) {
    const mensaje = 'Elige el proyecto de la solicitud.';
    throw new FieldsException(400, 'invalid_request', mensaje, { proyectoId: mensaje });
  }
  const fecha = tarjeta.fecha_vencimiento;
  return {
    columnas: {
      motivo_creacion: `Creada ${motivo}`,
      ...(fecha && isValidVencimiento(dateToDateOnly(fecha)) && { fecha_vencimiento: fecha }),
    },
    vincular: async (id) => {
      const { count } = await tx.elemento_solicitado.updateMany({
        where: { id: tarjetaId, servicio_id: null },
        data: { servicio_id: id },
      });
      if (count !== 1) throw noDisponible();
      await anotar(`Servicio: ${tarjeta.nombre}`, {});
    },
  };
}
