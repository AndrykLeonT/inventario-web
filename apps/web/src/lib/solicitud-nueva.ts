// What the programador is capturing in "Nueva solicitud" (HU-20), as the fields have it. Nothing is saved until the
// solicitud is sent (HU-21): it lives in the screen.
import type { DatosGeneralesSolicitud, Sugerencia, ValorSolicitado } from '@inventario/shared';

export interface CapturaDatosGenerales {
  numOficio: string;
  fechaOficio: string;
  /** Each pair: what is written, and the existing record when it is one. */
  dependenciaTexto: string;
  dependencia: Sugerencia | null;
  areaTexto: string;
  area: Sugerencia | null;
  responsable: string;
  proyectoTexto: string;
  proyecto: Sugerencia | null;
  comentarios: string;
}

export const capturaInicial = (responsable: string): CapturaDatosGenerales => ({
  numOficio: '',
  fechaOficio: '',
  dependenciaTexto: '',
  dependencia: null,
  areaTexto: '',
  area: null,
  responsable,
  proyectoTexto: '',
  proyecto: null,
  comentarios: '',
});

const valor = (texto: string, elegido: Sugerencia | null): ValorSolicitado =>
  elegido?.id != null ? { id: elegido.id } : { texto: texto.trim() };

/** What will be sent: the optional fields that are empty are left out. */
export function aDatosGenerales(captura: CapturaDatosGenerales): DatosGeneralesSolicitud {
  const comentarios = captura.comentarios.trim();
  return {
    numOficio: captura.numOficio.trim(),
    ...(captura.fechaOficio !== '' && { fechaOficio: captura.fechaOficio }),
    dependencia: valor(captura.dependenciaTexto, captura.dependencia),
    ...((captura.area !== null || captura.areaTexto.trim() !== '') && {
      area: valor(captura.areaTexto, captura.area),
    }),
    responsable: captura.responsable.trim(),
    proyecto: valor(captura.proyectoTexto, captura.proyecto),
    ...(comentarios !== '' && { comentarios }),
  };
}

/** Whether there is something that would be lost on leaving. */
export function hayCaptura(captura: CapturaDatosGenerales, responsable: string): boolean {
  const inicial = capturaInicial(responsable);
  return (Object.keys(inicial) as (keyof CapturaDatosGenerales)[]).some(
    (clave) => captura[clave] !== inicial[clave],
  );
}
