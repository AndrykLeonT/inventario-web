// Export to Excel and PDF (HU-35, HU-36): the files, what each row says and who may ask. Ends in ROLLBACK.
import { StreamableFile } from '@nestjs/common';
import {
  EXPORTACION_INVENTARIO,
  TOPE_EXPORTACION,
  type ListadoFila,
  type SolicitudAsignada,
} from '@inventario/shared';
import ExcelJS from 'exceljs';
import { afterAll, describe, expect, it } from 'vitest';
import type { SessionUser } from '../src/auth/session.service.js';
import { tablaAsignadas, tablaInventario } from '../src/exportacion/filas.js';
import { archivoExportado, parseFormato, revisarTope } from '../src/exportacion/generar.js';
import { ListadoController } from '../src/listados/listado.controller.js';
import { ListadoService } from '../src/listados/listado.service.js';
import { closeDatabase, inRollback, transactionOver } from './utils/transaction.ts';

afterAll(closeDatabase);

const bytes = async (archivo: StreamableFile) => {
  const partes: Buffer[] = [];
  for await (const parte of archivo.getStream()) partes.push(parte as Buffer);
  return Buffer.concat(partes);
};
const hojaDe = async (archivo: StreamableFile) => {
  const libro = new ExcelJS.Workbook();
  await libro.xlsx.load((await bytes(archivo)) as unknown as ArrayBuffer);
  return libro.worksheets[0]!;
};
const valores = (hoja: ExcelJS.Worksheet, fila: number) =>
  (hoja.getRow(fila).values as unknown[]).slice(1);

const fila = (extra: Partial<ListadoFila>): ListadoFila => ({
  id: 1,
  estado: 'activo',
  eliminado: false,
  pendientes: [],
  ...extra,
});

describe('the files', () => {
  const tabla = tablaInventario('ip', [
    fila({ direccion: '10.0.0.1', vlan: 'Servidores', nombre: '=1+1', equipo: null }),
    fila({ direccion: '10.0.0.2', eliminado: true, fecha_vencimiento: '2027-03-05' }),
  ]);

  it('writes the columns of the screen and the words of each row in Excel', async () => {
    const archivo = await archivoExportado('xlsx', tabla);
    expect(archivo.getHeaders().disposition).toMatch(/filename="ip_\d{4}-\d{2}-\d{2}\.xlsx"/);
    const hoja = await hojaDe(archivo);
    expect(valores(hoja, 1)).toEqual(EXPORTACION_INVENTARIO.ip.columnas.map((c) => c.titulo));
    expect(valores(hoja, 2)).toEqual([
      '10.0.0.1',
      'Servidores',
      '=1+1',
      'No aplica',
      'No aplica',
      'Indefinido',
      'Activo',
    ]);
    // A text that looks like a formula stays a text
    expect(hoja.getCell('C2').type).toBe(ExcelJS.ValueType.String);
    expect(valores(hoja, 3).slice(-2)).toEqual(['05/03/2027', 'Eliminado']);
  });

  it('writes a PDF', async () => {
    const contenido = await bytes(await archivoExportado('pdf', tabla));
    expect(contenido.subarray(0, 5).toString()).toBe('%PDF-');
  });

  it('only takes the two formats and no more than the limit', () => {
    expect(() => parseFormato('csv')).toThrow('Elige Excel o PDF.');
    expect(() => revisarTope(TOPE_EXPORTACION)).not.toThrow();
    expect(() => revisarTope(TOPE_EXPORTACION + 1)).toThrow('Aplica un filtro');
  });

  it('filters my assignments like the screen does', () => {
    const una = (folio: string, estado: SolicitudAsignada['estado'], proyecto: string) =>
      ({
        id: 1,
        folio,
        proyecto,
        estado,
        programador: 'Ana',
        numOficio: 'OF-1',
        fechaAsignacion: '2026-12-01',
        horaAsignacion: '09:00',
        fechaInicio: null,
        motivo: null,
      }) satisfies SolicitudAsignada;
    const todas = [una('S-1', 'asignado', 'Becas'), una('S-2', 'en_curso', 'Trámites')];
    const folios = (opciones: Parameters<typeof tablaAsignadas>[1]) =>
      tablaAsignadas(todas, opciones).filas.map((f) => f['folio']);
    expect(folios({ vista: 'asignadas' })).toEqual(['S-1', 'S-2']);
    expect(folios({ vista: 'asignadas', buscar: 'tramites' })).toEqual(['S-2']);
    expect(folios({ vista: 'en_curso' })).toEqual(['S-2']);
    expect(folios({ vista: 'pendiente' })).toEqual([]);
  });
});

describe('the export of a listing', () => {
  it('brings every row of the filters, whatever the page', async () => {
    await inRollback({ rol: 'rol_dba', usuarioId: 1 }, async (tx) => {
      const forti = await tx.forti.create({ data: { nombre: 'Forti exporta' } });
      for (let n = 1; n <= 14; n++) {
        await tx.red.create({
          data: { nombre: `Red exporta ${n}`, forti_id: forti.id },
          select: { id: true },
        });
      }
      const controller = new ListadoController(new ListadoService(transactionOver(tx)));
      const actor = { usuarioId: 1, rol: 'trabajador' } as SessionUser;
      const hoja = await hojaDe(
        await controller.export(actor, 'red', {
          formato: 'xlsx',
          buscar: 'red exporta',
          pagina: '2',
          tamano: '12',
        }),
      );
      expect(hoja.rowCount).toBe(15);
    });
  });
});
