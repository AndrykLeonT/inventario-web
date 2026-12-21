// The tab «Historial de cambios» (HU-19): what it draws for each state of the request. It only draws what it is given.
import { fireEvent, render, screen, within } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import type { CambioMostrado } from '#lib/historial.ts';
import HistorialCambios from './HistorialCambios.svelte';

const edicion: CambioMostrado = {
  clave: 'c2',
  accion: 'editar',
  etiqueta: 'Editado',
  fecha: '12/10/2026 10:14',
  usuario: 'Marta Ríos',
  nota: null,
  resumen: undefined,
  campos: [
    {
      etiqueta: 'Nombre',
      anterior: 'Red vieja',
      nuevo: 'Red nueva',
      mono: false,
      anteriorVacio: false,
      nuevoVacio: false,
    },
    {
      etiqueta: 'Segmento (CIDR)',
      anterior: 'Sin valor',
      nuevo: '10.0.0.0/16',
      mono: true,
      anteriorVacio: true,
      nuevoVacio: false,
    },
  ],
};
const creacion: CambioMostrado = {
  clave: 'c1',
  accion: 'crear',
  etiqueta: 'Creado',
  fecha: '01/10/2026 09:00',
  usuario: 'Luis Mendoza',
  nota: null,
  resumen: 'Se creó el registro.',
  campos: [],
};

const props = (extra: Record<string, unknown> = {}) => ({
  cambios: [edicion, creacion],
  total: 2,
  cargando: false,
  hayMas: false,
  onMas: () => {},
  onReintentar: () => {},
  ...extra,
});

describe('the saves', () => {
  it('writes each one with its action, who, when and its fields before and after', () => {
    render(HistorialCambios, props());
    const [primero, segundo] = screen.getAllByTestId('cambio');
    expect(within(primero!).getByTestId('accion').textContent).toBe('Editado');
    expect(primero!.textContent).toContain('Marta Ríos · 12/10/2026 10:14');
    const filas = within(primero!).getAllByRole('row');
    expect(
      within(filas[0]!)
        .getAllByRole('columnheader')
        .map((c) => c.textContent),
    ).toEqual(['Campo', 'Antes', 'Después']);
    expect(
      within(filas[1]!)
        .getAllByRole('cell')
        .map((c) => c.textContent!.trim()),
    ).toEqual(['Red vieja', 'Red nueva']);
    expect(within(filas[1]!).getByRole('rowheader').textContent).toBe('Nombre');
    expect(within(segundo!).getByText('Se creó el registro.')).toBeTruthy();
    expect(within(segundo!).queryByRole('table')).toBeNull();
  });

  it('keeps the order it is given, the newest first', () => {
    render(HistorialCambios, props());
    expect(screen.getAllByTestId('accion').map((a) => a.textContent)).toEqual([
      'Editado',
      'Creado',
    ]);
  });

  it('writes an empty value softer and an address in monospace', () => {
    render(HistorialCambios, props());
    const antes = screen.getByText('Sin valor');
    expect(antes.className).toContain('text-muted');
    expect(screen.getByText('10.0.0.0/16').className).toContain('font-mono');
  });

  it('shows the reason of a restoration', () => {
    render(
      HistorialCambios,
      props({
        cambios: [
          {
            ...creacion,
            accion: 'restaurar',
            etiqueta: 'Restaurado',
            nota: 'Se eliminó por error',
            resumen: 'Se restauró el registro.',
          },
        ],
      }),
    );
    expect(screen.getByText('Se eliminó por error', { exact: false })).toBeTruthy();
    expect(screen.getByText('Motivo:')).toBeTruthy();
  });
});

describe('the rest of the pages', () => {
  it('has no button when there is nothing more', () => {
    render(HistorialCambios, props());
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('«Ver más» says how many are left and asks for the next page', async () => {
    const onMas = vi.fn();
    render(HistorialCambios, props({ hayMas: true, total: 40, onMas }));
    await fireEvent.click(screen.getByRole('button', { name: 'Ver más (38)' }));
    expect(onMas).toHaveBeenCalledTimes(1);
  });

  it('while a page comes, the button waits and cannot be pressed twice', () => {
    render(HistorialCambios, props({ hayMas: true, total: 40, cargando: true }));
    const boton = screen.getByRole('button', { name: 'Cargando…' }) as HTMLButtonElement;
    expect(boton.disabled).toBe(true);
  });

  it('if the next page fails, what is on screen stays, with the error and «Reintentar»', async () => {
    const onReintentar = vi.fn();
    render(
      HistorialCambios,
      props({ hayMas: true, total: 40, error: 'No se pudo cargar el historial.', onReintentar }),
    );
    expect(screen.getAllByTestId('cambio')).toHaveLength(2);
    expect(screen.getByRole('alert').textContent).toContain('No se pudo cargar el historial.');
    await fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(onReintentar).toHaveBeenCalledTimes(1);
  });
});

describe('before there is anything to draw', () => {
  it('says that it is loading', () => {
    render(HistorialCambios, props({ cambios: [], total: 0, cargando: true }));
    expect(screen.getByRole('status').textContent).toContain('Cargando el historial');
  });

  it('says why it is empty, and offers to try again if it failed', async () => {
    const onReintentar = vi.fn();
    const vacio = render(HistorialCambios, props({ cambios: [], total: 0 }));
    expect(screen.getByText('Este registro todavía no tiene cambios.')).toBeTruthy();
    vacio.unmount();
    render(
      HistorialCambios,
      props({ cambios: [], total: 0, error: 'No se pudo cargar el historial.', onReintentar }),
    );
    await fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(onReintentar).toHaveBeenCalledTimes(1);
  });
});
