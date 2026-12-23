/** true si el sistema pide menos movimiento. Seguro en SSR y en pruebas sin matchMedia. */
export function prefiereMenosMovimiento(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/**
 * Espera a que termine una animación de salida antes de quitar el elemento.
 * Usa un tiempo fijo (no animationend) para que sea predecible; con movimiento reducido no espera.
 */
export function esperar(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, prefiereMenosMovimiento() ? 0 : ms));
}

/**
 * Acción: vuelve a lanzar `clase` cada vez que cambia `valor`, pero no en el primer render.
 * Uso: <span class="anim-estado" use:reanimarAlCambiar={{ clase: 'cambio', valor: estado }}>
 *      <div use:reanimarAlCambiar={{ clase: 'anim-sacudida', valor: intentosFallidos }}>
 */
export function reanimarAlCambiar(node: HTMLElement, params: { clase: string; valor: unknown }) {
  let anterior = params.valor;
  return {
    update(nuevos: { clase: string; valor: unknown }) {
      if (nuevos.valor === anterior) return;
      anterior = nuevos.valor;
      node.classList.remove(nuevos.clase);
      void node.offsetWidth; // fuerza el reinicio de la animación
      node.classList.add(nuevos.clase);
    },
  };
}
