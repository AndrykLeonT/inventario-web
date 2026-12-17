<script lang="ts">
  import Icon, { type IconName } from '../ui/Icon.svelte';

  // Card centered in the content area for a screen that cannot be shown: "Acceso denegado" (403) and "Registro
  // no encontrado" (404), design 0.3.
  interface Props {
    icono: IconName;
    titulo: string;
    texto: string;
    /** Where the button leads (the screen the person can use). */
    href: string;
    accion: string;
  }

  let { icono, titulo, texto, href, accion }: Props = $props();
</script>

<div class="box-border flex min-h-full items-center justify-center px-6 py-10">
  <section
    class="box-border w-full max-w-115 rounded-lg border border-line bg-white p-8 text-center"
  >
    <span
      aria-hidden="true"
      class="mb-4 inline-flex size-12 items-center justify-center rounded-full bg-sidebar text-accent"
    >
      <Icon name={icono} size={22} strokeWidth={2} />
    </span>
    <h1 class="m-0 mb-2 text-[17px] font-semibold text-ink">{titulo}</h1>
    <p class="m-0 mb-6 text-[13px] leading-normal text-muted">{texto}</p>
    <a
      {href}
      class="inline-flex h-9 items-center justify-center rounded-md bg-primary px-5 text-[13px] font-medium text-white no-underline hover:bg-accent hover:text-white"
    >
      {accion}
    </a>
  </section>
</div>
