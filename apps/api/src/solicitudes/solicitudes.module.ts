import { SolicitudIndicadoresController } from './indicadores/solicitud-indicadores.controller.js';
import { SolicitudIndicadoresService } from './indicadores/solicitud-indicadores.service.js';
import { Module } from '@nestjs/common';
import { SolicitudAltaController } from './alta/solicitud-alta.controller.js';
import { SolicitudAltaService } from './alta/solicitud-alta.service.js';
import { SolicitudCatalogosController } from './catalogos/solicitud-catalogos.controller.js';
import { SolicitudCatalogosService } from './catalogos/solicitud-catalogos.service.js';
import { SolicitudAsignacionController } from './asignacion/solicitud-asignacion.controller.js';
import { SolicitudAsignacionService } from './asignacion/solicitud-asignacion.service.js';
import { SolicitudAsignadasService } from './atencion/solicitud-asignadas.service.js';
import { SolicitudAtencionController } from './atencion/solicitud-atencion.controller.js';
import { SolicitudAtencionService } from './atencion/solicitud-atencion.service.js';
import { SolicitudEstadoController } from './estado/solicitud-estado.controller.js';
import { SolicitudEstadoService } from './estado/solicitud-estado.service.js';
import { SolicitudParaCrearController } from './creacion/solicitud-para-crear.controller.js';
import { SolicitudParaCrearService } from './creacion/solicitud-para-crear.service.js';
import { SolicitudArchivoController } from './bandeja/solicitud-archivo.controller.js';
import { SolicitudBandejaController } from './bandeja/solicitud-bandeja.controller.js';
import { SolicitudBandejaService } from './bandeja/solicitud-bandeja.service.js';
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
    // First: its fixed routes must be matched before the ones with `:id`
    SolicitudIndicadoresController,
    SolicitudArchivoController,
    SolicitudBandejaController,
    SolicitudParaCrearController,
    SolicitudEstadoController,
    SolicitudAtencionController,
    SolicitudAsignacionController,
    SolicitudListadoController,
    SolicitudCatalogosController,
    SolicitudAltaController,
    SolicitudDetalleController,
    SolicitudEdicionController,
    SolicitudCancelacionController,
  ],
  providers: [
    SolicitudIndicadoresService,
    SolicitudService,
    SolicitudAccessService,
    SolicitudAltaService,
    SolicitudCatalogosService,
    SolicitudListadoService,
    SolicitudDetalleService,
    SolicitudEdicionService,
    SolicitudCancelacionService,
    SolicitudBandejaService,
    SolicitudParaCrearService,
    SolicitudEstadoService,
    SolicitudAsignadasService,
    SolicitudAtencionService,
    SolicitudAsignacionService,
  ],
  exports: [SolicitudService, SolicitudAccessService],
})
export class SolicitudesModule {}
