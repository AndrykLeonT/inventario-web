// The form of an aplicacion and of an API (HU-12): what each one asks, what it sends (the proyecto and the virtual
// server by their id, the catalog values as an id or as a new name), what is checked before sending and the messages
// of the API under their field. The API is a fake client that answers by route and by entity.
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import type { Sugerencia } from '@inventario/shared';
import { ApiError, type ApiClient } from '#lib/api/client.ts';
import ServicioForm from './ServicioForm.svelte';

const LISTAS: Record<string, Sugerencia[]> = {
  proyecto: [{ id: 7, valor: 'Sistema de becas' }],
  servidor_virtual: [{ id: 21, valor: 'vm-becas-01' }],
  criticidad: [{ id: 1, valor: 'Alta' }],
  despliegue: [{ id: 2, valor: 'Contenedores' }],
  tipo_componente: [{ id: 3, valor: 'Fullstack' }],
  arquitectura: [{ id: 4, valor: 'Monolito' }],
  estilo_api: [{ id: 5, valor: 'REST' }],
  lenguaje_framework: [{ id: null, valor: 'Node.js' }],
  servicio_consumible: [
    { id: 31, valor: 'API de becas · Sistema de becas' },
    { id: 32, valor: 'Portal · Sistema de becas' },
  ],
  base_datos: [{ id: 41, valor: 'BD de becas · Sistema de becas' }],
};

function fakeClient() {
  const get = vi.fn(async (path: string) => {
    const query = new URLSearchParams(path.slice(path.indexOf('?') + 1));
    if (path.startsWith('/sugerencias/parecido')) return { exacto: null, similares: [] };
    if (path.startsWith('/sugerencias?')) return LISTAS[query.get('entidad') ?? ''] ?? [];
    throw new Error(`Unexpected ${path}`);
  });
  return { cliente: { get } as unknown as ApiClient, get };
}

const escribir = (label: string | RegExp, value: string) =>
  fireEvent.input(screen.getByLabelText(label), { target: { value } });
const elegir = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const pulsar = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
/** Types in a field of the list and takes the option that it offers. */
async function escogerDeLaLista(label: RegExp, texto: string, opcion: string) {
  await escribir(label, texto);
  await fireEvent.click(await screen.findByRole('option', { name: opcion }));
}

function mostrar(tipo: 'aplicacion' | 'api') {
  const fake = fakeClient();
  const onSubmit = vi.fn(async () => {});
  const onCancel = vi.fn();
  render(ServicioForm, { tipo, onSubmit, onCancel, cliente: fake.cliente });
  return { ...fake, onSubmit, onCancel };
}

const requerido = (id: string) =>
  document.querySelector(`label[for="${id}"] [aria-hidden="true"]`) !== null;

describe('what each form asks', () => {
  it('the aplicacion: only the name and the proyecto are required, and it has its own fields', () => {
    mostrar('aplicacion');
    for (const label of [
      /^Nombre/,
      /^Proyecto/,
      /^Tipo de componente/,
      /^Arquitectura/,
      /^Despliegue/,
      /^Criticidad/,
      /^Lenguaje o framework/,
      /^Versión del lenguaje/,
      /^Repositorio/,
      /^¿Es propia\?/,
      /^Propietario o líder técnico/,
      /^Host o FQDN/,
      /^Servidor virtual/,
      /está activa/,
      /^Notas/,
    ]) {
      expect(screen.getByLabelText(label), String(label)).toBeTruthy();
    }
    expect(screen.queryByLabelText(/^Estilo de la API/)).toBeNull();
    expect(screen.queryByLabelText(/^Versión de la API/)).toBeNull();
    expect([requerido('nombre'), requerido('proyecto'), requerido('criticidad')]).toEqual([
      true,
      true,
      false,
    ]);
    expect(screen.getByRole('button', { name: 'Crear aplicación' })).toBeTruthy();
  });

  it('the API has its estilo and its version, and not what only an aplicacion has', () => {
    mostrar('api');
    expect(screen.getByLabelText(/^Estilo de la API/)).toBeTruthy();
    expect(screen.getByLabelText(/^Versión de la API/)).toBeTruthy();
    for (const label of [/^Tipo de componente/, /^Arquitectura/, /^¿Es propia\?/, /^Host o FQDN/]) {
      expect(screen.queryByLabelText(label), String(label)).toBeNull();
    }
    expect(screen.getByRole('button', { name: 'Crear API' })).toBeTruthy();
  });

  it('says that the virtual server stays empty for Serverless and PaaS', () => {
    mostrar('aplicacion');
    expect(screen.getByText('Déjalo vacío si es Serverless o PaaS.')).toBeTruthy();
  });
});

describe('what is sent', () => {
  it('only the name, the proyecto by its id and that it is active, when nothing else was filled', async () => {
    const { onSubmit } = mostrar('aplicacion');
    await escribir(/^Nombre/, '  Portal de becas ');
    await escogerDeLaLista(/^Proyecto/, 'Sis', 'Sistema de becas');
    await pulsar('Crear aplicación');
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit).toHaveBeenCalledWith({
      nombre: 'Portal de becas',
      proyectoId: 7,
      activo: true,
    });
  });

  it('everything of an aplicacion: ids of what was chosen, names of what was typed, «es propia» as Sí', async () => {
    const { onSubmit } = mostrar('aplicacion');
    await escribir(/^Nombre/, 'Portal de becas');
    await escogerDeLaLista(/^Proyecto/, 'Sis', 'Sistema de becas');
    await escogerDeLaLista(/^Tipo de componente/, 'Full', 'Fullstack');
    await escribir(/^Arquitectura/, ' Hexagonal ');
    await escogerDeLaLista(/^Despliegue/, 'Cont', 'Contenedores');
    await escogerDeLaLista(/^Criticidad/, 'Al', 'Alta');
    await escribir(/^Lenguaje o framework/, ' Node.js ');
    await escribir(/^Versión del lenguaje/, '20.1');
    await escribir(/^Repositorio/, 'grupo/repo');
    await elegir(/^¿Es propia\?/, 'si');
    await escribir(/^Propietario o líder técnico/, 'Ana');
    await escribir(/^Host o FQDN/, 'app.ejemplo.test');
    await escogerDeLaLista(/^Servidor virtual/, 'vm', 'vm-becas-01');
    await elegir(/está activa/, 'no');
    await escribir(/^Notas/, 'Revisar');
    await pulsar('Crear aplicación');
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit).toHaveBeenCalledWith({
      nombre: 'Portal de becas',
      proyectoId: 7,
      tipoComponente: { id: 3 },
      arquitectura: { nombre: 'Hexagonal' },
      despliegue: { id: 2 },
      criticidad: { id: 1 },
      lenguajeFramework: 'Node.js',
      versionLenguaje: '20.1',
      repositorio: 'grupo/repo',
      esPropia: true,
      propietario: 'Ana',
      hostFqdn: 'app.ejemplo.test',
      servidorVirtualId: 21,
      activo: false,
      notas: 'Revisar',
    });
  });

  it('«es propia» in No is sent as false, and left in «Sin definir» it is not sent', async () => {
    const { onSubmit } = mostrar('aplicacion');
    await escribir(/^Nombre/, 'Portal');
    await escogerDeLaLista(/^Proyecto/, 'Sis', 'Sistema de becas');
    await elegir(/^¿Es propia\?/, 'no');
    await pulsar('Crear aplicación');
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ esPropia: false }));
  });

  it('everything of an API', async () => {
    const { onSubmit } = mostrar('api');
    await escribir(/^Nombre/, 'API de becas');
    await escogerDeLaLista(/^Proyecto/, 'Sis', 'Sistema de becas');
    await escogerDeLaLista(/^Estilo de la API/, 'RE', 'REST');
    await escribir(/^Versión de la API/, ' v2 ');
    await escribir(/^Criticidad/, 'Media');
    await pulsar('Crear API');
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit).toHaveBeenCalledWith({
      nombre: 'API de becas',
      proyectoId: 7,
      estilo: { id: 5 },
      versionApi: 'v2',
      criticidad: { nombre: 'Media' },
      activo: true,
    });
  });

  it('no notice of a similar record is asked for the proyecto, the virtual server or the language', async () => {
    const { get } = mostrar('aplicacion');
    for (const label of [/^Proyecto/, /^Servidor virtual/, /^Lenguaje o framework/]) {
      await escribir(label, 'Algo');
      await fireEvent.blur(screen.getByLabelText(label));
    }
    await new Promise((r) => setTimeout(r, 300));
    expect(get.mock.calls.some(([path]) => String(path).startsWith('/sugerencias/parecido'))).toBe(
      false,
    );
  });
});

describe('what is checked before sending', () => {
  it('the name and the proyecto are required, and nothing is sent without them', async () => {
    const { onSubmit } = mostrar('api');
    await pulsar('Crear API');
    expect(await screen.findByText('Elige un proyecto de la lista.')).toBeTruthy();
    expect(screen.getByLabelText(/^Nombre/).getAttribute('aria-invalid')).toBe('true');
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('a proyecto that was typed and is not one of the list cannot be saved', async () => {
    const { onSubmit } = mostrar('aplicacion');
    await escribir(/^Nombre/, 'Portal');
    await escribir(/^Proyecto/, 'Uno que no existe');
    await pulsar('Crear aplicación');
    expect(await screen.findByText('Elige un proyecto de la lista.')).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('a virtual server that was typed and is not one of the list cannot be saved', async () => {
    const { onSubmit } = mostrar('aplicacion');
    await escribir(/^Nombre/, 'Portal');
    await escogerDeLaLista(/^Proyecto/, 'Sis', 'Sistema de becas');
    await escribir(/^Servidor virtual/, 'vm-que-no-existe');
    await pulsar('Crear aplicación');
    expect(await screen.findByText('Elige un servidor virtual de la lista.')).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('a text that is longer than its column is refused', async () => {
    const { onSubmit } = mostrar('aplicacion');
    await escribir(/^Nombre/, 'Portal');
    await escogerDeLaLista(/^Proyecto/, 'Sis', 'Sistema de becas');
    // the field stops the typing at its top, so the value is set past it
    const campo = screen.getByLabelText(/^Repositorio/) as HTMLInputElement;
    campo.removeAttribute('maxlength');
    await escribir(/^Repositorio/, 'r'.repeat(201));
    await pulsar('Crear aplicación');
    expect(
      await screen.findByText('El repositorio no puede pasar de 200 caracteres.'),
    ).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });
});

describe('the relations', () => {
  it('«Consume» and «Consulta» are in the form of an aplicacion and of an API, under «Relaciones»', () => {
    for (const tipo of ['aplicacion', 'api'] as const) {
      const { unmount } = render(ServicioForm, {
        tipo,
        onSubmit: vi.fn(),
        onCancel: vi.fn(),
        cliente: fakeClient().cliente,
      });
      expect(screen.getByRole('heading', { name: 'Relaciones' })).toBeTruthy();
      expect(screen.getByLabelText('Consume')).toBeTruthy();
      expect(screen.getByLabelText('Consulta')).toBeTruthy();
      unmount();
    }
  });

  it('send the ids of what was chosen, and nothing when nothing was', async () => {
    const { onSubmit } = mostrar('aplicacion');
    await escribir(/^Nombre/, 'Portal');
    await escogerDeLaLista(/^Proyecto/, 'Sis', 'Sistema de becas');
    await pulsar('Crear aplicación');
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit).toHaveBeenCalledWith(
      expect.not.objectContaining({ consume: expect.anything() }),
    );
    expect(onSubmit).toHaveBeenCalledWith(
      expect.not.objectContaining({ consulta: expect.anything() }),
    );
  });

  it('what was chosen goes as ids: the aplicaciones and APIs in «consume», the bases in «consulta»', async () => {
    const { onSubmit } = mostrar('api');
    await escribir(/^Nombre/, 'API nueva');
    await escogerDeLaLista(/^Proyecto/, 'Sis', 'Sistema de becas');
    await escogerDeLaLista(/^Consume/, 'a', 'API de becas · Sistema de becas');
    await escogerDeLaLista(/^Consume/, 'p', 'Portal · Sistema de becas');
    await escogerDeLaLista(/^Consulta/, 'b', 'BD de becas · Sistema de becas');
    await pulsar('Crear API');
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ consume: [31, 32], consulta: [41] }),
    );
  });

  it('a label that is taken off is not sent', async () => {
    const { onSubmit } = mostrar('aplicacion');
    await escribir(/^Nombre/, 'Portal');
    await escogerDeLaLista(/^Proyecto/, 'Sis', 'Sistema de becas');
    await escogerDeLaLista(/^Consume/, 'a', 'API de becas · Sistema de becas');
    await fireEvent.click(
      screen.getByRole('button', { name: 'Quitar API de becas · Sistema de becas' }),
    );
    await pulsar('Crear aplicación');
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit).toHaveBeenCalledWith(
      expect.not.objectContaining({ consume: expect.anything() }),
    );
  });

  it('the message of the API goes under «Consume» or «Consulta»', async () => {
    const { onSubmit } = mostrar('aplicacion');
    onSubmit.mockRejectedValue(
      new ApiError(400, 'invalid_request', 'Hay datos que no son válidos.', {
        fields: { consume: 'Elige aplicaciones o APIs que existan.' },
      }),
    );
    await escribir(/^Nombre/, 'Portal');
    await escogerDeLaLista(/^Proyecto/, 'Sis', 'Sistema de becas');
    await pulsar('Crear aplicación');
    expect(await screen.findByText('Elige aplicaciones o APIs que existan.')).toBeTruthy();
  });
});

describe('what the API answers', () => {
  async function llenar(tipo: 'aplicacion' | 'api') {
    await escribir(/^Nombre/, 'Portal');
    await escogerDeLaLista(/^Proyecto/, 'Sis', 'Sistema de becas');
    return tipo;
  }

  it('a repeated name goes under the name', async () => {
    const { onSubmit } = mostrar('aplicacion');
    const mensaje = 'Ya existe una aplicación vigente con ese nombre en ese proyecto.';
    onSubmit.mockRejectedValue(
      new ApiError(409, 'nombre_duplicado', mensaje, { fields: { nombre: mensaje } }),
    );
    await llenar('aplicacion');
    await pulsar('Crear aplicación');
    expect(await screen.findByText(mensaje)).toBeTruthy();
    expect(screen.getByLabelText(/^Nombre/).getAttribute('aria-invalid')).toBe('true');
  });

  it('a catalog value that is inactive goes under its field', async () => {
    const { onSubmit } = mostrar('api');
    onSubmit.mockRejectedValue(
      new ApiError(400, 'invalid_request', 'Hay datos que no son válidos.', {
        fields: { estilo: 'Ese estilo está desactivado.' },
      }),
    );
    await llenar('api');
    await pulsar('Crear API');
    expect(await screen.findByText('Ese estilo está desactivado.')).toBeTruthy();
    expect(screen.getByLabelText(/^Estilo de la API/).getAttribute('aria-invalid')).toBe('true');
  });

  it('an error that is not about a field is a notice at the top, and the form keeps what was typed', async () => {
    const { onSubmit } = mostrar('aplicacion');
    onSubmit.mockRejectedValue(
      new ApiError(500, 'internal_error', 'No se pudo completar la operación.'),
    );
    await llenar('aplicacion');
    await pulsar('Crear aplicación');
    expect((await screen.findByRole('alert')).textContent).toContain(
      'No se pudo completar la operación.',
    );
    expect((screen.getByLabelText(/^Nombre/) as HTMLInputElement).value).toBe('Portal');
  });

  it('cannot be sent twice while it saves', async () => {
    const { onSubmit } = mostrar('aplicacion');
    let terminar!: () => void;
    onSubmit.mockImplementation(() => new Promise<void>((resolve) => (terminar = resolve)));
    await llenar('aplicacion');
    await pulsar('Crear aplicación');
    await pulsar('Crear aplicación');
    expect(onSubmit).toHaveBeenCalledTimes(1);
    terminar();
  });

  it('«Cancelar» goes back without saving', async () => {
    const { onSubmit, onCancel } = mostrar('api');
    await pulsar('Cancelar');
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
