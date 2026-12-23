// The movement (HT-30). The rest of the tests run with it turned off (test-setup.ts); these turn it on.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { esperar, reanimarAlCambiar } from './animaciones.ts';
import { toast } from './feedback/toast.svelte.ts';
import { instalarSacudida } from './sacudida.ts';

const conMovimiento = () =>
  vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: false } as MediaQueryList);

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  toast.clear();
  vi.useRealTimers();
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

describe('esperar', () => {
  it('waits for the exit, and not at all without movement', async () => {
    const listo = vi.fn();
    void esperar(120).then(listo);
    await vi.advanceTimersByTimeAsync(0);
    expect(listo).toHaveBeenCalledTimes(1);

    conMovimiento();
    void esperar(120).then(listo);
    await vi.advanceTimersByTimeAsync(119);
    expect(listo).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(listo).toHaveBeenCalledTimes(2);
  });
});

describe('reanimarAlCambiar', () => {
  it('does not move the first time, only when the value changes', () => {
    const nodo = document.createElement('span');
    const accion = reanimarAlCambiar(nodo, { clase: 'cambio', valor: 'asignado' });
    accion.update({ clase: 'cambio', valor: 'asignado' });
    expect(nodo.classList.contains('cambio')).toBe(false);
    accion.update({ clase: 'cambio', valor: 'en_curso' });
    expect(nodo.classList.contains('cambio')).toBe(true);
  });
});

describe('a notice', () => {
  it('fades out before it is taken away', async () => {
    conMovimiento();
    const id = toast.success('Cambios guardados');
    toast.dismiss(id);
    expect(toast.items[0]?.saliendo).toBe(true);
    await vi.advanceTimersByTimeAsync(200);
    expect(toast.items).toHaveLength(0);
  });
});

describe('the shake of the errors', () => {
  function formulario() {
    document.body.innerHTML = `<form><input id="a" aria-invalid="true" /><input id="b" /></form>`;
    const [a, b] = [...document.querySelectorAll('input')];
    return { form: document.querySelector('form')!, a: a!, b: b! };
  }
  const enviar = (form: HTMLFormElement) =>
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));

  it('shakes the fields with an error after sending, also the ones that the API marks later', async () => {
    const { form, a, b } = formulario();
    const quitar = instalarSacudida(document);
    enviar(form);
    await vi.advanceTimersByTimeAsync(0);
    expect(a.classList.contains('anim-sacudida')).toBe(true);
    expect(b.classList.contains('anim-sacudida')).toBe(false);

    b.setAttribute('aria-invalid', 'true');
    await vi.advanceTimersByTimeAsync(0);
    expect(b.classList.contains('anim-sacudida')).toBe(true);
    quitar();
  });

  it('does not shake while the person types', async () => {
    const { form, b } = formulario();
    const quitar = instalarSacudida(document);
    enviar(form);
    await vi.advanceTimersByTimeAsync(0);
    b.dispatchEvent(new Event('input', { bubbles: true }));
    b.setAttribute('aria-invalid', 'true');
    await vi.advanceTimersByTimeAsync(0);
    expect(b.classList.contains('anim-sacudida')).toBe(false);
    quitar();
  });
});
