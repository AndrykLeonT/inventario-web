// Notices and dialogs (HT-25): what the screens call and what the person sees.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import DialogHost from '../components/feedback/DialogHost.svelte';
import Toaster from '../components/feedback/Toaster.svelte';
import Alert from '../components/ui/Alert.svelte';
import { createRawSnippet } from 'svelte';
import { ApiError } from '#lib/api/client.ts';
import { dialogs } from './dialogs.svelte.ts';
import { DEFAULT_DURATION, toast } from './toast.svelte.ts';

describe('toast', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    toast.clear();
    vi.useRealTimers();
  });

  it('shows "Cambios guardados" and removes it after 4 seconds', async () => {
    render(Toaster);
    toast.success('Cambios guardados');
    expect(await screen.findByRole('status')).toHaveProperty(
      'textContent',
      expect.stringContaining('Cambios guardados'),
    );

    vi.advanceTimersByTime(DEFAULT_DURATION.success - 1);
    expect(toast.items).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(toast.items).toHaveLength(0);
  });

  it('the red notice lasts longer and can carry a second line', () => {
    toast.error('No se pudo guardar.', { detail: 'Código: abc-123' });
    expect(toast.items[0]).toMatchObject({ tone: 'error', detail: 'Código: abc-123' });
    vi.advanceTimersByTime(DEFAULT_DURATION.success);
    expect(toast.items).toHaveLength(1);
    vi.advanceTimersByTime(DEFAULT_DURATION.error - DEFAULT_DURATION.success);
    expect(toast.items).toHaveLength(0);
  });

  it('with duration 0 it stays until the person closes it', async () => {
    render(Toaster);
    toast.error('Sin conexión', { durationMs: 0 });
    vi.advanceTimersByTime(60_000);
    const notice = await screen.findByRole('status');
    await fireEvent.click(within(notice).getByRole('button', { name: 'Cerrar aviso' }));
    expect(toast.items).toHaveLength(0);
  });

  it('closing one does not cancel the timer of the others', () => {
    const first = toast.success('Uno');
    toast.success('Dos');
    toast.dismiss(first);
    expect(toast.items.map((t) => t.message)).toEqual(['Dos']);
    vi.advanceTimersByTime(DEFAULT_DURATION.success);
    expect(toast.items).toHaveLength(0);
  });

  it('the region is announced politely, before any notice exists', () => {
    render(Toaster);
    const region = screen.getByRole('region', { name: 'Avisos' });
    expect(region.getAttribute('aria-live')).toBe('polite');
  });
});

describe('confirmation dialog', () => {
  afterEach(() => {
    while (dialogs.current) dialogs.settle();
  });

  it('"Aceptar" answers yes', async () => {
    render(DialogHost);
    const answer = dialogs.confirm({
      title: '¿Guardar los cambios?',
      description: 'Se aplican de inmediato.',
    });
    const dialog = await screen.findByRole('dialog', { name: '¿Guardar los cambios?' });
    expect(within(dialog).getByText('Se aplican de inmediato.')).toBeTruthy();

    await fireEvent.click(within(dialog).getByRole('button', { name: 'Aceptar' }));
    await expect(answer).resolves.toEqual({ confirmed: true, reason: undefined });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('"Cancelar" and Esc answer no', async () => {
    render(DialogHost);
    const first = dialogs.confirm({
      title: '¿Cancelar la solicitud?',
      cancelLabel: 'Regresar',
      confirmLabel: 'Cancelar solicitud',
    });
    await fireEvent.click(await screen.findByRole('button', { name: 'Regresar' }));
    await expect(first).resolves.toEqual({ confirmed: false });

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const second = dialogs.confirm({ title: '¿Seguro?' });
    await screen.findByRole('dialog');
    await fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    await expect(second).resolves.toEqual({ confirmed: false });
  });

  it('an optional reason is returned trimmed, or nothing if it was left empty', async () => {
    render(DialogHost);
    const typed = dialogs.confirm({ title: '¿Cancelar?', reason: 'optional' });
    const box = await screen.findByLabelText('Motivo (opcional)');
    await fireEvent.input(box, { target: { value: '  Ya no se necesita  ' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Aceptar' }));
    await expect(typed).resolves.toEqual({ confirmed: true, reason: 'Ya no se necesita' });

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const empty = dialogs.confirm({ title: '¿Cancelar?', reason: 'optional' });
    await screen.findByLabelText('Motivo (opcional)');
    await fireEvent.click(screen.getByRole('button', { name: 'Aceptar' }));
    await expect(empty).resolves.toEqual({ confirmed: true, reason: undefined });
  });

  it('a required reason blocks the button until something is written (spaces do not count)', async () => {
    render(DialogHost);
    const answer = dialogs.confirm({
      title: '¿Reabrir la solicitud?',
      reason: 'required',
      confirmLabel: 'Reabrir',
    });
    const box = await screen.findByLabelText(/Motivo/);
    const accept = screen.getByRole('button', { name: 'Reabrir' }) as HTMLButtonElement;
    expect(accept.disabled).toBe(true);

    await fireEvent.input(box, { target: { value: '   ' } });
    expect(accept.disabled).toBe(true);
    await fireEvent.input(box, { target: { value: 'Falta documentar la API' } });
    expect(accept.disabled).toBe(false);

    await fireEvent.click(accept);
    await expect(answer).resolves.toEqual({ confirmed: true, reason: 'Falta documentar la API' });
  });

  it('the destructive action has the red button', async () => {
    render(DialogHost);
    void dialogs.confirm({
      title: '¿Eliminar la base de datos?',
      tone: 'danger',
      confirmLabel: 'Eliminar',
    });
    const button = await screen.findByRole('button', { name: 'Eliminar' });
    expect(button.className).toContain('bg-danger');
  });

  it('a second dialog waits for its turn, and a reason typed in one is not carried to the next', async () => {
    render(DialogHost);
    const first = dialogs.confirm({ title: 'Primero', reason: 'optional' });
    const second = dialogs.confirm({ title: 'Segundo', reason: 'optional' });
    await fireEvent.input(await screen.findByLabelText('Motivo (opcional)'), {
      target: { value: 'texto del primero' },
    });
    expect(screen.queryByRole('dialog', { name: 'Segundo' })).toBeNull();

    await fireEvent.click(screen.getByRole('button', { name: 'Aceptar' }));
    await expect(first).resolves.toMatchObject({ confirmed: true, reason: 'texto del primero' });
    const next = await screen.findByRole('dialog', { name: 'Segundo' });
    expect((within(next).getByLabelText('Motivo (opcional)') as HTMLTextAreaElement).value).toBe(
      '',
    );
    await fireEvent.click(within(next).getByRole('button', { name: 'Cancelar' }));
    await expect(second).resolves.toEqual({ confirmed: false });
  });
});

describe('blocking dialog', () => {
  afterEach(() => {
    while (dialogs.current) dialogs.settle();
  });

  it('lists why the action cannot go on, with links and the type of each record', async () => {
    render(DialogHost);
    const done = dialogs.showBlocked({
      title: 'No se puede eliminar este proyecto',
      description: 'Tiene servicios vigentes.',
      items: [
        { label: 'Portal de becas', detail: 'Aplicación' },
        { label: 'API de becas: sin crear', href: '/inventario/apis/9' },
      ],
    });
    const dialog = await screen.findByRole('dialog', {
      name: 'No se puede eliminar este proyecto',
    });
    const rows = within(dialog).getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(within(rows[0]!).getByText('Aplicación')).toBeTruthy();
    expect(
      within(rows[1]!).getByRole('link', { name: 'API de becas: sin crear' }).getAttribute('href'),
    ).toBe('/inventario/apis/9');

    await fireEvent.click(within(dialog).getByRole('button', { name: 'Entendido' }));
    await expect(done).resolves.toBeUndefined();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('without items it is only a message, and Esc closes it', async () => {
    render(DialogHost);
    const done = dialogs.showBlocked({ title: 'No se puede continuar', closeLabel: 'Cerrar' });
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).queryByRole('list')).toBeNull();
    await fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    await expect(done).resolves.toBeUndefined();
  });
});

describe('Alert', () => {
  const children = createRawSnippet(() => ({
    render: () => '<span>Usuario o contraseña incorrectos.</span>',
  }));

  it('the red one is announced at once; the others politely', () => {
    const { unmount } = render(Alert, { tone: 'danger', children });
    expect(screen.getByRole('alert').textContent).toContain('Usuario o contraseña incorrectos.');
    unmount();
    render(Alert, { tone: 'warning', children });
    expect(screen.getByRole('status')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('password dialog', () => {
  afterEach(() => {
    while (dialogs.current) dialogs.settle();
  });

  const ask = (submit: (password: string) => Promise<void>, extra = {}) =>
    dialogs.askPassword({
      title: '¿Restablecer la contraseña de Luis Mendoza?',
      label: 'Contraseña temporal',
      confirmLabel: 'Restablecer',
      field: 'contrasena',
      submit,
      ...extra,
    });

  it('does the action with the password, closes, and answers yes', async () => {
    render(DialogHost);
    const submit = vi.fn(async () => {});
    const answer = ask(submit);
    const dialog = await screen.findByRole('dialog', { name: /Restablecer la contraseña/ });
    await fireEvent.input(within(dialog).getByLabelText(/Contraseña temporal/), {
      target: { value: 'Temporal-123456' },
    });
    await fireEvent.click(within(dialog).getByRole('button', { name: 'Restablecer' }));
    await expect(answer).resolves.toBe(true);
    expect(submit).toHaveBeenCalledWith('Temporal-123456');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('does not call the action without a password, and says so', async () => {
    render(DialogHost);
    const submit = vi.fn(async () => {});
    void ask(submit);
    await screen.findByRole('dialog');
    await fireEvent.click(screen.getByRole('button', { name: 'Restablecer' }));
    expect(submit).not.toHaveBeenCalled();
    expect(screen.getByText('Escribe contraseña temporal.')).toBeTruthy();
  });

  it('stays open and shows what the API says under the field when the action fails', async () => {
    render(DialogHost);
    let calls = 0;
    const answer = ask(async () => {
      calls += 1;
      if (calls === 1) {
        throw new ApiError(400, 'invalid_request', 'Hay datos que no son válidos.', {
          fields: { contrasena: 'La contraseña debe incluir al menos un número.' },
        });
      }
    });
    const box = await screen.findByLabelText(/Contraseña temporal/);
    await fireEvent.input(box, { target: { value: 'sinnumeroalguno' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Restablecer' }));
    await screen.findByText('La contraseña debe incluir al menos un número.');
    expect(screen.getByRole('dialog')).toBeTruthy();

    await fireEvent.input(box, { target: { value: 'Temporal-123456' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Restablecer' }));
    await expect(answer).resolves.toBe(true);
  });

  it('shows an error that is not about the field in a notice, and keeps the dialog', async () => {
    render(DialogHost);
    void ask(async () => {
      throw new ApiError(
        503,
        'unavailable',
        'El servicio no está disponible. Inténtalo en un momento.',
      );
    });
    await fireEvent.input(await screen.findByLabelText(/Contraseña temporal/), {
      target: { value: 'x' },
    });
    await fireEvent.click(screen.getByRole('button', { name: 'Restablecer' }));
    expect(await screen.findByText(/El servicio no está disponible/)).toBeTruthy();
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('empties a password that the API refused, but keeps a new one that only has to be corrected', async () => {
    render(DialogHost);
    void ask(
      async () => {
        throw new ApiError(400, 'invalid_request', 'No es correcta.', {
          fields: { contrasena: 'No es correcta.' },
        });
      },
      { requirements: false },
    );
    const box = (await screen.findByLabelText(/Contraseña temporal/)) as HTMLInputElement;
    await fireEvent.input(box, { target: { value: 'Equivocada-123' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Restablecer' }));
    await screen.findByText('No es correcta.');
    expect(box.value).toBe('');
  });

  it('shows the requirements of a new password when asked to', async () => {
    render(DialogHost);
    void ask(async () => {}, { requirements: true });
    await fireEvent.input(await screen.findByLabelText(/Contraseña temporal/), {
      target: { value: 'abcdefghij1' },
    });
    expect(screen.getAllByRole('listitem').map((li) => li.getAttribute('data-cumple'))).toEqual([
      'true',
      'true',
      'true',
    ]);
  });

  it('"Cancelar" answers no without doing anything', async () => {
    render(DialogHost);
    const submit = vi.fn(async () => {});
    const answer = ask(submit);
    await fireEvent.click(await screen.findByRole('button', { name: 'Cancelar' }));
    await expect(answer).resolves.toBe(false);
    expect(submit).not.toHaveBeenCalled();
  });
});
