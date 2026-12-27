/**
 * File: insurance.controller.ts
 *
 * Purpose:
 * HTTP controller exposing REST endpoints for TPA payer management, cashless pre-auth submissions,
 * claims tracking, and discharge split-billing settlement.
 *
 * Why this file exists:
 * Exposes securely authenticated and role-guarded endpoints allowing front-desk receptionists,
 * insurance billing officers, and clinic administrators to coordinate cashless admissions and claims.
 *
 * Important:
 * - Requires JWT authentication via JwtAuthGuard and RBAC permission checks via PermissionsGuard.
 * - Extracts and verifies clinicId from the active UserContext to prevent multi-tenant data leaks.
 *
 * Related features:
 * TPA / Cashless Desk Web App, IPD Admissions, Billing & Split Ledger, Mobile Cashless Screen.
 */

import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { Permission, UserContext } from '../../types';
import { InsuranceService } from '../services/insurance.service';
import { CreateInsuranceProviderDto } from '../dto/create-insurance-provider.dto';
import { CreateClaimDto } from '../dto/create-claim.dto';
import { UpdateClaimDto } from '../dto/update-claim.dto';
import { SettleClaimDto } from '../dto/settle-claim.dto';

@ApiTags('Insurance & TPA')
@ApiBearerAuth()
@Controller('insurance')
export class InsuranceController {
  constructor(private readonly insuranceService: InsuranceService) {}

  /**
   * Function: getClinicId
   *
   * Why:
   * Safely isolates clinic context from the authenticated user token.
   *
   * Business rule:
   * All insurance operations must be bound to an explicit clinic workspace.
   *
   * Important / Constraints:
   * Throws BadRequestException if token lacks a valid clinic context.
   */
  private getClinicId(user: UserContext): string {
    if (!user.clinicId) {
      throw new BadRequestException(
        'Clinic context is required for insurance operations.',
      );
    }
    return user.clinicId;
  }

  /**
   * Function: createProvider
   *
   * Why:
   * Empanels a new TPA or private health insurer for the hospital.
   *
   * Business rule:
   * Restricted to staff with INSURANCE_CLAIM_MANAGE permission.
   */
  @Post('providers')
  @RequirePermissions(Permission.INSURANCE_CLAIM_MANAGE)
  @ApiOperation({ summary: 'Empanel new TPA or health insurance provider' })
  @ApiResponse({
    status: 201,
    description: 'Insurance provider empanelled successfully.',
  })
  async createProvider(
    @CurrentUser() user: UserContext,
    @Body() dto: CreateInsuranceProviderDto,
  ) {
    return this.insuranceService.createProvider(this.getClinicId(user), dto);
  }

  /**
   * Function: getProviders
   *
   * Why:
   * Returns list of empanelled insurance providers and their claim counts.
   *
   * Business rule:
   * Accessible to users with INSURANCE_VIEW permission.
   */
  @Get('providers')
  @RequirePermissions(Permission.INSURANCE_VIEW)
  @ApiOperation({
    summary: 'List empanelled insurance providers and claim volume',
  })
  async getProviders(@CurrentUser() user: UserContext) {
    return this.insuranceService.getProviders(this.getClinicId(user));
  }

  /**
   * Function: getClaimsSummary
   *
   * Why:
   * Provides real-time dashboard figures: pending pre-auths, approvals, and co-pay aggregates.
   *
   * Business rule:
   * Scoped to clinic context.
   */
  @Get('claims/summary')
  @RequirePermissions(Permission.INSURANCE_VIEW)
  @ApiOperation({
    summary: 'Get aggregate TPA and cashless claims summary statistics',
  })
  async getClaimsSummary(@CurrentUser() user: UserContext) {
    return this.insuranceService.getClaimsSummary(this.getClinicId(user));
  }

  /**
   * Function: createClaim
   *
   * Why:
   * Submits a cashless pre-authorization request for an admitted inpatient.
   *
   * Business rule:
   * Restricted to staff with INSURANCE_CLAIM_MANAGE permission.
   */
  @Post('claims')
  @RequirePermissions(Permission.INSURANCE_CLAIM_MANAGE)
  @ApiOperation({
    summary: 'Submit cashless pre-authorization request for inpatient',
  })
  @ApiResponse({ status: 201, description: 'Insurance claim initiated.' })
  async createClaim(
    @CurrentUser() user: UserContext,
    @Body() dto: CreateClaimDto,
  ) {
    return this.insuranceService.createClaim(this.getClinicId(user), dto);
  }

  /**
   * Function: getClaims
   *
   * Why:
   * Lists cashless claims with optional status or patient filters.
   *
   * Business rule:
   * Accessible to users with INSURANCE_VIEW permission.
   */
  @Get('claims')
  @RequirePermissions(Permission.INSURANCE_VIEW)
  @ApiOperation({
    summary: 'List cashless claims with optional status or patient filters',
  })
  async getClaims(
    @CurrentUser() user: UserContext,
    @Query('status') status?: string,
    @Query('admissionId') admissionId?: string,
    @Query('patientId') patientId?: string,
  ) {
    return this.insuranceService.getClaims(this.getClinicId(user), {
      status,
      admissionId,
      patientId,
    });
  }

  /**
   * Function: getClaimById
   *
   * Why:
   * Retrieves full claim dossier including patient and TPA particulars.
   *
   * Business rule:
   * Accessible to users with INSURANCE_VIEW permission.
   */
  @Get('claims/:id')
  @RequirePermissions(Permission.INSURANCE_VIEW)
  @ApiOperation({ summary: 'Get full claim dossier by claim ID' })
  async getClaimById(
    @CurrentUser() user: UserContext,
    @Param('id') id: string,
  ) {
    return this.insuranceService.getClaimById(this.getClinicId(user), id);
  }

  /**
   * Function: updateClaim
   *
   * Why:
   * Updates interim claim status (e.g. Pre-Auth approved, query response, enhancement).
   *
   * Business rule:
   * Restricted to staff with INSURANCE_CLAIM_MANAGE permission.
   */
  @Patch('claims/:id')
  @RequirePermissions(Permission.INSURANCE_CLAIM_MANAGE)
  @ApiOperation({
    summary: 'Update claim progress or intermediate pre-auth status',
  })
  async updateClaim(
    @CurrentUser() user: UserContext,
    @Param('id') id: string,
    @Body() dto: UpdateClaimDto,
  ) {
    return this.insuranceService.updateClaim(this.getClinicId(user), id, dto);
  }

  /**
   * Function: settleClaim
   *
   * Why:
   * Finalizes split-billing settlement at discharge, locking approved amount, deductions, and co-pay.
   *
   * Business rule:
   * Restricted to staff with INSURANCE_SETTLEMENT permission.
   *
   * Side effects / Dependencies:
   * Seals cashless claim and records settlement timestamp.
   */
  @Post('claims/:id/settle')
  @RequirePermissions(Permission.INSURANCE_SETTLEMENT)
  @ApiOperation({
    summary:
      'Finalize cashless claim settlement with co-pay split at discharge',
  })
  async settleClaim(
    @CurrentUser() user: UserContext,
    @Param('id') id: string,
    @Body() dto: SettleClaimDto,
  ) {
    return this.insuranceService.settleClaim(this.getClinicId(user), id, dto);
  }
}
