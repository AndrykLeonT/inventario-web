import { Module } from '@nestjs/common';
import { SugerenciasService } from './sugerencias.service.js';

// TransactionService comes from the global PrismaModule.
@Module({
  providers: [SugerenciasService],
  exports: [SugerenciasService],
})
export class SugerenciasModule {}
