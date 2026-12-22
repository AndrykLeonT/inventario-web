import { Injectable } from '@nestjs/common';
import {
  dateToDateOnly,
  isValidVencimiento,
  type EntidadConOrigen,
  type OpcionDeOrigen,
  type SolicitudParaCrear,
  type ValoresEdicion,
} from '@inventario/shared';
import { contextOf } from '../../auth/current-user.js';
import type { SessionUser } from '../../auth/session.service.js';
import { TransactionService, type Tx } from '../../prisma/transaction.service.js';
import type { SolicitudScope } from '../solicitud-access.service.js';

/** Catalog ids of `datos_solicitados`: key → catalog table and field of the form. */
const CATALOGOS = {
  tipo_componente_id: ['tipo_componente', 'tipoComponente'],
  arquitectura_id: ['arquitectura', 'arquitectura'],
  despliegue_id: ['despliegue', 'despliegue'],
  criticidad_id: ['criticidad', 'criticidad'],
  estilo_id: ['estilo_api', 'estilo'],
} as const;

const TEXTOS = {
  lenguaje_framework: 'lenguajeFramework',
  version_lenguaje: 'versionLenguaje',
  version_api: 'versionApi',
  motor: 'motor',
  version: 'version',
  usuario_bd: 'usuarioBd',
  puerto: 'puerto',
} as const;

type CatalogoDelegate = {
  findFirst(args: {
    where: { id: number; activo: boolean };
    select: { nombre: true };
  }): Promise<{ nombre: string } | null>;
};

// What can be created for a solicitud (HU-44.2, D-146): the ones En curso that the person attends (the administrador,
// any), with what is still missing of the type that is being created and what its form starts with.
@Injectable()
export class SolicitudParaCrearService {
  constructor(private readonly transaction: TransactionService) {}

  list(
    actor: SessionUser,
    scope: SolicitudScope['where'],
    entidad: EntidadConOrigen,
  ): Promise<SolicitudParaCrear[]> {
    return this.transaction.run(contextOf(actor), async (tx) => {
      const filas = await tx.solicitud.findMany({
        where: { AND: [scope, { estado: 'en_curso' }] },
        orderBy: { folio: 'asc' },
        select: {
          id: true,
          folio: true,
          responsable: true,
          proyecto_id: true,
          proyecto_nuevo_nombre: true,
          dependencia_id: true,
          dependencia_texto: true,
          area_id: true,
          area_texto: true,
          dependencia: { select: { nombre: true } },
          area: { select: { nombre: true } },
          proyecto_solicitud_proyecto_idToproyecto: { select: { nombre: true } },
          elemento_solicitado: {
            where: {
              retirado_en: null,
              servicio_id: null,
              ...(entidad !== 'proyecto' && { tipo: entidad }),
            },
            orderBy: { id: 'asc' },
            select: { id: true, nombre: true, fecha_vencimiento: true, datos_solicitados: true },
          },
        },
      });

      const salida: SolicitudParaCrear[] = [];
      for (const fila of filas) {
        const base = { id: fila.id, folio: fila.folio };
        if (entidad === 'proyecto') {
          if (fila.proyecto_id !== null || fila.proyecto_nuevo_nombre === null) continue;
          const prellenado: ValoresEdicion = {
            nombre: fila.proyecto_nuevo_nombre,
            dependencia: {
              id: fila.dependencia_id,
              valor: fila.dependencia?.nombre ?? fila.dependencia_texto ?? '',
            },
          };
          const area = fila.area?.nombre ?? fila.area_texto;
          if (area) prellenado['area'] = { id: fila.area_id, valor: area };
          salida.push({
            ...base,
            aviso: null,
            opciones: [
              {
                tarjetaId: null,
                nombre: fila.proyecto_nuevo_nombre,
                prellenado,
                fechaVencimiento: null,
                vencimientoPasado: false,
              },
            ],
          });
          continue;
        }
        if (fila.elemento_solicitado.length === 0) continue;
        if (fila.proyecto_id === null) {
          salida.push({
            ...base,
            opciones: [],
            aviso: 'Primero crea el proyecto de la solicitud.',
          });
          continue;
        }
        const opciones: OpcionDeOrigen[] = [];
        for (const tarjeta of fila.elemento_solicitado) {
          const fecha = tarjeta.fecha_vencimiento && dateToDateOnly(tarjeta.fecha_vencimiento);
          const vigente = fecha !== null && isValidVencimiento(fecha);
          opciones.push({
            tarjetaId: tarjeta.id,
            nombre: tarjeta.nombre,
            prellenado: {
              ...(await this.campos(tx, tarjeta.datos_solicitados)),
              nombre: tarjeta.nombre,
              proyectoId: {
                id: fila.proyecto_id,
                valor: fila.proyecto_solicitud_proyecto_idToproyecto?.nombre ?? '',
              },
              propietario: fila.responsable,
              ...(vigente && { fechaVencimiento: fecha }),
            },
            fechaVencimiento: vigente ? fecha : null,
            vencimientoPasado: fecha !== null && !vigente,
          });
        }
        salida.push({ ...base, opciones, aviso: null });
      }
      return salida;
    });
  }

  /** What the programador filled in, as the fields of the form; a deactivated value is left empty. */
  private async campos(tx: Tx, datos: unknown): Promise<ValoresEdicion> {
    const guardado = (datos ?? {}) as Record<string, unknown>;
    const campos: ValoresEdicion = {};
    for (const [clave, campo] of Object.entries(TEXTOS)) {
      const valor = guardado[clave];
      if (typeof valor === 'string' || typeof valor === 'number') campos[campo] = String(valor);
    }
    for (const [clave, [tabla, campo]] of Object.entries(CATALOGOS)) {
      const id = guardado[clave];
      if (typeof id !== 'number') continue;
      const delegate = tx[tabla as 'criticidad'] as unknown as CatalogoDelegate;
      const registro = await delegate.findFirst({
        where: { id, activo: true },
        select: { nombre: true },
      });
      if (registro) campos[campo] = { id, valor: registro.nombre };
    }
    return campos;
  }
}
