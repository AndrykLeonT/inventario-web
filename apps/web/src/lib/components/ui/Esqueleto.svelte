<script lang="ts">
  // A block of the skeleton (HT-30, point 9). Each screen gives it the shape of what it is going to show, and says
  // «Cargando…» to screen readers next to its blocks.
  let { class: className = '' }: { class?: string } = $props();
</script>

<div aria-hidden="true" class={['anim-esqueleto', className]}></div>
