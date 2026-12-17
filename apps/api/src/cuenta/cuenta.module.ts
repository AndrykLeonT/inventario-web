import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { CuentaController } from './cuenta.controller.js';
import { CuentaService } from './cuenta.service.js';

// TransactionService comes from the global PrismaModule; the passwords, sessions and the failed-attempt count
// from the AuthModule.
@Module({
  imports: [AuthModule],
  controllers: [CuentaController],
  providers: [CuentaService],
})
export class CuentaModule {}
