import { Module } from '@nestjs/common';
import { DetalleController } from './detalle.controller.js';
import { DetalleService } from './detalle.service.js';

// TransactionService comes from the global PrismaModule.
@Module({
  controllers: [DetalleController],
  providers: [DetalleService],
})
export class DetalleModule {}
