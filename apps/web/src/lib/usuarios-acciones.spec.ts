// What a person does with a user from the list (HU-03): the dialogs that open and what is sent to the API.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '#lib/api/client.ts';
import DialogHost from '#lib/components/feedback/DialogHost.svelte';
import { dialogs } from '#lib/feedback/dialogs.svelte.ts';
import { toast } from '#lib/feedback/toast.svelte.ts';
import { cambiarEstado, restablecerContrasena } from '#lib/usuarios.ts';
import { activar, desactivar, restablecer } from './usuarios-acciones.ts';

vi.mock('#lib/usuarios.ts', () => ({
  cambiarEstado: vi.fn(async () => ({})),
  restablecerContrasena: vi.fn(async () => undefined),
}));

const dba = { id: 4, nombreCompleto: 'Carlos Méndez', rol: 'trabajador' as const };
const admin = { id: 5, nombreCompleto: 'Rosa Vega', rol: 'administrador' as const };
const needsPassword = () =>
  new ApiError(400, 'invalid_request', 'Escribe la contraseña de ese administrador.', {
    fields: { contrasenaAdministrador: 'Escribe la contraseña de ese administrador.' },
  });

beforeEach(() => {
  vi.mocked(cambiarEstado)
    .mockReset()
    .mockResolvedValue({} as never);
  vi.mocked(restablecerContrasena).mockReset().mockResolvedValue(undefined);
  render(DialogHost);
});
afterEach(() => {
  while (dialogs.current) dialogs.settle();
  toast.clear();
});

const dialog = (name: RegExp) => screen.findByRole('dialog', { name });
const press = async (name: string) => fireEvent.click(await screen.findByRole('button', { name }));

describe('desactivar', () => {
  it('asks for confirmation, deactivates and says so', async () => {
    const done = desactivar(dba);
    await dialog(/¿Desactivar a Carlos Méndez\?/);
    expect(screen.getByText(/se conservan su historial y sus solicitudes/)).toBeTruthy();
    await press('Desactivar');
    await expect(done).resolves.toBe(true);
    expect(cambiarEstado).toHaveBeenCalledWith(4, false);
    expect(toast.items.map((t) => t.message)).toContain('Usuario desactivado');
  });

  it('"Cancelar" does nothing', async () => {
    const done = desactivar(dba);
    await dialog(/¿Desactivar a/);
    await press('Cancelar');
    await expect(done).resolves.toBe(false);
    expect(cambiarEstado).not.toHaveBeenCalled();
  });

  it('lists the requests that stand in the way and does not deactivate', async () => {
    vi.mocked(cambiarEstado).mockRejectedValue(
      new ApiError(
        409,
        'dependientes_vigentes',
        'Tiene 2 solicitudes vigentes asignadas. Reasígnalas primero.',
        {
          items: [
            { label: 'SOL-2026-0001 · Portal', detail: 'Asignado' },
            { label: 'SOL-2026-0002 · Padrón', detail: 'En curso' },
          ],
        },
      ),
    );
    const done = desactivar(dba);
    await dialog(/¿Desactivar a/);
    await press('Desactivar');
    const blocked = await dialog(/¿Desactivar a Carlos Méndez\?/);
    expect(within(blocked).getByText(/Tiene 2 solicitudes vigentes asignadas/)).toBeTruthy();
    expect(within(blocked).getByText('SOL-2026-0001 · Portal')).toBeTruthy();
    expect(within(blocked).getByText('En curso')).toBeTruthy();
    await press('Entendido');
    await expect(done).resolves.toBe(false);
    expect(toast.items).toHaveLength(0);
  });

  it('another administrator: the password is asked for, and it is sent with the request', async () => {
    vi.mocked(cambiarEstado).mockRejectedValueOnce(needsPassword());
    const done = desactivar(admin);
    const box = await screen.findByLabelText(/Contraseña de Rosa Vega/);
    await fireEvent.input(box, { target: { value: 'Clave-de-Rosa-1' } });
    await press('Desactivar');
    await expect(done).resolves.toBe(true);
    expect(cambiarEstado).toHaveBeenLastCalledWith(5, false, 'Clave-de-Rosa-1');
    expect(toast.items.map((t) => t.message)).toContain('Usuario desactivado');
  });

  it('another administrator with requests: it says so before asking for the password', async () => {
    vi.mocked(cambiarEstado).mockRejectedValue(
      new ApiError(
        409,
        'dependientes_vigentes',
        'Tiene 1 solicitud vigente asignada. Reasígnala primero.',
        {
          items: [{ label: 'SOL-2026-0003 · Sitio', detail: 'Pendiente' }],
        },
      ),
    );
    const done = desactivar(admin);
    const blocked = await dialog(/¿Desactivar a Rosa Vega\?/);
    expect(within(blocked).getByText('SOL-2026-0003 · Sitio')).toBeTruthy();
    expect(screen.queryByLabelText(/Contraseña de Rosa Vega/)).toBeNull();
    await press('Entendido');
    await expect(done).resolves.toBe(false);
  });

  it('a wrong password of the administrator stays under the field and the dialog stays open', async () => {
    vi.mocked(cambiarEstado)
      .mockRejectedValueOnce(needsPassword())
      .mockRejectedValueOnce(
        new ApiError(400, 'invalid_request', 'La contraseña de ese administrador no es correcta.', {
          fields: { contrasenaAdministrador: 'La contraseña de ese administrador no es correcta.' },
        }),
      );
    const done = desactivar(admin);
    await fireEvent.input(await screen.findByLabelText(/Contraseña de Rosa Vega/), {
      target: { value: 'Equivocada-123' },
    });
    await press('Desactivar');
    await screen.findByText('La contraseña de ese administrador no es correcta.');
    await waitFor(() => expect(screen.getByRole('dialog')).toBeTruthy());
    await press('Cancelar');
    await expect(done).resolves.toBe(false);
  });

  it('an unexpected failure is a red notice', async () => {
    vi.mocked(cambiarEstado).mockRejectedValue(
      new ApiError(503, 'unavailable', 'El servicio no está disponible.'),
    );
    const done = desactivar(dba);
    await dialog(/¿Desactivar a/);
    await press('Desactivar');
    await expect(done).resolves.toBe(false);
    expect(toast.items[0]).toMatchObject({
      tone: 'error',
      message: 'El servicio no está disponible.',
    });
  });
});

describe('activar', () => {
  it('asks for confirmation and activates', async () => {
    const done = activar(dba);
    await dialog(/¿Activar a Carlos Méndez\?/);
    await press('Activar');
    await expect(done).resolves.toBe(true);
    expect(cambiarEstado).toHaveBeenCalledWith(4, true);
    expect(toast.items.map((t) => t.message)).toContain('Usuario activado');
  });
});

describe('restablecer', () => {
  it('defines the temporary password and says so', async () => {
    const done = restablecer(dba);
    await dialog(/¿Restablecer la contraseña de Carlos Méndez\?/);
    await fireEvent.input(await screen.findByLabelText(/Contraseña temporal/), {
      target: { value: 'Temporal-123456' },
    });
    await press('Restablecer');
    await expect(done).resolves.toBe(true);
    expect(restablecerContrasena).toHaveBeenCalledWith(4, 'Temporal-123456');
    expect(toast.items.map((t) => t.message)).toContain('Contraseña restablecida');
  });
});
