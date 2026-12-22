// Step 1 of "Nueva solicitud" (HU-20): what it asks, what it tells about the proyecto and the área, and that it only
// goes on with what is right. The API is a fake client that answers by route and by entity.
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import type { Sugerencia } from '@inventario/shared';
import type { ApiClient } from '#lib/api/client.ts';
import { capturaInicial } from '#lib/solicitud-nueva.ts';
import DatosGeneralesForm from './DatosGeneralesForm.svelte';

const PORTAL: Sugerencia = { id: 7, valor: 'Portal de trámites' };

const cliente = {
  get: vi.fn(async (path: string) => {
    const exacto = path.startsWith('/sugerencias/parecido') && path.includes('entidad=proyecto');
    if (path.startsWith('/sugerencias/parecido'))
      return { exacto: exacto && path.includes('portal') ? PORTAL : null, similares: [] };
    return [];
  }),
} as unknown as ApiClient;

const escribir = (label: RegExp, value: string) =>
  fireEvent.input(screen.getByLabelText(label), { target: { value } });
const siguiente = () => fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }));
const campo = (label: RegExp) => screen.getByLabelText(label) as HTMLInputElement;

function mostrar() {
  const captura = $state(capturaInicial('Ana Torres'));
  const onSiguiente = vi.fn();
  render(DatosGeneralesForm, {
    captura,
    onSiguiente,
    onCancelar: vi.fn(),
    cliente,
  });
  return { onSiguiente };
}

describe('the step 1 of a solicitud', () => {
  it('starts with the person as responsable and the área off', () => {
    mostrar();
    expect(campo(/^Responsable/).value).toBe('Ana Torres');
    expect(campo(/^Área/).disabled).toBe(true);
    expect(screen.queryByTestId('tipo-proyecto')).toBeNull();
  });

  it('does not go on while something required is missing', async () => {
    const { onSiguiente } = mostrar();
    await siguiente();
    expect(screen.getByText('Escribe el número de oficio.')).toBeTruthy();
    expect(screen.getByText('Elige o escribe una dependencia.')).toBeTruthy();
    expect(screen.getByText('Elige o escribe un proyecto.')).toBeTruthy();
    expect(onSiguiente).not.toHaveBeenCalled();
  });

  it('accepts a dependencia, an área and a proyecto that do not exist', async () => {
    const { onSiguiente } = mostrar();
    await escribir(/^Número de oficio/, 'OF-1');
    await escribir(/^Dependencia/, 'Dependencia nueva');
    expect(campo(/^Área/).disabled).toBe(false);
    await escribir(/^Área/, 'Área nueva');
    await escribir(/^Proyecto/, 'Gestor de convenios');
    expect(screen.getByTestId('tipo-proyecto').textContent!.trim()).toBe(
      'Se creará un proyecto nuevo',
    );
    await siguiente();
    expect(onSiguiente).toHaveBeenCalledTimes(1);
  });

  it('an exact name of an existing proyecto is taken as existing', async () => {
    mostrar();
    await escribir(/^Proyecto/, 'portal de tramites');
    await fireEvent.blur(campo(/^Proyecto/));
    await waitFor(() =>
      expect(screen.getByTestId('tipo-proyecto').textContent!.trim()).toBe('Proyecto existente'),
    );
    expect(campo(/^Proyecto/).value).toBe('Portal de trámites');
  });
});
