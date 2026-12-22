import { Module } from '@nestjs/common';
import { SolicitudAltaController } from './alta/solicitud-alta.controller.js';
import { SolicitudAltaService } from './alta/solicitud-alta.service.js';
import { SolicitudCatalogosController } from './catalogos/solicitud-catalogos.controller.js';
import { SolicitudCatalogosService } from './catalogos/solicitud-catalogos.service.js';
import { SolicitudCancelacionController } from './cancelacion/solicitud-cancelacion.controller.js';
import { SolicitudCancelacionService } from './cancelacion/solicitud-cancelacion.service.js';
import { SolicitudDetalleController } from './detalle/solicitud-detalle.controller.js';
import { SolicitudDetalleService } from './detalle/solicitud-detalle.service.js';
import { SolicitudEdicionController } from './edicion/solicitud-edicion.controller.js';
import { SolicitudEdicionService } from './edicion/solicitud-edicion.service.js';
import { SolicitudListadoController } from './listado/solicitud-listado.controller.js';
import { SolicitudListadoService } from './listado/solicitud-listado.service.js';
import { SolicitudAccessService } from './solicitud-access.service.js';
import { SolicitudService } from './solicitud.service.js';

// TransactionService comes from the global PrismaModule.
@Module({
  controllers: [
    SolicitudListadoController,
    SolicitudCatalogosController,
    SolicitudAltaController,
    SolicitudDetalleController,
    SolicitudEdicionController,
    SolicitudCancelacionController,
  ],
  providers: [
    SolicitudService,
    SolicitudAccessService,
    SolicitudAltaService,
    SolicitudCatalogosService,
    SolicitudListadoService,
    SolicitudDetalleService,
    SolicitudEdicionService,
    SolicitudCancelacionService,
  ],
  exports: [SolicitudService, SolicitudAccessService],
})
export class SolicitudesModule {}
