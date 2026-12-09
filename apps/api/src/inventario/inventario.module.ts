import { Module } from '@nestjs/common';
import { EliminacionLogicaService } from './eliminacion-logica.service.js';
import { ServicioService } from './servicio.service.js';

// TransactionService comes from the global PrismaModule.
@Module({
  providers: [EliminacionLogicaService, ServicioService],
  exports: [EliminacionLogicaService, ServicioService],
})
export class InventarioModule {}
