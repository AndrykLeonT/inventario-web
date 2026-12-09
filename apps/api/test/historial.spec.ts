// Change history (historial_cambios) written by the database triggers, exercised through
// TransactionService with real roles (HT-05.4, D-84, D-97).
// The database suite (db/05_pruebas.sql) runs as superuser; here the writes go through the same path as
// the application, so a missing privilege or a variable that does not reach the trigger shows up.
import { afterAll, describe, expect, it } from 'vitest';
import { ROLES } from './utils/db.ts';
import {
  closeDatabase,
  database,
  expectDatabaseRejection,
  inRollback,
  type Tx,
} from './utils/transaction.ts';

afterAll(closeDatabase);

interface HistorialRow {
  accion: string;
  campo: string | null;
  valor_anterior: string | null;
  valor_nuevo: string | null;
  usuario_id: number;
  nota: string | null;
  cambio_id: string;
}

/** History of a record, oldest first. rol_administrador may read historial_cambios. */
const historial = (tx: Tx, tabla: string, registroId: number) =>
  tx.$queryRaw<HistorialRow[]>`
    SELECT accion::text, campo, valor_anterior, valor_nuevo, usuario_id, nota, cambio_id::text
      FROM historial_cambios
     WHERE tabla = ${tabla} AND registro_id = ${registroId}
     ORDER BY id`;

const ADMIN = { rol: 'rol_administrador', usuarioId: 1 } as const;

/** A dependencia and a proyecto that belongs to it (a proyecto needs one). */
async function createProyecto(tx: Tx, nombre = 'Proyecto de prueba') {
  const dependencia = await tx.dependencia.create({ data: { nombre: 'Dependencia de prueba' } });
  return tx.proyecto.create({ data: { nombre, dependencia_id: dependencia.id } });
}

/** Another user, created inside the test (the database only seeds the administrator). */
const createUsuario = (tx: Tx, usuario: string) =>
  tx.usuario.create({
    data: {
      nombre_completo: 'Usuario de prueba',
      usuario,
      contrasena_hash: 'hash-inicial',
      rol: 'trabajador',
    },
    select: { id: true }, // RETURNING * would ask for contrasena_hash, which no role can read
  });

describe('history of an inventory record (proyecto)', () => {
  it('create: one row, without field, with the user of the transaction', async () => {
    const rows = await inRollback(ADMIN, async (tx) => {
      const proyecto = await createProyecto(tx);
      return historial(tx, 'proyecto', proyecto.id);
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ accion: 'crear', campo: null, usuario_id: 1 });
  });

  it('edit: one row per changed field, with old and new value, and the same cambio_id', async () => {
    const rows = await inRollback(ADMIN, async (tx) => {
      const proyecto = await createProyecto(tx, 'Nombre anterior');
      await tx.proyecto.update({
        where: { id: proyecto.id },
        data: { nombre: 'Nombre nuevo', descripcion: 'Una descripción' },
      });
      return (await historial(tx, 'proyecto', proyecto.id)).filter((r) => r.accion === 'editar');
    });
    expect(rows.map((r) => r.campo).sort()).toEqual(['descripcion', 'nombre']);
    const nombre = rows.find((r) => r.campo === 'nombre');
    expect(nombre).toMatchObject({
      valor_anterior: 'Nombre anterior',
      valor_nuevo: 'Nombre nuevo',
    });
    const descripcion = rows.find((r) => r.campo === 'descripcion');
    expect(descripcion).toMatchObject({ valor_anterior: null, valor_nuevo: 'Una descripción' });
    expect(new Set(rows.map((r) => r.cambio_id)).size).toBe(1);
    expect(rows.every((r) => r.usuario_id === 1)).toBe(true);
  });

  it('never records the audit columns (actualizado_en, actualizado_por_id, ...)', async () => {
    const campos = await inRollback(ADMIN, async (tx) => {
      const proyecto = await createProyecto(tx);
      await tx.proyecto.update({ where: { id: proyecto.id }, data: { nombre: 'Otro nombre' } });
      return (await historial(tx, 'proyecto', proyecto.id)).map((r) => r.campo);
    });
    for (const excluded of ['actualizado_en', 'actualizado_por_id', 'creado_en', 'creado_por_id']) {
      expect(campos).not.toContain(excluded);
    }
  });

  it('each change carries the user that made it (they are not mixed up)', async () => {
    const rows = await inRollback(ADMIN, async (tx) => {
      const otro = await createUsuario(tx, 'otro_usuario');
      const proyecto = await createProyecto(tx);
      await tx.proyecto.update({ where: { id: proyecto.id }, data: { nombre: 'Cambio del 1' } });
      // The trigger reads app.usuario_id on every statement, so changing it simulates another request.
      await tx.$queryRaw`SELECT set_config('app.usuario_id', ${String(otro.id)}, true)`;
      await tx.proyecto.update({ where: { id: proyecto.id }, data: { nombre: 'Cambio del otro' } });
      return {
        otroId: otro.id,
        rows: (await historial(tx, 'proyecto', proyecto.id)).filter((r) => r.campo === 'nombre'),
      };
    });
    expect(rows.rows.map((r) => [r.valor_nuevo, r.usuario_id])).toEqual([
      ['Cambio del 1', 1],
      ['Cambio del otro', rows.otroId],
    ]);
  });

  it('delete (logical): one "eliminar" row; restore with a reason: one "restaurar" row with the note', async () => {
    const rows = await inRollback({ ...ADMIN, nota: 'Se eliminó por error' }, async (tx) => {
      const proyecto = await createProyecto(tx);
      await tx.proyecto.update({ where: { id: proyecto.id }, data: { eliminado_en: new Date() } });
      await tx.proyecto.update({ where: { id: proyecto.id }, data: { eliminado_en: null } });
      return historial(tx, 'proyecto', proyecto.id);
    });
    expect(rows.filter((r) => r.accion === 'eliminar')).toHaveLength(1);
    const restore = rows.filter((r) => r.accion === 'restaurar');
    expect(restore).toHaveLength(1);
    expect(restore[0]).toMatchObject({ nota: 'Se eliminó por error', usuario_id: 1 });
  });

  it('restore without a reason is rejected', async () => {
    const detail = await expectDatabaseRejection(
      database.run(ADMIN, async (tx) => {
        const proyecto = await createProyecto(tx);
        await tx.proyecto.update({
          where: { id: proyecto.id },
          data: { eliminado_en: new Date() },
        });
        await tx.proyecto.update({ where: { id: proyecto.id }, data: { eliminado_en: null } });
      }),
      /Restaurar exige un motivo/,
    );
    expect(detail.code).toBe('23502');
  });

  it('two saves have different cambio_id; with a cambioId in the context, all rows share it', async () => {
    const separate = await inRollback(ADMIN, async (tx) => {
      const proyecto = await createProyecto(tx);
      await tx.proyecto.update({ where: { id: proyecto.id }, data: { nombre: 'Primero' } });
      await tx.proyecto.update({ where: { id: proyecto.id }, data: { nombre: 'Segundo' } });
      return (await historial(tx, 'proyecto', proyecto.id)).filter((r) => r.campo === 'nombre');
    });
    expect(separate).toHaveLength(2);
    expect(separate[0].cambio_id).not.toBe(separate[1].cambio_id);

    const cambioId = '3f2b8c1e-5a4d-4c8e-9b7a-1d2e3f4a5b6c';
    const grouped = await inRollback({ ...ADMIN, cambioId }, async (tx) => {
      const proyecto = await createProyecto(tx);
      await tx.proyecto.update({ where: { id: proyecto.id }, data: { nombre: 'Agrupado' } });
      return historial(tx, 'proyecto', proyecto.id);
    });
    expect(grouped.length).toBeGreaterThan(1);
    expect(grouped.every((r) => r.cambio_id === cambioId)).toBe(true);
  });
});

describe('history of a catalog value (dependencia)', () => {
  it('deleting an unused value (physical delete) leaves an "eliminar" row with the previous value', async () => {
    const rows = await inRollback(ADMIN, async (tx) => {
      const dependencia = await tx.dependencia.create({ data: { nombre: 'Valor sin uso' } });
      await tx.dependencia.delete({ where: { id: dependencia.id } });
      return historial(tx, 'dependencia', dependencia.id);
    });
    expect(rows.map((r) => r.accion)).toEqual(['crear', 'eliminar']);
    expect(rows[1].valor_anterior).toContain('Valor sin uso');
    expect(rows.every((r) => r.usuario_id === 1)).toBe(true);
  });
});

describe('history of usuario', () => {
  it('does not record the password hash (nor the login counters)', async () => {
    const rows = await inRollback(ADMIN, async (tx) => {
      const usuario = await createUsuario(tx, 'usuario_con_clave');
      await tx.usuario.update({
        where: { id: usuario.id },
        data: { nombre_completo: 'Nombre cambiado', contrasena_hash: 'hash-secreto-nuevo' },
        select: { id: true },
      });
      return historial(tx, 'usuario', usuario.id);
    });
    const editar = rows.filter((r) => r.accion === 'editar');
    expect(editar.map((r) => r.campo)).toEqual(['nombre_completo']);
    const everything = JSON.stringify(rows);
    expect(everything).not.toContain('hash-inicial');
    expect(everything).not.toContain('hash-secreto-nuevo');
  });
});

describe('a write without a user is rejected (D-88)', () => {
  const rejected = /Escritura rechazada/;

  it('create', async () => {
    const detail = await expectDatabaseRejection(
      database.run({ rol: 'rol_administrador' }, (tx) =>
        tx.dependencia.create({ data: { nombre: 'Sin usuario' } }),
      ),
      rejected,
    );
    expect(detail.code).toBe('28000');
  });

  it('edit', async () => {
    await expectDatabaseRejection(
      database.run(ADMIN, async (tx) => {
        const dependencia = await tx.dependencia.create({
          data: { nombre: 'Se queda sin usuario' },
        });
        await tx.$queryRaw`SELECT set_config('app.usuario_id', '', true)`; // as if the variable were missing
        await tx.dependencia.update({ where: { id: dependencia.id }, data: { nombre: 'Otro' } });
      }),
      rejected,
    );
  });

  it('delete', async () => {
    await expectDatabaseRejection(
      database.run(ADMIN, async (tx) => {
        const dependencia = await tx.dependencia.create({
          data: { nombre: 'Se borra sin usuario' },
        });
        await tx.$queryRaw`SELECT set_config('app.usuario_id', '', true)`;
        await tx.dependencia.delete({ where: { id: dependencia.id } });
      }),
      rejected,
    );
  });

  it('leaves nothing behind when it is rejected', async () => {
    await database
      .run({ rol: 'rol_administrador' }, (tx) =>
        tx.dependencia.create({ data: { nombre: 'Rechazada sin usuario' } }),
      )
      .catch(() => undefined);
    const total = await database.run(ADMIN, (tx) =>
      tx.dependencia.count({ where: { nombre: 'Rechazada sin usuario' } }),
    );
    expect(total).toBe(0);
  });
});

describe('the history cannot be changed from the application (D-84, D-97)', () => {
  const permission = /permission denied/i;

  it.each(ROLES)('%s cannot UPDATE it', async (rol) => {
    await expect(
      database.run(
        { rol, usuarioId: 1 },
        (tx) => tx.$executeRaw`UPDATE historial_cambios SET nota = 'x'`,
      ),
    ).rejects.toThrow(permission);
  });

  it.each(ROLES)('%s cannot DELETE from it', async (rol) => {
    await expect(
      database.run({ rol, usuarioId: 1 }, (tx) => tx.$executeRaw`DELETE FROM historial_cambios`),
    ).rejects.toThrow(permission);
  });

  it.each(ROLES)('%s cannot INSERT into it', async (rol) => {
    await expect(
      database.run(
        { rol, usuarioId: 1 },
        (tx) =>
          tx.$executeRaw`INSERT INTO historial_cambios (cambio_id, tabla, registro_id, accion, usuario_id)
                         VALUES (gen_random_uuid(), 'x', 1, 'crear', 1)`,
      ),
    ).rejects.toThrow(permission);
  });
});
