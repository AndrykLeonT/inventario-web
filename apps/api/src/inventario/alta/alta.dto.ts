import { NotFoundException } from '@nestjs/common';
import {
  esEntidadAlta,
  validarDescripcion,
  validarDireccionIp,
  HOST_FQDN_MAX,
  MOTOR_MAX,
  PUERTO_MAX,
  RELACIONES_MAX,
  RESPALDO_FRECUENCIA_MAX,
  RESPALDO_NOMBRE_MAX,
  RESPALDO_RUTA_MAX,
  RESPALDO_UBICACION_MAX,
  RESPALDOS_MAX,
  RUTA_SERVIDOR_MAX,
  USUARIO_BD_MAX,
  LENGUAJE_FRAMEWORK_MAX,
  PROPIETARIO_MAX,
  REPOSITORIO_MAX,
  VERSION_TEXTO_MAX,
  validarNombreForti,
  validarCpu,
  validarDescripcionProyecto,
  validarEspacioDiscoGb,
  validarMemoriaGb,
  validarNombreHost,
  validarNombreObligatorio,
  validarNumDiscos,
  validarValorCatalogo,
  validarNombreIp,
  validarNombreRegistro,
  validarNombreTipoAsignacion,
  validarNotas,
  validarPuertaEnlace,
  validarSegmentoCidr,
  validarTextoMax,
  validarUbicacion,
  type AltaApiInput,
  type AltaAplicacionInput,
  type AltaBaseDatosInput,
  type AltaRespaldoInput,
  type AltaHostInput,
  type AltaIpInput,
  type AltaProyectoInput,
  type AltaServidorInput,
  type AltaRedInput,
  type AltaVlanInput,
  type AltaServicioInput,
  type EntidadAlta,
  type ValorCatalogoAlta,
  isDateOnly,
} from '@inventario/shared';
import { FieldsException } from '../../errors/fields.exception.js';

const INVALID = 'Hay datos que no son válidos.';
const MAX_ID = 2_147_483_647;
const NOT_FOUND = 'No se encontró ese formulario.';

/** An entity that has no alta yet is a 404, like a route that does not exist. */
export function parseAltaEntidad(value: string): EntidadAlta {
  if (!esEntidadAlta(value)) throw new NotFoundException(NOT_FOUND);
  return value;
}

export type AltaInput =
  | { entidad: 'red'; datos: AltaRedInput }
  | { entidad: 'vlan'; datos: AltaVlanInput }
  | { entidad: 'ip'; datos: AltaIpInput }
  | { entidad: 'host_fisico'; datos: AltaHostInput }
  | { entidad: 'servidor_virtual'; datos: AltaServidorInput }
  | { entidad: 'proyecto'; datos: AltaProyectoInput }
  | { entidad: 'aplicacion'; datos: AltaAplicacionInput }
  | { entidad: 'api'; datos: AltaApiInput }
  | { entidad: 'base_datos'; datos: AltaBaseDatosInput };

type Campos = Record<string, string>;

const record = (body: unknown): Record<string, unknown> =>
  typeof body === 'object' && body !== null && !Array.isArray(body)
    ? (body as Record<string, unknown>)
    : {};

/** A text of the form: only strings; an empty or missing optional text is `undefined`. A huge text is not worked on. */
function opcional(
  valor: unknown,
  techo: number,
  campos: Campos,
  campo: string,
): string | undefined {
  if (valor === undefined || valor === null || valor === '') return undefined;
  if (typeof valor !== 'string') {
    campos[campo] = 'Escribe un texto.';
    return undefined;
  }
  if (valor.length > techo * 4) {
    campos[campo] = 'El texto es demasiado largo.';
    return undefined;
  }
  const texto = valor.trim();
  return texto === '' ? undefined : texto;
}

/** A required text: what is not a text, or is huge, is the same as nothing, so the validator says it is missing. */
function requerido(valor: unknown, techo: number): string {
  return typeof valor === 'string' && valor.length <= techo * 4 ? valor.trim() : '';
}

const idValido = (valor: unknown): valor is number =>
  typeof valor === 'number' && Number.isInteger(valor) && valor >= 1 && valor <= MAX_ID;

/**
 * A value of a catalog: one chosen from the list (`{ id }`) or a name that is typed (`{ nombre }`). `eligeMensaje` is
 * what is said of an id that is not valid; the validator says what is wrong with a name.
 */
function valorCatalogo(
  valor: unknown,
  campos: Campos,
  campo: string,
  eligeMensaje: string,
  vacioMensaje: string,
  validarNombre: (texto: string) => string | null,
): ValorCatalogoAlta | undefined {
  const dato = record(valor);
  if (dato['id'] !== undefined) {
    if (idValido(dato['id'])) return { id: dato['id'] };
    campos[campo] = eligeMensaje;
    return undefined;
  }
  if (typeof dato['nombre'] === 'string' && dato['nombre'].length <= 600) {
    const nombre = dato['nombre'].trim();
    const problema = validarNombre(nombre);
    if (problema) campos[campo] = problema;
    else return { nombre };
    return undefined;
  }
  campos[campo] = vacioMensaje;
  return undefined;
}

/** What the optional texts have in common (description, notes, segment): each one is checked once it is a text. */
function revisar(
  campos: Campos,
  revisiones: readonly (readonly [string, string | undefined, (texto: string) => string | null])[],
): void {
  for (const [campo, texto, validar] of revisiones) {
    if (campos[campo] === undefined && texto !== undefined) {
      const problema = validar(texto);
      if (problema) campos[campo] = problema;
    }
  }
}

/** A number of the form: only a JSON number; `null` and missing are the same as empty. */
function numeroOpcional(
  dato: Record<string, unknown>,
  campo: string,
  campos: Campos,
  validar: (n: number) => string | null,
): number | undefined {
  const valor = dato[campo];
  if (valor === undefined || valor === null) return undefined;
  const problema = typeof valor === 'number' ? validar(valor) : 'Escribe un número.';
  if (problema) {
    campos[campo] = problema;
    return undefined;
  }
  return valor as number;
}

/** A catalog value that may be left out: chosen (`{ id }`) or typed (`{ nombre }`). */
function catalogoOpcional(
  dato: Record<string, unknown>,
  campo: string,
  campos: Campos,
  eligeMensaje: string,
  etiqueta: string,
): ValorCatalogoAlta | undefined {
  if (dato[campo] === undefined || dato[campo] === null) return undefined;
  return valorCatalogo(
    dato[campo],
    campos,
    campo,
    eligeMensaje,
    `Elige o escribe ${etiqueta}.`,
    (texto) => validarValorCatalogo(texto, etiqueta),
  );
}

/** A yes/no that is not asked for: missing is No, anything that is not a boolean is refused. */
function siNoOpcional(dato: Record<string, unknown>, campo: string, campos: Campos): boolean {
  const valor = dato[campo];
  if (valor === undefined || valor === null) return false;
  if (typeof valor !== 'boolean') campos[campo] = 'Indica Sí o No.';
  return valor === true;
}

function parseProyecto(body: unknown): AltaInput {
  const dato = record(body);
  const campos: Campos = {};

  const nombre = requerido(dato['nombre'], 150);
  const problemaNombre = validarNombreRegistro(nombre);
  if (problemaNombre) campos['nombre'] = problemaNombre;

  const dependencia = valorCatalogo(
    dato['dependencia'],
    campos,
    'dependencia',
    'Elige una dependencia de la lista.',
    'Elige o escribe la dependencia.',
    (texto) => validarNombreObligatorio(texto, 'la dependencia'),
  );
  const area = catalogoOpcional(dato, 'area', campos, 'Elige un área de la lista.', 'el área');
  const descripcion = opcional(dato['descripcion'], 4000, campos, 'descripcion');
  const notas = opcional(dato['notas'], 4000, campos, 'notas');
  const activo = activoValido(dato, campos, 'activo');
  revisar(campos, [
    ['descripcion', descripcion, validarDescripcionProyecto],
    ['notas', notas, validarNotas],
  ]);
  fallar(campos);

  return {
    entidad: 'proyecto',
    datos: {
      nombre,
      dependencia: dependencia!,
      activo,
      ...(area !== undefined && { area }),
      ...(descripcion !== undefined && { descripcion }),
      ...(notas !== undefined && { notas }),
    },
  };
}

/** An optional text of the extension of a servicio: as long as its column, and `etiqueta` names it in the message. */
function textoDelServicio(
  dato: Record<string, unknown>,
  campo: string,
  max: number,
  etiqueta: string,
  campos: Campos,
): string | undefined {
  const texto = opcional(dato[campo], max, campos, campo);
  if (texto !== undefined && campos[campo] === undefined) {
    const problema = validarTextoMax(texto, max, etiqueta);
    if (problema) campos[campo] = problema;
  }
  return texto;
}

/**
 * A list of ids of servicios that the new one depends on (HU-14): missing or null is none, the same id twice is one, and
 * a list that is not of ids or has too many is refused under its field.
 */
function listaDeIds(
  valor: unknown,
  campo: string,
  campos: Campos,
  mensaje: string,
): number[] | undefined {
  if (valor === undefined || valor === null) return undefined;
  if (!Array.isArray(valor) || !valor.every(idValido)) {
    campos[campo] = mensaje;
    return undefined;
  }
  const ids = [...new Set(valor)];
  if (ids.length > RELACIONES_MAX) {
    campos[campo] = `Se pueden elegir hasta ${RELACIONES_MAX} servicios.`;
    return undefined;
  }
  return ids.length === 0 ? undefined : ids;
}

/** The alta of an aplicacion or an API (HU-12, D-126): what they have in common and then what each one adds. */
function parseServicio(tipo: 'aplicacion' | 'api', body: unknown): AltaInput {
  const dato = record(body);
  const campos: Campos = {};

  const nombre = requerido(dato['nombre'], 150);
  const problemaNombre = validarNombreRegistro(nombre);
  if (problemaNombre) campos['nombre'] = problemaNombre;

  let proyectoId = 0;
  if (idValido(dato['proyectoId'])) proyectoId = dato['proyectoId'];
  else campos['proyectoId'] = 'Elige un proyecto de la lista.';
  let servidorVirtualId: number | undefined;
  if (dato['servidorVirtualId'] !== undefined && dato['servidorVirtualId'] !== null) {
    if (idValido(dato['servidorVirtualId'])) servidorVirtualId = dato['servidorVirtualId'];
    else campos['servidorVirtualId'] = 'Elige un servidor virtual de la lista.';
  }

  const criticidad = catalogoOpcional(
    dato,
    'criticidad',
    campos,
    'Elige una criticidad de la lista.',
    'la criticidad',
  );
  const despliegue = catalogoOpcional(
    dato,
    'despliegue',
    campos,
    'Elige un despliegue de la lista.',
    'el despliegue',
  );
  const lenguajeFramework = textoDelServicio(
    dato,
    'lenguajeFramework',
    LENGUAJE_FRAMEWORK_MAX,
    'El lenguaje o framework',
    campos,
  );
  const versionLenguaje = textoDelServicio(
    dato,
    'versionLenguaje',
    VERSION_TEXTO_MAX,
    'La versión del lenguaje',
    campos,
  );
  const repositorio = textoDelServicio(
    dato,
    'repositorio',
    REPOSITORIO_MAX,
    'El repositorio',
    campos,
  );
  const propietario = textoDelServicio(
    dato,
    'propietario',
    PROPIETARIO_MAX,
    'El propietario',
    campos,
  );
  const consume = listaDeIds(
    dato['consume'],
    'consume',
    campos,
    'Elige las aplicaciones y APIs de la lista.',
  );
  const consulta = listaDeIds(
    dato['consulta'],
    'consulta',
    campos,
    'Elige las bases de datos de la lista.',
  );
  const notas = opcional(dato['notas'], 4000, campos, 'notas');
  const activo = activoValido(dato, campos, 'activa');

  const comun: AltaServicioInput = {
    nombre,
    proyectoId,
    activo,
    ...(servidorVirtualId !== undefined && { servidorVirtualId }),
    ...(consume !== undefined && { consume }),
    ...(consulta !== undefined && { consulta }),
    ...(criticidad !== undefined && { criticidad }),
    ...(despliegue !== undefined && { despliegue }),
    ...(lenguajeFramework !== undefined && { lenguajeFramework }),
    ...(versionLenguaje !== undefined && { versionLenguaje }),
    ...(repositorio !== undefined && { repositorio }),
    ...(propietario !== undefined && { propietario }),
    ...(notas !== undefined && { notas }),
  };

  if (tipo === 'api') {
    const estilo = catalogoOpcional(
      dato,
      'estilo',
      campos,
      'Elige un estilo de la lista.',
      'el estilo de la API',
    );
    const versionApi = textoDelServicio(
      dato,
      'versionApi',
      VERSION_TEXTO_MAX,
      'La versión de la API',
      campos,
    );
    revisar(campos, [['notas', notas, validarNotas]]);
    fallar(campos);
    return {
      entidad: 'api',
      datos: {
        ...comun,
        ...(estilo !== undefined && { estilo }),
        ...(versionApi !== undefined && { versionApi }),
      },
    };
  }

  const tipoComponente = catalogoOpcional(
    dato,
    'tipoComponente',
    campos,
    'Elige un tipo de componente de la lista.',
    'el tipo de componente',
  );
  const arquitectura = catalogoOpcional(
    dato,
    'arquitectura',
    campos,
    'Elige una arquitectura de la lista.',
    'la arquitectura',
  );
  const hostFqdn = textoDelServicio(dato, 'hostFqdn', HOST_FQDN_MAX, 'El host o FQDN', campos);
  let esPropia: boolean | undefined;
  if (dato['esPropia'] !== undefined && dato['esPropia'] !== null) {
    if (typeof dato['esPropia'] === 'boolean') esPropia = dato['esPropia'];
    else campos['esPropia'] = 'Indica Sí o No.';
  }
  revisar(campos, [['notas', notas, validarNotas]]);
  fallar(campos);
  return {
    entidad: 'aplicacion',
    datos: {
      ...comun,
      ...(tipoComponente !== undefined && { tipoComponente }),
      ...(arquitectura !== undefined && { arquitectura }),
      ...(esPropia !== undefined && { esPropia }),
      ...(hostFqdn !== undefined && { hostFqdn }),
    },
  };
}

/** The respaldos of an alta of a base de datos: a list of rows, each with optional texts; an error says its row. */
function parseRespaldos(valor: unknown, campos: Campos): AltaRespaldoInput[] {
  if (valor === undefined || valor === null) return [];
  if (!Array.isArray(valor)) {
    campos['respaldos'] = 'Los respaldos no tienen un formato válido.';
    return [];
  }
  if (valor.length > RESPALDOS_MAX) {
    campos['respaldos'] = `Se pueden agregar hasta ${RESPALDOS_MAX} respaldos.`;
    return [];
  }
  const respaldos: AltaRespaldoInput[] = [];
  valor.forEach((fila: unknown, i) => {
    const dato = record(fila);
    const texto = (campo: string, max: number, etiqueta: string): string | undefined => {
      const clave = `respaldos.${i}.${campo}`;
      const valorTexto = opcional(dato[campo], max, campos, clave);
      if (valorTexto !== undefined && campos[clave] === undefined) {
        const problema = validarTextoMax(valorTexto, max, etiqueta);
        if (problema) campos[clave] = problema;
      }
      return valorTexto;
    };
    // Editing, the row says which respaldo it is; in an alta the service refuses it
    let id: number | undefined;
    if (dato['id'] !== undefined && dato['id'] !== null) {
      if (idValido(dato['id'])) id = dato['id'];
      else campos[`respaldos.${i}`] = 'El respaldo no es válido.';
    }
    const nombre = texto('nombre', RESPALDO_NOMBRE_MAX, 'El nombre del respaldo');
    const ubicacion = texto('ubicacion', RESPALDO_UBICACION_MAX, 'La ubicación');
    const ruta = texto('ruta', RESPALDO_RUTA_MAX, 'La ruta');
    const frecuencia = texto('frecuencia', RESPALDO_FRECUENCIA_MAX, 'La frecuencia');
    const notas = opcional(dato['notas'], 4000, campos, `respaldos.${i}.notas`);
    if (notas !== undefined && campos[`respaldos.${i}.notas`] === undefined) {
      const problema = validarNotas(notas);
      if (problema) campos[`respaldos.${i}.notas`] = problema;
    }
    const algo = [nombre, ubicacion, ruta, frecuencia, notas].some((x) => x !== undefined);
    if (!algo && !Object.keys(campos).some((k) => k.startsWith(`respaldos.${i}.`))) {
      campos[`respaldos.${i}`] = 'Escribe al menos un dato del respaldo o quita la fila.';
    }
    respaldos.push({
      ...(id !== undefined && { id }),
      ...(nombre !== undefined && { nombre }),
      ...(ubicacion !== undefined && { ubicacion }),
      ...(ruta !== undefined && { ruta }),
      ...(frecuencia !== undefined && { frecuencia }),
      ...(notas !== undefined && { notas }),
    });
  });
  return respaldos;
}

/** The alta of a base de datos (HU-13, D-127): the servicio, its own data and its respaldos. */
function parseBaseDatos(body: unknown): AltaInput {
  const dato = record(body);
  const campos: Campos = {};

  const nombre = requerido(dato['nombre'], 150);
  const problemaNombre = validarNombreRegistro(nombre);
  if (problemaNombre) campos['nombre'] = problemaNombre;

  let proyectoId = 0;
  if (idValido(dato['proyectoId'])) proyectoId = dato['proyectoId'];
  else campos['proyectoId'] = 'Elige un proyecto de la lista.';
  let servidorVirtualId: number | undefined;
  if (dato['servidorVirtualId'] !== undefined && dato['servidorVirtualId'] !== null) {
    if (idValido(dato['servidorVirtualId'])) servidorVirtualId = dato['servidorVirtualId'];
    else campos['servidorVirtualId'] = 'Elige un servidor virtual de la lista.';
  }
  const criticidad = catalogoOpcional(
    dato,
    'criticidad',
    campos,
    'Elige una criticidad de la lista.',
    'la criticidad',
  );
  const estadoRespaldo = catalogoOpcional(
    dato,
    'estadoRespaldo',
    campos,
    'Elige un estado de respaldo de la lista.',
    'el estado del respaldo',
  );
  const motor = textoDelServicio(dato, 'motor', MOTOR_MAX, 'El motor', campos);
  const version = textoDelServicio(dato, 'version', VERSION_TEXTO_MAX, 'La versión', campos);
  const puerto = textoDelServicio(dato, 'puerto', PUERTO_MAX, 'El puerto', campos);
  const rutaServidor = textoDelServicio(
    dato,
    'rutaServidor',
    RUTA_SERVIDOR_MAX,
    'La ruta en el servidor',
    campos,
  );
  const usuarioBd = textoDelServicio(
    dato,
    'usuarioBd',
    USUARIO_BD_MAX,
    'El usuario de la base de datos',
    campos,
  );
  let enContenedor: boolean | undefined;
  if (dato['enContenedor'] !== undefined && dato['enContenedor'] !== null) {
    if (typeof dato['enContenedor'] === 'boolean') enContenedor = dato['enContenedor'];
    else campos['enContenedor'] = 'Indica Sí o No.';
  }
  const respaldos = parseRespaldos(dato['respaldos'], campos);
  const notas = opcional(dato['notas'], 4000, campos, 'notas');
  const activo = activoValido(dato, campos, 'activa');
  revisar(campos, [['notas', notas, validarNotas]]);
  fallar(campos);
  return {
    entidad: 'base_datos',
    datos: {
      nombre,
      proyectoId,
      activo,
      respaldos,
      ...(servidorVirtualId !== undefined && { servidorVirtualId }),
      ...(criticidad !== undefined && { criticidad }),
      ...(estadoRespaldo !== undefined && { estadoRespaldo }),
      ...(motor !== undefined && { motor }),
      ...(version !== undefined && { version }),
      ...(puerto !== undefined && { puerto }),
      ...(enContenedor !== undefined && { enContenedor }),
      ...(rutaServidor !== undefined && { rutaServidor }),
      ...(usuarioBd !== undefined && { usuarioBd }),
      ...(notas !== undefined && { notas }),
    },
  };
}

function parseServidor(body: unknown): AltaInput {
  const dato = record(body);
  const campos: Campos = {};

  const nombre = requerido(dato['nombre'], 150);
  const problemaNombre = validarNombreRegistro(nombre);
  if (problemaNombre) campos['nombre'] = problemaNombre;

  const cpu = numeroOpcional(dato, 'cpu', campos, validarCpu);
  const memoriaGb = numeroOpcional(dato, 'memoriaGb', campos, validarMemoriaGb);
  const numDiscos = numeroOpcional(dato, 'numDiscos', campos, validarNumDiscos);
  const espacioDiscoGb = numeroOpcional(dato, 'espacioDiscoGb', campos, validarEspacioDiscoGb);
  const sistemaOperativo = catalogoOpcional(
    dato,
    'sistemaOperativo',
    campos,
    'Elige un sistema operativo de la lista.',
    'el sistema operativo',
  );
  const versionDocker = catalogoOpcional(
    dato,
    'versionDocker',
    campos,
    'Elige una versión de Docker de la lista.',
    'la versión de Docker',
  );
  const versionCompose = catalogoOpcional(
    dato,
    'versionCompose',
    campos,
    'Elige una versión de Docker Compose de la lista.',
    'la versión de Docker Compose',
  );

  let hostFisicoId = 0;
  if (idValido(dato['hostFisicoId'])) hostFisicoId = dato['hostFisicoId'];
  else campos['hostFisicoId'] = 'Elige un host físico de la lista.';
  let ipId: number | undefined;
  if (dato['ipId'] !== undefined && dato['ipId'] !== null) {
    if (idValido(dato['ipId'])) ipId = dato['ipId'];
    else campos['ipId'] = 'Elige una IP de la lista.';
  }

  const migrarNube = siNoOpcional(dato, 'migrarNube', campos);
  const convertirContenedor = siNoOpcional(dato, 'convertirContenedor', campos);
  const notas = opcional(dato['notas'], 4000, campos, 'notas');
  const activo = activoValido(dato, campos, 'activo');
  revisar(campos, [['notas', notas, validarNotas]]);
  fallar(campos);

  return {
    entidad: 'servidor_virtual',
    datos: {
      nombre,
      hostFisicoId,
      migrarNube,
      convertirContenedor,
      activo,
      ...(cpu !== undefined && { cpu }),
      ...(memoriaGb !== undefined && { memoriaGb }),
      ...(numDiscos !== undefined && { numDiscos }),
      ...(espacioDiscoGb !== undefined && { espacioDiscoGb }),
      ...(sistemaOperativo !== undefined && { sistemaOperativo }),
      ...(versionDocker !== undefined && { versionDocker }),
      ...(versionCompose !== undefined && { versionCompose }),
      ...(ipId !== undefined && { ipId }),
      ...(notas !== undefined && { notas }),
    },
  };
}

const activoValido = (
  dato: Record<string, unknown>,
  campos: Campos,
  activo = 'activa',
): boolean => {
  if (typeof dato['activo'] !== 'boolean') campos['activo'] = `Indica si está ${activo}.`;
  return dato['activo'] === true;
};

const fallar = (campos: Campos): void => {
  if (Object.keys(campos).length > 0) {
    throw new FieldsException(400, 'invalid_request', INVALID, campos);
  }
};

/**
 * The body of POST /inventario/:entidad. What is not valid is a 400 that names each field (the web writes the message
 * under it); the optional texts that come empty are left out.
 */
export function parseAltaDto(entidad: EntidadAlta, body: unknown): AltaInput {
  const alta = parseDatos(entidad, body);
  // The fecha de vencimiento is the same for the ones that have it (HU-46): the red and the host do not
  const escrita = record(body)['fechaVencimiento'];
  if (entidad === 'red' || entidad === 'host_fisico') return alta;
  if (escrita === undefined || escrita === null || escrita === '') return alta;
  if (!isDateOnly(escrita)) fallar({ fechaVencimiento: 'Escribe una fecha válida.' });
  return { ...alta, datos: { ...alta.datos, fechaVencimiento: escrita as string } } as AltaInput;
}

function parseDatos(entidad: EntidadAlta, body: unknown): AltaInput {
  if (entidad === 'ip') return parseIp(body);
  if (entidad === 'host_fisico') return parseHost(body);
  if (entidad === 'servidor_virtual') return parseServidor(body);
  if (entidad === 'proyecto') return parseProyecto(body);
  if (entidad === 'aplicacion' || entidad === 'api') return parseServicio(entidad, body);
  if (entidad === 'base_datos') return parseBaseDatos(body);
  return parseRedOVlan(entidad, body);
}

function parseHost(body: unknown): AltaInput {
  const dato = record(body);
  const campos: Campos = {};

  const nombre = requerido(dato['nombre'], 255);
  const problemaNombre = validarNombreHost(nombre);
  if (problemaNombre) campos['nombre'] = problemaNombre;

  const descripcion = opcional(dato['descripcion'], 255, campos, 'descripcion');
  const ubicacion = opcional(dato['ubicacion'], 150, campos, 'ubicacion');
  const notas = opcional(dato['notas'], 4000, campos, 'notas');
  // The IP is optional: it is chosen from the list of the free ones, so only its id travels
  let ipId: number | undefined;
  if (dato['ipId'] !== undefined && dato['ipId'] !== null) {
    if (idValido(dato['ipId'])) ipId = dato['ipId'];
    else campos['ipId'] = 'Elige una IP de la lista.';
  }
  const activo = activoValido(dato, campos, 'activo');
  revisar(campos, [
    ['descripcion', descripcion, validarDescripcion],
    ['ubicacion', ubicacion, validarUbicacion],
    ['notas', notas, validarNotas],
  ]);
  fallar(campos);

  return {
    entidad: 'host_fisico',
    datos: {
      nombre,
      activo,
      ...(descripcion !== undefined && { descripcion }),
      ...(ipId !== undefined && { ipId }),
      ...(ubicacion !== undefined && { ubicacion }),
      ...(notas !== undefined && { notas }),
    },
  };
}

function parseIp(body: unknown): AltaInput {
  const dato = record(body);
  const campos: Campos = {};

  const direccion = requerido(dato['direccion'], 15);
  const problemaDireccion = validarDireccionIp(direccion);
  if (problemaDireccion) campos['direccion'] = problemaDireccion;

  let vlanId = 0;
  if (idValido(dato['vlanId'])) vlanId = dato['vlanId'];
  else campos['vlanId'] = 'Elige una VLAN de la lista.';

  const nombre = opcional(dato['nombre'], 150, campos, 'nombre');
  const tipoAsignacion = valorCatalogo(
    dato['tipoAsignacion'],
    campos,
    'tipoAsignacion',
    'Elige un tipo de asignación de la lista.',
    'Elige o escribe un tipo de asignación.',
    validarNombreTipoAsignacion,
  );
  const notas = opcional(dato['notas'], 4000, campos, 'notas');
  const activo = activoValido(dato, campos);
  revisar(campos, [
    ['nombre', nombre, validarNombreIp],
    ['notas', notas, validarNotas],
  ]);
  fallar(campos);

  return {
    entidad: 'ip',
    datos: {
      direccion,
      vlanId,
      tipoAsignacion: tipoAsignacion!,
      activo,
      ...(nombre !== undefined && { nombre }),
      ...(notas !== undefined && { notas }),
    },
  };
}

function parseRedOVlan(entidad: 'red' | 'vlan', body: unknown): AltaInput {
  const dato = record(body);
  const campos: Campos = {};

  const nombre = requerido(dato['nombre'], 150);
  const problemaNombre = validarNombreRegistro(nombre);
  if (problemaNombre) campos['nombre'] = problemaNombre;

  const fortiElegido = valorCatalogo(
    dato['forti'],
    campos,
    'forti',
    'Elige un forti de la lista.',
    'Elige o escribe un forti.',
    validarNombreForti,
  );
  const descripcion = opcional(dato['descripcion'], 255, campos, 'descripcion');
  const segmentoCidr = opcional(dato['segmentoCidr'], 18, campos, 'segmentoCidr');
  const notas = opcional(dato['notas'], 4000, campos, 'notas');
  const activo = activoValido(dato, campos);
  revisar(campos, [
    ['descripcion', descripcion, validarDescripcion],
    ['segmentoCidr', segmentoCidr, validarSegmentoCidr],
    ['notas', notas, validarNotas],
  ]);

  let redId = 0;
  let puertaEnlace: string | undefined;
  if (entidad === 'vlan') {
    if (idValido(dato['redId'])) redId = dato['redId'];
    else campos['redId'] = 'Elige una red de la lista.';
    puertaEnlace = opcional(dato['puertaEnlace'], 15, campos, 'puertaEnlace');
    revisar(campos, [['puertaEnlace', puertaEnlace, validarPuertaEnlace]]);
  }
  fallar(campos);

  const comun: AltaRedInput = {
    nombre,
    forti: fortiElegido!,
    activo,
    ...(descripcion !== undefined && { descripcion }),
    ...(segmentoCidr !== undefined && { segmentoCidr }),
    ...(notas !== undefined && { notas }),
  };
  return entidad === 'red'
    ? { entidad, datos: comun }
    : {
        entidad,
        datos: { ...comun, redId, ...(puertaEnlace !== undefined && { puertaEnlace }) },
      };
}
