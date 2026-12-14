<script lang="ts">
  import { ROLES, ROL_ETIQUETA, type Rol } from '@inventario/shared';
  import { page } from '$app/state';
  import AppShell from '#lib/components/layout/AppShell.svelte';
  import Button from '#lib/components/ui/Button.svelte';
  import Checkbox from '#lib/components/ui/Checkbox.svelte';
  import FormField from '#lib/components/ui/FormField.svelte';
  import Input from '#lib/components/ui/Input.svelte';
  import Textarea from '#lib/components/ui/Textarea.svelte';

  // Development preview (HT-03): the frame of each role and the form components, before the sign in
  // (HT-04) exists. ?rol=programador|trabajador|administrador and ?ruta=/ to mark an item.
  const requested = $derived(page.url.searchParams.get('rol'));
  const rol = $derived<Rol>(ROLES.find((r) => r === requested) ?? 'trabajador');
  const ruta = $derived(page.url.searchParams.get('ruta') ?? '/');
  const usuario = $derived({ nombre: { programador: 'Ana Torres', trabajador: 'Luis Mendoza', administrador: 'Marta Ríos' }[rol], rol });

  let ip = $state('203.0.113.10');
  let wrong = $state('203.0.113.999');
  let notas = $state('');
  let activo = $state(true);
</script>

<svelte:head><title>Vista previa</title></svelte:head>

<AppShell {usuario} pathname={ruta} cuentaHref="/vista-previa?rol={rol}">
  <div class="flex max-w-3xl flex-col gap-6 p-6">
    <div>
      <h1 class="text-lg font-semibold">Vista previa del armazón</h1>
      <p class="mt-1 text-sm text-muted">
        Rol:
        {#each ROLES as r (r)}
          <a href="?rol={r}" class="ml-2 font-medium" class:underline={r === rol}>{ROL_ETIQUETA[r]}</a>
        {/each}
      </p>
    </div>

    <section class="flex flex-col gap-4 rounded-lg border border-line bg-white p-6">
      <h2 class="text-sm font-semibold">Componentes de formulario</h2>
      <FormField id="ip" label="Dirección IP" required hint="Formato 0.0.0.0">
        {#snippet control(field)}<Input {...field} bind:value={ip} />{/snippet}
      </FormField>
      <FormField id="ip-mal" label="Dirección IP (con error)" required error="La dirección no es válida.">
        {#snippet control(field)}<Input {...field} bind:value={wrong} />{/snippet}
      </FormField>
      <FormField id="desactivado" label="Campo desactivado">
        {#snippet control(field)}<Input {...field} disabled placeholder="Elige un tipo primero" />{/snippet}
      </FormField>
      <FormField id="notas" label="Notas">
        {#snippet control(field)}<Textarea {...field} bind:value={notas} placeholder="Escribe una nota" />{/snippet}
      </FormField>
      <Checkbox bind:checked={activo}>El servicio se encuentra activo</Checkbox>
      <div class="flex justify-end gap-2">
        <Button variant="secondary">Cancelar</Button>
        <Button type="submit">Guardar cambios</Button>
      </div>
    </section>
  </div>
</AppShell>
