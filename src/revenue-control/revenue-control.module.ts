import { Module } from '@nestjs/common';
import { RevenueControlController } from './controllers/revenue-control.controller';
import { RevenueControlService } from './services/revenue-control.service';

@Module({
  controllers: [RevenueControlController],
  providers: [RevenueControlService],
  exports: [RevenueControlService],
})
export class RevenueControlModule {}
