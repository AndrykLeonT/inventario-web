// The form of a red and a VLAN (HU-07): what it asks, what it sends, the notice of a forti that is not the one of the
// red, and the messages of the API under their field. The API is a fake client that answers by route.
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import type { DetalleRespuesta, Sugerencia } from '@inventario/shared';
import { ApiError, type ApiClient } from '#lib/api/client.ts';
import RedVlanForm from './RedVlanForm.svelte';

const FORTI_1: Sugerencia = { id: 3, valor: 'Forti núcleo' };
const RED_1: Sugerencia = { id: 7, valor: 'Red servidores' };

/** Sugerencias by entity; the detail of the red answers with the forti it has. */
function fakeClient({
  fortis = [FORTI_1],
  redes = [RED_1],
  fortiDeLaRed = 'Forti núcleo',
}: { fortis?: Sugerencia[]; redes?: Sugerencia[]; fortiDeLaRed?: string } = {}) {
  const get = vi.fn(async (path: string) => {
    if (path.startsWith('/sugerencias/parecido')) return { exacto: null, similares: [] };
    if (path.startsWith('/sugerencias?')) {
      return path.includes('entidad=forti') ? fortis : redes;
    }
    if (path.startsWith('/inventario/red/')) {
      return { datos: { forti: fortiDeLaRed } } as unknown as DetalleRespuesta;
    }
    throw new Error(`Unexpected ${path}`);
  });
  return { cliente: { get } as unknown as ApiClient, get };
}

const escribir = (label: string | RegExp, value: string) =>
  fireEvent.input(screen.getByLabelText(label), { target: { value } });
const elegir = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const pulsar = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

/** Types in a field with suggestions and chooses the option that comes. */
async function elegirSugerencia(label: string | RegExp, texto: string, opcion: string) {
  await escribir(label, texto);
  await fireEvent.click(await screen.findByRole('option', { name: opcion }));
}

function mostrar(entidad: 'red' | 'vlan', respuestas: Parameters<typeof fakeClient>[0] = {}) {
  const fake = fakeClient(respuestas);
  const onSubmit = vi.fn(async () => {});
  const onCancel = vi.fn();
  render(RedVlanForm, { entidad, onSubmit, onCancel, cliente: fake.cliente });
  return { ...fake, onSubmit, onCancel };
}

describe('a red', () => {
  it('asks for its fields and no more', () => {
    mostrar('red');
    for (const label of [/^Nombre/, /^Forti/, /Segmento/, /Descripción/, /está activa/, /Notas/]) {
      expect(screen.getByLabelText(label)).toBeTruthy();
    }
    expect(screen.queryByLabelText(/^Red/)).toBeNull();
    expect(screen.queryByLabelText(/Puerta de enlace/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Crear red' })).toBeTruthy();
  });

  it('sends the forti that was chosen by its id, and leaves out what was left empty', async () => {
    const { onSubmit } = mostrar('red');
    await escribir(/^Nombre/, '  Red núcleo  ');
    await elegirSugerencia(/^Forti/, 'for', 'Forti núcleo');
    await pulsar('Crear red');
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit).toHaveBeenCalledWith({
      nombre: 'Red núcleo',
      forti: { id: 3 },
      activo: true,
    });
  });

  it('a forti that is typed and does not exist goes by its name', async () => {
    const { onSubmit } = mostrar('red', { fortis: [] });
    await escribir(/^Nombre/, 'Red');
    await escribir(/^Forti/, '  Forti nuevo ');
    await pulsar('Crear red');
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit).toHaveBeenCalledWith({
      nombre: 'Red',
      forti: { nombre: 'Forti nuevo' },
      activo: true,
    });
  });

  it('sends everything that was filled, and the red as inactive', async () => {
    const { onSubmit } = mostrar('red');
    await escribir(/^Nombre/, 'Red');
    await elegirSugerencia(/^Forti/, 'for', 'Forti núcleo');
    await escribir(/Segmento/, ' 10.0.0.0/16 ');
    await escribir(/Descripción/, 'Principal');
    await elegir(/está activa/, 'no');
    await escribir(/Notas/, 'Revisar con redes');
    await pulsar('Crear red');
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit).toHaveBeenCalledWith({
      nombre: 'Red',
      forti: { id: 3 },
      activo: false,
      descripcion: 'Principal',
      segmentoCidr: '10.0.0.0/16',
      notas: 'Revisar con redes',
    });
  });
});

describe('what is checked before sending', () => {
  it('a name and a forti are required, and nothing is sent without them', async () => {
    const { onSubmit } = mostrar('red');
    await pulsar('Crear red');
    expect(await screen.findByText('Escribe el nombre.')).toBeTruthy();
    expect(screen.getByText('Elige o escribe un forti.')).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('a segment that is not CIDR is refused with an example', async () => {
    const { onSubmit } = mostrar('red');
    await escribir(/^Nombre/, 'Red');
    await escribir(/^Forti/, 'Forti');
    await escribir(/Segmento/, '10.0.0.0');
    await pulsar('Crear red');
    expect(
      await screen.findByText('Escribe un segmento válido, por ejemplo 192.0.2.0/24.'),
    ).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });
});

describe('a VLAN', () => {
  it('also asks for its red and its gateway', () => {
    mostrar('vlan');
    expect(screen.getByLabelText(/^Red/)).toBeTruthy();
    expect(screen.getByLabelText(/Puerta de enlace/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Crear VLAN' })).toBeTruthy();
  });

  it('the red has to be one of the list', async () => {
    const { onSubmit } = mostrar('vlan');
    await escribir(/^Nombre/, 'Servidores');
    await escribir(/^Forti/, 'Forti núcleo');
    await escribir(/^Red/, 'una que no existe');
    await pulsar('Crear VLAN');
    expect(await screen.findByText('Elige una red de la lista.')).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('a gateway that is not an address is refused', async () => {
    const { onSubmit } = mostrar('vlan');
    await escribir(/^Nombre/, 'Servidores');
    await elegirSugerencia(/^Red/, 'red', 'Red servidores');
    await escribir(/^Forti/, 'Forti núcleo');
    await escribir(/Puerta de enlace/, '10.0.0');
    await pulsar('Crear VLAN');
    expect(
      await screen.findByText('Escribe una dirección válida, por ejemplo 192.0.2.1.'),
    ).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('choosing the red brings its forti, and the VLAN is sent with both', async () => {
    const { onSubmit, get } = mostrar('vlan');
    await escribir(/^Nombre/, 'Servidores');
    await elegirSugerencia(/^Red/, 'red', 'Red servidores');
    await waitFor(() =>
      expect((screen.getByLabelText(/^Forti/) as HTMLInputElement).value).toBe('Forti núcleo'),
    );
    expect(get).toHaveBeenCalledWith('/inventario/red/7');
    await escribir(/Puerta de enlace/, '10.0.0.1');
    await pulsar('Crear VLAN');
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit).toHaveBeenCalledWith({
      nombre: 'Servidores',
      forti: { nombre: 'Forti núcleo' },
      redId: 7,
      puertaEnlace: '10.0.0.1',
      activo: true,
    });
    expect(screen.queryByText('El forti no coincide con el de la red')).toBeNull();
  });

  it('does not take away a forti that was already chosen', async () => {
    mostrar('vlan', { fortiDeLaRed: 'Otro forti' });
    await escribir(/^Forti/, 'Forti mío');
    await elegirSugerencia(/^Red/, 'red', 'Red servidores');
    expect(await screen.findByText('El forti no coincide con el de la red')).toBeTruthy();
    expect((screen.getByLabelText(/^Forti/) as HTMLInputElement).value).toBe('Forti mío');
  });

  it('warns, without stopping the save, when the forti is not the one of the red', async () => {
    const { onSubmit } = mostrar('vlan');
    await escribir(/^Nombre/, 'Servidores');
    await elegirSugerencia(/^Red/, 'red', 'Red servidores');
    await waitFor(() =>
      expect((screen.getByLabelText(/^Forti/) as HTMLInputElement).value).toBe('Forti núcleo'),
    );
    await escribir(/^Forti/, 'Forti distinto');
    const aviso = await screen.findByText('El forti no coincide con el de la red');
    expect(aviso.closest('[role=status]')!.textContent).toContain('Forti distinto');
    expect(aviso.closest('[role=status]')!.textContent).toContain('Forti núcleo');
    await pulsar('Crear VLAN');
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
  });

  it('the same forti written with other capitals or accents is not a different one', async () => {
    mostrar('vlan');
    await elegirSugerencia(/^Red/, 'red', 'Red servidores');
    await waitFor(() =>
      expect((screen.getByLabelText(/^Forti/) as HTMLInputElement).value).toBe('Forti núcleo'),
    );
    await escribir(/^Forti/, 'FORTI NUCLEO');
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByText('El forti no coincide con el de la red')).toBeNull();
  });
});

describe('what the API answers', () => {
  async function llenar() {
    await escribir(/^Nombre/, 'Red');
    await escribir(/^Forti/, 'Forti');
  }

  it('the message of a field goes under that field', async () => {
    const { onSubmit } = mostrar('red');
    onSubmit.mockRejectedValue(
      new ApiError(409, 'nombre_duplicado', 'Ya existe una red vigente con ese nombre.', {
        fields: { nombre: 'Ya existe una red vigente con ese nombre.' },
      }),
    );
    await llenar();
    await pulsar('Crear red');
    expect(await screen.findByText('Ya existe una red vigente con ese nombre.')).toBeTruthy();
    expect(screen.getByLabelText(/^Nombre/).getAttribute('aria-invalid')).toBe('true');
  });

  it('an error that is not about a field is a notice at the top, and the form keeps what was typed', async () => {
    const { onSubmit } = mostrar('red');
    onSubmit.mockRejectedValue(
      new ApiError(500, 'internal_error', 'No se pudo completar la operación.'),
    );
    await llenar();
    await pulsar('Crear red');
    expect((await screen.findByRole('alert')).textContent).toContain(
      'No se pudo completar la operación.',
    );
    expect((screen.getByLabelText(/^Nombre/) as HTMLInputElement).value).toBe('Red');
  });

  it('cannot be sent twice while it saves', async () => {
    const { onSubmit } = mostrar('red');
    let terminar!: () => void;
    onSubmit.mockImplementation(() => new Promise<void>((resolve) => (terminar = resolve)));
    await llenar();
    await pulsar('Crear red');
    await pulsar('Guardando…');
    expect(onSubmit).toHaveBeenCalledTimes(1);
    terminar();
  });

  it('«Cancelar» goes back without saving', async () => {
    const { onSubmit, onCancel } = mostrar('red');
    await pulsar('Cancelar');
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
