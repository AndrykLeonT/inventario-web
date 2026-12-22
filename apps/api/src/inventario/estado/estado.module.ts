import { Module } from '@nestjs/common';
import { EstadoController } from './estado.controller.js';
import { EstadoService } from './estado.service.js';

// TransactionService comes from the global PrismaModule.
@Module({
  controllers: [EstadoController],
  providers: [EstadoService],
})
export class EstadoModule {}
