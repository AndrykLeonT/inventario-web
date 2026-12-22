// The field with suggestions (HU-06): the box under the field, the keyboard, the warning of a similar record and that
// a failure of the suggestions never gets in the way. The API is a fake client that answers by route.
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Parecido, Sugerencia } from '@inventario/shared';
import { ApiError, type ApiClient } from '#lib/api/client.ts';
import Datalist from './Datalist.svelte';

const becas: Sugerencia = { id: 1, valor: 'Sistema de becas' };
const nomina: Sugerencia = { id: 2, valor: 'Sistema de nómina' };
const NADA: Parecido = { exacto: null, similares: [] };

interface Respuestas {
  sugerencias?: (path: string) => Promise<Sugerencia[]> | Sugerencia[];
  parecido?: (path: string) => Promise<Parecido> | Parecido;
}

function fakeClient({ sugerencias = () => [], parecido = () => NADA }: Respuestas = {}) {
  const get = vi.fn(async (path: string) =>
    path.startsWith('/sugerencias/parecido') ? parecido(path) : sugerencias(path),
  );
  const pedidas = (route: 'sugerencias' | 'parecido') =>
    get.mock.calls
      .map(([path]) => path as string)
      .filter((path) =>
        route === 'parecido'
          ? path.startsWith('/sugerencias/parecido')
          : path.startsWith('/sugerencias?'),
      );
  return { cliente: { get } as unknown as ApiClient, get, pedidas };
}

const campo = () => screen.getByRole('combobox') as HTMLInputElement;
const escribir = (texto: string) => fireEvent.input(campo(), { target: { value: texto } });
const opcionesVisibles = () => screen.queryAllByRole('option').map((o) => o.textContent?.trim());

afterEach(() => vi.useRealTimers());

function mostrar(respuestas: Respuestas, props: Record<string, unknown> = {}) {
  const fake = fakeClient(respuestas);
  const onelegir = vi.fn();
  render(Datalist, {
    props: { entidad: 'proyecto', retraso: 0, cliente: fake.cliente, onelegir, ...props },
  });
  return { ...fake, onelegir };
}

describe('the suggestions', () => {
  it('shows what exists under the field while typing', async () => {
    const { pedidas } = mostrar({ sugerencias: () => [becas, nomina] });
    await escribir('sistema de');
    await waitFor(() =>
      expect(opcionesVisibles()).toEqual(['Sistema de becas', 'Sistema de nómina']),
    );
    expect(pedidas('sugerencias')).toEqual(['/sugerencias?entidad=proyecto&q=sistema+de']);
    expect(campo().getAttribute('aria-expanded')).toBe('true');
  });

  it('shows the first ones when the field gets the focus with nothing typed', async () => {
    const { pedidas } = mostrar({ sugerencias: () => [becas] });
    await fireEvent.focus(campo());
    await waitFor(() => expect(opcionesVisibles()).toEqual(['Sistema de becas']));
    expect(pedidas('sugerencias')).toEqual(['/sugerencias?entidad=proyecto']);
  });

  it('shows no box when there is nothing to suggest', async () => {
    mostrar({ sugerencias: () => [] });
    await escribir('zzz');
    await waitFor(() => expect(campo().getAttribute('aria-expanded')).toBe('false'));
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('waits for the person to stop typing before it asks', async () => {
    vi.useFakeTimers();
    const { pedidas } = mostrar({ sugerencias: () => [becas] }, { retraso: 200 });
    await escribir('s');
    await escribir('si');
    await escribir('sis');
    await vi.advanceTimersByTimeAsync(199);
    expect(pedidas('sugerencias')).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(pedidas('sugerencias')).toEqual(['/sugerencias?entidad=proyecto&q=sis']);
  });

  it('uses only the answer of the last request, even if an older one arrives later', async () => {
    let soltarLenta: (lista: Sugerencia[]) => void = () => {};
    const lenta = new Promise<Sugerencia[]>((resolve) => (soltarLenta = resolve));
    mostrar({
      sugerencias: (path) => (path.includes('q=a') && !path.includes('q=ab') ? lenta : [nomina]),
    });
    await escribir('a');
    await waitFor(() => expect(campo().getAttribute('aria-expanded')).toBe('false'));
    await escribir('ab');
    await waitFor(() => expect(opcionesVisibles()).toEqual(['Sistema de nómina']));
    soltarLenta([becas]);
    await Promise.resolve();
    expect(opcionesVisibles()).toEqual(['Sistema de nómina']);
  });

  it('keeps working as a plain field when the suggestions fail', async () => {
    mostrar({
      sugerencias: () => {
        throw new ApiError(403, 'forbidden', 'No tienes permiso.');
      },
    });
    await escribir('sistema');
    await waitFor(() => expect(campo().value).toBe('sistema'));
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('suggests nothing for an area until the dependencia is known', async () => {
    const { get } = mostrar({ sugerencias: () => [becas] }, { entidad: 'area' });
    await fireEvent.focus(campo());
    await escribir('sis');
    await fireEvent.blur(campo());
    expect(get).not.toHaveBeenCalled();
  });

  it('asks for the areas of its dependencia', async () => {
    const { pedidas } = mostrar(
      { sugerencias: () => [becas] },
      { entidad: 'area', dependenciaId: 3 },
    );
    await escribir('sis');
    await waitFor(() => expect(pedidas('sugerencias')).toHaveLength(1));
    expect(pedidas('sugerencias')[0]).toBe('/sugerencias?entidad=area&q=sis&dependencia_id=3');
  });
});

describe('choosing', () => {
  it('chooses with the mouse', async () => {
    const { onelegir } = mostrar({ sugerencias: () => [becas, nomina] });
    await escribir('sis');
    await waitFor(() => expect(opcionesVisibles()).toHaveLength(2));
    await fireEvent.click(screen.getByRole('option', { name: 'Sistema de nómina' }));
    expect(campo().value).toBe('Sistema de nómina');
    expect(onelegir).toHaveBeenCalledWith(nomina);
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('moves with the arrows, chooses with Enter and does not send the form', async () => {
    const { onelegir } = mostrar({ sugerencias: () => [becas, nomina] });
    await escribir('sis');
    await waitFor(() => expect(opcionesVisibles()).toHaveLength(2));
    await fireEvent.keyDown(campo(), { key: 'ArrowDown' });
    await fireEvent.keyDown(campo(), { key: 'ArrowDown' });
    expect(campo().getAttribute('aria-activedescendant')).toBe(
      screen.getByRole('option', { name: 'Sistema de nómina' }).id,
    );
    await fireEvent.keyDown(campo(), { key: 'ArrowUp' });
    const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    campo().dispatchEvent(enter);
    await waitFor(() => expect(onelegir).toHaveBeenCalledWith(becas));
    expect(enter.defaultPrevented).toBe(true);
    expect(campo().value).toBe('Sistema de becas');
  });

  it('closes the box with Escape and keeps what was typed', async () => {
    mostrar({ sugerencias: () => [becas] });
    await escribir('sis');
    await waitFor(() => expect(opcionesVisibles()).toHaveLength(1));
    await fireEvent.keyDown(campo(), { key: 'Escape' });
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(campo().value).toBe('sis');
  });

  it('forgets the choice when the text changes', async () => {
    const { pedidas } = mostrar({
      sugerencias: () => [becas],
      parecido: () => ({ exacto: null, similares: [becas] }),
    });
    await escribir('sis');
    await waitFor(() => expect(opcionesVisibles()).toHaveLength(1));
    await fireEvent.click(screen.getByRole('option'));
    await escribir('Sistema de becas 2');
    await fireEvent.blur(campo());
    await waitFor(() => expect(pedidas('parecido')).toHaveLength(1));
  });
});

describe('the warning of a similar record', () => {
  const parecida: Parecido = { exacto: null, similares: [becas] };

  it('is not asked, nor shown, in a list that is only a choice of what exists', async () => {
    const { pedidas } = mostrar(
      { sugerencias: () => [becas], parecido: () => ({ exacto: becas, similares: [] }) },
      { sinParecido: true },
    );
    await escribir('Sistema de becas');
    await fireEvent.blur(campo());
    await new Promise((r) => setTimeout(r, 20));
    expect(pedidas('parecido')).toHaveLength(0);
    expect(screen.queryByText(/Ya existe/)).toBeNull();
  });

  it('appears when the person leaves the field without choosing and what was typed looks like one that exists', async () => {
    const { pedidas } = mostrar({ parecido: () => parecida });
    await escribir('Sistema de beca');
    await fireEvent.blur(campo());
    expect(
      await screen.findByText('Ya existe un proyecto parecido: «Sistema de becas».'),
    ).toBeTruthy();
    expect(pedidas('parecido')).toEqual([
      '/sugerencias/parecido?entidad=proyecto&q=Sistema+de+beca',
    ]);
    expect(screen.getByRole('alert')).toBeTruthy();
  });

  it('appears with Enter when no option is highlighted', async () => {
    mostrar({ parecido: () => parecida });
    await escribir('Sistema de beca');
    await fireEvent.keyDown(campo(), { key: 'Enter' });
    expect(await screen.findByText(/Ya existe un proyecto parecido/)).toBeTruthy();
  });

  it('says so when it is the same record once normalized', async () => {
    mostrar({ parecido: () => ({ exacto: becas, similares: [] }) });
    await escribir('SISTEMA DE BECAS');
    await fireEvent.blur(campo());
    expect(
      await screen.findByText('Ya existe un proyecto con ese nombre: «Sistema de becas».'),
    ).toBeTruthy();
  });

  it('does not appear when nothing looks like it', async () => {
    const { pedidas } = mostrar({ parecido: () => NADA });
    await escribir('Algo nuevo');
    await fireEvent.blur(campo());
    await waitFor(() => expect(pedidas('parecido')).toHaveLength(1));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('does not appear for an empty field', async () => {
    const { pedidas } = mostrar({ parecido: () => parecida });
    await fireEvent.focus(campo());
    await fireEvent.blur(campo());
    expect(pedidas('parecido')).toEqual([]);
  });

  it('does not appear when the person chose the record from the list', async () => {
    const { pedidas } = mostrar({ sugerencias: () => [becas], parecido: () => parecida });
    await escribir('sis');
    await waitFor(() => expect(opcionesVisibles()).toHaveLength(1));
    await fireEvent.click(screen.getByRole('option'));
    await fireEvent.blur(campo());
    expect(pedidas('parecido')).toEqual([]);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('"Ver el existente" selects the existing record and the warning goes away', async () => {
    const { onelegir } = mostrar({ parecido: () => parecida });
    await escribir('Sistema de beca');
    await fireEvent.blur(campo());
    await fireEvent.click(await screen.findByRole('button', { name: 'Ver el existente' }));
    expect(campo().value).toBe('Sistema de becas');
    expect(onelegir).toHaveBeenCalledWith(becas);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('"Ver el existente" is a link when the form knows the route of the record', async () => {
    mostrar(
      { parecido: () => parecida },
      { verExistente: (s: Sugerencia) => `/proyectos/${s.id}` },
    );
    await escribir('Sistema de beca');
    await fireEvent.blur(campo());
    const link = await screen.findByRole('link', { name: 'Ver el existente' });
    expect(link.getAttribute('href')).toBe('/proyectos/1');
  });

  it('goes away as soon as the person types again', async () => {
    mostrar({ parecido: () => parecida });
    await escribir('Sistema de beca');
    await fireEvent.blur(campo());
    await screen.findByRole('alert');
    await escribir('Sistema de beca 2');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('does not appear if the check fails', async () => {
    const { pedidas } = mostrar({
      parecido: () => {
        throw new ApiError(503, 'unavailable', 'No disponible.');
      },
    });
    await escribir('Sistema de beca');
    await fireEvent.blur(campo());
    await waitFor(() => expect(pedidas('parecido')).toHaveLength(1));
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('«elegirExacto» (HU-20)', () => {
  const exacto = (extra: Partial<Sugerencia> = {}): Parecido => ({
    exacto: { ...becas, ...extra },
    similares: [],
  });

  it('a text that is an existing record selects it, written as the record is', async () => {
    const { onelegir } = mostrar({ parecido: () => exacto() }, { elegirExacto: true });
    await escribir('sistema de BECAS');
    await fireEvent.blur(campo());
    await waitFor(() => expect(onelegir).toHaveBeenCalledWith(becas));
    expect(campo().value).toBe('Sistema de becas');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('a deactivated one is only warned about', async () => {
    const { onelegir } = mostrar(
      { parecido: () => exacto({ activo: false }) },
      { elegirExacto: true },
    );
    await escribir('sistema de becas');
    await fireEvent.blur(campo());
    await screen.findByRole('alert');
    expect(onelegir).not.toHaveBeenCalled();
  });
});
