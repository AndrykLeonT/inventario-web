import { Module } from '@nestjs/common';
import { PasswordService } from './password.service.js';
import { SessionService } from './session.service.js';

// TransactionService comes from the global PrismaModule. HT-04.2 adds the login and HT-04.3 the guards.
@Module({
  providers: [PasswordService, SessionService],
  exports: [PasswordService, SessionService],
})
export class AuthModule {}
