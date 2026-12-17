// Screens that cannot be shown (HU-02): the card of "Acceso denegado" and "Registro no encontrado".
import { render, screen } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import PantallaError from './PantallaError.svelte';

describe('PantallaError', () => {
  it('shows the title, the text and a button that leads to the screen of the person', () => {
    render(PantallaError, {
      icono: 'candado',
      titulo: 'No tienes acceso a esta pantalla',
      texto: 'Tu rol no incluye esta sección.',
      href: '/mis-solicitudes',
      accion: 'Volver a mis solicitudes',
    });
    expect(screen.getByRole('heading', { name: 'No tienes acceso a esta pantalla' })).toBeTruthy();
    expect(screen.getByText('Tu rol no incluye esta sección.')).toBeTruthy();
    expect(
      screen.getByRole('link', { name: 'Volver a mis solicitudes' }).getAttribute('href'),
    ).toBe('/mis-solicitudes');
  });
});
