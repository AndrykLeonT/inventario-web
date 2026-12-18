import { Module } from '@nestjs/common';
import { SolicitudAccessService } from './solicitud-access.service.js';
import { SolicitudService } from './solicitud.service.js';

// TransactionService comes from the global PrismaModule.
@Module({
  providers: [SolicitudService, SolicitudAccessService],
  exports: [SolicitudService, SolicitudAccessService],
})
export class SolicitudesModule {}
