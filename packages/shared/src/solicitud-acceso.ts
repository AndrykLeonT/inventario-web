// Who may do what with a solicitud (HT-21, D-87, D-97): the single place where the rule is written. It is a pure
// function over three facts of the solicitud, so the API decides with it before touching the database (clear
// messages, listings cut by role) and the web uses it to show or hide the buttons. The database repeats the rule
// with its roles and RLS (db/03): test/solicitud-access.spec.ts compares both, so they cannot drift apart.
//
// It answers WHO, and whether the solicitud is closed. The transitions (which state may follow which, the
// reasons, the tarjetas needed to finalize) are the database's and of the tasks that change the state.
import type { Rol } from './roles.js';

export const SOLICITUD_ESTADOS = [
  'solicitado',
  'asignado',
  'en_curso',
  'pendiente',
  'finalizado',
  'cancelado',
] as const;
export type SolicitudEstado = (typeof SOLICITUD_ESTADOS)[number];

/** `crear` has no solicitud yet: it has its own function. */
export const SOLICITUD_ACCIONES = [
  'ver',
  'ver_notas',
  'editar',
  'cancelar',
  'cambiar_estado',
  'editar_notas',
  'crear_elementos',
  'reabrir',
  'asignar',
] as const;
export type SolicitudAccion = (typeof SOLICITUD_ACCIONES)[number];

/** Who asks. */
export interface SolicitudActor {
  id: number;
  rol: Rol;
}

/** The facts of the solicitud that the rule needs, and nothing else (never the Notas). */
export interface SolicitudHechos {
  creadoPorId: number;
  asignadoAId: number | null;
  estado: SolicitudEstado;
}

export type SolicitudDecision =
  | { permitido: true }
  | {
      permitido: false;
      /**
       * Whether the actor may know that the solicitud exists. false → the answer is "not found", as if it did not
       * exist (a programador and the solicitud of someone else); true → 403 with the reason.
       */
      visible: boolean;
      /** Spanish, ready to show. */
      mensaje: string;
    };

const SI: SolicitudDecision = { permitido: true };
const no = (mensaje: string, visible = true): SolicitudDecision => ({
  permitido: false,
  visible,
  mensaje,
});

export const MENSAJE_NO_EXISTE = 'La solicitud no existe o no tienes acceso a ella.';
const MENSAJE_SIN_PERMISO = 'No tienes permiso para esta acción en la solicitud.';
const MENSAJE_OTRA_PERSONA = 'Esta solicitud la atiende otra persona.';
const MENSAJE_SIN_ENCARGADO = 'Esta solicitud todavía no tiene encargado.';

const esCerrado = (estado: SolicitudEstado) => estado === 'finalizado' || estado === 'cancelado';

function mensajeCerrado(actor: SolicitudActor, estado: SolicitudEstado): string {
  if (estado === 'cancelado') return 'La solicitud está cancelada y ya no se modifica.';
  return actor.rol === 'programador'
    ? 'La solicitud ya está finalizada y no se puede modificar.'
    : 'La solicitud está finalizada; para modificarla hay que reabrirla.';
}

/** Who may create a solicitud: only the programador (the DBA and the administrador do not request). */
export function decidirCrearSolicitud(actor: SolicitudActor): SolicitudDecision {
  return actor.rol === 'programador' ? SI : no('Solo el programador crea solicitudes.');
}

/** Whether `actor` may do `accion` on a solicitud with these `hechos`. */
export function decidirAccesoSolicitud(
  actor: SolicitudActor,
  accion: SolicitudAccion,
  hechos: SolicitudHechos,
): SolicitudDecision {
  const { estado } = hechos;
  const cerrado = esCerrado(estado);

  // The state conditions of each action, once the actor is known to be the right one.
  const porEstado = (): SolicitudDecision => {
    switch (accion) {
      case 'ver':
      case 'ver_notas':
        return SI;
      case 'crear_elementos':
        return estado === 'en_curso'
          ? SI
          : no('Solo se crean elementos en el inventario cuando la solicitud está En curso.');
      case 'reabrir':
        return estado === 'finalizado' ? SI : no('Solo se reabre una solicitud finalizada.');
      default: // editar, cancelar, cambiar_estado, editar_notas, asignar
        return cerrado ? no(mensajeCerrado(actor, estado)) : SI;
    }
  };

  switch (actor.rol) {
    case 'administrador':
      return porEstado();

    case 'programador': {
      // The solicitud of someone else does not exist for the programador, whatever it asks.
      if (hechos.creadoPorId !== actor.id) return no(MENSAJE_NO_EXISTE, false);
      if (accion === 'ver') return SI;
      if (accion === 'ver_notas' || accion === 'editar_notas') {
        return no('Las Notas son internas del departamento.');
      }
      if (accion === 'editar' || accion === 'cancelar') return porEstado();
      return no(MENSAJE_SIN_PERMISO);
    }

    case 'trabajador': {
      if (accion === 'ver') return SI;
      if (accion === 'asignar') return no('Solo el administrador asigna solicitudes.');
      // Everything else is for the solicitudes assigned to the DBA.
      if (hechos.asignadoAId === null) return no(MENSAJE_SIN_ENCARGADO);
      if (hechos.asignadoAId !== actor.id) return no(MENSAJE_OTRA_PERSONA);
      return porEstado();
    }
  }
}
