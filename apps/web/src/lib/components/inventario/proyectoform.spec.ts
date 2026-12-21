// The form of a proyecto (HU-11): what it asks, what it sends (the dependencia and the area as a chosen id or as a new
// name), that the area follows the dependencia, the notice of a similar name with its link, and the messages of the API
// under their field. The API is a fake client that answers by route and by entity.
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import type { Parecido, Sugerencia } from '@inventario/shared';
import { ApiError, type ApiClient } from '#lib/api/client.ts';
import ProyectoForm from './ProyectoForm.svelte';

const DEPENDENCIA: Sugerencia = { id: 5, valor: 'Secretaría de ejemplo' };
const OTRA_DEPENDENCIA: Sugerencia = { id: 6, valor: 'Instituto de ejemplo' };
const AREA: Sugerencia = { id: 12, valor: 'Dirección de sistemas' };

function fakeClient(parecido: Parecido = { exacto: null, similares: [] }) {
  const get = vi.fn(async (path: string) => {
    const query = new URLSearchParams(path.slice(path.indexOf('?') + 1));
    if (path.startsWith('/sugerencias/parecido')) {
      return query.get('entidad') === 'proyecto' ? parecido : { exacto: null, similares: [] };
    }
    if (path.startsWith('/sugerencias?')) {
      if (query.get('entidad') === 'dependencia') return [DEPENDENCIA, OTRA_DEPENDENCIA];
      if (query.get('entidad') === 'area') return [AREA];
      return [];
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

function mostrar(parecido?: Parecido) {
  const fake = fakeClient(parecido);
  const onSubmit = vi.fn(async () => {});
  const onCancel = vi.fn();
  render(ProyectoForm, { onSubmit, onCancel, cliente: fake.cliente });
  return { ...fake, onSubmit, onCancel };
}

describe('what the form asks', () => {
  it('its fields: the name and the dependencia are required, the area is not', () => {
    mostrar();
    for (const label of [
      /^Nombre del proyecto/,
      /^Dependencia/,
      /^Área/,
      /está activo/,
      /^Descripción/,
      /^Notas/,
    ]) {
      expect(screen.getByLabelText(label)).toBeTruthy();
    }
    const requerido = (id: string) =>
      document.querySelector(`label[for="${id}"] [aria-hidden="true"]`) !== null;
    expect([requerido('nombre'), requerido('dependencia'), requerido('area')]).toEqual([
      true,
      true,
      false,
    ]);
    expect(screen.getByRole('button', { name: 'Crear proyecto' })).toBeTruthy();
  });
});

describe('what is sent', () => {
  it('the name, a new dependencia as a name, and that it is active, when nothing else was filled', async () => {
    const { onSubmit } = mostrar();
    await escribir(/^Nombre del proyecto/, '  Portal de trámites ');
    await escribir(/^Dependencia/, ' Secretaría nueva ');
    await pulsar('Crear proyecto');
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit).toHaveBeenCalledWith({
      nombre: 'Portal de trámites',
      dependencia: { nombre: 'Secretaría nueva' },
      activo: true,
    });
  });

  it('everything that was filled, the dependencia and the area by their id and the proyecto as inactive', async () => {
    const { onSubmit } = mostrar();
    await escribir(/^Nombre del proyecto/, 'Portal de trámites');
    await escribir(/^Dependencia/, 'Secre');
    await fireEvent.click(await screen.findByRole('option', { name: 'Secretaría de ejemplo' }));
    await escribir(/^Área/, 'Direc');
    await fireEvent.click(await screen.findByRole('option', { name: 'Dirección de sistemas' }));
    await escribir(/^Descripción/, ' Trámites en línea ');
    await elegir(/está activo/, 'no');
    await escribir(/^Notas/, 'Revisar');
    await pulsar('Crear proyecto');
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit).toHaveBeenCalledWith({
      nombre: 'Portal de trámites',
      descripcion: 'Trámites en línea',
      dependencia: { id: 5 },
      area: { id: 12 },
      activo: false,
      notas: 'Revisar',
    });
  });

  it('a new area under a dependencia that was chosen goes as a name', async () => {
    const { onSubmit } = mostrar();
    await escribir(/^Nombre del proyecto/, 'Portal');
    await escribir(/^Dependencia/, 'Secre');
    await fireEvent.click(await screen.findByRole('option', { name: 'Secretaría de ejemplo' }));
    await escribir(/^Área/, ' Coordinación nueva ');
    await pulsar('Crear proyecto');
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit).toHaveBeenCalledWith({
      nombre: 'Portal',
      dependencia: { id: 5 },
      area: { nombre: 'Coordinación nueva' },
      activo: true,
    });
  });
});

describe('the area follows the dependencia', () => {
  it('the areas are only searched once a dependencia of the list was chosen, and inside it', async () => {
    const { get } = mostrar();
    await escribir(/^Área/, 'Direc');
    await new Promise((r) => setTimeout(r, 300));
    const pedidasDeArea = () =>
      get.mock.calls.filter(([path]) => String(path).includes('entidad=area'));
    expect(pedidasDeArea()).toHaveLength(0);

    await escribir(/^Dependencia/, 'Secre');
    await fireEvent.click(await screen.findByRole('option', { name: 'Secretaría de ejemplo' }));
    await escribir(/^Área/, 'Dire');
    await waitFor(() => expect(pedidasDeArea().length).toBeGreaterThan(0));
    expect(String(pedidasDeArea()[0]![0])).toContain('dependencia_id=5');
  });

  it('when the dependencia changes, the area that was chosen is cleared', async () => {
    const { onSubmit } = mostrar();
    await escribir(/^Nombre del proyecto/, 'Portal');
    await escribir(/^Dependencia/, 'Secre');
    await fireEvent.click(await screen.findByRole('option', { name: 'Secretaría de ejemplo' }));
    await escribir(/^Área/, 'Direc');
    await fireEvent.click(await screen.findByRole('option', { name: 'Dirección de sistemas' }));
    expect((screen.getByLabelText(/^Área/) as HTMLInputElement).value).toBe(
      'Dirección de sistemas',
    );

    await escribir(/^Dependencia/, 'Instit');
    await fireEvent.click(await screen.findByRole('option', { name: 'Instituto de ejemplo' }));
    await waitFor(() =>
      expect((screen.getByLabelText(/^Área/) as HTMLInputElement).value).toBe(''),
    );

    await pulsar('Crear proyecto');
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit).toHaveBeenCalledWith({
      nombre: 'Portal',
      dependencia: { id: 6 },
      activo: true,
    });
  });
});

describe('the notice of a similar name', () => {
  it('says so and links to the existing proyecto', async () => {
    mostrar({ exacto: null, similares: [{ id: 77, valor: 'Portal de trámites' }] });
    await escribir(/^Nombre del proyecto/, 'Portal de tramites');
    await fireEvent.blur(screen.getByLabelText(/^Nombre del proyecto/));
    const enlace = await screen.findByRole('link', { name: /Ver el existente/ });
    expect(enlace.getAttribute('href')).toBe('/inventario/proyectos/77');
  });
});

describe('what is checked before sending', () => {
  it('the name and the dependencia are required, and nothing is sent without them', async () => {
    const { onSubmit } = mostrar();
    await pulsar('Crear proyecto');
    expect(await screen.findByText('Elige o escribe la dependencia.')).toBeTruthy();
    expect(screen.getByLabelText(/^Nombre del proyecto/).getAttribute('aria-invalid')).toBe('true');
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('a description that is too long is refused', async () => {
    const { onSubmit } = mostrar();
    await escribir(/^Nombre del proyecto/, 'Portal');
    await escribir(/^Dependencia/, 'Secretaría nueva');
    const campo = screen.getByLabelText(/^Descripción/) as HTMLTextAreaElement;
    campo.removeAttribute('maxlength');
    await escribir(/^Descripción/, 'x'.repeat(4001));
    await pulsar('Crear proyecto');
    expect(
      await screen.findByText('La descripción no puede pasar de 4000 caracteres.'),
    ).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });
});

describe('what the API answers', () => {
  async function llenar() {
    await escribir(/^Nombre del proyecto/, 'Portal');
    await escribir(/^Dependencia/, 'Secretaría nueva');
  }

  it('a repeated name goes under the name', async () => {
    const { onSubmit } = mostrar();
    onSubmit.mockRejectedValue(
      new ApiError(409, 'nombre_duplicado', 'Ya existe un proyecto vigente con ese nombre.', {
        fields: { nombre: 'Ya existe un proyecto vigente con ese nombre.' },
      }),
    );
    await llenar();
    await pulsar('Crear proyecto');
    expect(await screen.findByText('Ya existe un proyecto vigente con ese nombre.')).toBeTruthy();
    expect(screen.getByLabelText(/^Nombre del proyecto/).getAttribute('aria-invalid')).toBe('true');
  });

  it('an area that is not of the dependencia goes under the area', async () => {
    const { onSubmit } = mostrar();
    onSubmit.mockRejectedValue(
      new ApiError(400, 'invalid_request', 'Revisa los datos.', {
        fields: { area: 'Esa área no es de la dependencia elegida.' },
      }),
    );
    await llenar();
    await pulsar('Crear proyecto');
    expect(await screen.findByText('Esa área no es de la dependencia elegida.')).toBeTruthy();
    expect(screen.getByLabelText(/^Área/).getAttribute('aria-invalid')).toBe('true');
  });

  it('an error that is not about a field is a notice at the top, and the form keeps what was typed', async () => {
    const { onSubmit } = mostrar();
    onSubmit.mockRejectedValue(
      new ApiError(500, 'internal_error', 'No se pudo completar la operación.'),
    );
    await llenar();
    await pulsar('Crear proyecto');
    expect((await screen.findByRole('alert')).textContent).toContain(
      'No se pudo completar la operación.',
    );
    expect((screen.getByLabelText(/^Nombre del proyecto/) as HTMLInputElement).value).toBe(
      'Portal',
    );
  });

  it('cannot be sent twice while it saves', async () => {
    const { onSubmit } = mostrar();
    let terminar!: () => void;
    onSubmit.mockImplementation(() => new Promise<void>((resolve) => (terminar = resolve)));
    await llenar();
    await pulsar('Crear proyecto');
    await pulsar('Crear proyecto');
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
