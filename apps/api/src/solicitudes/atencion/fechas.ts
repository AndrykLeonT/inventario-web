import { timeLocal, todayLocal, type SolicitudEstado } from '@inventario/shared';

interface Evento {
  evento: string;
  estado_anterior: SolicitudEstado | null;
  estado_nuevo: SolicitudEstado | null;
  fecha: Date;
}

/**
 * When it was last given to someone, when that person started it, and the last time it went to pendiente, out of the
 * history (the oldest first). After a reassignment it has not been started again.
 */
export function hitos<T extends Evento>(estado: SolicitudEstado, historial: readonly T[]) {
  const asignacion = historial.findLast(
    (e) => e.evento === 'asignada' || e.evento === 'reasignada',
  );
  const inicio =
    estado === 'asignado' || estado === 'solicitado'
      ? undefined
      : historial.findLast(
          (e) => e.estado_anterior === 'asignado' && e.estado_nuevo === 'en_curso',
        );
  const pausa = historial.findLast(
    (e) => e.estado_nuevo === 'pendiente' && e.estado_anterior !== 'pendiente',
  );
  return {
    fechaAsignacion: asignacion ? todayLocal(asignacion.fecha) : null,
    horaAsignacion: asignacion ? timeLocal(asignacion.fecha) : null,
    fechaInicio: inicio ? todayLocal(inicio.fecha) : null,
    pausa,
  };
}
