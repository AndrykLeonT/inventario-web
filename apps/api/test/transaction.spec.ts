// TransactionService against the real test database (HT-05.3): role, user and rollback.
// The history written by the triggers is tested in historial.spec.ts.
import { afterAll, describe, expect, it } from 'vitest';
import { closeDatabase, database, inRollback, prisma, type Tx } from './utils/transaction.ts';

afterAll(closeDatabase);

const whoAmI = (tx: Tx) =>
  tx.$queryRaw<
    { role: string; usuario: string | null }[]
  >`SELECT current_user AS role, nullif(current_setting('app.usuario_id', true), '') AS usuario`;

describe('TransactionService.run', () => {
  it('assumes the role and sets the user inside the transaction', async () => {
    const [row] = await inRollback({ rol: 'rol_dba', usuarioId: 1 }, whoAmI);
    expect(row).toEqual({ role: 'rol_dba', usuario: '1' });
  });

  it('does not leak the role or the user to the next transaction of the pool', async () => {
    await inRollback({ rol: 'rol_administrador', usuarioId: 1 }, whoAmI);
    // Several runs so that a pooled connection used before is reused.
    for (let i = 0; i < 5; i++) {
      const [row] = await inRollback({ rol: 'rol_login' }, whoAmI);
      expect(row).toEqual({ role: 'rol_login', usuario: null });
    }
    const [outside] = await prisma.$queryRaw<{ role: string }[]>`SELECT current_user AS role`;
    expect(outside.role).toBe('app_api');
  });

  it('stays an unprivileged connection: the client without the helper cannot read', async () => {
    await expect(prisma.dependencia.count()).rejects.toThrow(/permission denied/i);
  });

  it('rolls back everything when the function throws', async () => {
    const name = 'Dependencia que no debe quedar';
    await expect(
      database.run({ rol: 'rol_administrador', usuarioId: 1 }, async (tx) => {
        await tx.dependencia.create({ data: { nombre: name } });
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    const total = await database.run({ rol: 'rol_administrador', usuarioId: 1 }, (tx) =>
      tx.dependencia.count({ where: { nombre: name } }),
    );
    expect(total).toBe(0);
  });

  it('validates before opening the transaction', async () => {
    let called = false;
    await expect(
      database.run({ rol: 'rol_dba', usuarioId: -1 }, async () => {
        called = true;
      }),
    ).rejects.toThrow('usuarioId');
    await expect(
      database.run({ rol: 'postgres' as never, usuarioId: 1 }, async () => {
        called = true;
      }),
    ).rejects.toThrow('Unknown database role');
    expect(called).toBe(false);
  });

  it('passes the values as data: a quote or a semicolon in the note is just text', async () => {
    const nota = `'; DROP TABLE usuario; --`;
    const [row] = await inRollback(
      { rol: 'rol_dba', usuarioId: 1, nota },
      (tx) => tx.$queryRaw<{ nota: string }[]>`SELECT current_setting('app.nota') AS nota`,
    );
    expect(row.nota).toBe(nota);
  });
});
