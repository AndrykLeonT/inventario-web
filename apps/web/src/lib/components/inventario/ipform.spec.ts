// The form of an IP (HU-08): what it asks, what it sends, the notice of an address outside the segment of its VLAN and
// the messages of the API under their field. The API is a fake client that answers by route.
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import type { DetalleRespuesta, Sugerencia } from '@inventario/shared';
import { ApiError, type ApiClient } from '#lib/api/client.ts';
import IpForm from './IpForm.svelte';

const VLAN_1: Sugerencia = { id: 7, valor: 'Servidores' };
const TIPO_1: Sugerencia = { id: 2, valor: 'Impresora' };

/** Sugerencias by entity; the detail of the VLAN answers with the segment it has. */
function fakeClient({
  tipos = [TIPO_1],
  vlans = [VLAN_1],
  segmento = '10.7.1.0/24' as string | null,
}: { tipos?: Sugerencia[]; vlans?: Sugerencia[]; segmento?: string | null } = {}) {
  const get = vi.fn(async (path: string) => {
    if (path.startsWith('/sugerencias/parecido')) return { exacto: null, similares: [] };
    if (path.startsWith('/sugerencias?')) {
      return path.includes('entidad=tipo_asignacion_ip') ? tipos : vlans;
    }
    if (path.startsWith('/inventario/vlan/')) {
      return { datos: { segmento_cidr: segmento } } as unknown as DetalleRespuesta;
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

function mostrar(respuestas: Parameters<typeof fakeClient>[0] = {}) {
  const fake = fakeClient(respuestas);
  const onSubmit = vi.fn(async () => {});
  const onCancel = vi.fn();
  render(IpForm, { onSubmit, onCancel, cliente: fake.cliente });
  return { ...fake, onSubmit, onCancel };
}

const AVISO = 'La dirección no está en el segmento de la VLAN';

describe('what the form asks', () => {
  it('its fields and no more: an IP is not given to equipment here', () => {
    mostrar();
    for (const label of [
      /^Dirección IP/,
      /^VLAN/,
      /^Nombre/,
      /^Tipo de asignación/,
      /está activa/,
      /Notas/,
    ]) {
      expect(screen.getByLabelText(label)).toBeTruthy();
    }
    expect(screen.queryByLabelText(/Asignada a/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Crear IP' })).toBeTruthy();
  });
});

describe('what is sent', () => {
  it('the VLAN and the type that were chosen go by their id, and what was left empty is left out', async () => {
    const { onSubmit } = mostrar();
    await escribir(/^Dirección IP/, '  10.7.1.9 ');
    await elegirSugerencia(/^VLAN/, 'ser', 'Servidores');
    await elegirSugerencia(/^Tipo de asignación/, 'imp', 'Impresora');
    await pulsar('Crear IP');
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit).toHaveBeenCalledWith({
      direccion: '10.7.1.9',
      vlanId: 7,
      tipoAsignacion: { id: 2 },
      activo: true,
    });
  });

  it('a type that is typed and does not exist goes by its name', async () => {
    const { onSubmit } = mostrar({ tipos: [] });
    await escribir(/^Dirección IP/, '10.7.1.9');
    await elegirSugerencia(/^VLAN/, 'ser', 'Servidores');
    await escribir(/^Tipo de asignación/, '  Cámara ');
    await pulsar('Crear IP');
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit).toHaveBeenCalledWith({
      direccion: '10.7.1.9',
      vlanId: 7,
      tipoAsignacion: { nombre: 'Cámara' },
      activo: true,
    });
  });

  it('sends everything that was filled, and the IP as inactive', async () => {
    const { onSubmit } = mostrar();
    await escribir(/^Dirección IP/, '10.7.1.9');
    await elegirSugerencia(/^VLAN/, 'ser', 'Servidores');
    await escribir(/^Nombre/, ' Contabilidad ');
    await elegirSugerencia(/^Tipo de asignación/, 'imp', 'Impresora');
    await elegir(/está activa/, 'no');
    await escribir(/Notas/, 'Reservada');
    await pulsar('Crear IP');
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit).toHaveBeenCalledWith({
      direccion: '10.7.1.9',
      vlanId: 7,
      nombre: 'Contabilidad',
      tipoAsignacion: { id: 2 },
      activo: false,
      notas: 'Reservada',
    });
  });
});

describe('what is checked before sending', () => {
  it('the address, the VLAN and the type are required, and nothing is sent without them', async () => {
    const { onSubmit } = mostrar();
    await pulsar('Crear IP');
    expect(await screen.findByText('Escribe la dirección IP.')).toBeTruthy();
    expect(screen.getByText('Elige una VLAN de la lista.')).toBeTruthy();
    expect(screen.getByText('Elige o escribe un tipo de asignación.')).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it.each(['10.7.1', '10.7.1.256', '10.7.1.9/24', 'servidor'])(
    '«%s» is not an address: it is refused with an example',
    async (direccion) => {
      const { onSubmit } = mostrar();
      await escribir(/^Dirección IP/, direccion);
      await elegirSugerencia(/^VLAN/, 'ser', 'Servidores');
      await escribir(/^Tipo de asignación/, 'Otro');
      await pulsar('Crear IP');
      expect(
        await screen.findByText('Escribe una dirección válida, por ejemplo 192.0.2.1.'),
      ).toBeTruthy();
      expect(onSubmit).not.toHaveBeenCalled();
    },
  );

  it('the VLAN has to be one of the list', async () => {
    const { onSubmit } = mostrar();
    await escribir(/^Dirección IP/, '10.7.1.9');
    await escribir(/^VLAN/, 'una que no existe');
    await escribir(/^Tipo de asignación/, 'Otro');
    await pulsar('Crear IP');
    expect(await screen.findByText('Elige una VLAN de la lista.')).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });
});

describe('the notice of the segment', () => {
  it('warns, without stopping the save, when the address is outside the segment of the VLAN', async () => {
    const { onSubmit, get } = mostrar();
    await elegirSugerencia(/^VLAN/, 'ser', 'Servidores');
    await waitFor(() => expect(get).toHaveBeenCalledWith('/inventario/vlan/7'));
    await escribir(/^Dirección IP/, '10.9.9.9');
    const aviso = await screen.findByText(AVISO);
    expect(aviso.closest('[role=status]')!.textContent).toContain('10.9.9.9');
    expect(aviso.closest('[role=status]')!.textContent).toContain('10.7.1.0/24');
    await escribir(/^Tipo de asignación/, 'Otro');
    await pulsar('Crear IP');
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
  });

  it('no notice when the address is inside the segment', async () => {
    const { get } = mostrar();
    await elegirSugerencia(/^VLAN/, 'ser', 'Servidores');
    await waitFor(() => expect(get).toHaveBeenCalledWith('/inventario/vlan/7'));
    await escribir(/^Dirección IP/, '10.7.1.200');
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByText(AVISO)).toBeNull();
  });

  it('no notice while the address is not complete', async () => {
    const { get } = mostrar();
    await elegirSugerencia(/^VLAN/, 'ser', 'Servidores');
    await waitFor(() => expect(get).toHaveBeenCalledWith('/inventario/vlan/7'));
    await escribir(/^Dirección IP/, '10.9');
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByText(AVISO)).toBeNull();
  });

  it('no notice when the VLAN has no segment to compare with', async () => {
    const { get } = mostrar({ segmento: null });
    await elegirSugerencia(/^VLAN/, 'ser', 'Servidores');
    await waitFor(() => expect(get).toHaveBeenCalledWith('/inventario/vlan/7'));
    await escribir(/^Dirección IP/, '10.9.9.9');
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByText(AVISO)).toBeNull();
  });
});

describe('what the API answers', () => {
  async function llenar() {
    await escribir(/^Dirección IP/, '10.7.1.9');
    await elegirSugerencia(/^VLAN/, 'ser', 'Servidores');
    await escribir(/^Tipo de asignación/, 'Otro');
  }

  it('the message of a field goes under that field', async () => {
    const { onSubmit } = mostrar();
    onSubmit.mockRejectedValue(
      new ApiError(409, 'nombre_duplicado', 'Ya existe una IP vigente con esa dirección.', {
        fields: { direccion: 'Ya existe una IP vigente con esa dirección.' },
      }),
    );
    await llenar();
    await pulsar('Crear IP');
    expect(await screen.findByText('Ya existe una IP vigente con esa dirección.')).toBeTruthy();
    expect(screen.getByLabelText(/^Dirección IP/).getAttribute('aria-invalid')).toBe('true');
  });

  it('an error that is not about a field is a notice at the top, and the form keeps what was typed', async () => {
    const { onSubmit } = mostrar();
    onSubmit.mockRejectedValue(
      new ApiError(500, 'internal_error', 'No se pudo completar la operación.'),
    );
    await llenar();
    await pulsar('Crear IP');
    expect((await screen.findByRole('alert')).textContent).toContain(
      'No se pudo completar la operación.',
    );
    expect((screen.getByLabelText(/^Dirección IP/) as HTMLInputElement).value).toBe('10.7.1.9');
  });

  it('cannot be sent twice while it saves', async () => {
    const { onSubmit } = mostrar();
    let terminar!: () => void;
    onSubmit.mockImplementation(() => new Promise<void>((resolve) => (terminar = resolve)));
    await llenar();
    await pulsar('Crear IP');
    await pulsar('Guardando…');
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
