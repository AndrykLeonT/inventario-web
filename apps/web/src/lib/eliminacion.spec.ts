// Delete and restore in the browser (HU-15): the calls to the API and what each dialog says, asks and refuses.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ImpactoEliminacion } from '@inventario/shared';
import { api, ApiError } from '#lib/api/client.ts';
import { dialogs } from '#lib/feedback/dialogs.svelte.ts';
import { toast } from '#lib/feedback/toast.svelte.ts';
import { enFrase, flujoEliminar, flujoRestaurar } from './eliminacion.ts';

const nada: ImpactoEliminacion = {
  eliminado: false,
  dependientes: [],
  usadoPor: [],
  padresEliminados: [],
  ip: null,
};
const impacto = (extra: Partial<ImpactoEliminacion> = {}) =>
  vi.spyOn(api, 'get').mockResolvedValue({ ...nada, ...extra });

/** The dialog that the flow opens, once it is there. */
const abierto = async () => {
  await vi.waitFor(() => expect(dialogs.current).toBeDefined());
  return dialogs.current!;
};
const avisos = () => toast.items.map((t) => t.message);

beforeEach(() => {
  vi.spyOn(api, 'delete').mockResolvedValue({ id: 1 });
  vi.spyOn(api, 'post').mockResolvedValue({ id: 1 });
});
afterEach(() => {
  while (dialogs.current) dialogs.settle();
  toast.clear();
  vi.restoreAllMocks();
});

it('names the kinds inside a sentence', () => {
  expect(enFrase('servidor_virtual')).toBe('servidor virtual');
  expect(enFrase('ip')).toBe('IP');
});

describe('flujoEliminar', () => {
  it('with dependents it lists them with their links and deletes nothing', async () => {
    impacto({ dependientes: [{ entidad: 'aplicacion', id: 4, nombre: 'Portal' }] });
    const flujo = flujoEliminar('servidor_virtual', 8, 'vm-db-01');
    const dialogo = await abierto();
    expect(dialogo.kind).toBe('blocked');
    expect(dialogo.options).toMatchObject({
      title: 'No se puede eliminar servidor virtual «vm-db-01»',
      items: [{ label: 'Portal', detail: 'Aplicación', href: '/inventario/aplicaciones/4' }],
    });
    dialogs.settle();
    await expect(flujo).resolves.toBe(false);
    expect(api.delete).not.toHaveBeenCalled();
  });

  it('asks, warns who uses it and which address is freed, and deletes', async () => {
    impacto({ usadoPor: [{ entidad: 'api', id: 2, nombre: 'API · Becas' }], ip: '10.0.0.9' });
    const flujo = flujoEliminar('servidor_virtual', 8, 'vm-db-01');
    const dialogo = await abierto();
    expect(dialogo.kind).toBe('confirm');
    expect(dialogo.options).toMatchObject({ tone: 'danger', confirmLabel: 'Eliminar' });
    const texto = (dialogo.options as { description: string }).description;
    expect(texto).toContain('Lo usan: API · Becas.');
    expect(texto).toContain('Se libera su IP 10.0.0.9');
    dialogs.settle({ confirmed: true });
    await expect(flujo).resolves.toBe(true);
    expect(api.delete).toHaveBeenCalledWith('/inventario/servidor_virtual/8');
    expect(avisos()).toContain('Registro eliminado: vm-db-01');
  });

  it('«Cancelar» deletes nothing', async () => {
    impacto();
    const flujo = flujoEliminar('red', 1, 'Red 1');
    await abierto();
    dialogs.settle({ confirmed: false });
    await expect(flujo).resolves.toBe(false);
    expect(api.delete).not.toHaveBeenCalled();
  });

  it('if somebody else deleted it first, it says so and the screen reads it again', async () => {
    impacto({ eliminado: true });
    await expect(flujoEliminar('red', 1, 'Red 1')).resolves.toBe(true);
    expect(avisos()).toContain('El registro ya está eliminado.');
  });

  it('the error of the API is shown', async () => {
    impacto();
    vi.mocked(api.delete).mockRejectedValue(
      new ApiError(
        409,
        'dependientes_vigentes',
        'No se puede eliminar la red: tiene VLAN vigentes',
      ),
    );
    const flujo = flujoEliminar('red', 1, 'Red 1');
    await abierto();
    dialogs.settle({ confirmed: true });
    await expect(flujo).resolves.toBe(true);
    expect(avisos()).toContain('No se puede eliminar la red: tiene VLAN vigentes');
  });
});

describe('flujoRestaurar', () => {
  it('with a deleted parent it says which one to restore first', async () => {
    impacto({
      eliminado: true,
      padresEliminados: [{ entidad: 'proyecto', id: 5, nombre: 'Becas' }],
    });
    const flujo = flujoRestaurar('aplicacion', 4, 'Portal');
    const dialogo = await abierto();
    expect(dialogo.options).toMatchObject({
      items: [{ label: 'Becas', detail: 'Proyecto', href: '/inventario/proyectos/5' }],
    });
    dialogs.settle();
    await expect(flujo).resolves.toBe(false);
    expect(api.post).not.toHaveBeenCalled();
  });

  it('asks for the reason and restores with it', async () => {
    impacto({ eliminado: true });
    const flujo = flujoRestaurar('host_fisico', 3, 'host-1');
    const dialogo = await abierto();
    expect(dialogo.options).toMatchObject({ reason: 'required' });
    expect((dialogo.options as { description: string }).description).toContain('La IP');
    dialogs.settle({ confirmed: true, reason: 'Error' });
    await expect(flujo).resolves.toBe(true);
    expect(api.post).toHaveBeenCalledWith('/inventario/host_fisico/3/restaurar', {
      motivo: 'Error',
    });
    expect(avisos()).toContain('Registro restaurado: host-1');
  });

  it('a unique value that another record took blocks it with its message', async () => {
    impacto({ eliminado: true });
    vi.mocked(api.post).mockRejectedValue(
      new ApiError(409, 'valor_unico_vigente', 'No se puede restaurar: ya existe esa IP.'),
    );
    const flujo = flujoRestaurar('ip', 3, '10.0.0.9');
    await abierto();
    dialogs.settle({ confirmed: true, reason: 'Error' });
    await vi.waitFor(() => expect(dialogs.current?.kind).toBe('blocked'));
    expect(dialogs.current!.options).toMatchObject({
      description: 'No se puede restaurar: ya existe esa IP.',
    });
    dialogs.settle();
    await expect(flujo).resolves.toBe(true);
  });
});
