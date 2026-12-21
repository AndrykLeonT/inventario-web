import { Module } from '@nestjs/common';
import { ListadoController } from './listado.controller.js';
import { ListadoService } from './listado.service.js';

// TransactionService comes from the global PrismaModule.
@Module({
  controllers: [ListadoController],
  providers: [ListadoService],
})
export class ListadosModule {}
