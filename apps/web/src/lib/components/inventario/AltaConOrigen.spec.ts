// The question of the origin of an alta (HU-44.2, HU-30.1).
import { render, screen } from '@testing-library/svelte';
import { createRawSnippet } from 'svelte';
import { describe, expect, it, vi } from 'vitest';
import AltaConOrigen from './AltaConOrigen.svelte';

vi.mock('#lib/solicitud-creacion.ts', () => ({
  pedirParaCrear: vi.fn(async () => [
    {
      id: 7,
      folio: 'SOL-2026-0007',
      aviso: null,
      opciones: [
        {
          tarjetaId: 3,
          nombre: 'bd_becas',
          prellenado: { nombre: 'bd_becas' },
          fechaVencimiento: '2099-01-01',
          vencimientoPasado: false,
        },
      ],
    },
  ]),
}));

const children = createRawSnippet((prellenado: () => { nombre?: unknown } | undefined) => ({
  render: () => `<p>Formulario de ${String(prellenado()?.nombre ?? 'nada')}</p>`,
}));

describe('the origin of an alta', () => {
  it('starts with «No» and a free reason', async () => {
    render(AltaConOrigen, { entidad: 'base_datos', children });
    expect(await screen.findByLabelText('Motivo de creación')).toBeTruthy();
    expect(screen.getByText('Formulario de nada')).toBeTruthy();
  });

  it('arrives chosen from a solicitud, with the form filled', async () => {
    render(AltaConOrigen, { entidad: 'base_datos', solicitudId: 7, tarjetaId: 3, children });
    expect(await screen.findByText('Formulario de bd_becas')).toBeTruthy();
    expect(screen.getByText(/01\/01\/2099/)).toBeTruthy();
  });
});
