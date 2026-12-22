import { PorVencerController } from './por-vencer/por-vencer.controller.js';
import { PorVencerService } from './por-vencer/por-vencer.service.js';
import { Module } from '@nestjs/common';
import { EliminacionLogicaService } from './eliminacion-logica.service.js';
import { ServicioService } from './servicio.service.js';

// TransactionService comes from the global PrismaModule.
@Module({
  controllers: [PorVencerController],
  providers: [PorVencerService, EliminacionLogicaService, ServicioService],
  exports: [EliminacionLogicaService, ServicioService],
})
export class InventarioModule {}
