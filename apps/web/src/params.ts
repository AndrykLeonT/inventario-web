import { defineParams } from '@sveltejs/kit/params';
import { esSeccionListado } from '#lib/listado-columnas.ts';

// The validators of the addresses (`[seccion=listado]`). `listado`: the listings of the inventory that exist (HU-16.2).
// Any other `/inventario/...` is still answered by the screen of "Registro no encontrado" until its own listing arrives.
// `entero`: the id of a record in the address (HU-17): a positive whole number, as the API reads it. What is not one is
// a record that does not exist.
export const params = defineParams({
  listado: (param) => (esSeccionListado(param) ? param : undefined),
  entero: (param) => (/^[1-9]\d{0,9}$/.test(param) ? param : undefined),
});
