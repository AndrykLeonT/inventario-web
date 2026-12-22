import { Module } from '@nestjs/common';
import { AltaController } from './alta.controller.js';
import { AltaService } from './alta.service.js';

// TransactionService comes from the global PrismaModule.
@Module({
  controllers: [AltaController],
  providers: [AltaService],
  exports: [AltaService],
})
export class AltaModule {}
