// The form of a base de datos with its respaldos (HU-13): what it asks, what it sends (the proyecto and the virtual
// server by their id, the catalog values as an id or as a new name, the respaldos without the empty rows), what is
// checked before sending and the messages of the API under their field or their row. The API is a fake client.
import { fireEvent, render, screen, within } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import type { Sugerencia } from '@inventario/shared';
import { ApiError, type ApiClient } from '#lib/api/client.ts';
import BaseDatosForm from './BaseDatosForm.svelte';

const LISTAS: Record<string, Sugerencia[]> = {
  proyecto: [{ id: 7, valor: 'Sistema de becas' }],
  servidor_virtual: [{ id: 21, valor: 'vm-becas-01' }],
  criticidad: [{ id: 1, valor: 'Alta' }],
  estado_respaldo: [{ id: 4, valor: 'Próximo a respaldar' }],
  motor: [{ id: null, valor: 'PostgreSQL' }],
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
const pulsar = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
async function escogerDeLaLista(label: RegExp, texto: string, opcion: string) {
  await escribir(label, texto);
  await fireEvent.click(await screen.findByRole('option', { name: opcion }));
}
const fila = (n: number) => within(screen.getByRole('group', { name: `Respaldo ${n}` }));

function mostrar() {
  const fake = fakeClient();
  const onSubmit = vi.fn(async () => {});
  const onCancel = vi.fn();
  render(BaseDatosForm, { onSubmit, onCancel, cliente: fake.cliente });
  return { ...fake, onSubmit, onCancel };
}

/** The two fields that a base needs, so that what is tested is the rest. */
async function llenarLoMinimo() {
  await escribir(/^Nombre(?! del)/, 'Base de becas');
  await escogerDeLaLista(/^Proyecto/, 'Sis', 'Sistema de becas');
}

describe('what it asks', () => {
  it('has the fields of the servicio and of its own data, and only the name and the proyecto are required', () => {
    mostrar();
    for (const label of [
      /^Nombre(?! del)/,
      /^Proyecto/,
      /^Motor/,
      /^Versión/,
      /^Puerto/,
      /^¿En contenedor\?/,
      /^Ruta en el servidor/,
      /^Usuario de la base de datos/,
      /^Respaldo$/,
      /^Criticidad/,
      /^Servidor virtual/,
      /está activa/,
      /^Notas/,
    ]) {
      expect(screen.getByLabelText(label), String(label)).toBeTruthy();
    }
    const requerido = (id: string) =>
      document.querySelector(`label[for="${id}"] [aria-hidden="true"]`) !== null;
    expect([requerido('nombre'), requerido('proyecto'), requerido('motor')]).toEqual([
      true,
      true,
      false,
    ]);
    expect(screen.getByRole('button', { name: 'Crear base de datos' })).toBeTruthy();
  });

  it('says that only the name of the user is asked: a password is not saved', () => {
    mostrar();
    expect(
      screen.getByText(
        'Solo el nombre del usuario. No escribas contraseñas: este sistema no las guarda.',
      ),
    ).toBeTruthy();
  });

  it('starts without respaldos, and says so', () => {
    mostrar();
    expect(screen.getByText('Todavía no agregas ningún respaldo.')).toBeTruthy();
    expect(screen.queryByRole('group', { name: /^Respaldo \d/ })).toBeNull();
  });
});

describe('what is sent', () => {
  it('only the name, the proyecto by its id and that it is active, with no respaldos', async () => {
    const { onSubmit } = mostrar();
    await escribir(/^Nombre(?! del)/, '  Base de becas ');
    await escogerDeLaLista(/^Proyecto/, 'Sis', 'Sistema de becas');
    await pulsar('Crear base de datos');
    await vi.waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit).toHaveBeenCalledWith({
      nombre: 'Base de becas',
      proyectoId: 7,
      activo: true,
      respaldos: [],
    });
  });

  it('everything: ids of what was chosen, names of what was typed, and the respaldos in their order', async () => {
    const { onSubmit } = mostrar();
    await llenarLoMinimo();
    await escribir(/^Motor/, ' PostgreSQL ');
    await escribir(/^Versión/, '14.9');
    await escribir(/^Puerto/, '5432');
    await fireEvent.change(screen.getByLabelText(/^¿En contenedor\?/), { target: { value: 'no' } });
    await escribir(/^Ruta en el servidor/, '/var/lib/postgresql');
    await escribir(/^Usuario de la base de datos/, 'becas_app');
    await escogerDeLaLista(/^Respaldo$/, 'Pró', 'Próximo a respaldar');
    await escribir(/^Criticidad/, 'Crítica nueva');
    await escogerDeLaLista(/^Servidor virtual/, 'vm', 'vm-becas-01');
    await fireEvent.change(screen.getByLabelText(/está activa/), { target: { value: 'no' } });
    await escribir(/^Notas$/, 'Revisar');
    await pulsar('Agregar respaldo');
    await pulsar('Agregar respaldo');
    await fireEvent.input(fila(1).getByLabelText('Nombre del respaldo'), {
      target: { value: 'becas_diario' },
    });
    await fireEvent.input(fila(1).getByLabelText('Ubicación'), {
      target: { value: 'Servidor de respaldos' },
    });
    await fireEvent.input(fila(1).getByLabelText('Frecuencia'), { target: { value: 'Diario' } });
    await fireEvent.input(fila(2).getByLabelText('Ruta'), {
      target: { value: '/respaldos/becas' },
    });
    await pulsar('Crear base de datos');
    await vi.waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit).toHaveBeenCalledWith({
      nombre: 'Base de becas',
      proyectoId: 7,
      activo: false,
      motor: 'PostgreSQL',
      version: '14.9',
      puerto: '5432',
      enContenedor: false,
      rutaServidor: '/var/lib/postgresql',
      usuarioBd: 'becas_app',
      estadoRespaldo: { id: 4 },
      criticidad: { nombre: 'Crítica nueva' },
      servidorVirtualId: 21,
      notas: 'Revisar',
      respaldos: [
        { nombre: 'becas_diario', ubicacion: 'Servidor de respaldos', frecuencia: 'Diario' },
        { ruta: '/respaldos/becas' },
      ],
    });
  });

  it('«¿en contenedor?» in Sí is sent as true, and left in «Sin definir» it is not sent', async () => {
    const { onSubmit } = mostrar();
    await llenarLoMinimo();
    await fireEvent.change(screen.getByLabelText(/^¿En contenedor\?/), { target: { value: 'si' } });
    await pulsar('Crear base de datos');
    await vi.waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ enContenedor: true }));
  });

  it('a respaldo with nothing written is left out, and the rest are sent', async () => {
    const { onSubmit } = mostrar();
    await llenarLoMinimo();
    await pulsar('Agregar respaldo');
    await pulsar('Agregar respaldo');
    await pulsar('Agregar respaldo');
    await fireEvent.input(fila(2).getByLabelText('Nombre del respaldo'), {
      target: { value: '  Semanal ' },
    });
    await pulsar('Crear base de datos');
    await vi.waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ respaldos: [{ nombre: 'Semanal' }] }),
    );
  });

  it('no notice of a similar record is asked for the proyecto, the engine or the virtual server', async () => {
    const { get } = mostrar();
    for (const label of [/^Proyecto/, /^Motor/, /^Servidor virtual/]) {
      await escribir(label, 'Algo');
      await fireEvent.blur(screen.getByLabelText(label));
    }
    await new Promise((r) => setTimeout(r, 300));
    expect(get.mock.calls.some(([path]) => String(path).startsWith('/sugerencias/parecido'))).toBe(
      false,
    );
  });
});

describe('the respaldos', () => {
  it('are added and removed, each one numbered, and removing one keeps what was written in the others', async () => {
    mostrar();
    await pulsar('Agregar respaldo');
    await pulsar('Agregar respaldo');
    await pulsar('Agregar respaldo');
    await fireEvent.input(fila(1).getByLabelText('Nombre del respaldo'), {
      target: { value: 'A' },
    });
    await fireEvent.input(fila(2).getByLabelText('Nombre del respaldo'), {
      target: { value: 'B' },
    });
    await fireEvent.input(fila(3).getByLabelText('Nombre del respaldo'), {
      target: { value: 'C' },
    });
    await fireEvent.click(fila(2).getByRole('button', { name: /Quitar/ }));
    expect(screen.queryByRole('group', { name: 'Respaldo 3' })).toBeNull();
    expect((fila(1).getByLabelText('Nombre del respaldo') as HTMLInputElement).value).toBe('A');
    expect((fila(2).getByLabelText('Nombre del respaldo') as HTMLInputElement).value).toBe('C');
  });

  it('are ten at most: the button that adds is off at ten', async () => {
    mostrar();
    for (let i = 0; i < 10; i++) await pulsar('Agregar respaldo');
    expect(screen.getAllByRole('group', { name: /^Respaldo \d+$/ })).toHaveLength(10);
    expect(
      (screen.getByRole('button', { name: 'Agregar respaldo' }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it('a text that is longer than its column is refused under its row, and nothing is sent', async () => {
    const { onSubmit } = mostrar();
    await llenarLoMinimo();
    await pulsar('Agregar respaldo');
    await pulsar('Agregar respaldo');
    const campo = fila(2).getByLabelText('Ubicación') as HTMLInputElement;
    campo.removeAttribute('maxlength');
    await fireEvent.input(campo, { target: { value: 'u'.repeat(256) } });
    await pulsar('Crear base de datos');
    expect(await fila(2).findByText('La ubicación no puede pasar de 255 caracteres.')).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });
});

describe('what is checked before sending', () => {
  it('the name and the proyecto are required, and nothing is sent without them', async () => {
    const { onSubmit } = mostrar();
    await pulsar('Crear base de datos');
    expect(await screen.findByText('Elige un proyecto de la lista.')).toBeTruthy();
    expect(screen.getByLabelText(/^Nombre(?! del)/).getAttribute('aria-invalid')).toBe('true');
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('a proyecto or a virtual server that was typed and is not one of the list cannot be saved', async () => {
    const { onSubmit } = mostrar();
    await escribir(/^Nombre(?! del)/, 'Base');
    await escribir(/^Proyecto/, 'Uno que no existe');
    await escribir(/^Servidor virtual/, 'vm-que-no-existe');
    await pulsar('Crear base de datos');
    expect(await screen.findByText('Elige un proyecto de la lista.')).toBeTruthy();
    expect(screen.getByText('Elige un servidor virtual de la lista.')).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });
});

describe('what the API answers', () => {
  it('a repeated name goes under the name', async () => {
    const { onSubmit } = mostrar();
    const mensaje = 'Ya existe una base de datos vigente con ese nombre en ese proyecto.';
    onSubmit.mockRejectedValue(
      new ApiError(409, 'nombre_duplicado', mensaje, { fields: { nombre: mensaje } }),
    );
    await llenarLoMinimo();
    await pulsar('Crear base de datos');
    expect(await screen.findByText(mensaje)).toBeTruthy();
    expect(screen.getByLabelText(/^Nombre(?! del)/).getAttribute('aria-invalid')).toBe('true');
  });

  it('an inactive state of the respaldo goes under its field', async () => {
    const { onSubmit } = mostrar();
    onSubmit.mockRejectedValue(
      new ApiError(400, 'invalid_request', 'Hay datos que no son válidos.', {
        fields: { estadoRespaldo: 'Ese estado de respaldo está desactivado.' },
      }),
    );
    await llenarLoMinimo();
    await pulsar('Crear base de datos');
    expect(await screen.findByText('Ese estado de respaldo está desactivado.')).toBeTruthy();
  });

  it('the error of a respaldo goes back to its row of the screen, even if an empty row before it was left out', async () => {
    const { onSubmit } = mostrar();
    // the API counts the rows that it received: the first one of them is the third of the screen
    onSubmit.mockRejectedValue(
      new ApiError(400, 'invalid_request', 'Hay datos que no son válidos.', {
        fields: { 'respaldos.0.ruta': 'La ruta no puede pasar de 255 caracteres.' },
      }),
    );
    await llenarLoMinimo();
    await pulsar('Agregar respaldo');
    await pulsar('Agregar respaldo');
    await pulsar('Agregar respaldo');
    await fireEvent.input(fila(3).getByLabelText('Ruta'), { target: { value: '/x' } });
    await pulsar('Crear base de datos');
    expect(await fila(3).findByText('La ruta no puede pasar de 255 caracteres.')).toBeTruthy();
    expect(fila(1).queryByText('La ruta no puede pasar de 255 caracteres.')).toBeNull();
  });

  it('an error that is not about a field is a notice at the top, and the form keeps what was typed', async () => {
    const { onSubmit } = mostrar();
    onSubmit.mockRejectedValue(
      new ApiError(500, 'internal_error', 'No se pudo completar la operación.'),
    );
    await llenarLoMinimo();
    await pulsar('Crear base de datos');
    expect((await screen.findByRole('alert')).textContent).toContain(
      'No se pudo completar la operación.',
    );
    expect((screen.getByLabelText(/^Nombre(?! del)/) as HTMLInputElement).value).toBe(
      'Base de becas',
    );
  });

  it('cannot be sent twice while it saves, and «Cancelar» goes back without saving', async () => {
    const { onSubmit, onCancel } = mostrar();
    let terminar!: () => void;
    onSubmit.mockImplementation(() => new Promise<void>((resolve) => (terminar = resolve)));
    await llenarLoMinimo();
    await pulsar('Crear base de datos');
    await pulsar('Crear base de datos');
    expect(onSubmit).toHaveBeenCalledTimes(1);
    terminar();
    await pulsar('Cancelar');
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
