// The field that chooses several servicios (HU-14): it searches while you type, each one chosen becomes a label that
// can be taken off, the same one twice is one, and at the top the field is off. The API is a fake client.
import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import type { Sugerencia } from '@inventario/shared';
import type { ApiClient } from '#lib/api/client.ts';
import ServiciosElegidos from './ServiciosElegidos.svelte';

const LISTA: Sugerencia[] = [
  { id: 4, valor: 'API de becas · Sistema de becas' },
  { id: 5, valor: 'API de citas · Sistema de citas' },
];

function fakeClient() {
  const get = vi.fn(async (path: string) => {
    if (path.startsWith('/sugerencias?')) return LISTA;
    throw new Error(`Unexpected ${path}`);
  });
  return { cliente: { get } as unknown as ApiClient, get };
}

const campo = () => screen.getByRole('combobox') as HTMLInputElement;
async function elegir(texto: string, opcion: string) {
  await fireEvent.input(campo(), { target: { value: texto } });
  await fireEvent.click(await screen.findByRole('option', { name: opcion }));
}
const etiquetas = () =>
  screen.queryAllByRole('listitem').map((li) => li.textContent!.replace('×', '').trim());

describe('the servicios that were chosen', () => {
  it('start with none, and the one chosen becomes a label while the field is emptied', async () => {
    const { cliente, get } = fakeClient();
    render(ServiciosElegidos, { entidad: 'servicio_consumible', cliente });
    expect(etiquetas()).toEqual([]);
    await elegir('api', 'API de becas · Sistema de becas');
    expect(etiquetas()).toEqual(['API de becas · Sistema de becas']);
    expect(campo().value).toBe('');
    expect(get.mock.calls[0]![0]).toContain('entidad=servicio_consumible');
  });

  it('can be several, and the same one twice is one', async () => {
    const { cliente } = fakeClient();
    render(ServiciosElegidos, { entidad: 'servicio_consumible', cliente });
    await elegir('api', 'API de becas · Sistema de becas');
    await elegir('api', 'API de citas · Sistema de citas');
    await elegir('api', 'API de becas · Sistema de becas');
    expect(etiquetas()).toEqual([
      'API de becas · Sistema de becas',
      'API de citas · Sistema de citas',
    ]);
  });

  it('each label has its button to take it off, and the rest stay', async () => {
    const { cliente } = fakeClient();
    render(ServiciosElegidos, { entidad: 'base_datos', cliente });
    await elegir('api', 'API de becas · Sistema de becas');
    await elegir('api', 'API de citas · Sistema de citas');
    await fireEvent.click(
      screen.getByRole('button', { name: 'Quitar API de becas · Sistema de becas' }),
    );
    expect(etiquetas()).toEqual(['API de citas · Sistema de citas']);
  });

  it('a name that was typed and is not chosen is not added', async () => {
    const { cliente } = fakeClient();
    render(ServiciosElegidos, { entidad: 'servicio_consumible', cliente });
    await fireEvent.input(campo(), { target: { value: 'uno que no existe' } });
    await fireEvent.blur(campo());
    expect(etiquetas()).toEqual([]);
  });

  it('at the top the field is off, and taking one off turns it on again', async () => {
    const { cliente } = fakeClient();
    render(ServiciosElegidos, { entidad: 'servicio_consumible', cliente, max: 1 });
    await elegir('api', 'API de becas · Sistema de becas');
    expect(campo().disabled).toBe(true);
    await fireEvent.click(
      screen.getByRole('button', { name: 'Quitar API de becas · Sistema de becas' }),
    );
    expect(campo().disabled).toBe(false);
  });
});
