// The tarjetas of "Nueva solicitud" (HU-21.2, D-135) as the fields have them: what each type sends, what is wrong and
// which bases de datos are missing what the DBA would have to decide (D-65).
import {
  minVencimientoCalendario,
  validarTarjeta,
  type TarjetaSolicitada,
  type TipoTarjeta,
} from '@inventario/shared';

export const ETIQUETA_TIPO: Record<TipoTarjeta, string> = {
  aplicacion: 'Aplicación',
  api: 'API',
  base_datos: 'Base de datos',
};

export interface CapturaTarjeta {
  /** Only to tell the cards apart on screen. */
  clave: number;
  tipo: TipoTarjeta;
  nombre: string;
  /** false = «Indefinido». */
  conFecha: boolean;
  fecha: string;
  notas: string;
  tipoComponenteId: string;
  arquitecturaId: string;
  despliegueId: string;
  criticidadId: string;
  estiloId: string;
  versionApi: string;
  lenguajeFramework: string;
  versionLenguaje: string;
  motor: string;
  version: string;
  usuarioBd: string;
  puerto: string;
  restoACargoDelDba: boolean;
  /** Of a saved one (HU-24). */
  id?: number;
  fechaGuardada?: string;
  /** Its servicio was already created: shown, not changed. */
  creada?: boolean;
}

export const tarjetaNueva = (clave: number, tipo: TipoTarjeta): CapturaTarjeta => ({
  clave,
  tipo,
  nombre: '',
  conFecha: false,
  fecha: '',
  notas: '',
  tipoComponenteId: '',
  arquitecturaId: '',
  despliegueId: '',
  criticidadId: '',
  estiloId: '',
  versionApi: '',
  lenguajeFramework: '',
  versionLenguaje: '',
  motor: '',
  version: '',
  usuarioBd: '',
  puerto: '',
  restoACargoDelDba: false,
});

/** Whether something was written in it, so that removing it asks first. */
export function tieneDatos(tarjeta: CapturaTarjeta): boolean {
  const vacia = tarjetaNueva(tarjeta.clave, tarjeta.tipo);
  return (Object.keys(vacia) as (keyof CapturaTarjeta)[]).some((k) => tarjeta[k] !== vacia[k]);
}

export const faltaConfiguracion = (tarjeta: CapturaTarjeta): boolean =>
  tarjeta.tipo === 'base_datos' && (tarjeta.motor.trim() === '' || tarjeta.version.trim() === '');

/** What will be sent: only the fields of its type, without the empty ones. */
export function aTarjeta(captura: CapturaTarjeta): TarjetaSolicitada {
  const salida: Record<string, string | number | boolean> = {
    tipo: captura.tipo,
    nombre: captura.nombre.trim(),
  };
  const texto = (clave: keyof CapturaTarjeta) => {
    const valor = String(captura[clave]).trim();
    if (valor !== '') salida[clave] = valor;
  };
  const id = (clave: keyof CapturaTarjeta) => {
    if (captura[clave] !== '') salida[clave] = Number(captura[clave]);
  };
  if (captura.conFecha && captura.fecha !== '') salida['fechaVencimiento'] = captura.fecha;
  texto('notas');
  if (captura.tipo === 'aplicacion') {
    (['tipoComponenteId', 'arquitecturaId', 'despliegueId', 'criticidadId'] as const).forEach(id);
    texto('lenguajeFramework');
    texto('versionLenguaje');
  } else if (captura.tipo === 'api') {
    id('estiloId');
    texto('versionApi');
    texto('lenguajeFramework');
    texto('versionLenguaje');
  } else {
    texto('motor');
    texto('version');
    texto('usuarioBd');
    texto('puerto');
    // Filled in afterwards, it is not left to the DBA anymore
    if (captura.restoACargoDelDba && faltaConfiguracion(captura)) {
      salida['restoACargoDelDba'] = true;
    }
  }
  return salida as unknown as TarjetaSolicitada;
}

/** `dd/mm/aaaa` of a `YYYY-MM-DD`. */
const dia = (fecha: string) => fecha.split('-').reverse().join('/');

/** The message of each field: the rules of the API, plus the first month that the calendar blocks (D-92). */
export function erroresDeTarjeta(
  captura: CapturaTarjeta,
  ahora: Date = new Date(),
): Record<string, string> {
  if (captura.creada) return {};
  const errores = validarTarjeta(aTarjeta(captura), ahora, captura.fechaGuardada);
  // A saved date that was not changed is kept, even if it is near or already passed
  if (captura.conFecha && (captura.fecha === '' || captura.fecha !== captura.fechaGuardada)) {
    const minima = minVencimientoCalendario(ahora);
    if (captura.fecha === '') errores['fechaVencimiento'] = 'Elige una fecha o marca Indefinido.';
    else if (captura.fecha < minima) {
      errores['fechaVencimiento'] = `Elige una fecha a partir del ${dia(minima)}.`;
    }
  }
  return errores;
}
