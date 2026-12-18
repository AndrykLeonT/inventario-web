import { describe, expect, it } from 'vitest';
import {
  decidirAccesoSolicitud,
  decidirCrearSolicitud,
  MENSAJE_NO_EXISTE,
  SOLICITUD_ACCIONES,
  SOLICITUD_ESTADOS,
  type SolicitudAccion,
  type SolicitudActor,
  type SolicitudEstado,
  type SolicitudHechos,
} from '../src/solicitud-acceso.js';

const PROG: SolicitudActor = { id: 10, rol: 'programador' };
const OTRO_PROG: SolicitudActor = { id: 11, rol: 'programador' };
const DBA: SolicitudActor = { id: 20, rol: 'trabajador' };
const OTRO_DBA: SolicitudActor = { id: 21, rol: 'trabajador' };
const ADMIN: SolicitudActor = { id: 1, rol: 'administrador' };

/** A solicitud of PROG, assigned to DBA unless said otherwise. */
const hechos = (estado: SolicitudEstado, asignadoAId: number | null = DBA.id): SolicitudHechos => ({
  creadoPorId: PROG.id,
  asignadoAId,
  estado,
});
const puede = (actor: SolicitudActor, accion: SolicitudAccion, h: SolicitudHechos) =>
  decidirAccesoSolicitud(actor, accion, h).permitido;

const ABIERTOS: SolicitudEstado[] = ['solicitado', 'asignado', 'en_curso', 'pendiente'];
const CERRADOS: SolicitudEstado[] = ['finalizado', 'cancelado'];

describe('crear', () => {
  it('only the programador creates solicitudes', () => {
    expect(decidirCrearSolicitud(PROG).permitido).toBe(true);
    expect(decidirCrearSolicitud(DBA)).toMatchObject({ permitido: false, visible: true });
    expect(decidirCrearSolicitud(ADMIN)).toMatchObject({
      permitido: false,
      mensaje: 'Solo el programador crea solicitudes.',
    });
  });
});

describe('programador', () => {
  it('the solicitud of someone else does not exist for it, whatever it asks', () => {
    for (const accion of SOLICITUD_ACCIONES) {
      for (const estado of SOLICITUD_ESTADOS) {
        expect(decidirAccesoSolicitud(OTRO_PROG, accion, hechos(estado))).toEqual({
          permitido: false,
          visible: false,
          mensaje: MENSAJE_NO_EXISTE,
        });
      }
    }
  });

  it('sees its own in every state, with the history', () => {
    for (const estado of SOLICITUD_ESTADOS) expect(puede(PROG, 'ver', hechos(estado))).toBe(true);
    expect(puede(PROG, 'ver', hechos('solicitado', null))).toBe(true);
  });

  it('edits and cancels its own up to before Finalizado, assigned or not', () => {
    for (const estado of ABIERTOS) {
      for (const asignado of [null, DBA.id]) {
        expect(puede(PROG, 'editar', hechos(estado, asignado))).toBe(true);
        expect(puede(PROG, 'cancelar', hechos(estado, asignado))).toBe(true);
      }
    }
    for (const estado of CERRADOS) {
      expect(decidirAccesoSolicitud(PROG, 'editar', hechos(estado))).toMatchObject({
        permitido: false,
        visible: true,
      });
      expect(puede(PROG, 'cancelar', hechos(estado))).toBe(false);
    }
  });

  it('never sees nor writes the Notas, nor does anything that is of the department', () => {
    for (const estado of SOLICITUD_ESTADOS) {
      for (const accion of [
        'ver_notas',
        'editar_notas',
        'cambiar_estado',
        'crear_elementos',
        'reabrir',
        'asignar',
      ] as const) {
        expect(puede(PROG, accion, hechos(estado)), `${accion} ${estado}`).toBe(false);
      }
    }
  });

  it('says why: closed states, in its own words', () => {
    expect(decidirAccesoSolicitud(PROG, 'editar', hechos('finalizado'))).toMatchObject({
      mensaje: 'La solicitud ya está finalizada y no se puede modificar.',
    });
    expect(decidirAccesoSolicitud(PROG, 'editar', hechos('cancelado'))).toMatchObject({
      mensaje: 'La solicitud está cancelada y ya no se modifica.',
    });
  });
});

describe('DBA', () => {
  it('opens any solicitud by identifier, assigned to it or not (read only)', () => {
    for (const estado of SOLICITUD_ESTADOS) {
      expect(puede(DBA, 'ver', hechos(estado, OTRO_DBA.id))).toBe(true);
      expect(puede(DBA, 'ver', hechos(estado, null))).toBe(true);
    }
  });

  it('writes only the ones assigned to it', () => {
    for (const accion of SOLICITUD_ACCIONES.filter((a) => a !== 'ver' && a !== 'asignar')) {
      expect(puede(OTRO_DBA, accion, hechos('en_curso')), `${accion} de otro`).toBe(false);
      expect(puede(OTRO_DBA, accion, hechos('en_curso', null)), `${accion} sin encargado`).toBe(
        false,
      );
    }
    expect(decidirAccesoSolicitud(OTRO_DBA, 'editar', hechos('en_curso'))).toMatchObject({
      visible: true,
      mensaje: 'Esta solicitud la atiende otra persona.',
    });
    expect(decidirAccesoSolicitud(DBA, 'editar', hechos('solicitado', null))).toMatchObject({
      mensaje: 'Esta solicitud todavía no tiene encargado.',
    });
  });

  it('on its own: edits, cancels, changes the state and writes the Notas until the solicitud closes', () => {
    for (const accion of [
      'editar',
      'cancelar',
      'cambiar_estado',
      'editar_notas',
      'ver_notas',
    ] as const) {
      for (const estado of ABIERTOS) expect(puede(DBA, accion, hechos(estado)), accion).toBe(true);
    }
    for (const accion of ['editar', 'cancelar', 'cambiar_estado', 'editar_notas'] as const) {
      for (const estado of CERRADOS) expect(puede(DBA, accion, hechos(estado)), accion).toBe(false);
    }
    // the Notas can still be read once it is closed
    for (const estado of CERRADOS) expect(puede(DBA, 'ver_notas', hechos(estado))).toBe(true);
  });

  it('creates elements only while En curso, and reopens only a Finalizado', () => {
    for (const estado of SOLICITUD_ESTADOS) {
      expect(puede(DBA, 'crear_elementos', hechos(estado)), estado).toBe(estado === 'en_curso');
      expect(puede(DBA, 'reabrir', hechos(estado)), estado).toBe(estado === 'finalizado');
    }
  });

  it('never assigns', () => {
    for (const estado of SOLICITUD_ESTADOS) {
      expect(decidirAccesoSolicitud(DBA, 'asignar', hechos(estado))).toMatchObject({
        permitido: false,
        mensaje: 'Solo el administrador asigna solicitudes.',
      });
    }
  });
});

describe('administrador', () => {
  it('sees everything, assigned to anyone or to no one', () => {
    for (const estado of SOLICITUD_ESTADOS) {
      for (const asignado of [null, DBA.id, OTRO_DBA.id]) {
        expect(puede(ADMIN, 'ver', hechos(estado, asignado))).toBe(true);
        expect(puede(ADMIN, 'ver_notas', hechos(estado, asignado))).toBe(true);
      }
    }
  });

  it('does everything on any open solicitud, with or without an assigned person', () => {
    for (const accion of [
      'editar',
      'cancelar',
      'cambiar_estado',
      'editar_notas',
      'asignar',
    ] as const) {
      for (const estado of ABIERTOS) {
        for (const asignado of [null, OTRO_DBA.id]) {
          expect(puede(ADMIN, accion, hechos(estado, asignado)), `${accion} ${estado}`).toBe(true);
        }
      }
      for (const estado of CERRADOS) {
        expect(puede(ADMIN, accion, hechos(estado)), `${accion} ${estado}`).toBe(false);
      }
    }
  });

  it('creates elements only En curso and reopens only a Finalizado, like the DBA', () => {
    for (const estado of SOLICITUD_ESTADOS) {
      expect(puede(ADMIN, 'crear_elementos', hechos(estado))).toBe(estado === 'en_curso');
      expect(puede(ADMIN, 'reabrir', hechos(estado))).toBe(estado === 'finalizado');
    }
  });
});

describe('the table as a whole', () => {
  it('a refusal always carries a message in Spanish and never an empty one', () => {
    for (const actor of [PROG, OTRO_PROG, DBA, OTRO_DBA, ADMIN]) {
      for (const accion of SOLICITUD_ACCIONES) {
        for (const estado of SOLICITUD_ESTADOS) {
          for (const asignado of [null, DBA.id, OTRO_DBA.id]) {
            const decision = decidirAccesoSolicitud(actor, accion, hechos(estado, asignado));
            if (!decision.permitido) {
              expect(decision.mensaje.length).toBeGreaterThan(10);
              expect(decision.mensaje).toMatch(/^[A-ZÁÉÍÓÚ]/);
              expect(decision.mensaje.endsWith('.')).toBe(true);
            }
          }
        }
      }
    }
  });

  it('the only refusals that pretend the solicitud does not exist are the ones to a programador about another one', () => {
    for (const actor of [PROG, OTRO_PROG, DBA, OTRO_DBA, ADMIN]) {
      for (const accion of SOLICITUD_ACCIONES) {
        for (const estado of SOLICITUD_ESTADOS) {
          const decision = decidirAccesoSolicitud(actor, accion, hechos(estado));
          if (!decision.permitido && !decision.visible) {
            expect(actor.rol).toBe('programador');
            expect(actor.id).not.toBe(PROG.id);
          }
        }
      }
    }
  });
});
