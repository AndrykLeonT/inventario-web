// The screen "Nueva solicitud" (HU-20): the steps, that nothing is lost going back, and that leaving with something
// written asks first. Who may enter is in the tests of `rutas` of shared (only the programador).
import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import DialogHost from '#lib/components/feedback/DialogHost.svelte';
import { dialogs } from '#lib/feedback/dialogs.svelte.ts';
import { ApiError } from '#lib/api/client.ts';
import Page from './+page.svelte';

const navegacion = vi.hoisted(() => ({
  goto: vi.fn(),
  antes: undefined as ((n: unknown) => void) | undefined,
}));
vi.mock('$app/navigation', () => ({
  goto: navegacion.goto,
  beforeNavigate: (fn: (n: unknown) => void) => (navegacion.antes = fn),
}));

vi.mock('#lib/solicitud-catalogos.ts', () => ({
  pedirCatalogosSolicitud: vi.fn(async () => ({
    tipoComponente: [],
    arquitectura: [],
    despliegue: [],
    criticidad: [],
    estiloApi: [],
  })),
}));

const envio = vi.hoisted(() => ({ enviar: vi.fn() }));
vi.mock('#lib/solicitud-envio.ts', async (original) => ({
  ...(await original<typeof import('#lib/solicitud-envio.ts')>()),
  enviarSolicitud: envio.enviar,
}));

const escribir = (label: RegExp, value: string) =>
  fireEvent.input(screen.getByLabelText(label), { target: { value } });
const salir = (type = 'link') => {
  const cancel = vi.fn();
  const url = new URL('http://localhost/mis-solicitudes');
  navegacion.antes!({ type, to: { url }, cancel });
  return { cancel, url };
};

beforeEach(() => {
  navegacion.goto.mockReset();
  envio.enviar.mockReset();
});
afterEach(() => {
  while (dialogs.current) dialogs.settle();
});

const abrir = () => {
  render(DialogHost);
  render(Page, { data: { usuario: { nombre: 'Ana Torres', rol: 'programador' } } });
};

describe('Nueva solicitud', () => {
  it('goes to the step 2 and back without losing what was written', async () => {
    abrir();
    await escribir(/^Número de oficio/, 'OF-1');
    await escribir(/^Dependencia/, 'Secretaría');
    await escribir(/^Proyecto/, 'Nuevo');
    await fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Agregar API' }));
    await escribir(/^Nombre/, 'API de becas');
    await fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    await fireEvent.click(await screen.findByRole('button', { name: 'Editar elementos' }));
    expect((screen.getByLabelText(/^Nombre/) as HTMLInputElement).value).toBe('API de becas');
    await fireEvent.click(screen.getByRole('button', { name: 'Regresar' }));
    expect((screen.getByLabelText(/^Número de oficio/) as HTMLInputElement).value).toBe('OF-1');
  });

  it('with nothing written, leaving does not ask', () => {
    abrir();
    expect(salir().cancel).not.toHaveBeenCalled();
  });

  it('with something written it asks, and leaves only if confirmed', async () => {
    abrir();
    await escribir(/^Número de oficio/, 'OF-1');
    const { cancel, url } = salir();
    expect(cancel).toHaveBeenCalled();
    const dialogo = await screen.findByRole('dialog', { name: /Salir sin enviar/ });
    await fireEvent.click(within(dialogo).getByRole('button', { name: 'Salir' }));
    await waitFor(() => expect(navegacion.goto).toHaveBeenCalledWith(url));
  });

  it('closing the page is left to the dialog of the browser', () => {
    abrir();
    return escribir(/^Número de oficio/, 'OF-1').then(() => {
      expect(salir('leave').cancel).toHaveBeenCalled();
      expect(dialogs.current).toBeUndefined();
    });
  });
});

describe('the review and the sending (HU-21.3)', () => {
  const pulsar = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
  const enDialogo = async (name: string) =>
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name }));

  async function hastaLaRevision() {
    abrir();
    await escribir(/^Número de oficio/, 'OF-1');
    await escribir(/^Dependencia/, 'Secretaría');
    await escribir(/^Proyecto/, 'Portal nuevo');
    await pulsar('Siguiente');
    await pulsar('Agregar API');
    await escribir(/^Nombre/, 'API de becas');
    await pulsar('Continuar');
    await screen.findByRole('button', { name: 'Enviar solicitud' });
  }
  const enviar = async () => {
    await pulsar('Enviar solicitud');
    await enDialogo('Enviar');
  };
  const clave = (llamada: number) => envio.enviar.mock.calls[llamada]![0].claveEnvio as string;

  it('shows what was captured and sends it only after confirming', async () => {
    envio.enviar.mockResolvedValue({ id: 1, folio: 'SOL-2026-0001', yaExistia: false });
    await hastaLaRevision();
    expect(screen.getByText('Portal nuevo (proyecto nuevo)')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'API · API de becas' })).toBeTruthy();

    await pulsar('Enviar solicitud');
    await enDialogo('Regresar');
    expect(envio.enviar).not.toHaveBeenCalled();

    await enviar();
    expect((await screen.findByTestId('folio')).textContent).toBe('SOL-2026-0001');
    expect(clave(0)).toMatch(/^[0-9a-f-]{36}$/);
    expect(salir().cancel).not.toHaveBeenCalled();
  });

  it('after an error keeps everything and sends again with the same key', async () => {
    envio.enviar
      .mockRejectedValueOnce(new ApiError(0, 'network_error', 'No hay conexión.'))
      .mockResolvedValueOnce({ id: 1, folio: 'SOL-2026-0002', yaExistia: true });
    await hastaLaRevision();
    await enviar();
    expect(await screen.findByText(/No hay conexión\. Puedes volver a enviarla/)).toBeTruthy();
    await enviar();
    expect(await screen.findByText(/ya se había recibido/)).toBeTruthy();
    expect(clave(1)).toBe(clave(0));
  });

  it('takes a refused field back to its step', async () => {
    envio.enviar.mockRejectedValue(
      new ApiError(400, 'invalid_request', 'Hay datos que no son válidos.', {
        fields: { 'tarjetas.0.nombre': 'Ese nombre no.' },
      }),
    );
    await hastaLaRevision();
    await enviar();
    expect(await screen.findByText('Ese nombre no.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeTruthy();
  });
});
