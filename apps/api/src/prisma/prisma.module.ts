import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service.js';
import { TransactionService } from './transaction.service.js';

// PrismaService is not exported: the rest of the application reaches the database only through
// TransactionService, which sets the role and the user (D-97).
@Global()
@Module({
  providers: [PrismaService, TransactionService],
  exports: [TransactionService],
})
export class PrismaModule {}
