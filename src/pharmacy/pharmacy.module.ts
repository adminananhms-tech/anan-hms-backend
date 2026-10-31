/**
 * File: pharmacy.module.ts
 *
 * Purpose:
 * NestJS module encapsulating controllers, services, and database providers for Hospital Pharmacy Management.
 *
 * Why this file exists:
 * Groups the pharmacy domain logic into an independent, modular feature module for the backend API.
 *
 * Related features:
 * Pharmacy Controller, Pharmacy Service, Prisma Database Module
 */

import { Module } from '@nestjs/common';
import { PharmacyController } from './controllers/pharmacy.controller';
import { PharmacyService } from './services/pharmacy.service';
import { DatabaseModule } from '../database/database.module';

@Module({
  imports: [DatabaseModule],
  controllers: [PharmacyController],
  providers: [PharmacyService],
  exports: [PharmacyService],
})
export class PharmacyModule {}

