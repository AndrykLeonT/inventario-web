<script lang="ts">
  import { ROLES, ROL_ETIQUETA, type Direccion, type Rol, type Sugerencia, type TamanoPagina } from '@inventario/shared';
  import { page } from '$app/state';
  import AppShell from '#lib/components/layout/AppShell.svelte';
  import Alert from '#lib/components/ui/Alert.svelte';
  import Button from '#lib/components/ui/Button.svelte';
  import type { ApiClient } from '#lib/api/client.ts';
  import Checkbox from '#lib/components/ui/Checkbox.svelte';
  import DataTable from '#lib/components/table/DataTable.svelte';
  import type { Columna } from '#lib/components/table/tipos.ts';
  import Datalist from '#lib/components/ui/Datalist.svelte';
  import FormField from '#lib/components/ui/FormField.svelte';
  import Input from '#lib/components/ui/Input.svelte';
  import Textarea from '#lib/components/ui/Textarea.svelte';
  import { dialogs } from '#lib/feedback/dialogs.svelte.ts';
  import { toast } from '#lib/feedback/toast.svelte.ts';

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
  let lastAnswer = $state('(ninguna todavía)');
  let proyecto = $state('');
  let proyectoElegido = $state<Sugerencia | null>(null);

  // Example data for the field with suggestions (HU-06): it works without a session, with no API.
  const PROYECTOS: Sugerencia[] = [
    { id: 1, valor: 'Sistema de becas' },
    { id: 2, valor: 'Sistema de nómina' },
    { id: 3, valor: 'Portal de trámites' },
  ];
  const norm = (texto: string) => texto.normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase().replace(/[\s_-]+/g, '');
  const ejemplo = {
    get: async (path: string) => {
      const q = norm(new URL(path, 'http://x').searchParams.get('q') ?? '');
      const hallados = PROYECTOS.filter((p) => norm(p.valor).includes(q) || (q.length >= 4 && q.includes(norm(p.valor))));
      if (!path.startsWith('/sugerencias/parecido')) return hallados;
      const exacto = PROYECTOS.find((p) => norm(p.valor) === q) ?? null;
      return { exacto, similares: hallados.filter((p) => p !== exacto) };
    },
  } as unknown as ApiClient;

  async function ask(options: Parameters<typeof dialogs.confirm>[0]) {
    const result = await dialogs.confirm(options);
    lastAnswer = JSON.stringify(result);
  }

  // Example data for the table (HU-16.2): 40 fake VLANs that are sorted and paged here, in the browser, with no API.
  interface VlanEjemplo {
    id: number;
    nombre: string;
    red: string;
    ips: number;
    estado: string;
  }
  const todasLasVlan: VlanEjemplo[] = Array.from({ length: 40 }, (_, i) => ({
    id: i + 1,
    nombre: `VLAN de ejemplo ${String(i + 1).padStart(2, '0')}`,
    red: ['Red de servidores', 'Red de usuarios', 'Red de impresión'][i % 3]!,
    ips: (i * 7) % 60,
    estado: i % 5 === 4 ? 'Inactivo' : 'Activo',
  }));
  const columnasEjemplo: Columna<VlanEjemplo>[] = [
    { clave: 'nombre', titulo: 'Nombre', ordenable: true },
    { clave: 'red', titulo: 'Red', ordenable: true },
    { clave: 'ips', titulo: 'IP', ordenable: true, alinear: 'derecha', ancho: '8rem' },
    { clave: 'estado', titulo: 'Estado de registro', ordenable: true, ancho: '11rem' },
  ];
  let tablaPagina = $state(1);
  let tablaTamano = $state<TamanoPagina>(12);
  let tablaOrden = $state<string | undefined>();
  let tablaDir = $state<Direccion | undefined>();
  const tablaOrdenadas = $derived(
    tablaOrden === undefined
      ? todasLasVlan
      : [...todasLasVlan].sort((a, b) => {
          const x = a[tablaOrden as keyof VlanEjemplo];
          const y = b[tablaOrden as keyof VlanEjemplo];
          return (x < y ? -1 : x > y ? 1 : a.id - b.id) * (tablaDir === 'desc' ? -1 : 1);
        }),
  );
  const tablaFilas = $derived(
    tablaTamano === 'todos'
      ? tablaOrdenadas
      : tablaOrdenadas.slice((tablaPagina - 1) * tablaTamano, tablaPagina * tablaTamano),
  );
  function ordenarEjemplo(clave: string) {
    if (tablaOrden !== clave) [tablaOrden, tablaDir] = [clave, 'asc'];
    else if (tablaDir === 'asc') tablaDir = 'desc';
    else [tablaOrden, tablaDir] = [undefined, undefined];
    tablaPagina = 1;
  }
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

    <section class="flex flex-col gap-4 rounded-lg border border-line bg-white p-6">
      <h2 class="text-sm font-semibold">Avisos, alertas y diálogos (HT-25)</h2>
      <div class="flex flex-wrap gap-2">
        <Button variant="secondary" onclick={() => toast.success("Cambios guardados")}>Aviso verde</Button>
        <Button variant="secondary" onclick={() => toast.error("No se pudo guardar.", { detail: "Código: 7bee972b-9f91" })}>
          Aviso rojo
        </Button>
        <Button
          variant="secondary"
          onclick={() =>
            ask({ title: "¿Cancelar la solicitud?", description: "Esta acción no se puede deshacer.", reason: "optional", cancelLabel: "Regresar", confirmLabel: "Cancelar solicitud", tone: "danger" })}
        >
          Confirmar (motivo opcional)
        </Button>
        <Button
          variant="secondary"
          onclick={() => ask({ title: "¿Reabrir la solicitud?", reason: "required", confirmLabel: "Reabrir" })}
        >
          Confirmar (motivo obligatorio)
        </Button>
        <Button
          variant="secondary"
          onclick={() =>
            dialogs.showBlocked({
              title: "No se puede eliminar este proyecto",
              description: "El proyecto Sistema de becas tiene servicios vigentes. Reasígnalos o elimínalos antes de continuar.",
              items: [
                { label: "Portal de becas", detail: "Aplicación" },
                { label: "API de becas", detail: "API" },
                { label: "BD de becas: sin crear", href: "/vista-previa" },
              ],
            })}
        >
          Diálogo bloqueante
        </Button>
      </div>
      <p class="text-xs text-muted">Última respuesta de un diálogo: <code>{lastAnswer}</code></p>
      <Alert tone="neutral">Aviso neutro dentro de la página.</Alert>
      <Alert tone="warning">Aviso amarillo dentro de la página.</Alert>
      <Alert tone="danger">Usuario o contraseña incorrectos. Revisa tus datos e intenta de nuevo.</Alert>
    </section>

    <section class="flex flex-col gap-4 rounded-lg border border-line bg-white p-6">
      <h2 class="text-sm font-semibold">Campo con sugerencias (HU-06)</h2>
      <p class="text-xs text-muted">
        Con datos de ejemplo: escribe «sist» para ver la lista, o «Sistema de beca» y sal del campo para ver el aviso.
      </p>
      <FormField id="proyecto-ejemplo" label="Proyecto" required>
        {#snippet control(field)}
          <Datalist {...field} entidad="proyecto" cliente={ejemplo} bind:value={proyecto} bind:seleccion={proyectoElegido} />
        {/snippet}
      </FormField>
      <p class="text-xs text-muted">Elegido: <code>{proyectoElegido ? proyectoElegido.valor : '(texto nuevo)'}</code></p>
    </section>

    <section class="flex flex-col gap-4 rounded-lg border border-line bg-white p-6">
      <h2 class="text-sm font-semibold">Tabla de listados (HU-16.2)</h2>
      <p class="text-xs text-muted">
        40 VLAN de ejemplo: ordena con el encabezado, cambia de página y de tamaño. Con 12 filas caben sin desplazarse;
        con más, solo las filas se mueven y el encabezado y el pie se quedan.
      </p>
      <div class="flex h-120 flex-col">
        <DataTable
          etiqueta="VLAN de ejemplo"
          columnas={columnasEjemplo}
          filas={tablaFilas}
          total={todasLasVlan.length}
          pagina={tablaPagina}
          tamano={tablaTamano}
          orden={tablaOrden}
          dir={tablaDir}
          onpagina={(n) => (tablaPagina = n)}
          ontamano={(t) => [tablaTamano, tablaPagina] = [t, 1]}
          onorden={ordenarEjemplo}
        />
      </div>
    </section>
  </div>
</AppShell>
