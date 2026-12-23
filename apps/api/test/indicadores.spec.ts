// The indicators of the inventory (HU-37, D-154) against the real database. The test database has data of its own, so
// the counts are compared with what there was before. Everything ends in ROLLBACK.
import { afterAll, describe, expect, it } from 'vitest';
import type { Indicadores } from '@inventario/shared';
import type { SessionUser } from '../src/auth/session.service.js';
import { IndicadoresService } from '../src/inventario/indicadores/indicadores.service.js';
import { actAs, closeDatabase, inRollback, transactionOver, type Tx } from './utils/transaction.ts';

afterAll(closeDatabase);

const ADMIN = { rol: 'rol_administrador', usuarioId: 1 } as const;
const DBA = { usuarioId: 1, rol: 'trabajador' } as SessionUser;

const barra = (barras: Indicadores['porDespliegue'], nombre: string) =>
  barras.find((b) => b.nombre === nombre)?.total ?? 0;

async function aplicacion(
  tx: Tx,
  proyectoId: number,
  nombre: string,
  extra: {
    despliegue?: number;
    criticidad?: number;
    estado?: 'activo' | 'inactivo';
    tipo?: 'aplicacion' | 'api';
  } = {},
) {
  const tipo = extra.tipo ?? 'aplicacion';
  const servicio = await tx.servicio.create({
    data: {
      nombre,
      tipo,
      proyecto_id: proyectoId,
      estado: extra.estado,
      criticidad_id: extra.criticidad,
    },
  });
  const data = { servicio_id: servicio.id, despliegue_id: extra.despliegue };
  if (tipo === 'aplicacion') await tx.aplicacion.create({ data });
  else await tx.api.create({ data });
  return servicio;
}

describe('IndicadoresService', () => {
  it('counts the aplicaciones that are not eliminated, active or not, and no other servicio', () =>
    inRollback(ADMIN, async (tx) => {
      const service = new IndicadoresService(transactionOver(tx));
      const antes = await service.obtener(DBA);

      await actAs(tx, 'rol_administrador', 1);
      const dependencia = await tx.dependencia.create({ data: { nombre: 'Dependencia HU-37' } });
      const proyecto = await tx.proyecto.create({
        data: { nombre: 'Proyecto HU-37', dependencia_id: dependencia.id },
      });
      const contenedores = await tx.despliegue.findFirstOrThrow({
        where: { nombre: 'Contenedores (Docker/K8s)' },
      });
      const critica = await tx.criticidad.findFirstOrThrow({ orderBy: { id: 'asc' } });
      await aplicacion(tx, proyecto.id, 'Uno HU-37', {
        despliegue: contenedores.id,
        criticidad: critica.id,
      });
      await aplicacion(tx, proyecto.id, 'Dos HU-37', { estado: 'inactivo' });
      await aplicacion(tx, proyecto.id, 'Una API HU-37', {
        tipo: 'api',
        despliegue: contenedores.id,
      });
      const borrada = await aplicacion(tx, proyecto.id, 'Borrada HU-37', {
        despliegue: contenedores.id,
      });
      await tx.servicio.update({ where: { id: borrada.id }, data: { eliminado_en: new Date() } });

      const despues = await service.obtener(DBA);
      expect(despues.totalAplicaciones - antes.totalAplicaciones).toBe(2);
      expect(despues.enContenedores - antes.enContenedores).toBe(1);
      expect(despues.incompletas - antes.incompletas).toBe(2);
      for (const [nombre, mas] of [
        [contenedores.nombre, 1],
        ['Sin especificar', 1],
      ] as const) {
        expect(barra(despues.porDespliegue, nombre) - barra(antes.porDespliegue, nombre)).toBe(mas);
      }
      expect(
        barra(despues.porCriticidad, critica.nombre) - barra(antes.porCriticidad, critica.nombre),
      ).toBe(1);
      // The bars add up to the total, and «Sin especificar» is the last one
      for (const barras of [despues.porDespliegue, despues.porCriticidad]) {
        expect(barras.reduce((suma, b) => suma + b.total, 0)).toBe(despues.totalAplicaciones);
        expect(barras.at(-1)).toMatchObject({ id: null, nombre: 'Sin especificar' });
      }
    }));

  it('shows the active values without aplicaciones, and not the deactivated ones', () =>
    inRollback(ADMIN, async (tx) => {
      const service = new IndicadoresService(transactionOver(tx));
      await actAs(tx, 'rol_administrador', 1);
      await tx.despliegue.create({ data: { nombre: 'Activo HU-37' } });
      await tx.despliegue.create({ data: { nombre: 'Apagado HU-37', activo: false } });
      const { porDespliegue } = await service.obtener(DBA);
      expect(porDespliegue.find((b) => b.nombre === 'Activo HU-37')?.total).toBe(0);
      expect(porDespliegue.some((b) => b.nombre === 'Apagado HU-37')).toBe(false);
    }));
});
