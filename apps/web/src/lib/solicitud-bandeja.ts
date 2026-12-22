// The tray of the administrador (HU-26): what is asked lives in the address, as in the listings. Throws `ApiError`.
import {
  SOLICITUD_ESTADOS,
  TAMANO_TODOS,
  TAMANOS_PAGINA,
  type BandejaConsulta,
  type BandejaOpciones,
  type BandejaRespuesta,
  type TamanoPagina,
} from '@inventario/shared';
import { api, type ApiClient } from '#lib/api/client.ts';

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^[1-9]\d{0,8}$/;

/** What the address says; what is not valid in it is ignored. */
export function bandejaDesdeParametros(parametros: Pick<URLSearchParams, 'get'>): BandejaConsulta {
  const consulta: BandejaConsulta = {};
  const estado = SOLICITUD_ESTADOS.find((e) => e === parametros.get('estado'));
  if (estado) consulta.estado = estado;
  for (const clave of ['encargado', 'programador', 'pagina'] as const) {
    const valor = parametros.get(clave) ?? '';
    if (ID.test(valor)) consulta[clave] = Number(valor);
  }
  for (const clave of ['buscar', 'proyecto'] as const) {
    const texto = parametros.get(clave)?.trim();
    if (texto) consulta[clave] = texto;
  }
  for (const clave of ['desde', 'hasta'] as const) {
    const valor = parametros.get(clave) ?? '';
    if (FECHA.test(valor)) consulta[clave] = valor;
  }
  const tamano = parametros.get('tamano');
  if (tamano === TAMANO_TODOS) consulta.tamano = TAMANO_TODOS;
  else {
    const numero = TAMANOS_PAGINA.find((t) => String(t) === tamano);
    if (numero) consulta.tamano = numero as TamanoPagina;
  }
  return consulta;
}

export function bandejaAParametros(consulta: BandejaConsulta): URLSearchParams {
  const parametros = new URLSearchParams();
  for (const [clave, valor] of Object.entries(consulta)) {
    if (valor !== undefined && valor !== '') parametros.set(clave, String(valor));
  }
  return parametros;
}

/** The tray of everything, or the archive of the closed ones (HU-33). */
export type Bandeja = 'bandeja' | 'archivo';

export const pedirBandeja = (
  consulta: BandejaConsulta,
  cual: Bandeja = 'bandeja',
  client: ApiClient = api,
) => {
  const texto = bandejaAParametros(consulta).toString();
  return client.get<BandejaRespuesta>(`/solicitudes/${cual}${texto && `?${texto}`}`);
};

export const pedirOpcionesBandeja = (cual: Bandeja = 'bandeja', client: ApiClient = api) =>
  client.get<BandejaOpciones>(`/solicitudes/${cual}/opciones`);
