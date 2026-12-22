import { Module } from '@nestjs/common';
import { SolicitudAltaController } from './alta/solicitud-alta.controller.js';
import { SolicitudAltaService } from './alta/solicitud-alta.service.js';
import { SolicitudCatalogosController } from './catalogos/solicitud-catalogos.controller.js';
import { SolicitudCatalogosService } from './catalogos/solicitud-catalogos.service.js';
import { SolicitudAccessService } from './solicitud-access.service.js';
import { SolicitudService } from './solicitud.service.js';

// TransactionService comes from the global PrismaModule.
@Module({
  controllers: [SolicitudCatalogosController, SolicitudAltaController],
  providers: [
    SolicitudService,
    SolicitudAccessService,
    SolicitudAltaService,
    SolicitudCatalogosService,
  ],
  exports: [SolicitudService, SolicitudAccessService],
})
export class SolicitudesModule {}
