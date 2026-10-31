/**
 * File: nursing.module.ts
 *
 * Purpose:
 * NestJS module encapsulating controllers, services, and database providers for the Nursing Station.
 *
 * Why this file exists:
 * Modularizes the MAR scheduling, bedside vitals recording, and SBAR shift handovers.
 *
 * Related features:
 * Nursing Controller, Nursing Service, Database Module
 */

import { Module } from '@nestjs/common';
import { NursingController } from './controllers/nursing.controller';
import { NursingService } from './services/nursing.service';
import { DatabaseModule } from '../database/database.module';

@Module({
  imports: [DatabaseModule],
  controllers: [NursingController],
  providers: [NursingService],
  exports: [NursingService],
})
export class NursingModule {}

