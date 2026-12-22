// Step 2 of "Nueva solicitud" (HU-21.2): adding and removing cards, what is required, and the question of a base de
// datos without motor or version (D-65).
import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CatalogosSolicitud } from '@inventario/shared';
import type { ApiClient } from '#lib/api/client.ts';
import DialogHost from '#lib/components/feedback/DialogHost.svelte';
import { dialogs } from '#lib/feedback/dialogs.svelte.ts';
import type { CapturaTarjeta } from '#lib/solicitud-tarjetas.ts';
import ElementosSolicitados from './ElementosSolicitados.svelte';

const catalogos: CatalogosSolicitud = {
  tipoComponente: [{ id: 1, nombre: 'Portal' }],
  arquitectura: [],
  despliegue: [],
  criticidad: [],
  estiloApi: [{ id: 2, nombre: 'REST' }],
};
const cliente = { get: vi.fn(async () => []) } as unknown as ApiClient;

const pulsar = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const escribirNombre = (value: string) =>
  fireEvent.input(screen.getByLabelText(/^Nombre/), { target: { value } });
const enDialogo = async (name: string) =>
  fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name }));

function mostrar() {
  const tarjetas = $state<CapturaTarjeta[]>([]);
  const onContinuar = vi.fn();
  render(DialogHost);
  render(ElementosSolicitados, {
    tarjetas,
    catalogos,
    onReintentar: vi.fn(),
    onAnterior: vi.fn(),
    onContinuar,
    cliente,
  });
  return { onContinuar };
}

afterEach(() => {
  while (dialogs.current) dialogs.settle();
});

describe('the servicios of a solicitud', () => {
  it('offers only aplicación, API and base de datos, and asks for at least one', async () => {
    const { onContinuar } = mostrar();
    expect(screen.queryByRole('button', { name: /servidor|IP/ })).toBeNull();
    await pulsar('Continuar');
    expect(screen.getByText('Agrega al menos un servicio.')).toBeTruthy();
    expect(onContinuar).not.toHaveBeenCalled();
  });

  it('asks for the name, and goes on with it', async () => {
    const { onContinuar } = mostrar();
    await pulsar('Agregar aplicación');
    expect(screen.getByRole('option', { name: 'Portal' })).toBeTruthy();
    await pulsar('Continuar');
    expect(screen.getByText('Escribe el nombre del servicio.')).toBeTruthy();
    await escribirNombre('Portal de becas');
    await pulsar('Continuar');
    await waitFor(() => expect(onContinuar).toHaveBeenCalledTimes(1));
  });

  it('a base de datos without motor asks first: «Sí» stays and «No» goes on', async () => {
    const { onContinuar } = mostrar();
    await pulsar('Agregar base de datos');
    await escribirNombre('BD');
    await pulsar('Continuar');
    await enDialogo('Sí, necesito llenarlo');
    expect(onContinuar).not.toHaveBeenCalled();
    await pulsar('Continuar');
    await enDialogo('No, dejo el resto en manos del DBA');
    await waitFor(() => expect(onContinuar).toHaveBeenCalledTimes(1));
  });

  it('removes an untouched card at once, and asks before losing what was written', async () => {
    mostrar();
    await pulsar('Agregar API');
    await pulsar('Quitar');
    await waitFor(() => expect(screen.queryByTestId('tarjeta')).toBeNull());
    await pulsar('Agregar API');
    await escribirNombre('API');
    await pulsar('Quitar');
    await enDialogo('Quitar');
    await waitFor(() => expect(screen.queryByTestId('tarjeta')).toBeNull());
  });
});
