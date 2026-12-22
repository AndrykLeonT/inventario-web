import type { Tx } from '../../prisma/transaction.service.js';

/**
 * What is asked and is not in the inventory (D-59, D-147): not created yet, or created and then deleted. The database
 * only asks that it was linked; the deleted ones are checked here.
 */
export async function faltantes(tx: Tx, solicitudId: number): Promise<string[]> {
  const solicitud = await tx.solicitud.findUniqueOrThrow({
    where: { id: solicitudId },
    select: {
      proyecto_nuevo_nombre: true,
      proyecto_solicitud_proyecto_idToproyecto: { select: { nombre: true, eliminado_en: true } },
      elemento_solicitado: {
        where: { retirado_en: null },
        orderBy: { id: 'asc' },
        select: { nombre: true, servicio: { select: { eliminado_en: true } } },
      },
    },
  });
  const salida: string[] = [];
  const proyecto = solicitud.proyecto_solicitud_proyecto_idToproyecto;
  if (!proyecto) salida.push(`Proyecto «${solicitud.proyecto_nuevo_nombre ?? ''}»: sin crear`);
  else if (proyecto.eliminado_en) {
    salida.push(`Proyecto «${proyecto.nombre}»: fue eliminado, restáuralo en el inventario`);
  }
  for (const { nombre, servicio } of solicitud.elemento_solicitado) {
    if (!servicio) salida.push(`«${nombre}»: sin crear`);
    else if (servicio.eliminado_en) {
      salida.push(`«${nombre}»: fue eliminado, restáuralo en el inventario`);
    }
  }
  return salida;
}
