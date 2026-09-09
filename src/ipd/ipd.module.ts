import { Module } from '@nestjs/common';
import { IpdController } from './controllers/ipd.controller';
import { IpdService } from './services/ipd.service';

@Module({
  controllers: [IpdController],
  providers: [IpdService],
  exports: [IpdService],
})
export class IpdModule {}
