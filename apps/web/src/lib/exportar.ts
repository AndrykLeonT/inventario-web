// Download of an export (HU-35, HU-36): the file that the API builds, or its error with a message to show.
import { isApiErrorBody } from '@inventario/shared';
import { ApiError } from './api/client.ts';

export interface Archivo {
  nombre: string;
  contenido: Blob;
}

const NO_SE_PUDO = 'No se pudo generar el archivo.';

export async function pedirArchivo(ruta: string): Promise<Archivo> {
  let respuesta: Response;
  try {
    respuesta = await fetch(`/api${ruta}`, { credentials: 'same-origin' });
  } catch {
    throw new ApiError(0, 'network_error', NO_SE_PUDO);
  }
  if (!respuesta.ok) {
    const cuerpo: unknown = await respuesta.json().catch(() => undefined);
    throw isApiErrorBody(cuerpo)
      ? new ApiError(cuerpo.statusCode, cuerpo.code, cuerpo.message)
      : new ApiError(respuesta.status, 'invalid_response', NO_SE_PUDO);
  }
  const nombre = /filename="([^"]+)"/.exec(respuesta.headers.get('content-disposition') ?? '')?.[1];
  return { nombre: nombre ?? 'exportacion', contenido: await respuesta.blob() };
}
