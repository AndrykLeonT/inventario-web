import { Controller, Get, Query } from '@nestjs/common';
import { esEntidadConOrigen } from '@inventario/shared';
import { CurrentUser } from '../../auth/current-user.js';
import { Roles } from '../../auth/decorators.js';
import type { SessionUser } from '../../auth/session.service.js';
import { FieldsException } from '../../errors/fields.exception.js';
import { SolicitudAccessService } from '../solicitud-access.service.js';
import { SolicitudParaCrearService } from './solicitud-para-crear.service.js';

// What can be created for a solicitud (HU-44.2): the department.
@Controller('solicitudes')
@Roles('trabajador', 'administrador')
export class SolicitudParaCrearController {
  constructor(
    private readonly paraCrear: SolicitudParaCrearService,
    private readonly access: SolicitudAccessService,
  ) {}

  /** GET /api/solicitudes/para-crear?entidad=aplicacion */
  @Get('para-crear')
  list(@CurrentUser() actor: SessionUser, @Query('entidad') entidad: unknown) {
    if (typeof entidad !== 'string' || !esEntidadConOrigen(entidad)) {
      const mensaje = 'Di qué se va a crear.';
      throw new FieldsException(400, 'invalid_request', mensaje, { entidad: mensaje });
    }
    return this.paraCrear.list(actor, this.access.scope(actor).where, entidad);
  }
}
