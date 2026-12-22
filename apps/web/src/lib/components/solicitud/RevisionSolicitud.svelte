<script lang="ts">
  import type { CatalogosSolicitud, ValorSeleccionable } from '@inventario/shared';
  import type { CapturaDatosGenerales } from '#lib/solicitud-nueva.ts';
  import { ETIQUETA_TIPO, faltaConfiguracion, type CapturaTarjeta } from '#lib/solicitud-tarjetas.ts';
  import Alert from '../ui/Alert.svelte';
  import Button from '../ui/Button.svelte';

  // Step 3 of a solicitud (design Solicitud-Paso3, HU-21.3): everything that was captured, before sending it.
  interface Props {
    captura: CapturaDatosGenerales;
    tarjetas: CapturaTarjeta[];
    catalogos: CatalogosSolicitud | undefined;
    enviando: boolean;
    /** Why it could not be sent. */
    error?: string | undefined;
    onEditar: (paso: 1 | 2) => void;
    onEnviar: () => void;
    etiqueta?: string;
    etiquetaEnviando?: string;
    departamento?: boolean;
  }

  let {
    captura,
    tarjetas,
    catalogos,
    enviando,
    error,
    onEditar,
    onEnviar,
    etiqueta = 'Enviar solicitud',
    etiquetaEnviando = 'Enviando…',
    departamento = false,
  }: Props = $props();

  const dia = (fecha: string) => fecha.split('-').reverse().join('/');
  const nombre = (valores: ValorSeleccionable[] | undefined, id: string) =>
    valores?.find((valor) => String(valor.id) === id)?.nombre ?? '';

  const generales = $derived<[string, string][]>([
    ['Número de oficio', captura.numOficio],
    ['Fecha del oficio', captura.fechaOficio && dia(captura.fechaOficio)],
    ['Dependencia o entidad solicitante', captura.dependenciaTexto],
    ['Área', captura.areaTexto],
    ['Responsable', captura.responsable],
    ['Proyecto', `${captura.proyectoTexto}${captura.proyecto ? '' : ' (proyecto nuevo)'}`],
    ['Comentarios adicionales', captura.comentarios],
  ]);

  /** What was filled in of a card, without its name and notes. */
  function detalle(t: CapturaTarjeta): [string, string][] {
    const lenguaje: [string, string][] = [
      ['Lenguaje o framework', t.lenguajeFramework],
      ['Versión del lenguaje', t.versionLenguaje],
    ];
    const propios: [string, string][] =
      t.tipo === 'aplicacion'
        ? [
            ['Tipo de componente', nombre(catalogos?.tipoComponente, t.tipoComponenteId)],
            ['Arquitectura', nombre(catalogos?.arquitectura, t.arquitecturaId)],
            ['Despliegue', nombre(catalogos?.despliegue, t.despliegueId)],
            ['Criticidad', nombre(catalogos?.criticidad, t.criticidadId)],
            ...lenguaje,
          ]
        : t.tipo === 'api'
          ? [
              ['Estilo de la API', nombre(catalogos?.estiloApi, t.estiloId)],
              ['Versión de la API', t.versionApi],
              ...lenguaje,
            ]
          : [
              ['Motor', t.motor],
              ['Versión del motor', t.version],
              ['Usuario de la base de datos', t.usuarioBd],
              ['Puerto', t.puerto],
            ];
    return [
      ...propios,
      ['Fecha de vencimiento', t.conFecha && t.fecha ? dia(t.fecha) : 'Indefinido'],
      ['Notas', t.notas],
    ].filter(([, valor]) => valor!.trim() !== '') as [string, string][];
  }
</script>

{#snippet datos(filas: [string, string][])}
  <dl class="m-0 grid grid-cols-[repeat(auto-fit,minmax(240px,1fr))] gap-x-6 gap-y-4">
    {#each filas as [etiqueta, valor] (etiqueta)}
      <div>
        <dt class="text-xs text-muted">{etiqueta}</dt>
        <dd class="m-0 text-[13px] break-words whitespace-pre-line text-ink">{valor || '—'}</dd>
      </div>
    {/each}
  </dl>
{/snippet}

<div class="flex flex-col gap-5">
  {#if !departamento}
    <p class="m-0 text-[13px] text-muted">
      Podrás editar o cancelar la solicitud mientras no esté finalizada.
    </p>
  {/if}

  <section class="rounded-lg border border-line bg-white p-6" aria-label="Datos generales">
    <header class="mb-4 flex items-center justify-between gap-3">
      <h2 class="m-0 text-lg font-semibold text-ink">Datos generales</h2>
      <Button variant="secondary" size="sm" disabled={enviando} onclick={() => onEditar(1)}>
        Editar datos generales
      </Button>
    </header>
    {@render datos(generales)}
  </section>

  <section class="rounded-lg border border-line bg-white p-6" aria-label="Elementos solicitados">
    <header class="mb-4 flex items-center justify-between gap-3">
      <h2 class="m-0 text-lg font-semibold text-ink">Elementos solicitados</h2>
      <Button variant="secondary" size="sm" disabled={enviando} onclick={() => onEditar(2)}>
        Editar elementos
      </Button>
    </header>
    <ul class="m-0 flex list-none flex-col gap-4 p-0">
      {#each tarjetas as tarjeta (tarjeta.clave)}
        <li class="rounded-md border border-line p-4">
          <h3 class="mt-0 mb-3 text-sm font-semibold break-all text-ink">
            {ETIQUETA_TIPO[tarjeta.tipo]} · {tarjeta.nombre}
          </h3>
          {@render datos(detalle(tarjeta))}
          {#if tarjeta.restoACargoDelDba && faltaConfiguracion(tarjeta)}
            <p class="mt-3 mb-0 text-xs text-muted">
              El resto de la configuración queda en manos del DBA.
            </p>
          {/if}
        </li>
      {/each}
    </ul>
  </section>

  {#if error}<Alert tone="danger">{error}</Alert>{/if}

  <div class="flex justify-end gap-2">
    <Button variant="secondary" disabled={enviando} onclick={() => onEditar(2)}>Regresar</Button>
    <Button disabled={enviando} onclick={onEnviar}>
      {enviando ? etiquetaEnviando : etiqueta}
    </Button>
  </div>
</div>
