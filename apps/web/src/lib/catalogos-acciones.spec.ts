// What a person does with a value of a catalog from the list (HU-05): the dialogs that open and what is sent to the API.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '#lib/api/client.ts';
import { cambiarEstadoValor, crearValor, eliminarValor, renombrarValor } from '#lib/catalogos.ts';
import { pedirSugerencias } from '#lib/sugerencias.ts';
import DialogHost from '#lib/components/feedback/DialogHost.svelte';
import { dialogs } from '#lib/feedback/dialogs.svelte.ts';
import { toast } from '#lib/feedback/toast.svelte.ts';
import { activar, agregar, desactivar, eliminar, renombrar } from './catalogos-acciones.ts';

vi.mock('#lib/catalogos.ts', () => ({
  crearValor: vi.fn(async () => ({})),
  renombrarValor: vi.fn(async () => ({})),
  cambiarEstadoValor: vi.fn(async () => ({})),
  eliminarValor: vi.fn(async () => undefined),
}));
// The field of "Agregar valor" suggests what exists; here the API of the suggestions has nothing to say.
vi.mock('#lib/sugerencias.ts', () => ({
  pedirSugerencias: vi.fn(async () => []),
  pedirParecido: vi.fn(async () => ({ exacto: null, similares: [] })),
}));

const enUso = { id: 7, nombre: 'CentOS 7.9', enUso: 4 };
const sinUso = { id: 8, nombre: 'Fedora 38', enUso: 0 };

beforeEach(() => {
  for (const mock of [crearValor, renombrarValor, cambiarEstadoValor, eliminarValor]) {
    vi.mocked(mock)
      .mockReset()
      .mockResolvedValue({} as never);
  }
  render(DialogHost);
});
afterEach(() => {
  while (dialogs.current) dialogs.settle();
  toast.clear();
});

const dialog = (name: RegExp) => screen.findByRole('dialog', { name });
const press = async (name: string) => fireEvent.click(await screen.findByRole('button', { name }));
const type = async (label: RegExp, value: string) =>
  fireEvent.input(await screen.findByLabelText(label), { target: { value } });
const messages = () => toast.items.map((t) => t.message);

describe('agregar', () => {
  it('asks for the value, adds it and says so', async () => {
    const done = agregar('sistema_operativo');
    await dialog(/Agregar valor/);
    expect(screen.getByText('Se sugerirá al capturar servidores virtuales.')).toBeTruthy();
    await type(/Valor/, '  Ubuntu 24.04  ');
    await press('Agregar valor');
    await expect(done).resolves.toBe(true);
    expect(crearValor).toHaveBeenCalledWith('sistema_operativo', { nombre: 'Ubuntu 24.04' });
    expect(messages()).toContain('Valor agregado');
  });

  it('does not call the API with an empty name', async () => {
    void agregar('criticidad');
    await dialog(/Agregar valor/);
    await press('Agregar valor');
    expect(screen.getByText('Escribe el nombre.')).toBeTruthy();
    expect(crearValor).not.toHaveBeenCalled();
  });

  it('shows "ya existe" under the field and keeps the dialog open to correct it', async () => {
    vi.mocked(crearValor).mockRejectedValueOnce(
      new ApiError(409, 'nombre_duplicado', 'Ya existe un valor con ese nombre.'),
    );
    const done = agregar('criticidad');
    await dialog(/Agregar valor/);
    await type(/Valor/, 'Media');
    await press('Agregar valor');
    expect(await screen.findByText('Ya existe un valor con ese nombre.')).toBeTruthy();
    expect(screen.getByRole('dialog')).toBeTruthy();
    await type(/Valor/, 'Media alta');
    await press('Agregar valor');
    await expect(done).resolves.toBe(true);
    expect(crearValor).toHaveBeenLastCalledWith('criticidad', { nombre: 'Media alta' });
  });

  it('suggests the values that already exist, and Esc closes the suggestions without closing the dialog', async () => {
    vi.mocked(pedirSugerencias).mockResolvedValueOnce([
      { id: 1, valor: 'Ubuntu 22.04.6 LTS' },
      { id: 2, valor: 'Ubuntu 20.04.6 LTS' },
    ]);
    void agregar('sistema_operativo');
    await dialog(/Agregar valor/);
    await type(/Valor/, 'Ubuntu 2');
    expect(await screen.findAllByRole('option')).toHaveLength(2);
    await fireEvent.keyDown(screen.getByLabelText(/Valor/), { key: 'Escape' });
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('"Cancelar" does nothing', async () => {
    const done = agregar('criticidad');
    await dialog(/Agregar valor/);
    await press('Cancelar');
    await expect(done).resolves.toBe(false);
    expect(crearValor).not.toHaveBeenCalled();
  });
});

describe('agregar dependencia y área (HU-48)', () => {
  it('adds a dependencia with its own words', async () => {
    const done = agregar('dependencia');
    await dialog(/Agregar dependencia/);
    await type(/Dependencia/, 'Secretaría de Salud');
    await press('Agregar dependencia');
    await expect(done).resolves.toBe(true);
    expect(crearValor).toHaveBeenCalledWith('dependencia', { nombre: 'Secretaría de Salud' });
    expect(messages()).toContain('Dependencia agregada');
  });

  it('asks for the dependencia first: it has to be chosen from the list, not just typed', async () => {
    const done = agregar('area');
    await dialog(/Agregar área/);
    expect(screen.getByText('Cada área pertenece a una dependencia.')).toBeTruthy();
    await type(/^Dependencia/, 'Salud');
    await type(/^Área/, 'Sistemas');
    await press('Agregar área');
    expect(screen.getByText('Elige la dependencia de la lista.')).toBeTruthy();
    expect(crearValor).not.toHaveBeenCalled();
    await press('Cancelar');
    await expect(done).resolves.toBe(false);
  });

  it("sends the id of the dependencia that was chosen, and the areas it suggests are that dependencia's", async () => {
    vi.mocked(pedirSugerencias).mockImplementation(async (entidad) =>
      entidad === 'dependencia' ? [{ id: 4, valor: 'Secretaría de Salud' }] : [],
    );
    const done = agregar('area');
    await dialog(/Agregar área/);
    await type(/^Dependencia/, 'Salud');
    await fireEvent.click(await screen.findByRole('option', { name: 'Secretaría de Salud' }));
    await type(/^Área/, 'Sistemas');
    await press('Agregar área');
    await expect(done).resolves.toBe(true);
    expect(crearValor).toHaveBeenCalledWith('area', { nombre: 'Sistemas', dependenciaId: 4 });
    expect(messages()).toContain('Área agregada');
    vi.mocked(pedirSugerencias).mockImplementation(async () => []);
  });

  it('starts with the dependencia of the filter already chosen', async () => {
    const done = agregar('area', { dependencia: { id: 4, nombre: 'Secretaría de Salud' } });
    await dialog(/Agregar área/);
    expect((screen.getByLabelText(/^Dependencia/) as HTMLInputElement).value).toBe(
      'Secretaría de Salud',
    );
    await type(/^Área/, 'Archivo');
    await press('Agregar área');
    await expect(done).resolves.toBe(true);
    expect(crearValor).toHaveBeenCalledWith('area', { nombre: 'Archivo', dependenciaId: 4 });
  });

  it('shows "ya existe" under the area and keeps the dialog open', async () => {
    vi.mocked(crearValor).mockRejectedValueOnce(
      new ApiError(409, 'nombre_duplicado', 'Ya existe un área con ese nombre en esa dependencia.'),
    );
    const done = agregar('area', { dependencia: { id: 4, nombre: 'Secretaría de Salud' } });
    await dialog(/Agregar área/);
    await type(/^Área/, 'Sistemas');
    await press('Agregar área');
    expect(
      await screen.findByText('Ya existe un área con ese nombre en esa dependencia.'),
    ).toBeTruthy();
    expect(screen.getByRole('dialog')).toBeTruthy();
    await press('Cancelar');
    await expect(done).resolves.toBe(false);
  });
});

describe('renombrar', () => {
  it('starts with the current name and says how many records will show the new one', async () => {
    const done = renombrar('sistema_operativo', enUso);
    await dialog(/Renombrar valor/);
    expect(
      screen.getByText('El nuevo nombre se verá también en los 4 registros que usan «CentOS 7.9».'),
    ).toBeTruthy();
    expect((screen.getByLabelText(/Valor/) as HTMLInputElement).value).toBe('CentOS 7.9');
    await type(/Valor/, 'CentOS Stream 9');
    await press('Guardar');
    await expect(done).resolves.toBe(true);
    expect(renombrarValor).toHaveBeenCalledWith('sistema_operativo', 7, 'CentOS Stream 9');
    expect(messages()).toContain('Valor renombrado');
  });

  it('says it when nothing uses the value yet', async () => {
    void renombrar('sistema_operativo', sinUso);
    await dialog(/Renombrar valor/);
    expect(screen.getByText('Ningún registro usa «Fedora 38» todavía.')).toBeTruthy();
  });
});

describe('desactivar', () => {
  it('says how many records use it and that they keep showing it', async () => {
    const done = desactivar('sistema_operativo', enUso);
    await dialog(/¿Desactivar «CentOS 7.9»\?/);
    expect(
      screen.getByText(
        'Lo usan 4 registros. Seguirán mostrándolo, pero ya no se sugerirá en registros nuevos.',
      ),
    ).toBeTruthy();
    await press('Desactivar');
    await expect(done).resolves.toBe(true);
    expect(cambiarEstadoValor).toHaveBeenCalledWith('sistema_operativo', 7, false);
    expect(messages()).toContain('Valor desactivado');
  });

  it('a value that nothing uses is deactivated with a shorter explanation', async () => {
    void desactivar('sistema_operativo', sinUso);
    await dialog(/¿Desactivar «Fedora 38»\?/);
    expect(
      screen.getByText(/Ya no se sugerirá en registros nuevos\. Podrás activarlo/),
    ).toBeTruthy();
  });

  it('tells a dependencia apart: the records that use it (not its areas) and the active areas that go with it', async () => {
    void desactivar('dependencia', { id: 2, nombre: 'Salud', enUso: 8, areas: 3, areasActivas: 2 });
    await dialog(/¿Desactivar «Salud»\?/);
    const text = screen.getByRole('dialog').textContent ?? '';
    expect(text).toContain('La usan 5 registros. Seguirán mostrándola');
    expect(text).toContain(
      'Tiene 2 áreas activas. Se desactivarán junto con la dependencia y dejarán de sugerirse.',
    );
  });

  it('does not mention areas when the dependencia has none active', async () => {
    void desactivar('dependencia', { id: 2, nombre: 'Salud', enUso: 3, areas: 3, areasActivas: 0 });
    await dialog(/¿Desactivar «Salud»\?/);
    const text = screen.getByRole('dialog').textContent ?? '';
    expect(text).toContain('Ya no se sugerirá en registros nuevos. Podrás activarla de nuevo');
    expect(text).not.toContain('áreas activas');
  });

  it('says it in the singular for a single active area', async () => {
    void desactivar('dependencia', { id: 2, nombre: 'Salud', enUso: 1, areas: 1, areasActivas: 1 });
    await dialog(/¿Desactivar «Salud»\?/);
    expect(screen.getByRole('dialog').textContent).toContain(
      'Tiene 1 área activa. Se desactivará junto con la dependencia y dejará de sugerirse.',
    );
  });

  it('"Cancelar" does nothing', async () => {
    const done = desactivar('sistema_operativo', enUso);
    await dialog(/¿Desactivar/);
    await press('Cancelar');
    await expect(done).resolves.toBe(false);
    expect(cambiarEstadoValor).not.toHaveBeenCalled();
  });

  it('shows what the API says when it fails, and answers no', async () => {
    vi.mocked(cambiarEstadoValor).mockRejectedValue(
      new ApiError(404, 'not_found', 'No se encontró ese valor.'),
    );
    const done = desactivar('sistema_operativo', enUso);
    await dialog(/¿Desactivar/);
    await press('Desactivar');
    await expect(done).resolves.toBe(false);
    expect(messages()).toContain('No se encontró ese valor.');
  });
});

describe('activar', () => {
  it('asks, activates and says so', async () => {
    const done = activar('sistema_operativo', enUso);
    await dialog(/¿Activar «CentOS 7.9»\?/);
    await press('Activar');
    await expect(done).resolves.toBe(true);
    expect(cambiarEstadoValor).toHaveBeenCalledWith('sistema_operativo', 7, true);
    expect(messages()).toContain('Valor activado');
  });

  it('shows the answer of the API when an area cannot be activated yet', async () => {
    vi.mocked(cambiarEstadoValor).mockRejectedValue(
      new ApiError(
        422,
        'rule_violation',
        'No se puede activar el área: su dependencia está desactivada.',
      ),
    );
    const done = activar('area', enUso);
    await dialog(/¿Activar/);
    await press('Activar');
    await expect(done).resolves.toBe(false);
    expect(messages()).toContain('No se puede activar el área: su dependencia está desactivada.');
  });
});

describe('eliminar', () => {
  it('asks for confirmation, deletes for real and says so', async () => {
    const done = eliminar('sistema_operativo', sinUso);
    const box = await dialog(/¿Eliminar «Fedora 38»\?/);
    expect(
      within(box).getByText(/Se elimina para siempre y queda en el historial de cambios/),
    ).toBeTruthy();
    await press('Eliminar');
    await expect(done).resolves.toBe(true);
    expect(eliminarValor).toHaveBeenCalledWith('sistema_operativo', 8);
    expect(messages()).toContain('Valor eliminado');
  });

  it('"Cancelar" does not delete', async () => {
    const done = eliminar('sistema_operativo', sinUso);
    await dialog(/¿Eliminar/);
    await press('Cancelar');
    await expect(done).resolves.toBe(false);
    expect(eliminarValor).not.toHaveBeenCalled();
  });

  it('says why when someone started to use it meanwhile', async () => {
    vi.mocked(eliminarValor).mockRejectedValue(
      new ApiError(
        409,
        'en_uso',
        'No se puede eliminar: lo usa 1 registro. Desactívalo para que ya no se sugiera en registros nuevos.',
      ),
    );
    const done = eliminar('sistema_operativo', sinUso);
    await dialog(/¿Eliminar/);
    await press('Eliminar');
    await expect(done).resolves.toBe(false);
    await waitFor(() =>
      expect(messages().some((m) => m.startsWith('No se puede eliminar: lo usa 1 registro'))).toBe(
        true,
      ),
    );
  });
});
