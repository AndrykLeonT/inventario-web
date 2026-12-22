import { Module } from '@nestjs/common';
import { AltaModule } from '../alta/alta.module.js';
import { EdicionController } from './edicion.controller.js';
import { EdicionService } from './edicion.service.js';

// TransactionService comes from the global PrismaModule; the save is the one of the alta (AltaService).
@Module({
  imports: [AltaModule],
  controllers: [EdicionController],
  providers: [EdicionService],
})
export class EdicionModule {}
