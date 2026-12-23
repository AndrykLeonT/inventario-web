// Point N2 of docs/animaciones.md: one underline that travels to the chosen tab. It goes on the list of tabs, which
// needs the class `anim-pestanas` and a child with `anim-indicador`.
export function indicadorPestana(lista: HTMLElement) {
  const indicador = lista.querySelector<HTMLElement>('.anim-indicador');

  const colocar = () => {
    const activa = lista.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!indicador || !activa) return;
    indicador.style.translate = `${activa.offsetLeft}px 0`;
    indicador.style.width = `${activa.offsetWidth}px`;
  };

  colocar();
  // Placed the first time without a transition.
  const cuadro = requestAnimationFrame(() => lista.classList.add('listo'));
  const observador = new MutationObserver(colocar);
  observador.observe(lista, { subtree: true, childList: true, attributeFilter: ['aria-selected'] });
  window.addEventListener('resize', colocar);

  return {
    destroy() {
      cancelAnimationFrame(cuadro);
      observador.disconnect();
      window.removeEventListener('resize', colocar);
    },
  };
}
