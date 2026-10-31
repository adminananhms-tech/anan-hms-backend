/**
 * File: clinics.controller.ts
 *
 * Purpose:
 * Exposes REST endpoints for Clinic Management, Tenant Governance, and Platform Analytics.
 *
 * Why this file exists:
 * Guarantees that only Super Administrators can query platform-wide multi-tenant registries
 * and provision new clinic instances with initial Clinic Administrators.
 *
 * Important:
 * - Provisioning clinics is strictly guarded by @Roles(UserRole.SUPER_ADMIN).
 * - Tenant isolation is enforced: non-super-admins cannot read or modify clinics outside their active clinic context.
 *
 * Related features:
 * Multi-Tenancy, Super Admin Platform Console, Clinic Onboarding, System Settings.
 */
import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Param,
  ForbiddenException,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { ClinicsService } from '../services/clinics.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserContext, UserRole } from '@clinic-management/types';
import { UpdateClinicDto } from '@clinic-management/validation';

@ApiTags('Clinics')
@ApiBearerAuth()
@Controller('clinics')
export class ClinicsController {
  constructor(private clinicsService: ClinicsService) {}

  @Get()
  @Roles(UserRole.SUPER_ADMIN)
  @ApiOperation({
    summary: 'Super Admin: List all platform clinics with stats',
  })
  @ApiResponse({
    status: 200,
    description: 'List of clinics with tenant stats.',
  })
  findAll(@CurrentUser() user: UserContext) {
    return this.clinicsService.findAll(user);
  }

  @Get('platform/summary')
  @Roles(UserRole.SUPER_ADMIN)
  @ApiOperation({
    summary: 'Super Admin: Get global platform overview metrics',
  })
  @ApiResponse({ status: 200, description: 'Platform summary metrics.' })
  getPlatformSummary(@CurrentUser() user: UserContext) {
    return this.clinicsService.getPlatformSummary(user);
  }

  /**
   * Function: create
   *
   * Why:
   * Provides Super Administrators a secure API to deploy new clinic workspaces and provision initial Clinic Admins.
   *
   * Business rule:
   * Only Super Administrators have permission to provision clinics and Clinic Administrators.
   *
   * Important / Constraints:
   * Guarded by Roles(UserRole.SUPER_ADMIN).
   */
  @Post()
  @Roles(UserRole.SUPER_ADMIN)
  @ApiOperation({
    summary:
      'Super Admin: Create a new clinic instance and provision initial Clinic Admin',
  })
  @ApiResponse({ status: 201, description: 'Clinic created.' })
  create(
    @CurrentUser() user: UserContext,
    @Body()
    dto: {
      name: string;
      address?: string;
      phone?: string;
      email?: string;
      timezone?: string;
      adminFirstName?: string;
      adminLastName?: string;
      adminEmail?: string;
      adminPassword?: string;
    },
  ) {
    return this.clinicsService.createClinic(user, dto);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get clinic profile by ID' })
  @ApiResponse({ status: 200, description: 'Clinic details found.' })
  @ApiResponse({ status: 403, description: 'Forbidden tenant access.' })
  findOne(@Param('id') id: string, @CurrentUser() user: UserContext) {
    if (user.role !== UserRole.SUPER_ADMIN && user.clinicId !== id) {
      throw new ForbiddenException('You do not have access to this clinic.');
    }
    return this.clinicsService.findOne(id);
  }

  @Patch(':id')
  @Roles(UserRole.CLINIC_ADMIN, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Update clinic configuration details' })
  @ApiResponse({
    status: 200,
    description: 'Clinic settings updated successfully.',
  })
  @ApiResponse({ status: 403, description: 'Forbidden action.' })
  update(
    @Param('id') id: string,
    @CurrentUser() user: UserContext,
    @Body() dto: UpdateClinicDto,
  ) {
    return this.clinicsService.update(id, user, dto);
  }
}
