// Form of the sign in (HU-01).
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '#lib/api/client.ts';
import LoginForm from './LoginForm.svelte';

const GENERIC = 'Usuario o contraseña incorrectos, o cuenta bloqueada temporalmente.';

async function fill(usuario: string, contrasena: string) {
  await fireEvent.input(screen.getByLabelText('Usuario'), { target: { value: usuario } });
  await fireEvent.input(screen.getByLabelText('Contraseña'), { target: { value: contrasena } });
}

describe('LoginForm', () => {
  it('sends the user (without the spaces around it) and the password as typed', async () => {
    const onSubmit = vi.fn(async () => {});
    render(LoginForm, { onSubmit });
    await fill('  lmendoza ', ' secreta ');
    await fireEvent.click(screen.getByRole('button', { name: 'Iniciar sesión' }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith('lmendoza', ' secreta '));
  });

  it('with an empty field it does not ask the server and says so', async () => {
    const onSubmit = vi.fn(async () => {});
    render(LoginForm, { onSubmit });
    await fill('lmendoza', '');
    await fireEvent.click(screen.getByRole('button', { name: 'Iniciar sesión' }));
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Escribe tu usuario y tu contraseña.',
    );
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('shows the generic message of the API as it is, marks both fields and empties the password', async () => {
    const onSubmit = vi.fn(async () => {
      throw new ApiError(401, 'unauthorized', GENERIC);
    });
    render(LoginForm, { onSubmit });
    await fill('lmendoza', 'mala');
    await fireEvent.click(screen.getByRole('button', { name: 'Iniciar sesión' }));
    expect((await screen.findByRole('alert')).textContent).toContain(GENERIC);
    expect(screen.getByLabelText('Usuario').getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByLabelText('Contraseña').getAttribute('aria-invalid')).toBe('true');
    expect((screen.getByLabelText('Contraseña') as HTMLInputElement).value).toBe('');
    expect((screen.getByLabelText('Usuario') as HTMLInputElement).value).toBe('lmendoza');
  });

  it('shows a network failure and lets the person try again', async () => {
    const onSubmit = vi
      .fn()
      .mockRejectedValueOnce(
        new ApiError(0, 'network_error', 'No se pudo conectar con el servidor.'),
      )
      .mockResolvedValueOnce(undefined);
    render(LoginForm, { onSubmit });
    await fill('lmendoza', 'secreta');
    await fireEvent.click(screen.getByRole('button', { name: 'Iniciar sesión' }));
    expect((await screen.findByRole('alert')).textContent).toContain('No se pudo conectar');
    await fill('lmendoza', 'secreta');
    await fireEvent.click(screen.getByRole('button', { name: 'Iniciar sesión' }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });

  it('while it is sending the button is disabled, so one click does not send twice', async () => {
    let finish: () => void = () => {};
    const onSubmit = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    render(LoginForm, { onSubmit });
    await fill('lmendoza', 'secreta');
    const button = screen.getByRole('button', { name: 'Iniciar sesión' }) as HTMLButtonElement;
    await fireEvent.click(button);
    await waitFor(() => expect(button.disabled).toBe(true));
    finish();
    await waitFor(() => expect(button.disabled).toBe(false));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('the eye shows and hides the password', async () => {
    render(LoginForm, { onSubmit: vi.fn(async () => {}) });
    const password = screen.getByLabelText('Contraseña') as HTMLInputElement;
    expect(password.type).toBe('password');
    await fireEvent.click(screen.getByRole('button', { name: 'Mostrar u ocultar contraseña' }));
    expect(password.type).toBe('text');
    await fireEvent.click(screen.getByRole('button', { name: 'Mostrar u ocultar contraseña' }));
    expect(password.type).toBe('password');
  });
});
