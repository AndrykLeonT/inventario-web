// The forms of the infrastructure when they edit (HU-49, D-131): given `inicial` they start with the values of the
// record, do not ask «¿…activo?» (Activar o Inactivar changes it), say «Guardar cambios», and what they send is what the
// alta sends. The API is a fake client.
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import type { Component } from 'svelte';
import { describe, expect, it, vi } from 'vitest';
import type { ValoresEdicion } from '@inventario/shared';
import { ApiError, type ApiClient } from '#lib/api/client.ts';
import BaseDatosForm from './BaseDatosForm.svelte';
import HostForm from './HostForm.svelte';
import IpForm from './IpForm.svelte';
import ProyectoForm from './ProyectoForm.svelte';
import RedVlanForm from './RedVlanForm.svelte';
import ServicioForm from './ServicioForm.svelte';
import ServidorVirtualForm from './ServidorVirtualForm.svelte';

const cliente = {
  get: vi.fn(async (path: string) =>
    path.startsWith('/sugerencias/parecido') ? { exacto: null, similares: [] } : [],
  ),
} as unknown as ApiClient;

interface Caso {
  nombre: string;
  // The nine forms have different props: what they share is what is tested here
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  Formulario: Component<any>;
  props: Record<string, unknown>;
  inicial: ValoresEdicion;
  /** What the form shows in its fields. */
  campos: [RegExp, string][];
  /** What it sends when nothing was changed. */
  envia: Record<string, unknown>;
}

const CASOS: Caso[] = [
  {
    nombre: 'red',
    Formulario: RedVlanForm,
    props: { entidad: 'red' },
    inicial: {
      nombre: 'Red núcleo',
      forti: { id: 5, valor: 'Forti núcleo' },
      descripcion: 'La red de servidores',
      segmentoCidr: '10.0.0.0/16',
      notas: 'Una nota',
    },
    campos: [
      [/^Nombre/, 'Red núcleo'],
      [/^Forti/, 'Forti núcleo'],
      [/^Descripción/, 'La red de servidores'],
      [/^Segmento/, '10.0.0.0/16'],
      [/^Notas/, 'Una nota'],
    ],
    envia: {
      nombre: 'Red núcleo',
      forti: { id: 5 },
      descripcion: 'La red de servidores',
      segmentoCidr: '10.0.0.0/16',
      notas: 'Una nota',
    },
  },
  {
    nombre: 'vlan',
    Formulario: RedVlanForm,
    props: { entidad: 'vlan' },
    inicial: {
      nombre: 'VLAN 10',
      forti: { id: 5, valor: 'Forti núcleo' },
      redId: { id: 2, valor: 'Red núcleo' },
      puertaEnlace: '10.0.0.1',
      notas: null,
    },
    campos: [
      [/^Nombre/, 'VLAN 10'],
      [/^Red/, 'Red núcleo'],
      [/^Puerta/, '10.0.0.1'],
    ],
    envia: { nombre: 'VLAN 10', forti: { id: 5 }, redId: 2, puertaEnlace: '10.0.0.1' },
  },
  {
    nombre: 'ip',
    Formulario: IpForm,
    props: {},
    inicial: {
      direccion: '10.0.0.9',
      vlanId: { id: 3, valor: 'Servidores' },
      nombre: 'Base de datos',
      tipoAsignacion: { id: 2, valor: 'Servidor virtual' },
      notas: 'Una nota',
    },
    campos: [
      [/^Dirección/, '10.0.0.9'],
      [/^VLAN/, 'Servidores'],
      [/^Nombre/, 'Base de datos'],
      [/^Tipo/, 'Servidor virtual'],
      [/^Notas/, 'Una nota'],
    ],
    envia: { direccion: '10.0.0.9', vlanId: 3, nombre: 'Base de datos', notas: 'Una nota' },
  },
  {
    nombre: 'host físico',
    Formulario: HostForm,
    props: {},
    inicial: {
      nombre: 'host-01.ejemplo.test',
      descripcion: 'Para bases',
      ipId: { id: 31, valor: '10.9.1.10' },
      ubicacion: 'Rack 4',
      notas: null,
    },
    campos: [
      [/^Nombre/, 'host-01.ejemplo.test'],
      [/^IP/, '10.9.1.10'],
      [/^Ubicación/, 'Rack 4'],
    ],
    envia: {
      nombre: 'host-01.ejemplo.test',
      descripcion: 'Para bases',
      ipId: 31,
      ubicacion: 'Rack 4',
    },
  },
  {
    nombre: 'servidor virtual',
    Formulario: ServidorVirtualForm,
    props: {},
    inicial: {
      nombre: 'vm-db-01',
      cpu: 4,
      memoriaGb: 16.5,
      numDiscos: 2,
      espacioDiscoGb: 500,
      sistemaOperativo: { id: 7, valor: 'Rocky Linux 9' },
      versionDocker: null,
      versionCompose: { id: 9, valor: '2.20.0' },
      hostFisicoId: { id: 4, valor: 'host-01' },
      ipId: null,
      migrarNube: true,
      convertirContenedor: false,
      notas: null,
    },
    campos: [
      [/^Nombre/, 'vm-db-01'],
      [/^CPU/, '4'],
      [/^Memoria/, '16.5'],
      [/^Host/, 'host-01'],
      [/^Sistema operativo/, 'Rocky Linux 9'],
    ],
    envia: {
      nombre: 'vm-db-01',
      cpu: 4,
      memoriaGb: 16.5,
      numDiscos: 2,
      espacioDiscoGb: 500,
      sistemaOperativo: { id: 7 },
      versionCompose: { id: 9 },
      hostFisicoId: 4,
      migrarNube: true,
      convertirContenedor: false,
    },
  },
  {
    nombre: 'proyecto',
    Formulario: ProyectoForm,
    props: {},
    inicial: {
      nombre: 'Becas',
      descripcion: 'Sistema de becas',
      dependencia: { id: 3, valor: 'Educación' },
      area: { id: 8, valor: 'Sistemas' },
      notas: null,
    },
    campos: [
      [/^Nombre del proyecto/, 'Becas'],
      [/^Dependencia/, 'Educación'],
      [/^Área/, 'Sistemas'],
      [/^Descripción/, 'Sistema de becas'],
    ],
    envia: {
      nombre: 'Becas',
      descripcion: 'Sistema de becas',
      dependencia: { id: 3 },
      area: { id: 8 },
    },
  },
  {
    nombre: 'aplicación',
    Formulario: ServicioForm,
    props: { tipo: 'aplicacion' },
    inicial: {
      nombre: 'Portal',
      proyectoId: { id: 4, valor: 'Becas' },
      criticidad: { id: 2, valor: 'Alta' },
      tipoComponente: { id: 5, valor: 'Web' },
      esPropia: false,
      hostFqdn: 'portal.ejemplo.test',
      servidorVirtualId: { id: 9, valor: 'vm-01' },
      consume: [{ id: 21, valor: 'API de pagos · Becas' }],
      consulta: [{ id: 22, valor: 'BD becas · Becas' }],
      notas: null,
    },
    campos: [
      [/^Nombre/, 'Portal'],
      [/^Proyecto/, 'Becas'],
      [/^Criticidad/, 'Alta'],
      [/^Tipo de componente/, 'Web'],
      [/^Host o FQDN/, 'portal.ejemplo.test'],
      [/^Servidor virtual/, 'vm-01'],
    ],
    envia: {
      nombre: 'Portal',
      proyectoId: 4,
      criticidad: { id: 2 },
      tipoComponente: { id: 5 },
      esPropia: false,
      hostFqdn: 'portal.ejemplo.test',
      servidorVirtualId: 9,
      consume: [21],
      consulta: [22],
    },
  },
  {
    nombre: 'API',
    Formulario: ServicioForm,
    props: { tipo: 'api' },
    inicial: {
      nombre: 'API de pagos',
      proyectoId: { id: 4, valor: 'Becas' },
      estilo: { id: 1, valor: 'REST' },
      versionApi: 'v2',
      consume: [],
      consulta: [],
      notas: null,
    },
    campos: [
      [/^Nombre/, 'API de pagos'],
      [/^Proyecto/, 'Becas'],
      [/^Estilo de la API/, 'REST'],
      [/^Versión de la API/, 'v2'],
    ],
    envia: { nombre: 'API de pagos', proyectoId: 4, estilo: { id: 1 }, versionApi: 'v2' },
  },
  {
    nombre: 'base de datos',
    Formulario: BaseDatosForm,
    props: {},
    inicial: {
      nombre: 'BD becas',
      proyectoId: { id: 4, valor: 'Becas' },
      criticidad: { id: 2, valor: 'Alta' },
      motor: 'PostgreSQL',
      version: '16',
      puerto: '5432',
      enContenedor: true,
      usuarioBd: 'app',
      estadoRespaldo: { id: 6, valor: 'Sí' },
      respaldos: [
        {
          id: 31,
          nombre: 'Diario',
          ubicacion: null,
          ruta: '/respaldos',
          frecuencia: null,
          notas: null,
        },
        {
          id: 32,
          nombre: 'Semanal',
          ubicacion: 'srv-2',
          ruta: null,
          frecuencia: 'Semanal',
          notas: null,
        },
      ],
      notas: null,
    },
    campos: [
      [/^Nombre(?! del respaldo)/, 'BD becas'],
      [/^Proyecto/, 'Becas'],
      [/^Criticidad/, 'Alta'],
      [/^Motor/, 'PostgreSQL'],
      [/^Versión/, '16'],
      [/^Puerto/, '5432'],
    ],
    envia: {
      nombre: 'BD becas',
      proyectoId: 4,
      criticidad: { id: 2 },
      motor: 'PostgreSQL',
      version: '16',
      puerto: '5432',
      enContenedor: true,
      usuarioBd: 'app',
      estadoRespaldo: { id: 6 },
      respaldos: [
        { id: 31, nombre: 'Diario', ruta: '/respaldos' },
        { id: 32, nombre: 'Semanal', ubicacion: 'srv-2', frecuencia: 'Semanal' },
      ],
    },
  },
];

describe.each(CASOS)('the form of $nombre, editing', (caso) => {
  const mostrar = () => {
    const onSubmit = vi.fn(async () => {});
    render(caso.Formulario, {
      ...caso.props,
      inicial: caso.inicial,
      onSubmit,
      onCancel: vi.fn(),
      cliente,
    });
    return onSubmit;
  };

  it('starts with the values of the record, and the button says «Guardar cambios»', () => {
    mostrar();
    for (const [label, valor] of caso.campos) {
      expect((screen.getByLabelText(label) as HTMLInputElement).value, String(label)).toBe(valor);
    }
    expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Crear/ })).toBeNull();
  });

  it('does not ask «¿…activo?»: Activar o Inactivar changes it', () => {
    mostrar();
    expect(screen.queryByLabelText(/está activ[oa]\?/)).toBeNull();
  });

  it('what it sends without changing anything is what the record has, with the chosen ones by id', async () => {
    const onSubmit = mostrar();
    await fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining(caso.envia));
  });

  it('what it sends does not carry the relations that it does not have', async () => {
    const onSubmit = mostrar();
    await fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    const enviado = (onSubmit.mock.calls[0] as unknown as [Record<string, unknown>])[0];
    if (!('consume' in caso.envia)) expect(enviado).not.toHaveProperty('consume');
  });

  it('what was changed is what goes', async () => {
    const onSubmit = mostrar();
    await fireEvent.input(
      screen.getAllByLabelText(caso.nombre === 'ip' ? /^Dirección/ : /^Nombre/)[0]!,
      {
        target: { value: caso.nombre === 'ip' ? '10.0.0.77' : 'Otro nombre' },
      },
    );
    await fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    const enviado = onSubmit.mock.calls[0] as unknown as [Record<string, unknown>];
    expect(enviado[0][caso.nombre === 'ip' ? 'direccion' : 'nombre']).toBe(
      caso.nombre === 'ip' ? '10.0.0.77' : 'Otro nombre',
    );
  });
});

describe('a servicio that is edited', () => {
  it('shows its proyecto and does not let it change, and shows the relations that it has', () => {
    const caso = CASOS.find((c) => c.nombre === 'aplicación')!;
    render(caso.Formulario, {
      ...caso.props,
      inicial: caso.inicial,
      onSubmit: vi.fn(),
      onCancel: vi.fn(),
      cliente,
    });
    const proyecto = screen.getByLabelText(/^Proyecto/) as HTMLInputElement;
    expect(proyecto.value).toBe('Becas');
    expect(proyecto.disabled).toBe(true);
    expect(screen.getByText('El proyecto de un servicio no se puede cambiar.')).toBeTruthy();
    const elegidos = screen.getAllByRole('list', { name: 'Elegidos' });
    expect(elegidos.map((l) => l.textContent)).toEqual([
      expect.stringContaining('API de pagos · Becas'),
      expect.stringContaining('BD becas · Becas'),
    ]);
  });

  it('in the alta the proyecto is chosen', () => {
    render(ServicioForm, { tipo: 'api', onSubmit: vi.fn(), onCancel: vi.fn(), cliente });
    expect((screen.getByLabelText(/^Proyecto/) as HTMLInputElement).disabled).toBe(false);
  });
});

describe('the respaldos of a base de datos that is edited', () => {
  const inicial = CASOS.find((c) => c.nombre === 'base de datos')!.inicial;
  const mostrar = () => {
    const onSubmit = vi.fn(async () => {});
    render(BaseDatosForm, { inicial, onSubmit, onCancel: vi.fn(), cliente });
    return onSubmit;
  };
  const guardar = () => fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
  const enviado = (onSubmit: ReturnType<typeof mostrar>) =>
    (onSubmit.mock.calls[0] as unknown as [{ respaldos: object[] }])[0].respaldos;

  it('starts with the respaldos that it has, and the proyecto cannot be changed', () => {
    mostrar();
    expect(screen.getAllByRole('group', { name: /^Respaldo \d/ })).toHaveLength(2);
    expect((screen.getAllByLabelText('Nombre del respaldo')[0] as HTMLInputElement).value).toBe(
      'Diario',
    );
    expect((screen.getByLabelText(/^Proyecto/) as HTMLInputElement).disabled).toBe(true);
  });

  it('the one that is taken off is not sent (the API eliminates it), the new one goes without number', async () => {
    const onSubmit = mostrar();
    await fireEvent.click(screen.getAllByRole('button', { name: /^Quitar/ })[0]!);
    await fireEvent.click(screen.getByRole('button', { name: 'Agregar respaldo' }));
    await fireEvent.input(screen.getAllByLabelText('Nombre del respaldo')[1]!, {
      target: { value: 'Mensual' },
    });
    await guardar();
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(enviado(onSubmit)).toEqual([
      { id: 32, nombre: 'Semanal', ubicacion: 'srv-2', frecuencia: 'Semanal' },
      { nombre: 'Mensual' },
    ]);
  });

  it('a respaldo that exists cannot be left empty: it is taken off instead', async () => {
    const onSubmit = mostrar();
    for (const campo of ['Nombre del respaldo', 'Ruta']) {
      await fireEvent.input(screen.getAllByLabelText(campo)[0]!, { target: { value: '' } });
    }
    await guardar();
    expect((await screen.findAllByRole('alert'))[0]!.textContent).toContain(
      'Escribe al menos un dato del respaldo o quítalo.',
    );
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('what the API says of a row goes back to the row of the screen', async () => {
    const onSubmit = vi.fn(async () => {
      throw new ApiError(400, 'invalid_request', 'No se pudo guardar.', {
        fields: { 'respaldos.1': 'Ese respaldo no es de esta base de datos.' },
      });
    });
    render(BaseDatosForm, { inicial, onSubmit, onCancel: vi.fn(), cliente });
    await guardar();
    expect(await screen.findByText('Ese respaldo no es de esta base de datos.')).toBeTruthy();
  });
});

describe('the alta is not changed', () => {
  it('without `inicial` the form still asks «¿…activo?» and says «Crear»', () => {
    render(HostForm, { onSubmit: vi.fn(), onCancel: vi.fn(), cliente });
    expect(screen.getByLabelText(/está activ[oa]\?/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Crear host físico' })).toBeTruthy();
  });

  it('the virtual server of the alta starts with the Docker and Compose versions, and the one that is edited with its own', () => {
    const { unmount } = render(ServidorVirtualForm, {
      onSubmit: vi.fn(),
      onCancel: vi.fn(),
      cliente,
    });
    expect((screen.getByLabelText(/^Versión de Docker$/) as HTMLInputElement).value).not.toBe('');
    unmount();
    render(ServidorVirtualForm, {
      inicial: { nombre: 'vm', versionDocker: null, versionCompose: null },
      onSubmit: vi.fn(),
      onCancel: vi.fn(),
      cliente,
    });
    expect((screen.getByLabelText(/^Versión de Docker$/) as HTMLInputElement).value).toBe('');
  });
});
