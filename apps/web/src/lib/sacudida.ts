// Point 12 of docs/animaciones.md: after trying to send a form, each field with an error shakes once. It is
// installed once for the whole application: it watches the sends and the fields that are marked as invalid
// afterwards (the API answers later), and it stops watching as soon as the person types again.
const CLASE = 'anim-sacudida';
const INVALIDOS = '[aria-invalid="true"]';

function sacudir(campo: Element): void {
  // A field with a button inside (the password and its eye) shakes with its wrapper.
  const objetivo = campo.closest<HTMLElement>('[data-sacudir]') ?? (campo as HTMLElement);
  objetivo.classList.remove(CLASE);
  void objetivo.offsetWidth; // restarts the animation
  objetivo.classList.add(CLASE);
}

export function instalarSacudida(raiz: Document): () => void {
  let formulario: HTMLFormElement | undefined;

  const alEnviar = (evento: Event) => {
    formulario = evento.target as HTMLFormElement;
    const enviado = formulario;
    // The screen marks its fields in the same tick: they are looked at once it has done it.
    setTimeout(() => enviado.querySelectorAll(INVALIDOS).forEach(sacudir));
  };
  const alEscribir = () => (formulario = undefined);
  const observador = new MutationObserver((cambios) => {
    for (const { target } of cambios) {
      const campo = target as Element;
      if (formulario?.contains(campo) && campo.matches(INVALIDOS)) sacudir(campo);
    }
  });

  raiz.addEventListener('submit', alEnviar, true);
  raiz.addEventListener('input', alEscribir, true);
  observador.observe(raiz.body, {
    subtree: true,
    attributes: true,
    attributeFilter: ['aria-invalid'],
  });
  return () => {
    raiz.removeEventListener('submit', alEnviar, true);
    raiz.removeEventListener('input', alEscribir, true);
    observador.disconnect();
  };
}
