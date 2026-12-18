import { Module } from '@nestjs/common';
import { SugerenciasController } from './sugerencias.controller.js';
import { SugerenciasService } from './sugerencias.service.js';

// TransactionService comes from the global PrismaModule.
@Module({
  controllers: [SugerenciasController],
  providers: [SugerenciasService],
  exports: [SugerenciasService],
})
export class SugerenciasModule {}
