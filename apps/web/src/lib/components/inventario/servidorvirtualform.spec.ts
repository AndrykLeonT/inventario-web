// The form of a servidor virtual (HU-10): what it asks, what it sends, the values that come written, that the host and the
// IP can only be ones of the list, and the messages of the API under their field. The API is a fake client.
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import type { Sugerencia } from '@inventario/shared';
import { ApiError, type ApiClient } from '#lib/api/client.ts';
import ServidorVirtualForm from './ServidorVirtualForm.svelte';

const HOST_1: Sugerencia = { id: 5, valor: 'host-01.ejemplo.test' };
const IP_1: Sugerencia = { id: 31, valor: '10.9.1.10' };
const SO_1: Sugerencia = { id: 8, valor: 'Ubuntu 22.04' };

/** What each list offers, by the entity of the request. */
function fakeClient() {
  const porEntidad: Record<string, Sugerencia[]> = {
    host_fisico: [HOST_1],
    ip_para_servidor_virtual: [IP_1],
    sistema_operativo: [SO_1],
    version_docker: [],
    version_compose: [],
  };
  const get = vi.fn(async (path: string) => {
    if (path.startsWith('/sugerencias/parecido')) return { exacto: null, similares: [] };
    if (path.startsWith('/sugerencias?')) {
      const entidad = new URL(path, 'http://x').searchParams.get('entidad') ?? '';
      return porEntidad[entidad] ?? [];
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
const valor = (label: string | RegExp) => (screen.getByLabelText(label) as HTMLInputElement).value;

/** Types in a field with suggestions and chooses the option that comes. */
async function elegirSugerencia(label: string | RegExp, texto: string, opcion: string) {
  await escribir(label, texto);
  await fireEvent.click(await screen.findByRole('option', { name: opcion }));
}

function mostrar() {
  const fake = fakeClient();
  const onSubmit = vi.fn(async () => {});
  const onCancel = vi.fn();
  render(ServidorVirtualForm, { onSubmit, onCancel, cliente: fake.cliente });
  return { ...fake, onSubmit, onCancel };
}

/** The two things that are required. */
async function llenarMinimo() {
  await escribir(/^Nombre/, ' vm-web-01 ');
  await elegirSugerencia(/^Host físico/, 'host', 'host-01.ejemplo.test');
}

describe('what the form asks', () => {
  it('all its fields, and only the name and the host are required', () => {
    mostrar();
    for (const label of [
      /^Nombre/,
      /^Host físico/,
      /^IP/,
      /^CPU/,
      /^Memoria/,
      /^Número de discos/,
      /^Espacio en disco/,
      /^Sistema operativo/,
      /^Versión de Docker$/,
      /^Versión de Docker Compose/,
      /está activo/,
      /^Notas/,
      /Migrar a nube/,
      /Convertir a contenedor/,
    ]) {
      expect(screen.getByLabelText(label)).toBeTruthy();
    }
    // The asterisk of a required field is in its label
    const requerido = (id: string) =>
      document.querySelector(`label[for="${id}"] [aria-hidden="true"]`) !== null;
    expect([requerido('nombre'), requerido('host'), requerido('ip'), requerido('cpu')]).toEqual([
      true,
      true,
      false,
      false,
    ]);
    expect(screen.getByRole('button', { name: 'Crear servidor virtual' })).toBeTruthy();
  });

  it('brings Docker and Docker Compose written, and the two flags in No', () => {
    mostrar();
    expect(valor(/^Versión de Docker$/)).toBe('20.10.18');
    expect(valor(/^Versión de Docker Compose/)).toBe('2.11.0');
    expect((screen.getByLabelText(/Migrar a nube/) as HTMLInputElement).checked).toBe(false);
    expect((screen.getByLabelText(/Convertir a contenedor/) as HTMLInputElement).checked).toBe(
      false,
    );
  });

  it('says that only free IP of the type servidor virtual are offered', () => {
    mostrar();
    expect(screen.getByText('Solo se sugieren IP libres de tipo servidor virtual.')).toBeTruthy();
  });
});

describe('what is sent', () => {
  it('the name, the host by its id, the usual versions by their name and the flags in No', async () => {
    const { onSubmit } = mostrar();
    await llenarMinimo();
    await pulsar('Crear servidor virtual');
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit).toHaveBeenCalledWith({
      nombre: 'vm-web-01',
      hostFisicoId: 5,
      versionDocker: { nombre: '20.10.18' },
      versionCompose: { nombre: '2.11.0' },
      migrarNube: false,
      convertirContenedor: false,
      activo: true,
    });
  });

  it('what was cleared is left out', async () => {
    const { onSubmit } = mostrar();
    await llenarMinimo();
    await escribir(/^Versión de Docker$/, '');
    await escribir(/^Versión de Docker Compose/, '');
    await pulsar('Crear servidor virtual');
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit).toHaveBeenCalledWith({
      nombre: 'vm-web-01',
      hostFisicoId: 5,
      migrarNube: false,
      convertirContenedor: false,
      activo: true,
    });
  });

  it('everything that was filled: numbers as numbers, the IP and the system by id, a new version by name', async () => {
    const { onSubmit } = mostrar();
    await llenarMinimo();
    await elegirSugerencia(/^IP/, '10.9', '10.9.1.10');
    await escribir(/^CPU/, '8');
    await escribir(/^Memoria/, '16.5');
    await escribir(/^Número de discos/, '0');
    await escribir(/^Espacio en disco/, '500');
    await elegirSugerencia(/^Sistema operativo/, 'ubu', 'Ubuntu 22.04');
    await escribir(/^Versión de Docker$/, ' 24.0.1 ');
    await fireEvent.click(screen.getByLabelText(/Migrar a nube/));
    await fireEvent.click(screen.getByLabelText(/Convertir a contenedor/));
    await elegir(/está activo/, 'no');
    await escribir(/^Notas/, 'Revisar');
    await pulsar('Crear servidor virtual');
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit).toHaveBeenCalledWith({
      nombre: 'vm-web-01',
      hostFisicoId: 5,
      ipId: 31,
      cpu: 8,
      memoriaGb: 16.5,
      numDiscos: 0,
      espacioDiscoGb: 500,
      sistemaOperativo: { id: 8 },
      versionDocker: { nombre: '24.0.1' },
      versionCompose: { nombre: '2.11.0' },
      migrarNube: true,
      convertirContenedor: true,
      activo: false,
      notas: 'Revisar',
    });
  });

  it('no notice of a similar record is asked for the IP', async () => {
    const { get } = mostrar();
    await escribir(/^IP/, '10.9.1.10');
    await fireEvent.blur(screen.getByLabelText(/^IP/));
    await new Promise((r) => setTimeout(r, 20));
    const parecidos = get.mock.calls
      .map(([path]) => String(path))
      .filter((path) => path.startsWith('/sugerencias/parecido'));
    expect(parecidos.some((path) => path.includes('ip_para_servidor_virtual'))).toBe(false);
  });
});

describe('what is checked before sending', () => {
  it('the name and the host are required, and nothing is sent without them', async () => {
    const { onSubmit } = mostrar();
    await pulsar('Crear servidor virtual');
    expect(await screen.findByText('Escribe el nombre.')).toBeTruthy();
    expect(screen.getByText('Elige un host físico de la lista.')).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('a host that was written and is not one of the list is refused', async () => {
    const { onSubmit } = mostrar();
    await escribir(/^Nombre/, 'vm-web-01');
    await escribir(/^Host físico/, 'uno que no existe');
    await pulsar('Crear servidor virtual');
    expect(await screen.findByText('Elige un host físico de la lista.')).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('an IP that was written and is not one of the list is refused', async () => {
    const { onSubmit } = mostrar();
    await llenarMinimo();
    await escribir(/^IP/, '10.77.7.7');
    await pulsar('Crear servidor virtual');
    expect(await screen.findByText('Elige una IP de la lista.')).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it.each([
    [/^CPU/, '0', 'La CPU debe ser mayor que 0.'],
    [/^CPU/, '2.5', 'La CPU debe ser un número entero.'],
    [/^CPU/, 'ocho', 'La CPU debe ser un número entero.'],
    [/^Memoria/, '0', 'La memoria debe ser mayor que 0.'],
    [/^Memoria/, '16.555', 'La memoria admite hasta dos decimales.'],
    [/^Memoria/, '16,5', 'La memoria debe ser un número, por ejemplo 16 o 16.5.'],
    [/^Memoria/, '-4', 'La memoria debe ser un número, por ejemplo 16 o 16.5.'],
    [/^Número de discos/, '1.5', 'El número de discos debe ser un número entero.'],
    [/^Espacio en disco/, '0', 'El espacio debe ser mayor que 0.'],
    [/^Espacio en disco/, '0.001', 'El espacio admite hasta dos decimales.'],
  ])('%s with «%s» is refused: %s', async (label, texto, mensaje) => {
    const { onSubmit } = mostrar();
    await llenarMinimo();
    await escribir(label, texto);
    await pulsar('Crear servidor virtual');
    expect(await screen.findByText(mensaje)).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('zero discs is a valid number', async () => {
    const { onSubmit } = mostrar();
    await llenarMinimo();
    await escribir(/^Número de discos/, '0');
    await pulsar('Crear servidor virtual');
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
  });
});

describe('what the API answers', () => {
  it.each([
    ['ipId', /^IP/, 'Esa IP ya está asignada a otro servidor virtual.'],
    ['nombre', /^Nombre/, 'Ya existe un servidor virtual vigente con ese nombre.'],
    ['hostFisicoId', /^Host físico/, 'Elige un host físico que exista.'],
    ['versionDocker', /^Versión de Docker$/, 'Esa versión de Docker está desactivada.'],
  ])('the message of «%s» goes under that field', async (campo, label, mensaje) => {
    const { onSubmit } = mostrar();
    onSubmit.mockRejectedValue(
      new ApiError(409, 'nombre_duplicado', mensaje, { fields: { [campo]: mensaje } }),
    );
    await llenarMinimo();
    await pulsar('Crear servidor virtual');
    expect(await screen.findByText(mensaje)).toBeTruthy();
    expect(screen.getByLabelText(label).getAttribute('aria-invalid')).toBe('true');
  });

  it('an error that is not about a field is a notice at the top, and the form keeps what was typed', async () => {
    const { onSubmit } = mostrar();
    onSubmit.mockRejectedValue(
      new ApiError(500, 'internal_error', 'No se pudo completar la operación.'),
    );
    await llenarMinimo();
    await pulsar('Crear servidor virtual');
    expect((await screen.findByRole('alert')).textContent).toContain(
      'No se pudo completar la operación.',
    );
    expect(valor(/^Nombre/)).toBe(' vm-web-01 ');
  });

  it('cannot be sent twice while it saves', async () => {
    const { onSubmit } = mostrar();
    let terminar!: () => void;
    onSubmit.mockImplementation(() => new Promise<void>((resolve) => (terminar = resolve)));
    await llenarMinimo();
    await pulsar('Crear servidor virtual');
    await pulsar('Crear servidor virtual');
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
