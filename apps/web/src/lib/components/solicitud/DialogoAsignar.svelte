<script lang="ts">
  import { Dialog } from 'bits-ui';
  import { esperar, prefiereMenosMovimiento } from '#lib/animaciones.ts';
  import { onMount } from 'svelte';
  import { accionDeAsignacion, COMENTARIOS_MAX, type BandejaFila, type Encargado } from '@inventario/shared';
  import { ApiError } from '#lib/api/client.ts';
  import Alert from '#lib/components/ui/Alert.svelte';
  import Button from '#lib/components/ui/Button.svelte';
  import FormField from '#lib/components/ui/FormField.svelte';
  import Select from '#lib/components/ui/Select.svelte';
  import Textarea from '#lib/components/ui/Textarea.svelte';
  import { toast } from '#lib/feedback/toast.svelte.ts';
  import { cambiarEstado } from '#lib/solicitud-estado.ts';
  import { asignarSolicitud, pedirEncargados } from '#lib/solicitud-asignacion.ts';

  // Assign or reassign a solicitud (HU-27, designs Gestion-Dialogo-Asignar and -Reasignar). `onSettle(true)` asks the
  // screen to load again: it was saved, or the solicitud had already changed. With `reabrir` it reopens a finished one
  // whose encargado is inactive, choosing who takes it (HU-42).
  interface Props {
    solicitud: Pick<BandejaFila, 'id' | 'folio' | 'version' | 'estado' | 'encargado' | 'encargadoId'>;
    onSettle: (recargar: boolean) => void;
    reabrir?: boolean;
  }

  let { solicitud, onSettle, reabrir = false }: Props = $props();

  const reasignar = $derived(accionDeAsignacion(solicitud.estado) === 'reasignar');
  const conMotivo = $derived(reasignar || reabrir);
  const etiquetaMotivo = $derived(reabrir ? 'Motivo de la reapertura' : 'Motivo de la reasignación');
  let encargados = $state.raw<Encargado[]>([]);
  let elegido = $state('');
  let motivo = $state('');
  let enviando = $state(false);
  let errores = $state<Record<string, string | undefined>>({});
  let general = $state<string | undefined>();

  const carga = (n: number) => `${n} ${n === 1 ? 'asignada' : 'asignadas'}`;

  onMount(async () => {
    try {
      encargados = await pedirEncargados();
    } catch (causa) {
      general = causa instanceof ApiError ? causa.message : 'No se pudieron cargar los encargados.';
    }
  });

  async function enviar(event: SubmitEvent) {
    event.preventDefault();
    if (enviando) return;
    errores = {
      encargadoId: elegido === '' ? 'Elige al encargado.' : undefined,
      motivo:
        conMotivo && motivo.trim() === '' ? `Escribe el ${etiquetaMotivo.toLowerCase()}.` : undefined,
    };
    if (errores['encargadoId'] || errores['motivo']) return;
    enviando = true;
    general = undefined;
    const nombre = encargados.find((e) => String(e.id) === elegido)?.nombre;
    try {
      const datos = { version: solicitud.version, encargadoId: Number(elegido) };
      if (reabrir) {
        await cambiarEstado(solicitud.id, { ...datos, accion: 'reabrir', motivo: motivo.trim() });
        toast.success(`Solicitud reabierta y asignada a ${nombre}.`);
      } else {
        await asignarSolicitud(solicitud.id, {
          ...datos,
          ...(reasignar && { motivo: motivo.trim() }),
        });
        toast.success(`Solicitud asignada a ${nombre}.`);
      }
      await cerrar(true);
    } catch (causa) {
      if (!(causa instanceof ApiError)) general = 'Ocurrió un error inesperado.';
      else if (causa.code === 'version_desactualizada') {
        toast.error(causa.message);
        await cerrar(true);
      } else if (causa.fields) errores = causa.fields;
      else general = causa.message;
    } finally {
      enviando = false;
    }
  }

  let cerrando = $state(false);
  /** Lets the exit be seen before the screen takes the dialog away (HT-30). */
  async function cerrar(recargar: boolean) {
    if (cerrando) return;
    cerrando = true;
    // Without movement it closes at once, in the same tick.
    if (!prefiereMenosMovimiento()) await esperar(120);
    onSettle(recargar);
  }
</script>

<Dialog.Root bind:open={() => true, (open) => !open && !enviando && void cerrar(false)}>
  <Dialog.Portal>
    <Dialog.Overlay class={['anim-fondo-dialogo fixed inset-0 z-40 bg-ink/40', cerrando && 'saliendo']} />
    <Dialog.Content
      interactOutsideBehavior="ignore"
      class={['anim-dialogo fixed top-1/2 left-1/2 z-50 box-border w-full max-w-115 -translate-x-1/2 -translate-y-1/2 rounded-lg border border-line bg-white p-6', cerrando && 'saliendo']}
    >
      <form onsubmit={enviar} novalidate class="flex flex-col gap-3">
        <Dialog.Title class="m-0 text-lg font-semibold">
          {reabrir ? 'Reabrir solicitud' : reasignar ? 'Reasignar solicitud' : 'Asignar solicitud'}
        </Dialog.Title>
        <Dialog.Description class="m-0 text-sm leading-normal text-muted">
          {#if reabrir}
            El encargado de la solicitud {solicitud.folio} está inactivo. Volverá al estado Pendiente con la persona que
            elijas. El programador verá el motivo.
          {:else if reasignar}
            La solicitud {solicitud.folio} volverá al estado Asignado y el nuevo encargado deberá iniciarla. El
            cambio queda en el historial. Encargado actual: {solicitud.encargado}.
          {:else}
            La solicitud {solicitud.folio} se asignará completa a un solo usuario.
          {/if}
        </Dialog.Description>

        {#if general}<Alert tone="danger">{general}</Alert>{/if}

        <FormField id="asignar-encargado" label={conMotivo ? 'Nuevo encargado' : 'Encargado'} required error={errores['encargadoId']}>
          {#snippet control(field)}
            <Select {...field} bind:value={elegido}>
              <option value="">Elige una persona</option>
              {#each encargados.filter((e) => e.id !== solicitud.encargadoId) as encargado (encargado.id)}
                <option value={String(encargado.id)}>{encargado.nombre} · {carga(encargado.carga)}</option>
              {/each}
            </Select>
          {/snippet}
        </FormField>

        {#if conMotivo}
          <FormField id="asignar-motivo" label={etiquetaMotivo} required error={errores['motivo']}>
            {#snippet control(field)}
              <Textarea {...field} bind:value={motivo} rows={3} maxlength={COMENTARIOS_MAX} />
            {/snippet}
          </FormField>
        {/if}

        <div class="flex justify-end gap-2 pt-2">
          <Button variant="secondary" disabled={enviando} onclick={() => void cerrar(false)}>Cancelar</Button>
          <Button type="submit" espera={enviando && (reabrir ? 'Reabriendo…' : reasignar ? 'Reasignando…' : 'Asignando…')}>{reabrir ? 'Reabrir' : reasignar ? 'Reasignar' : 'Asignar'}</Button>
        </div>
      </form>
    </Dialog.Content>
  </Dialog.Portal>
</Dialog.Root>
