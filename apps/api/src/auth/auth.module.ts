import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { LoginThrottle } from '../security/login-throttle.js';
import { AuthController } from './auth.controller.js';
import { AuthGuard } from './auth.guard.js';
import { AuthService } from './auth.service.js';
import { PasswordService } from './password.service.js';
import { RolesGuard } from './roles.guard.js';
import { SessionService } from './session.service.js';

// TransactionService comes from the global PrismaModule. The two guards are global (HT-04.3) and their order
// matters: first who the user is, then what the user may do.
@Module({
  controllers: [AuthController],
  providers: [
    PasswordService,
    LoginThrottle,
    SessionService,
    AuthService,
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
  exports: [PasswordService, SessionService, AuthService],
})
export class AuthModule {}
