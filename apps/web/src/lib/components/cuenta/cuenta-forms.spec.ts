// The forms of Mi cuenta (HU-04): password and name of user.
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '#lib/api/client.ts';
import CambiarContrasenaForm from './CambiarContrasenaForm.svelte';
import NombreUsuarioForm from './NombreUsuarioForm.svelte';

const type = (label: string, value: string) =>
  fireEvent.input(screen.getByLabelText(label), { target: { value } });
const save = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

describe('CambiarContrasenaForm', () => {
  async function fill(actual: string, nueva: string, repetir: string) {
    await type('Contraseña actual', actual);
    await type('Nueva contraseña', nueva);
    await type('Repetir nueva contraseña', repetir);
  }

  it('marks each requirement while the person types', async () => {
    render(CambiarContrasenaForm, { onSubmit: vi.fn(async () => {}) });
    const state = () => screen.getAllByRole('listitem').map((li) => `${li.textContent?.trim()}`);
    expect(state().every((text) => text.includes('(pendiente)'))).toBe(true);

    await type('Nueva contraseña', 'abcdefghijk');
    const [longitud, letra, numero] = screen.getAllByRole('listitem');
    expect(longitud!.getAttribute('data-cumple')).toBe('true');
    expect(letra!.getAttribute('data-cumple')).toBe('true');
    expect(numero!.getAttribute('data-cumple')).toBe('false');

    await type('Nueva contraseña', 'abcdefghij1');
    expect(numero!.getAttribute('data-cumple')).toBe('true');
  });

  it('sends the current and the new password, and clears the fields when it is saved', async () => {
    const onSubmit = vi.fn(async () => {});
    render(CambiarContrasenaForm, { onSubmit });
    await fill('Clave-actual-1', 'Clave-nueva-123', 'Clave-nueva-123');
    await save('Guardar contraseña');
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith('Clave-actual-1', 'Clave-nueva-123'));
    await waitFor(() =>
      expect((screen.getByLabelText('Contraseña actual') as HTMLInputElement).value).toBe(''),
    );
    expect((screen.getByLabelText('Nueva contraseña') as HTMLInputElement).value).toBe('');
  });

  it('does not ask the server when the two new passwords differ, and says so under the field', async () => {
    const onSubmit = vi.fn(async () => {});
    render(CambiarContrasenaForm, { onSubmit });
    await fill('Clave-actual-1', 'Clave-nueva-123', 'Clave-nueva-124');
    await save('Guardar contraseña');
    expect(await screen.findByText('Las contraseñas nuevas no coinciden.')).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('does not ask the server when the new one does not meet the requirements', async () => {
    const onSubmit = vi.fn(async () => {});
    render(CambiarContrasenaForm, { onSubmit });
    await fill('Clave-actual-1', 'corta1', 'corta1');
    await save('Guardar contraseña');
    expect(await screen.findByText(/al menos 10 caracteres\./)).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('asks for the current password when it is empty', async () => {
    const onSubmit = vi.fn(async () => {});
    render(CambiarContrasenaForm, { onSubmit });
    await fill('', 'Clave-nueva-123', 'Clave-nueva-123');
    await save('Guardar contraseña');
    expect(await screen.findByText('Escribe tu contraseña actual.')).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('shows the message of the API under the field it names, and empties a wrong current password', async () => {
    const onSubmit = vi.fn(async () => {
      throw new ApiError(400, 'invalid_request', 'La contraseña actual no es correcta.', {
        fields: { actual: 'La contraseña actual no es correcta.' },
      });
    });
    render(CambiarContrasenaForm, { onSubmit });
    await fill('Mala-clave-123', 'Clave-nueva-123', 'Clave-nueva-123');
    await save('Guardar contraseña');
    expect(await screen.findByText('La contraseña actual no es correcta.')).toBeTruthy();
    expect(screen.getByLabelText('Contraseña actual').getAttribute('aria-invalid')).toBe('true');
    expect((screen.getByLabelText('Contraseña actual') as HTMLInputElement).value).toBe('');
    expect((screen.getByLabelText('Nueva contraseña') as HTMLInputElement).value).toBe(
      'Clave-nueva-123',
    );
  });

  it('shows an error without a field (the account is locked) in a notice', async () => {
    const onSubmit = vi.fn(async () => {
      throw new ApiError(
        403,
        'forbidden',
        'Tu cuenta está bloqueada temporalmente por intentos fallidos.',
      );
    });
    render(CambiarContrasenaForm, { onSubmit });
    await fill('Clave-actual-1', 'Clave-nueva-123', 'Clave-nueva-123');
    await save('Guardar contraseña');
    expect((await screen.findByRole('alert')).textContent).toContain('bloqueada temporalmente');
  });
});

describe('NombreUsuarioForm', () => {
  it('shows the current name, and saving is possible only when it changed', async () => {
    render(NombreUsuarioForm, { usuario: 'lmendoza', onSubmit: vi.fn(async () => {}) });
    const input = screen.getByLabelText('Nombre de usuario') as HTMLInputElement;
    const button = screen.getByRole('button', { name: 'Guardar usuario' }) as HTMLButtonElement;
    expect(input.value).toBe('lmendoza');
    expect(button.disabled).toBe(true);
    await type('Nombre de usuario', 'luis.mendoza');
    expect(button.disabled).toBe(false);
  });

  it('sends the new name without the spaces around it', async () => {
    const onSubmit = vi.fn(async () => {});
    render(NombreUsuarioForm, { usuario: 'lmendoza', onSubmit });
    await type('Nombre de usuario', '  luis.mendoza ');
    await save('Guardar usuario');
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith('luis.mendoza'));
  });

  it('does not ask the server for a name with a wrong format', async () => {
    const onSubmit = vi.fn(async () => {});
    render(NombreUsuarioForm, { usuario: 'lmendoza', onSubmit });
    await type('Nombre de usuario', 'con espacio');
    await save('Guardar usuario');
    expect(await screen.findByText(/Solo puede tener/)).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('shows that the name is already taken, as the API says it', async () => {
    const onSubmit = vi.fn(async () => {
      throw new ApiError(409, 'valor_unico_vigente', 'Ese nombre de usuario ya está en uso.', {
        fields: { usuario: 'Ese nombre de usuario ya está en uso.' },
      });
    });
    render(NombreUsuarioForm, { usuario: 'lmendoza', onSubmit });
    await type('Nombre de usuario', 'otra.persona');
    await save('Guardar usuario');
    expect(await screen.findByText('Ese nombre de usuario ya está en uso.')).toBeTruthy();
  });

  it('with a temporary password the name cannot be changed yet', () => {
    render(NombreUsuarioForm, { usuario: 'lmendoza', deshabilitado: true, onSubmit: vi.fn() });
    expect((screen.getByLabelText('Nombre de usuario') as HTMLInputElement).disabled).toBe(true);
    expect(
      (screen.getByRole('button', { name: 'Guardar usuario' }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(screen.getByText('Primero cambia tu contraseña.')).toBeTruthy();
  });
});
