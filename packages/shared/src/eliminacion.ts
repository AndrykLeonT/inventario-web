// Logical deletion and restore of a record of the inventory (HU-15): what the API says before doing it, so that the
// screen can tell the person what is in the way and what will change.
import type { EntidadListado } from './listados.js';

export interface RegistroImpacto {
  entidad: EntidadListado;
  id: number;
  nombre: string;
}

export interface ImpactoEliminacion {
  /** Whether the record is deleted now: it says if what applies is deleting or restoring. */
  eliminado: boolean;
  /** Current records that depend on it: with any, it cannot be deleted (D-76). */
  dependientes: RegistroImpacto[];
  /** Current services that consume or query it: it can be deleted, and they stop showing the relation. */
  usadoPor: RegistroImpacto[];
  /** Deleted records it belongs to: they have to be restored first. */
  padresEliminados: RegistroImpacto[];
  /** The address that a host or a virtual server has: deleting it frees it, and restoring does not bring it back. */
  ip: string | null;
}
