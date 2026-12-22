import { Injectable } from '@nestjs/common';
import {
  dateOnlyToDate,
  dateToDateOnly,
  isValidVencimiento,
  type CambiosSolicitud,
  type CatalogosSolicitud,
  type EdicionSolicitud,
  type TarjetaGuardada,
  type ValorSolicitado,
} from '@inventario/shared';
import { RegistroConflictError } from '../../prisma/database-error.js';
import type { Tx } from '../../prisma/transaction.service.js';
import { leerCatalogos } from '../catalogos/solicitud-catalogos.service.js';
import type { UpdateSolicitudData } from '../solicitud.js';
import { SolicitudService } from '../solicitud.service.js';
import { datosSolicitados, idArea, idDependencia, idProyecto, invalid } from '../valores.js';

const CAMBIO = 'La solicitud cambió, recarga.';

/** `datos_solicitados` as saved → the fields of the body. */
const CAMPOS_GUARDADOS = {
  notas: 'notas',
  tipo_componente_id: 'tipoComponenteId',
  arquitectura_id: 'arquitecturaId',
  despliegue_id: 'despliegueId',
  criticidad_id: 'criticidadId',
  estilo_id: 'estiloId',
  lenguaje_framework: 'lenguajeFramework',
  version_lenguaje: 'versionLenguaje',
  version_api: 'versionApi',
  motor: 'motor',
  version: 'version',
  usuario_bd: 'usuarioBd',
  puerto: 'puerto',
  resto_a_cargo_del_dba: 'restoACargoDelDba',
} as const;

const objeto = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};

/** The same content, whatever the order of the keys (jsonb does not keep it). */
const iguales = (a: Record<string, unknown>, b: Record<string, unknown>) =>
  Object.keys(a).length === Object.keys(b).length &&
  Object.entries(a).every(([k, v]) => b[k] === v);

const COLUMNAS = {
  num_oficio: true,
  fecha_oficio: true,
  proyecto_id: true,
  proyecto_nuevo_nombre: true,
  dependencia_id: true,
  dependencia_texto: true,
  area_id: true,
  area_texto: true,
  responsable: true,
  comentarios_adicionales: true,
  version: true,
} as const;

// Reads and saves the edition of a solicitud (HU-24, HU-53; D-139, D-145). `tx` is the transaction of who edits, after
// `SolicitudAccessService.authorize(..., 'editar')`. What was not changed is not touched: a deactivated value, a date
// that already passed or a written text that today matches a record stay as they were. The database repeats the
// locks: a created tarjeta (RLS), the created proyecto and at least one tarjeta (triggers), and the version is
// compared inside the UPDATE (HT-19).
@Injectable()
export class SolicitudEdicionService {
  constructor(private readonly solicitudes: SolicitudService) {}

  async leer(tx: Tx, id: number): Promise<EdicionSolicitud> {
    const fila = await tx.solicitud.findUniqueOrThrow({
      where: { id },
      select: {
        ...COLUMNAS,
        id: true,
        folio: true,
        dependencia: { select: { nombre: true } },
        area: { select: { nombre: true } },
        proyecto_solicitud_proyecto_idToproyecto: { select: { nombre: true } },
      },
    });
    const tarjetas = await this.tarjetas(tx, id);
    const usados: Partial<Record<keyof CatalogosSolicitud, number[]>> = {};
    for (const [lista, clave] of [
      ['tipoComponente', 'tipoComponenteId'],
      ['arquitectura', 'arquitecturaId'],
      ['despliegue', 'despliegueId'],
      ['criticidad', 'criticidadId'],
      ['estiloApi', 'estiloId'],
    ] as const) {
      usados[lista] = tarjetas
        .map((t) => (t as unknown as Record<string, unknown>)[clave])
        .filter((v): v is number => typeof v === 'number');
    }
    return {
      id: fila.id,
      folio: fila.folio,
      version: fila.version,
      proyectoBloqueado: await this.bloqueado(tx, id),
      numOficio: fila.num_oficio,
      fechaOficio: fila.fecha_oficio && dateToDateOnly(fila.fecha_oficio),
      dependencia: {
        id: fila.dependencia_id,
        nombre: fila.dependencia?.nombre ?? fila.dependencia_texto ?? '',
      },
      area:
        fila.area_id === null && fila.area_texto === null
          ? null
          : { id: fila.area_id, nombre: fila.area?.nombre ?? fila.area_texto ?? '' },
      responsable: fila.responsable,
      proyecto: {
        id: fila.proyecto_id,
        nombre:
          fila.proyecto_solicitud_proyecto_idToproyecto?.nombre ??
          fila.proyecto_nuevo_nombre ??
          'Proyecto no disponible',
      },
      comentarios: fila.comentarios_adicionales,
      tarjetas,
      catalogos: await leerCatalogos(tx, usados),
    };
  }

  /** Saves what changed; without changes, nothing is written and the version stays. */
  async guardar(
    tx: Tx,
    usuarioId: number,
    id: number,
    cambios: CambiosSolicitud,
  ): Promise<{ id: number; version: number }> {
    const actual = await tx.solicitud.findUniqueOrThrow({ where: { id }, select: COLUMNAS });
    if (actual.version !== cambios.version) {
      throw new RegistroConflictError('version_desactualizada', CAMBIO);
    }
    const generales = await this.generales(tx, id, actual, cambios);

    const filas = await tx.elemento_solicitado.findMany({
      where: { solicitud_id: id, retirado_en: null },
      select: {
        id: true,
        tipo: true,
        nombre: true,
        servicio_id: true,
        fecha_vencimiento: true,
        datos_solicitados: true,
      },
    });
    const porId = new Map(filas.map((f) => [f.id, f]));
    const nuevas: Parameters<Tx['elemento_solicitado']['create']>[0]['data'][] = [];
    const modificadas: { id: number; data: Record<string, unknown> }[] = [];
    const quedan = new Set<number>();

    for (const [i, tarjeta] of cambios.tarjetas.entries()) {
      const guardada = tarjeta.id === undefined ? undefined : porId.get(tarjeta.id);
      // Not of this solicitud, or withdrawn meanwhile
      if (tarjeta.id !== undefined && guardada?.tipo !== tarjeta.tipo) {
        throw new RegistroConflictError('version_desactualizada', CAMBIO);
      }
      if (guardada) quedan.add(guardada.id);
      if (guardada && guardada.servicio_id !== null) continue; // created: its content is not read

      const antes = objeto(guardada?.datos_solicitados);
      const fechaAntes = guardada?.fecha_vencimiento
        ? dateToDateOnly(guardada.fecha_vencimiento)
        : undefined;
      const fecha = tarjeta.fechaVencimiento;
      if (fecha !== undefined && fecha !== fechaAntes && !isValidVencimiento(fecha)) {
        throw invalid(`tarjetas.${i}.fechaVencimiento`, 'Elige una fecha posterior a hoy.');
      }
      const datos = await datosSolicitados(tx, tarjeta, i, antes);

      if (!guardada) {
        nuevas.push({
          solicitud_id: id,
          tipo: tarjeta.tipo,
          nombre: tarjeta.nombre,
          ...(Object.keys(datos).length > 0 && { datos_solicitados: datos }),
          ...(fecha !== undefined && { fecha_vencimiento: dateOnlyToDate(fecha) }),
        });
        continue;
      }
      const data: Record<string, unknown> = {};
      if (tarjeta.nombre !== guardada.nombre) data['nombre'] = tarjeta.nombre;
      if (!iguales(datos as Record<string, unknown>, antes)) data['datos_solicitados'] = datos;
      if (fecha !== fechaAntes) {
        data['fecha_vencimiento'] = fecha === undefined ? null : dateOnlyToDate(fecha);
      }
      if (Object.keys(data).length > 0) modificadas.push({ id: guardada.id, data });
    }

    const retiradas = filas.filter((f) => !quedan.has(f.id));
    if (retiradas.some((f) => f.servicio_id !== null)) {
      throw invalid('tarjetas', 'No puedes quitar un servicio que ya se creó.');
    }

    const hayCambios =
      Object.keys(generales).length + nuevas.length + modificadas.length + retiradas.length > 0;
    if (!hayCambios) return { id, version: actual.version };

    // The solicitud first: it locks the row and compares the version before anything else is written. When only the
    // tarjetas changed, `responsable` is written again so that the version goes up.
    const { version } = await this.solicitudes.updateInTransaction(tx, id, cambios.version, {
      responsable: actual.responsable,
      ...generales,
    });
    for (const data of nuevas) await tx.elemento_solicitado.create({ data, select: { id: true } });
    for (const { id: tarjetaId, data } of modificadas) {
      await tx.elemento_solicitado.update({
        where: { id: tarjetaId },
        data,
        select: { id: true },
      });
    }
    for (const fila of retiradas) {
      await tx.elemento_solicitado.update({
        where: { id: fila.id },
        data: { retirado_en: new Date() },
        select: { id: true },
      });
    }
    await tx.historial_solicitud.create({
      data: { solicitud_id: id, evento: 'editada', usuario_id: usuarioId },
      select: { id: true },
    });
    return { id, version };
  }

  /**
   * Whether the proyecto was already created: then nobody changes it here. For the programador the database answers
   * (they cannot read the link); the department reads it (D-145).
   */
  private async bloqueado(tx: Tx, id: number): Promise<boolean> {
    const [rol] = await tx.$queryRaw<{ programador: boolean }[]>`
      SELECT current_user = 'rol_programador' AS programador`;
    const rows = rol!.programador
      ? await tx.$queryRaw<{ bloqueado: boolean }[]>`
          SELECT proyecto_bloqueado(${id}::int) AS bloqueado`
      : await tx.$queryRaw<{ bloqueado: boolean }[]>`
          SELECT EXISTS (SELECT 1 FROM proyecto WHERE "solicitud_origen_id" = ${id}::int)
              OR EXISTS (SELECT 1 FROM elemento_solicitado
                          WHERE "solicitud_id" = ${id}::int AND "servicio_id" IS NOT NULL
                            AND "retirado_en" IS NULL) AS bloqueado`;
    return rows[0]!.bloqueado;
  }

  private async tarjetas(tx: Tx, solicitudId: number): Promise<TarjetaGuardada[]> {
    const filas = await tx.elemento_solicitado.findMany({
      where: { solicitud_id: solicitudId, retirado_en: null },
      orderBy: { id: 'asc' },
      select: {
        id: true,
        tipo: true,
        nombre: true,
        servicio_id: true,
        fecha_vencimiento: true,
        datos_solicitados: true,
      },
    });
    return filas.map((fila) => {
      const datos = objeto(fila.datos_solicitados);
      const campos = Object.entries(CAMPOS_GUARDADOS)
        .filter(([clave]) => datos[clave] !== undefined && datos[clave] !== null)
        .map(([clave, campo]) => [campo, datos[clave]]);
      return {
        ...Object.fromEntries(campos),
        id: fila.id,
        tipo: fila.tipo,
        nombre: fila.nombre,
        ...(fila.fecha_vencimiento && {
          fechaVencimiento: dateToDateOnly(fila.fecha_vencimiento),
        }),
        creada: fila.servicio_id !== null,
      } as TarjetaGuardada;
    });
  }

  /** The columns of the general data that changed. */
  private async generales(
    tx: Tx,
    id: number,
    actual: {
      num_oficio: string;
      fecha_oficio: Date | null;
      proyecto_id: number | null;
      proyecto_nuevo_nombre: string | null;
      dependencia_id: number | null;
      dependencia_texto: string | null;
      area_id: number | null;
      area_texto: string | null;
      responsable: string;
      comentarios_adicionales: string | null;
    },
    { datosGenerales: datos }: CambiosSolicitud,
  ): Promise<UpdateSolicitudData> {
    const data: UpdateSolicitudData = {};
    if (datos.numOficio !== actual.num_oficio) data.num_oficio = datos.numOficio;
    if (datos.responsable !== actual.responsable) data.responsable = datos.responsable;
    const fecha = actual.fecha_oficio ? dateToDateOnly(actual.fecha_oficio) : undefined;
    if (datos.fechaOficio !== fecha) {
      data.fecha_oficio =
        datos.fechaOficio === undefined ? null : dateOnlyToDate(datos.fechaOficio);
    }
    const comentarios = datos.comentarios ?? null;
    if (comentarios !== actual.comentarios_adicionales) data.comentarios_adicionales = comentarios;

    const igual = (valor: ValorSolicitado, idActual: number | null, texto: string | null) =>
      'id' in valor ? valor.id === idActual : idActual === null && valor.texto === texto;

    if (!igual(datos.proyecto, actual.proyecto_id, actual.proyecto_nuevo_nombre)) {
      if (await this.bloqueado(tx, id)) {
        throw invalid('proyecto', 'El proyecto ya se creó: no se puede cambiar.');
      }
      const proyectoId = await idProyecto(tx, datos.proyecto);
      data.proyecto_id = proyectoId;
      data.proyecto_nuevo_nombre =
        proyectoId === null && 'texto' in datos.proyecto ? datos.proyecto.texto : null;
    }

    let dependenciaId = actual.dependencia_id;
    const otraDependencia = !igual(
      datos.dependencia,
      actual.dependencia_id,
      actual.dependencia_texto,
    );
    if (otraDependencia) {
      dependenciaId = await idDependencia(tx, datos.dependencia);
      data.dependencia_id = dependenciaId;
      data.dependencia_texto =
        dependenciaId === null && 'texto' in datos.dependencia ? datos.dependencia.texto : null;
    }

    const area = datos.area;
    const mismaArea =
      area === undefined
        ? actual.area_id === null && actual.area_texto === null
        : igual(area, actual.area_id, actual.area_texto);
    if (otraDependencia || !mismaArea) {
      const areaId = await idArea(tx, area, dependenciaId);
      data.area_id = areaId;
      data.area_texto =
        areaId === null && area !== undefined && 'texto' in area ? area.texto : null;
    }
    return data;
  }
}
