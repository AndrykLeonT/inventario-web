import { Module } from '@nestjs/common';
import { InventarioModule } from '../inventario.module.js';
import { EliminacionController } from './eliminacion.controller.js';
import { EliminacionService } from './eliminacion.service.js';

// TransactionService comes from the global PrismaModule; EliminacionLogicaService, from InventarioModule.
@Module({
  imports: [InventarioModule],
  controllers: [EliminacionController],
  providers: [EliminacionService],
})
export class EliminacionModule {}
