/**
 * File: staff-duty.module.ts
 *
 * Purpose:
 * NestJS module wiring the StaffDutyController and StaffDutyService.
 *
 * Why this file exists:
 * Encapsulates hospital staff live presence, emergency dispatching, and auxiliary task delegation.
 *
 * Related features:
 * Emergency Triage, Hospital Operations, Nursing, Staff Directory.
 */
import { Module } from '@nestjs/common';
import { StaffDutyController } from './controllers/staff-duty.controller';
import { StaffDutyService } from './services/staff-duty.service';
import { DatabaseModule } from '../database/database.module';

@Module({
  imports: [DatabaseModule],
  controllers: [StaffDutyController],
  providers: [StaffDutyService],
  exports: [StaffDutyService],
})
export class StaffDutyModule {}
