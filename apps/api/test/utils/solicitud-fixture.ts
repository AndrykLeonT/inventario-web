// Users and solicitudes to test who can do what with a solicitud (HT-19, HT-20). Runs as administrador inside
// the transaction it receives: with `inRollback` nothing stays; in a transaction that commits (see
// committed.ts) the data stays until it is removed.
import { solicitudProgramadorSelect } from '../../src/prisma/programador-select.js';
import { actAs, type Tx } from './transaction.ts';

export async function createUsuario(tx: Tx, usuario: string, rol: 'programador' | 'trabajador') {
  const { id } = await tx.usuario.create({
    data: {
      nombre_completo: `Usuario ${usuario}`,
      usuario,
      contrasena_hash: 'hash-de-prueba',
      rol,
    },
    select: { id: true }, // RETURNING * would ask for contrasena_hash, which no role can read
  });
  return id;
}

/**
 * One solicitud as the programador that the transaction is acting as (the caller has already assumed the
 * role). The database demands at least one tarjeta when the transaction commits; `conTarjeta: false` leaves
 * it out on purpose, to test that failure.
 */
export async function createSolicitud(tx: Tx, oficio: string, { conTarjeta = true } = {}) {
  const solicitud = await tx.solicitud.create({
    data: {
      num_oficio: oficio,
      proyecto_nuevo_nombre: `Proyecto ${oficio}`,
      dependencia_texto: 'Dependencia',
      responsable: 'Responsable',
    },
    select: solicitudProgramadorSelect,
  });
  const tarjeta = conTarjeta
    ? await tx.elemento_solicitado.create({
        data: { solicitud_id: solicitud.id, tipo: 'aplicacion', nombre: `Aplicación ${oficio}` },
        select: { id: true },
      })
    : null;
  return { solicitud, tarjetaId: tarjeta?.id ?? null };
}

/**
 * Two programadores with one solicitud each (with its tarjeta) and two workers of the department. `suffix`
 * makes the user names unique when the data is committed. Ends acting as administrador.
 */
export async function createSolicitudFixture(tx: Tx, suffix = '') {
  await actAs(tx, 'rol_administrador', 1);
  const p1 = await createUsuario(tx, `prog_uno${suffix}`, 'programador');
  const p2 = await createUsuario(tx, `prog_dos${suffix}`, 'programador');
  const d1 = await createUsuario(tx, `dba_uno${suffix}`, 'trabajador');
  const d2 = await createUsuario(tx, `dba_dos${suffix}`, 'trabajador');

  await actAs(tx, 'rol_programador', p1);
  const a = await createSolicitud(tx, `OF-1${suffix}`);
  await actAs(tx, 'rol_programador', p2);
  const b = await createSolicitud(tx, `OF-2${suffix}`);
  await actAs(tx, 'rol_administrador', 1);
  return {
    p1,
    p2,
    d1,
    d2,
    s1: a.solicitud,
    s2: b.solicitud,
    usuarioIds: [p1, p2, d1, d2],
    solicitudIds: [a.solicitud.id, b.solicitud.id],
    tarjetaIds: [a.tarjetaId!, b.tarjetaId!],
  };
}

export type SolicitudFixture = Awaited<ReturnType<typeof createSolicitudFixture>>;
