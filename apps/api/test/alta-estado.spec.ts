// The state and the notes of the alta, the same in the nine types (HU-44.1): «activo: false» creates the record
// inactive, the notes are saved as they were written (or left empty), and the programador cannot create any of them.
// Real database and real roles; every test ends in ROLLBACK.
import { afterAll, describe, expect, it } from 'vitest';
import type { SessionUser } from '../src/auth/session.service.js';
import { AltaService } from '../src/inventario/alta/alta.service.js';
import { apoyos, TIPOS } from './utils/alta-tipos.ts';
import {
  closeDatabase,
  databaseError,
  inRollback,
  transactionOver,
  type Tx,
} from './utils/transaction.ts';

afterAll(closeDatabase);

const ADMIN = { rol: 'rol_administrador', usuarioId: 1 } as const;
const actor = (rol: SessionUser['rol']): SessionUser => ({ usuarioId: 1, rol }) as SessionUser;
const DBA = actor('trabajador');

const conServicio = <T>(fn: (service: AltaService, tx: Tx) => Promise<T>) =>
  inRollback(ADMIN, async (tx) => fn(new AltaService(transactionOver(tx)), tx));

describe.each(TIPOS)('the alta of $nombre', (tipo) => {
  it('«activo: false» creates it inactive, and the notes are kept as they were written', async () => {
    await conServicio(async (service, tx) => {
      const a = await apoyos(service, tx);
      const { id } = await service.crear(
        DBA,
        tipo.alta(a, { activo: false, notas: 'Se usa a veces.' }),
      );
      expect(await tipo.leer(tx, id)).toEqual({ estado: 'inactivo', notas: 'Se usa a veces.' });
    });
  });

  it('«activo: true» creates it active, and without notes they are left empty', async () => {
    await conServicio(async (service, tx) => {
      const a = await apoyos(service, tx);
      const { id } = await service.crear(DBA, tipo.alta(a, { activo: true }));
      expect(await tipo.leer(tx, id)).toEqual({ estado: 'activo', notas: null });
    });
  });

  it('the programador is refused by the database itself', async () => {
    await conServicio(async (service, tx) => {
      const a = await apoyos(service, tx);
      const error = await service.crear(actor('programador'), tipo.alta(a, { activo: true })).then(
        () => undefined,
        (e: unknown) => e,
      );
      expect(error).toBeDefined();
      expect(databaseError(error).message).toMatch(/permission denied|no tienes|rol/i);
    });
  });
});
