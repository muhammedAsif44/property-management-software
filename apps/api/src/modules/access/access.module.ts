import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { PrismaModule } from '../../database/prisma.module';
import { AuthModule } from '../auth/auth.module';
import { AccessController } from './access.controller';
import { AccessService } from './access.service';
import { PermissionsInterceptor } from './permissions.interceptor';

@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [AccessController],
  providers: [AccessService, { provide: APP_INTERCEPTOR, useClass: PermissionsInterceptor }],
  exports: [AccessService],
})
export class AccessModule {}
