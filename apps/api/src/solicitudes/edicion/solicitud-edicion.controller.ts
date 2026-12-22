import { Body, Controller, Get, Param, Put } from '@nestjs/common';
import { contextOf, CurrentUser } from '../../auth/current-user.js';
import { Roles } from '../../auth/decorators.js';
import type { SessionUser } from '../../auth/session.service.js';
import { TransactionService } from '../../prisma/transaction.service.js';
import { SolicitudAccessService } from '../solicitud-access.service.js';
import { parseCambiosSolicitud } from './solicitud-edicion.dto.js';
import { SolicitudEdicionService } from './solicitud-edicion.service.js';

const numeroDe = (id: string) => (/^[1-9]\d{0,8}$/.test(id) ? Number(id) : 0);

// Editing a solicitud: the programador, their own (HU-24); the DBA who attends it and the administrador (HU-53). The
// access policy decides: someone else's is a 404 or a 403, and a finished or cancelled one a 403.
@Controller('solicitudes')
@Roles('programador', 'trabajador', 'administrador')
export class SolicitudEdicionController {
  constructor(
    private readonly edicion: SolicitudEdicionService,
    private readonly access: SolicitudAccessService,
    private readonly transaction: TransactionService,
  ) {}

  /** GET /api/solicitudes/12/edicion */
  @Get(':id/edicion')
  leer(@CurrentUser() actor: SessionUser, @Param('id') id: string) {
    const numero = numeroDe(id);
    return this.transaction.run(contextOf(actor), async (tx) => {
      await this.access.authorize(tx, actor, 'editar', numero);
      return this.edicion.leer(tx, numero);
    });
  }

  /** PUT /api/solicitudes/12 `{ version, datosGenerales, tarjetas }` → `{ id, version }` */
  @Put(':id')
  guardar(@CurrentUser() actor: SessionUser, @Param('id') id: string, @Body() body: unknown) {
    const numero = numeroDe(id);
    const cambios = parseCambiosSolicitud(body);
    return this.transaction.run(contextOf(actor), async (tx) => {
      await this.access.authorize(tx, actor, 'editar', numero);
      return this.edicion.guardar(tx, actor.usuarioId, numero, cambios);
    });
  }
}
