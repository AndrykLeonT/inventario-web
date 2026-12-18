// The form of a user (HU-03): new and edited.
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '#lib/api/client.ts';
import type { UsuarioFila } from '#lib/usuarios.ts';
import UsuarioForm from './UsuarioForm.svelte';

const type = (label: string | RegExp, value: string) =>
  fireEvent.input(screen.getByLabelText(label), { target: { value } });
const pick = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const field = (label: string | RegExp) => screen.getByLabelText(label) as HTMLInputElement;

const dba: UsuarioFila = {
  id: 4,
  nombreCompleto: 'Luis Mendoza',
  usuario: 'lmendoza',
  rol: 'trabajador',
  activo: true,
};
const admin: UsuarioFila = { ...dba, id: 5, nombreCompleto: 'Rosa Vega', rol: 'administrador' };

describe('new user', () => {
  async function fill() {
    await type(/Nombre completo/, 'Ana Torres');
    await type(/^Usuario/, 'atorres');
    await pick(/^Rol/, 'programador');
    await type(/Contraseña inicial/, 'Clave-inicial-1');
  }

  it('sends what was typed, with the name without the spaces around it', async () => {
    const onSubmit = vi.fn(async () => {});
    render(UsuarioForm, { modo: 'nuevo', onSubmit, onCancel: vi.fn() });
    await type(/Nombre completo/, '  Ana Torres  ');
    await type(/^Usuario/, 'atorres');
    await pick(/^Rol/, 'programador');
    await type(/Contraseña inicial/, 'Clave-inicial-1');
    await click('Crear usuario');
    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({
        nombreCompleto: 'Ana Torres',
        usuario: 'atorres',
        rol: 'programador',
        contrasena: 'Clave-inicial-1',
        contrasenaAdministrador: '',
      }),
    );
  });

  it('explains what each role can do', async () => {
    render(UsuarioForm, { modo: 'nuevo', onSubmit: vi.fn(), onCancel: vi.fn() });
    expect(screen.getByText('Elige lo que podrá hacer la persona.')).toBeTruthy();
    await pick(/^Rol/, 'programador');
    expect(screen.getByText(/Crea solicitudes y ve y edita solo las suyas/)).toBeTruthy();
    await pick(/^Rol/, 'administrador');
    expect(screen.getByText(/gestionar usuarios/)).toBeTruthy();
  });

  it('marks the requirements of the password while typing', async () => {
    render(UsuarioForm, { modo: 'nuevo', onSubmit: vi.fn(), onCancel: vi.fn() });
    const items = () => screen.getAllByRole('listitem').map((li) => li.getAttribute('data-cumple'));
    expect(items()).toEqual(['false', 'false', 'false']);
    await type(/Contraseña inicial/, 'abcdefghij1');
    expect(items()).toEqual(['true', 'true', 'true']);
  });

  it('does not ask the server when something is missing, and says so under each field', async () => {
    const onSubmit = vi.fn(async () => {});
    render(UsuarioForm, { modo: 'nuevo', onSubmit, onCancel: vi.fn() });
    await click('Crear usuario');
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByText('Escribe el nombre completo.')).toBeTruthy();
    expect(screen.getByText('Escribe tu nombre de usuario.')).toBeTruthy();
    expect(screen.getByText('Elige un rol.')).toBeTruthy();
    expect(screen.getByText('Define la contraseña inicial.')).toBeTruthy();
  });

  it('shows the message that the API gives for a field, such as a user name that exists', async () => {
    const onSubmit = vi.fn(async () => {
      throw new ApiError(409, 'valor_unico_vigente', 'Ese nombre de usuario ya está en uso.', {
        fields: { usuario: 'Ese nombre de usuario ya está en uso.' },
      });
    });
    render(UsuarioForm, { modo: 'nuevo', onSubmit, onCancel: vi.fn() });
    await fill();
    await click('Crear usuario');
    await screen.findByText('Ese nombre de usuario ya está en uso.');
    // what was typed stays
    expect(field(/^Usuario/).value).toBe('atorres');
    expect(
      (screen.getByRole('button', { name: 'Crear usuario' }) as HTMLButtonElement).disabled,
    ).toBe(false);
  });

  it('shows an error that is not about a field in a notice of the form', async () => {
    const onSubmit = vi.fn(async () => {
      throw new ApiError(
        503,
        'unavailable',
        'El servicio no está disponible. Inténtalo en un momento.',
      );
    });
    render(UsuarioForm, { modo: 'nuevo', onSubmit, onCancel: vi.fn() });
    await fill();
    await click('Crear usuario');
    expect(await screen.findByText(/El servicio no está disponible/)).toBeTruthy();
  });

  it('"Cancelar" leaves without saving', async () => {
    const onCancel = vi.fn();
    const onSubmit = vi.fn();
    render(UsuarioForm, { modo: 'nuevo', onSubmit, onCancel });
    await click('Cancelar');
    expect(onCancel).toHaveBeenCalledOnce();
    expect(onSubmit).not.toHaveBeenCalled();
  });
});

describe('edited user', () => {
  it('shows the data, with the name of user that cannot be changed and without a password', () => {
    render(UsuarioForm, { modo: 'editar', usuario: dba, onSubmit: vi.fn(), onCancel: vi.fn() });
    expect(field(/Nombre completo/).value).toBe('Luis Mendoza');
    expect(field(/^Usuario/).value).toBe('lmendoza');
    expect(field(/^Usuario/).disabled).toBe(true);
    expect(screen.getByText('Cada persona lo cambia desde Mi cuenta.')).toBeTruthy();
    expect(screen.queryByLabelText(/Contraseña inicial/)).toBeNull();
    expect((screen.getByLabelText(/^Rol/) as HTMLSelectElement).value).toBe('trabajador');
  });

  it('saves only when something changed', async () => {
    const onSubmit = vi.fn(async () => {});
    render(UsuarioForm, { modo: 'editar', usuario: dba, onSubmit, onCancel: vi.fn() });
    const save = screen.getByRole('button', { name: 'Guardar cambios' }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    await type(/Nombre completo/, 'Luis M. Mendoza');
    expect(save.disabled).toBe(false);
    await fireEvent.click(save);
    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ nombreCompleto: 'Luis M. Mendoza', rol: 'trabajador' }),
      ),
    );
  });

  it('does not let the person change their own role', () => {
    render(UsuarioForm, {
      modo: 'editar',
      usuario: admin,
      esPropio: true,
      onSubmit: vi.fn(),
      onCancel: vi.fn(),
    });
    expect((screen.getByLabelText(/^Rol/) as HTMLSelectElement).disabled).toBe(true);
    expect(screen.getByText('No puedes cambiar tu propio rol.')).toBeTruthy();
  });

  it('asks for the password of another administrator to take the role from them', async () => {
    const onSubmit = vi.fn(async () => {});
    render(UsuarioForm, { modo: 'editar', usuario: admin, onSubmit, onCancel: vi.fn() });
    expect(screen.queryByLabelText(/Contraseña de Rosa Vega/)).toBeNull();

    await pick(/^Rol/, 'trabajador');
    const password = screen.getByLabelText(/Contraseña de Rosa Vega/);
    await click('Guardar cambios');
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByText('Escribe la contraseña de ese administrador.')).toBeTruthy();

    await fireEvent.input(password, { target: { value: 'Clave-de-Rosa-1' } });
    await click('Guardar cambios');
    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ rol: 'trabajador', contrasenaAdministrador: 'Clave-de-Rosa-1' }),
      ),
    );
  });

  it('empties the password of the administrator when the API refuses it', async () => {
    const onSubmit = vi.fn(async () => {
      throw new ApiError(
        400,
        'invalid_request',
        'La contraseña de ese administrador no es correcta.',
        {
          fields: { contrasenaAdministrador: 'La contraseña de ese administrador no es correcta.' },
        },
      );
    });
    render(UsuarioForm, { modo: 'editar', usuario: admin, onSubmit, onCancel: vi.fn() });
    await pick(/^Rol/, 'trabajador');
    await type(/Contraseña de Rosa Vega/, 'Equivocada-123');
    await click('Guardar cambios');
    await screen.findByText('La contraseña de ese administrador no es correcta.');
    expect(field(/Contraseña de Rosa Vega/).value).toBe('');
  });

  it('does not ask for it to change the role of someone who is not an administrator', async () => {
    render(UsuarioForm, { modo: 'editar', usuario: dba, onSubmit: vi.fn(), onCancel: vi.fn() });
    await pick(/^Rol/, 'programador');
    expect(screen.queryByLabelText(/Contraseña de/)).toBeNull();
  });
});
