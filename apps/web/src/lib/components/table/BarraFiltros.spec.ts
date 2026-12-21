// The bar of filters of the listings (HU-16.3): the dropdowns, the box of the eliminated and the chips of what is on.
import { fireEvent, render, screen, within } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import BarraFiltros from './BarraFiltros.svelte';
import type { ControlFiltro } from './tipos.ts';

const red = (extra: Partial<ControlFiltro> = {}): ControlFiltro => ({
  clave: 'red_id',
  etiqueta: 'Red',
  etiquetaTodas: 'Red: todas',
  opciones: [
    { valor: '1', etiqueta: 'Red de servidores' },
    { valor: '2', etiqueta: 'Red de usuarios' },
  ],
  valor: '',
  ...extra,
});
const estado = (extra: Partial<ControlFiltro> = {}): ControlFiltro => ({
  clave: 'estado',
  etiqueta: 'Estado de registro',
  etiquetaTodas: 'Estado de registro: todos',
  opciones: [
    { valor: 'activo', etiqueta: 'Activo' },
    { valor: 'inactivo', etiqueta: 'Inactivo' },
  ],
  valor: '',
  ...extra,
});
const props = (extra: Record<string, unknown> = {}) => ({
  controles: [red(), estado()],
  eliminados: false,
  pendientes: false,
  onfiltro: vi.fn(),
  oneliminados: vi.fn(),
  onpendientes: vi.fn(),
  onquitar: vi.fn(),
  ...extra,
});

describe('the dropdowns', () => {
  it('one for each filter, with its «todas» first and its options after', () => {
    render(BarraFiltros, props());
    const select = screen.getByRole('combobox', { name: 'Red' });
    expect(
      within(select)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Red: todas', 'Red de servidores', 'Red de usuarios']);
    expect(screen.getByRole('combobox', { name: 'Estado de registro' })).toBeTruthy();
  });

  it('shows the one that is selected', () => {
    render(BarraFiltros, props({ controles: [red({ valor: '2' }), estado()] }));
    expect((screen.getByRole('combobox', { name: 'Red' }) as HTMLSelectElement).value).toBe('2');
  });

  it('tells which filter changed and to what; «todas» is the empty value', async () => {
    const p = props();
    render(BarraFiltros, p);
    await fireEvent.change(screen.getByRole('combobox', { name: 'Red' }), {
      target: { value: '1' },
    });
    expect(p.onfiltro).toHaveBeenLastCalledWith('red_id', '1');
    await fireEvent.change(screen.getByRole('combobox', { name: 'Estado de registro' }), {
      target: { value: 'inactivo' },
    });
    expect(p.onfiltro).toHaveBeenLastCalledWith('estado', 'inactivo');
    await fireEvent.change(screen.getByRole('combobox', { name: 'Red' }), {
      target: { value: '' },
    });
    expect(p.onfiltro).toHaveBeenLastCalledWith('red_id', '');
  });
});

describe('the eliminated', () => {
  it('a box that says whether they are shown, and what the person did with it', async () => {
    const p = props();
    const { unmount } = render(BarraFiltros, p);
    const box = screen.getByRole('checkbox', { name: 'Mostrar eliminados' }) as HTMLInputElement;
    expect(box.checked).toBe(false);
    await fireEvent.click(box);
    expect(p.oneliminados).toHaveBeenLastCalledWith(true);
    unmount();
    render(BarraFiltros, props({ eliminados: true }));
    expect(
      (screen.getByRole('checkbox', { name: 'Mostrar eliminados' }) as HTMLInputElement).checked,
    ).toBe(true);
  });
});

describe('the chips', () => {
  it('there are none when nothing is on, and no «Quitar filtros» either', () => {
    render(BarraFiltros, props());
    expect(screen.queryByRole('group', { name: 'Filtros activos' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Quitar filtros' })).toBeNull();
  });

  it('one for each filter that is on, with the name of the option, and a ✕ that takes only that one off', async () => {
    const p = props({ controles: [red({ valor: '1' }), estado({ valor: 'activo' })] });
    render(BarraFiltros, p);
    const group = screen.getByRole('group', { name: 'Filtros activos' });
    expect(within(group).getByText(/Red: Red de servidores/)).toBeTruthy();
    expect(within(group).getByText(/Estado de registro: Activo/)).toBeTruthy();
    await fireEvent.click(
      screen.getByRole('button', { name: 'Quitar filtro Red: Red de servidores' }),
    );
    expect(p.onfiltro).toHaveBeenLastCalledWith('red_id', '');
    expect(p.onfiltro).toHaveBeenCalledTimes(1);
  });

  it('«Quitar filtros» takes all of them off', async () => {
    const p = props({ controles: [red({ valor: '1' }), estado()] });
    render(BarraFiltros, p);
    await fireEvent.click(screen.getByRole('button', { name: 'Quitar filtros' }));
    expect(p.onquitar).toHaveBeenCalledOnce();
  });

  it('does not guess the name while the options come, and says the value if it is gone', () => {
    const first = render(
      BarraFiltros,
      props({ controles: [red({ valor: '9', opciones: [], cargando: true })] }),
    );
    expect(screen.getByRole('group', { name: 'Filtros activos' }).textContent).toContain('Red: …');
    first.unmount();
    render(BarraFiltros, props({ controles: [red({ valor: '9', opciones: [] })] }));
    expect(screen.getByRole('group', { name: 'Filtros activos' }).textContent).toContain('Red: 9');
  });

  it('with the eliminated shown it offers «Quitar filtros», though no dropdown is on', () => {
    render(BarraFiltros, props({ eliminados: true }));
    expect(screen.getByRole('button', { name: 'Quitar filtros' })).toBeTruthy();
  });
});

describe('the box «Con campos pendientes» (HU-18)', () => {
  it('is next to «Mostrar eliminados», off by default, and says what the person did', async () => {
    const p = props();
    render(BarraFiltros, p);
    const box = screen.getByRole('checkbox', { name: 'Con campos pendientes' }) as HTMLInputElement;
    expect(box.checked).toBe(false);
    await fireEvent.click(box);
    expect(p.onpendientes).toHaveBeenLastCalledWith(true);
    expect(p.oneliminados).not.toHaveBeenCalled();
  });

  it('shows when it is on, and does not touch the box of the eliminated', () => {
    render(BarraFiltros, props({ pendientes: true }));
    expect(
      (screen.getByRole('checkbox', { name: 'Con campos pendientes' }) as HTMLInputElement).checked,
    ).toBe(true);
    expect(
      (screen.getByRole('checkbox', { name: 'Mostrar eliminados' }) as HTMLInputElement).checked,
    ).toBe(false);
  });

  it('with it on «Quitar filtros» is offered, though no dropdown is on, and takes everything off', async () => {
    const p = props({ pendientes: true });
    render(BarraFiltros, p);
    await fireEvent.click(screen.getByRole('button', { name: 'Quitar filtros' }));
    expect(p.onquitar).toHaveBeenCalledOnce();
  });
});
