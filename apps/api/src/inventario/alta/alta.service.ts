import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { dateOnlyToDate, dateToDateOnly, isValidVencimiento } from '@inventario/shared';
import type {
  AltaRespaldoInput,
  AltaRespuesta,
  EntidadEdicion,
  ValorCatalogoAlta,
  OrigenAlta,
} from '@inventario/shared';
import { esEntidadEdicion } from '@inventario/shared';
import { contextOf } from '../../auth/current-user.js';
import type { SessionUser } from '../../auth/session.service.js';
import { FieldsException } from '../../errors/fields.exception.js';
import { Prisma } from '../../generated/prisma/client.js';
import {
  RegistroConflictError,
  RegistroNotFoundError,
  translateAltaError,
} from '../../prisma/database-error.js';
import { TransactionService, type Tx } from '../../prisma/transaction.service.js';
import { actualizarServicioEn, crearServicioEn } from '../servicio.js';
import { prepararVinculo, type Vinculo } from '../../solicitudes/creacion/vinculo.js';
import { SolicitudService } from '../../solicitudes/solicitud.service.js';
import type { AltaInput } from './alta.dto.js';

const INVALID = 'Hay datos que no son válidos.';

const invalid = (campo: string, mensaje: string): FieldsException =>
  new FieldsException(400, 'invalid_request', INVALID, { [campo]: mensaje });

/** An IP that another equipment already has: a conflict, like the same message when the database says it. */
const tomada = (mensaje: string): FieldsException =>
  new FieldsException(409, 'nombre_duplicado', mensaje, { ipId: mensaje });

/** The catalogs whose value can be typed in an alta: where it lives and what is said when it does not serve. */
const CATALOGOS = {
  forti: {
    tabla: Prisma.sql`forti`,
    campo: 'forti',
    lista: 'Elige un forti de la lista.',
    apagado: 'Ese forti está desactivado.',
  },
  tipo_asignacion_ip: {
    tabla: Prisma.sql`tipo_asignacion_ip`,
    campo: 'tipoAsignacion',
    lista: 'Elige un tipo de asignación de la lista.',
    apagado: 'Ese tipo de asignación está desactivado.',
  },
  criticidad: {
    tabla: Prisma.sql`criticidad`,
    campo: 'criticidad',
    lista: 'Elige una criticidad de la lista.',
    apagado: 'Esa criticidad está desactivada.',
  },
  despliegue: {
    tabla: Prisma.sql`despliegue`,
    campo: 'despliegue',
    lista: 'Elige un despliegue de la lista.',
    apagado: 'Ese despliegue está desactivado.',
  },
  tipo_componente: {
    tabla: Prisma.sql`tipo_componente`,
    campo: 'tipoComponente',
    lista: 'Elige un tipo de componente de la lista.',
    apagado: 'Ese tipo de componente está desactivado.',
  },
  arquitectura: {
    tabla: Prisma.sql`arquitectura`,
    campo: 'arquitectura',
    lista: 'Elige una arquitectura de la lista.',
    apagado: 'Esa arquitectura está desactivada.',
  },
  estado_respaldo: {
    tabla: Prisma.sql`estado_respaldo`,
    campo: 'estadoRespaldo',
    lista: 'Elige un estado de respaldo de la lista.',
    apagado: 'Ese estado de respaldo está desactivado.',
  },
  estilo_api: {
    tabla: Prisma.sql`estilo_api`,
    campo: 'estilo',
    lista: 'Elige un estilo de la lista.',
    apagado: 'Ese estilo está desactivado.',
  },
  dependencia: {
    tabla: Prisma.sql`dependencia`,
    campo: 'dependencia',
    lista: 'Elige una dependencia de la lista.',
    apagado: 'Esa dependencia está desactivada.',
  },
  sistema_operativo: {
    tabla: Prisma.sql`sistema_operativo`,
    campo: 'sistemaOperativo',
    lista: 'Elige un sistema operativo de la lista.',
    apagado: 'Ese sistema operativo está desactivado.',
  },
  version_docker: {
    tabla: Prisma.sql`version_docker`,
    campo: 'versionDocker',
    lista: 'Elige una versión de Docker de la lista.',
    apagado: 'Esa versión de Docker está desactivada.',
  },
  version_compose: {
    tabla: Prisma.sql`version_compose`,
    campo: 'versionCompose',
    lista: 'Elige una versión de Docker Compose de la lista.',
    apagado: 'Esa versión de Docker Compose está desactivada.',
  },
} as const;
type CatalogoAlta = keyof typeof CATALOGOS;

/** The table of each type that can be edited, written here so that no name comes from outside (HU-49). */
const TABLA_EDITABLE: Record<EntidadEdicion, Prisma.Sql> = {
  red: Prisma.sql`red`,
  vlan: Prisma.sql`vlan`,
  ip: Prisma.sql`ip`,
  host_fisico: Prisma.sql`host_fisico`,
  servidor_virtual: Prisma.sql`servidor_virtual`,
  proyecto: Prisma.sql`proyecto`,
  aplicacion: Prisma.sql`servicio`,
  api: Prisma.sql`servicio`,
  base_datos: Prisma.sql`servicio`,
};

/** A servicio is edited as the type that it is: the aplicación and the API share a table and are told apart by `tipo`. */
const tipoDeServicio = (entidad: EntidadEdicion): Prisma.Sql =>
  entidad === 'aplicacion' || entidad === 'api' || entidad === 'base_datos'
    ? Prisma.sql`AND "tipo"::text = ${entidad}`
    : Prisma.empty;

/** What every table that is created or edited here has in common. */
interface Escribible {
  create(args: { data: object; select: { id: true } }): Promise<{ id: number }>;
  update(args: {
    where: { id: number };
    data: object;
    select: { id: true };
  }): Promise<{ id: number }>;
}

/** The field that holds the repeated value, by the unique index that refused it. */
const CAMPO_DUPLICADO: Record<string, string> = {
  host_fisico_ip_id_key: 'ipId',
  uq_dependencia_nombre: 'dependencia',
  uq_area_nombre: 'area',
  servidor_virtual_ip_id_key: 'ipId',
  uq_sistema_operativo_nombre: 'sistemaOperativo',
  uq_version_docker_nombre: 'versionDocker',
  uq_version_compose_nombre: 'versionCompose',
  ip_en_equipo: 'ipId',
  uq_forti_nombre: 'forti',
  uq_criticidad_nombre: 'criticidad',
  uq_despliegue_nombre: 'despliegue',
  uq_tipo_componente_nombre: 'tipoComponente',
  uq_arquitectura_nombre: 'arquitectura',
  uq_estilo_api_nombre: 'estilo',
  uq_estado_respaldo_nombre: 'estadoRespaldo',
  uq_tipo_asignacion_ip_nombre: 'tipoAsignacion',
  uq_ip_direccion: 'direccion',
};

// The alta of a record of the inventory (HU-07, HU-08, D-121, D-122): the only way to create a red, a VLAN or an IP. A
// value of a catalog that is typed and does not exist (the forti, the type of assignment) is added to the catalog in
// the same transaction and with the same `cambio_id`, so the history shows one save and nothing loose stays if the
// alta fails (HU-06). The database is the barrier (unique names and addresses, formats, who writes, D-96, D-97); this
// service gives the errors a clear message and asks for what the database allows but the rules do not: a red or a VLAN
// that is not eliminated and a catalog value that is active.
type ConVencimiento = {
  findUnique(args: {
    where: { id: number };
    select: { fecha_vencimiento: true };
  }): Promise<{ fecha_vencimiento: Date | null } | null>;
};

@Injectable()
export class AltaService {
  constructor(private readonly transaction: TransactionService) {}

  async crear(
    actor: SessionUser,
    alta: AltaInput,
    { origen, motivoCreacion }: { origen?: OrigenAlta; motivoCreacion?: string } = {},
  ): Promise<AltaRespuesta> {
    const context = contextOf(actor, {
      cambioId: randomUUID(),
      // The history of the inventory says which solicitud the change belongs to
      ...(origen && { solicitudId: origen.solicitudId }),
    });
    try {
      return await this.transaction.run(context, async (tx) => {
        if (!origen) {
          const extra = motivoCreacion ? { motivo_creacion: motivoCreacion } : {};
          return this.guardar(tx, alta, undefined, extra);
        }
        const vinculo = await prepararVinculo(
          tx,
          new SolicitudService(this.transaction),
          actor,
          origen,
          'proyectoId' in alta.datos ? alta.datos.proyectoId : undefined,
        );
        const creado = await this.guardar(tx, alta, undefined, vinculo.columnas);
        await vinculo.vincular(creado.id);
        return creado;
      });
    } catch (error) {
      throw this.traducir(alta, error);
    }
  }

  /**
   * Edits a record with the same data and rules as its alta (HU-49, D-131): the whole body replaces what the record
   * had (what is not sent is left empty), except the state, which only changes with Activar o Inactivar (HU-45). The
   * row is locked and compared with `actualizadoEn` (what the form was given): if somebody saved first, 409. Everything
   * is one transaction with one `cambio_id`.
   */
  async editar(
    actor: SessionUser,
    id: number,
    alta: AltaInput,
    actualizadoEn: string,
  ): Promise<AltaRespuesta> {
    if (!esEntidadEdicion(alta.entidad))
      throw new Error(`Editing is not ready for ${alta.entidad}.`);
    const entidad = alta.entidad;
    const context = contextOf(actor, { cambioId: randomUUID() });
    try {
      return await this.transaction.run(context, async (tx) => {
        await this.exigirSinCambios(tx, entidad, id, actualizadoEn);
        return this.guardar(tx, alta, { id });
      });
    } catch (error) {
      throw this.traducir(alta, error);
    }
  }

  /** The error of a failed alta or edit, with the message of the field that holds the repeated value. */
  private traducir(alta: AltaInput, error: unknown): unknown {
    const translated = translateAltaError(error);
    if (translated instanceof RegistroConflictError && translated.constraint !== undefined) {
      const campo = CAMPO_DUPLICADO[translated.constraint] ?? 'nombre';
      const message =
        translated.constraint === 'uq_servicio_nombre' &&
        (alta.entidad === 'aplicacion' || alta.entidad === 'api' || alta.entidad === 'base_datos')
          ? `Ya existe ${alta.entidad === 'api' ? 'una API' : alta.entidad === 'base_datos' ? 'una base de datos' : 'una aplicación'} vigente con ese nombre en ese proyecto.`
          : translated.message;
      return new FieldsException(409, 'nombre_duplicado', message, { [campo]: message });
    }
    return translated;
  }

  /**
   * Locks the record and checks that it is still the one that the form was given: it exists, it is not eliminated and
   * nobody saved it after `actualizadoEn` (compared in milliseconds, which is what the form can carry).
   */
  private async exigirSinCambios(
    tx: Tx,
    entidad: EntidadEdicion,
    id: number,
    actualizadoEn: string,
  ): Promise<void> {
    const filas = await tx.$queryRaw<{ eliminado: boolean; igual: boolean }[]>(Prisma.sql`
      SELECT ("eliminado_en" IS NOT NULL) AS eliminado,
             (date_trunc('milliseconds', "actualizado_en") = ${actualizadoEn}::timestamptz) AS igual
        FROM ${TABLA_EDITABLE[entidad]} WHERE "id" = ${id}::int ${tipoDeServicio(entidad)} FOR UPDATE`);
    const fila = filas[0];
    if (fila === undefined) throw new RegistroNotFoundError('No se encontró ese registro.');
    if (fila.eliminado) {
      throw new RegistroConflictError(
        'registro_eliminado',
        'El registro está eliminado. Restáuralo para poder editarlo.',
      );
    }
    if (!fila.igual) {
      throw new RegistroConflictError(
        'version_desactualizada',
        'Alguien más guardó cambios en este registro mientras lo editabas. Recarga la página para ver lo último y vuelve a intentarlo.',
      );
    }
  }

  /** Creates the record, or, with `edicion`, replaces the data of that one (never its state). */
  private escribir(
    delegate: unknown,
    data: object,
    edicion?: { id: number },
  ): Promise<{ id: number }> {
    const tabla = delegate as Escribible;
    return edicion
      ? tabla.update({ where: { id: edicion.id }, data, select: { id: true } })
      : tabla.create({ data, select: { id: true } });
  }

  private async guardar(
    tx: Tx,
    alta: AltaInput,
    edicion?: { id: number },
    /** Of a new one that has an origin (HU-44): its reason and what comes from the solicitud. */
    extra: Partial<Vinculo['columnas']> = {},
  ): Promise<AltaRespuesta> {
    const estado = alta.datos.activo ? ('activo' as const) : ('inactivo' as const);
    // The state is chosen when it is created; when it is edited, only Activar o Inactivar changes it
    const vence = await this.vencimiento(tx, alta, edicion);
    const estadoData = { ...(edicion ? {} : { estado }), ...vence };

    if (alta.entidad === 'host_fisico') {
      if (alta.datos.ipId !== undefined) {
        await this.exigirIpLibre(tx, alta.datos.ipId, 'host_fisico', edicion?.id);
      }
      const host = await this.escribir(
        tx.host_fisico,
        {
          nombre: alta.datos.nombre,
          descripcion: alta.datos.descripcion ?? null,
          ip_id: alta.datos.ipId ?? null,
          ubicacion: alta.datos.ubicacion ?? null,
          ...estadoData,
          notas: alta.datos.notas ?? null,
        },
        edicion,
      );
      return { id: host.id };
    }

    if (alta.entidad === 'proyecto') {
      const d = alta.datos;
      const dependenciaId = await this.resolverCatalogo(tx, 'dependencia', d.dependencia);
      const areaId =
        d.area === undefined ? null : await this.resolverArea(tx, dependenciaId, d.area);
      const proyecto = await this.escribir(
        tx.proyecto,
        {
          nombre: d.nombre,
          descripcion: d.descripcion ?? null,
          dependencia_id: dependenciaId,
          area_id: areaId,
          ...extra,
          ...estadoData,
          notas: d.notas ?? null,
        },
        edicion,
      );
      return { id: proyecto.id };
    }

    if (alta.entidad === 'aplicacion' || alta.entidad === 'api') {
      const d = alta.datos;
      // A servicio does not change proyecto when it is edited: the form shows it and sends it back, and it has to match
      if (edicion) await this.exigirMismoProyecto(tx, edicion.id, d.proyectoId);
      else await this.exigirProyectoVigente(tx, d.proyectoId);
      if (d.servidorVirtualId !== undefined) {
        await this.exigirServidorVigente(tx, d.servidorVirtualId);
      }
      const catalogo = async (nombre: CatalogoAlta, valor: ValorCatalogoAlta | undefined) =>
        valor === undefined ? null : this.resolverCatalogo(tx, nombre, valor);
      const servicio = {
        nombre: d.nombre,
        proyecto_id: d.proyectoId,
        criticidad_id: await catalogo('criticidad', d.criticidad),
        servidor_virtual_id: d.servidorVirtualId ?? null,
        estado,
        notas: d.notas ?? null,
        ...vence,
        ...extra,
      };
      /** What an edit writes of the servicio: not its proyecto and not its state. */
      const delServicio = {
        nombre: servicio.nombre,
        criticidad_id: servicio.criticidad_id,
        servidor_virtual_id: servicio.servidor_virtual_id,
        notas: servicio.notas,
        ...vence,
      };
      const despliegueId = await catalogo('despliegue', d.despliegue);
      const lenguaje = {
        despliegue_id: despliegueId,
        lenguaje_framework: d.lenguajeFramework ?? null,
        version_lenguaje: d.versionLenguaje ?? null,
        repositorio: d.repositorio ?? null,
        propietario: d.propietario ?? null,
      };
      if (alta.entidad === 'aplicacion') {
        const a = alta.datos;
        if (edicion) {
          await actualizarServicioEn(tx, edicion.id, {
            servicio: delServicio,
            extension: {
              tipo: 'aplicacion',
              datos: {
                ...lenguaje,
                tipo_componente_id: await catalogo('tipo_componente', a.tipoComponente),
                arquitectura_id: await catalogo('arquitectura', a.arquitectura),
                es_propia: a.esPropia ?? null,
                host_fqdn: a.hostFqdn ?? null,
              },
            },
          });
          await this.guardarRelaciones(tx, edicion.id, a.consume, a.consulta, true);
          return { id: edicion.id };
        }
        const creado = await crearServicioEn(tx, {
          tipo: 'aplicacion',
          servicio,
          extension: {
            ...lenguaje,
            tipo_componente_id: await catalogo('tipo_componente', a.tipoComponente),
            arquitectura_id: await catalogo('arquitectura', a.arquitectura),
            es_propia: a.esPropia ?? null,
            host_fqdn: a.hostFqdn ?? null,
          },
        });
        await this.guardarRelaciones(tx, creado.id, a.consume, a.consulta);
        return { id: creado.id };
      }
      if (edicion) {
        await actualizarServicioEn(tx, edicion.id, {
          servicio: delServicio,
          extension: {
            tipo: 'api',
            datos: {
              ...lenguaje,
              estilo_id: await catalogo('estilo_api', alta.datos.estilo),
              version_api: alta.datos.versionApi ?? null,
            },
          },
        });
        await this.guardarRelaciones(tx, edicion.id, alta.datos.consume, alta.datos.consulta, true);
        return { id: edicion.id };
      }
      const creado = await crearServicioEn(tx, {
        tipo: 'api',
        servicio,
        extension: {
          ...lenguaje,
          estilo_id: await catalogo('estilo_api', alta.datos.estilo),
          version_api: alta.datos.versionApi ?? null,
        },
      });
      await this.guardarRelaciones(tx, creado.id, alta.datos.consume, alta.datos.consulta);
      return { id: creado.id };
    }

    if (alta.entidad === 'base_datos') {
      const d = alta.datos;
      if (edicion) await this.exigirMismoProyecto(tx, edicion.id, d.proyectoId);
      else await this.exigirProyectoVigente(tx, d.proyectoId);
      if (d.servidorVirtualId !== undefined) {
        await this.exigirServidorVigente(tx, d.servidorVirtualId);
      }
      const catalogo = async (nombre: CatalogoAlta, valor: ValorCatalogoAlta | undefined) =>
        valor === undefined ? null : this.resolverCatalogo(tx, nombre, valor);
      const extension = {
        motor: d.motor ?? null,
        version: d.version ?? null,
        puerto: d.puerto ?? null,
        en_contenedor: d.enContenedor ?? null,
        ruta_servidor: d.rutaServidor ?? null,
        usuario_bd: d.usuarioBd ?? null,
        estado_respaldo_id: await catalogo('estado_respaldo', d.estadoRespaldo),
      };
      if (edicion) {
        await actualizarServicioEn(tx, edicion.id, {
          servicio: {
            nombre: d.nombre,
            criticidad_id: await catalogo('criticidad', d.criticidad),
            servidor_virtual_id: d.servidorVirtualId ?? null,
            notas: d.notas ?? null,
            ...vence,
          },
          extension: { tipo: 'base_datos', datos: extension },
        });
        await this.conciliarRespaldos(tx, edicion.id, d.respaldos);
        return { id: edicion.id };
      }
      if (d.respaldos.some((r) => r.id !== undefined)) {
        throw invalid('respaldos', 'Un respaldo nuevo no puede traer número.');
      }
      const creado = await crearServicioEn(tx, {
        tipo: 'base_datos',
        servicio: {
          nombre: d.nombre,
          proyecto_id: d.proyectoId,
          criticidad_id: await catalogo('criticidad', d.criticidad),
          servidor_virtual_id: d.servidorVirtualId ?? null,
          estado,
          notas: d.notas ?? null,
          ...vence,
          ...extra,
        },
        extension,
      });
      // The respaldos go after the extension, in the same transaction and with the same `cambio_id`
      for (const r of d.respaldos) {
        await tx.respaldo_base_datos.create({
          data: {
            base_datos_id: creado.id,
            nombre: r.nombre ?? null,
            ubicacion: r.ubicacion ?? null,
            ruta: r.ruta ?? null,
            frecuencia: r.frecuencia ?? null,
            notas: r.notas ?? null,
          },
          select: { id: true },
        });
      }
      return { id: creado.id };
    }

    if (alta.entidad === 'servidor_virtual') {
      const d = alta.datos;
      await this.exigirHostVigente(tx, d.hostFisicoId);
      if (d.ipId !== undefined) {
        await this.exigirIpLibre(tx, d.ipId, 'servidor_virtual', edicion?.id);
      }
      const catalogo = async (nombre: CatalogoAlta, valor: ValorCatalogoAlta | undefined) =>
        valor === undefined ? null : this.resolverCatalogo(tx, nombre, valor);
      const servidor = await this.escribir(
        tx.servidor_virtual,
        {
          nombre: d.nombre,
          cpu: d.cpu ?? null,
          memoria_gb: d.memoriaGb ?? null,
          num_discos: d.numDiscos ?? null,
          espacio_disco_gb: d.espacioDiscoGb ?? null,
          sistema_operativo_id: await catalogo('sistema_operativo', d.sistemaOperativo),
          version_docker_id: await catalogo('version_docker', d.versionDocker),
          version_compose_id: await catalogo('version_compose', d.versionCompose),
          host_fisico_id: d.hostFisicoId,
          ip_id: d.ipId ?? null,
          migrar_nube: d.migrarNube,
          convertir_contenedor: d.convertirContenedor,
          ...estadoData,
          notas: d.notas ?? null,
        },
        edicion,
      );
      return { id: servidor.id };
    }

    if (alta.entidad === 'ip') {
      const tipoId = await this.resolverCatalogo(
        tx,
        'tipo_asignacion_ip',
        alta.datos.tipoAsignacion,
      );
      await this.exigirVlanVigente(tx, alta.datos.vlanId);
      if (edicion) await this.exigirTipoSinCambiarSiEstaAsignada(tx, edicion.id, tipoId);
      const ip = await this.escribir(
        tx.ip,
        {
          direccion: alta.datos.direccion,
          vlan_id: alta.datos.vlanId,
          nombre: alta.datos.nombre ?? null,
          tipo_asignacion_id: tipoId,
          ...estadoData,
          notas: alta.datos.notas ?? null,
        },
        edicion,
      );
      return { id: ip.id };
    }

    const comun = {
      nombre: alta.datos.nombre,
      forti_id: await this.resolverCatalogo(tx, 'forti', alta.datos.forti),
      descripcion: alta.datos.descripcion ?? null,
      segmento_cidr: alta.datos.segmentoCidr ?? null,
      ...estadoData,
      notas: alta.datos.notas ?? null,
    };
    if (alta.entidad === 'red') {
      const red = await this.escribir(tx.red, comun, edicion);
      return { id: red.id };
    }
    await this.exigirRedVigente(tx, alta.datos.redId);
    const vlan = await this.escribir(
      tx.vlan,
      { ...comun, red_id: alta.datos.redId, puerta_enlace: alta.datos.puertaEnlace ?? null },
      edicion,
    );
    return { id: vlan.id };
  }

  /**
   * The id of the value of a catalog: the one that was chosen, or the one that already has that name (the names are
   * compared without capitals, accents or spaces, like the catalog does), or a new one added now. One that is inactive
   * is not used: it is kept in the records that have it, but it is not offered anymore.
   */
  private async resolverCatalogo(
    tx: Tx,
    catalogo: CatalogoAlta,
    valor: ValorCatalogoAlta,
  ): Promise<number> {
    const { tabla, campo, lista, apagado } = CATALOGOS[catalogo];
    if ('id' in valor) {
      const found = await tx.$queryRaw<{ id: number; activo: boolean }[]>(
        Prisma.sql`SELECT "id", "activo" FROM ${tabla} WHERE "id" = ${valor.id}::int`,
      );
      if (found[0] === undefined) throw invalid(campo, lista);
      if (!found[0].activo) throw invalid(campo, apagado);
      return found[0].id;
    }
    const existentes = await tx.$queryRaw<{ id: number; activo: boolean }[]>(Prisma.sql`
      SELECT "id", "activo" FROM ${tabla}
       WHERE normalizar_texto("nombre") = normalizar_texto(${valor.nombre})`);
    const existente = existentes[0];
    if (existente !== undefined) {
      if (!existente.activo) throw invalid(campo, apagado);
      return existente.id;
    }
    const nuevo = await tx.$queryRaw<{ id: number }[]>(
      Prisma.sql`INSERT INTO ${tabla} ("nombre") VALUES (${valor.nombre}) RETURNING "id"`,
    );
    return nuevo[0]!.id;
  }

  /**
   * The id of the area of a dependencia: the one that was chosen (it has to be of that dependencia), or the one that
   * already has that name inside it, or a new one added under it now. The names are compared without capitals,
   * accents or spaces, like the unique index `(dependencia_id, nombre)` does. An inactive one is not used.
   */
  private async resolverArea(
    tx: Tx,
    dependenciaId: number,
    area: ValorCatalogoAlta,
  ): Promise<number> {
    const apagada = 'Esa área está desactivada.';
    if ('id' in area) {
      const found = await tx.area.findUnique({
        where: { id: area.id },
        select: { id: true, activo: true, dependencia_id: true },
      });
      if (found === null) throw invalid('area', 'Elige un área de la lista.');
      if (found.dependencia_id !== dependenciaId) {
        throw invalid('area', 'Esa área no es de la dependencia elegida.');
      }
      if (!found.activo) throw invalid('area', apagada);
      return found.id;
    }
    const existentes = await tx.$queryRaw<{ id: number; activo: boolean }[]>(Prisma.sql`
      SELECT "id", "activo" FROM area
       WHERE "dependencia_id" = ${dependenciaId}::int
         AND normalizar_texto("nombre") = normalizar_texto(${area.nombre})`);
    const existente = existentes[0];
    if (existente !== undefined) {
      if (!existente.activo) throw invalid('area', apagada);
      return existente.id;
    }
    return (
      await tx.area.create({
        data: { nombre: area.nombre, dependencia_id: dependenciaId },
        select: { id: true },
      })
    ).id;
  }

  /**
   * An IP that a host or a virtual server has keeps its type: the type is what lets an equipment take it, so changing
   * it under the equipment would leave it with an IP that it could not have taken.
   */
  private async exigirTipoSinCambiarSiEstaAsignada(
    tx: Tx,
    ipId: number,
    tipoNuevoId: number,
  ): Promise<void> {
    const actual = await tx.ip.findUnique({
      where: { id: ipId },
      select: { tipo_asignacion_id: true },
    });
    if (actual === null || actual.tipo_asignacion_id === tipoNuevoId) return;
    const asignada =
      (await tx.host_fisico.count({ where: { ip_id: ipId, eliminado_en: null } })) +
        (await tx.servidor_virtual.count({ where: { ip_id: ipId, eliminado_en: null } })) >
      0;
    if (asignada) {
      throw invalid(
        'tipoAsignacion',
        'Esta IP está asignada a un equipo: quítala de ahí antes de cambiar su tipo.',
      );
    }
  }

  private async exigirRedVigente(tx: Tx, redId: number): Promise<void> {
    const red = await tx.red.findFirst({
      where: { id: redId, eliminado_en: null },
      select: { id: true },
    });
    if (red === null) throw invalid('redId', 'Elige una red que exista.');
  }

  /**
   * The IP that an equipment takes: current, of the type that goes with it (compared by its normalized name, like the
   * list that the form offers) and that no host or virtual server has. The database refuses the last one too; this says
   * it with the message of the field. `equipo` is the kind that is being created.
   */
  private async exigirIpLibre(
    tx: Tx,
    ipId: number,
    equipo: 'host_fisico' | 'servidor_virtual',
    propioId?: number,
  ): Promise<void> {
    const propio = equipo === 'host_fisico' ? 'host físico' : 'servidor virtual';
    const ip = await tx.ip.findFirst({
      where: { id: ipId, eliminado_en: null },
      select: { id: true },
    });
    if (ip === null) throw invalid('ipId', 'Elige una IP que exista.');
    const tipo = await tx.$queryRaw<{ coincide: boolean }[]>(Prisma.sql`
      SELECT normalizar_texto(ta."nombre") = normalizar_texto(${propio}::text) AS coincide
        FROM ip i JOIN tipo_asignacion_ip ta ON ta."id" = i."tipo_asignacion_id"
       WHERE i."id" = ${ipId}::int`);
    if (tipo[0]?.coincide !== true) throw invalid('ipId', `Esa IP no es de tipo ${propio}.`);
    // Editing, the equipment that is being edited does not count: it may keep the IP that it already has
    const otro = (propio: boolean) =>
      propio && propioId !== undefined ? { id: { not: propioId } } : {};
    const enHost =
      (await tx.host_fisico.count({
        where: { ip_id: ipId, ...otro(equipo === 'host_fisico') },
      })) > 0;
    const enServidor =
      (await tx.servidor_virtual.count({
        where: { ip_id: ipId, ...otro(equipo === 'servidor_virtual') },
      })) > 0;
    if (enHost) {
      throw tomada(
        `Esa IP ya está asignada a ${equipo === 'host_fisico' ? 'otro' : 'un'} host físico.`,
      );
    }
    if (enServidor) {
      throw tomada(
        `Esa IP ya está asignada a ${equipo === 'servidor_virtual' ? 'otro' : 'un'} servidor virtual.`,
      );
    }
  }

  /**
   * What the servicio consumes (aplicaciones and APIs) and queries (bases de datos), D-80. Each one has to exist, not
   * be eliminated and be of the type that goes with its field; the rows are written in the transaction of the alta or of
   * the edit, with its `cambio_id`. The database repeats that a base de datos is never the origin (`tg_relacion`).
   *
   * Editing (`reemplazar`), the lists replace what the servicio had: the rows that are not in them are deleted (also the
   * ones that point to a servicio that was eliminated since: the form did not show them) and the ones that stay are not
   * written again, so the history only shows the relations added and removed (HU-14, HU-49).
   */
  private async guardarRelaciones(
    tx: Tx,
    origenId: number,
    consume: number[] | undefined,
    consulta: number[] | undefined,
    reemplazar = false,
  ): Promise<void> {
    const grupos = [
      ['consume', consume, ['aplicacion', 'api'], 'Elige aplicaciones o APIs que existan.'],
      ['consulta', consulta, ['base_datos'], 'Elige bases de datos que existan.'],
    ] as const;
    const destinos: number[] = [];
    for (const [campo, ids, tipos, mensaje] of grupos) {
      if (ids === undefined) continue;
      if (ids.includes(origenId)) {
        throw invalid(campo, 'Un servicio no puede relacionarse consigo mismo.');
      }
      const validos = await tx.servicio.count({
        where: { id: { in: ids }, tipo: { in: [...tipos] }, eliminado_en: null },
      });
      if (validos !== ids.length) throw invalid(campo, mensaje);
      destinos.push(...ids);
    }
    if (reemplazar) {
      await tx.servicio_relacion.deleteMany({
        where: { origen_id: origenId, destino_id: { notIn: destinos } },
      });
    }
    if (destinos.length === 0) return;
    await tx.servicio_relacion.createMany({
      data: destinos.map((destino_id) => ({ origen_id: origenId, destino_id })),
      skipDuplicates: reemplazar,
    });
  }

  /**
   * The respaldos of a base de datos that is edited (HU-49, D-131): the list that comes is the list that stays. A row with
   * its number is one of this base and is updated, only if something changed (so the ones that did not change are not
   * written and the history only shows what did); a row without number is new; and the respaldos that are not in the list
   * are eliminated, logically, like everything else: the row stays with its history and `eliminado_en` (the database does
   * not allow a DELETE). The ones that were eliminated before cannot be sent again.
   */
  private async conciliarRespaldos(
    tx: Tx,
    servicioId: number,
    filas: AltaRespaldoInput[],
  ): Promise<void> {
    const actuales = await tx.respaldo_base_datos.findMany({
      where: { base_datos_id: servicioId, eliminado_en: null },
      select: {
        id: true,
        nombre: true,
        ubicacion: true,
        ruta: true,
        frecuencia: true,
        notas: true,
      },
    });
    const porId = new Map(actuales.map((r) => [r.id, r]));
    const enviados = new Set<number>();
    for (const [i, fila] of filas.entries()) {
      const datos = {
        nombre: fila.nombre ?? null,
        ubicacion: fila.ubicacion ?? null,
        ruta: fila.ruta ?? null,
        frecuencia: fila.frecuencia ?? null,
        notas: fila.notas ?? null,
      };
      if (fila.id === undefined) {
        await tx.respaldo_base_datos.create({
          data: { base_datos_id: servicioId, ...datos },
          select: { id: true },
        });
        continue;
      }
      const actual = porId.get(fila.id);
      if (actual === undefined || enviados.has(fila.id)) {
        throw invalid(`respaldos.${i}`, 'Ese respaldo no es de esta base de datos.');
      }
      enviados.add(fila.id);
      const cambio = (Object.keys(datos) as (keyof typeof datos)[]).some(
        (campo) => datos[campo] !== actual[campo],
      );
      if (cambio) {
        await tx.respaldo_base_datos.update({
          where: { id: fila.id },
          data: datos,
          select: { id: true },
        });
      }
    }
    const quitados = actuales.filter((r) => !enviados.has(r.id)).map((r) => r.id);
    if (quitados.length > 0) {
      await tx.respaldo_base_datos.updateMany({
        where: { id: { in: quitados }, eliminado_en: null },
        data: { eliminado_en: new Date() },
      });
    }
  }

  /** The proyecto of a servicio is the one that it has: the form shows it, and what comes back has to be the same. */
  private async exigirMismoProyecto(tx: Tx, servicioId: number, proyectoId: number): Promise<void> {
    const actual = await tx.servicio.findUnique({
      where: { id: servicioId },
      select: { proyecto_id: true },
    });
    if (actual !== null && actual.proyecto_id !== proyectoId) {
      throw invalid('proyectoId', 'El proyecto de un servicio no se puede cambiar.');
    }
  }

  private async exigirProyectoVigente(tx: Tx, proyectoId: number): Promise<void> {
    const proyecto = await tx.proyecto.findFirst({
      where: { id: proyectoId, eliminado_en: null },
      select: { id: true },
    });
    if (proyecto === null) throw invalid('proyectoId', 'Elige un proyecto que exista.');
  }

  private async exigirServidorVigente(tx: Tx, servidorId: number): Promise<void> {
    const servidor = await tx.servidor_virtual.findFirst({
      where: { id: servidorId, eliminado_en: null },
      select: { id: true },
    });
    if (servidor === null) {
      throw invalid('servidorVirtualId', 'Elige un servidor virtual que exista.');
    }
  }

  private async exigirHostVigente(tx: Tx, hostId: number): Promise<void> {
    const host = await tx.host_fisico.findFirst({
      where: { id: hostId, eliminado_en: null },
      select: { id: true },
    });
    if (host === null) throw invalid('hostFisicoId', 'Elige un host físico que exista.');
  }

  /**
   * The column of the fecha de vencimiento of what has it (HU-46). A new or a changed one has to be after today, like
   * the database asks; one that stays as it was is kept, even expired.
   */
  private async vencimiento(
    tx: Tx,
    alta: AltaInput,
    edicion?: { id: number },
  ): Promise<{ fecha_vencimiento?: Date | null }> {
    if (alta.entidad === 'red' || alta.entidad === 'host_fisico') return {};
    const fecha = alta.datos.fechaVencimiento;
    if (fecha === undefined) return { fecha_vencimiento: null };
    if (!isValidVencimiento(fecha)) {
      const tabla =
        alta.entidad === 'aplicacion' || alta.entidad === 'api' || alta.entidad === 'base_datos'
          ? 'servicio'
          : alta.entidad;
      const actual = edicion
        ? await (tx[tabla as 'servicio'] as unknown as ConVencimiento).findUnique({
            where: { id: edicion.id },
            select: { fecha_vencimiento: true },
          })
        : null;
      const anterior = actual?.fecha_vencimiento;
      if (!anterior || dateToDateOnly(anterior) !== fecha) {
        throw invalid('fechaVencimiento', 'La fecha tiene que ser posterior a hoy.');
      }
    }
    return { fecha_vencimiento: dateOnlyToDate(fecha) };
  }

  private async exigirVlanVigente(tx: Tx, vlanId: number): Promise<void> {
    const vlan = await tx.vlan.findFirst({
      where: { id: vlanId, eliminado_en: null },
      select: { id: true },
    });
    if (vlan === null) throw invalid('vlanId', 'Elige una VLAN que exista.');
  }
}
