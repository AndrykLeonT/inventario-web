// The options of the dropdowns of the bar of filters (HU-16.3): the values of a catalog, the records of another listing
// (the redes for the filter of the VLANs) or a fixed list. Every call throws `ApiError` if the API fails; the screen
// lives without the filter that could not be filled.
import type { OpcionFiltro } from '#lib/components/table/tipos.ts';
import type { ApiClient } from '#lib/api/client.ts';
import { listarValores } from '#lib/catalogos.ts';
import type { OrigenOpciones } from '#lib/listado-columnas.ts';
import { pedirListado } from '#lib/listado.ts';

export async function pedirOpciones(
  origen: OrigenOpciones,
  client?: ApiClient,
): Promise<OpcionFiltro[]> {
  if (origen.tipo === 'fija') return origen.opciones;
  if (origen.tipo === 'catalogo') {
    // all of them, the deactivated ones too: records that already use one have to be found by it
    const valores = await listarValores(origen.catalogo, {}, client);
    return valores.map((v) => ({ valor: String(v.id), etiqueta: v.nombre }));
  }
  // «todos» is cut at 5 000 (D-115): a dropdown with that many options would be useless anyway
  const { filas } = await pedirListado(
    origen.entidad,
    { tamano: 'todos', orden: 'nombre' },
    client,
  );
  return filas.map((fila) => ({
    valor: String(fila.id),
    etiqueta: String(fila['nombre'] ?? fila.id),
  }));
}
