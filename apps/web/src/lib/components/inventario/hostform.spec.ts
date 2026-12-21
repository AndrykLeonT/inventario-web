// The form of a host físico (HU-09): what it asks, what it sends, that the IP can only be one of the list, and the messages
// of the API under their field. The API is a fake client that answers by route.
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import type { Sugerencia } from '@inventario/shared';
import { ApiError, type ApiClient } from '#lib/api/client.ts';
import HostForm from './HostForm.svelte';

const IP_1: Sugerencia = { id: 31, valor: '10.9.1.10' };

/** The free IP of the type host físico that the list offers. */
function fakeClient(ips: Sugerencia[] = [IP_1]) {
  const get = vi.fn(async (path: string) => {
    if (path.startsWith('/sugerencias?')) return ips;
    if (path.startsWith('/sugerencias/parecido')) return { exacto: null, similares: [] };
    throw new Error(`Unexpected ${path}`);
  });
  return { cliente: { get } as unknown as ApiClient, get };
}

const escribir = (label: string | RegExp, value: string) =>
  fireEvent.input(screen.getByLabelText(label), { target: { value } });
const elegir = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const pulsar = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

function mostrar(ips?: Sugerencia[]) {
  const fake = fakeClient(ips);
  const onSubmit = vi.fn(async () => {});
  const onCancel = vi.fn();
  render(HostForm, { onSubmit, onCancel, cliente: fake.cliente });
  return { ...fake, onSubmit, onCancel };
}

describe('what the form asks', () => {
  it('its fields, and the IP is optional', () => {
    mostrar();
    for (const label of [
      /^Nombre o dominio/,
      /^Descripción/,
      /^IP/,
      /^Ubicación/,
      /está activo/,
      /^Notas/,
    ]) {
      expect(screen.getByLabelText(label)).toBeTruthy();
    }
    // The asterisk of a required field is in its label
    const requerido = (id: string) =>
      document.querySelector(`label[for="${id}"] [aria-hidden="true"]`) !== null;
    expect([requerido('nombre'), requerido('ip')]).toEqual([true, false]);
    expect(screen.getByRole('button', { name: 'Crear host físico' })).toBeTruthy();
  });

  it('says that only free IP of the type host físico are offered', () => {
    mostrar();
    expect(screen.getByText('Solo se sugieren IP libres de tipo host físico.')).toBeTruthy();
  });
});

describe('what is sent', () => {
  it('only the name and that it is active, when nothing else was filled', async () => {
    const { onSubmit } = mostrar();
    await escribir(/^Nombre o dominio/, '  host-01.ejemplo.test ');
    await pulsar('Crear host físico');
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit).toHaveBeenCalledWith({ nombre: 'host-01.ejemplo.test', activo: true });
  });

  it('everything that was filled, the IP by its id and the host as inactive', async () => {
    const { onSubmit } = mostrar();
    await escribir(/^Nombre o dominio/, 'host-01');
    await escribir(/^Descripción/, ' Principal ');
    await escribir(/^IP/, '10.9');
    await fireEvent.click(await screen.findByRole('option', { name: '10.9.1.10' }));
    await escribir(/^Ubicación/, ' Sala 2, rack 4 ');
    await elegir(/está activo/, 'no');
    await escribir(/^Notas/, 'Revisar');
    await pulsar('Crear host físico');
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit).toHaveBeenCalledWith({
      nombre: 'host-01',
      descripcion: 'Principal',
      ipId: 31,
      ubicacion: 'Sala 2, rack 4',
      activo: false,
      notas: 'Revisar',
    });
  });

  it('no notice of a similar record is asked for the IP', async () => {
    const { get } = mostrar();
    await escribir(/^IP/, '10.9.1.10');
    await fireEvent.blur(screen.getByLabelText(/^IP/));
    await new Promise((r) => setTimeout(r, 20));
    expect(get.mock.calls.some(([path]) => String(path).startsWith('/sugerencias/parecido'))).toBe(
      false,
    );
  });
});

describe('what is checked before sending', () => {
  it('the name is required, and nothing is sent without it', async () => {
    const { onSubmit } = mostrar();
    await pulsar('Crear host físico');
    expect(await screen.findByText('Escribe el nombre o el dominio.')).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('an IP that was written and is not one of the list cannot be saved', async () => {
    const { onSubmit } = mostrar();
    await escribir(/^Nombre o dominio/, 'host-01');
    await escribir(/^IP/, '10.77.7.7');
    await pulsar('Crear host físico');
    expect(await screen.findByText('Elige una IP de la lista.')).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('an IP that was chosen and then erased is left out: the host is saved without it', async () => {
    const { onSubmit } = mostrar();
    await escribir(/^Nombre o dominio/, 'host-01');
    await escribir(/^IP/, '10.9');
    await fireEvent.click(await screen.findByRole('option', { name: '10.9.1.10' }));
    await escribir(/^IP/, '');
    await pulsar('Crear host físico');
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit).toHaveBeenCalledWith({ nombre: 'host-01', activo: true });
  });

  it('a location that is too long is refused', async () => {
    const { onSubmit } = mostrar();
    await escribir(/^Nombre o dominio/, 'host-01');
    // the field stops the typing at its top, so the value is set past it
    const campo = screen.getByLabelText(/^Ubicación/) as HTMLInputElement;
    campo.removeAttribute('maxlength');
    await escribir(/^Ubicación/, 'x'.repeat(151));
    await pulsar('Crear host físico');
    expect(await screen.findByText('La ubicación no puede pasar de 150 caracteres.')).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });
});

describe('what the API answers', () => {
  async function llenar() {
    await escribir(/^Nombre o dominio/, 'host-01');
  }

  it('the message of a field goes under that field', async () => {
    const { onSubmit } = mostrar();
    onSubmit.mockRejectedValue(
      new ApiError(409, 'nombre_duplicado', 'Esa IP ya está asignada a otro host físico.', {
        fields: { ipId: 'Esa IP ya está asignada a otro host físico.' },
      }),
    );
    await llenar();
    await pulsar('Crear host físico');
    expect(await screen.findByText('Esa IP ya está asignada a otro host físico.')).toBeTruthy();
    expect(screen.getByLabelText(/^IP/).getAttribute('aria-invalid')).toBe('true');
  });

  it('a repeated name goes under the name', async () => {
    const { onSubmit } = mostrar();
    onSubmit.mockRejectedValue(
      new ApiError(409, 'nombre_duplicado', 'Ya existe un host físico vigente con ese nombre.', {
        fields: { nombre: 'Ya existe un host físico vigente con ese nombre.' },
      }),
    );
    await llenar();
    await pulsar('Crear host físico');
    expect(
      await screen.findByText('Ya existe un host físico vigente con ese nombre.'),
    ).toBeTruthy();
    expect(screen.getByLabelText(/^Nombre o dominio/).getAttribute('aria-invalid')).toBe('true');
  });

  it('an error that is not about a field is a notice at the top, and the form keeps what was typed', async () => {
    const { onSubmit } = mostrar();
    onSubmit.mockRejectedValue(
      new ApiError(500, 'internal_error', 'No se pudo completar la operación.'),
    );
    await llenar();
    await pulsar('Crear host físico');
    expect((await screen.findByRole('alert')).textContent).toContain(
      'No se pudo completar la operación.',
    );
    expect((screen.getByLabelText(/^Nombre o dominio/) as HTMLInputElement).value).toBe('host-01');
  });

  it('cannot be sent twice while it saves', async () => {
    const { onSubmit } = mostrar();
    let terminar!: () => void;
    onSubmit.mockImplementation(() => new Promise<void>((resolve) => (terminar = resolve)));
    await llenar();
    await pulsar('Crear host físico');
    await pulsar('Crear host físico');
    expect(onSubmit).toHaveBeenCalledTimes(1);
    terminar();
  });

  it('«Cancelar» goes back without saving', async () => {
    const { onSubmit, onCancel } = mostrar();
    await pulsar('Cancelar');
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
