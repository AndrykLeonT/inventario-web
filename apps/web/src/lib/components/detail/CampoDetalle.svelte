<script lang="ts">
  import { cn } from '#lib/utils.ts';

  // A field of a detail as the design draws it: the label in a green bar and its value below. The department reads the
  // value in bold green; the programador (`sencillo`) in plain text.
  interface Props {
    etiqueta: string;
    valor: string;
    vacio?: boolean;
    mono?: boolean | undefined;
    sencillo?: boolean;
  }

  let { etiqueta, valor, vacio = false, mono = false, sencillo = false }: Props = $props();
</script>

<div class="min-w-0">
  <dt class="mb-1.5 rounded bg-primary px-2.5 py-0.5 text-xs font-semibold text-white">{etiqueta}</dt>
  <dd
    class={cn(
      'm-0 text-sm break-words whitespace-pre-line',
      sencillo ? 'text-ink' : 'font-bold text-primary',
      mono && 'font-mono',
      vacio && 'font-normal text-muted',
    )}
  >
    {valor}
  </dd>
</div>
