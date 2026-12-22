import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { StreamableFile } from '@nestjs/common';
import {
  FORMATOS_EXPORTACION,
  todayLocal,
  TOPE_EXPORTACION,
  type ColumnaExportacion,
  type FormatoExportacion,
} from '@inventario/shared';
import ExcelJS from 'exceljs';
import { FieldsException } from '../errors/fields.exception.js';

// The two files of an export (HU-35, HU-36), built in memory: nothing is kept in the server.
export interface Tabla {
  /** Name of the file, without date nor extension. */
  archivo: string;
  titulo: string;
  columnas: readonly ColumnaExportacion[];
  filas: Record<string, string | number>[];
}

const require = createRequire(import.meta.url);
const pdfmake = require('pdfmake') as {
  setFonts(fonts: unknown): void;
  setUrlAccessPolicy(policy: (url: string) => boolean): void;
  setLocalAccessPolicy(policy: (path: string) => boolean): void;
  createPdf(definition: unknown): { getBuffer(): Promise<Buffer> };
};
const FONTS = require('pdfmake/fonts/Roboto.js') as { Roboto: { normal: string } };
const FONT_DIR = dirname(FONTS.Roboto.normal);
pdfmake.setFonts(FONTS);
// Nothing is downloaded and the only files that are read are the fonts
pdfmake.setUrlAccessPolicy(() => false);
pdfmake.setLocalAccessPolicy((path) => path.startsWith(FONT_DIR));

const TIPOS: Record<FormatoExportacion, string> = {
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pdf: 'application/pdf',
};

export function parseFormato(value: unknown): FormatoExportacion {
  if ((FORMATOS_EXPORTACION as readonly unknown[]).includes(value)) {
    return value as FormatoExportacion;
  }
  throw new FieldsException(400, 'invalid_request', 'Elige Excel o PDF.', {});
}

export function revisarTope(total: number): void {
  if (total <= TOPE_EXPORTACION) return;
  throw new FieldsException(
    400,
    'invalid_request',
    `No se pueden exportar más de ${TOPE_EXPORTACION.toLocaleString('es-MX')} registros. Aplica un filtro.`,
    {},
  );
}

async function excel(tabla: Tabla): Promise<Buffer> {
  const libro = new ExcelJS.Workbook();
  const hoja = libro.addWorksheet(tabla.titulo.slice(0, 31), {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  hoja.columns = tabla.columnas.map(({ clave, titulo }) => ({
    header: titulo,
    key: clave,
    width: Math.max(titulo.length + 4, 18),
  }));
  hoja.getRow(1).font = { bold: true };
  hoja.addRows(tabla.filas);
  return Buffer.from(await libro.xlsx.writeBuffer());
}

function pdf(tabla: Tabla): Promise<Buffer> {
  return pdfmake
    .createPdf({
      pageSize: 'LETTER',
      pageOrientation: 'landscape',
      pageMargins: [28, 28, 28, 36],
      defaultStyle: { font: 'Roboto', fontSize: 8 },
      footer: (pagina: number, total: number) => ({
        text: `Página ${pagina} de ${total}`,
        alignment: 'right',
        margin: [28, 8, 28, 0],
      }),
      content: [
        { text: tabla.titulo, fontSize: 14, bold: true },
        {
          text: `${todayLocal().split('-').reverse().join('/')} · Registros: ${tabla.filas.length}`,
          color: '#55534F',
          margin: [0, 2, 0, 10],
        },
        {
          layout: 'lightHorizontalLines',
          table: {
            headerRows: 1,
            widths: tabla.columnas.map(() => '*'),
            body: [
              tabla.columnas.map(({ titulo }) => ({ text: titulo, bold: true })),
              ...tabla.filas.map((fila) =>
                tabla.columnas.map(({ clave }) => String(fila[clave] ?? '')),
              ),
            ],
          },
        },
      ],
    })
    .getBuffer();
}

export async function archivoExportado(
  formato: FormatoExportacion,
  tabla: Tabla,
): Promise<StreamableFile> {
  const contenido = formato === 'xlsx' ? await excel(tabla) : await pdf(tabla);
  return new StreamableFile(contenido, {
    type: TIPOS[formato],
    disposition: `attachment; filename="${tabla.archivo}_${todayLocal()}.${formato}"`,
    length: contenido.length,
  });
}
