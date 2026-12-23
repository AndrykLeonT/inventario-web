<script lang="ts">
  import { untrack } from 'svelte';
  import {
    accionDeAsignacion,
    accionDeEstado,
    type AccionDeEstado,
    ESTADOS_CERRADOS,
    NOTAS_MAX,
    ETIQUETA_EVENTO,
    type Rol,
    type SolicitudAtencion,
    type TipoTarjeta,
  } from '@inventario/shared';
  import { ApiError } from '#lib/api/client.ts';
  import Alert from '#lib/components/ui/Alert.svelte';
  import Button from '#lib/components/ui/Button.svelte';
  import Textarea from '#lib/components/ui/Textarea.svelte';
  import { dialogs } from '#lib/feedback/dialogs.svelte.ts';
  import { toast } from '#lib/feedback/toast.svelte.ts';
  import { pedirAtencion } from '#lib/solicitud-atencion.ts';
  import { cancelarSolicitud } from '#lib/solicitud-cancelacion.ts';
  import {
    BOTON_DE_ESTADO,
    cambiarEstado,
    DIALOGO_DE_ESTADO,
    guardarNotas,
  } from '#lib/solicitud-estado.ts';
  import { ETIQUETA_TIPO } from '#lib/solicitud-tarjetas.ts';
  import DialogoAsignar from './DialogoAsignar.svelte';
  import CampoDetalle from '#lib/components/detail/CampoDetalle.svelte';
  import EstadoSolicitud from './EstadoSolicitud.svelte';
  import EsqueletoDetalle from '#lib/components/detail/EsqueletoDetalle.svelte';
  import { reanimarAlCambiar } from '#lib/animaciones.ts';
  import { indicadorPestana } from '#lib/pestanas.ts';

  // The detail of a solicitud for who attends it (HU-54, D-143; designs Gestion-Detalle*), with its history (HU-34).
  // Assigning (HU-27), starting, leaving pendiente and resuming (HU-29), the Notas (HU-31), finishing and reopening
  // (HU-30.2, HU-42) and cancelling (HU-32). «Modificar» opens the same three steps of the edition (HU-53).
  let { id, rol }: { id: number; rol: Rol } = $props();

  const SECCION: Record<TipoTarjeta, string> = {
    aplicacion: 'aplicaciones',
    api: 'apis',
    base_datos: 'bases-de-datos',
  };

  const PESTANAS = [
    ['datos', 'Datos y elementos'],
    ['historial', 'Historial'],
  ] as const;

  let solicitud = $state.raw<SolicitudAtencion | undefined>();
  let error = $state<string | undefined>();
  let pestana = $state<'datos' | 'historial'>('datos');
  let asignando = $state(false);
  let reabriendo = $state(false);
  let pedido = 0;
  let ocupado = $state(false);
  /** What is written in the Notas, and what was saved when it was started. */
  let notas = $state('');
  let base = '';
  let deQuien = 0;
  let errorDeNotas = $state<string | undefined>();
  let notasAjenas = $state(false);

  async function cargar(registro: number) {
    const mio = ++pedido;
    error = undefined;
    if (solicitud?.id !== registro) solicitud = undefined;
    try {
      const respuesta = await pedirAtencion(registro);
      if (mio !== pedido) return;
      solicitud = respuesta;
      const guardadas = respuesta.notas ?? '';
      // Reading it again must not erase what is being written
      if (deQuien !== registro || notas === base) notas = base = guardadas;
      deQuien = registro;
    } catch (causa) {
      if (mio !== pedido) return;
      solicitud = undefined;
      error = causa instanceof ApiError ? causa.message : 'No se pudo cargar la solicitud.';
    }
  }
  $effect(() => void untrack(() => cargar(id)));

  async function cambiar(accion: AccionDeEstado) {
    const actual = solicitud;
    if (!actual || ocupado) return;
    if (accion === 'finalizar' && actual.faltantes.length > 0) {
      await dialogs.showBlocked({
        title: 'Faltan elementos para finalizar',
        items: actual.faltantes.map((label) => ({ label })),
      });
      return;
    }
    // Who attended it cannot work anymore: the administrador says who takes it
    if (accion === 'reabrir' && actual.encargadoInactivo) {
      reabriendo = true;
      return;
    }
    const { hecho, ...opciones } = DIALOGO_DE_ESTADO[accion];
    const { confirmed, reason } = await dialogs.confirm(opciones);
    if (!confirmed) return;
    ocupado = true;
    try {
      await cambiarEstado(actual.id, {
        version: actual.version,
        accion,
        ...(reason && { motivo: reason }),
      });
      toast.success(hecho);
    } catch (causa) {
      toast.error(
        causa instanceof ApiError
          ? (causa.fields?.['motivo'] ?? causa.message)
          : 'No se pudo cambiar el estado.',
      );
    } finally {
      ocupado = false;
    }
    await cargar(actual.id);
  }

  /** Only asks for the reason: it does not show the effect on what was created (HU-32). */
  async function cancelar() {
    const actual = solicitud;
    if (!actual || ocupado) return;
    const { confirmed, reason } = await dialogs.confirm({
      title: '¿Cancelar la solicitud?',
      description: 'El programador verá el motivo. Esta acción no se puede deshacer.',
      confirmLabel: 'Cancelar solicitud',
      cancelLabel: 'Regresar',
      tone: 'danger',
      reason: 'required',
      reasonLabel: 'Motivo de la cancelación',
    });
    if (!confirmed) return;
    ocupado = true;
    try {
      await cancelarSolicitud(actual.id, actual.version, reason);
      toast.success('Solicitud cancelada.');
    } catch (causa) {
      toast.error(
        causa instanceof ApiError
          ? (causa.fields?.['motivo'] ?? causa.message)
          : 'No se pudo cancelar la solicitud.',
      );
    } finally {
      ocupado = false;
    }
    await cargar(actual.id);
  }

  /** The notes are being saved: their button says so (HT-30, point 3). */
  let guardandoNotas = $state(false);

  async function guardar() {
    const actual = solicitud;
    if (!actual || ocupado) return;
    ocupado = true;
    guardandoNotas = true;
    errorDeNotas = undefined;
    notasAjenas = false;
    try {
      await guardarNotas(actual.id, { version: actual.version, notas });
      notas = base = notas.trim();
      toast.success('Notas guardadas.');
      await cargar(actual.id);
    } catch (causa) {
      if (causa instanceof ApiError && causa.code === 'version_desactualizada') {
        await cargar(actual.id);
        // What was written stays; if the saved ones changed meanwhile, they are shown before writing over them
        notasAjenas = (solicitud?.notas ?? '') !== base;
        errorDeNotas = `${causa.message} Lo que escribiste sigue aquí; vuelve a guardar.`;
      } else {
        errorDeNotas =
          causa instanceof ApiError
            ? (causa.fields?.['notas'] ?? causa.message)
            : 'No se pudieron guardar las notas.';
      }
    } finally {
      ocupado = false;
      guardandoNotas = false;
    }
  }

  const dia = (fecha: string) => fecha.split('-').reverse().join('/');
  const instante = new Intl.DateTimeFormat('es-MX', {
    timeZone: 'America/Mazatlan',
    dateStyle: 'short',
    timeStyle: 'short',
  });

  const padre = $derived(
    rol === 'administrador'
      ? { ruta: '/solicitudes', texto: 'Todas las solicitudes' }
      : { ruta: '/solicitudes/asignadas', texto: 'Asignadas a mí' },
  );
  const accion = $derived(
    rol === 'administrador' && solicitud ? accionDeAsignacion(solicitud.estado) : null,
  );
  const deEstado = $derived(
    solicitud && !solicitud.soloLectura ? accionDeEstado(solicitud.estado) : null,
  );
  /** What is asked is created while it is En curso (HU-30.1). */
  const creando = $derived(solicitud?.estado === 'en_curso' && !solicitud.soloLectura);
  const abierta = $derived(
    solicitud ? !ESTADOS_CERRADOS.includes(solicitud.estado) && !solicitud.soloLectura : false,
  );

  const datos = $derived.by<[string, string | null][]>(() => {
    const s = solicitud;
    if (!s) return [];
    const campos: [string, string | null][] = [
      ['Folio', s.folio],
      ['Proyecto', `${s.proyecto.nombre}${s.proyecto.nuevo ? ' (proyecto nuevo)' : ''}`],
      ['Dependencia o entidad solicitante', s.dependencia],
      ['Área', s.area],
      ['Responsable', s.responsable],
      ['Programador', s.programador],
      ['Número de oficio', s.numOficio],
      ['Fecha del oficio', s.fechaOficio && dia(s.fechaOficio)],
      ['Fecha de la solicitud', dia(s.fecha)],
      ['Encargado', s.encargado ?? 'Sin asignar'],
    ];
    if (s.fechaAsignacion) campos.push(['Fecha de asignación', dia(s.fechaAsignacion)]);
    if (s.fechaInicio) campos.push(['Fecha de inicio', dia(s.fechaInicio)]);
    if (s.cerradaEl) {
      campos.push([
        s.estado === 'cancelado' ? 'Fecha de cancelación' : 'Fecha de finalización',
        dia(s.cerradaEl),
      ]);
    }
    campos.push(['Comentarios adicionales', s.comentarios]);
    return campos;
  });
</script>

<svelte:head>
  <title>{solicitud?.folio ?? 'Solicitud'} · Inventario de servicios y solicitudes</title>
</svelte:head>

<div class="mx-auto flex max-w-300 flex-col gap-6 p-8">
  <nav aria-label="Ruta" class="text-[13px] text-muted">
    <a href={padre.ruta} class="text-primary hover:underline">{padre.texto}</a>
    {#if solicitud}› {solicitud.folio}{/if}
  </nav>

  {#if error}
    <Alert tone="danger">{error}</Alert>
    <div><Button variant="secondary" onclick={() => void cargar(id)}>Reintentar</Button></div>
  {:else if !solicitud}
    <EsqueletoDetalle />
  {:else}
    <div class="anim-contenido-llega flex flex-col gap-6">
    <div class="flex flex-wrap items-center gap-3">
      <h1 class="m-0 text-[26px] font-bold tracking-[-0.01em] text-ink">{solicitud.folio}</h1>
      <EstadoSolicitud estado={solicitud.estado} />
      {#if solicitud.editadaDespuesDeAsignar}
        <span class="rounded-full border border-line bg-warning-bg px-3 py-1 text-xs font-medium text-warning">
          Editada después de asignar
        </span>
      {/if}
      <span class="ml-auto"></span>
      {#if abierta}
        <a
          href="/solicitudes/{solicitud.id}/editar"
          class="inline-flex h-9 items-center rounded-md border border-line bg-white px-4 text-[13px] font-medium text-ink hover:bg-sidebar"
        >
          Modificar
        </a>
      {/if}
      {#if abierta}
        <Button variant="secondary" disabled={ocupado} onclick={() => void cancelar()}>Cancelar solicitud</Button>
      {/if}
      {#if accion}
        <Button
          variant={deEstado ? 'secondary' : 'primary'}
          disabled={ocupado}
          onclick={() => (asignando = true)}
        >
          {accion === 'asignar' ? 'Asignar' : 'Reasignar'}
        </Button>
      {/if}
      {#if solicitud.estado === 'finalizado' && !solicitud.soloLectura && (rol === 'administrador' || !solicitud.encargadoInactivo)}
        <Button disabled={ocupado} onclick={() => void cambiar('reabrir')}>{BOTON_DE_ESTADO.reabrir}</Button>
      {/if}
      {#if solicitud.estado === 'en_curso' && !solicitud.soloLectura}
        <Button variant="secondary" disabled={ocupado} onclick={() => void cambiar('finalizar')}>
          {BOTON_DE_ESTADO.finalizar}
        </Button>
      {/if}
      {#if deEstado}
        <Button disabled={ocupado} onclick={() => void cambiar(deEstado)}>{BOTON_DE_ESTADO[deEstado]}</Button>
      {/if}
    </div>

    {#if solicitud.soloLectura}
      <Alert tone="warning">No la atiendes: solo la puedes consultar.</Alert>
    {/if}

    {#if solicitud.aviso}
      <Alert tone="warning">
        {solicitud.estado === 'cancelado' ? 'Solicitud cancelada' : 'Solicitud pendiente'}. Motivo:
        {solicitud.aviso.motivo} Registrado por {solicitud.aviso.usuario} el {dia(solicitud.aviso.fecha)}.
      </Alert>
    {/if}

    <div class="anim-pestanas flex gap-6 border-b border-line" role="tablist" use:indicadorPestana>
      {#each PESTANAS.filter(([clave]) => clave === 'datos' || !solicitud?.soloLectura) as [clave, texto] (clave)}
        <button
          type="button"
          role="tab"
          aria-selected={pestana === clave}
          class="cursor-pointer border-0 border-b-2 bg-transparent px-0 py-2 font-[inherit] text-[13px] {pestana === clave
            ? 'border-transparent font-semibold text-primary'
            : 'border-transparent text-muted'}"
          onclick={() => (pestana = clave)}
        >
          {texto}
        </button>
      {/each}
      <span class="anim-indicador" aria-hidden="true"></span>
    </div>

    <div use:reanimarAlCambiar={{ clase: 'anim-panel-pestana', valor: pestana }} class="flex flex-col gap-6">

    {#if pestana === 'datos'}
      <section class="rounded-lg border border-line bg-sidebar p-6" aria-label="Datos generales">
        <dl class="m-0 grid grid-cols-2 gap-x-8 gap-y-5">
          {#each datos as [etiqueta, valor] (etiqueta)}
            <CampoDetalle {etiqueta} valor={valor || '—'} vacio={!valor} />
          {/each}
        </dl>
      </section>

      <section class="rounded-lg border overflow-hidden border-line bg-sidebar" aria-label="Elementos solicitados">
        <h2 class="m-0 px-6 py-4 text-base font-semibold text-primary">Elementos solicitados</h2>
        <div class="overflow-x-auto">
          <table class="w-full border-collapse text-[13px]">
            <thead class="bg-primary text-left text-white">
              <tr class="h-10">
                {#each ['Tipo', 'Nombre solicitado', 'Vencimiento', 'En el inventario'] as titulo (titulo)}
                  <th scope="col" class="px-3 py-2 text-xs font-semibold first:pl-6">{titulo}</th>
                {/each}
              </tr>
            </thead>
            <tbody class="text-primary [&_td:first-child]:pl-6 [&_td:first-child]:font-semibold">
              {#if solicitud.proyecto.nuevo}
                <tr class="border-b border-line align-top">
                  <td class="px-3 py-2">Proyecto</td>
                  <td class="px-3 py-2 break-words">{solicitud.proyecto.nombre}</td>
                  <td class="px-3 py-2">—</td>
                  <td class="px-3 py-2">
                    {#if solicitud.proyecto.id}
                      <a class="text-primary hover:underline" href="/inventario/proyectos/{solicitud.proyecto.id}">Creado</a>
                    {:else}
                      Sin crear
                      {#if creando}
                        <a class="ml-2 font-medium text-primary hover:underline" href="/inventario/proyectos/nueva?solicitud={solicitud.id}">
                          Crear en el inventario
                        </a>
                      {/if}
                    {/if}
                  </td>
                </tr>
              {/if}
              {#each solicitud.elementos as elemento (elemento.id)}
                <tr class="border-b border-line align-top last:border-0">
                  <td class="px-3 py-2 whitespace-nowrap">{ETIQUETA_TIPO[elemento.tipo]}</td>
                  <td class="px-3 py-2 break-words">
                    <span class="font-medium">{elemento.nombre}</span>
                    {#each elemento.datos as dato (dato.etiqueta)}
                      <span class="block text-xs whitespace-pre-line text-muted">{dato.etiqueta}: {dato.valor}</span>
                    {/each}
                  </td>
                  <td class="px-3 py-2 whitespace-nowrap">
                    {elemento.fechaVencimiento ? dia(elemento.fechaVencimiento) : 'Indefinido'}
                  </td>
                  <td class="px-3 py-2 whitespace-nowrap">
                    {#if elemento.servicioId}
                      <a class="text-primary hover:underline" href="/inventario/{SECCION[elemento.tipo]}/{elemento.servicioId}">
                        Creado
                      </a>
                    {:else}
                      Sin crear
                      {#if creando && solicitud.proyecto.id}
                        <a
                          class="ml-2 font-medium text-primary hover:underline"
                          href="/inventario/{SECCION[elemento.tipo]}/nueva?solicitud={solicitud.id}&tarjeta={elemento.id}"
                        >
                          Crear en el inventario
                        </a>
                      {:else if creando}
                        <span class="ml-2 text-xs text-muted">Primero crea el proyecto</span>
                      {/if}
                    {/if}
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      </section>

      {#if !solicitud.soloLectura}
      <section class="rounded-lg border border-line bg-white p-6" aria-label="Notas">
        <h2 class="mt-0 mb-1 text-lg font-semibold text-ink">Notas</h2>
        <p class="mt-0 mb-3 text-xs text-muted">Solo el departamento las ve. El programador no.</p>
        {#if abierta}
          <div class="flex flex-col items-start gap-3">
            {#if errorDeNotas}<Alert tone="danger">{errorDeNotas}</Alert>{/if}
            {#if notasAjenas}
              <Alert tone="warning">Otra persona guardó estas notas: {solicitud.notas || 'Sin notas'}</Alert>
            {/if}
            <Textarea class="w-full" aria-label="Notas" rows={5} maxlength={NOTAS_MAX} bind:value={notas} />
            <Button
              variant="secondary"
              disabled={ocupado}
              espera={guardandoNotas && 'Guardando…'}
              onclick={() => void guardar()}>Guardar notas</Button
            >
          </div>
        {:else}
          <p class="m-0 text-[13px] break-words whitespace-pre-line text-ink">{solicitud.notas || 'Sin notas'}</p>
        {/if}
      </section>
      {/if}
    {:else}
      <section class="rounded-lg border border-line bg-white p-6" aria-label="Historial">
        <div class="overflow-x-auto">
          <table class="w-full border-collapse text-[13px]">
            <thead class="text-left text-muted">
              <tr class="border-b border-line">
                {#each ['Fecha y hora', 'Usuario', 'Evento', 'Estado anterior', 'Estado nuevo', 'Motivo o detalle'] as titulo (titulo)}
                  <th scope="col" class="px-3 py-2 font-medium">{titulo}</th>
                {/each}
              </tr>
            </thead>
            <tbody class="text-ink">
              {#each solicitud.historial as fila (fila.id)}
                <tr class="border-b border-line align-top last:border-0">
                  <td class="px-3 py-2 whitespace-nowrap">{instante.format(new Date(fila.fecha))}</td>
                  <td class="px-3 py-2">{fila.usuario}</td>
                  <td class="px-3 py-2">{ETIQUETA_EVENTO[fila.evento]}</td>
                  <td class="px-3 py-2">
                    {#if fila.estadoAnterior}<EstadoSolicitud estado={fila.estadoAnterior} />{:else}—{/if}
                  </td>
                  <td class="px-3 py-2">
                    {#if fila.estadoNuevo}<EstadoSolicitud estado={fila.estadoNuevo} />{:else}—{/if}
                  </td>
                  <td class="px-3 py-2 break-words">{fila.detalle ?? '—'}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
        <p class="mt-3 mb-0 text-xs text-muted">El historial no se puede editar ni borrar.</p>
      </section>
    {/if}
    </div>
    </div>
  {/if}
</div>

{#if reabriendo && solicitud}
  <DialogoAsignar
    {solicitud}
    reabrir
    onSettle={(recargar) => {
      reabriendo = false;
      if (recargar) void cargar(id);
    }}
  />
{/if}

{#if asignando && solicitud}
  <DialogoAsignar
    {solicitud}
    onSettle={(recargar) => {
      asignando = false;
      if (recargar) void cargar(id);
    }}
  />
{/if}
