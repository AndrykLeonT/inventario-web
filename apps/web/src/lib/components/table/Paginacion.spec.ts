// The footer of the table (HU-16.2, D-64): the size of the page, which rows are shown and the pages.
import { fireEvent, render, screen, within } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import Paginacion from './Paginacion.svelte';

const props = (extra: Record<string, unknown> = {}) => ({
  pagina: 1,
  tamano: 12 as const,
  total: 40,
  filas: 12,
  onpagina: vi.fn(),
  ontamano: vi.fn(),
  ...extra,
});

describe('the size of the page', () => {
  it('offers 12, 25, 50, 100 and all, with the current one selected', () => {
    render(Paginacion, props({ tamano: 25 }));
    const select = screen.getByRole('combobox', {
      name: 'Registros por página',
    }) as HTMLSelectElement;
    expect(
      within(select)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['12', '25', '50', '100', 'Todos']);
    expect(select.value).toBe('25');
  });

  it('tells the number, or "todos"', async () => {
    const p = props();
    render(Paginacion, p);
    const select = screen.getByRole('combobox', { name: 'Registros por página' });
    await fireEvent.change(select, { target: { value: '100' } });
    expect(p.ontamano).toHaveBeenLastCalledWith(100);
    await fireEvent.change(select, { target: { value: 'todos' } });
    expect(p.ontamano).toHaveBeenLastCalledWith('todos');
  });
});

describe('the text', () => {
  it('says which rows are shown', () => {
    render(Paginacion, props({ pagina: 4, total: 40, filas: 4 }));
    expect(screen.getByText('Mostrando 37–40 de 40')).toBeTruthy();
  });

  it('says it when there is nothing', () => {
    render(Paginacion, props({ total: 0, filas: 0 }));
    expect(screen.getByText('Sin registros')).toBeTruthy();
  });
});

describe('the pages', () => {
  const labels = () =>
    within(screen.getByRole('navigation', { name: 'Paginación' }))
      .getAllByRole('button')
      .map((b) => b.getAttribute('aria-label'));

  it('shows previous, the pages and next, and marks the current one', () => {
    render(Paginacion, props({ pagina: 2 }));
    expect(labels()).toEqual([
      'Página anterior',
      'Página 1',
      'Página 2',
      'Página 3',
      'Página 4',
      'Página siguiente',
    ]);
    expect(screen.getByRole('button', { name: 'Página 2' }).getAttribute('aria-current')).toBe(
      'page',
    );
    expect(screen.getByRole('button', { name: 'Página 3' }).hasAttribute('aria-current')).toBe(
      false,
    );
  });

  it('jumps with «…» when there are many', () => {
    render(Paginacion, props({ pagina: 15, total: 372 }));
    expect(labels()).toEqual([
      'Página anterior',
      'Página 1',
      'Página 14',
      'Página 15',
      'Página 16',
      'Página 31',
      'Página siguiente',
    ]);
    expect(screen.getAllByText('…')).toHaveLength(2);
  });

  it('cannot go before the first or after the last', () => {
    const first = render(Paginacion, props({ pagina: 1 }));
    expect(
      (screen.getByRole('button', { name: 'Página anterior' }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(
      (screen.getByRole('button', { name: 'Página siguiente' }) as HTMLButtonElement).disabled,
    ).toBe(false);
    first.unmount();
    render(Paginacion, props({ pagina: 4, filas: 4 }));
    expect(
      (screen.getByRole('button', { name: 'Página siguiente' }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it('tells the page that was clicked, and the neighbours', async () => {
    const p = props({ pagina: 2 });
    render(Paginacion, p);
    await fireEvent.click(screen.getByRole('button', { name: 'Página 4' }));
    expect(p.onpagina).toHaveBeenLastCalledWith(4);
    await fireEvent.click(screen.getByRole('button', { name: 'Página anterior' }));
    expect(p.onpagina).toHaveBeenLastCalledWith(1);
    await fireEvent.click(screen.getByRole('button', { name: 'Página siguiente' }));
    expect(p.onpagina).toHaveBeenLastCalledWith(3);
  });

  it('has no pages to show with one page or with "todos"', () => {
    const one = render(Paginacion, props({ total: 5, filas: 5 }));
    expect(screen.queryByRole('navigation', { name: 'Paginación' })).toBeNull();
    one.unmount();
    render(Paginacion, props({ tamano: 'todos', total: 300, filas: 300 }));
    expect(screen.queryByRole('navigation', { name: 'Paginación' })).toBeNull();
  });
});
