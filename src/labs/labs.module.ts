import { Module } from '@nestjs/common';
import { LabsController } from './controllers/labs.controller';
import { LabsService } from './services/labs.service';
import { PrismaService } from '../database/prisma.service';

@Module({
  controllers: [LabsController],
  providers: [LabsService, PrismaService],
  exports: [LabsService],
})
export class LabsModule {}
