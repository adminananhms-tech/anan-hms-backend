import { Module } from '@nestjs/common';
import { FollowUpsController } from './controllers/follow-ups.controller';
import { FollowUpsService } from './services/follow-ups.service';
import { PrismaService } from '../database/prisma.service';

@Module({
  controllers: [FollowUpsController],
  providers: [FollowUpsService, PrismaService],
  exports: [FollowUpsService],
})
export class FollowUpsModule {}
