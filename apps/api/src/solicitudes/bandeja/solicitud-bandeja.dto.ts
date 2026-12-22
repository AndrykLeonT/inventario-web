import {
  isDateOnly,
  SOLICITUD_ESTADOS,
  TAMANO_TODOS,
  TAMANOS_PAGINA,
  type BandejaConsulta,
  type TamanoPagina,
} from '@inventario/shared';
import { FieldsException } from '../../errors/fields.exception.js';

const ID = /^[1-9]\d{0,8}$/;
const PAGE = /^[1-9]\d{0,5}$/;
const PROYECTO_MAX = 150;

/** The query of GET /solicitudes/bandeja. What is not valid is a 400 that names the parameter, as in the listings. */
export function parseBandejaConsulta(query: unknown): BandejaConsulta {
  const params =
    typeof query === 'object' && query !== null ? (query as Record<string, unknown>) : {};
  const consulta: BandejaConsulta = {};
  const fields: Record<string, string> = {};

  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === '') continue;
    if (typeof value !== 'string') {
      fields[key] = 'Escribe un solo valor.';
    } else if (key === 'estado') {
      const estado = SOLICITUD_ESTADOS.find((e) => e === value);
      if (estado) consulta.estado = estado;
      else fields[key] = 'Elige un estado de la lista.';
    } else if (key === 'encargado' || key === 'programador') {
      if (ID.test(value)) consulta[key] = Number(value);
      else fields[key] = 'Elige un valor de la lista.';
    } else if (key === 'proyecto' || key === 'buscar') {
      if (value.length > PROYECTO_MAX) fields[key] = 'La búsqueda es demasiado larga.';
      else if (value.trim() !== '') consulta[key] = value.trim();
    } else if (key === 'desde' || key === 'hasta') {
      if (isDateOnly(value)) consulta[key] = value;
      else fields[key] = 'Escribe una fecha válida.';
    } else if (key === 'pagina') {
      if (PAGE.test(value)) consulta.pagina = Number(value);
      else fields[key] = 'La página no es válida.';
    } else if (key === 'tamano') {
      const numero = TAMANOS_PAGINA.find((t) => String(t) === value);
      if (value === TAMANO_TODOS) consulta.tamano = TAMANO_TODOS;
      else if (numero) consulta.tamano = numero as TamanoPagina;
      else fields[key] = 'Elige 12, 25, 50, 100 o todos.';
    } else {
      fields[key] = 'Ese filtro no existe.';
    }
  }

  if (Object.keys(fields).length > 0) {
    throw new FieldsException(400, 'invalid_request', 'Hay datos que no son válidos.', fields);
  }
  return consulta;
}
