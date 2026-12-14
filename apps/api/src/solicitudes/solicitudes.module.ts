import { Module } from '@nestjs/common';
import { SolicitudService } from './solicitud.service.js';

// TransactionService comes from the global PrismaModule.
@Module({
  providers: [SolicitudService],
  exports: [SolicitudService],
})
export class SolicitudesModule {}
