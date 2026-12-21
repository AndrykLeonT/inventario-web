// What the eight forms of the alta ask in common (HU-44.1): the question «¿…activo?» is required and starts in «Sí»,
// the notes are the last field and take the whole width, and the help of the question tells the truth: an inactive
// record is kept and is still offered when other records are captured (D-124, D-126). The API is a fake client.
import { render, screen } from '@testing-library/svelte';
import type { Component } from 'svelte';
import { describe, expect, it, vi } from 'vitest';
import type { ApiClient } from '#lib/api/client.ts';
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

// The nine forms have different props: what they share is what is tested here
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const FORMULARIOS: [string, Component<any>, Record<string, unknown>][] = [
  ['red', RedVlanForm, { entidad: 'red' }],
  ['vlan', RedVlanForm, { entidad: 'vlan' }],
  ['ip', IpForm, {}],
  ['host físico', HostForm, {}],
  ['servidor virtual', ServidorVirtualForm, {}],
  ['proyecto', ProyectoForm, {}],
  ['aplicación', ServicioForm, { tipo: 'aplicacion' }],
  ['api', ServicioForm, { tipo: 'api' }],
  ['base de datos', BaseDatosForm, {}],
];

describe.each(FORMULARIOS)('the form of %s', (_nombre, Formulario, props) => {
  const mostrar = () =>
    render(Formulario, { ...props, onSubmit: vi.fn(), onCancel: vi.fn(), cliente });

  it('asks «¿…activo?», it is required and starts in «Sí»', () => {
    mostrar();
    const activo = screen.getByLabelText(/está activ[oa]\?/) as HTMLSelectElement;
    expect([...activo.options].map((o) => o.textContent)).toEqual(['Sí', 'No']);
    expect(activo.value).toBe('si');
    expect(document.querySelector(`label[for="${activo.id}"] [aria-hidden="true"]`)).not.toBeNull();
  });

  it('its help says that an inactive one is still offered', () => {
    mostrar();
    expect(
      screen.getByText(/se conserva y se sigue ofreciendo al capturar otros registros\./),
    ).toBeTruthy();
    expect(screen.queryByText(/no se ofrece/)).toBeNull();
  });

  it('the notes are optional, the last field, and a text area', () => {
    mostrar();
    const notas = screen.getByLabelText(/^Notas/) as HTMLTextAreaElement;
    expect(notas.tagName).toBe('TEXTAREA');
    expect(document.querySelector('label[for="notas"] [aria-hidden="true"]')).toBeNull();
    const campos = [...document.querySelectorAll('form input, form select, form textarea')];
    expect(campos.at(-1)).toBe(notas);
  });
});
