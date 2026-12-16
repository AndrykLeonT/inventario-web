import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { PasswordService } from './password.service.js';
import { SessionService } from './session.service.js';

// TransactionService comes from the global PrismaModule. HT-04.3 adds the guards.
@Module({
  controllers: [AuthController],
  providers: [PasswordService, SessionService, AuthService],
  exports: [PasswordService, SessionService, AuthService],
})
export class AuthModule {}
